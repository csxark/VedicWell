# VedicWell — Neon-Native Production Architecture

**Branch:** `database-migration`  
**Target Stack Status:** Verified Live End-to-End (Zero Supabase Runtime Dependencies)

---

## 1. High-Level System Architecture

VedicWell now runs on a unified **Neon + FastAPI + React/Vite** architecture with strict boundary separation between public browser clients and privileged backend database/AI credentials:

```
┌─────────────────────────────────────────────────────────────────────────┐
│             Frontend: React 18 + TypeScript + Vite (src/)               │
│  • src/lib/authClient.ts (@neon/auth + BetterAuthReactAdapter)          │
│  • src/contexts/AuthContext.tsx (session, profile, guest claim trigger) │
│  • src/lib/doshaApi.ts & doshaService.ts (REST + Bearer Neon JWT)       │
│  • src/components/symptom-checker/SymptomChecker.tsx (SSE client)       │
│  • src/lib/guestDoshaCache.ts (localStorage cache before auth)          │
└─────────────────┬──────────────────────────────────┬────────────────────┘
                  │ Auth + Cookie/JWT                │ HTTPS + Bearer EdDSA JWT
                  ▼                                  ▼
┌─────────────────────────────────┐  ┌────────────────────────────────────┐
│ Neon Managed Better Auth        │  │ FastAPI Backend on Render          │
│  • Project: super-union-64616704│  │  (`render.yaml`: vedic-dosha-ml-api│
│  • Branch: production           │  │  • backend/auth.py (PyJWKClient)   │
│  • Schema: neon_auth.*          │  │  • backend/main.py (ML + REST + SSE│
│  • Endpoint: VITE_NEON_AUTH_URL │  │  • backend/repositories.py (CRUD)  │
│  • Public JWKS (.well-known)    │  │  • backend/db.py (asyncpg pool)    │
└─────────────────┬───────────────┘  └─────────────────┬──────────────────┘
                  │                                    │ Pooled (PgBouncer) /
                  │ Neon Internal Auth Schema          │ Direct Migrations
                  ▼                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    Neon PostgreSQL 18 (aws-us-east-2)                   │
│  • Public Tables (FORCE RLS): profiles, dosha_assessments,              │
│    symptom_history, user_engagement, user_identity_mappings,            │
│    legacy_supabase_accounts                                             │
│  • Functions: update_updated_at_column, claim_guest_assessment,         │
│    resolve_or_link_user_identity                                        │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Technology Verification Matrix

| Component | Repository Status | Implementation |
|---|---|---|
| **Primary Database** | Active | Neon PostgreSQL 18 (`super-union-64616704`, branch `production`) via `asyncpg` |
| **Authentication & JWTs** | Active | Neon Managed Better Auth (`@neon/auth@0.8.2`) + local FastAPI JWKS (`PyJWT`) |
| **API & ML Backend** | Active | FastAPI (`backend/main.py`) + XGBoost (`dosha_model.pkl`) on Render (`render.yaml`) |
| **AI Symptom Checker** | Active | FastAPI `POST /symptom-checker` SSE stream -> AI Gateway (`LOVABLE_API_KEY`) |
| **Supabase Client / Edge Functions** | **Decommissioned** | Removed `src/integrations/supabase/`, `supabase/`, and `@supabase/supabase-js` |
| **Pinecone / Neo4j / Mistral / pgvector** | Not present | Verified absent from repository source and dependencies |

---

## 3. Database Security & RLS Enforcement

- Every application request opens a transaction via `backend/db.py` (`db_transaction`) and binds transaction-local configuration:
  - `app.current_user_id` (`app_user_id` resolved from `resolve_or_link_user_identity`)
  - `app.neon_auth_user_id` (raw Neon Auth `sub` claim)
  - `app.claim_guest_session_id` (during atomic guest claim)
- Migration `backend/migrations/002_neon_enforce_rls_force.sql` applies `FORCE ROW LEVEL SECURITY` so even table-owner connections respect row-level policies inside application transactions.
- Connection URLs are normalized by `normalize_database_url()` (stripping `channel_binding` unsupported by `asyncpg`, enforcing `sslmode=require` on non-local hosts, and using `statement_cache_size=0` for PgBouncer compatibility).

---

## 4. Environment Configuration Summary

| Scope | Variables | Notes |
|---|---|---|
| **Frontend (`VITE_*`)** | `VITE_NEON_AUTH_URL`, `VITE_DOSHA_API_URL`, `VITE_REQUIRE_EMAIL_VERIFICATION`, `VITE_TURNSTILE_SITE_KEY` | Public endpoint URLs only; zero DB URLs or API secrets |
| **Backend (Render)** | `DATABASE_URL` (pooled), `DATABASE_URL_DIRECT` / `DATABASE_URL_UNPOOLED` (migrations), `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, `ADMIN_SECRET`, `LOVABLE_API_KEY`, `ALLOWED_ORIGINS`, `REQUIRE_EMAIL_VERIFICATION`, `SYMPTOM_CHECKER_REQUIRE_AUTH`, `MODEL_PATH`, `PYTHON_VERSION` | `ADMIN_SECRET` strictly standalone via `hmac.compare_digest`; zero Supabase/Railway fallbacks |
