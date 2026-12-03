# VedicWell — Supabase Dependency Audit

**Audit Date:** 2026-12-03  
**Scope:** Complete inventory and classification of every Supabase SDK, REST, RPC, SQL, Auth, Storage, Realtime, and Edge Function dependency across the repository.

---

## 1. Summary Matrix by Migration Category

| Category | Meaning | Found in Repository? | Action Required |
|---|---|---|---|
| **A — PostgreSQL Data & Logic** | Relational tables, constraints, triggers, RPCs, PostgREST queries | **Yes** (heavily used in frontend & backend) | **Migrate to Neon PostgreSQL** and route all browser DB access through FastAPI |
| **B — Authentication & Identity** | `supabase.auth.*`, `auth.users`, `auth.uid()`, JWT issuance & verification | **Yes** (Supabase GoTrue is the sole auth provider) | **Retain Supabase Auth for Phase 1–6** (with decoupled `user_id` UUIDs in Neon), or execute a separate auth migration later |
| **C — File Storage** | `supabase.storage.*`, storage buckets | **No** (`profiles.avatar_url` column exists, zero upload/bucket code) | **None required now** (audit complete; no buckets or files to migrate) |
| **D — Edge Functions, Realtime & Platform Services** | Deno Edge Functions, `supabase.channel()`, `auth.jwt()` | **Edge Function: Yes** (`symptom-checker`); **Realtime: No**; **`auth.jwt()`: No** | **Retain** `symptom-checker` Edge Function in Supabase during DB cutover, OR migrate it to FastAPI as an optional follow-up |

---

## 2. Exhaustive Dependency Search Results

### 2.1 Supabase Client Initialization & Configuration

| Artifact / File | Line(s) | Usage | Category |
|---|---|---|---|
| `supabase/config.toml` | `1–4` | `project_id = "jpcjqozuhsmloeugijsa"`, `[functions.symptom-checker] verify_jwt = false` | **D** |
| `src/integrations/supabase/client.ts` | `1–17` | Initializes `createClient<Database>(VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY)` with `localStorage` session persistence and `autoRefreshToken: true` | **A + B** (split: Auth remains on `supabase.auth`; DB `.from()`/`.rpc()` moves to FastAPI) |
| `src/integrations/supabase/types.ts` | `1–325` | Auto-generated TypeScript types for `public` tables and `claim_guest_assessment` RPC | **A** (replace/supplement with FastAPI API DTOs) |
| `backend/main.py` | `297–298` | Reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for Auth Admin API & PostgREST | **A + B** (`_fetch_latest_assessment` moves to Neon `asyncpg`; `_get_user_id_from_token` stays on Supabase Auth or local JWT JWKS) |
| `backend/db_migrator.py` | `48–56, 206–231` | Checks `DATABASE_URL` / `SUPABASE_DB_URL` / `POSTGRES_URL` (`asyncpg`) with fallback to `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` PostgREST check | **A** (update to Neon `DATABASE_URL` / `DATABASE_URL_DIRECT`) |

---

### 2.2 `supabase.from()` & Direct Frontend-to-Supabase Database Queries (Category A)

Every direct browser query to PostgreSQL via `@supabase/supabase-js` must be replaced by authenticated/guest FastAPI endpoints backed by Neon PostgreSQL:

| File | Line(s) | Table & Operation | Context / Purpose |
|---|---|---|---|
| `src/contexts/AuthContext.tsx` | `162–166` | `supabase.from("profiles").select("*").eq("user_id", userId).single()` | Load user profile on session boot and `refreshProfile()` |
| `src/contexts/AuthContext.tsx` | `291–294` | `supabase.from("profiles").update(updates).eq("user_id", user.id)` | Update `full_name` from `Profile.tsx` |
| `src/lib/doshaService.ts` | `127–131` | `supabase.from("dosha_assessments").insert(payload).select("id").maybeSingle()` | Persist unauthenticated guest assessment (`anon` role) |
| `src/lib/doshaService.ts` | `209–213` | `supabase.from("dosha_assessments").insert(payload).select("id").single()` | Persist authenticated user assessment |
| `src/lib/doshaService.ts` | `261–271` | `supabase.from("profiles").update({...}).eq("user_id", userId)` | Sync `dominant_dosha`, percentages, `assessment_completed = true` after assessment insert |
| `src/lib/doshaService.ts` | `293–300` | `supabase.from("dosha_assessments").select("*").eq("user_id", userId).eq("status", "completed").order("created_at", {ascending: false}).limit(1).maybeSingle()` | Fetch latest completed assessment (`Dashboard.tsx`, `Knowledge.tsx`) |
| `src/lib/doshaService.ts` | `345–350` | `supabase.from("dosha_assessments").select("*").eq("user_id", userId).eq("status", "completed").order("created_at", {ascending: false})` | Fetch completed assessment history |
| `src/lib/doshaService.ts` | `404–423` | `supabase.from("profiles").select("id").limit(0)` & `dosha_assessments` | `checkDatabaseReadiness()` table/column probe |
| `src/pages/Profile.tsx` | `112–116` | `supabase.from("dosha_assessments").select("*").eq("user_id", user.id).order("created_at", {ascending: false})` | Populate Profile History tab |
| `src/pages/Profile.tsx` | `122–126` | `supabase.from("symptom_history").select("*").eq("user_id", user.id).order("created_at", {ascending: false})` | Populate Profile Symptom Log tab |
| `src/pages/Profile.tsx` | `132–135` | `supabase.from("user_engagement").select("*", {count: "exact", head: true}).eq("user_id", user.id)` | Count engagement records (count currently unused) |
| `src/components/symptom-checker/SymptomChecker.tsx` | `139–145` | `supabase.from("symptom_history").insert({...})` | Persist AI symptom consultation after streaming finishes |
| `src/pages/Assessment.tsx` | `10` | `import { supabase } from "@/integrations/supabase/client";` | Unused direct import (delegates to `doshaService.ts`) |

---

### 2.3 `supabase.rpc()` & Database Functions (Category A + B)

| File | Line(s) | RPC / Function | Dependency | Migration Strategy |
|---|---|---|---|---|
| `src/contexts/AuthContext.tsx` | `97–100` | `supabase.rpc("claim_guest_assessment", {p_guest_session_id, p_assessment_id})` | Calls `public.claim_guest_assessment` which uses `auth.uid()` | **Move to FastAPI `POST /assessments/claim`** (authenticated via JWT); FastAPI verifies `user_id` and executes atomic claim transaction (`FOR UPDATE SKIP LOCKED`) or calls Neon function `claim_guest_assessment(p_user_id UUID, p_guest_session_id TEXT, p_assessment_id UUID)` |
| `backend/db_migrator.py` | `186–190` | `POST {supabase_url}/rest/v1/rpc/claim_guest_assessment` | Probes RPC existence via PostgREST | Replace with Neon PostgreSQL `information_schema.routines` check via `asyncpg` |

---

### 2.4 Service-Role Access (Category A + B)

| File | Line(s) | Usage | Migration Strategy |
|---|---|---|---|
| `backend/main.py` | `323–329` | `GET {SUPABASE_URL}/auth/v1/user` with `apikey: SUPABASE_SERVICE_ROLE_KEY` and user `Bearer` token | **Category B**: Keep for Supabase JWT verification (or switch to local JWT verification using Supabase JWT secret / JWKS to eliminate network hop per request) |
| `backend/main.py` | `355–368` | `GET {SUPABASE_URL}/rest/v1/dosha_assessments` with `apikey` & `Authorization: Bearer {SUPABASE_SERVICE_ROLE_KEY}` | **Category A**: Replace with `asyncpg` pooled query against Neon `DATABASE_URL` |
| `backend/main.py` | `635` | `ADMIN_SECRET` falls back to `SUPABASE_SERVICE_ROLE_KEY` | Decouple `ADMIN_SECRET` as a standalone required secret in Railway |
| `backend/db_migrator.py` | `147–203` | `check_schema_rest()` uses `SUPABASE_SERVICE_ROLE_KEY` against `/rest/v1/*` | **Category A**: Neon uses direct/pooled PostgreSQL (`check_schema_postgres`) |

---

### 2.5 `supabase.auth.*` Calls (Category B)

| File | Line(s) | Method | Purpose |
|---|---|---|---|
| `src/contexts/AuthContext.tsx` | `185` | `supabase.auth.onAuthStateChange(...)` | Reactive auth state listener, profile fetch, guest claim trigger |
| `src/contexts/AuthContext.tsx` | `208–209` | `supabase.auth.getSession()` | Initial session hydration on app boot |
| `src/contexts/AuthContext.tsx` | `253` | `supabase.auth.signUp(...)` | Email/password registration with `emailRedirectTo` & `full_name` metadata |
| `src/contexts/AuthContext.tsx` | `268` | `supabase.auth.signInWithPassword(...)` | Email/password login |
| `src/contexts/AuthContext.tsx` | `280` | `supabase.auth.signOut()` | Sign out & clear guest cache |
| `src/pages/Auth.tsx` | `152` | `supabase.auth.resetPasswordForEmail(...)` | Password recovery email dispatch |
| `src/pages/AuthCallback.tsx` | `55, 73, 94` | `getSession()`, `onAuthStateChange()` | Handle email verification & recovery redirect callbacks |
| `src/pages/AuthCallback.tsx` | `141` | `supabase.auth.updateUser({password})` | Complete password reset |
| `src/pages/Profile.tsx` | `200` | `supabase.auth.resend({type: "signup", email})` | Resend verification email |

---

### 2.6 SQL-Level Supabase Dependencies (`auth.uid()`, `auth.users`, `auth.jwt()`)

| Construct | Occurrences | Category | Neon Impact |
|---|---|---|---|
| `auth.users(id)` FK (`REFERENCES auth.users(id) ON DELETE CASCADE`) | 4 tables (`profiles`, `dosha_assessments`, `symptom_history`, `user_engagement`) in `20260206` and `all_in_one_setup.sql` | **B** | **Incompatible in Neon** (`auth` schema does not exist in Neon). Drop FK to `auth.users(id)` while preserving `user_id UUID` values identically |
| `ON auth.users` trigger (`on_auth_user_created` -> `handle_new_user()`) | `20260206` & `all_in_one_setup.sql` | **B** | **Incompatible in Neon**. Replace with idempotent profile provisioning in FastAPI (`ensure_profile_exists(user_id, full_name)`) |
| `UPDATE auth.users SET email_confirmed_at = now()` | `002_fix_auth_timestamps_and_constraints.sql:98-100` | **B** | **Incompatible in Neon**. Omit from Neon DDL |
| `auth.uid()` | 16 RLS policies across 4 tables + `claim_guest_assessment()` in `20261015`, `002`, `all_in_one_setup.sql` | **A + B** | **Incompatible natively in Neon**. Replace in Neon with session-scoped GUC (`current_setting('app.current_user_id', true)::uuid`) for RLS + mandatory `WHERE user_id = $1` filtering in FastAPI |
| `auth.jwt()` | **0 occurrences** | N/A | Not used |

---

### 2.7 Edge Functions, Storage, and Realtime (Categories C & D)

| Feature | Search Pattern | Result | Category | Disposition |
|---|---|---|---|---|
| **Edge Functions** | `supabase/functions/`, `/functions/v1/` | **1 active function:** `supabase/functions/symptom-checker/index.ts` (called by `SymptomChecker.tsx:76` using `VITE_SUPABASE_PUBLISHABLE_KEY`, `verify_jwt = false`, invokes Lovable AI Gateway via `LOVABLE_API_KEY`) | **D** | Keep operational on Supabase during DB migration (zero DB dependency inside the Edge Function itself); optionally port to FastAPI `POST /symptom-checker` later |
| **Storage Buckets** | `supabase.storage`, `storage.buckets`, `storage.objects` | **0 occurrences** (`profiles.avatar_url` is a plain nullable `TEXT` column with no upload UI) | **C** | No storage migration required |
| **Realtime Subscriptions** | `supabase.channel`, `.on('postgres_changes'`, `realtime` | **0 occurrences** | **D** | No realtime migration required |
