-- Production security and integrity hardening.
-- Safe, additive migration: no operational rows are deleted.

ALTER FUNCTION public.current_profile() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.current_org_id() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.current_user_role() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.is_hse_staff() SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.import_legacy_permit(jsonb) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.return_permit_for_revision(uuid, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.transition_permit_status(uuid, text, text) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.update_permit(uuid, timestamptz, jsonb) SET search_path = pg_catalog, public, pg_temp;
ALTER FUNCTION public.set_updated_at() SET search_path = pg_catalog, public, pg_temp;

-- Remove default PUBLIC/anon execute rights from privileged helpers and RPCs.
REVOKE ALL ON FUNCTION public.current_profile() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_org_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_hse_staff() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.import_legacy_permit(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.return_permit_for_revision(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transition_permit_status(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_permit(uuid, timestamptz, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.current_profile() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_org_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_hse_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.import_legacy_permit(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.return_permit_for_revision(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transition_permit_status(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_permit(uuid, timestamptz, jsonb) TO authenticated, service_role;

-- All profile creation and role/status changes must go through the authenticated
-- manage-user Edge Function using the service role. Direct client writes are denied.
DROP POLICY IF EXISTS profiles_insert_admin ON public.profiles;
DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;

-- Findings can only be created as new/open by the authenticated reporter.
DROP POLICY IF EXISTS findings_insert ON public.findings;
CREATE POLICY findings_insert ON public.findings
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.current_org_id()
    AND created_by = (public.current_profile()).id
    AND status = 'open'
    AND verified_by IS NULL
    AND verified_at IS NULL
  );

-- A department manager cannot move a finding out of their own department.
-- Final closure/rejection remains reserved to HSE Manager.
DROP POLICY IF EXISTS findings_update ON public.findings;
CREATE POLICY findings_update ON public.findings
  FOR UPDATE TO authenticated
  USING (
    organization_id = public.current_org_id()
    AND (
      public.is_hse_staff()
      OR (
        public.current_user_role() = 'department_manager'
        AND department_id = (public.current_profile()).department_id
      )
    )
  )
  WITH CHECK (
    organization_id = public.current_org_id()
    AND (
      public.is_hse_staff()
      OR (
        public.current_user_role() = 'department_manager'
        AND department_id = (public.current_profile()).department_id
      )
    )
    AND (
      status NOT IN ('closed', 'rejected')
      OR public.current_user_role() = 'hse_manager'
    )
  );

-- A department manager cannot move CAPA to another department or verify it.
DROP POLICY IF EXISTS ca_update ON public.corrective_actions;
CREATE POLICY ca_update ON public.corrective_actions
  FOR UPDATE TO authenticated
  USING (
    organization_id = public.current_org_id()
    AND (
      public.is_hse_staff()
      OR (
        public.current_user_role() = 'department_manager'
        AND department_id = (public.current_profile()).department_id
      )
    )
  )
  WITH CHECK (
    organization_id = public.current_org_id()
    AND (
      public.is_hse_staff()
      OR (
        public.current_user_role() = 'department_manager'
        AND department_id = (public.current_profile()).department_id
      )
    )
    AND (
      verification_status = 'pending'
      OR public.current_user_role() = 'hse_manager'
    )
  );

-- The reporter and creator of an incident must be the current active profile.
DROP POLICY IF EXISTS incidents_insert ON public.incidents;
CREATE POLICY incidents_insert ON public.incidents
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.current_org_id()
    AND reported_by = (public.current_profile()).id
    AND created_by = (public.current_profile()).id
    AND status = 'reported'
  );

-- Audit events are append-only and must truthfully identify the authenticated actor.
DROP POLICY IF EXISTS audit_insert ON public.audit_events;
CREATE POLICY audit_insert ON public.audit_events
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.current_org_id()
    AND actor_id = (public.current_profile()).id
    AND actor_name = (public.current_profile()).full_name
    AND actor_role = (public.current_profile()).role
  );

-- Atomic asset inspection: update asset status/history and insert inspection/audit
-- in one transaction. Any failure rolls the entire operation back.
CREATE OR REPLACE FUNCTION public.record_asset_inspection_bundle(
  p_inspection_id uuid,
  p_asset_id uuid,
  p_condition_result text,
  p_notes text,
  p_next_due_date timestamptz
)
RETURNS public.asset_inspections
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_asset public.assets%ROWTYPE;
  v_inspection public.asset_inspections%ROWTYPE;
  v_next_status text;
  v_history jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active'
  LIMIT 1;

  IF NOT FOUND OR v_profile.role NOT IN ('super_admin', 'hse_manager', 'hse_officer') THEN
    RAISE EXCEPTION 'Active HSE profile required.' USING ERRCODE = '42501';
  END IF;

  IF p_condition_result IS NULL
     OR p_condition_result NOT IN ('operational', 'needs_maintenance', 'defective')
     OR p_next_due_date IS NULL THEN
    RAISE EXCEPTION 'Invalid inspection result or next due date.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_asset
  FROM public.assets
  WHERE id = p_asset_id AND organization_id = v_profile.organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asset not found in active organization.' USING ERRCODE = 'P0002';
  END IF;

  v_next_status := CASE p_condition_result
    WHEN 'defective' THEN 'defective'
    WHEN 'needs_maintenance' THEN 'due_soon'
    ELSE 'operational'
  END;

  v_history := jsonb_build_array(jsonb_build_object(
    'date', now(),
    'summary', COALESCE(NULLIF(btrim(p_notes), ''), 'Asset inspection (' || p_condition_result || ')'),
    'technician', v_profile.full_name
  )) || COALESCE(v_asset.maintenance_history, '[]'::jsonb);

  UPDATE public.assets
  SET last_inspection_date = now(),
      next_inspection_date = p_next_due_date,
      status = v_next_status,
      maintenance_history = v_history,
      updated_by = v_profile.id,
      updated_at = now()
  WHERE id = p_asset_id AND organization_id = v_profile.organization_id;

  INSERT INTO public.asset_inspections (
    id, organization_id, asset_id, inspector_id, inspected_at,
    condition_result, notes, next_due_date, created_by, created_at, updated_at
  ) VALUES (
    p_inspection_id, v_profile.organization_id, p_asset_id, v_profile.id, now(),
    p_condition_result, NULLIF(btrim(p_notes), ''), p_next_due_date,
    v_profile.id, now(), now()
  )
  RETURNING * INTO v_inspection;

  INSERT INTO public.audit_events (
    organization_id, actor_id, actor_name, actor_role,
    action, entity_type, entity_id, details
  ) VALUES (
    v_profile.organization_id, v_profile.id, v_profile.full_name, v_profile.role,
    'ثبت بازرسی تجهیز', 'asset_inspection', v_inspection.id,
    jsonb_build_object('asset_id', p_asset_id, 'condition_result', p_condition_result, 'status', v_next_status)
  );

  RETURN v_inspection;
END;
$function$;

REVOKE ALL ON FUNCTION public.record_asset_inspection_bundle(uuid, uuid, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_asset_inspection_bundle(uuid, uuid, text, text, timestamptz) TO authenticated, service_role;

-- Keep the actual bucket configuration aligned with the application upload limit.
UPDATE storage.buckets
SET file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/webp', 'image/png']
WHERE id = 'hse-evidence';
