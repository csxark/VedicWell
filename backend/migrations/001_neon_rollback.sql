-- ==============================================================================
-- NEON POSTGRESQL ROLLBACK FOR MIGRATION 001 (DESTRUCTIVE — DEV/RESET ONLY)
-- ==============================================================================
-- Reverses 001_neon_initial_schema.sql cleanly. Do NOT run against production
-- without an explicit verified backup.
-- ==============================================================================

DROP TRIGGER IF EXISTS update_user_engagement_updated_at ON public.user_engagement;
DROP TRIGGER IF EXISTS update_symptom_history_updated_at ON public.symptom_history;
DROP TRIGGER IF EXISTS update_dosha_assessments_updated_at ON public.dosha_assessments;
DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;

DROP FUNCTION IF EXISTS public.claim_guest_assessment(UUID, TEXT, UUID);
DROP FUNCTION IF EXISTS public.claim_guest_assessment(TEXT, UUID);
DROP FUNCTION IF EXISTS public.update_updated_at_column();

DROP TABLE IF EXISTS public.user_engagement;
DROP TABLE IF EXISTS public.symptom_history;
DROP TABLE IF EXISTS public.dosha_assessments;
DROP TABLE IF EXISTS public.profiles;
