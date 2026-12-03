# VedicWell — Neon Operations & Migration Runbook

This runbook documents provisioning, database migrations, Render deployment, and verification for the Neon-native VedicWell stack (`Neon PostgreSQL + Neon Managed Better Auth + Render FastAPI`).

---

## 1. Neon Provisioning (`neon init` + `neon deploy`)

```bash
# Link project & configure PostgreSQL + Managed Better Auth
neon init -y --org-id org-raspy-brook-56528327 --project-id super-union-64616704 --branch production --services postgres,auth

# Deploy services & populate .env (DATABASE_URL, DATABASE_URL_UNPOOLED, NEON_AUTH_BASE_URL, NEON_AUTH_JWKS_URL)
neon deploy
```

Ensure `.env` exposes the public Neon Auth base URL for Vite without any secrets:

```env
VITE_NEON_AUTH_URL=<value of NEON_AUTH_BASE_URL>
VITE_DOSHA_API_URL=http://localhost:8000
```

---

## 2. Schema Migrations (`backend/db_migrator.py`)

Migrations (`001_neon_initial_schema.sql`, `003_user_identity_mapping.sql`, `002_neon_enforce_rls_force.sql`) run against the **direct / unpooled** connection string (`DATABASE_URL_UNPOOLED` or `DATABASE_URL_DIRECT`):

```bash
cd backend
.venv/Scripts/python.exe db_migrator.py --migrate
.venv/Scripts/python.exe db_migrator.py --check
```

Expected `--check` output confirms `all_ready: True` across all 6 tables (`profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`, `user_identity_mappings`, `legacy_supabase_accounts`) and 3 functions (`update_updated_at_column`, `claim_guest_assessment`, `resolve_or_link_user_identity`).

---

## 3. Historical Data Import & Integrity Check (Optional Legacy Data Sync)

If importing historical rows from an archive dump before enforcing `FORCE ROW LEVEL SECURITY`:

1. Ensure `001_neon_initial_schema.sql` and `003_user_identity_mapping.sql` are applied.
2. Restore archived public rows via `pg_restore --data-only --no-owner --no-acl --single-transaction`.
3. Optionally populate `public.legacy_supabase_accounts` (`legacy_user_id`, `normalized_email`, `email_verified`) — **never** import passwords or tokens.
4. Apply `backend/migrations/002_neon_enforce_rls_force.sql`.
5. Run anonymized verification:
   ```bash
   SOURCE_DATABASE_URL="postgresql://..." TARGET_DATABASE_URL="postgresql://..." \
     python backend/verify_migration_integrity.py
   ```

---

## 4. Render FastAPI Production Variables

Configure under **Render Dashboard -> `vedic-dosha-ml-api` -> Environment**:

- `DATABASE_URL`: Neon **pooled** PgBouncer connection string (`?sslmode=require`)
- `DATABASE_URL_DIRECT` (or `DATABASE_URL_UNPOOLED`): Neon **direct** connection string
- `NEON_AUTH_BASE_URL`: `https://<endpoint>.neonauth.<region>.aws.neon.tech/neondb/auth`
- `NEON_AUTH_JWKS_URL`: `${NEON_AUTH_BASE_URL}/.well-known/jwks.json`
- `ADMIN_SECRET`: Strong standalone secret protecting `/db-status` and `/run-migrations`
- `LOVABLE_API_KEY`: AI Gateway API key for `POST /symptom-checker` SSE streaming
- `ALLOWED_ORIGINS`: Production frontend origin(s)
- `REQUIRE_EMAIL_VERIFICATION`: `false` (default) or `true`
- `SYMPTOM_CHECKER_REQUIRE_AUTH`: `false` (default) or `true`

---

## 5. Smoke Verification Checklist

```bash
# 1. Backend tests & schema check
cd backend
.venv/Scripts/python.exe -m pytest test_main.py -v
.venv/Scripts/python.exe db_migrator.py --check

# 2. Frontend typecheck, unit tests & production bundle
cd ..
npx tsc --noEmit
npm test
npm run build
```

Production HTTP smoke checks:
- `GET https://vedic-dosha-ml-api.onrender.com/health` -> `status: "ok"`, `model_loaded: true`, `inference_ready: true`, `database_configured: true`, `auth_configured: true`
- `GET https://vedic-dosha-ml-api.onrender.com/db-status` with `X-Admin-Secret: <ADMIN_SECRET>` -> `all_ready: true`
