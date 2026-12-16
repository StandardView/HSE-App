-- Emergency drills: planning, execution results, observations and CAPA linkage.
-- Applied only when this feature branch is reviewed and its migration is deployed.
CREATE TABLE IF NOT EXISTS public.emergency_drills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  drill_type TEXT NOT NULL CHECK (drill_type IN ('fire', 'evacuation', 'earthquake', 'medical', 'chemical', 'other')),
  scenario TEXT NOT NULL DEFAULT '',
  objectives TEXT NOT NULL DEFAULT '',
  location_id UUID REFERENCES public.locations(id) ON DELETE SET NULL,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  lead_name TEXT NOT NULL DEFAULT '',
  planned_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_progress', 'completed', 'cancelled')),
  started_at TIMESTAMPTZ,
  evacuation_started_at TIMESTAMPTZ,
  all_clear_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  participants_count INTEGER NOT NULL DEFAULT 0 CHECK (participants_count >= 0),
  accounted_count INTEGER NOT NULL DEFAULT 0 CHECK (accounted_count >= 0),
  unaccounted_count INTEGER NOT NULL DEFAULT 0 CHECK (unaccounted_count >= 0),
  evacuation_duration_seconds INTEGER CHECK (evacuation_duration_seconds IS NULL OR evacuation_duration_seconds >= 0),
  evaluation TEXT NOT NULL DEFAULT '',
  lessons_learned TEXT NOT NULL DEFAULT '',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, code),
  CONSTRAINT emergency_drill_accounting_valid CHECK (accounted_count + unaccounted_count <= participants_count)
);

CREATE TABLE IF NOT EXISTS public.emergency_drill_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  drill_id UUID NOT NULL REFERENCES public.emergency_drills(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  immediate_action TEXT NOT NULL DEFAULT '',
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date TIMESTAMPTZ,
  corrective_action_id UUID REFERENCES public.corrective_actions(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS emergency_drills_org_planned_idx
  ON public.emergency_drills (organization_id, planned_at DESC);
CREATE INDEX IF NOT EXISTS emergency_drill_observations_drill_idx
  ON public.emergency_drill_observations (organization_id, drill_id);

ALTER TABLE public.emergency_drills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_drill_observations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS emergency_drills_select ON public.emergency_drills;
CREATE POLICY emergency_drills_select ON public.emergency_drills
  FOR SELECT TO authenticated USING (organization_id = public.current_org_id());

DROP POLICY IF EXISTS emergency_drills_insert ON public.emergency_drills;
CREATE POLICY emergency_drills_insert ON public.emergency_drills
  FOR INSERT TO authenticated WITH CHECK (
    organization_id = public.current_org_id()
    AND public.is_hse_staff()
    AND created_by = (public.current_profile()).id
    AND updated_by = (public.current_profile()).id
    AND (location_id IS NULL OR EXISTS (
      SELECT 1 FROM public.locations l
      WHERE l.id = location_id AND l.organization_id = public.current_org_id()
    ))
    AND (department_id IS NULL OR EXISTS (
      SELECT 1 FROM public.departments dep
      WHERE dep.id = department_id AND dep.organization_id = public.current_org_id()
    ))
  );

DROP POLICY IF EXISTS emergency_drills_update ON public.emergency_drills;
CREATE POLICY emergency_drills_update ON public.emergency_drills
  FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (
    organization_id = public.current_org_id()
    AND public.is_hse_staff()
    AND updated_by = (public.current_profile()).id
    AND (location_id IS NULL OR EXISTS (
      SELECT 1 FROM public.locations l
      WHERE l.id = location_id AND l.organization_id = public.current_org_id()
    ))
    AND (department_id IS NULL OR EXISTS (
      SELECT 1 FROM public.departments dep
      WHERE dep.id = department_id AND dep.organization_id = public.current_org_id()
    ))
  );

DROP POLICY IF EXISTS emergency_drills_delete ON public.emergency_drills;
CREATE POLICY emergency_drills_delete ON public.emergency_drills
  FOR DELETE TO authenticated USING (
    organization_id = public.current_org_id()
    AND public.current_user_role() IN ('super_admin', 'hse_manager')
  );

DROP POLICY IF EXISTS emergency_drill_observations_select ON public.emergency_drill_observations;
CREATE POLICY emergency_drill_observations_select ON public.emergency_drill_observations
  FOR SELECT TO authenticated USING (organization_id = public.current_org_id());

DROP POLICY IF EXISTS emergency_drill_observations_insert ON public.emergency_drill_observations;
CREATE POLICY emergency_drill_observations_insert ON public.emergency_drill_observations
  FOR INSERT TO authenticated WITH CHECK (
    organization_id = public.current_org_id()
    AND public.is_hse_staff()
    AND created_by = (public.current_profile()).id
    AND EXISTS (
      SELECT 1 FROM public.emergency_drills d
      WHERE d.id = drill_id AND d.organization_id = public.current_org_id()
    )
    AND (assigned_to IS NULL OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = assigned_to AND p.organization_id = public.current_org_id()
    ))
    AND (corrective_action_id IS NULL OR EXISTS (
      SELECT 1 FROM public.corrective_actions ca
      WHERE ca.id = corrective_action_id AND ca.organization_id = public.current_org_id()
    ))
  );

DROP POLICY IF EXISTS emergency_drill_observations_update ON public.emergency_drill_observations;
CREATE POLICY emergency_drill_observations_update ON public.emergency_drill_observations
  FOR UPDATE TO authenticated USING (
    organization_id = public.current_org_id() AND public.is_hse_staff()
  ) WITH CHECK (
    organization_id = public.current_org_id()
    AND public.is_hse_staff()
    AND EXISTS (
      SELECT 1 FROM public.emergency_drills d
      WHERE d.id = drill_id AND d.organization_id = public.current_org_id()
    )
    AND (assigned_to IS NULL OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = assigned_to AND p.organization_id = public.current_org_id()
    ))
    AND (corrective_action_id IS NULL OR EXISTS (
      SELECT 1 FROM public.corrective_actions ca
      WHERE ca.id = corrective_action_id AND ca.organization_id = public.current_org_id()
    ))
  );

DROP POLICY IF EXISTS emergency_drill_observations_delete ON public.emergency_drill_observations;
CREATE POLICY emergency_drill_observations_delete ON public.emergency_drill_observations
  FOR DELETE TO authenticated USING (
    organization_id = public.current_org_id() AND public.is_hse_staff()
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.emergency_drills TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.emergency_drill_observations TO authenticated;
