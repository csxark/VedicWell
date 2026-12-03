# VedicWell — Supabase Decommissioning & Neon-Native Pre-Migration Audit

**Audit Date:** 2026-12-03  
**Branch:** `database-migration`  
**Audit Scope:** Phase 0 verification of Neon Managed Better Auth readiness + Phase 1 complete Supabase dependency inventory (Categories A–I).

---

## 1. Phase 0 — Neon Managed Better Auth Readiness Verification

### 1.1 Configuration & Environment Inspection
- **`.neon`**: Linked offline (`orgId: "org-raspy-brook-56528327"`, `projectId: "super-union-64616704"`, `branch: "production"`).
- **`neon.ts`**: Declares `auth: true` (and `preview: { realtime: true }`), using `@neon/config/v1`.
- **Neon CLI Credentials (`neon profile list -o json`)**:
  - Profile `DEFAULT` has `"account": "-"`, `"file": "missing"` (`C:\Users\arkta\.config\neon\credentials.json` is absent).
- **Local `.env` keys**: Only `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_DOSHA_API_URL` are present. There is no `.env.local` and no `backend/.env`.
- **`package.json` dependencies**: `@neon/config` (`^1.14.16`) and `@neon/env` (`^2.1.19`) are installed; `@neon/auth` is **not** installed. `@supabase/supabase-js` (`^2.90.1`) is still installed and active.

### 1.2 Verification Checklist Status

| Check | Status | Observed Evidence |
|---|---|---|
| 1. Email/password signup works (Neon Auth) | **Blocked / Not Yet Configured** | `neon deploy` failed with `ERROR: Not signed in: profile "DEFAULT" has no stored credential`; `@neon/auth` is not installed or wired |
| 2. Sign-in works (Neon Auth) | **Blocked** | Depends on `neon login` + `neon deploy` + `@neon/auth` wiring |
| 3. Session restoration works (Neon Auth) | **Blocked** | Same |
| 4. Sign-out works (Neon Auth) | **Blocked** | Same |
| 5. Authenticated user info retrieval (Neon Auth) | **Blocked** | Same |
| 6. Neon-issued JWT retrieval | **Blocked** | `VITE_NEON_AUTH_URL` / `NEON_AUTH_BASE_URL` not yet pulled |
| 7. FastAPI validates Neon-issued JWT (JWKS) | **Not Yet Implemented** | `backend/main.py` still validates Supabase JWTs via `GET {SUPABASE_URL}/auth/v1/user`; `NEON_AUTH_JWKS_URL` not yet provisioned |

> **PHASE 0 BLOCKER — EXECUTION PAUSED:**  
> Per Phase 0 rules (*"If Neon Managed Better Auth has not been successfully configured, STOP and report the blocker. Do not remove any working Supabase integration before its replacement is verified."*), no Supabase auth code, Edge Function, package, or configuration has been removed. The user must complete `neon login` in a terminal so `neon deploy` can provision Managed Better Auth and pull `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_AUTH_BASE_URL`, and `NEON_AUTH_JWKS_URL`.

---

## 2. Phase 1 — Complete Supabase Dependency Inventory (Categories A–I)

Note: Relational database queries (`supabase.from()`, `supabase.rpc()`) in `src/` and `_fetch_latest_assessment` in `backend/main.py` were already routed to FastAPI + Neon PostgreSQL in the prior codebase update (`git grep -nE "supabase\.(from|rpc)" -- src/ backend/` returns 0 matches). Below is **every remaining Supabase dependency** in the repository.

### Category A — Authentication (`supabase.auth.*`, GoTrue JWT verification)

| File | Line(s) | Current Dependency | Target Neon-Native Replacement |
|---|---|---|---|
| `src/integrations/supabase/client.ts` | `1–17` | `createClient<Database>(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY)` with `localStorage` session persistence | Replace with `createAuthClient(import.meta.env.VITE_NEON_AUTH_URL, { adapter: BetterAuthReactAdapter() })` from `@neon/auth` + `@neon/auth/react/adapters` |
| `src/contexts/AuthContext.tsx` | `2–3, 195, 218, 263, 278, 290` | `supabase.auth.onAuthStateChange`, `getSession`, `signUp`, `signInWithPassword`, `signOut`; holds Supabase `User` & `Session` | Migrate to `@neon/auth` (`useSession()`, `getSession()`, `signUp.email()`, `signIn.email()`, `signOut()`, `token()`) |
| `src/lib/doshaService.ts` | `10, 70` | `supabase.auth.getSession()` fallback to read `access_token` | Read Neon JWT via `authClient.token()` (`data.token`) or pass explicitly from `AuthContext` |
| `src/pages/Auth.tsx` | `18, 152` | `supabase.auth.resetPasswordForEmail()` | Migrate to Neon Better Auth `forgetPassword` / `requestPasswordReset` method supported by installed `@neon/auth` |
| `src/pages/AuthCallback.tsx` | `5, 55, 73, 94, 141` | `supabase.auth.getSession()`, `onAuthStateChange()`, `updateUser({ password })` | Migrate to Neon Better Auth `resetPassword` / email verification / callback handling (note: `neon-auth/SKILL.md` states `updateUser()` cannot change email/password on Managed Auth; password reset uses token flow) |
| `src/pages/Profile.tsx` | `18, 192` | `supabase.auth.resend({ type: "signup", email })` | Migrate to Neon Better Auth verification resend / email OTP API |
| `backend/main.py` | `341–395, 585, 624` | `_get_auth_user()` calls `GET {SUPABASE_URL}/auth/v1/user` with `SUPABASE_SERVICE_ROLE_KEY` | Replace with local/cached JWKS JWT verification (`PyJWT` + `PyJWKClient` / `httpx` JWKS cache) against `NEON_AUTH_JWKS_URL` verifying signature (`EdDSA`), issuer (`NEON_AUTH_BASE_URL`), and expiry (`exp`) |

### Category B — Database Operations

| File | Line(s) | Current Status / Dependency | Disposition |
|---|---|---|---|
| `src/` & `backend/repositories.py` | — | **Already migrated** to FastAPI + Neon `asyncpg` (`0` `supabase.from()` calls remain) | Add identity mapping / linking support in `backend/migrations/` & `backend/repositories.py` if Neon Auth user IDs differ from legacy Supabase UUIDs (check Neon Auth `neon_auth.user` ID type first) |
| `src/lib/doshaService.ts` | `149, 211` | Backward-compatibility aliases `saveGuestAssessmentToSupabase`, `saveAssessmentToSupabase` | Rename/remove Supabase-named aliases and update `Assessment.tsx` |
| `src/pages/Assessment.tsx` | `21, 106, 120, 136, 153, 166, 168` | Comments and calls to `saveAssessmentToSupabase` / `saveGuestAssessmentToSupabase` | Rename to `saveAssessment` / `saveGuestAssessment` |
| `src/lib/doshaApi.ts`, `src/lib/guestDoshaCache.ts` | Comments | Stale comments referencing Supabase JWT / Supabase UUID | Update comments to Neon Auth / Neon PostgreSQL |

### Category C — Database Functions & RPC

| File | Line(s) | Current Status / Dependency | Disposition |
|---|---|---|---|
| `src/` & `backend/` | — | **0 `supabase.rpc()` calls remain** (already routed via `POST /assessments/claim` -> `backend/repositories.py` -> Neon `claim_guest_assessment(UUID, TEXT, UUID)`) | Verify `claim_guest_assessment` parameter type matches Neon Auth user ID / internal user UUID mapping in Phase 3 & Phase 7 |

### Category D — Edge Functions

| File | Line(s) | Current Dependency | Target Neon-Native Replacement |
|---|---|---|---|
| `supabase/functions/symptom-checker/index.ts` | `1–186` | Deno Edge Function calling `https://ai.gateway.lovable.dev/v1/chat/completions` (`google/gemini-3-flash-preview`) with `LOVABLE_API_KEY` | Port to FastAPI `POST /symptom-checker` SSE streaming endpoint in `backend/main.py` using `httpx.AsyncClient().stream(...)`, `LOVABLE_API_KEY` (backend-only), `SymptomCheckerInput`, rate limiting, and Neon JWT verification; then delete `supabase/functions/` |
| `supabase/functions/deno.json` | `1–6` | Deno compiler options for Edge Function | Delete with `supabase/functions/` after FastAPI endpoint verification |
| `src/components/symptom-checker/SymptomChecker.tsx` | `76, 81` | `fetch("${VITE_SUPABASE_URL}/functions/v1/symptom-checker", { Authorization: "Bearer ${VITE_SUPABASE_PUBLISHABLE_KEY}" })` | Point to authenticated FastAPI `POST ${VITE_DOSHA_API_URL}/symptom-checker` with Neon JWT `Authorization: Bearer <token>` (or guest/public handling if symptom checker allows unauthenticated visitors — preserve existing behavior!) |

### Category E — Storage

| Search | Result | Disposition |
|---|---|---|
| `supabase.storage`, storage buckets | **0 occurrences** across repository (`profiles.avatar_url` is a plain nullable `TEXT` column) | No storage migration required |

### Category F — Generated Types

| File | Line(s) | Current Dependency | Disposition |
|---|---|---|---|
| `src/integrations/supabase/types.ts` | `1–325` | Supabase CLI generated `Database` type | Delete `src/integrations/supabase/` directory once `AuthContext`, `Auth`, `AuthCallback`, `Profile`, and `doshaService` no longer import `@/integrations/supabase/client` |

### Category G — Environment Configurations

| File | Variable(s) | Category | Action |
|---|---|---|---|
| `.env` *(local, untracked)* | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Frontend Supabase config | Keep until Phase 2–5 verified; then remove and replace with `VITE_NEON_AUTH_URL` (plus `DATABASE_URL` / `DATABASE_URL_UNPOOLED` in backend env) |
| `.env.example` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `supabase secrets set LOVABLE_API_KEY` | Env documentation | Remove Supabase vars in Phase 6; add `VITE_NEON_AUTH_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (or `DATABASE_URL_DIRECT`), `LOVABLE_API_KEY` (backend) |
| `backend/.env.example` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, fallback comment on `ADMIN_SECRET` | Backend env template | Remove Supabase vars in Phase 6; add `NEON_AUTH_JWKS_URL`, `NEON_AUTH_ISSUER` / `NEON_AUTH_BASE_URL`, `LOVABLE_API_KEY`, standalone `ADMIN_SECRET` |
| `backend/main.py` | `os.getenv("ADMIN_SECRET") or os.getenv("SUPABASE_SERVICE_ROLE_KEY")` (`line 804`) | Admin auth fallback | Remove `SUPABASE_SERVICE_ROLE_KEY` fallback in Phase 6; require explicit `ADMIN_SECRET` |

### Category H — Build, Package & Deployment Configuration

| File | Line(s) | Current Dependency | Disposition |
|---|---|---|---|
| `package.json` (`package-lock.json`, `bun.lock`, `bun.lockb`) | `48` | `"@supabase/supabase-js": "^2.90.1"` | Install `@neon/auth`; uninstall `@supabase/supabase-js` in Phase 6 after all imports are removed |
| `supabase/config.toml` | `1–4` | `project_id = "jpcjqozuhsmloeugijsa"`, `[functions.symptom-checker]` | Remove in Phase 5 after Edge Function is ported to FastAPI |
| `supabase/migrations/*.sql` | 6 SQL files | `auth.users`, `auth.uid()`, `on_auth_user_created` | Remove in Phase 5 after verifying all objects exist in `backend/migrations/` and retaining provenance record |

### Category I — Tests and Documentation

| File | Current Supabase References | Disposition |
|---|---|---|
| `backend/test_main.py` | `test_neon_migration_sql_has_no_supabase_auth_coupling` (`auth.users`, `auth.uid()`), mocked `_get_user_id_from_token` / `_get_auth_user` | Update mocks/tests for Neon JWKS JWT validation (valid, invalid sig, expired, missing, malformed, cross-user) and `/symptom-checker` SSE endpoint |
| `README.md` | References Supabase Cloud, Supabase JWT, Supabase Edge Functions, Supabase client SDK | Update in Phase 8 to Neon Managed Better Auth + FastAPI on Railway + Neon PostgreSQL |
| `docs/API_CONTRACT.md`, `docs/DEPLOYMENT_AND_TESTING.md`, `docs/INTEGRATION_PLAN.md` | Reference Supabase tables, Edge Function, `SUPABASE_*` Railway vars | Update in Phase 8 (or mark `INTEGRATION_PLAN.md` as historical provenance) |

---

## 3. Immediate Next Step to Unblock Migration

1. Run `neon login` in an interactive terminal and complete browser authentication for Neon CLI.
2. Confirm once logged in so we can run `neon deploy`, provision Neon Managed Better Auth + pull `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `NEON_AUTH_BASE_URL`, and `NEON_AUTH_JWKS_URL`, wire `@neon/auth`, verify signup/signin/session/JWT with a real test user, and proceed safely through Phases 2–10.
