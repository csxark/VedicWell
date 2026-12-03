-- ==============================================================================
-- NEON POSTGRESQL MIGRATION 002: ENFORCE RLS FOR TABLE OWNER (POST-DATA LOAD)
-- ==============================================================================
-- Execute AFTER initial pg_restore data migration completes so that even
-- connections using the Neon table owner role must bind app.current_user_id.
--
-- Note: Before running subsequent pg_restore data imports, temporarily run:
--   ALTER TABLE public.profiles NO FORCE ROW LEVEL SECURITY;
--   (and likewise for the other 3 tables), then re-apply this script.
-- ==============================================================================

ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.dosha_assessments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.symptom_history FORCE ROW LEVEL SECURITY;
ALTER TABLE public.user_engagement FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.user_identity_mappings FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.legacy_supabase_accounts FORCE ROW LEVEL SECURITY;
