# VedicWell — Supabase PostgreSQL to Neon PostgreSQL Migration Plan

**Audit Date:** 2026-12-03  
**Target State:** Neon PostgreSQL as the single authoritative primary relational database, accessed exclusively through the Railway-hosted FastAPI backend (`asyncpg` pooled + direct connections).

---

## 1. Neon Compatibility Analysis

### 1.1 Fully Compatible Database Objects
- **PostgreSQL Core Types:** `uuid`, `text`, `integer`, `double precision`, `boolean`, `jsonb`, `timestamp with time zone` — 100% compatible.
- **UUID Generation:** `gen_random_uuid()` is built into PostgreSQL 13+ core (no extension needed; Neon runs PG 15/16/17).
- **Check Constraints & Partial Indexes:** All `002`/`003` `CHECK` constraints (including regex `!~ '<[^>]+>'`) and `idx_dosha_assessments_guest_session` partial index are 100% compatible.
- **Timestamp Triggers:** `public.update_updated_at_column()` and the 4 `BEFORE UPDATE` triggers are 100% compatible.
- **Row Locking:** `SELECT ... FOR UPDATE SKIP LOCKED` inside `claim_guest_assessment` is 100% compatible.
- **Vector Extension (`pgvector`):** Not required (VedicWell does not store embeddings in PostgreSQL; do **not** enable `vector` unless a future RAG feature requires it).

### 1.2 Incompatible / Requires Adaptation in Neon

| Source Construct | Why Incompatible in Neon | Target Neon Design |
|---|---|---|
| `REFERENCES auth.users(id) ON DELETE CASCADE` | Neon does not have Supabase's `auth` schema | Omit `REFERENCES auth.users(id)`. Keep `user_id UUID` (NOT NULL on `profiles`, `symptom_history`, `user_engagement`; NULLABLE on `dosha_assessments`) and preserve all existing UUIDs identically. Add a `public.users` reference only if Supabase Auth is separately migrated in a future phase |
| `CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users` + `handle_new_user()` | Cannot attach triggers to non-existent `auth.users` | Remove trigger from Neon. FastAPI calls `ensure_profile_exists(user_id, full_name)` (`INSERT INTO public.profiles ... ON CONFLICT (user_id) DO NOTHING`) on authenticated profile/assessment requests |
| `UPDATE auth.users SET email_confirmed_at = now()` (`002`) | `auth.users` does not exist in Neon | Omit from Neon migrations |
| RLS policies using `auth.uid()` | `auth.uid()` is a Supabase GoTrue PostgREST helper | Retain RLS on all 4 tables in Neon using a dedicated application DB role (non-superuser, no `BYPASSRLS`) and transaction-local setting `NULLIF(current_setting('app.current_user_id', true), '')::uuid`, paired with explicit `WHERE user_id = $1` in FastAPI |
| `GRANT ... TO anon, authenticated` | `anon` and `authenticated` are Supabase PostgREST roles | Replace with Neon application role grants (`vedicwell_app`) with least-privilege `SELECT, INSERT, UPDATE, DELETE` on `public` tables |
| `claim_guest_assessment(TEXT, UUID)` using `auth.uid()` | Reads `auth.uid()` inside `SECURITY DEFINER` | Update signature to `claim_guest_assessment(p_user_id UUID, p_guest_session_id TEXT, p_assessment_id UUID)` called only by FastAPI after JWT verification, OR implement atomically in FastAPI SQL transaction |
| `asyncpg` + PgBouncer (`Neon Pooled`) | Prepared statement caching conflicts with transaction pooling | Keep `statement_cache_size=0` (already used in `backend/db_migrator.py`) on pooled `DATABASE_URL`; use `DATABASE_URL_DIRECT` (unpooled) for DDL migrations |

---

## 2. Authentication & Storage Strategy

### 2.1 Authentication (Category B)
- **Decision:** **Keep Supabase Auth active and authoritative for user identity, passwords, sessions, and email verification/recovery** during the database migration to Neon.
- **Rationale:**
  - Migrating PostgreSQL tables does **not** migrate GoTrue password hashes, refresh tokens, email templates, or password recovery flows.
  - All existing `user_id` UUIDs in `profiles`, `dosha_assessments`, `symptom_history`, and `user_engagement` originate from Supabase Auth (`auth.users.id`). Keeping Supabase Auth guarantees 100% continuity for existing users with zero forced password resets.
- **How FastAPI + Neon Authenticates Users:**
  1. Frontend continues using `supabase.auth.*` for `signUp`, `signInWithPassword`, `signOut`, `resetPasswordForEmail`, `updateUser`, and `resend`.
  2. Frontend passes `Authorization: Bearer <supabase_access_token>` to FastAPI for every user data operation.
  3. FastAPI validates the JWT (currently via `GET {SUPABASE_URL}/auth/v1/user`, or optionally locally via Supabase JWKS/JWT secret for lower latency) and extracts `user_id` (`UUID`).
  4. FastAPI queries/writes Neon PostgreSQL scoped to that verified `user_id`.
- **Future Optional Phase:** If full de-Supabase of Auth is later desired, a dedicated auth migration (e.g., Clerk, Auth0, or FastAPI + `passlib`/Argon2id + `public.users`) can import `auth.users` UUIDs and password hashes without changing Neon `public.*` table schemas.

### 2.2 Storage & Edge Functions (Categories C & D)
- **Storage:** Zero Supabase Storage buckets or `supabase.storage.*` calls exist in the repository. No file migration is needed.
- **Edge Function (`symptom-checker`):** Has zero database dependency (calls Lovable AI Gateway only). It remains functional in Supabase while `SymptomChecker.tsx` switches its `symptom_history` `INSERT` from `supabase.from("symptom_history")` to FastAPI (`POST /symptom-history`). Optionally, `symptom-checker` can be ported to FastAPI (`POST /symptom-checker`) in a separate non-blocking change.

---

## 3. Data Migration Risks & Mitigations

| Risk | Severity | Likelihood | Mitigation |
|---|---|---|---|
| **Schema Drift Between Live Supabase DB & `all_in_one_setup.sql`** | **High** | **High** | Inspect live Supabase `information_schema` and `pg_constraint` before Phase 2; generate a single canonical Neon DDL incorporating `20260206` + `20260915` + `20261015` + `002` + `003` + performance indexes |
| **Bypassing Security by Dropping RLS or Allowing Browser DB Access** | **Critical** | **Low** | Never expose Neon connection strings to Vite/browser. Route all reads/writes through FastAPI; use a non-owner/non-BYPASSRLS DB role with `SET LOCAL app.current_user_id` for defense-in-depth RLS |
| **Missing `public.profiles` Row on New Signups** | **High** | **High** | Without `on_auth_user_created` on `auth.users`, newly signed-up users won't have a `profiles` row until created. FastAPI must run idempotent `ensure_profile_exists()` on `GET /profile`, `PUT /profile`, `POST /assessments`, and `POST /assessments/claim` |
| **Dual-Write / Split-Brain During Cutover** | **High** | **Medium** | Never run uncontrolled dual writes. Use a strict cutover window: freeze/backup Supabase writes, perform final delta sync, deploy FastAPI + frontend pointing to Neon, verify smoke tests |
| **Guest `anon_guests_can_select_own_assessment` Data Leak** | **Medium** | **High** | Current `all_in_one_setup.sql` exposes unclaimed guest rows to any `anon` query. Moving guest inserts to FastAPI `POST /assessments/guest` returns only the created `id` in the HTTP response and removes anonymous `SELECT` exposure completely |
| **Case Mismatch on `dominant_dosha`** | **Low** | **Medium** | Normalize inputs/outputs carefully (`profiles.dominant_dosha` requires lowercase; `dosha_assessments` allows lowercase or TitleCase per `003`). Preserve existing values during data copy |
| **PgBouncer Prepared Statement Errors in `asyncpg`** | **Medium** | **Medium** | Configure `statement_cache_size=0` on pooled `DATABASE_URL` and separate `DATABASE_URL_DIRECT` for migrations and `pg_dump`/`pg_restore` |

---

## 4. Phased Migration Roadmap

### Phase 1 — Neon Environment Setup (Awaiting User Neon Project Details)
- Verify Neon project, `main` (production) branch, `dev`/`migration-testing` branch, PostgreSQL version (match Supabase major version), database name, roles, and `sslmode=require`.
- Configure `DATABASE_URL` (Neon pooled endpoint) and `DATABASE_URL_DIRECT` (Neon direct endpoint) in backend local env and Railway dev/prod environments (never in `VITE_*` or committed files).

### Phase 2 — Schema Migration (Neon Dev/Testing Branch First)
- Reconcile live Supabase schema vs. repo SQL files (`20260206`, `20260915`, `20261015`, `002`, `003`).
- Author version-controlled, reversible Neon SQL migrations (plus updated `backend/db_migrator.py` using `DATABASE_URL_DIRECT`).
- Recreate all 4 tables (`profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`), all constraints, triggers, `claim_guest_assessment` (adapted for explicit `p_user_id`), composite indexes, and Neon-compatible RLS + application role grants.

### Phase 3 — Data Migration (Dev/Testing Branch First)
- Verify live Supabase backup, PG version, DB size, row counts, and constraints.
- Dump `public` schema data (`pg_dump --data-only --format=custom --schema=public --no-owner --no-acl`) from Supabase direct connection.
- Restore into Neon dev/testing branch via `DATABASE_URL_DIRECT` (`pg_restore --no-owner --no-acl --single-transaction`).
- Confirm exact row counts, PK UUID preservation, `user_id` preservation, guest rows (`user_id IS NULL`), JSONB integrity, and constraint validity.

### Phase 4 — FastAPI Backend & Frontend Integration
- Add an `asyncpg` connection pool lifecycle (`lifespan` startup/shutdown) in `backend/main.py` using pooled `DATABASE_URL` (`statement_cache_size=0`).
- Replace `_fetch_latest_assessment` PostgREST call with Neon SQL query.
- Add controlled FastAPI endpoints so the browser no longer calls `supabase.from()` or `supabase.rpc()`:
  - `GET /profile`, `PUT /profile` (auto-provisions profile if missing)
  - `POST /assessments` (authenticated save + profile percentage sync in a single transaction)
  - `POST /assessments/guest` (guest save returning `id` without exposing `SELECT` to anonymous users)
  - `POST /assessments/claim` (authenticated atomic guest claim via `FOR UPDATE SKIP LOCKED`)
  - `GET /assessments/history`
  - `GET /symptom-history`, `POST /symptom-history`
- Update frontend (`AuthContext.tsx`, `doshaService.ts`, `doshaApi.ts`, `Profile.tsx`, `SymptomChecker.tsx`) to call FastAPI instead of `supabase.from()`/`supabase.rpc()`, while keeping `supabase.auth.*` intact.
- Update `backend/db_migrator.py` to remove Supabase PostgREST fallback and use `DATABASE_URL_DIRECT`.

### Phase 5 & Phase 6 — End-to-End Verification & Automated Testing
- Compare source Supabase vs. Neon dev/prod row counts, PKs, constraints, triggers, and sample queries.
- Run and expand `pytest` (`backend/test_main.py`) and `vitest` (`npm test`) covering CRUD, guest claim race protection, cross-user isolation (401/403/empty results), transaction rollback, and connection pool resilience.

### Phase 7 — Controlled Production Cutover (Requires Explicit User Approval)
1. Take final Supabase snapshot/backup.
2. Put application in brief maintenance / read-only window (or sync delta rows created after initial dev test).
3. Restore/sync final production data to Neon `main` branch and verify integrity checks.
4. Update Railway production environment variables (`DATABASE_URL`, `DATABASE_URL_DIRECT`, `ADMIN_SECRET`, `ALLOWED_ORIGINS`) and deploy updated FastAPI + frontend.
5. Run production smoke tests across login, registration, profile, Dosha assessment, guest claim, and symptom checker.
6. Retain Supabase project (Auth + backup) during rollback window; never delete source data until fully verified.

### Rollback Plan
- Throughout the rollback window, **Supabase PostgreSQL data remains untouched and intact**, and **Supabase Auth remains unchanged**.
- If a critical issue occurs post-cutover:
  1. Revert Railway/frontend deployment to the pre-migration commit (which reads/writes Supabase directly).
  2. Reconcile any newly written Neon rows back to Supabase if needed before resuming normal traffic.
