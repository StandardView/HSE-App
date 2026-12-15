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
    v_allowed := v_is_hse AND v_permit.end_time > now();
  ELSIF v_permit.status = 'active' AND p_next_status = 'suspended' THEN
    v_allowed := v_is_hse;
  ELSIF v_permit.status = 'active' AND p_next_status = 'completed' THEN
    v_allowed := v_is_owner OR v_is_hse;
  ELSIF v_permit.status = 'suspended' AND p_next_status = 'active' THEN
    v_allowed := v_is_hse AND v_permit.end_time > now();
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
