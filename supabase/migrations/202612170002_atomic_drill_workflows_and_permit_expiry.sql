-- Database-enforced emergency drill lifecycle and atomic CAPA operations.
-- Apply after migrations 202612160005 through 202612160009.

BEGIN;

-- F-03: a drill cannot be marked completed unless every participant is accounted for
-- or explicitly recorded as unaccounted. Abort if legacy completed rows violate this.
DO $$
DECLARE invalid_count bigint;
BEGIN
  SELECT count(*) INTO invalid_count
  FROM public.emergency_drills
  WHERE status = 'completed'
    AND accounted_count + unaccounted_count <> participants_count;
  IF invalid_count > 0 THEN
    RAISE EXCEPTION
      'Drill integrity migration blocked: % completed drills have inconsistent headcounts. Correct these records before retrying.',
      invalid_count
      USING ERRCODE = '23514';
  END IF;
END $$;

ALTER TABLE public.emergency_drills
  DROP CONSTRAINT IF EXISTS emergency_drill_completed_headcount_valid;
ALTER TABLE public.emergency_drills
  ADD CONSTRAINT emergency_drill_completed_headcount_valid
  CHECK (
    status <> 'completed'
    OR accounted_count + unaccounted_count = participants_count
  );

-- F-02: the database must never accept an active permit whose validity window has ended.
CREATE OR REPLACE FUNCTION public.enforce_permit_active_window()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'active' THEN
    IF NEW.start_time > now() THEN
      RAISE EXCEPTION 'A permit cannot become active before its start time.'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.end_time <= now() THEN
      IF TG_OP = 'UPDATE' AND OLD.status = 'active' THEN
        NEW.status := 'expired';
      ELSE
        RAISE EXCEPTION 'An expired permit cannot be activated.'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS permit_active_window_guard ON public.permits;
CREATE TRIGGER permit_active_window_guard
BEFORE INSERT OR UPDATE OF status, start_time, end_time
ON public.permits
FOR EACH ROW EXECUTE FUNCTION public.enforce_permit_active_window();

-- Explicit expiry sweep for active permits. Called during HSE data refresh; no cron is required.
CREATE OR REPLACE FUNCTION public.expire_due_permits()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_count integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
  IF NOT FOUND OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'Active HSE profile required.' USING ERRCODE = '42501';
  END IF;

  WITH due_permits AS (
    SELECT id FROM public.permits
    WHERE organization_id = v_profile.organization_id
      AND status = 'active' AND end_time <= now()
    FOR UPDATE SKIP LOCKED
  ),
  expired AS (
    UPDATE public.permits p
    SET status = 'expired', updated_by = v_profile.id, updated_at = now()
    FROM due_permits d
    WHERE p.id = d.id
    RETURNING p.id, p.code
  )
  INSERT INTO public.audit_events
    (organization_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  SELECT v_profile.organization_id, v_profile.id, v_profile.full_name, v_profile.role,
         'انقضای خودکار مجوز کار', 'permit', e.id,
         jsonb_build_object('permit_code', e.code, 'to_status', 'expired')
  FROM expired e;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_due_permits() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.expire_due_permits() TO authenticated;

-- F-05: client operation IDs make observation writes retry-safe.
ALTER TABLE public.emergency_drill_observations
  ADD COLUMN IF NOT EXISTS client_op_id text;
CREATE UNIQUE INDEX IF NOT EXISTS emergency_drill_observations_org_client_op_uidx
  ON public.emergency_drill_observations (organization_id, client_op_id)
  WHERE client_op_id IS NOT NULL;

-- F-05: bind user-attributed drill records to the authenticated profile while
-- preserving the assigned Controller/Evaluator workflows from migration 009.
DROP POLICY IF EXISTS emergency_drill_events_insert ON public.emergency_drill_events;
CREATE POLICY emergency_drill_events_insert
ON public.emergency_drill_events FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND recorded_by = (public.current_profile()).id
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_events.drill_id
      AND d.organization_id = public.current_org_id()
  )
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id = emergency_drill_events.drill_id
        AND a.profile_id = (public.current_profile()).id
        AND a.assignment_role IN ('controller','evaluator')
    )
  )
);

DROP POLICY IF EXISTS emergency_drill_events_update ON public.emergency_drill_events;
CREATE POLICY emergency_drill_events_update
ON public.emergency_drill_events FOR UPDATE TO authenticated
USING (
  organization_id = public.current_org_id()
  AND public.is_hse_staff()
  AND recorded_by = (public.current_profile()).id
)
WITH CHECK (
  organization_id = public.current_org_id()
  AND public.is_hse_staff()
  AND recorded_by = (public.current_profile()).id
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_events.drill_id
      AND d.organization_id = public.current_org_id()
  )
);

DROP POLICY IF EXISTS emergency_drill_evaluations_insert ON public.emergency_drill_evaluations;
CREATE POLICY emergency_drill_evaluations_insert
ON public.emergency_drill_evaluations FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND evaluated_by = (public.current_profile()).id
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_evaluations.drill_id
      AND d.organization_id = public.current_org_id()
  )
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id = emergency_drill_evaluations.drill_id
        AND a.profile_id = (public.current_profile()).id
        AND a.assignment_role = 'evaluator'
    )
  )
);

DROP POLICY IF EXISTS emergency_drill_evaluations_update ON public.emergency_drill_evaluations;
CREATE POLICY emergency_drill_evaluations_update
ON public.emergency_drill_evaluations FOR UPDATE TO authenticated
USING (
  organization_id = public.current_org_id()
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id = emergency_drill_evaluations.drill_id
        AND a.profile_id = (public.current_profile()).id
        AND a.assignment_role = 'evaluator'
    )
  )
)
WITH CHECK (
  organization_id = public.current_org_id()
  AND evaluated_by = (public.current_profile()).id
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_evaluations.drill_id
      AND d.organization_id = public.current_org_id()
  )
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id = emergency_drill_evaluations.drill_id
        AND a.profile_id = (public.current_profile()).id
        AND a.assignment_role = 'evaluator'
    )
  )
);

-- MSEL delivery attribution is derived from the session, not a client-supplied profile ID.
DROP POLICY IF EXISTS emergency_drill_msel_insert ON public.emergency_drill_msel;
CREATE POLICY emergency_drill_msel_insert
ON public.emergency_drill_msel FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND public.is_hse_staff()
  AND (delivered_by IS NULL OR delivered_by = (public.current_profile()).id)
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_msel.drill_id
      AND d.organization_id = public.current_org_id()
  )
);

DROP POLICY IF EXISTS emergency_drill_msel_update ON public.emergency_drill_msel;
CREATE POLICY emergency_drill_msel_update
ON public.emergency_drill_msel FOR UPDATE TO authenticated
USING (
  organization_id = public.current_org_id()
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id = emergency_drill_msel.drill_id
        AND a.profile_id = (public.current_profile()).id
        AND a.assignment_role = 'controller'
    )
  )
)
WITH CHECK (
  organization_id = public.current_org_id()
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_msel.drill_id
      AND d.organization_id = public.current_org_id()
  )
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id = emergency_drill_msel.drill_id
        AND a.profile_id = (public.current_profile()).id
        AND a.assignment_role = 'controller'
    )
  )
);

-- AAR review history is append-only; only its SECURITY DEFINER trigger writes rows.
DROP POLICY IF EXISTS emergency_drill_aar_reviews_insert ON public.emergency_drill_aar_reviews;
DROP POLICY IF EXISTS emergency_drill_aar_reviews_update ON public.emergency_drill_aar_reviews;
DROP POLICY IF EXISTS emergency_drill_aar_reviews_delete ON public.emergency_drill_aar_reviews;
REVOKE ALL ON public.emergency_drill_aar_reviews FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.emergency_drill_aar_reviews TO authenticated;

-- Document upload attribution must match the authenticated uploader.
DROP POLICY IF EXISTS emergency_drill_documents_insert ON public.emergency_drill_documents;
CREATE POLICY emergency_drill_documents_insert
ON public.emergency_drill_documents FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND public.is_hse_staff()
  AND uploaded_by = (public.current_profile()).id
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_documents.drill_id
      AND d.organization_id = public.current_org_id()
  )
);

DROP POLICY IF EXISTS emergency_drill_documents_update ON public.emergency_drill_documents;
CREATE POLICY emergency_drill_documents_update
ON public.emergency_drill_documents FOR UPDATE TO authenticated
USING (
  organization_id = public.current_org_id()
  AND public.is_hse_staff()
)
WITH CHECK (
  organization_id = public.current_org_id()
  AND public.is_hse_staff()
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = emergency_drill_documents.drill_id
      AND d.organization_id = public.current_org_id()
  )
);

-- Keep original uploader and delivery attribution immutable after the first write.
CREATE OR REPLACE FUNCTION public.prevent_drill_document_uploader_reassignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.uploaded_by IS DISTINCT FROM OLD.uploaded_by THEN
    RAISE EXCEPTION 'Document uploader attribution is immutable.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS emergency_drill_document_uploader_immutable ON public.emergency_drill_documents;
CREATE TRIGGER emergency_drill_document_uploader_immutable
BEFORE UPDATE OF uploaded_by ON public.emergency_drill_documents
FOR EACH ROW EXECUTE FUNCTION public.prevent_drill_document_uploader_reassignment();

CREATE OR REPLACE FUNCTION public.prevent_msel_delivery_actor_reassignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF OLD.delivered_by IS NOT NULL AND NEW.delivered_by IS DISTINCT FROM OLD.delivered_by THEN
    RAISE EXCEPTION 'MSEL delivery attribution is immutable once recorded.';
  END IF;
  IF OLD.delivered_by IS NULL AND NEW.delivered_by IS NOT NULL
     AND NEW.delivered_by IS DISTINCT FROM (public.current_profile()).id THEN
    RAISE EXCEPTION 'MSEL delivery actor must be the authenticated profile.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS emergency_drill_msel_delivery_actor_guard ON public.emergency_drill_msel;
CREATE TRIGGER emergency_drill_msel_delivery_actor_guard
BEFORE UPDATE OF delivered_by ON public.emergency_drill_msel
FOR EACH ROW EXECUTE FUNCTION public.prevent_msel_delivery_actor_reassignment();

CREATE OR REPLACE FUNCTION public.start_emergency_drill(p_drill_id uuid)
RETURNS public.emergency_drills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_drill public.emergency_drills%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
  IF NOT FOUND OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'Active HSE profile required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_drill FROM public.emergency_drills
  WHERE id = p_drill_id AND organization_id = v_profile.organization_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Drill not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;
  IF v_drill.status = 'in_progress' THEN
    RETURN v_drill;
  END IF;
  IF v_drill.status <> 'planned' THEN
    RAISE EXCEPTION 'Only planned drills can be started.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.emergency_drills
  SET status = 'in_progress',
      started_at = COALESCE(started_at, now()),
      updated_by = v_profile.id,
      updated_at = now()
  WHERE id = p_drill_id
  RETURNING * INTO v_drill;

  INSERT INTO public.emergency_drill_events
    (organization_id, drill_id, event_type, title, details, occurred_at, recorded_by)
  VALUES
    (v_profile.organization_id, p_drill_id, 'response_started',
     'شروع رسمی مانور', 'زمان شروع به‌صورت خودکار ثبت شد.', now(), v_profile.id);
  RETURN v_drill;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_emergency_drill(
  p_drill_id uuid,
  p_accounted_count integer,
  p_unaccounted_count integer,
  p_evacuation_duration_seconds integer DEFAULT NULL
)
RETURNS public.emergency_drills
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_drill public.emergency_drills%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
  IF NOT FOUND OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'Active HSE profile required.' USING ERRCODE = '42501';
  END IF;
  IF p_accounted_count IS NULL OR p_unaccounted_count IS NULL
     OR p_accounted_count < 0 OR p_unaccounted_count < 0
     OR (p_evacuation_duration_seconds IS NOT NULL AND p_evacuation_duration_seconds < 0) THEN
    RAISE EXCEPTION 'Invalid headcount or evacuation duration.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_drill FROM public.emergency_drills
  WHERE id = p_drill_id AND organization_id = v_profile.organization_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Drill not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;
  IF p_accounted_count + p_unaccounted_count <> v_drill.participants_count THEN
    RAISE EXCEPTION 'Accounted and unaccounted headcount must equal participants_count.'
      USING ERRCODE = '23514';
  END IF;
  IF v_drill.status = 'completed' THEN
    IF v_drill.accounted_count = p_accounted_count
       AND v_drill.unaccounted_count = p_unaccounted_count
       AND v_drill.evacuation_duration_seconds IS NOT DISTINCT FROM p_evacuation_duration_seconds THEN
      RETURN v_drill;
    END IF;
    RAISE EXCEPTION 'A completed drill cannot be completed again with different results.'
      USING ERRCODE = '22023';
  END IF;
  IF v_drill.status <> 'in_progress' THEN
    RAISE EXCEPTION 'Only an in-progress drill can be completed.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.emergency_drills
  SET status = 'completed',
      accounted_count = p_accounted_count,
      unaccounted_count = p_unaccounted_count,
      evacuation_duration_seconds = p_evacuation_duration_seconds,
      ended_at = COALESCE(ended_at, now()),
      all_clear_at = COALESCE(all_clear_at, now()),
      updated_by = v_profile.id,
      updated_at = now()
  WHERE id = p_drill_id
  RETURNING * INTO v_drill;

  INSERT INTO public.emergency_drill_events
    (organization_id, drill_id, event_type, title, details, occurred_at, recorded_by)
  VALUES
    (v_profile.organization_id, p_drill_id, 'all_clear',
     'پایان مانور', 'پایان عملیات ثبت شد.', now(), v_profile.id);
  RETURN v_drill;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_emergency_drill_observation(
  p_drill_id uuid,
  p_client_op_id text,
  p_description text,
  p_severity text,
  p_immediate_action text DEFAULT '',
  p_assigned_to uuid DEFAULT NULL,
  p_due_date timestamptz DEFAULT NULL
)
RETURNS public.emergency_drill_observations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_drill public.emergency_drills%ROWTYPE;
  v_observation public.emergency_drill_observations%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
  IF NOT FOUND OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'Active HSE profile required.' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(btrim(p_client_op_id), '') IS NULL OR length(p_client_op_id) > 120
     OR NULLIF(btrim(p_description), '') IS NULL
     OR p_severity NOT IN ('low','medium','high','critical') THEN
    RAISE EXCEPTION 'Invalid observation payload or idempotency key.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_drill FROM public.emergency_drills
  WHERE id = p_drill_id AND organization_id = v_profile.organization_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Drill not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;
  IF p_assigned_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_assigned_to AND organization_id = v_profile.organization_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Assigned profile must be active in the same organization.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_observation FROM public.emergency_drill_observations
  WHERE organization_id = v_profile.organization_id AND client_op_id = p_client_op_id;
  IF FOUND THEN
    IF v_observation.drill_id IS DISTINCT FROM p_drill_id
       OR v_observation.description IS DISTINCT FROM btrim(p_description)
       OR v_observation.severity IS DISTINCT FROM p_severity
       OR v_observation.immediate_action IS DISTINCT FROM COALESCE(p_immediate_action,'')
       OR v_observation.assigned_to IS DISTINCT FROM p_assigned_to
       OR v_observation.due_date IS DISTINCT FROM p_due_date THEN
      RAISE EXCEPTION 'Idempotency key was already used with a different observation payload.'
        USING ERRCODE = '22023';
    END IF;
    RETURN v_observation;
  END IF;

  INSERT INTO public.emergency_drill_observations
    (organization_id, drill_id, description, severity, immediate_action,
     assigned_to, due_date, created_by, client_op_id)
  VALUES
    (v_profile.organization_id, p_drill_id, btrim(p_description), p_severity,
     COALESCE(p_immediate_action,''), p_assigned_to, p_due_date, v_profile.id, p_client_op_id)
  ON CONFLICT (organization_id, client_op_id)
    WHERE client_op_id IS NOT NULL
    DO NOTHING
  RETURNING * INTO v_observation;

  IF NOT FOUND THEN
    SELECT * INTO v_observation FROM public.emergency_drill_observations
    WHERE organization_id = v_profile.organization_id AND client_op_id = p_client_op_id;
    IF NOT FOUND
       OR v_observation.drill_id IS DISTINCT FROM p_drill_id
       OR v_observation.description IS DISTINCT FROM btrim(p_description)
       OR v_observation.severity IS DISTINCT FROM p_severity
       OR v_observation.immediate_action IS DISTINCT FROM COALESCE(p_immediate_action,'')
       OR v_observation.assigned_to IS DISTINCT FROM p_assigned_to
       OR v_observation.due_date IS DISTINCT FROM p_due_date THEN
      RAISE EXCEPTION 'Idempotency key conflict: existing observation payload differs.'
        USING ERRCODE = '22023';
    END IF;
    RETURN v_observation;
  END IF;

  INSERT INTO public.emergency_drill_events
    (organization_id, drill_id, event_type, title, details, occurred_at, recorded_by)
  VALUES
    (v_profile.organization_id, p_drill_id, 'observation',
     'ثبت مشاهده: ' || btrim(p_description), p_severity, now(), v_profile.id);
  RETURN v_observation;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_drill_observation_capa(p_observation_id uuid)
RETURNS public.corrective_actions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_observation public.emergency_drill_observations%ROWTYPE;
  v_drill public.emergency_drills%ROWTYPE;
  v_action public.corrective_actions%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
  IF NOT FOUND OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'Active HSE profile required.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_observation FROM public.emergency_drill_observations
  WHERE id = p_observation_id AND organization_id = v_profile.organization_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Observation not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;
  IF v_observation.corrective_action_id IS NOT NULL THEN
    SELECT * INTO v_action FROM public.corrective_actions
    WHERE id = v_observation.corrective_action_id
      AND organization_id = v_profile.organization_id;
    IF FOUND THEN RETURN v_action; END IF;
    RAISE EXCEPTION 'Observation references a missing corrective action.' USING ERRCODE = '23503';
  END IF;

  SELECT * INTO v_drill FROM public.emergency_drills
  WHERE id = v_observation.drill_id AND organization_id = v_profile.organization_id;
  IF NOT FOUND OR v_drill.department_id IS NULL THEN
    RAISE EXCEPTION 'The drill must have a responsible department.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.corrective_actions
    (organization_id, code, finding_id, incident_id, department_id, assigned_to,
     action_type, description, preventive_measure, due_date, verification_status,
     status, created_by, updated_by)
  VALUES
    (v_profile.organization_id,
     'CA-DR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
     NULL, NULL, v_drill.department_id, v_observation.assigned_to,
     'corrective', v_observation.description, v_observation.immediate_action,
     COALESCE(v_observation.due_date, now() + interval '7 days'),
     'pending', 'open', v_profile.id, v_profile.id)
  RETURNING * INTO v_action;

  UPDATE public.emergency_drill_observations
  SET corrective_action_id = v_action.id
  WHERE id = v_observation.id;
  RETURN v_action;
END;
$$;

REVOKE ALL ON FUNCTION public.start_emergency_drill(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_emergency_drill(uuid, integer, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_emergency_drill_observation(uuid, text, text, text, text, uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_drill_observation_capa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_emergency_drill(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_emergency_drill(uuid, integer, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_emergency_drill_observation(uuid, text, text, text, text, uuid, timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_drill_observation_capa(uuid) TO authenticated;

COMMIT;
