-- ==============================================================================
-- NEON POSTGRESQL MIGRATION 003: IDENTITY MAPPING & LEGACY ACCOUNT PRESERVATION
-- ==============================================================================
-- Maps Neon Managed Better Auth user UUIDs (`neon_auth.user.id`) to internal
-- application `app_user_id` UUIDs so historical Supabase user records remain
-- intact and securely linkable upon verified email ownership.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.user_identity_mappings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  app_user_id UUID NOT NULL UNIQUE,
  neon_auth_user_id UUID NOT NULL UNIQUE,
  legacy_supabase_user_id UUID UNIQUE,
  normalized_email TEXT,
  linking_status TEXT NOT NULL DEFAULT 'native'
    CHECK (linking_status IN ('native', 'linked', 'pending_verification')),
  linked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_identity_mappings_neon_uid
  ON public.user_identity_mappings (neon_auth_user_id);

CREATE INDEX IF NOT EXISTS idx_user_identity_mappings_email
  ON public.user_identity_mappings (normalized_email)
  WHERE normalized_email IS NOT NULL;

DROP TRIGGER IF EXISTS update_user_identity_mappings_updated_at ON public.user_identity_mappings;
CREATE TRIGGER update_user_identity_mappings_updated_at
  BEFORE UPDATE ON public.user_identity_mappings
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Admin-populated directory of historical Supabase accounts (UUID + verified email only;
-- zero password hashes or auth secrets). Enables deterministic, verified-email linking.
CREATE TABLE IF NOT EXISTS public.legacy_supabase_accounts (
  legacy_user_id UUID NOT NULL PRIMARY KEY,
  normalized_email TEXT NOT NULL UNIQUE,
  email_verified BOOLEAN NOT NULL DEFAULT true,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Atomic, concurrency-safe identity resolver & verified-email legacy linker.
CREATE OR REPLACE FUNCTION public.resolve_or_link_user_identity(
  p_neon_auth_user_id UUID,
  p_email             TEXT DEFAULT NULL,
  p_email_verified    BOOLEAN DEFAULT false
)
RETURNS TABLE (
  app_user_id UUID,
  linking_status TEXT,
  legacy_supabase_user_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm_email TEXT := NULLIF(lower(trim(COALESCE(p_email, ''))), '');
  v_existing   public.user_identity_mappings%ROWTYPE;
  v_legacy     public.legacy_supabase_accounts%ROWTYPE;
BEGIN
  IF p_neon_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'p_neon_auth_user_id is required';
  END IF;

  PERFORM set_config('app.neon_auth_user_id', p_neon_auth_user_id::text, true);

  -- 1. Check for existing mapping for this Neon Auth user
  SELECT * INTO v_existing
  FROM public.user_identity_mappings m
  WHERE m.neon_auth_user_id = p_neon_auth_user_id;

  IF FOUND THEN
    -- If previously pending verification and now email is verified, attempt safe legacy link
    IF v_existing.linking_status = 'pending_verification' AND p_email_verified AND v_norm_email IS NOT NULL THEN
      SELECT * INTO v_legacy
      FROM public.legacy_supabase_accounts l
      WHERE l.normalized_email = v_norm_email
        AND l.email_verified = true
        AND NOT EXISTS (
          SELECT 1 FROM public.user_identity_mappings m2
          WHERE m2.legacy_supabase_user_id = l.legacy_user_id
        )
      FOR UPDATE SKIP LOCKED;

      IF FOUND AND NOT EXISTS (
        SELECT 1 FROM public.profiles p WHERE p.user_id = v_existing.app_user_id
      ) AND NOT EXISTS (
        SELECT 1 FROM public.dosha_assessments d WHERE d.user_id = v_existing.app_user_id
      ) AND NOT EXISTS (
        SELECT 1 FROM public.symptom_history s WHERE s.user_id = v_existing.app_user_id
      ) THEN
        UPDATE public.user_identity_mappings m
        SET app_user_id = v_legacy.legacy_user_id,
            legacy_supabase_user_id = v_legacy.legacy_user_id,
            normalized_email = v_norm_email,
            linking_status = 'linked',
            linked_at = now(),
            updated_at = now()
        WHERE m.id = v_existing.id
        RETURNING * INTO v_existing;
      ELSE
        UPDATE public.user_identity_mappings m
        SET linking_status = 'native',
            normalized_email = COALESCE(v_norm_email, m.normalized_email),
            updated_at = now()
        WHERE m.id = v_existing.id
        RETURNING * INTO v_existing;
      END IF;
    END IF;

    RETURN QUERY SELECT v_existing.app_user_id, v_existing.linking_status, v_existing.legacy_supabase_user_id;
    RETURN;
  END IF;

  -- 2. New Neon Auth user: check if an unlinked legacy Supabase account matches verified email
  IF v_norm_email IS NOT NULL THEN
    SELECT * INTO v_legacy
    FROM public.legacy_supabase_accounts l
    WHERE l.normalized_email = v_norm_email
      AND l.email_verified = true
      AND NOT EXISTS (
        SELECT 1 FROM public.user_identity_mappings m2
        WHERE m2.legacy_supabase_user_id = l.legacy_user_id
      );

    IF FOUND THEN
      IF p_email_verified THEN
        INSERT INTO public.user_identity_mappings (
          app_user_id,
          neon_auth_user_id,
          legacy_supabase_user_id,
          normalized_email,
          linking_status,
          linked_at
        )
        VALUES (
          v_legacy.legacy_user_id,
          p_neon_auth_user_id,
          v_legacy.legacy_user_id,
          v_norm_email,
          'linked',
          now()
        )
        ON CONFLICT (neon_auth_user_id) DO NOTHING;
      ELSE
        -- Do NOT link historical records until email ownership is verified
        INSERT INTO public.user_identity_mappings (
          app_user_id,
          neon_auth_user_id,
          legacy_supabase_user_id,
          normalized_email,
          linking_status
        )
        VALUES (
          p_neon_auth_user_id,
          p_neon_auth_user_id,
          NULL,
          v_norm_email,
          'pending_verification'
        )
        ON CONFLICT (neon_auth_user_id) DO NOTHING;
      END IF;

      SELECT * INTO v_existing
      FROM public.user_identity_mappings m
      WHERE m.neon_auth_user_id = p_neon_auth_user_id;

      RETURN QUERY SELECT v_existing.app_user_id, v_existing.linking_status, v_existing.legacy_supabase_user_id;
      RETURN;
    END IF;
  END IF;

  -- 3. Pure Neon-native account
  INSERT INTO public.user_identity_mappings (
    app_user_id,
    neon_auth_user_id,
    legacy_supabase_user_id,
    normalized_email,
    linking_status
  )
  VALUES (
    p_neon_auth_user_id,
    p_neon_auth_user_id,
    NULL,
    v_norm_email,
    'native'
  )
  ON CONFLICT (neon_auth_user_id) DO NOTHING;

  SELECT * INTO v_existing
  FROM public.user_identity_mappings m
  WHERE m.neon_auth_user_id = p_neon_auth_user_id;

  RETURN QUERY SELECT v_existing.app_user_id, v_existing.linking_status, v_existing.legacy_supabase_user_id;
END;
$$;

ALTER TABLE public.user_identity_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.legacy_supabase_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own identity mapping" ON public.user_identity_mappings;
CREATE POLICY "Users can view their own identity mapping" ON public.user_identity_mappings
  FOR SELECT
  USING (
    neon_auth_user_id = NULLIF(current_setting('app.neon_auth_user_id', true), '')::uuid
    OR app_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );

-- No direct public access to legacy_supabase_accounts (accessed only via SECURITY DEFINER resolver)
DROP POLICY IF EXISTS "Deny direct access to legacy accounts" ON public.legacy_supabase_accounts;
CREATE POLICY "Deny direct access to legacy accounts" ON public.legacy_supabase_accounts
  FOR ALL
  USING (false)
  WITH CHECK (false);
