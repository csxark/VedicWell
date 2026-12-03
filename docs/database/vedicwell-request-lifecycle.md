# VedicWell — Request Lifecycle & Endpoint Audit

**Audit Date:** 2026-12-03  
**Scope:** End-to-end request flow mapping across React SPA, Railway FastAPI, Supabase Auth, Supabase PostgREST/RPC, and Supabase Edge Functions.

---

## 1. Lifecycle Diagrams

### 1.1 Authentication, Session Boot, & Guest Assessment Claim Lifecycle

```mermaid
sequenceDiagram
    participant U as User Browser (Auth / AuthContext)
    participant LS as localStorage (dosha_guest_cache)
    participant SA as Supabase Auth (GoTrue)
    participant SDB as Supabase PostgreSQL

    Note over U,SDB: Registration / Login
    U->>SA: supabase.auth.signUp() / signInWithPassword()
    SA-->>U: Session (access_token JWT, user.id)
    SA-->>SDB: [On signUp] Trigger on_auth_user_created -> INSERT public.profiles
    SA-->>U: onAuthStateChange(SIGNED_IN)
    U->>LS: readGuestCache()
    alt Pending guest cache with assessmentId
        U->>SDB: supabase.rpc("claim_guest_assessment", {p_guest_session_id, p_assessment_id})
        SDB-->>U: {success: true, assessment_id, dominant_dosha}
        U->>LS: clearGuestCache()
    else Pending guest cache without assessmentId
        U->>SDB: INSERT public.dosha_assessments + UPDATE public.profiles
        U->>LS: clearGuestCache()
    end
    U->>SDB: SELECT * FROM public.profiles WHERE user_id = user.id
    SDB-->>U: Profile row -> AuthContext state
```

### 1.2 Dosha Assessment Submission & Prediction Lifecycle

```mermaid
sequenceDiagram
    participant A as Assessment.tsx
    participant API as Railway FastAPI (/health, /predict)
    participant LS as localStorage
    participant DS as doshaService.ts
    participant SDB as Supabase PostgreSQL

    A->>A: Validate 11 answers via AssessmentAnswersSchema (Zod)
    A->>API: GET /health (wakeBackend up to 3 retries)
    A->>API: POST /predict (11 answers + optional Bearer JWT)
    Note over API: Currently /predict runs XGBoost or rule-based fallback ONLY.<br/>It does NOT write to Supabase despite client comment.
    API-->>A: {primaryDosha, confidence, secondaryDosha, secondaryConfidence, keyTraits}
    alt Authenticated user
        A->>DS: saveAssessmentToSupabase(...)
        DS->>SDB: INSERT public.dosha_assessments (status='completed')
        DS->>SDB: UPDATE public.profiles (percentages, dominant_dosha, assessment_completed=true)
        A->>SDB: refreshProfile() -> SELECT public.profiles
    else Guest user
        A->>LS: writeGuestCache(...) -> generates guestSessionId
        A->>DS: saveGuestAssessmentToSupabase(...) [async background]
        DS->>SDB: INSERT public.dosha_assessments (user_id=NULL, guest_session_id)
        DS-->>LS: markGuestCacheSynced(assessmentId)
    end
```

### 1.3 Symptom Checker (AI Consultation) Lifecycle

```mermaid
sequenceDiagram
    participant SC as SymptomChecker.tsx
    participant EF as Supabase Edge Function (/functions/v1/symptom-checker)
    participant AI as Lovable AI Gateway (google/gemini-3-flash-preview)
    participant SDB as Supabase PostgreSQL

    SC->>SC: Validate via SymptomCheckerInputSchema + sanitizeText()
    SC->>EF: POST /functions/v1/symptom-checker (Authorization: Bearer VITE_SUPABASE_PUBLISHABLE_KEY)
    EF->>EF: Check <=50KB, strict keys, sanitize inputs
    EF->>AI: POST /v1/chat/completions (stream: true, LOVABLE_API_KEY)
    AI-->>EF: SSE delta stream
    EF-->>SC: text/event-stream chunks (rendered live via ReactMarkdown)
    alt Authenticated user AND fullResponse non-empty
        SC->>SDB: INSERT public.symptom_history (user_id, symptoms, dosha_type, additional_context, ai_response)
    end
```

---

## 2. Complete Endpoint & Operation Matrix

### 2.1 Railway FastAPI Endpoints (`backend/main.py`)

| Endpoint | Method | Input | Processing | Database | Operations | Output | Security |
|---|---|---|---|---|---|---|---|
| `/` | `GET` | None | Returns static API metadata | None | None | `{"message": "Dosha Prediction AI API", "version": "1.0.0"}` | Public + security headers middleware |
| `/health` | `GET` | None | Returns service status and lazy model flags | None | None | `{"status": "ok", "model_loaded": bool, "feature_columns_loaded": bool}` | Public (used by Railway healthcheck & frontend `wakeBackend()`) |
| `/predict` | `POST` | `AssessmentInput` (11 strict enum fields, max 1MB body) | Calls `ensure_model_loaded()`, one-hot encodes via `ENCODING_MAPS`, runs `dosha_model.pkl` (`XGBoost`) or `rule_based_predict()`, derives `keyTraits` | **None** *(note: `doshaApi.ts` comments suggest persistence, but `main.py` does not touch DB)* | None | `PredictionResponse`: `{primaryDosha, confidence, secondaryDosha, secondaryConfidence, keyTraits}` | Public; rate limited `30/minute` (`slowapi`); strict Pydantic `extra="forbid"` |
| `/current-dosha` | `GET` | Header `Authorization: Bearer <jwt>` | Calls `_get_user_id_from_token` (`GET {SUPABASE_URL}/auth/v1/user`), optionally enforces `email_confirmed_at` if `REQUIRE_EMAIL_VERIFICATION=true`, calls `_fetch_latest_assessment` | `public.dosha_assessments` (via Supabase PostgREST `/rest/v1/dosha_assessments`) | `SELECT * WHERE user_id = eq.{id} AND status = eq.completed ORDER BY created_at DESC LIMIT 1` | `{userId, dominantDosha, confidence, secondaryDosha, secondaryConfidence, vataScore, pittaScore, kaphaScore, keyTraits, status, assessmentId, assessedAt, updatedAt}` or `404` | Bearer JWT verified via Supabase Auth Admin API; PostgREST queried with `SUPABASE_SERVICE_ROLE_KEY`; rate limited `60/minute` |
| `/recommendations` | `GET` | Header `Authorization: Bearer <jwt>` | Verifies JWT via `_get_user_id_from_token`, fetches latest completed assessment, maps `dominant_dosha` to `DOSHA_RECOMMENDATIONS` dictionary | `public.dosha_assessments` (via Supabase PostgREST) | `SELECT * WHERE user_id = eq.{id} AND status = eq.completed ORDER BY created_at DESC LIMIT 1` | `{dominantDosha, secondaryDosha, tagline, element, description, dietGuidance, lifestyleRituals, herbalSupport, yogaAndPranayama, foodsToFavor, foodsToAvoid}` or `404` | Bearer JWT verified via Supabase Auth Admin API; rate limited `60/minute` |
| `/db-status` | `GET` | Header `Authorization: Bearer <secret>` or `X-Admin-Secret` | Calls `db_migrator.check_schema()` (via `asyncpg` if `DATABASE_URL` set, else PostgREST + RPC probe) | `information_schema.tables`, `information_schema.columns`, `information_schema.routines`, or `profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`, `claim_guest_assessment` | `SELECT` metadata / `limit=0` / probe RPC | `{connected, method, tables, missing_tables, missing_columns, functions, missing_functions, all_ready}` | Protected by `_require_admin_auth` (`ADMIN_SECRET` or fallback `SUPABASE_SERVICE_ROLE_KEY`) |
| `/run-migrations` | `POST` | Header `Authorization: Bearer <secret>` or `X-Admin-Secret` | Reads `supabase/migrations/all_in_one_setup.sql`, executes SQL via `asyncpg`, re-runs `check_schema_postgres` | All `public` tables, triggers, functions | DDL execution (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE`, `CREATE POLICY`, `CREATE FUNCTION`) | `{success, message, verification}` or `500` | Protected by `_require_admin_auth` |
| `/{rest_of_path}` | `OPTIONS` | Any path | Returns CORS preflight headers | None | None | `{"ok": true}` | Public |

---

### 2.2 Direct Frontend → Supabase Data & RPC Operations

| Endpoint / SDK Call | Method | Input | Processing | Database | Operations | Output | Security |
|---|---|---|---|---|---|---|---|
| `supabase.from("profiles").select("*").eq("user_id", userId).single()` (`AuthContext.tsx`) | `GET` (PostgREST) | `userId` (UUID) | Fetches user's profile on session boot, sign-in, and `refreshProfile()` | `public.profiles` | `SELECT` | `Profile` row | RLS: `auth.uid() = user_id` |
| `supabase.from("profiles").update(updates).eq("user_id", user.id)` (`AuthContext.tsx`, `Profile.tsx`) | `PATCH` (PostgREST) | `{full_name}` (validated by `ProfileUpdateSchema`) | Sanitizes & validates name, updates profile, refreshes React state | `public.profiles` | `UPDATE` (+ `update_profiles_updated_at` trigger) | Error or `null` | RLS: `auth.uid() = user_id` |
| `supabase.from("dosha_assessments").insert(payload).select("id").single()` + `profiles.update(...)` (`doshaService.ts:saveAssessmentToSupabase`) | `POST` + `PATCH` (PostgREST) | `PersistAssessmentParams` | Embeds `_ml_prediction` in `answers` JSONB, inserts completed assessment, computes V/P/K percentages, updates `profiles.dominant_dosha` & `assessment_completed=true` | `public.dosha_assessments`, `public.profiles` | `INSERT` (`dosha_assessments`), `UPDATE` (`profiles`) | `{id, error}` | RLS: `auth.uid() = user_id` |
| `supabase.from("dosha_assessments").insert(payload).select("id").maybeSingle()` (`doshaService.ts:saveGuestAssessmentToSupabase`) | `POST` (PostgREST) | `PersistGuestAssessmentParams` (`user_id: null`, `guest_session_id`) | Generates client UUID, embeds `_ml_prediction`, inserts guest assessment row | `public.dosha_assessments` | `INSERT` + `SELECT` (returning `id`) | `{id, error}` | `anon` role + RLS (`anon_guests_can_insert_assessment`; returning `id` requires `anon_guests_can_select_own_assessment`) |
| `supabase.rpc("claim_guest_assessment", {p_guest_session_id, p_assessment_id})` (`AuthContext.tsx:tryClaimGuestAssessment`) | `POST` (PostgREST RPC) | `p_guest_session_id`, `p_assessment_id` | Invoked on `SIGNED_IN` / `TOKEN_REFRESHED` / `getSession()`. Atomically locks unclaimed row (`FOR UPDATE SKIP LOCKED`), assigns `user_id = auth.uid()`, clears `guest_session_id`, updates `profiles` | `public.dosha_assessments`, `public.profiles` | `SELECT FOR UPDATE`, `UPDATE`, `INSERT ... ON CONFLICT DO UPDATE` | `{success, assessment_id, dominant_dosha}` or `{success: false, reason}` | `SECURITY DEFINER`, `GRANT EXECUTE TO authenticated`, checks `auth.uid() IS NOT NULL` |
| `supabase.from("dosha_assessments").select("*").eq("user_id", userId).eq("status", "completed").order("created_at", {ascending: false}).limit(1).maybeSingle()` (`doshaService.ts:fetchLatestUserDosha`) | `GET` (PostgREST) | `userId` | Used by `Dashboard.tsx` (assessment completion gate) and `Knowledge.tsx` (personalization banner/card) | `public.dosha_assessments` | `SELECT` | `UserDoshaRecord \| null` | RLS: `auth.uid() = user_id` |
| `supabase.from("dosha_assessments").select("*").eq("user_id", user.id).order("created_at", {ascending: false})` (`Profile.tsx:fetchUserData`) | `GET` (PostgREST) | `user.id` | Populates Profile History tab & total assessment count *(note: does not filter `status = 'completed'`)* | `public.dosha_assessments` | `SELECT` | `DoshaAssessment[]` | RLS: `auth.uid() = user_id` |
| `supabase.from("symptom_history").insert(...)` (`SymptomChecker.tsx`) | `POST` (PostgREST) | `user_id`, `symptoms`, `dosha_type`, `additional_context`, `ai_response` | Saves AI symptom checker output after SSE stream completes when user is logged in | `public.symptom_history` | `INSERT` | Error or success | RLS: `auth.uid() = user_id` |
| `supabase.from("symptom_history").select("*").eq("user_id", user.id).order("created_at", {ascending: false})` (`Profile.tsx`) | `GET` (PostgREST) | `user.id` | Populates Profile Symptom Log tab & AI Consults count | `public.symptom_history` | `SELECT` | `SymptomRecord[]` | RLS: `auth.uid() = user_id` |
| `supabase.from("user_engagement").select("*", {count: "exact", head: true}).eq("user_id", user.id)` (`Profile.tsx`) | `HEAD`/`GET` (PostgREST) | `user.id` | Queries engagement count *(result currently unused in UI)* | `public.user_engagement` | `SELECT COUNT(*)` | Count | RLS: `auth.uid() = user_id` |
| `supabase.from("profiles").select("id").limit(0)` & `dosha_assessments` (`doshaService.ts:checkDatabaseReadiness`) | `GET` (PostgREST) | None | Diagnostic readiness check utility | `public.profiles`, `public.dosha_assessments` | `SELECT` (limit 0) | `DatabaseReadinessReport` | Public/authenticated |

---

### 2.3 Supabase Auth & Edge Function Operations

| Endpoint / Call | Method | Input | Processing | Database | Operations | Output | Security |
|---|---|---|---|---|---|---|---|
| `supabase.auth.signUp` (`AuthContext.tsx`) | `POST` (`/auth/v1/signup`) | `email`, `password`, `options.data.full_name`, `emailRedirectTo` | Creates auth user, fires `on_auth_user_created` trigger on `auth.users` | `auth.users`, `public.profiles` (via trigger) | `INSERT` (`auth.users`, `public.profiles`) | `{data, error}` | Public + client Zod validation + optional Turnstile widget (UI placeholder only; token not verified server-side) |
| `supabase.auth.signInWithPassword` (`AuthContext.tsx`) | `POST` (`/auth/v1/token?grant_type=password`) | `email`, `password` | Verifies credentials, issues JWT, triggers `onAuthStateChange(SIGNED_IN)` & guest claim | `auth.users`, `auth.sessions` | `SELECT` / `INSERT` session | `{error}` | Client-side 5-attempt / 15-min lockout in `localStorage` |
| `supabase.auth.signOut` (`AuthContext.tsx`) | `POST` (`/auth/v1/logout`) | Current session | Revokes session, clears React profile state and `localStorage` guest cache | `auth.sessions` | `DELETE` | `void` | Authenticated session |
| `supabase.auth.resetPasswordForEmail` (`Auth.tsx`) | `POST` (`/auth/v1/recover`) | `email`, `redirectTo: /auth/callback?type=recovery` | Sends password recovery link; returns generic toast to prevent enumeration | `auth.users` | Token generation | Generic success UI | Public |
| `supabase.auth.updateUser({password})` (`AuthCallback.tsx`) | `PUT` (`/auth/v1/user`) | `password` (`PasswordUpdateSchema`) | Updates password during recovery session | `auth.users` | `UPDATE` | `{error}` | Recovery session token |
| `supabase.auth.resend({type: "signup", email})` (`Profile.tsx`) | `POST` (`/auth/v1/resend`) | `email` | Resends signup confirmation email | `auth.users` | Resend email | `{error}` | Client-side rate limit (60s cooldown, max 5/hr in `localStorage`) |
| `POST /functions/v1/symptom-checker` (`SymptomChecker.tsx` → `supabase/functions/symptom-checker/index.ts`) | `POST` | `{symptoms, doshaType, additionalContext}` (max 50KB) | Sanitizes input, calls Lovable AI Gateway (`google/gemini-3-flash-preview`) with Ayurvedic system prompt | None inside Edge Function (`SymptomChecker.tsx` writes `symptom_history` directly after stream) | None inside Edge Function | `text/event-stream` (OpenAI-compatible SSE chunks) | `verify_jwt = false` in `supabase/config.toml`; frontend sends `VITE_SUPABASE_PUBLISHABLE_KEY` |

---

## 3. Indirect Context Dependencies & Audit of Non-Existent Pipelines

1. **Dosha-to-Personalization Indirect Dependencies:**
   - **Dashboard (`Dashboard.tsx`):** Before rendering, calls `fetchLatestUserDosha(user.id)` (and falls back to `profile.dominant_dosha`) to enforce the completion gate (redirects to `/assessment` if no completed assessment) and select rituals/foods/tips.
   - **Knowledge (`Knowledge.tsx`):** Calls `fetchLatestUserDosha(user.id)` (or falls back to `profile.dominant_dosha`, then `readGuestCache()`) to populate `PersonalizedDoshaCard` and auto-select the active Dosha tab.
   - **Symptom Checker (`SymptomChecker.tsx`):** Pre-populates `doshaType` from `profile.dominant_dosha` (loaded via `AuthContext` on login) before sending the prompt to the `symptom-checker` Edge Function.
   - **FastAPI `/recommendations`:** Indirectly queries `public.dosha_assessments` (via `_fetch_latest_assessment(user_id)`) before returning Dosha-specific diet, rituals, herbs, and yoga guidance. *(Note: `src/lib/doshaApi.ts` defines `getCurrentDosha()` and `getRecommendations()`, though current UI pages mostly read directly via `doshaService.ts` and `doshaRecommendations.ts`.)*
2. **Features Explicitly Verified as Absent in This Repository:**
   - **Persistent Conversational Chatbot / Bounded Memory:** No `conversations` or `messages` tables exist; `SymptomChecker` is single-turn stateless streaming + flat `symptom_history` logging.
   - **RAG / Vector Search / Pinecone / pgvector:** No vector store, embedding generation, or similarity search endpoints exist.
   - **Neo4j Knowledge Graph:** No Neo4j driver, Cypher queries, or graph retrieval endpoints exist.
   - **Mistral API:** Not referenced anywhere.
