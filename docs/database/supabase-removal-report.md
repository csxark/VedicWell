# VedicWell — Supabase Decommissioning & Removal Report

**Branch:** `database-migration`  
**Scope:** Complete elimination of Supabase runtime, code, Edge Function, SQL migration, package, and active configuration dependencies after live verification of Neon replacements.

---

## 1. Before / After Dependency Inventory

| Category | Before Decommissioning | After Decommissioning |
|---|---|---|
| **NPM Auth / DB SDK** | `@supabase/supabase-js` (`^2.90.1`) in `package.json`, `package-lock.json`, `bun.lock` | **Removed** via `npm uninstall @supabase/supabase-js`; replaced by `@neon/auth` (`^0.8.2`) + `@neon/config` (`^1.14.16`) + `@neon/env` (`^2.1.19`). Note: stale `bun.lock` / `bun.lockb` removed (`npm` / `package-lock.json` is active); `package-lock.json` only retains `@supabase/auth-js` as an unused internal transitive dependency of `@neon/auth@0.8.2` for its optional adapter. |
| **Frontend Supabase Client & Types** | `src/integrations/supabase/client.ts`, `src/integrations/supabase/types.ts` | **Deleted** `src/integrations/supabase/` directory; replaced with `src/lib/authClient.ts` (`createAuthClient` + `BetterAuthReactAdapter`). |
| **Frontend Auth & Pages** | `AuthContext.tsx`, `Auth.tsx`, `AuthCallback.tsx`, `Profile.tsx`, `doshaService.ts`, `Assessment.tsx`, `SymptomChecker.tsx` importing/referencing Supabase | **Migrated** to `@neon/auth` + FastAPI endpoints (`0` matches in `src/`). |
| **Edge Functions** | `supabase/functions/symptom-checker/index.ts`, `supabase/functions/deno.json`, `supabase/config.toml` | **Deleted** `supabase/` directory; replaced by FastAPI `POST /symptom-checker` SSE streaming endpoint in `backend/main.py`. |
| **Supabase SQL Migrations** | `supabase/migrations/*.sql` (6 files coupled to `auth.users`, `auth.uid()`, `on_auth_user_created`) | **Deleted** `supabase/` directory; all application schema objects, RLS policies, and functions reside in `backend/migrations/` (`001`–`003`), verified active in Neon PostgreSQL (`db_migrator.py --check` -> `all_ready: True`). |
| **Backend Auth & Admin Fallbacks** | `backend/main.py` calling `GET {SUPABASE_URL}/auth/v1/user` and falling back from `ADMIN_SECRET` to `SUPABASE_SERVICE_ROLE_KEY` | **Replaced** with local JWKS EdDSA verification (`backend/auth.py`) and strict standalone `ADMIN_SECRET` via `hmac.compare_digest`. |
| **Environment Files** | Local `.env` had `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`; `.env.example` & `backend/.env.example` documented `SUPABASE_*` | **Removed** `VITE_SUPABASE_URL` & `VITE_SUPABASE_PUBLISHABLE_KEY` from local `.env`; updated `.env.example` and `backend/.env.example` exclusively for Neon PostgreSQL, Neon Auth, FastAPI, and `LOVABLE_API_KEY`. |
| **Documentation** | `README.md`, `docs/API_CONTRACT.md`, `docs/DEPLOYMENT_AND_TESTING.md`, `docs/INTEGRATION_PLAN.md` | **Updated** to reflect the Neon-native architecture. |

---

## 2. Final Repository Scan Verification

Post-removal scan excluding historical migration reports (`docs/database/`), superseded plan pointer (`docs/INTEGRATION_PLAN.md`), npm lockfile internals (`package-lock.json`), and internal legacy-identity-preservation schema/tests (`backend/migrations/`, `backend/repositories.py`, `backend/db_migrator.py`, `backend/test_main.py`):

- Remaining hits in application code: `backend/main.py:824` (docstring comment `"Replaces the legacy Supabase Edge Function."` only; zero runtime code) and `docs/API_CONTRACT.md` table inventory listing `public.legacy_supabase_accounts`.
- Matches inside `src/`: **0**.
- Matches inside `backend/migrations/` for `auth.uid`, `auth.jwt`, `auth.users`, `authenticated`, `anon`, `service_role`: **0**.
