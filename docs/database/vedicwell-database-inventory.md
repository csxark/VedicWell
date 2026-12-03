# VedicWell — Neon Database Inventory

**Updated:** 2026-12-03  
**Database Engine:** Neon PostgreSQL 18 (`super-union-64616704`, branch `production`)  
**Migration Scripts:** [`backend/migrations/`](../../backend/migrations/) (`001_neon_initial_schema.sql`, `002_neon_enforce_rls_force.sql`, `003_user_identity_mapping.sql`)

---

## 1. Executive Summary of Database Objects

| Object Category | Count | Details |
|---|---|---|
| **Schemas** | 2 active | `public` (application-owned), `neon_auth` (Neon Managed Better Auth) |
| **Application Tables (`public`)** | 6 | `profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`, `user_identity_mappings`, `legacy_supabase_accounts` |
| **Views / Materialized Views** | 0 | None |
| **Custom Enums / Composite Types** | 0 | Domain constraints enforced via `TEXT` + `CHECK` constraints |
| **Sequences / Identity Columns** | 0 | Primary keys use `UUID NOT NULL DEFAULT gen_random_uuid()` |
| **Secondary Indexes** | 6 | `idx_dosha_assessments_guest_session`, `idx_dosha_assessments_user_status_created`, `idx_symptom_history_user_created`, `idx_user_engagement_user_id`, `idx_user_identity_mappings_neon_uid`, `idx_user_identity_mappings_email` |
| **Stored Functions** | 3 | `update_updated_at_column()`, `claim_guest_assessment(UUID, TEXT, UUID)`, `resolve_or_link_user_identity(UUID, TEXT, BOOLEAN)` |
| **Triggers** | 5 | `BEFORE UPDATE` timestamp triggers across `profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`, and `user_identity_mappings` |
| **RLS-Enabled Tables** | 6 of 6 | All 6 `public` tables have `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` |
| **Required Extensions** | 0 | Built-in `gen_random_uuid()` only (`pgvector` unused) |

---

## 2. Schemas

| Schema | Owner / Management | Role in VedicWell |
|---|---|---|
| `public` | Application-owned | Stores all 6 application tables, indexes, triggers, RLS policies, and business functions |
| `neon_auth` | Neon Managed Better Auth | Stores `neon_auth."user"`, `neon_auth.session`, `neon_auth.account`, `neon_auth.project_config`, and JWKS signing metadata |

---

## 3. Authoritative Migration Files (`backend/migrations/`)

| File | Purpose |
|---|---|
| `001_neon_initial_schema.sql` | Creates `update_updated_at_column()`, `profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`, all `CHECK` constraints, indexes, triggers, `claim_guest_assessment(UUID, TEXT, UUID)`, and session-GUC RLS policies (`app.current_user_id`) |
| `002_neon_enforce_rls_force.sql` | Enforces `FORCE ROW LEVEL SECURITY` on all `public` tables so even table owners respect transaction-scoped RLS |
| `003_user_identity_mapping.sql` | Creates `user_identity_mappings`, `legacy_supabase_accounts`, `resolve_or_link_user_identity(UUID, TEXT, BOOLEAN)`, and owner-scoped RLS policies |
| `001_neon_rollback.sql` & `003_user_identity_mapping_rollback.sql` | Clean teardown/rollback scripts for dev/staging environments |

Schema readiness is verified programmatically via `python backend/db_migrator.py --check` and `GET /db-status`.

---

## 4. Detailed Table Inventory (`public`)

### 4.1 `public.profiles`
- **Purpose:** User profile metadata (`full_name`, `avatar_url`), current normalized Dosha percentages (`vata_percentage`, `pitta_percentage`, `kapha_percentage`), `dominant_dosha`, and `assessment_completed`.
- **Key Constraints:** `PRIMARY KEY (id)`, `UNIQUE (user_id)`, no-HTML & length checks (`2–60` chars), percentage bounds `0..100`, `dominant_dosha IN ('vata', 'pitta', 'kapha')`.
- **RLS Policy:** `user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid` (`FORCE ROW LEVEL SECURITY`).

### 4.2 `public.dosha_assessments`
- **Purpose:** Authenticated and guest Dosha assessments (`user_id` nullable for unclaimed guests), storing 11 intake answers (`answers JSONB`), heuristic counts, XGBoost ML outputs (`confidence`, `secondary_dosha`, `secondary_confidence`, `key_traits`), `prediction_source`, `status`, and claim tracking (`guest_session_id`, `claimed_at`, `original_guest_session_id`).
- **Indexes:**
  - `idx_dosha_assessments_guest_session (guest_session_id) WHERE guest_session_id IS NOT NULL`
  - `idx_dosha_assessments_user_status_created (user_id, status, created_at DESC) WHERE user_id IS NOT NULL`
- **RLS Policy:** Transaction-scoped via `app.current_user_id` + guest lookup bounded to `app.claim_guest_session_id`.

### 4.3 `public.symptom_history`
- **Purpose:** Persists AI Symptom Checker queries (`symptoms`, `dosha_type`, `additional_context`, `ai_response`) per authenticated user.
- **Index:** `idx_symptom_history_user_created (user_id, created_at DESC)`.
- **Constraints:** `symptoms` length `3–2000` without HTML tags (`!~ '<[^>]+>'`), `dosha_type IN ('vata', 'pitta', 'kapha', 'tridosha', 'Unknown')`.
- **RLS Policy:** `user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid`.

### 4.4 `public.user_engagement`
- **Purpose:** Engagement/activity event store (`activity_type`, `activity_data JSONB`).
- **Index:** `idx_user_engagement_user_id (user_id)`.
- **RLS Policy:** `user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid`.

### 4.5 `public.user_identity_mappings`
- **Purpose:** Deterministic mapping from `neon_auth.user.id` (`neon_auth_user_id`) to internal `app_user_id`, tracking `linking_status` (`native | linked | pending_verification`), `normalized_email`, `legacy_supabase_user_id`, and `linked_at`.
- **Indexes:** `idx_user_identity_mappings_neon_uid`, `idx_user_identity_mappings_email`.
- **RLS Policy:** `neon_auth_user_id = NULLIF(current_setting('app.neon_auth_user_id', true), '')::uuid`.

### 4.6 `public.legacy_supabase_accounts`
- **Purpose:** Optional directory holding pre-migration `legacy_user_id`, `normalized_email`, and `email_verified` flag (zero passwords or tokens) so returning historical users re-link cleanly upon verified Neon Auth email ownership.
- **Access:** Locked down behind `FORCE ROW LEVEL SECURITY`; accessed solely through `SECURITY DEFINER` function `public.resolve_or_link_user_identity()`.
