# VedicWell — Database & System Architecture

**Audit Date:** 2026-12-03  
**Scope:** Current architecture vs. target Neon PostgreSQL architecture  

---

## 1. Current System Architecture

Today, VedicWell splits database access between **direct browser-to-Supabase SDK calls** (PostgREST + RPC + GoTrue Auth) and **server-to-Supabase REST calls** from the Railway-hosted FastAPI service.

```mermaid
flowchart LR
    Browser["React 18 + TypeScript SPA<br/>(Vite / Browser)"]
    LocalCache["localStorage<br/>(dosha_guest_cache)"]
    FastAPI["Railway FastAPI Service<br/>(backend/main.py + XGBoost)"]
    SupaAuth["Supabase Auth<br/>(GoTrue: /auth/v1/*)"]
    SupaDB["Supabase PostgreSQL<br/>(PostgREST + RLS + RPC)"]
    SupaEdge["Supabase Edge Function<br/>(symptom-checker / Deno)"]
    LovableAI["Lovable AI Gateway<br/>(google/gemini-3-flash-preview)"]

    Browser <--> LocalCache
    Browser -- "POST /predict, GET /health,<br/>GET /current-dosha, GET /recommendations<br/>(Bearer Supabase JWT)" --> FastAPI
    Browser -- "signUp, signIn, signOut,<br/>resetPassword, updateUser" --> SupaAuth
    Browser -- "Direct supabase.from() &<br/>supabase.rpc() (Anon Key / User JWT)" --> SupaDB
    Browser -- "POST /functions/v1/symptom-checker<br/>(SSE Streaming, Anon Key)" --> SupaEdge
    SupaEdge -- "HTTPS + LOVABLE_API_KEY" --> LovableAI
    FastAPI -- "GET /auth/v1/user<br/>(JWT verification)" --> SupaAuth
    FastAPI -- "GET /rest/v1/dosha_assessments<br/>(SUPABASE_SERVICE_ROLE_KEY)" --> SupaDB
    FastAPI -. "Optional asyncpg<br/>(db_migrator.py)" .-> SupaDB
```

### Key Architectural Observations

1. **Dual Database Access Path:**
   - **Frontend (`supabase-js`)** reads and writes `profiles`, `dosha_assessments`, `symptom_history`, and `user_engagement` directly via Supabase PostgREST, and calls `claim_guest_assessment` via `supabase.rpc()`.
   - **Backend (`FastAPI`)** currently **never writes** to the database during `/predict` (despite a comment in `src/lib/doshaApi.ts:66-67` claiming otherwise); it only **reads** `dosha_assessments` via Supabase's PostgREST API using `SUPABASE_SERVICE_ROLE_KEY` for `GET /current-dosha` and `GET /recommendations`.
   - `backend/db_migrator.py` is the only module using `asyncpg` directly against `DATABASE_URL`, and only for `/db-status`, `/run-migrations`, and startup schema verification.
2. **Authentication Coupling:**
   - `auth.users` in Supabase's managed `auth` schema is the foreign-key parent of all 4 `public` tables (`user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE`).
   - `on_auth_user_created` is an `AFTER INSERT ON auth.users` trigger that inserts rows into `public.profiles`.
   - Every RLS policy in `public` calls `auth.uid()`.
3. **AI / Knowledge Stack Reality Check:**
   - **AI Symptom Checker** runs in `supabase/functions/symptom-checker/index.ts` (Deno), calling `https://ai.gateway.lovable.dev/v1/chat/completions` (`google/gemini-3-flash-preview`). It is single-turn and stateless; responses are saved client-side into `public.symptom_history` if authenticated.
   - **Knowledge Base** (`src/data/knowledge/*.ts`) is purely static client-side TypeScript data (no DB tables, no RAG, no embeddings).
   - **Mistral API, Pinecone, pgvector, Neo4j, and multi-turn conversational memory** are **not implemented** anywhere in this repository.

---

## 2. Entity Relationship Diagram (Current Supabase Schema)

```mermaid
erDiagram
    AUTH_USERS["auth.users (Supabase Managed)"] {
        uuid id PK
        text email
        timestamptz email_confirmed_at
        jsonb raw_user_meta_data
    }

    PROFILES["public.profiles"] {
        uuid id PK
        uuid user_id FK "UNIQUE, NOT NULL"
        text full_name "2-60 chars, no HTML"
        text avatar_url "nullable, unused"
        text dominant_dosha "vata|pitta|kapha"
        int vata_percentage "0-100"
        int pitta_percentage "0-100"
        int kapha_percentage "0-100"
        boolean assessment_completed "NOT NULL default false"
        timestamptz created_at
        timestamptz updated_at
    }

    DOSHA_ASSESSMENTS["public.dosha_assessments"] {
        uuid id PK
        uuid user_id FK "NULLABLE for guests"
        text dominant_dosha "vata|pitta|kapha (mixed case in 003)"
        int vata_score ">= 0"
        int pitta_score ">= 0"
        int kapha_score ">= 0"
        jsonb answers "11 answers + _ml_prediction"
        double confidence "0.0-1.0, NOT NULL"
        text secondary_dosha "nullable"
        double secondary_confidence "0.0-1.0, nullable"
        text prediction_source "api|local|simple"
        jsonb key_traits "NOT NULL default []"
        text status "completed|in_progress|draft"
        text guest_session_id "nullable, indexed"
        timestamptz claimed_at "nullable"
        text original_guest_session_id "nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    SYMPTOM_HISTORY["public.symptom_history"] {
        uuid id PK
        uuid user_id FK "NOT NULL"
        text symptoms "3-2000 chars, no HTML"
        text dosha_type "vata|pitta|kapha|tridosha|Unknown"
        text additional_context "nullable"
        text ai_response "markdown response"
        timestamptz created_at
        timestamptz updated_at
    }

    USER_ENGAGEMENT["public.user_engagement"] {
        uuid id PK
        uuid user_id FK "NOT NULL"
        text activity_type "non-empty"
        jsonb activity_data "default {}"
        timestamptz created_at
        timestamptz updated_at
    }

    AUTH_USERS ||--o| PROFILES : "user_id (trigger on_auth_user_created)"
    AUTH_USERS ||--o{ DOSHA_ASSESSMENTS : "user_id (nullable for guests)"
    AUTH_USERS ||--o{ SYMPTOM_HISTORY : "user_id"
    AUTH_USERS ||--o{ USER_ENGAGEMENT : "user_id"
```

---

## 3. Database Relationship & Dependency Mapping

| Parent | Child | Cardinality | Constraint / Mechanism | Impact of Moving to Neon |
|---|---|---|---|---|
| `auth.users(id)` | `public.profiles(user_id)` | 1 : 0..1 | `UNIQUE` + `FK ON DELETE CASCADE` + trigger `on_auth_user_created` | `auth.users` does not exist in Neon. Must drop FK to `auth.users` (keep `user_id UUID UNIQUE NOT NULL` indexed) and auto-create profiles in FastAPI (`INSERT ... ON CONFLICT DO NOTHING`) upon authenticated access or registration |
| `auth.users(id)` | `public.dosha_assessments(user_id)` | 1 : 0..N | `FK ON DELETE CASCADE` (nullable for guests) | Drop `REFERENCES auth.users(id)`; preserve exact UUID values in `user_id` |
| `auth.users(id)` | `public.symptom_history(user_id)` | 1 : 0..N | `FK ON DELETE CASCADE` | Drop `REFERENCES auth.users(id)`; preserve exact UUID values in `user_id` |
| `auth.users(id)` | `public.user_engagement(user_id)` | 1 : 0..N | `FK ON DELETE CASCADE` | Drop `REFERENCES auth.users(id)`; preserve exact UUID values in `user_id` |
| `dosha_assessments` | `profiles` (logical sync) | N -> 1 | Application code (`doshaService.ts`) & `claim_guest_assessment()` RPC update `profiles.dominant_dosha` & percentages when an assessment is saved/claimed | Must be preserved in FastAPI service transaction when saving/claiming assessments |

---

## 4. Schema Gaps & Performance Findings

1. **Missing Composite Indexes for Hot Queries:**
   - `dosha_assessments` is frequently queried with `WHERE user_id = $1 AND status = 'completed' ORDER BY created_at DESC LIMIT 1`, but only has a PK index on `(id)` and a partial index on `(guest_session_id)`. Adding `CREATE INDEX idx_dosha_assessments_user_status_created ON public.dosha_assessments (user_id, status, created_at DESC) WHERE user_id IS NOT NULL;` will significantly improve `/current-dosha`, `/recommendations`, `Dashboard`, `Knowledge`, and `Profile`.
   - `symptom_history` is queried with `WHERE user_id = $1 ORDER BY created_at DESC`. Adding `CREATE INDEX idx_symptom_history_user_created ON public.symptom_history (user_id, created_at DESC);` avoids sequential scans at scale.
   - `user_engagement` has no index on `user_id`. Adding `CREATE INDEX idx_user_engagement_user_id ON public.user_engagement (user_id);` supports `Profile.tsx` count queries.
2. **Schema Drift Between `all_in_one_setup.sql` and `002`/`003`:**
   - Must be reconciled into a single canonical Neon schema DDL before Phase 2.
3. **Inconsistent Case Sensitivity on `dominant_dosha`:**
   - `profiles.dominant_dosha` only allows lowercase `('vata', 'pitta', 'kapha')`.
   - `dosha_assessments.dominant_dosha` in `003` allows both lowercase and capitalized `('vata', 'pitta', 'kapha', 'Vata', 'Pitta', 'Kapha')`, while frontend code expects lowercase when writing and capitalizes on display. Normalization should be preserved carefully so existing rows don't violate constraints.
4. **Inconsistent `Profile.tsx` vs `doshaService.ts` Filtering:**
   - `Profile.tsx` queries `dosha_assessments` without `status = 'completed'`, whereas `doshaService.ts` and `backend/main.py` filter `status = 'completed'`. Preserving `status` support in FastAPI endpoints keeps behavior consistent.

---

## 5. Proposed Target Architecture (Neon PostgreSQL + FastAPI Control Plane)

Because **Neon PostgreSQL does not provide Supabase's PostgREST HTTP data API or browser-facing GoTrue RLS proxy**, the React frontend must **not** connect directly to Neon PostgreSQL (which would expose database credentials in the browser). Instead, **FastAPI becomes the controlled database access layer** for all relational operations, while **Supabase Auth** (and optionally the `symptom-checker` Edge Function, or a FastAPI proxy for it) remains intact unless/until separately migrated.

```mermaid
flowchart LR
    Browser["React 18 + TypeScript SPA<br/>(Vite / Browser — NO DB credentials)"]
    LocalCache["localStorage<br/>(dosha_guest_cache)"]
    SupaAuth["Supabase Auth<br/>(GoTrue JWT Issuer)"]
    FastAPI["Railway FastAPI Service<br/>(Controlled Data Access Layer<br/>asyncpg pool + XGBoost)"]
    NeonPool["Neon Pooled Endpoint<br/>(DATABASE_URL / PgBouncer)"]
    NeonDirect["Neon Direct Endpoint<br/>(DATABASE_URL_DIRECT — Migrations)"]
    NeonDB[("Neon PostgreSQL<br/>(public schema + RLS/app auth)")]
    SupaEdge["Supabase Edge Function<br/>(symptom-checker) OR FastAPI"]
    LovableAI["Lovable AI Gateway<br/>(google/gemini-3-flash-preview)"]

    Browser <--> LocalCache
    Browser -- "Auth only: signUp, signIn,<br/>signOut, password reset" --> SupaAuth
    Browser -- "All DB & ML API calls<br/>(Bearer Supabase JWT or guest_session_id)" --> FastAPI
    FastAPI -- "Verify JWT<br/>(JWKS / GoTrue /auth/v1/user)" --> SupaAuth
    FastAPI -- "Pooled asyncpg queries<br/>(SSL required)" --> NeonPool
    NeonPool --> NeonDB
    FastAPI -. "Startup/Admin migrations<br/>(db_migrator.py)" .-> NeonDirect
    NeonDirect -.-> NeonDB
    Browser -- "POST /functions/v1/symptom-checker" --> SupaEdge
    SupaEdge --> LovableAI
```

### Target Security & Isolation Model

1. **No Browser DB Credentials:** `DATABASE_URL` and `DATABASE_URL_DIRECT` exist strictly in Railway/backend `.env`.
2. **JWT Verification at FastAPI:** Every authenticated endpoint validates the Supabase JWT (`Authorization: Bearer <token>`), extracts `user_id`, and enforces `WHERE user_id = $1` (plus PostgreSQL RLS via transaction-local `SET LOCAL app.current_user_id = ...` if defense-in-depth RLS is retained).
3. **Guest Isolation:** Unauthenticated guest assessment inserts go through FastAPI (`POST /assessments/guest`) which writes `user_id = NULL` and `guest_session_id` without exposing any anonymous `SELECT` endpoint across guests. Claiming (`POST /assessments/claim`) requires a valid JWT and verifies both `assessment_id` and `guest_session_id` atomically (`FOR UPDATE SKIP LOCKED`).
4. **Profile Auto-Provisioning:** Replacing the `auth.users` trigger `on_auth_user_created`, FastAPI ensures a `public.profiles` row exists (`INSERT ... ON CONFLICT (user_id) DO NOTHING`) when a user first fetches/updates their profile or claims/saves an assessment.
