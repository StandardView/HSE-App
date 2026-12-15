-- Server-enforced Permit to Work workflow.
-- Apply after schema.sql and rls.sql. This migration is NOT applied automatically.

CREATE OR REPLACE FUNCTION public.is_hse_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.current_user_role() IN ('super_admin', 'hse_manager', 'hse_officer'),
    FALSE
  );
$$;

-- Bind permit creation to the authenticated profile and block direct client UPDATEs.
DROP POLICY IF EXISTS permits_insert ON public.permits;
CREATE POLICY permits_insert ON public.permits FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.current_org_id()
    AND status IN ('draft', 'submitted')
    AND created_by = (public.current_profile()).id
    AND supervisor_id = (public.current_profile()).id
  );

DROP POLICY IF EXISTS permits_update ON public.permits;
REVOKE UPDATE ON TABLE public.permits FROM authenticated;

CREATE OR REPLACE FUNCTION public.transition_permit_status(
  p_permit_id UUID,
  p_next_status TEXT,
  p_closure_notes TEXT DEFAULT NULL
)
RETURNS public.permits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_permit public.permits%ROWTYPE;
  v_updated public.permits%ROWTYPE;
  v_is_hse BOOLEAN;
  v_is_owner BOOLEAN;
  v_allowed BOOLEAN := FALSE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_profile
    FROM public.profiles
   WHERE auth_user_id = auth.uid()
     AND status = 'active'
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active organization profile not found.' USING ERRCODE = '42501';
  END IF;

  IF p_next_status NOT IN (
    'draft', 'submitted', 'under_review', 'approved', 'active',
    'completed', 'suspended', 'rejected', 'expired'
  ) THEN
    RAISE EXCEPTION 'Invalid permit status.' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_permit
    FROM public.permits
   WHERE id = p_permit_id
     AND organization_id = v_profile.organization_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permit not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;

  v_is_hse := v_profile.role IN ('super_admin', 'hse_manager', 'hse_officer');
  v_is_owner := COALESCE(v_permit.created_by = v_profile.id, FALSE)
    OR COALESCE(v_permit.supervisor_id = v_profile.id, FALSE);

  IF v_permit.status = 'draft' AND p_next_status = 'submitted' THEN
    v_allowed := v_is_owner OR v_is_hse;
  ELSIF v_permit.status = 'submitted' AND p_next_status = 'under_review' THEN
    v_allowed := v_is_hse;
  ELSIF v_permit.status = 'under_review' AND p_next_status IN ('approved', 'rejected') THEN
    v_allowed := v_is_hse;
  ELSIF v_permit.status = 'approved' AND p_next_status = 'active' THEN
    v_allowed := v_is_hse
      AND v_permit.start_time <= now()
      AND v_permit.end_time > now();
  ELSIF v_permit.status = 'active' AND p_next_status = 'suspended' THEN
    v_allowed := v_is_hse;
  ELSIF v_permit.status = 'active' AND p_next_status = 'completed' THEN
    v_allowed := v_is_owner OR v_is_hse;
  ELSIF v_permit.status = 'suspended' AND p_next_status = 'active' THEN
    v_allowed := v_is_hse
      AND v_permit.start_time <= now()
      AND v_permit.end_time > now();
  ELSIF v_permit.status = 'suspended' AND p_next_status = 'completed' THEN
    v_allowed := v_is_owner OR v_is_hse;
  END IF;

  IF v_allowed IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Permit transition % -> % is not allowed for this user.',
      v_permit.status, p_next_status
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.permits
     SET status = p_next_status,
         approved_by = CASE WHEN p_next_status = 'approved' THEN v_profile.id ELSE approved_by END,
         approved_at = CASE WHEN p_next_status = 'approved' THEN now() ELSE approved_at END,
         closed_at = CASE WHEN p_next_status = 'completed' THEN now() ELSE closed_at END,
         closure_notes = COALESCE(p_closure_notes, closure_notes),
         updated_by = v_profile.id,
         updated_at = now()
   WHERE id = p_permit_id
     AND organization_id = v_profile.organization_id
   RETURNING * INTO v_updated;

  INSERT INTO public.audit_events (
    organization_id, actor_id, actor_name, actor_role,
    action, entity_type, entity_id, details
  ) VALUES (
    v_profile.organization_id,
    v_profile.id,
    v_profile.full_name,
    v_profile.role,
    'تغییر وضعیت مجوز کار',
    'permit',
    v_updated.id,
    jsonb_build_object(
      'permit_code', v_updated.code,
      'from_status', v_permit.status,
      'to_status', v_updated.status
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.transition_permit_status(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transition_permit_status(UUID, TEXT, TEXT) TO authenticated;

COMMENT ON FUNCTION public.transition_permit_status(UUID, TEXT, TEXT)
IS 'Atomically validates, updates, and audits Permit to Work status transitions for the authenticated organization profile.';

CREATE OR REPLACE FUNCTION public.import_legacy_permit(p_permit JSONB)
RETURNS public.permits
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_permit public.permits%ROWTYPE;
  v_status TEXT;
  v_approved_by UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_profile
    FROM public.profiles
   WHERE auth_user_id = auth.uid()
     AND status = 'active'
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active organization profile not found.' USING ERRCODE = '42501';
  END IF;

  IF p_permit IS NULL OR jsonb_typeof(p_permit) <> 'object' THEN
    RAISE EXCEPTION 'A permit object is required.' USING ERRCODE = '22023';
  END IF;

  IF NULLIF(p_permit->>'created_by', '')::UUID IS DISTINCT FROM v_profile.id
     OR NULLIF(p_permit->>'supervisor_id', '')::UUID IS DISTINCT FROM v_profile.id THEN
    RAISE EXCEPTION 'Only the original permit requester can import this local record.' USING ERRCODE = '42501';
  END IF;

  v_status := p_permit->>'status';
  IF v_status IS NULL OR v_status NOT IN (
    'draft', 'submitted', 'under_review', 'approved', 'active',
    'completed', 'suspended', 'rejected', 'expired'
  ) THEN
    RAISE EXCEPTION 'Invalid legacy permit status.' USING ERRCODE = '22023';
  END IF;

  IF v_status NOT IN ('draft', 'submitted')
     AND v_profile.role NOT IN ('super_admin', 'hse_manager', 'hse_officer') THEN
    RAISE EXCEPTION 'HSE authority is required to import a permit already in review or a later state.' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.locations
     WHERE id = NULLIF(p_permit->>'location_id', '')::UUID
       AND organization_id = v_profile.organization_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.departments
     WHERE id = NULLIF(p_permit->>'department_id', '')::UUID
       AND organization_id = v_profile.organization_id
  ) THEN
    RAISE EXCEPTION 'Permit location or department is outside the active organization.' USING ERRCODE = '42501';
  END IF;

  v_approved_by := NULLIF(p_permit->>'approved_by', '')::UUID;
  IF v_approved_by IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles
     WHERE id = v_approved_by
       AND organization_id = v_profile.organization_id
       AND status = 'active'
       AND role IN ('super_admin', 'hse_manager', 'hse_officer')
  ) THEN
    RAISE EXCEPTION 'Permit approver must be an active HSE-authorized profile in the same organization.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.permits (
    id, organization_id, code, permit_type, work_description,
    location_id, department_id, supervisor_id, start_time, end_time,
    hazards, precautions, ppe_required, approved_by, approved_at,
    closed_at, closure_notes, status, created_by, updated_by, created_at, updated_at
  ) VALUES (
    (p_permit->>'id')::UUID,
    v_profile.organization_id,
    p_permit->>'code',
    p_permit->>'permit_type',
    p_permit->>'work_description',
    (p_permit->>'location_id')::UUID,
    (p_permit->>'department_id')::UUID,
    v_profile.id,
    (p_permit->>'start_time')::TIMESTAMPTZ,
    (p_permit->>'end_time')::TIMESTAMPTZ,
    COALESCE(p_permit->'hazards', '[]'::JSONB),
    COALESCE(p_permit->'precautions', '[]'::JSONB),
    COALESCE(p_permit->'ppe_required', '[]'::JSONB),
    CASE WHEN v_status IN ('approved', 'active') THEN COALESCE(v_approved_by, v_profile.id) ELSE v_approved_by END,
    CASE WHEN v_status IN ('approved', 'active') THEN COALESCE(NULLIF(p_permit->>'approved_at', '')::TIMESTAMPTZ, now()) ELSE NULLIF(p_permit->>'approved_at', '')::TIMESTAMPTZ END,
    NULLIF(p_permit->>'closed_at', '')::TIMESTAMPTZ,
    COALESCE(p_permit->>'closure_notes', ''),
    v_status,
    v_profile.id,
    v_profile.id,
    COALESCE(NULLIF(p_permit->>'created_at', '')::TIMESTAMPTZ, now()),
    now()
  )
  RETURNING * INTO v_permit;

  INSERT INTO public.audit_events (
    organization_id, actor_id, actor_name, actor_role,
    action, entity_type, entity_id, details
  ) VALUES (
    v_profile.organization_id,
    v_profile.id,
    v_profile.full_name,
    v_profile.role,
    'انتقال مجوز محلی قدیمی به پایگاه داده مرکزی',
    'permit',
    v_permit.id,
    jsonb_build_object('permit_code', v_permit.code, 'imported_status', v_permit.status)
  );

  RETURN v_permit;
END;
$$;

REVOKE ALL ON FUNCTION public.import_legacy_permit(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.import_legacy_permit(JSONB) TO authenticated;

COMMENT ON FUNCTION public.import_legacy_permit(JSONB)
IS 'Imports a legacy browser-only permit for its original requester; HSE authority is required when importing a record beyond draft/submitted.';
