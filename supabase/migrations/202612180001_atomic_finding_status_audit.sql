-- Make finding status mutation and its audit event one PostgreSQL transaction.
-- Actor identity and authorization are derived from the authenticated Supabase session.

BEGIN;

CREATE OR REPLACE FUNCTION public.update_finding_status_with_audit(
  p_finding_id uuid,
  p_expected_updated_at timestamptz,
  p_next_status text,
  p_note text DEFAULT ''
)
RETURNS public.findings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_finding public.findings%ROWTYPE;
  v_updated public.findings%ROWTYPE;
  v_now timestamptz := now();
  v_action text;
  v_details jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active'
  LIMIT 1;

  IF NOT FOUND OR v_profile.role NOT IN ('hse_manager', 'hse_officer', 'department_manager') THEN
    RAISE EXCEPTION 'Active authorized HSE or department profile required.' USING ERRCODE = '42501';
  END IF;

  IF p_finding_id IS NULL
     OR p_expected_updated_at IS NULL
     OR p_next_status NOT IN ('open', 'assigned', 'in_progress', 'pending_verification', 'closed', 'rejected', 'reopened')
     OR length(COALESCE(p_note, '')) > 2000 THEN
    RAISE EXCEPTION 'Invalid finding status update payload.' USING ERRCODE = '22023';
  END IF;

  IF p_next_status IN ('closed', 'rejected') AND v_profile.role <> 'hse_manager' THEN
    RAISE EXCEPTION 'Only an HSE Manager may verify, close, or reject a finding.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_finding
  FROM public.findings
  WHERE id = p_finding_id AND organization_id = v_profile.organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Finding not found in active organization.' USING ERRCODE = 'P0002';
  END IF;

  IF v_finding.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Finding has changed; refresh before retrying.' USING ERRCODE = '40001';
  END IF;

  IF v_profile.role = 'department_manager'
     AND v_profile.department_id IS DISTINCT FROM v_finding.department_id THEN
    RAISE EXCEPTION 'Department manager may only update findings in their own department.' USING ERRCODE = '42501';
  END IF;

  v_action := 'تغییر وضعیت یافته به ' || p_next_status;
  v_details := jsonb_build_object(
    'message', v_finding.code || ': ' || v_finding.status || ' -> ' || p_next_status,
    'from_status', v_finding.status,
    'to_status', p_next_status,
    'note', COALESCE(NULLIF(btrim(p_note), ''), 'تغییر وضعیت در گردش کار')
  );

  UPDATE public.findings
  SET status = p_next_status,
      verified_by = CASE WHEN p_next_status = 'closed' THEN v_profile.id ELSE verified_by END,
      verified_at = CASE WHEN p_next_status = 'closed' THEN v_now ELSE verified_at END,
      status_history = COALESCE(status_history, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
        'from', v_finding.status,
        'to', p_next_status,
        'changed_by', v_profile.full_name,
        'changed_at', v_now,
        'note', COALESCE(NULLIF(btrim(p_note), ''), 'تغییر وضعیت در گردش کار')
      )),
      updated_by = v_profile.id,
      updated_at = v_now
  WHERE id = v_finding.id AND organization_id = v_profile.organization_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_events (
    organization_id, actor_id, actor_name, actor_role,
    action, entity_type, entity_id, details
  ) VALUES (
    v_profile.organization_id, v_profile.id, v_profile.full_name, v_profile.role,
    v_action, 'finding', v_finding.id, v_details
  );

  RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_finding_status_with_audit(uuid, timestamptz, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_finding_status_with_audit(uuid, timestamptz, text, text) TO authenticated;

COMMIT;
