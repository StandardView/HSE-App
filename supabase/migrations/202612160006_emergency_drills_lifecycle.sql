-- Complete emergency drill lifecycle: objectives, live event timeline, KPI evaluation and AAR.
-- Deploy after review; this migration is not applied to Production by this PR.
ALTER TABLE public.emergency_drills
  ADD COLUMN IF NOT EXISTS strengths TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS after_action_report TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS improvement_plan TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS report_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (report_status IN ('draft', 'submitted', 'approved')),
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_reason TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.emergency_drill_objectives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  success_criteria TEXT NOT NULL DEFAULT '',
  target_value NUMERIC,
  unit TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (drill_id, sort_order)
);

CREATE TABLE IF NOT EXISTS public.emergency_drill_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'alarm_activated','response_started','evacuation_started','area_cleared',
    'headcount_completed','all_clear','communication','observation','other'
  )),
  title TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.emergency_drill_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  objective_id UUID REFERENCES public.emergency_drill_objectives(id) ON DELETE SET NULL,
  metric_key TEXT NOT NULL,
  metric_label TEXT NOT NULL,
  target_value NUMERIC,
  actual_value NUMERIC,
  unit TEXT NOT NULL DEFAULT '',
  result TEXT NOT NULL DEFAULT 'not_assessed' CHECK (result IN ('met','partially_met','not_met','not_assessed')),
  notes TEXT NOT NULL DEFAULT '',
  evaluated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (drill_id, metric_key)
);

CREATE INDEX IF NOT EXISTS emergency_drill_events_timeline_idx
  ON public.emergency_drill_events (organization_id, drill_id, occurred_at);
CREATE INDEX IF NOT EXISTS emergency_drill_objectives_order_idx
  ON public.emergency_drill_objectives (organization_id, drill_id, sort_order);
CREATE INDEX IF NOT EXISTS emergency_drill_evaluations_drill_idx
  ON public.emergency_drill_evaluations (organization_id, drill_id);

ALTER TABLE public.emergency_drill_objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_drill_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_drill_evaluations ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['emergency_drill_objectives','emergency_drill_events','emergency_drill_evaluations'] LOOP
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

DROP POLICY IF EXISTS emergency_drills_update ON public.emergency_drills;
CREATE POLICY emergency_drills_update ON public.emergency_drills
  FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (
    organization_id = public.current_org_id()
    AND public.is_hse_staff()
    AND updated_by = (public.current_profile()).id
    AND (location_id IS NULL OR EXISTS (SELECT 1 FROM public.locations l WHERE l.id = location_id AND l.organization_id = public.current_org_id()))
    AND (department_id IS NULL OR EXISTS (SELECT 1 FROM public.departments dep WHERE dep.id = department_id AND dep.organization_id = public.current_org_id()))
    AND (approved_by IS NULL OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = approved_by AND p.organization_id = public.current_org_id()))
  );
