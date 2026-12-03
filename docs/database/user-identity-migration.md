# VedicWell — User Identity Migration & Legacy Account Linking Design

**Migration File:** [`backend/migrations/003_user_identity_mapping.sql`](../../backend/migrations/003_user_identity_mapping.sql)  
**Rollback File:** [`backend/migrations/003_user_identity_mapping_rollback.sql`](../../backend/migrations/003_user_identity_mapping_rollback.sql)  
**Repository Integration:** [`backend/repositories.py`](../../backend/repositories.py) (`resolve_or_link_identity`) & [`backend/main.py`](../../backend/main.py) (`_get_auth_user`)

---

## 1. Design Problem & Goal

Neon Managed Better Auth generates its own user UUIDs in `neon_auth.user.id`. Any historical user accounts created under Supabase Auth carried distinct `user_id` UUIDs referenced by `public.profiles`, `public.dosha_assessments`, `public.symptom_history`, and `public.user_engagement`.

Deleting historical user rows or blindly rewriting foreign keys without proving email ownership would risk data loss or cross-account takeover.

---

## 2. Architecture & Schema Solution

Migration `003_user_identity_mapping.sql` preserves all historical records intact and introduces two controlled mapping structures:

1. **`public.user_identity_mappings`**:
   - Maps `neon_auth_user_id` (`UUID UNIQUE`) -> `app_user_id` (`UUID UNIQUE`).
   - Tracks optional `legacy_supabase_user_id`, `normalized_email`, `linking_status` (`'native' | 'linked' | 'pending_verification'`), and `linked_at`.
   - Protected with `FORCE ROW LEVEL SECURITY` scoped by `app.neon_auth_user_id`.

2. **`public.legacy_supabase_accounts`**:
   - Minimal admin-populated directory storing **only** `legacy_user_id` (`UUID`), `normalized_email` (`TEXT UNIQUE`), and `email_verified` (`BOOLEAN`).
   - Stores **zero** password hashes, tokens, or auth secrets.

3. **`public.resolve_or_link_user_identity(p_neon_auth_user_id UUID, p_email TEXT, p_email_verified BOOLEAN)`**:
   - Invoked by FastAPI on every authenticated request after `verify_neon_jwt()` validates the Neon JWT signature, issuer, audience, and expiry.
   - **Verified Legacy Match (`p_email_verified = true`)**: Locks and claims an unlinked verified `legacy_supabase_accounts` row for that normalized email (`FOR UPDATE SKIP LOCKED`), binding `app_user_id = legacy_user_id` and `linking_status = 'linked'` so all historical profiles, assessments, and symptom logs immediately resolve under `app.current_user_id`.
   - **Unverified Legacy Email Match (`p_email_verified = false`)**: Refuses to grant access to the legacy account; assigns an isolated temporary `app_user_id` with `linking_status = 'pending_verification'`, preventing unverified account takeover while allowing safe promotion once verified (if no conflicting records exist).
   - **New Native Neon User (no legacy match)**: Allocates `app_user_id = p_neon_auth_user_id` with `linking_status = 'native'`.

---

## 3. Empirical Verification

- **Unit Test (`test_get_auth_user_resolves_identity_mapping` in `backend/test_main.py`)**: Verified `_get_auth_user` forwards `sub`, `email`, and `emailVerified` from verified Neon JWTs to `resolve_or_link_identity` and sets `user["id"] = app_user_id`.
- **Live Neon PostgreSQL Verification**: Executed `public.resolve_or_link_user_identity` directly against Neon branch `production`:
  - `p_email_verified = false` against a seeded `legacy_supabase_accounts` row returned `linking_status = 'pending_verification'`, `legacy_supabase_user_id = None`, and `app_user_id != legacy_uid`.
  - Subsequent `p_email_verified = true` promoted the mapping to `linking_status = 'linked'` with `app_user_id == legacy_uid`.
