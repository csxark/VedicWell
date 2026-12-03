-- ==============================================================================
-- NEON POSTGRESQL MIGRATION 001: CANONICAL VEDICWELL SCHEMA (IDEMPOTENT)
-- ==============================================================================
-- Reconciles all Supabase migrations (20260206, 20260915, 20261015, 002, 003)
-- for Neon PostgreSQL while removing Supabase-managed auth.* schema coupling.
--
-- Notes:
--   1. Existing Supabase auth.users UUIDs are preserved in user_id columns.
--   2. auth.uid() is replaced with session-scoped GUC:
--        NULLIF(current_setting('app.current_user_id', true), '')::uuid
--   3. Execute via direct connection (DATABASE_URL_DIRECT), never pooled.
--   4. Run 002_neon_enforce_rls_force.sql AFTER pg_restore data import if
--      connecting as the table owner in runtime.
-- ==============================================================================

-- ─── 1. Timestamp Updater Function ────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ─── 2. Core Application Tables ───────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE,
  full_name TEXT,
  avatar_url TEXT,
  dominant_dosha TEXT,
  vata_percentage INTEGER DEFAULT 0,
  pitta_percentage INTEGER DEFAULT 0,
  kapha_percentage INTEGER DEFAULT 0,
  assessment_completed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.dosha_assessments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID,
  dominant_dosha TEXT NOT NULL,
  vata_score INTEGER NOT NULL DEFAULT 0,
  pitta_score INTEGER NOT NULL DEFAULT 0,
  kapha_score INTEGER NOT NULL DEFAULT 0,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  secondary_dosha TEXT,
  secondary_confidence DOUBLE PRECISION,
  prediction_source TEXT NOT NULL DEFAULT 'api',
  key_traits JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'completed',
  guest_session_id TEXT,
  claimed_at TIMESTAMPTZ,
  original_guest_session_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.symptom_history (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  symptoms TEXT NOT NULL,
  dosha_type TEXT,
  additional_context TEXT,
  ai_response TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_engagement (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  activity_type TEXT NOT NULL,
  activity_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─── 3. Reconcile Columns If Tables Pre-Existed ───────────────────────────────

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS assessment_completed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.dosha_assessments
  ALTER COLUMN user_id DROP NOT NULL;

ALTER TABLE public.dosha_assessments
  ADD COLUMN IF NOT EXISTS confidence DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  ADD COLUMN IF NOT EXISTS secondary_dosha TEXT,
  ADD COLUMN IF NOT EXISTS secondary_confidence DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS prediction_source TEXT NOT NULL DEFAULT 'api',
  ADD COLUMN IF NOT EXISTS key_traits JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS guest_session_id TEXT,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS original_guest_session_id TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.symptom_history
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

ALTER TABLE public.user_engagement
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- ─── 4. Strict Validation & Integrity CHECK Constraints ───────────────────────

-- profiles
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_full_name_length_check,
  DROP CONSTRAINT IF EXISTS profiles_full_name_no_html_check,
  DROP CONSTRAINT IF EXISTS profiles_dominant_dosha_check,
  DROP CONSTRAINT IF EXISTS profiles_vata_percentage_range_check,
  DROP CONSTRAINT IF EXISTS profiles_pitta_percentage_range_check,
  DROP CONSTRAINT IF EXISTS profiles_kapha_percentage_range_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_full_name_length_check
    CHECK (full_name IS NULL OR (length(trim(full_name)) >= 2 AND length(full_name) <= 60)),
  ADD CONSTRAINT profiles_full_name_no_html_check
    CHECK (full_name IS NULL OR full_name !~ '<[^>]+>'),
  ADD CONSTRAINT profiles_dominant_dosha_check
    CHECK (dominant_dosha IS NULL OR dominant_dosha IN ('vata', 'pitta', 'kapha')),
  ADD CONSTRAINT profiles_vata_percentage_range_check
    CHECK (vata_percentage >= 0 AND vata_percentage <= 100),
  ADD CONSTRAINT profiles_pitta_percentage_range_check
    CHECK (pitta_percentage >= 0 AND pitta_percentage <= 100),
  ADD CONSTRAINT profiles_kapha_percentage_range_check
    CHECK (kapha_percentage >= 0 AND kapha_percentage <= 100);

-- dosha_assessments
ALTER TABLE public.dosha_assessments
  DROP CONSTRAINT IF EXISTS dosha_assessments_owner_check,
  DROP CONSTRAINT IF EXISTS dosha_assessments_status_check,
  DROP CONSTRAINT IF EXISTS dosha_assessments_dominant_dosha_check,
  DROP CONSTRAINT IF EXISTS dosha_assessments_secondary_dosha_check,
  DROP CONSTRAINT IF EXISTS dosha_assessments_confidence_range_check,
  DROP CONSTRAINT IF EXISTS dosha_assessments_secondary_confidence_range_check,
  DROP CONSTRAINT IF EXISTS dosha_assessments_scores_non_negative_check,
  DROP CONSTRAINT IF EXISTS dosha_assessments_prediction_source_check;

ALTER TABLE public.dosha_assessments
  ADD CONSTRAINT dosha_assessments_owner_check
    CHECK (user_id IS NOT NULL OR guest_session_id IS NOT NULL),
  ADD CONSTRAINT dosha_assessments_status_check
    CHECK (status IN ('completed', 'in_progress', 'draft')),
  ADD CONSTRAINT dosha_assessments_dominant_dosha_check
    CHECK (dominant_dosha IN ('vata', 'pitta', 'kapha', 'Vata', 'Pitta', 'Kapha')),
  ADD CONSTRAINT dosha_assessments_secondary_dosha_check
    CHECK (secondary_dosha IS NULL OR secondary_dosha IN ('vata', 'pitta', 'kapha', 'Vata', 'Pitta', 'Kapha')),
  ADD CONSTRAINT dosha_assessments_confidence_range_check
    CHECK (confidence IS NULL OR (confidence >= 0.0 AND confidence <= 1.0)),
  ADD CONSTRAINT dosha_assessments_secondary_confidence_range_check
    CHECK (secondary_confidence IS NULL OR (secondary_confidence >= 0.0 AND secondary_confidence <= 1.0)),
  ADD CONSTRAINT dosha_assessments_scores_non_negative_check
    CHECK (vata_score >= 0 AND pitta_score >= 0 AND kapha_score >= 0),
  ADD CONSTRAINT dosha_assessments_prediction_source_check
    CHECK (prediction_source IN ('api', 'local', 'simple'));

-- symptom_history
ALTER TABLE public.symptom_history
  DROP CONSTRAINT IF EXISTS symptom_history_symptoms_length_check,
  DROP CONSTRAINT IF EXISTS symptom_history_symptoms_no_html_check,
  DROP CONSTRAINT IF EXISTS symptom_history_dosha_type_check;

ALTER TABLE public.symptom_history
  ADD CONSTRAINT symptom_history_symptoms_length_check
    CHECK (length(trim(symptoms)) >= 3 AND length(symptoms) <= 2000),
  ADD CONSTRAINT symptom_history_symptoms_no_html_check
    CHECK (symptoms !~ '<[^>]+>'),
  ADD CONSTRAINT symptom_history_dosha_type_check
    CHECK (dosha_type IS NULL OR dosha_type IN ('vata', 'pitta', 'kapha', 'tridosha', 'Unknown'));

-- user_engagement
ALTER TABLE public.user_engagement
  DROP CONSTRAINT IF EXISTS user_engagement_type_non_empty_check,
  DROP CONSTRAINT IF EXISTS user_engagement_activity_type_non_empty_check;

ALTER TABLE public.user_engagement
  ADD CONSTRAINT user_engagement_activity_type_non_empty_check
    CHECK (length(trim(activity_type)) > 0);

-- ─── 5. Indexes ───────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_dosha_assessments_guest_session
  ON public.dosha_assessments (guest_session_id)
  WHERE guest_session_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_dosha_assessments_user_status_created
  ON public.dosha_assessments (user_id, status, created_at DESC)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_symptom_history_user_created
  ON public.symptom_history (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_engagement_user_id
  ON public.user_engagement (user_id);

-- ─── 6. Updated-At Triggers ───────────────────────────────────────────────────

DROP TRIGGER IF EXISTS update_profiles_updated_at ON public.profiles;
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_dosha_assessments_updated_at ON public.dosha_assessments;
CREATE TRIGGER update_dosha_assessments_updated_at
  BEFORE UPDATE ON public.dosha_assessments
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_symptom_history_updated_at ON public.symptom_history;
CREATE TRIGGER update_symptom_history_updated_at
  BEFORE UPDATE ON public.symptom_history
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_user_engagement_updated_at ON public.user_engagement;
CREATE TRIGGER update_user_engagement_updated_at
  BEFORE UPDATE ON public.user_engagement
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- ─── 7. Atomic Guest Assessment Claim Function (Neon-Compatible) ──────────────

-- Drop legacy 2-arg signature if present before creating Neon 3-arg signature
DROP FUNCTION IF EXISTS public.claim_guest_assessment(TEXT, UUID);

CREATE OR REPLACE FUNCTION public.claim_guest_assessment(
  p_user_id          UUID,
  p_guest_session_id TEXT,
  p_assessment_id    UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.dosha_assessments%ROWTYPE;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_authenticated');
  END IF;

  -- Bind transaction-local RLS context for FORCE ROW LEVEL SECURITY safety
  PERFORM set_config('app.current_user_id', p_user_id::text, true);
  PERFORM set_config('app.claim_guest_session_id', COALESCE(p_guest_session_id, ''), true);

  SELECT * INTO v_row
  FROM public.dosha_assessments
  WHERE id               = p_assessment_id
    AND guest_session_id = p_guest_session_id
    AND user_id          IS NULL
    AND claimed_at       IS NULL
  FOR UPDATE SKIP LOCKED;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'reason', 'not_found_or_already_claimed');
  END IF;

  UPDATE public.dosha_assessments
  SET
    user_id                   = p_user_id,
    status                    = 'completed',
    claimed_at                = now(),
    original_guest_session_id = p_guest_session_id,
    guest_session_id          = NULL,
    updated_at                = now()
  WHERE id = v_row.id;

  INSERT INTO public.profiles (user_id, dominant_dosha, assessment_completed, updated_at)
  VALUES (p_user_id, lower(v_row.dominant_dosha), true, now())
  ON CONFLICT (user_id) DO UPDATE
    SET dominant_dosha       = EXCLUDED.dominant_dosha,
        assessment_completed = true,
        updated_at           = now();

  RETURN jsonb_build_object(
    'success',        true,
    'assessment_id',  v_row.id,
    'dominant_dosha', lower(v_row.dominant_dosha)
  );
END;
$$;

-- ─── 8. Neon-Compatible Row Level Security Policies ───────────────────────────

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dosha_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.symptom_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_engagement ENABLE ROW LEVEL SECURITY;

-- profiles policies
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile" ON public.profiles
  FOR SELECT
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile" ON public.profiles
  FOR INSERT
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can delete their own profile" ON public.profiles;
CREATE POLICY "Users can delete their own profile" ON public.profiles
  FOR DELETE
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

-- dosha_assessments policies
DROP POLICY IF EXISTS "Users can view their own assessments" ON public.dosha_assessments;
CREATE POLICY "Users can view their own assessments" ON public.dosha_assessments
  FOR SELECT
  USING (
    user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    OR (
      user_id IS NULL
      AND claimed_at IS NULL
      AND guest_session_id IS NOT NULL
      AND guest_session_id = NULLIF(current_setting('app.claim_guest_session_id', true), '')
    )
  );

DROP POLICY IF EXISTS "Users and guests can create assessments" ON public.dosha_assessments;
CREATE POLICY "Users and guests can create assessments" ON public.dosha_assessments
  FOR INSERT
  WITH CHECK (
    (
      user_id IS NOT NULL
      AND user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    )
    OR (
      user_id IS NULL
      AND guest_session_id IS NOT NULL
      AND claimed_at IS NULL
    )
  );

DROP POLICY IF EXISTS "Users can update or claim assessments" ON public.dosha_assessments;
CREATE POLICY "Users can update or claim assessments" ON public.dosha_assessments
  FOR UPDATE
  USING (
    user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    OR (
      user_id IS NULL
      AND claimed_at IS NULL
      AND guest_session_id IS NOT NULL
      AND guest_session_id = NULLIF(current_setting('app.claim_guest_session_id', true), '')
    )
  )
  WITH CHECK (
    user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );

DROP POLICY IF EXISTS "Users can delete their own assessments" ON public.dosha_assessments;
CREATE POLICY "Users can delete their own assessments" ON public.dosha_assessments
  FOR DELETE
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

-- symptom_history policies
DROP POLICY IF EXISTS "Users can view their own symptom history" ON public.symptom_history;
CREATE POLICY "Users can view their own symptom history" ON public.symptom_history
  FOR SELECT
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can create their own symptom records" ON public.symptom_history;
CREATE POLICY "Users can create their own symptom records" ON public.symptom_history
  FOR INSERT
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can update their own symptom records" ON public.symptom_history;
CREATE POLICY "Users can update their own symptom records" ON public.symptom_history
  FOR UPDATE
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid)
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can delete their own symptom records" ON public.symptom_history;
CREATE POLICY "Users can delete their own symptom records" ON public.symptom_history
  FOR DELETE
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

-- user_engagement policies
DROP POLICY IF EXISTS "Users can view their own engagement" ON public.user_engagement;
CREATE POLICY "Users can view their own engagement" ON public.user_engagement
  FOR SELECT
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can create their own engagement records" ON public.user_engagement;
CREATE POLICY "Users can create their own engagement records" ON public.user_engagement
  FOR INSERT
  WITH CHECK (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);

DROP POLICY IF EXISTS "Users can delete their own engagement records" ON public.user_engagement;
CREATE POLICY "Users can delete their own engagement records" ON public.user_engagement
  FOR DELETE
  USING (user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid);
