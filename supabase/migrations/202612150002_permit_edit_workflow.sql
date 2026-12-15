-- Permit editing and revision-return workflow.
-- Review and apply manually in Supabase SQL Editor. This migration is not automatic.

CREATE OR REPLACE FUNCTION public.update_permit(
  p_permit_id UUID,
  p_expected_updated_at TIMESTAMPTZ,
  p_changes JSONB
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
  v_reason TEXT;
  v_changes JSONB;
  v_next_status TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
    FROM public.profiles
   WHERE auth_user_id = auth.uid() AND status = 'active'
   LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active organization profile not found.' USING ERRCODE = '42501';
  END IF;

  IF p_changes IS NULL OR jsonb_typeof(p_changes) <> 'object' THEN
    RAISE EXCEPTION 'Permit changes must be a JSON object.' USING ERRCODE = '22023';
  END IF;

  v_reason := NULLIF(btrim(p_changes->>'change_reason'), '');
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'A reason for editing is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_permit
    FROM public.permits
   WHERE id = p_permit_id AND organization_id = v_profile.organization_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permit not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;

  IF v_permit.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'This permit was changed by another user. Refresh and review the latest version.' USING ERRCODE = '40001';
  END IF;

  v_is_hse := v_profile.role IN ('super_admin', 'hse_manager', 'hse_officer');
  v_is_owner := v_permit.created_by = v_profile.id OR v_permit.supervisor_id = v_profile.id;

  IF v_permit.status = 'draft' AND v_is_owner THEN
    v_next_status := 'draft';
  ELSIF v_permit.status IN ('submitted', 'under_review') AND v_is_hse THEN
    v_next_status := 'under_review';
  ELSE
    RAISE EXCEPTION 'Editing is not allowed for this permit state or user.' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(btrim(p_changes->>'work_description'), '') IS NULL
     OR NULLIF(p_changes->>'permit_type', '') IS NULL
     OR NULLIF(p_changes->>'location_id', '') IS NULL
     OR NULLIF(p_changes->>'department_id', '') IS NULL
     OR NULLIF(p_changes->>'start_time', '') IS NULL
     OR NULLIF(p_changes->>'end_time', '') IS NULL THEN
    RAISE EXCEPTION 'Required permit fields are missing.' USING ERRCODE = '22023';
  END IF;

  IF (p_changes->>'end_time')::TIMESTAMPTZ <= (p_changes->>'start_time')::TIMESTAMPTZ THEN
    RAISE EXCEPTION 'Permit end time must be after start time.' USING ERRCODE = '22023';
  END IF;

  IF p_changes->>'permit_type' NOT IN ('hot_work', 'work_at_height', 'electrical', 'confined_space', 'maintenance') THEN
    RAISE EXCEPTION 'Invalid permit type.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_typeof(COALESCE(p_changes->'hazards', '[]'::JSONB)) <> 'array'
     OR jsonb_typeof(COALESCE(p_changes->'precautions', '[]'::JSONB)) <> 'array'
     OR jsonb_typeof(COALESCE(p_changes->'ppe_required', '[]'::JSONB)) <> 'array' THEN
    RAISE EXCEPTION 'Hazards, precautions and PPE must be JSON arrays.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.locations
     WHERE id = (p_changes->>'location_id')::UUID
       AND organization_id = v_profile.organization_id
  ) OR NOT EXISTS (
    SELECT 1 FROM public.departments
     WHERE id = (p_changes->>'department_id')::UUID
       AND organization_id = v_profile.organization_id
  ) THEN
    RAISE EXCEPTION 'Permit location or department is outside the active organization.' USING ERRCODE = '42501';
  END IF;

  v_changes := jsonb_build_object(
    'permit_type', jsonb_build_object('from', v_permit.permit_type, 'to', p_changes->>'permit_type'),
    'work_description', jsonb_build_object('from', v_permit.work_description, 'to', p_changes->>'work_description'),
    'location_id', jsonb_build_object('from', v_permit.location_id, 'to', p_changes->>'location_id'),
    'department_id', jsonb_build_object('from', v_permit.department_id, 'to', p_changes->>'department_id'),
    'start_time', jsonb_build_object('from', v_permit.start_time, 'to', p_changes->>'start_time'),
    'end_time', jsonb_build_object('from', v_permit.end_time, 'to', p_changes->>'end_time'),
    'hazards', jsonb_build_object('from', v_permit.hazards, 'to', COALESCE(p_changes->'hazards', '[]'::JSONB)),
    'precautions', jsonb_build_object('from', v_permit.precautions, 'to', COALESCE(p_changes->'precautions', '[]'::JSONB)),
    'ppe_required', jsonb_build_object('from', v_permit.ppe_required, 'to', COALESCE(p_changes->'ppe_required', '[]'::JSONB))
  );

  UPDATE public.permits
     SET permit_type = p_changes->>'permit_type',
         work_description = btrim(p_changes->>'work_description'),
         location_id = (p_changes->>'location_id')::UUID,
         department_id = (p_changes->>'department_id')::UUID,
         start_time = (p_changes->>'start_time')::TIMESTAMPTZ,
         end_time = (p_changes->>'end_time')::TIMESTAMPTZ,
         hazards = COALESCE(p_changes->'hazards', '[]'::JSONB),
         precautions = COALESCE(p_changes->'precautions', '[]'::JSONB),
         ppe_required = COALESCE(p_changes->'ppe_required', '[]'::JSONB),
         status = v_next_status,
         approved_by = CASE WHEN v_next_status = 'under_review' THEN NULL ELSE approved_by END,
         approved_at = CASE WHEN v_next_status = 'under_review' THEN NULL ELSE approved_at END,
         updated_by = v_profile.id,
         updated_at = now()
   WHERE id = p_permit_id AND organization_id = v_profile.organization_id
   RETURNING * INTO v_updated;

  INSERT INTO public.audit_events (
    organization_id, actor_id, actor_name, actor_role,
    action, entity_type, entity_id, details
  ) VALUES (
    v_profile.organization_id, v_profile.id, v_profile.full_name, v_profile.role,
    'ویرایش اطلاعات مجوز کار', 'permit', v_updated.id,
    jsonb_build_object(
      'permit_code', v_updated.code,
      'reason', v_reason,
      'changes', v_changes,
      'from_status', v_permit.status,
      'to_status', v_updated.status
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.update_permit(UUID, TIMESTAMPTZ, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_permit(UUID, TIMESTAMPTZ, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.return_permit_for_revision(
  p_permit_id UUID,
  p_reason TEXT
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
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
    FROM public.profiles
   WHERE auth_user_id = auth.uid() AND status = 'active'
   LIMIT 1;
  IF NOT FOUND OR v_profile.role NOT IN ('super_admin', 'hse_manager', 'hse_officer') THEN
    RAISE EXCEPTION 'Only active HSE staff may return a permit for revision.' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(btrim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'A reason for returning the permit is required.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_permit
    FROM public.permits
   WHERE id = p_permit_id AND organization_id = v_profile.organization_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Permit not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;
  IF v_permit.status NOT IN ('submitted', 'under_review') THEN
    RAISE EXCEPTION 'Only submitted or under-review permits can be returned for revision.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.permits
     SET status = 'draft',
         approved_by = NULL,
         approved_at = NULL,
         updated_by = v_profile.id,
         updated_at = now()
   WHERE id = p_permit_id AND organization_id = v_profile.organization_id
   RETURNING * INTO v_updated;

  INSERT INTO public.audit_events (
    organization_id, actor_id, actor_name, actor_role,
    action, entity_type, entity_id, details
  ) VALUES (
    v_profile.organization_id, v_profile.id, v_profile.full_name, v_profile.role,
    'بازگرداندن مجوز برای اصلاح', 'permit', v_updated.id,
    jsonb_build_object(
      'permit_code', v_updated.code,
      'reason', btrim(p_reason),
      'from_status', v_permit.status,
      'to_status', 'draft'
    )
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.return_permit_for_revision(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.return_permit_for_revision(UUID, TEXT) TO authenticated;
