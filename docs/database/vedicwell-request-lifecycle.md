# VedicWell — Request Lifecycle & Endpoint Audit

**Updated:** 2026-12-03  
**Scope:** End-to-end request flows across React SPA (`@neon/auth`), Railway FastAPI (`backend/main.py`), Neon Managed Better Auth, AI Gateway, and Neon PostgreSQL.

---

## 1. Lifecycle Diagrams

### 1.1 Authentication, Session Restoration & Guest Assessment Claim

```mermaid
sequenceDiagram
    participant U as Browser (Auth / AuthContext)
    participant LS as localStorage (dosha_guest_cache)
    participant NA as Neon Managed Better Auth
    participant API as Railway FastAPI
    participant NDB as Neon PostgreSQL (FORCE RLS)

    Note over U,NDB: Registration / Sign-In / Session Restore
    U->>NA: authClient.signUp.email() / signIn.email() / getSession()
    NA-->>U: HttpOnly session cookie + header set-auth-jwt (EdDSA JWT)
    U->>API: GET /profile (Authorization: Bearer <Neon JWT>)
    API->>NA: [Cached 5m] Fetch public keys from NEON_AUTH_JWKS_URL
    API->>API: verify_neon_jwt() checks sig (EdDSA), exp, iss, aud, UUID sub
    API->>NDB: resolve_or_link_user_identity(neon_uid, email, emailVerified)
    API->>NDB: SELECT/INSERT public.profiles (SET LOCAL app.current_user_id)
    NDB-->>U: Profile JSON -> AuthContext state

    Note over U,NDB: Pending Guest Assessment Claim
    U->>LS: readGuestCache()
    alt Guest cache has server assessmentId
        U->>API: POST /assessments/claim ({guestSessionId, assessmentId} + Bearer JWT)
        API->>NDB: public.claim_guest_assessment(app_user_id, guestSessionId, assessmentId)
        API-->>U: {success: true, assessment_id, dominant_dosha}
        U->>LS: clearGuestCache()
    else Local cache only (no server assessmentId)
        U->>API: POST /assessments (assessment payload + Bearer JWT)
        API->>NDB: INSERT public.dosha_assessments + UPSERT public.profiles
        U->>LS: clearGuestCache()
    end
```

### 1.2 Dosha Assessment Submission & Prediction

```mermaid
sequenceDiagram
    participant A as Assessment.tsx
    participant LS as localStorage
    participant API as Railway FastAPI
    participant NDB as Neon PostgreSQL

    A->>A: Validate 11 answers (Zod AssessmentAnswersSchema)
    A->>API: GET /health (wakeBackend up to 3 retries)
    A->>API: POST /predict (11 enum answers)
    API-->>A: {primaryDosha, confidence, secondaryDosha, secondaryConfidence, keyTraits}
    alt Authenticated user
        A->>API: POST /assessments (Bearer Neon JWT)
        API->>NDB: INSERT public.dosha_assessments + sync public.profiles percentages
        A->>API: GET /profile (refresh AuthContext)
    else Guest user
        A->>LS: writeGuestCache(...) -> generates guestSessionId
        A->>API: POST /assessments/guest ({guestSessionId, ...})
        API->>NDB: INSERT public.dosha_assessments (user_id=NULL, guest_session_id)
        API-->>LS: markGuestCacheSynced(assessmentId)
    end
```

### 1.3 Symptom Checker (SSE Streaming & Consultation History)

```mermaid
sequenceDiagram
    participant SC as SymptomChecker.tsx
    participant API as Railway FastAPI
    participant AI as AI Gateway (google/gemini-3-flash-preview)
    participant NDB as Neon PostgreSQL

    SC->>SC: Validate SymptomCheckerInputSchema + sanitizeText()
    SC->>API: POST /symptom-checker (+ optional Bearer Neon JWT)
    API->>API: Validate <=50KB, SymptomCheckerInput, verify_neon_jwt if Bearer present
    API->>AI: POST /v1/chat/completions (stream: true, LOVABLE_API_KEY)
    AI-->>API: SSE delta chunks
    API-->>SC: text/event-stream chunks (rendered live via ReactMarkdown)
    alt Authenticated user AND fullResponse non-empty
        SC->>API: POST /symptom-history (Bearer Neon JWT)
        API->>NDB: INSERT public.symptom_history (SET LOCAL app.current_user_id)
    end
```

---

## 2. FastAPI Endpoint Summary (`backend/main.py`)

| Endpoint | Method | Auth | Neon DB Scope | Purpose |
|---|---|---|---|---|
| `/` | `GET` | Public | None | API banner (`Dosha Prediction AI API`) |
| `/health` | `GET` | Public | Config check | Service status, `model_loaded`, `database_configured`, `auth_configured` |
| `/predict` | `POST` | Public (`30/min`) | None | XGBoost ML classification + rule-based fallback |
| `/profile` | `GET` / `PUT` | Bearer Neon JWT (`60/min`) | `public.profiles` | Auto-provision / update user profile |
| `/assessments` | `POST` | Bearer Neon JWT (`60/min`) | `public.dosha_assessments`, `public.profiles` | Save completed assessment & sync profile percentages |
| `/assessments/guest` | `POST` | Public (`30/min`) | `public.dosha_assessments` | Persist unclaimed guest assessment (`user_id = NULL`) |
| `/assessments/claim` | `POST` | Bearer Neon JWT (`60/min`) | `public.claim_guest_assessment` | Atomic guest-to-user claim via `FOR UPDATE SKIP LOCKED` |
| `/assessments/latest` | `GET` | Bearer Neon JWT (`60/min`) | `public.dosha_assessments` | Fetch newest completed assessment |
| `/assessments/history` | `GET` | Bearer Neon JWT (`60/min`) | `public.dosha_assessments` | List user's assessment history |
| `/current-dosha` | `GET` | Bearer Neon JWT (`60/min`) | `public.dosha_assessments` | Latest dosha summary (`404` if none) |
| `/recommendations` | `GET` | Bearer Neon JWT (`60/min`) | `public.dosha_assessments` | Personalized diet, rituals, herbs & yoga guidance |
| `/symptom-history` | `GET` / `POST` | Bearer Neon JWT (`60/min`) | `public.symptom_history` | Fetch / save sanitized symptom consultations |
| `/symptom-checker` | `POST` | Optional / configurable JWT (`30/min`) | None (AI proxy) | Stream personalized Ayurvedic SSE guidance |
| `/db-status` | `GET` | `X-Admin-Secret` / Bearer `ADMIN_SECRET` | Schema inspection | Verify all 6 tables & 3 SQL functions |
| `/run-migrations` | `POST` | `X-Admin-Secret` / Bearer `ADMIN_SECRET` | Direct DDL | Execute `001`–`003` idempotent migrations |
