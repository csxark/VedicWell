# VedicWell — Ayurvedic Dosha Assessment & Personalized Wellness Platform

VedicWell combines traditional Ayurvedic wisdom (Tridosha science) with an XGBoost machine learning classifier, Neon Managed Better Auth, and a FastAPI + Neon PostgreSQL backend to deliver personalized constitutional insights, lifestyle recommendations, and AI-assisted symptom guidance.

## Features

- **Ayurvedic Dosha Assessment**: 11-question constitutional intake evaluated by a trained XGBoost classifier (`POST /predict`) with automatic local Ayurvedic scoring fallback when offline.
- **Seamless Guest-to-User Sync**: Complete an assessment as a guest (`POST /assessments/guest` + `guestDoshaCache`) and automatically claim ownership (`POST /assessments/claim`) when signing up or signing in.
- **Neon Managed Better Auth**: Email/password registration, sign-in, session management, and short-lived EdDSA JWT issuance via `@neon/auth` (`VITE_NEON_AUTH_URL`).
- **Personalized Wellness Dashboard**: View your Vata, Pitta, and Kapha breakdown, dietary recommendations, dinacharya rituals, herbal guidance, and assessment history (`GET /current-dosha`, `GET /recommendations`).
- **AI Symptom Checker**: Streaming SSE Ayurvedic guidance (`POST /symptom-checker`) via FastAPI with consultation history persisted per user in Neon PostgreSQL (`GET/POST /symptom-history`).
- **Ayurvedic Knowledge Base**: Curated Tridosha, Agni, seasonal regimen, and food compatibility reference library.

## Architecture

```
┌────────────────────────────────────────────────────────────────────────────┐
│                     VedicWell Client (React + TypeScript + Vite)           │
│  • AuthContext + authClient (@neon/auth + BetterAuthReactAdapter)          │
│  • doshaService / doshaApi (FastAPI client with Bearer EdDSA JWT)          │
│  • SymptomChecker (SSE consumer -> FastAPI POST /symptom-checker)          │
│  • guestDoshaCache (localStorage temporary cache pre-authentication)       │
└──────────────────┬───────────────────────────────────┬─────────────────────┘
                   │ Auth + JWT (`set-auth-jwt`)       │ REST + Bearer JWT
                   ▼                                   ▼
┌──────────────────────────────────┐   ┌─────────────────────────────────────┐
│    Neon Managed Better Auth      │   │     FastAPI Backend (Render)        │
│  • neon_auth schema (PG 18)      │   │  • PyJWT + PyJWKClient (JWKS EdDSA) │
│  • Email + password sessions     │   │  • Identity mapping & legacy linker │
│  • /.well-known/jwks.json        │   │  • XGBoost dosha_model.pkl + /recs  │
└──────────────────────────────────┘   │  • asyncpg pooled & RLS context     │
                                       │  • POST /symptom-checker SSE proxy  │
                                       └──────────────────┬──────────────────┘
                                                          │ SQL + RLS (`app.current_user_id`)
                                                          ▼
                                       ┌─────────────────────────────────────┐
                                       │      Neon PostgreSQL (Primary DB)   │
                                       │  • profiles, dosha_assessments      │
                                       │  • symptom_history, user_engagement │
                                       │  • user_identity_mappings           │
                                       └─────────────────────────────────────┘
```

## Quick Start (Local Development)

### 1. Frontend Setup

```bash
# Install Node dependencies
npm install

# Copy environment template and configure:
#   VITE_NEON_AUTH_URL (from `neon deploy`)
#   VITE_DOSHA_API_URL=http://localhost:8000
cp .env.example .env

# Run unit tests & development server
npm test
npm run dev
```

### 2. Backend Setup (FastAPI + Neon PostgreSQL)

```bash
cd backend
python -m venv .venv
# Activate venv (Windows: .venv\Scripts\activate | Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt

# Apply Neon PostgreSQL schema migrations (requires DATABASE_URL_UNPOOLED or DATABASE_URL_DIRECT)
python db_migrator.py --migrate

# Run backend unit tests
pytest test_main.py -v

# Start FastAPI locally
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

## Documentation

- **Core Architecture & APIs**
  - [API Contract](docs/API_CONTRACT.md)
  - [Deployment & Testing Guide](docs/DEPLOYMENT_AND_TESTING.md)
- **Database, Auth & Migration Reports (`docs/database/`)**
  - [Neon-Native Architecture](docs/database/neon-native-architecture.md)
  - [Database & System Architecture](docs/database/vedicwell-database-architecture.md)
  - [Neon Database Inventory](docs/database/vedicwell-database-inventory.md)
  - [Request Lifecycle & Endpoint Audit](docs/database/vedicwell-request-lifecycle.md)
  - [Neon Operations & Migration Runbook](docs/database/neon-execution-runbook.md)
  - [Neon Managed Better Auth Migration Report](docs/database/neon-auth-migration-report.md)
  - [User Identity Migration & Legacy Linking](docs/database/user-identity-migration.md)

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, `@neon/auth`, Vitest
- **Backend**: Python 3.12, FastAPI, Uvicorn, Pydantic v2, `asyncpg`, `PyJWT` (`cryptography`), `httpx`, XGBoost / scikit-learn
- **Auth & Database**: Neon Managed Better Auth, Neon PostgreSQL 18 (PgBouncer pooled + direct unpooled migrations)
- **Hosting**: Render (`render.yaml`, `vedic-dosha-ml-api`) + Vercel/Static Hosting (Vite frontend)
