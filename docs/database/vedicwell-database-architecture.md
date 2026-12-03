# VedicWell — Database & System Architecture

**Updated:** 2026-12-03  
**Status:** Production Neon-Native Architecture (Supabase Decommissioned)

---

## 1. System Architecture

VedicWell uses a Neon-native architecture with **Neon Managed Better Auth** for browser authentication, **Render FastAPI** (`backend/main.py`, `vedic-dosha-ml-api`) as the controlled API, ML inference, AI SSE gateway, and data-access layer, and **Neon PostgreSQL 18** as the sole primary relational database.

```mermaid
flowchart LR
    Browser["React 18 + TypeScript SPA<br/>(Vite + @neon/auth)"]
    LocalCache["localStorage<br/>(dosha_guest_cache)"]
    NeonAuth["Neon Managed Better Auth<br/>(neon_auth schema + /.well-known/jwks.json)"]
    FastAPI["Render FastAPI Service<br/>(backend/main.py + XGBoost)"]
    NeonDB["Neon PostgreSQL 18<br/>(PgBouncer Pooled + FORCE RLS)"]
    LovableAI["AI Gateway<br/>(google/gemini-3-flash-preview)"]

    Browser <--> LocalCache
    Browser -- "signUp, signIn, signOut,<br/>getSession, token()" --> NeonAuth
    Browser -- "POST /predict, POST /assessments/guest,<br/>GET /health (Public)" --> FastAPI
    Browser -- "/profile, /assessments*, /current-dosha,<br/>/recommendations, /symptom-history,<br/>POST /symptom-checker (Bearer EdDSA JWT)" --> FastAPI
    FastAPI -- "JWKS Public Keys<br/>(PyJWKClient 5m cache)" --> NeonAuth
    FastAPI -- "asyncpg transaction<br/>SET LOCAL app.current_user_id" --> NeonDB
    FastAPI -- "POST /v1/chat/completions<br/>(SSE Stream + LOVABLE_API_KEY)" --> LovableAI
```

### Key Architectural Guarantees

1. **Controlled Database Access Path:**
   - The browser **never connects directly to PostgreSQL** and holds zero database credentials or secrets.
   - All database reads and writes execute inside **FastAPI (`backend/repositories.py`)** via `asyncpg` pooled connections (`DATABASE_URL`, `statement_cache_size=0` for PgBouncer compatibility).
   - Every authenticated query runs inside `db_transaction()` ([`backend/db.py`](../../backend/db.py)), which sets transaction-local RLS GUCs (`app.current_user_id` and `app.neon_auth_user_id`).
2. **Authentication & Identity Resolution:**
   - **Neon Managed Better Auth (`@neon/auth@0.8.2`)** manages sessions and issues short-lived **EdDSA JWTs** (`iss` / `aud` equal to the Neon Auth endpoint origin).
   - [`backend/auth.py`](../../backend/auth.py) validates every Bearer JWT locally via cached JWKS keys (`ALLOWED_JWT_ALGORITHMS = ["EdDSA", "ES256", "RS256"]`).
   - [`public.resolve_or_link_user_identity()`](../../backend/migrations/003_user_identity_mapping.sql) maps `neon_auth.user.id` to the application's internal `app_user_id`, safely linking legacy historical records from `legacy_supabase_accounts` only when `emailVerified = true`.
3. **AI & Knowledge Stack:**
   - **AI Symptom Checker** runs via FastAPI `POST /symptom-checker` SSE streaming (`httpx.AsyncClient` + `LOVABLE_API_KEY`). Authenticated users persist consultations via `POST /symptom-history`.
   - **Knowledge Base** (`src/data/knowledge/*.ts`) is curated static TypeScript content with client-side personalization driven by `GET /profile` / `GET /current-dosha`.
   - Pinecone, Neo4j, Mistral, `pgvector`, and Supabase services are not used in this codebase.

---

## 2. Entity Relationship Diagram (Neon PostgreSQL Schema)

```mermaid
erDiagram
    NEON_AUTH_USER["neon_auth.user (Neon Managed)"] {
        uuid id PK
        text email
        boolean emailVerified
        text name
    }

    IDENTITY_MAPPINGS["public.user_identity_mappings"] {
        uuid id PK
        uuid app_user_id UK
        uuid neon_auth_user_id UK
        uuid legacy_supabase_user_id UK "nullable"
        text normalized_email "nullable"
        text linking_status "native|linked|pending_verification"
        timestamptz linked_at "nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    LEGACY_ACCOUNTS["public.legacy_supabase_accounts"] {
        uuid legacy_user_id PK
        text normalized_email UK
        boolean email_verified
        timestamptz imported_at
    }

    PROFILES["public.profiles"] {
        uuid id PK
        uuid user_id UK "app_user_id"
        text full_name "2-60 chars, no HTML"
        text avatar_url "nullable"
        text dominant_dosha "vata|pitta|kapha"
        int vata_percentage "0-100"
        int pitta_percentage "0-100"
        int kapha_percentage "0-100"
        boolean assessment_completed "NOT NULL default false"
        timestamptz created_at
        timestamptz updated_at
    }

    DOSHA_ASSESSMENTS["public.dosha_assessments"] {
        uuid id PK
        uuid user_id "app_user_id (NULLABLE for guests)"
        text dominant_dosha "vata|pitta|kapha|Vata|Pitta|Kapha"
        int vata_score ">= 0"
        int pitta_score ">= 0"
        int kapha_score ">= 0"
        jsonb answers "11 answers + _ml_prediction"
        double confidence "0.0-1.0, NOT NULL"
        text secondary_dosha "nullable"
        double secondary_confidence "0.0-1.0, nullable"
        text prediction_source "api|local|simple"
        jsonb key_traits "NOT NULL default []"
        text status "completed|in_progress|draft"
        text guest_session_id "nullable, partial index"
        timestamptz claimed_at "nullable"
        text original_guest_session_id "nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    SYMPTOM_HISTORY["public.symptom_history"] {
        uuid id PK
        uuid user_id "app_user_id"
        text symptoms "3-2000 chars, no HTML"
        text dosha_type "vata|pitta|kapha|tridosha|Unknown"
        text additional_context "nullable"
        text ai_response "nullable"
        timestamptz created_at
        timestamptz updated_at
    }

    USER_ENGAGEMENT["public.user_engagement"] {
        uuid id PK
        uuid user_id "app_user_id"
        text activity_type "non-empty"
        jsonb activity_data "jsonb"
        timestamptz created_at
        timestamptz updated_at
    }

    NEON_AUTH_USER ||--o| IDENTITY_MAPPINGS : "neon_auth_user_id"
    IDENTITY_MAPPINGS o|..o| LEGACY_ACCOUNTS : "verified email link"
    IDENTITY_MAPPINGS ||--o| PROFILES : "app_user_id -> user_id"
    IDENTITY_MAPPINGS ||--o{ DOSHA_ASSESSMENTS : "app_user_id -> user_id"
    IDENTITY_MAPPINGS ||--o{ SYMPTOM_HISTORY : "app_user_id -> user_id"
    IDENTITY_MAPPINGS ||--o{ USER_ENGAGEMENT : "app_user_id -> user_id"
```
