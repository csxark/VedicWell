# VedicWell Architecture & Integration Reference

> **Status:** Current Neon-Native Production Architecture (supersedes the historical Supabase integration plan).
>
> All Supabase dependencies (`@supabase/supabase-js`, `supabase/`, Supabase Auth REST verification, and Supabase Edge Functions) have been decommissioned and removed from this repository.

## 1. Current Production Components

- **Frontend (`src/`)**: React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui
  - **Auth SDK**: `@neon/auth` (`BetterAuthReactAdapter`) in `src/lib/authClient.ts` and `src/contexts/AuthContext.tsx`.
  - **API Client**: `src/lib/doshaApi.ts` and `src/lib/doshaService.ts` communicating strictly with the Railway FastAPI backend using Neon Managed Better Auth EdDSA Bearer JWTs (`getNeonAccessToken()`).
  - **Symptom Checker UI**: `src/components/symptom-checker/SymptomChecker.tsx` consuming SSE from FastAPI `POST /symptom-checker`.
  - **Guest Cache**: `src/lib/guestDoshaCache.ts` coordinating local guest assessment fallback and post-login claiming via `POST /assessments/claim`.

- **Backend (`backend/`)**: FastAPI + Python 3.12 + `asyncpg` + `PyJWT`
  - **JWT Verification (`backend/auth.py`)**: Local asymmetric verification (`EdDSA`, `ES256`, `RS256`) using cached public JWKS from `NEON_AUTH_JWKS_URL`.
  - **Identity Resolution (`backend/migrations/003_user_identity_mapping.sql`)**: `public.resolve_or_link_user_identity()` maps `neon_auth.user.id` -> `app_user_id` and safely links pre-existing historical `legacy_supabase_accounts` rows only when `emailVerified = true`.
  - **RLS Transaction Isolation (`backend/db.py`)**: Every database query executes inside an explicit transaction setting `app.current_user_id`, enforced by `FORCE ROW LEVEL SECURITY` across user tables (`002_neon_enforce_rls_force.sql`).
  - **ML Inference (`backend/main.py`)**: XGBoost `dosha_model.pkl` with rule-based fallback.
  - **AI Symptom Proxy (`backend/main.py`)**: `POST /symptom-checker` SSE stream to AI Gateway (`LOVABLE_API_KEY`).

## 2. Migration Audit & Architecture Reports

Detailed migration records and before/after inventories are stored in `docs/database/`:
- [neon-native-architecture.md](database/neon-native-architecture.md)
- [neon-auth-migration-report.md](database/neon-auth-migration-report.md)
- [supabase-removal-report.md](database/supabase-removal-report.md)
- [user-identity-migration.md](database/user-identity-migration.md)
- [supabase-decommissioning-audit.md](database/supabase-decommissioning-audit.md)
