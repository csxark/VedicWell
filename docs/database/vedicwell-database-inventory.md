# VedicWell — Complete Database Inventory

**Audit Scope:** Full repository inspection (`supabase/migrations/`, `backend/db_migrator.py`, `backend/main.py`, `src/integrations/supabase/types.ts`, and all frontend/backend query sites)  
**Audit Date:** 2026-12-03  
**Source Database:** Supabase PostgreSQL (Project ID in `supabase/config.toml`: `jpcjqozuhsmloeugijsa`)  
**Target Database:** Neon PostgreSQL (Phase 1+)

---

## 1. Executive Summary of Database Objects

| Object Category | Count / Status | Details |
|---|---|---|
| **Application Schemas** | 1 (`public`) | References Supabase-managed `auth` schema (`auth.users`, `auth.uid()`) |
| **Application Tables** | 4 | `profiles`, `dosha_assessments`, `symptom_history`, `user_engagement` |
| **Views / Materialized Views** | 0 | None defined in migrations or TypeScript types |
| **Custom Enums / Composite Types** | 0 | Domain constraints are enforced via `TEXT` + `CHECK` constraints |
| **Sequences / Identity Columns** | 0 | All primary keys use `UUID DEFAULT gen_random_uuid()` |
| **Explicit Secondary Indexes** | 1 | `idx_dosha_assessments_guest_session` (partial index) |
| **Stored Functions** | 3 | `update_updated_at_column()`, `handle_new_user()`, `claim_guest_assessment(TEXT, UUID)` |
| **Triggers** | 5 | 4 `BEFORE UPDATE` timestamp triggers on `public.*`; 1 `AFTER INSERT` trigger on `auth.users` |
| **Extensions** | 0 explicitly declared | Relies on built-in `gen_random_uuid()` (PostgreSQL 13+). `pgvector` is **not** used |
| **RLS-Enabled Tables** | 4 of 4 | All 4 `public` tables have `ENABLE ROW LEVEL SECURITY` |
| **Database Roles Referenced** | 3 | `anon`, `authenticated` (explicitly granted), `service_role` (implicit bypass in Supabase) |

> **Live Row Count Notice:** Neither `DATABASE_URL` nor `SUPABASE_SERVICE_ROLE_KEY` is stored in the local repository (`.env` only contains `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_DOSHA_API_URL`). Live row counts, live PostgreSQL version, and live database size will be captured directly from the source database during Phase 3 pre-migration verification.

---

## 2. Schemas

| Schema | Owner / Management | Role in VedicWell | Neon Migration Disposition |
|---|---|---|---|
| `public` | Application-owned | Houses all 4 application tables, 3 functions, 1 explicit index, and 4 update triggers | **Migrate** all tables, constraints, indexes, and compatible functions/triggers to Neon `public` |
| `auth` | Supabase-managed (GoTrue) | Hosts `auth.users`, `auth.uid()`, `auth.jwt()`, and trigger `on_auth_user_created` | **Do NOT migrate** raw `auth` schema into Neon. Replace FK/trigger/RLS coupling per the Auth Strategy in `supabase-to-neon-migration-plan.md` |
| `storage`, `realtime`, `supabase_functions`, `extensions` | Supabase-managed | Not referenced by application SQL or queries (`supabase.storage` and `supabase.channel` are unused) | **Do NOT copy** into Neon |

---

## 3. Migration Files & Schema Drift Analysis

Six SQL files exist under `supabase/migrations/`. They are **not strictly aligned**, which creates a critical schema verification requirement before Phase 2/3:

| File | Purpose | Key Additions / Differences |
|---|---|---|
| `20260206082125_971115c2-3421-4f25-b525-d3e795b46e2d.sql` | Initial schema | Creates `profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`, initial RLS, `update_updated_at_column()`, `handle_new_user()`, `on_auth_user_created` |
| `20260915160000_add_ml_prediction_columns.sql` | ML columns | Adds `confidence`, `secondary_dosha`, `secondary_confidence`, `prediction_source` (default `'simple'`), `key_traits` to `dosha_assessments` |
| `20261015000000_guest_assessment_support.sql` | Guest support | Drops `NOT NULL` on `dosha_assessments.user_id`; adds `guest_session_id`, `claimed_at`, `original_guest_session_id`; adds `idx_dosha_assessments_guest_session`; adds `dosha_assessments_owner_check`; adds `anon` INSERT policy & `authenticated` UPDATE policy; creates `claim_guest_assessment` |
| `002_fix_auth_timestamps_and_constraints.sql` | Timestamps & gates | Adds `updated_at` + triggers to all 4 tables; adds `status` (`'in_progress'`, `'completed'`) to `dosha_assessments`; adds `assessment_completed` to `profiles`; backfills and adds `NOT NULL` + defaults on `confidence` (`0.0`), `prediction_source` (`'api'`), `key_traits` (`'[]'::jsonb`); runs `UPDATE auth.users SET email_confirmed_at = now()`; updates `claim_guest_assessment` to set `status = 'completed'` and `profiles.assessment_completed = true` |
| `003_strict_validation_and_integrity.sql` | Strict `CHECK` constraints | Drops & recreates stricter `CHECK` constraints across all 4 tables (e.g., `status IN ('completed', 'in_progress', 'draft')`, mixed-case `dominant_dosha` on `dosha_assessments`, no-HTML regex `!~ '<[^>]+>'`, percentage ranges `0..100`, non-negative scores); updates `GRANT` statements |
| `all_in_one_setup.sql` | Idempotent bootstrap script (used by `backend/db_migrator.py`) | **Drift warning:** Combines `20260206`, `20260915`, `20261015`, plus `DELETE` RLS policies and `anon_guests_can_select_own_assessment` policy, **but omits** `002` (`updated_at` on 3 tables, `status`, `assessment_completed`, `NOT NULL` defaults) and **omits** `003` strict `CHECK` constraints |

> **Important Drift Findings:**
> 1. `backend/db_migrator.py` (`REQUIRED_DOSHA_COLUMNS`) and `src/integrations/supabase/types.ts` both expect `status`, `updated_at` (on all 4 tables), and `profiles.assessment_completed` from Migration `002`. Yet `backend/db_migrator.py` loads `all_in_one_setup.sql`, which lacks those columns!
> 2. `all_in_one_setup.sql` includes `anon_guests_can_select_own_assessment`, whereas `20261015000000` omits it (and `docs/INTEGRATION_PLAN.md` notes it was intentionally removed). However, `src/lib/doshaService.ts:130` executes `.insert(payload).select("id").maybeSingle()` as `anon`, which in PostgREST requires `SELECT` permission + RLS policy to return `id`.
> 3. Before Phase 2 schema creation in Neon, the live Supabase schema (`information_schema` and `pg_catalog`) must be inspected to confirm which exact migration combination is active in production.

---

## 4. Detailed Table Inventory

### 4.1 `public.profiles`

- **Purpose:** Stores user profile details, latest normalized Dosha constitution percentages, dominant Dosha summary, and assessment completion state.
- **Contains User-Specific / PII Data:** **Yes** (`user_id`, `full_name`, `avatar_url`, Dosha wellness profile).
- **Approximate Row Count:** Unknown from repo inspection (to be queried in Phase 3).
- **Components & Endpoints:**
  - **Frontend Read:** `src/contexts/AuthContext.tsx` (`fetchProfile` via `supabase.from("profiles").select("*").eq("user_id", userId).single()`), consumed by `Profile.tsx`, `Dashboard.tsx`, `Knowledge.tsx`, `Navbar.tsx`, `SymptomChecker.tsx`. Also `src/lib/doshaService.ts` (`checkDatabaseReadiness`).
  - **Frontend Write:** `src/contexts/AuthContext.tsx` (`updateProfile` — updates `full_name` from `Profile.tsx`); `src/lib/doshaService.ts` (`saveAssessmentToSupabase` — updates `dominant_dosha`, `vata_percentage`, `pitta_percentage`, `kapha_percentage`, `assessment_completed`, `updated_at`).
  - **Backend Read/Write:** None directly in `backend/main.py` (`backend/db_migrator.py` checks table existence only).
  - **Database Trigger/RPC Writes:** `public.handle_new_user()` (on `auth.users` insert) and `public.claim_guest_assessment()`.

| Column | PostgreSQL Type | Nullable | Default | Constraints |
|---|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `gen_random_uuid()` | `PRIMARY KEY` |
| `user_id` | `uuid` | `NOT NULL` | — | `UNIQUE`, `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `full_name` | `text` | `NULL` | `NULL` | `003`: `CHECK (full_name IS NULL OR (length(trim(full_name)) >= 2 AND length(full_name) <= 60))`, `CHECK (full_name IS NULL OR full_name !~ '<[^>]+>')` |
| `avatar_url` | `text` | `NULL` | `NULL` | None |
| `dominant_dosha` | `text` | `NULL` | `NULL` | `CHECK (dominant_dosha IS NULL OR dominant_dosha IN ('vata', 'pitta', 'kapha'))` |
| `vata_percentage` | `integer` | `NULL` | `0` | `003`: `CHECK (vata_percentage >= 0 AND vata_percentage <= 100)` |
| `pitta_percentage` | `integer` | `NULL` | `0` | `003`: `CHECK (pitta_percentage >= 0 AND pitta_percentage <= 100)` |
| `kapha_percentage` | `integer` | `NULL` | `0` | `003`: `CHECK (kapha_percentage >= 0 AND kapha_percentage <= 100)` |
| `assessment_completed` | `boolean` | `NOT NULL` (in `002`) | `false` | Added in `002` |
| `created_at` | `timestamp with time zone` | `NOT NULL` | `now()` | — |
| `updated_at` | `timestamp with time zone` | `NOT NULL` | `now()` | Auto-updated via `update_profiles_updated_at` trigger |

- **Constraints:**
  - PK: `profiles_pkey (id)`
  - Unique: `profiles_user_id_key (user_id)`
  - FK: `profiles_user_id_fkey (user_id) -> auth.users(id) ON DELETE CASCADE`
  - Checks: `profiles_full_name_length_check`, `profiles_full_name_no_html_check`, `profiles_dominant_dosha_check`, `profiles_vata_percentage_range_check`, `profiles_pitta_percentage_range_check`, `profiles_kapha_percentage_range_check`

---

### 4.2 `public.dosha_assessments`

- **Purpose:** Authoritative historical log of all Dosha assessments (authenticated and guest), storing 11-question answers, heuristic count scores, XGBoost ML predictions, completion status, and guest claim audit metadata.
- **Contains User-Specific / PII Data:** **Yes** (`user_id`, `guest_session_id`, `original_guest_session_id`, health/constitutional answers & predictions).
- **Approximate Row Count:** Unknown from repo inspection (to be queried in Phase 3).
- **Components & Endpoints:**
  - **Frontend Read:** `src/lib/doshaService.ts` (`fetchLatestUserDosha`, `fetchUserDoshaHistory`, `checkDatabaseReadiness`), `src/pages/Profile.tsx` (direct `supabase.from("dosha_assessments").select("*")`). Consumed by `Dashboard.tsx`, `Knowledge.tsx`, `Profile.tsx`.
  - **Frontend Write:** `src/lib/doshaService.ts` (`saveAssessmentToSupabase` for authenticated users; `saveGuestAssessmentToSupabase` for `anon` guests), triggered from `Assessment.tsx` and `AuthContext.tsx` (fallback guest claim).
  - **Backend Read:** `backend/main.py` (`_fetch_latest_assessment` via Supabase PostgREST using `SUPABASE_SERVICE_ROLE_KEY`), serving `GET /current-dosha` and `GET /recommendations`. Also checked by `backend/db_migrator.py`.
  - **Database RPC Read/Write:** `public.claim_guest_assessment(p_guest_session_id, p_assessment_id)` (`SELECT ... FOR UPDATE SKIP LOCKED`, `UPDATE`).

| Column | PostgreSQL Type | Nullable | Default | Constraints |
|---|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `gen_random_uuid()` | `PRIMARY KEY` |
| `user_id` | `uuid` | `NULL` (since `20261015`) | `NULL` | `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `dominant_dosha` | `text` | `NOT NULL` | — | `003`: `CHECK (dominant_dosha IN ('vata', 'pitta', 'kapha', 'Vata', 'Pitta', 'Kapha'))` (initially lowercase only) |
| `vata_score` | `integer` | `NOT NULL` | `0` | `003`: `CHECK (vata_score >= 0)` |
| `pitta_score` | `integer` | `NOT NULL` | `0` | `003`: `CHECK (pitta_score >= 0)` |
| `kapha_score` | `integer` | `NOT NULL` | `0` | `003`: `CHECK (kapha_score >= 0)` |
| `answers` | `jsonb` | `NOT NULL` | `'{}'::jsonb` | Contains 11 answers + `_ml_prediction` object |
| `confidence` | `double precision` | `NOT NULL` (in `002`) | `0.0` (in `002`) | `003`: `CHECK (confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0))` |
| `secondary_dosha` | `text` | `NULL` | `NULL` | `003`: `CHECK (secondary_dosha IS NULL OR secondary_dosha IN ('vata', 'pitta', 'kapha', 'Vata', 'Pitta', 'Kapha'))` |
| `secondary_confidence` | `double precision` | `NULL` | `NULL` | `003`: `CHECK (secondary_confidence IS NULL OR (secondary_confidence >= 0.0 AND secondary_confidence <= 1.0))` |
| `prediction_source` | `text` | `NOT NULL` (in `002`) | `'api'` (`'simple'` in `20260915`) | `002`: `CHECK (prediction_source IN ('api', 'local', 'simple'))` |
| `key_traits` | `jsonb` | `NOT NULL` (in `002`) | `'[]'::jsonb` | JSON array of up to 4 trait strings |
| `status` | `text` | `NOT NULL` | `'completed'` | Added in `002`; `003`: `CHECK (status IN ('completed', 'in_progress', 'draft'))` |
| `guest_session_id` | `text` | `NULL` | `NULL` | Cleared (`NULL`) upon successful claim |
| `claimed_at` | `timestamp with time zone` | `NULL` | `NULL` | Set on guest claim |
| `original_guest_session_id` | `text` | `NULL` | `NULL` | Audit trail of original `guest_session_id` |
| `created_at` | `timestamp with time zone` | `NOT NULL` | `now()` | — |
| `updated_at` | `timestamp with time zone` | `NOT NULL` | `now()` | Added in `002`; auto-updated via `update_dosha_assessments_updated_at` |

- **Table-Level Constraints & Indexes:**
  - PK: `dosha_assessments_pkey (id)`
  - FK: `dosha_assessments_user_id_fkey (user_id) -> auth.users(id) ON DELETE CASCADE`
  - Table Check: `dosha_assessments_owner_check CHECK (user_id IS NOT NULL OR guest_session_id IS NOT NULL)`
  - Partial Index: `idx_dosha_assessments_guest_session ON public.dosha_assessments(guest_session_id) WHERE guest_session_id IS NOT NULL`

---

### 4.3 `public.symptom_history`

- **Purpose:** Stores AI symptom checker prompts, selected Dosha, optional lifestyle context, and complete AI-generated Ayurvedic guidance for authenticated users.
- **Contains User-Specific / PII Data:** **Yes** (`user_id`, health symptom descriptions, AI health recommendations).
- **Approximate Row Count:** Unknown from repo inspection (to be queried in Phase 3).
- **Components & Endpoints:**
  - **Frontend Read:** `src/pages/Profile.tsx` (`supabase.from("symptom_history").select("*").eq("user_id", user.id).order("created_at", { ascending: false })`).
  - **Frontend Write:** `src/components/symptom-checker/SymptomChecker.tsx` (`supabase.from("symptom_history").insert(...)`) after streaming response completes from the `symptom-checker` Edge Function when `user` is signed in.
  - **Backend Read/Write:** None (`backend/db_migrator.py` checks table existence only).

| Column | PostgreSQL Type | Nullable | Default | Constraints |
|---|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `gen_random_uuid()` | `PRIMARY KEY` |
| `user_id` | `uuid` | `NOT NULL` | — | `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `symptoms` | `text` | `NOT NULL` | — | `003`: `CHECK (length(trim(symptoms)) >= 3 AND length(symptoms) <= 2000)`, `CHECK (symptoms !~ '<[^>]+>')` |
| `dosha_type` | `text` | `NULL` | `NULL` | `003`: `CHECK (dosha_type IS NULL OR dosha_type IN ('vata', 'pitta', 'kapha', 'tridosha', 'Unknown'))` |
| `additional_context` | `text` | `NULL` | `NULL` | None at DB level (Zod/Pydantic limit `<= 1000` chars) |
| `ai_response` | `text` | `NULL` | `NULL` | Full markdown text streamed from AI Gateway |
| `created_at` | `timestamp with time zone` | `NOT NULL` | `now()` | — |
| `updated_at` | `timestamp with time zone` | `NOT NULL` | `now()` | Added in `002`; auto-updated via `update_symptom_history_updated_at` |

---

### 4.4 `public.user_engagement`

- **Purpose:** Designed to record user application activity events (`activity_type`, `activity_data`).
- **Contains User-Specific / PII Data:** **Yes** (`user_id`, behavioral activity payload).
- **Approximate Row Count:** Unknown from repo inspection (likely 0 or minimal; no active `INSERT` call exists in current `src/` or `backend/`).
- **Components & Endpoints:**
  - **Frontend Read:** `src/pages/Profile.tsx:132` (`supabase.from("user_engagement").select("*", { count: "exact", head: true }).eq("user_id", user.id)` — note that `engagementCount` is currently unused in `Profile.tsx`).
  - **Frontend/Backend Write:** None found in current codebase.
  - **Backend Check:** `backend/db_migrator.py` checks table existence.

| Column | PostgreSQL Type | Nullable | Default | Constraints |
|---|---|---|---|---|
| `id` | `uuid` | `NOT NULL` | `gen_random_uuid()` | `PRIMARY KEY` |
| `user_id` | `uuid` | `NOT NULL` | — | `REFERENCES auth.users(id) ON DELETE CASCADE` |
| `activity_type` | `text` | `NOT NULL` | — | `003`: `CHECK (length(trim(activity_type)) > 0)` |
| `activity_data` | `jsonb` | `NULL` | `'{}'::jsonb` | None |
| `created_at` | `timestamp with time zone` | `NOT NULL` | `now()` | — |
| `updated_at` | `timestamp with time zone` | `NOT NULL` | `now()` | Added in `002`; auto-updated via `update_user_engagement_updated_at` |

---

## 5. Functions, Stored Procedures, and Triggers

### 5.1 Functions

| Function | Signature | Security / Attributes | Behavior | Neon Compatibility |
|---|---|---|---|---|
| `public.update_updated_at_column()` | `() RETURNS TRIGGER` | `LANGUAGE plpgsql`, `SET search_path = public` | Sets `NEW.updated_at = now(); RETURN NEW;` | **100% compatible** with Neon |
| `public.handle_new_user()` | `() RETURNS TRIGGER` | `LANGUAGE plpgsql SECURITY DEFINER`, `SET search_path = public` | Inserts `(user_id, full_name)` into `public.profiles` using `NEW.id` and `NEW.raw_user_meta_data->>'full_name'` (`ON CONFLICT (user_id) DO NOTHING` in `all_in_one_setup.sql`) | **Incompatible as a trigger on `auth.users`** in Neon because `auth.users` does not exist in Neon. Must move profile auto-creation to FastAPI/user provisioning |
| `public.claim_guest_assessment(p_guest_session_id, p_assessment_id)` | `(TEXT, UUID) RETURNS JSONB` | `LANGUAGE plpgsql SECURITY DEFINER`, `SET search_path = public` | Uses `v_uid := auth.uid()`, locks unclaimed row via `FOR UPDATE SKIP LOCKED`, assigns `user_id = v_uid`, sets `status = 'completed'`, `claimed_at = now()`, `original_guest_session_id = p_guest_session_id`, `guest_session_id = NULL`, and upserts `public.profiles` | **Requires adaptation**: uses `auth.uid()`. In Neon, pass `p_user_id UUID` from verified FastAPI backend (or session GUC `current_setting(...)`), or implement directly in FastAPI service transaction |

### 5.2 Triggers

| Trigger Name | Table | Timing / Event | Executes |
|---|---|---|---|
| `update_profiles_updated_at` | `public.profiles` | `BEFORE UPDATE` (`FOR EACH ROW`) | `public.update_updated_at_column()` |
| `update_dosha_assessments_updated_at` | `public.dosha_assessments` | `BEFORE UPDATE` (`FOR EACH ROW`) | `public.update_updated_at_column()` (added in `002`) |
| `update_symptom_history_updated_at` | `public.symptom_history` | `BEFORE UPDATE` (`FOR EACH ROW`) | `public.update_updated_at_column()` (added in `002`) |
| `update_user_engagement_updated_at` | `public.user_engagement` | `BEFORE UPDATE` (`FOR EACH ROW`) | `public.update_updated_at_column()` (added in `002`) |
| `on_auth_user_created` | `auth.users` | `AFTER INSERT` (`FOR EACH ROW`) | `public.handle_new_user()` (Supabase-only; cannot attach to `auth.users` in Neon) |

---

## 6. Row Level Security (RLS) Policies & Role Grants

### 6.1 RLS Policies Across Tables

| Table | Policy Name | Command | Target Role | Expression (`USING` / `WITH CHECK`) |
|---|---|---|---|---|
| `public.profiles` | `Users can view their own profile` | `SELECT` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.profiles` | `Users can insert their own profile` | `INSERT` | `public` (all) | `WITH CHECK (auth.uid() = user_id)` |
| `public.profiles` | `Users can update their own profile` | `UPDATE` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.profiles` | `Users can delete their own profile` *(in `all_in_one_setup.sql` only)* | `DELETE` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.dosha_assessments` | `Users can view their own assessments` | `SELECT` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.dosha_assessments` | `Users can create their own assessments` | `INSERT` | `public` (all) | `WITH CHECK (auth.uid() = user_id)` |
| `public.dosha_assessments` | `Authenticated users can update their own assessments` | `UPDATE` | `authenticated` | `USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id)` |
| `public.dosha_assessments` | `Users can delete their own assessments` *(in `all_in_one_setup.sql` only)* | `DELETE` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.dosha_assessments` | `anon_guests_can_insert_assessment` | `INSERT` | `anon` | `WITH CHECK (user_id IS NULL AND guest_session_id IS NOT NULL AND claimed_at IS NULL)` |
| `public.dosha_assessments` | `anon_guests_can_select_own_assessment` *(in `all_in_one_setup.sql` only — security concern)* | `SELECT` | `anon` | `USING (user_id IS NULL AND guest_session_id IS NOT NULL AND claimed_at IS NULL)` |
| `public.symptom_history` | `Users can view their own symptom history` | `SELECT` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.symptom_history` | `Users can create their own symptom records` | `INSERT` | `public` (all) | `WITH CHECK (auth.uid() = user_id)` |
| `public.symptom_history` | `Users can delete their own symptom records` *(in `all_in_one_setup.sql` only)* | `DELETE` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.user_engagement` | `Users can view their own engagement` | `SELECT` | `public` (all) | `USING (auth.uid() = user_id)` |
| `public.user_engagement` | `Users can create their own engagement records` | `INSERT` | `public` (all) | `WITH CHECK (auth.uid() = user_id)` |
| `public.user_engagement` | `Users can delete their own engagement records` *(in `all_in_one_setup.sql` only)* | `DELETE` | `public` (all) | `USING (auth.uid() = user_id)` |

> **Security Risk Identified in `all_in_one_setup.sql`:** `anon_guests_can_select_own_assessment` allows any `anon` caller to `SELECT` **all** unclaimed guest rows (`user_id IS NULL AND guest_session_id IS NOT NULL AND claimed_at IS NULL`), leaking other guests' `id` and `guest_session_id` values! Moving persistence behind FastAPI + Neon eliminates anonymous direct PostgREST access entirely.

### 6.2 Role Grants

From `002_fix_auth_timestamps_and_constraints.sql` and `003_strict_validation_and_integrity.sql`:
- `GRANT USAGE ON SCHEMA public TO anon, authenticated;`
- `GRANT SELECT, INSERT, UPDATE ON TABLE public.profiles TO authenticated;` *(note `002` granted `ALL`, `003` narrowed to `SELECT, INSERT, UPDATE`)*
- `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.dosha_assessments TO authenticated;`
- `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.symptom_history TO authenticated;`
- `GRANT SELECT, INSERT ON TABLE public.user_engagement TO authenticated;`
- `GRANT INSERT, SELECT ON TABLE public.dosha_assessments TO anon;`
- `GRANT EXECUTE ON FUNCTION public.claim_guest_assessment(TEXT, UUID) TO authenticated;`

---

## 7. Non-PostgreSQL / External Data Stores Verification

| Technology | Status in Repository | Evidence |
|---|---|---|
| **XGBoost ML Model** | **Active** | `backend/dosha_model.pkl` (~29.3 MB), loaded lazily in `backend/main.py` |
| **Lovable AI Gateway (`google/gemini-3-flash-preview`)** | **Active** | `supabase/functions/symptom-checker/index.ts` calling `https://ai.gateway.lovable.dev/v1/chat/completions` with `LOVABLE_API_KEY` |
| **Static Ayurvedic Knowledge Corpus** | **Active** | `src/data/knowledge/*.ts` (bundled directly in frontend TypeScript) |
| **Client-Side Guest Cache** | **Active** | `src/lib/guestDoshaCache.ts` (`localStorage` key `dosha_guest_cache`, 7-day TTL) |
| **Mistral API** | **Not present** | Zero references in codebase |
| **RAG Pipeline / Embeddings** | **Not present** | Zero references in codebase |
| **Pinecone / pgvector** | **Not present** | Zero references in codebase |
| **Neo4j Knowledge Graph** | **Not present** | Zero references in codebase |
| **Conversation History / Bounded Memory** | **Not present** | Symptom checker is single-turn SSE, stored as flat rows in `public.symptom_history` |
