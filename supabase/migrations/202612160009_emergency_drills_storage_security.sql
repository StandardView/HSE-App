-- Emergency drills hardening: private document storage and database-enforced workflow boundaries.
-- Safe to apply after 202612160008_emergency_drills_advanced_workflows.sql.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'emergency-drill-documents',
  'emergency-drill-documents',
  false,
  20971520,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'text/csv'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS emergency_drill_documents_storage_select ON storage.objects;
CREATE POLICY emergency_drill_documents_storage_select
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'emergency-drill-documents'
  AND (storage.foldername(name))[1] = public.current_org_id()::text
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id::text = (storage.foldername(name))[2]
      AND d.organization_id = public.current_org_id()
  )
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id::text = (storage.foldername(name))[2]
        AND a.profile_id = (public.current_profile()).id
    )
  )
);

DROP POLICY IF EXISTS emergency_drill_documents_storage_insert ON storage.objects;
CREATE POLICY emergency_drill_documents_storage_insert
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'emergency-drill-documents'
  AND public.is_hse_staff()
  AND (storage.foldername(name))[1] = public.current_org_id()::text
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id::text = (storage.foldername(name))[2]
      AND d.organization_id = public.current_org_id()
  )
);

DROP POLICY IF EXISTS emergency_drill_documents_storage_delete ON storage.objects;
CREATE POLICY emergency_drill_documents_storage_delete
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'emergency-drill-documents'
  AND public.is_hse_staff()
  AND (storage.foldername(name))[1] = public.current_org_id()::text
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id::text = (storage.foldername(name))[2]
      AND d.organization_id = public.current_org_id()
  )
);

-- A submitted AAR is immutable until a reviewer returns or rejects it.
CREATE OR REPLACE FUNCTION public.enforce_emergency_drill_aar_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE actor_role TEXT;
BEGIN
  actor_role := public.current_user_role();

  IF OLD.report_status IN ('submitted','approved')
     AND (
       NEW.strengths IS DISTINCT FROM OLD.strengths
       OR NEW.after_action_report IS DISTINCT FROM OLD.after_action_report
       OR NEW.improvement_plan IS DISTINCT FROM OLD.improvement_plan
     ) THEN
    RAISE EXCEPTION 'AAR content is locked while submitted or approved.';
  END IF;

  IF OLD.report_status = 'approved'
     AND NEW.report_status IS DISTINCT FROM OLD.report_status
     AND actor_role NOT IN ('super_admin','hse_manager') THEN
    RAISE EXCEPTION 'Only HSE managers can reopen an approved AAR.';
  END IF;

  IF NEW.report_status IS DISTINCT FROM OLD.report_status THEN
    IF NEW.report_status = 'submitted' THEN
      IF OLD.report_status NOT IN ('draft','changes_requested','rejected') THEN
        RAISE EXCEPTION 'AAR cannot be submitted from its current state.';
      END IF;
      IF NOT public.is_hse_staff() THEN
        RAISE EXCEPTION 'Only HSE staff can submit an AAR.';
      END IF;
    ELSIF NEW.report_status IN ('changes_requested','rejected','approved') THEN
      IF actor_role NOT IN ('super_admin','hse_manager') THEN
        RAISE EXCEPTION 'Only HSE managers can review or approve an AAR.';
      END IF;
      IF OLD.report_status <> 'submitted' THEN
        RAISE EXCEPTION 'Only submitted AAR reports can be reviewed.';
      END IF;
    END IF;
  END IF;

  IF NEW.report_status = 'approved' AND OLD.report_status IS DISTINCT FROM 'approved' THEN
    IF NEW.approved_by IS DISTINCT FROM (public.current_profile()).id OR NEW.approved_at IS NULL THEN
      RAISE EXCEPTION 'AAR approval must record the approving profile and timestamp.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Assignments are managed by HSE staff; the assigned profile must belong to the same organization.
DROP POLICY IF EXISTS emergency_drill_role_assignments_insert ON public.emergency_drill_role_assignments;
CREATE POLICY emergency_drill_role_assignments_insert
ON public.emergency_drill_role_assignments FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND public.is_hse_staff()
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = drill_id AND d.organization_id = public.current_org_id()
  )
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = profile_id AND p.organization_id = public.current_org_id()
  )
);

DROP POLICY IF EXISTS emergency_drill_role_assignments_update ON public.emergency_drill_role_assignments;
CREATE POLICY emergency_drill_role_assignments_update
ON public.emergency_drill_role_assignments FOR UPDATE TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager'))
WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager'));

DROP POLICY IF EXISTS emergency_drill_role_assignments_delete ON public.emergency_drill_role_assignments;
CREATE POLICY emergency_drill_role_assignments_delete
ON public.emergency_drill_role_assignments FOR DELETE TO authenticated
USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin','hse_manager'));

-- Validate cross-organization references even if the client submits a forged organization_id.
CREATE OR REPLACE FUNCTION public.validate_emergency_drill_document_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = NEW.drill_id
      AND d.organization_id = NEW.organization_id
      AND NEW.organization_id = public.current_org_id()
  ) THEN
    RAISE EXCEPTION 'Document must belong to a drill in the current organization.';
  END IF;
  IF NEW.storage_path !~ ('^' || NEW.organization_id::text || '/' || NEW.drill_id::text || '/') THEN
    RAISE EXCEPTION 'Document storage path must be scoped to its organization and drill.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS emergency_drill_document_metadata_guard ON public.emergency_drill_documents;
CREATE TRIGGER emergency_drill_document_metadata_guard
BEFORE INSERT OR UPDATE ON public.emergency_drill_documents
FOR EACH ROW EXECUTE FUNCTION public.validate_emergency_drill_document_metadata();

CREATE INDEX IF NOT EXISTS emergency_drill_msel_drill_lookup_idx
ON public.emergency_drill_msel (drill_id, inject_number);
CREATE INDEX IF NOT EXISTS emergency_drill_role_profile_lookup_idx
ON public.emergency_drill_role_assignments (organization_id, profile_id);

-- Assigned Controllers may execute MSEL injects; assigned Evaluators may record evaluations.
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
    WHERE d.id = drill_id AND d.organization_id = public.current_org_id()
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

DROP POLICY IF EXISTS emergency_drill_events_insert ON public.emergency_drill_events;
CREATE POLICY emergency_drill_events_insert
ON public.emergency_drill_events FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = drill_id AND d.organization_id = public.current_org_id()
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

DROP POLICY IF EXISTS emergency_drill_evaluations_insert ON public.emergency_drill_evaluations;
CREATE POLICY emergency_drill_evaluations_insert
ON public.emergency_drill_evaluations FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = drill_id AND d.organization_id = public.current_org_id()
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
  AND EXISTS (
    SELECT 1 FROM public.emergency_drills d
    WHERE d.id = drill_id AND d.organization_id = public.current_org_id()
  )
);

CREATE OR REPLACE FUNCTION public.reschedule_emergency_drill_series(
  p_group_id UUID,
  p_base_drill_id UUID,
  p_new_base_planned_at TIMESTAMPTZ
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE base_time TIMESTAMPTZ; delta INTERVAL; affected INTEGER;
BEGIN
  IF NOT public.is_hse_staff() THEN
    RAISE EXCEPTION 'Only HSE staff can reschedule a drill series.';
  END IF;
  SELECT planned_at INTO base_time
  FROM public.emergency_drills
  WHERE id = p_base_drill_id
    AND recurrence_group_id = p_group_id
    AND organization_id = public.current_org_id();
  IF base_time IS NULL THEN
    RAISE EXCEPTION 'The selected drill does not belong to this recurrence series.';
  END IF;
  delta := p_new_base_planned_at - base_time;
  UPDATE public.emergency_drills
  SET planned_at = planned_at + delta,
      updated_by = (public.current_profile()).id,
      updated_at = now()
  WHERE recurrence_group_id = p_group_id
    AND organization_id = public.current_org_id()
    AND status = 'planned';
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_emergency_drill_series(
  p_group_id UUID,
  p_reason TEXT DEFAULT 'Cancelled by HSE manager'
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE affected INTEGER;
BEGIN
  IF public.current_user_role() NOT IN ('super_admin','hse_manager') THEN
    RAISE EXCEPTION 'Only HSE managers can cancel a drill series.';
  END IF;
  UPDATE public.emergency_drills
  SET status = 'cancelled',
      cancelled_reason = COALESCE(NULLIF(trim(p_reason),''),'Cancelled by HSE manager'),
      updated_by = (public.current_profile()).id,
      updated_at = now()
  WHERE recurrence_group_id = p_group_id
    AND organization_id = public.current_org_id()
    AND status = 'planned';
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reschedule_emergency_drill_series(UUID,UUID,TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_emergency_drill_series(UUID,TEXT) TO authenticated;

-- Document metadata is visible only to HSE staff or personnel assigned to that drill.
DROP POLICY IF EXISTS emergency_drill_documents_select ON public.emergency_drill_documents;
CREATE POLICY emergency_drill_documents_select
ON public.emergency_drill_documents FOR SELECT TO authenticated
USING (
  organization_id = public.current_org_id()
  AND (
    public.is_hse_staff()
    OR EXISTS (
      SELECT 1 FROM public.emergency_drill_role_assignments a
      WHERE a.organization_id = public.current_org_id()
        AND a.drill_id = emergency_drill_documents.drill_id
        AND a.profile_id = (public.current_profile()).id
    )
  )
);
