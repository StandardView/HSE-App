-- Finalize Emergency Drills: auditable AAR workflow, MSEL, role assignments and document registry.
-- Apply through the reviewed deployment process; this migration is not deployed to Production by this change.

ALTER TABLE public.emergency_drills
  ADD COLUMN IF NOT EXISTS aar_review_comment TEXT NOT NULL DEFAULT '';

ALTER TABLE public.emergency_drills
  DROP CONSTRAINT IF EXISTS emergency_drills_report_status_check;
ALTER TABLE public.emergency_drills
  ADD CONSTRAINT emergency_drills_report_status_check
  CHECK (report_status IN ('draft','submitted','changes_requested','rejected','approved'));

CREATE TABLE IF NOT EXISTS public.emergency_drill_aar_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  from_status TEXT NOT NULL,
  to_status TEXT NOT NULL CHECK (to_status IN ('submitted','changes_requested','rejected','approved')),
  comment TEXT NOT NULL DEFAULT '',
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS emergency_drill_aar_reviews_drill_idx
  ON public.emergency_drill_aar_reviews (organization_id, drill_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.emergency_drill_msel (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  inject_number INTEGER NOT NULL,
  planned_offset_minutes INTEGER NOT NULL DEFAULT 0 CHECK (planned_offset_minutes >= 0),
  inject_title TEXT NOT NULL,
  inject_description TEXT NOT NULL DEFAULT '',
  delivery_method TEXT NOT NULL DEFAULT 'verbal',
  expected_action TEXT NOT NULL DEFAULT '',
  controller_notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','delivered','skipped')),
  delivered_at TIMESTAMPTZ,
  delivered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (drill_id, inject_number)
);
CREATE INDEX IF NOT EXISTS emergency_drill_msel_order_idx
  ON public.emergency_drill_msel (organization_id, drill_id, inject_number);

CREATE TABLE IF NOT EXISTS public.emergency_drill_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assignment_role TEXT NOT NULL CHECK (assignment_role IN ('controller','evaluator','observer')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (drill_id, profile_id, assignment_role)
);
CREATE INDEX IF NOT EXISTS emergency_drill_roles_drill_idx
  ON public.emergency_drill_role_assignments (organization_id, drill_id);

CREATE TABLE IF NOT EXISTS public.emergency_drill_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  file_size_bytes BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  document_type TEXT NOT NULL DEFAULT 'other',
  description TEXT NOT NULL DEFAULT '',
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, storage_path)
);
CREATE INDEX IF NOT EXISTS emergency_drill_documents_drill_idx
  ON public.emergency_drill_documents (organization_id, drill_id, created_at DESC);

-- Keep a durable review trail. This trigger is the only writer to the review history.
CREATE OR REPLACE FUNCTION public.record_emergency_drill_aar_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.report_status IS DISTINCT FROM OLD.report_status THEN
    INSERT INTO public.emergency_drill_aar_reviews
      (organization_id, drill_id, from_status, to_status, comment, actor_id)
    VALUES
      (NEW.organization_id, NEW.id, OLD.report_status, NEW.report_status,
       COALESCE(NEW.aar_review_comment, ''), (public.current_profile()).id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_emergency_drill_aar_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE actor_role TEXT;
BEGIN
  actor_role := public.current_user_role();

  IF OLD.report_status = 'approved'
     AND (NEW.strengths IS DISTINCT FROM OLD.strengths
       OR NEW.after_action_report IS DISTINCT FROM OLD.after_action_report
       OR NEW.improvement_plan IS DISTINCT FROM OLD.improvement_plan) THEN
    RAISE EXCEPTION 'Approved AAR content is locked.';
  END IF;

  IF NEW.report_status IS DISTINCT FROM OLD.report_status THEN
    IF NEW.report_status = 'submitted' THEN
      IF OLD.report_status NOT IN ('draft','changes_requested','rejected') THEN
        RAISE EXCEPTION 'AAR cannot be submitted from its current state.';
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

DROP TRIGGER IF EXISTS emergency_drill_aar_approval_guard ON public.emergency_drills;
CREATE TRIGGER emergency_drill_aar_approval_guard
BEFORE UPDATE ON public.emergency_drills
FOR EACH ROW EXECUTE FUNCTION public.enforce_emergency_drill_aar_approval();

DROP TRIGGER IF EXISTS emergency_drill_aar_review_history ON public.emergency_drills;
CREATE TRIGGER emergency_drill_aar_review_history
AFTER UPDATE ON public.emergency_drills
FOR EACH ROW EXECUTE FUNCTION public.record_emergency_drill_aar_review();

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'emergency_drill_aar_reviews',
    'emergency_drill_msel',
    'emergency_drill_role_assignments',
    'emergency_drill_documents'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I', t, t);
    EXECUTE format('CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (organization_id = public.current_org_id())', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_insert ON public.%I', t, t);
    EXECUTE format('CREATE POLICY %I_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff() AND EXISTS (SELECT 1 FROM public.emergency_drills d WHERE d.id = drill_id AND d.organization_id = public.current_org_id()))', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_update ON public.%I', t, t);
    EXECUTE format('CREATE POLICY %I_update ON public.%I FOR UPDATE TO authenticated USING (organization_id = public.current_org_id() AND public.is_hse_staff()) WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff() AND EXISTS (SELECT 1 FROM public.emergency_drills d WHERE d.id = drill_id AND d.organization_id = public.current_org_id()))', t, t);
    EXECUTE format('DROP POLICY IF EXISTS %I_delete ON public.%I', t, t);
    EXECUTE format('CREATE POLICY %I_delete ON public.%I FOR DELETE TO authenticated USING (organization_id = public.current_org_id() AND public.current_user_role() IN (''super_admin'',''hse_manager''))', t, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

-- Review history is append-only for application users; the SECURITY DEFINER trigger writes it.
DROP POLICY IF EXISTS emergency_drill_aar_reviews_insert ON public.emergency_drill_aar_reviews;
DROP POLICY IF EXISTS emergency_drill_aar_reviews_update ON public.emergency_drill_aar_reviews;
DROP POLICY IF EXISTS emergency_drill_aar_reviews_delete ON public.emergency_drill_aar_reviews;
REVOKE INSERT, UPDATE, DELETE ON public.emergency_drill_aar_reviews FROM authenticated;
