# VedicWell — Neon Migration Execution Runbook (Phases 1, 2, 3, 5, 7)

This runbook documents the exact commands and safety checks to execute once Neon and source Supabase database credentials are supplied.

---

## Phase 1 — Neon Environment Setup

1. In Neon Console, create/verify:
   - Production branch: `main`
   - Development/testing branch: `dev` (or `migration-testing`)
   - PostgreSQL version matching source Supabase major version where practical.
2. Obtain two connection strings per branch:
   - `DATABASE_URL` = **Pooled** connection string (`-pooler` hostname, `?sslmode=require`)
   - `DATABASE_URL_DIRECT` = **Direct** connection string (non-pooler hostname, `?sslmode=require`)
3. Never place `DATABASE_URL` or `DATABASE_URL_DIRECT` in frontend `.env` (`VITE_*`) or commit secrets to Git.

---

## Phase 2 — Schema Migration (Run on Neon Dev Branch First)

```bash
cd backend
export DATABASE_URL_DIRECT="postgresql://neondb_owner:...@ep-...aws.neon.tech/neondb?sslmode=require"
python db_migrator.py --migrate
python db_migrator.py --check
```

Verify output shows `all_ready: True` for all 4 tables (`profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`) and functions (`update_updated_at_column`, `claim_guest_assessment`).

---

## Phase 3 — Data Migration (Dev Branch First)

### 3.1 Pre-Migration Source Backup & Baseline
```bash
# Full safety backup of Supabase public schema (schema + data)
pg_dump "$SOURCE_SUPABASE_DIRECT_URL" \
  --schema=public \
  --format=custom \
  --no-owner --no-acl \
  --file=supabase_public_backup_$(date +%Y%m%d_%H%M%S).dump

# Data-only custom dump of public schema tables
pg_dump "$SOURCE_SUPABASE_DIRECT_URL" \
  --data-only \
  --schema=public \
  --format=custom \
  --no-owner --no-acl \
  --file=supabase_public_data.dump
```

### 3.2 Restore Data into Neon Dev Branch
*(Run before `002_neon_enforce_rls_force.sql`, or temporarily ensure `NO FORCE ROW LEVEL SECURITY` if restoring as owner.)*

```bash
pg_restore \
  --dbname="$DATABASE_URL_DIRECT" \
  --data-only \
  --no-owner --no-acl \
  --single-transaction \
  supabase_public_data.dump

# Enforce RLS even for table owner after data import
psql "$DATABASE_URL_DIRECT" -f backend/migrations/002_neon_enforce_rls_force.sql
```

### 3.3 Anonymized Data Integrity Verification
```bash
SOURCE_DATABASE_URL="$SOURCE_SUPABASE_DIRECT_URL" \
TARGET_DATABASE_URL="$DATABASE_URL_DIRECT" \
python backend/verify_migration_integrity.py
```

---

## Phase 4 & 5 — Railway & Frontend Configuration

1. In Railway **Backend Service → Variables**:
   - `DATABASE_URL` = Neon **pooled** connection string
   - `DATABASE_URL_DIRECT` = Neon **direct** connection string
   - `SUPABASE_URL` = Existing Supabase project URL (kept for JWT verification via `/auth/v1/user`)
   - `SUPABASE_SERVICE_ROLE_KEY` = Existing Supabase service role key (kept for `/auth/v1/user`)
   - `ADMIN_SECRET` = Strong independent admin secret
   - `ALLOWED_ORIGINS` = Production frontend origin(s)
2. Verify existing `LOVABLE_API_KEY` (Supabase Edge Function secret), `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_DOSHA_API_URL` remain properly configured.

---

## Phase 7 — Controlled Production Cutover Checklist (Requires Explicit Approval)

1. [ ] Create final pre-cutover Supabase `public` schema backup (`pg_dump`).
2. [ ] Briefly pause/freeze writes or coordinate cutover window to prevent split-brain writes.
3. [ ] Run `backend/migrations/001_neon_initial_schema.sql` on Neon `main` branch.
4. [ ] Restore final `supabase_public_data.dump` into Neon `main` branch via `DATABASE_URL_DIRECT`.
5. [ ] Apply `backend/migrations/002_neon_enforce_rls_force.sql` on Neon `main` branch.
6. [ ] Run `verify_migration_integrity.py` against Neon `main` and confirm exit code `0`.
7. [ ] Update Railway production `DATABASE_URL` and `DATABASE_URL_DIRECT` to Neon `main`, deploy FastAPI + Frontend.
8. [ ] Run production smoke tests:
   - `GET /health` (`database_configured: true`)
   - Sign up + Sign in + Password recovery
   - `GET /profile` & `PUT /profile`
   - Authenticated Dosha assessment (`POST /predict`, `POST /assessments`, `GET /current-dosha`, `GET /recommendations`)
   - Guest Dosha assessment (`POST /assessments/guest`) + Sign in claim (`POST /assessments/claim`)
   - AI Symptom Checker (`POST /functions/v1/symptom-checker` + `POST /symptom-history` + `GET /symptom-history`)
9. [ ] Retain Supabase project (Auth + DB backup) intact throughout rollback window.

## Rollback Procedure
- Do **not** delete source Supabase tables or data during cutover.
- If a critical issue occurs post-cutover:
  1. Roll back Railway/frontend deployment to the pre-migration release (which uses Supabase PostgREST directly).
  2. Export any newly inserted rows from Neon (`WHERE created_at >= <cutover_timestamp>`) and reconcile into Supabase if needed.
