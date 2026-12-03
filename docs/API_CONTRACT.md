# VedicWell — API Contract & System Interfaces

This document defines the exact request/response schemas and authentication requirements for the Neon-native VedicWell backend (`backend/main.py`) and Neon PostgreSQL persistence layer.

## Architecture Overview

```
React SPA (Vite + @neon/auth)
  ├── Neon Managed Better Auth (VITE_NEON_AUTH_URL)
  │     └── Issues short-lived EdDSA JWTs (`authClient.getSession().data.session.token` / `token()`)
  └── Render FastAPI (`vedic-dosha-ml-api`, configured via `VITE_DOSHA_API_URL`)
        ├── Public ML Inference: POST /predict
        ├── Guest Persistence: POST /assessments/guest
        ├── Authenticated Endpoints: verify_neon_jwt() -> PyJWKClient (NEON_AUTH_JWKS_URL)
        │     -> resolve_or_link_user_identity() -> transaction-scoped RLS (`app.current_user_id`)
        └── AI Symptom Streaming: POST /symptom-checker (SSE text/event-stream)
```

---

## FastAPI Endpoints

Base URL: `VITE_DOSHA_API_URL` (e.g., `https://vedic-dosha-ml-api.onrender.com` or `http://localhost:8000`)

Authentication Header for protected routes:
`Authorization: Bearer <neon-auth-eddsa-jwt>`

---

### 1. Health Check

`GET /health`

**Response (`200 OK`)**:
```json
{
  "status": "ok",
  "model_loaded": true,
  "feature_columns_loaded": true,
  "inference_ready": true,
  "database_configured": true,
  "auth_configured": true
}
```

---

### 2. Predict Dosha (Public ML Endpoint)

`POST /predict`

Evaluates 11 constitutional intake fields using the XGBoost classifier (`dosha_model.pkl`) with deterministic rule-based fallback.

**Auth**: Optional (`None` required for guest assessments).

**Request Body** (`AssessmentInput`, extra fields forbidden):
```json
{
  "bodyFrame": "Thin and Lean",
  "paceOfWork": "Fast",
  "bodyEnergy": "Low",
  "hungerPattern": "Skips Meals",
  "hairType": "Dry",
  "sleepPattern": "Light Sleeper",
  "mentalActivity": "Restless",
  "voiceQuality": "Fast",
  "jointStructure": "Light",
  "skinType": "Dry",
  "bodyOdor": "Mild"
}
```

**Response (`200 OK`)**:
```json
{
  "primaryDosha": "Vata",
  "confidence": 0.87,
  "secondaryDosha": "Pitta",
  "secondaryConfidence": 0.10,
  "keyTraits": [
    "Lean Body Frame",
    "Fast Pace of Work"
  ]
}
```

---

### 3. Get Current Dosha

`GET /current-dosha`

**Auth**: **Required** — Neon Managed Better Auth JWT (`Authorization: Bearer <jwt>`).

**Response (`200 OK`)**:
```json
{
  "userId": "uuid",
  "dominantDosha": "Vata",
  "confidence": 0.87,
  "secondaryDosha": "Pitta",
  "secondaryConfidence": 0.10,
  "vataScore": 8,
  "pittaScore": 2,
  "kaphaScore": 1,
  "keyTraits": ["Lean Body Frame"],
  "status": "completed",
  "assessmentId": "uuid",
  "assessedAt": "2026-12-03T12:00:00+00:00",
  "updatedAt": "2026-12-03T12:00:00+00:00"
}
```
- `404 Not Found` if the user has no completed assessments.
- `401 Unauthorized` if JWT is missing, invalid, expired, or fails issuer/audience validation.

---

### 4. Get Personalized Recommendations

`GET /recommendations`

**Auth**: **Required** — Neon Managed Better Auth JWT.

**Response (`200 OK`)**:
Returns `dominantDosha`, `secondaryDosha`, `dietGuidance`, `lifestyleRituals`, `herbalSupport`, `foodsToFavor`, `foodsToAvoid`, `dailySchedule`, `mindBodyPractices`.

---

### 5. Profile Endpoints

- `GET /profile` (**Auth required**): Returns (or auto-provisions) the user's row in `public.profiles`.
- `PUT /profile` (**Auth required**): Updates `fullName` / `avatarUrl` (`ProfileUpdateInput`) in `public.profiles`.

---

### 6. Assessment Persistence & Guest Claim

- `POST /assessments` (**Auth required**, `SaveAssessmentInput`): Persists a completed user assessment and syncs dosha percentages + `assessment_completed = true` on `public.profiles`.
- `POST /assessments/guest` (**Public**, `SaveGuestAssessmentInput`): Persists an unclaimed guest assessment tagged with `guestSessionId`. Returns `{"id": "<uuid>", "saved": true}`.
- `POST /assessments/claim` (**Auth required**, `ClaimGuestAssessmentInput`): Atomically claims an unclaimed guest assessment via `public.claim_guest_assessment()` in Neon PostgreSQL, binds it to `app_user_id`, and syncs `public.profiles`.
- `GET /assessments/latest` (**Auth required**): Returns `{"assessment": row | null}`.
- `GET /assessments/history` (**Auth required**): Returns `{"assessments": [...]}`.

---

### 7. Symptom History & AI Symptom Checker

- `GET /symptom-history` (**Auth required**): Returns `{"records": [...]}` for the authenticated user.
- `POST /symptom-history` (**Auth required**, `SymptomHistoryCreateInput`): Sanitizes and saves symptom consultation logs.
- `POST /symptom-checker` (**Optional or Required Bearer JWT** depending on `SYMPTOM_CHECKER_REQUIRE_AUTH`):
  - If `Authorization` header is sent, validates Neon JWT via `verify_neon_jwt`.
  - Streams personalized Ayurvedic Markdown responses (`text/event-stream`) using `LOVABLE_API_KEY` (or `AI_GATEWAY_API_KEY`).
  - Returns `429` or `402` cleanly if upstream AI gateway rate-limits or quota-exhausts.

---

### 8. Admin Schema Verification & Migrations

Protected by `X-Admin-Secret` or `Authorization: Bearer <ADMIN_SECRET>` (`hmac.compare_digest` against `ADMIN_SECRET`):

- `GET /db-status`: Verifies all 6 tables (`profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`, `user_identity_mappings`, `legacy_supabase_accounts`) and 3 SQL functions in Neon PostgreSQL.
- `POST /run-migrations`: Executes idempotent migrations `001`–`003` over direct unpooled PostgreSQL connection (`DATABASE_URL_UNPOOLED` / `DATABASE_URL_DIRECT`).

---

## Neon PostgreSQL Tables (`public` schema)

| Table | Purpose | RLS Enforcement |
|---|---|---|
| `public.profiles` | User profile & current dosha percentages | `FORCE ROW LEVEL SECURITY` (`user_id = current_setting('app.current_user_id', true)::uuid`) |
| `public.dosha_assessments` | Completed + guest constitutional assessments | `FORCE ROW LEVEL SECURITY` |
| `public.symptom_history` | AI Symptom Checker consultation logs | `FORCE ROW LEVEL SECURITY` |
| `public.user_engagement` | Streak & engagement metrics | `FORCE ROW LEVEL SECURITY` |
| `public.user_identity_mappings` | Maps `neon_auth.user.id` -> `app_user_id` | `FORCE ROW LEVEL SECURITY` (`app.neon_auth_user_id`) |
| `public.legacy_supabase_accounts` | Verified historical UUID directory (no secrets) | Restricted (`FORCE RLS`, accessed via `SECURITY DEFINER` function `resolve_or_link_user_identity`) |

---

## Guest Local Cache Lifecycle (`guestDoshaCache.ts`)

1. Unauthenticated user submits Assessment -> `POST /predict` computes ML classification and `POST /assessments/guest` persists a guest row in Neon PostgreSQL; result + `assessmentId` + `guestSessionId` stored in `localStorage`.
2. User signs up or signs in via `@neon/auth` -> `AuthContext` exchanges session for Neon JWT and triggers `POST /assessments/claim` (or falls back to `POST /assessments` if `assessmentId` wasn't saved).
3. Once claimed, `clearGuestCache()` clears `localStorage` and refreshes `Dashboard` and `Profile`.
