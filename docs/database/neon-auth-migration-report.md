# VedicWell — Neon Managed Better Auth Migration Report

**Branch:** `database-migration`  
**Neon Project / Branch:** `super-union-64616704` (`org-raspy-brook-56528327`) / `production` (`br-calm-water-beqjmfbw`)

---

## 1. Provisioning & Configuration

- `neon.ts` configures `auth: true` (and `preview: { realtime: true }`) via `@neon/config/v1`.
- `.neon` links `orgId: "org-raspy-brook-56528327"`, `projectId: "super-union-64616704"`, `branch: "production"`.
- `neon deploy` provisioned Neon Managed Better Auth (`neon_auth` schema with `neon_auth.user.id` typed as `uuid`) and populated `.env` with `NEON_AUTH_BASE_URL` (`https://ep-plain-sound-belvtg3t.neonauth.c-9.us-east-2.aws.neon.tech/neondb/auth`), `NEON_AUTH_JWKS_URL`, `DATABASE_URL`, and `DATABASE_URL_UNPOOLED`.
- `.env` exposes the public auth URL to Vite via `VITE_NEON_AUTH_URL` (no secrets exposed).
- Verified live `neon_auth.project_config` settings: `email_and_password.enabled = true`, `allow_localhost = true`, `requireEmailVerification = false`.

---

## 2. Frontend Migration (`@neon/auth@0.8.2`)

1. **`src/lib/authClient.ts`**:
   - Initializes `authClient = createAuthClient(NEON_AUTH_URL, { adapter: BetterAuthReactAdapter() })`.
   - Implements `getNeonAccessToken()` reading the EdDSA JWT injected by `@neon/auth` via `authClient.getSession()` (`data.session.token`, populated from the `set-auth-jwt` response header) with fallback to `authClient.token()` (`data.token ?? data.session.token`).
2. **`src/contexts/AuthContext.tsx`**:
   - Replaced all `supabase.auth.*` listeners and calls with `authClient.useSession()`, `authClient.signUp.email`, `authClient.signIn.email`, `authClient.signOut`, and `getNeonAccessToken()`.
   - Preserved automatic post-auth profile provisioning (`GET /profile`) and atomic guest assessment claiming (`POST /assessments/claim` with fallback to `POST /assessments`) via `doshaApi.ts`.
3. **Frontend Auth Pages & Services**:
   - `src/pages/Auth.tsx`: Neon Better Auth signup/signin + password reset request flow.
   - `src/pages/AuthCallback.tsx`: Neon Auth callback/password reset token completion.
   - `src/pages/Profile.tsx`: Neon Auth session & profile management.
   - `src/components/symptom-checker/SymptomChecker.tsx`: Switched from Supabase Edge Function URL/anon key to FastAPI `POST /symptom-checker` using `getNeonAccessToken()` when authenticated.
   - `src/lib/doshaService.ts`, `src/pages/Assessment.tsx`, `src/pages/Dashboard.tsx`, `src/pages/Knowledge.tsx`, `src/components/layout/Navbar.tsx`: Removed all Supabase SDK calls and types.

---

## 3. Backend JWT Verification (`backend/auth.py`)

- Replaced remote per-request Supabase REST validation (`GET {SUPABASE_URL}/auth/v1/user`) with local asymmetric verification in `verify_neon_jwt(authorization)`:
  - Fetches & caches JWKS keys via `PyJWKClient(jwks_url, cache_keys=True, cache_jwk_set=True, lifespan=300)` from `NEON_AUTH_JWKS_URL`.
  - Allows asymmetric algorithms only: `ALLOWED_JWT_ALGORITHMS = ["EdDSA", "ES256", "RS256"]` (blocking `none` and `HS*` confusion attacks).
  - Empirically verified detail: Neon Managed Better Auth JWTs set both `iss` and `aud` to the **origin only** (e.g., `https://ep-plain-sound-belvtg3t.neonauth.c-9.us-east-2.aws.neon.tech`), without the `/neondb/auth` path suffix. `get_expected_issuer()` derives the origin automatically from `NEON_AUTH_BASE_URL` (with `NEON_AUTH_ISSUER` and `NEON_AUTH_AUDIENCE` overrides).
  - Validates `exp`, `iss`, `aud`, valid UUID `sub`, and optional `REQUIRE_EMAIL_VERIFICATION` (`emailVerified` / `email_verified` claim -> HTTP 403 when enforced).

---

## 4. Verification Results

- **Unit Tests (`backend/test_main.py`)**: `40 passed` (covering EdDSA JWT signing/verification, expired JWT, mismatched signature, wrong issuer, non-UUID `sub`, email verification enforcement, `/symptom-checker` auth & SSE streaming, admin auth isolation).
- **Frontend Unit Tests (`vitest run`)**: `5 test files, 43 tests passed`.
- **Frontend Typecheck & Build**: `npx tsc --noEmit` exited `0`; `npm run build` succeeded (`2859` modules transformed).
- **Live End-to-End Flow Verification**: Verified against live Neon Managed Better Auth + live local FastAPI + live Neon PostgreSQL:
  1. Email/password signup (`signUp.email`) created real rows in `neon_auth."user"`.
  2. Sign-out cleared session (`getSession()` returned `null`).
  3. Wrong password sign-in rejected cleanly.
  4. Valid sign-in + `getSession()` restored user session and issued a 3-part EdDSA JWT.
  5. FastAPI verified the real Neon JWT via live `NEON_AUTH_JWKS_URL`, auto-provisioned `user_identity_mappings` + `profiles`, claimed a guest assessment (`POST /assessments/claim`), served `/current-dosha` & `/recommendations`, saved & read `/symptom-history`, and enforced cross-user isolation with a second live user before clean teardown.
