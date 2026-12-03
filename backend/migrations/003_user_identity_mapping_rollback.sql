-- ==============================================================================
-- NEON POSTGRESQL ROLLBACK FOR MIGRATION 003 (DEV/RESET ONLY)
-- ==============================================================================

DROP FUNCTION IF EXISTS public.resolve_or_link_user_identity(UUID, TEXT, BOOLEAN);
DROP TRIGGER IF EXISTS update_user_identity_mappings_updated_at ON public.user_identity_mappings;
DROP TABLE IF EXISTS public.legacy_supabase_accounts;
DROP TABLE IF EXISTS public.user_identity_mappings;
