# Deployment & End-to-End Testing Guide

## Neon-Native Stack: React + Vite + `@neon/auth` + Railway FastAPI + Neon PostgreSQL

---

## 1. Architecture Summary

```
┌─────────────────────────────────┐               ┌──────────────────────────────────┐
│   Client Browser (React 18)     │ ── Auth ────► │   Neon Managed Better Auth       │
│   @neon/auth + Vite SPA         │               │   (neon_auth schema + JWKS)      │
└────────────────┬────────────────┘               └────────────────┬─────────────────┘
                 │                                                 │ Public JWKS (EdDSA)
                 │ REST + Bearer Neon JWT                          ▼
                 └───────────────────────────────►┌──────────────────────────────────┐
                                                  │      Railway FastAPI Backend     │
                                                  │  • verify_neon_jwt (PyJWKClient) │
                                                  │  • XGBoost model + SSE AI Proxy  │
                                                  │  • asyncpg pooled + RLS scoping  │
                                                  └────────────────┬─────────────────┘
                                                                   │
                                                                   ▼
                                                  ┌──────────────────────────────────┐
                                                  │       Neon PostgreSQL 18         │
                                                  │   PgBouncer Pooled + Unpooled    │
                                                  └──────────────────────────────────┘
```

---

## 2. Neon Project Provisioning

1. Link and provision PostgreSQL + Managed Better Auth with the Neon CLI:
   ```bash
   neon init -y --org-id <org-id> --project-id <project-id> --branch production --services postgres,auth
   neon deploy
   ```
2. Ensure `.env` (or your hosting provider environment) defines `VITE_NEON_AUTH_URL` equal to `NEON_AUTH_BASE_URL` for the target Neon branch.
3. Run schema migrations against the unpooled direct connection (`DATABASE_URL_UNPOOLED` or `DATABASE_URL_DIRECT`):
   ```bash
   cd backend
   .venv/Scripts/python.exe db_migrator.py --migrate
   ```

---

## 3. Railway FastAPI Backend Deployment

Set these environment variables on your Railway service (never expose database URLs or secrets with `VITE_` prefix):

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Neon **Pooled** PgBouncer connection string (`?sslmode=require`) |
| `DATABASE_URL_DIRECT` | Yes | Neon **Direct / Unpooled** connection string for migrations |
| `NEON_AUTH_BASE_URL` | Yes | Neon Auth base URL (`https://<endpoint>.neonauth.<region>.aws.neon.tech/neondb/auth`) |
| `NEON_AUTH_JWKS_URL` | Yes | JWKS URL (`${NEON_AUTH_BASE_URL}/.well-known/jwks.json`) |
| `ALLOWED_ORIGINS` | Yes | Comma-separated allowed frontend origins |
| `ADMIN_SECRET` | Yes | Shared secret protecting `/db-status` and `/run-migrations` |
| `LOVABLE_API_KEY` | Yes (for AI Symptom Checker) | AI Gateway API key for `POST /symptom-checker` SSE streaming |
| `REQUIRE_EMAIL_VERIFICATION` | No | `false` (default) or `true` to require verified `emailVerified` JWT claim |
| `SYMPTOM_CHECKER_REQUIRE_AUTH` | No | `false` (default) or `true` to mandate Bearer JWT on `/symptom-checker` |
| `MODEL_PATH` | No | Defaults to `dosha_model.pkl` |

Verify deployment:
- `GET https://<railway-url>/health` -> `database_configured: true`, `auth_configured: true`, `status: "ok"`.
- `GET https://<railway-url>/db-status` with header `X-Admin-Secret: <ADMIN_SECRET>` -> `all_ready: true`.

---

## 4. Frontend Environment Variables (Vercel / Netlify / Vite)

```env
VITE_NEON_AUTH_URL=https://<endpoint>.neonauth.<region>.aws.neon.tech/neondb/auth
VITE_DOSHA_API_URL=https://<your-railway-service>.up.railway.app
VITE_REQUIRE_EMAIL_VERIFICATION=false
```

---

## 5. Automated Test & Verification Commands

### Frontend Typecheck, Tests & Production Build

```bash
npx tsc --noEmit
npm test
npm run build
```

### Backend Unit Tests

```bash
cd backend
.venv/Scripts/python.exe -m pytest test_main.py -v
```

### Database Migration & Schema Verification

```bash
cd backend
.venv/Scripts/python.exe db_migrator.py --check
```

---

## 6. End-to-End Verification Checklist

| Flow | Steps | Expected Result |
|---|---|---|
| **Guest Assessment & Claim** | Complete all 11 questions while logged out -> submit -> Sign Up via Neon Auth -> Dashboard loads | `POST /predict` classifies dosha; `POST /assessments/guest` stores guest row; signup issues Neon JWT; `POST /assessments/claim` transfers ownership to `app_user_id`; `localStorage` guest cache cleared |
| **Auth Sign-In / Sign-Out / Reload** | Sign out, enter wrong password, enter right password, reload browser | Wrong password rejected; valid login restores session via Neon Auth cookie & `/get-session` JWT; sign-out clears session |
| **Profile Auto-Provision & Update** | Visit `/profile`, edit full name, save | `GET /profile` auto-provisions row via identity mapping; `PUT /profile` persists update in Neon PostgreSQL |
| **Symptom Checker & History** | Submit symptoms on `/symptom-checker` | `POST /symptom-checker` streams SSE guidance; logged-in users save and read back via `POST/GET /symptom-history` |
| **Cross-User Isolation** | Sign in as second user | Only second user's assessments, profile, and symptom history are accessible (`app.current_user_id` transaction-scoped RLS) |
