-- Recurring emergency drill plans and controlled AAR approval.
ALTER TABLE public.emergency_drills
  ADD COLUMN IF NOT EXISTS recurrence_group_id UUID,
  ADD COLUMN IF NOT EXISTS recurrence_frequency TEXT
    CHECK (recurrence_frequency IS NULL OR recurrence_frequency IN ('monthly','quarterly','annual')),
  ADD COLUMN IF NOT EXISTS recurrence_index INTEGER
    CHECK (recurrence_index IS NULL OR recurrence_index BETWEEN 1 AND 24),
  ADD COLUMN IF NOT EXISTS recurrence_count INTEGER
    CHECK (recurrence_count IS NULL OR recurrence_count BETWEEN 1 AND 24);

CREATE INDEX IF NOT EXISTS emergency_drills_recurrence_group_idx
  ON public.emergency_drills (organization_id, recurrence_group_id)
  WHERE recurrence_group_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_emergency_drill_aar_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  IF OLD.report_status = 'approved'
     AND (NEW.strengths IS DISTINCT FROM OLD.strengths
       OR NEW.after_action_report IS DISTINCT FROM OLD.after_action_report
       OR NEW.improvement_plan IS DISTINCT FROM OLD.improvement_plan) THEN
    RAISE EXCEPTION 'Approved AAR content is locked. Reopen approval through an authorized review process.';
  END IF;

  IF NEW.report_status = 'approved' AND OLD.report_status IS DISTINCT FROM 'approved' THEN
    IF public.current_user_role() NOT IN ('super_admin','hse_manager') THEN
      RAISE EXCEPTION 'Only HSE managers can approve an AAR.';
    END IF;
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
