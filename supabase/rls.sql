-- Hotel Araz HSE Management System — Row Level Security (RLS) Policies
-- Enforces strict organization isolation, role-based permissions, and append-only audit trail.

-- Helper functions executed as SECURITY DEFINER with safe search_path
CREATE OR REPLACE FUNCTION public.current_profile()
RETURNS public.profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT p.*
  FROM public.profiles p
  WHERE p.auth_user_id = auth.uid()
    AND p.status = 'active'
  LIMIT 1;
$fn$;

CREATE OR REPLACE FUNCTION public.current_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT organization_id FROM public.current_profile();
$fn$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT role FROM public.current_profile();
$fn$;

CREATE OR REPLACE FUNCTION public.is_hse_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $fn$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'hse_manager', 'hse_officer'), FALSE);
$fn$;

-- Enable RLS on all operational tables
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inspection_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corrective_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.asset_inspections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.risk_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

-- Organizations: read own org; super_admin can update config
CREATE POLICY org_select ON public.organizations
  FOR SELECT TO authenticated
  USING (id = public.current_org_id());

CREATE POLICY org_update_admin ON public.organizations
  FOR UPDATE TO authenticated
  USING (id = public.current_org_id() AND public.current_user_role() = 'super_admin')
  WITH CHECK (id = public.current_org_id() AND public.current_user_role() = 'super_admin');

-- Departments & Locations: all org members read; super_admin & hse_manager manage
CREATE POLICY dept_select ON public.departments FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY dept_insert ON public.departments FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY dept_update ON public.departments FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'))
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY dept_delete ON public.departments FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));

CREATE POLICY loc_select ON public.locations FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY loc_insert ON public.locations FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY loc_update ON public.locations FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'))
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY loc_delete ON public.locations FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));

-- Profiles: organization directory is read-only to clients. Auth/profile writes use
-- the manage-user Edge Function with service-role credentials.
CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (organization_id = public.current_org_id());

-- Inspection Templates & Items: all read; HSE staff manage
CREATE POLICY tmpl_select ON public.inspection_templates FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY tmpl_insert ON public.inspection_templates FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY tmpl_update ON public.inspection_templates FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY tmpl_delete ON public.inspection_templates FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

CREATE POLICY items_select ON public.inspection_items FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY items_insert ON public.inspection_items FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY items_update ON public.inspection_items FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY items_delete ON public.inspection_items FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

-- Inspections & Responses: org members read; HSE staff & assigned inspectors write
CREATE POLICY insp_select ON public.inspections FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY insp_write ON public.inspections FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY insp_update ON public.inspections FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND (public.is_hse_staff() OR inspector_id = (public.current_profile()).id))
  WITH CHECK (organization_id = public.current_org_id());

CREATE POLICY resp_select ON public.inspection_responses FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY resp_insert ON public.inspection_responses FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY resp_update ON public.inspection_responses FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY resp_delete ON public.inspection_responses FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

-- Findings: all org users can report hazards (INSERT); HSE staff & department managers update;
-- Note: Only HSE Manager can set status = 'closed' or 'rejected' (enforced via CHECK/WITH CHECK)
CREATE POLICY findings_select ON public.findings FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY findings_insert ON public.findings FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.current_org_id()
    AND created_by = (public.current_profile()).id
    AND status = 'open'
    AND verified_by IS NULL
    AND verified_at IS NULL
  );
CREATE POLICY findings_update ON public.findings FOR UPDATE TO authenticated
  USING (
    organization_id = public.current_org_id() AND (
      public.is_hse_staff()
      OR (public.current_user_role() = 'department_manager' AND department_id = (public.current_profile()).department_id)
    )
  )
  WITH CHECK (
    organization_id = public.current_org_id() AND (
      public.is_hse_staff()
      OR (
        public.current_user_role() = 'department_manager'
        AND department_id = (public.current_profile()).department_id
      )
    ) AND (
      status NOT IN ('closed', 'rejected')
      OR public.current_user_role() = 'hse_manager'
    )
  );

-- Corrective Actions: org read; HSE staff create; assigned dept manager or HSE update
CREATE POLICY ca_select ON public.corrective_actions FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY ca_insert ON public.corrective_actions FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY ca_update ON public.corrective_actions FOR UPDATE TO authenticated
  USING (
    organization_id = public.current_org_id() AND (
      public.is_hse_staff()
      OR (public.current_user_role() = 'department_manager' AND department_id = (public.current_profile()).department_id)
    )
  )
  WITH CHECK (
    organization_id = public.current_org_id() AND (
      public.is_hse_staff()
      OR (
        public.current_user_role() = 'department_manager'
        AND department_id = (public.current_profile()).department_id
      )
    ) AND (
      verification_status = 'pending' OR public.current_user_role() = 'hse_manager'
    )
  );

-- Assets & Asset Inspections: all org read; HSE staff manage
CREATE POLICY assets_select ON public.assets FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY assets_insert ON public.assets FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY assets_update ON public.assets FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY assets_delete ON public.assets FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

CREATE POLICY asset_insp_select ON public.asset_inspections FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY asset_insp_write ON public.asset_inspections FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());

-- Risk Assessments: all read; HSE staff manage
CREATE POLICY risk_select ON public.risk_assessments FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY risk_insert ON public.risk_assessments FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY risk_update ON public.risk_assessments FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY risk_delete ON public.risk_assessments FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

-- Permits to Work: all read; supervisors/HSE create; ONLY HSE Manager/Officer can approve/activate
CREATE POLICY permits_select ON public.permits FOR SELECT TO authenticated USING (organization_id = public.current_org_id());
CREATE POLICY permits_insert ON public.permits FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND status IN ('draft', 'submitted'));
CREATE POLICY permits_update ON public.permits FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND (public.is_hse_staff() OR created_by = (public.current_profile()).id))
  WITH CHECK (
    organization_id = public.current_org_id() AND (
      status NOT IN ('approved', 'active', 'rejected', 'suspended')
      OR public.is_hse_staff()
    )
  );

-- Incidents: restrict confidential/sensitive incident records to HSE staff, reporter, or dept manager
CREATE POLICY incidents_select ON public.incidents FOR SELECT TO authenticated
  USING (
    organization_id = public.current_org_id() AND (
      public.is_hse_staff()
      OR reported_by = (public.current_profile()).id
      OR (NOT is_confidential AND department_id = (public.current_profile()).department_id)
    )
  );
CREATE POLICY incidents_insert ON public.incidents FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.current_org_id()
    AND reported_by = (public.current_profile()).id
    AND created_by = (public.current_profile()).id
    AND status = 'reported'
  );
CREATE POLICY incidents_update ON public.incidents FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());

-- Notifications: users read & mark their own notifications
CREATE POLICY notif_select ON public.notifications FOR SELECT TO authenticated
  USING (organization_id = public.current_org_id() AND (user_id = (public.current_profile()).id OR user_id IS NULL));
CREATE POLICY notif_update ON public.notifications FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND user_id = (public.current_profile()).id);

-- Audit Events: APPEND-ONLY! All org admins/HSE read; authenticated insert; NO UPDATE or DELETE allowed
CREATE POLICY audit_select ON public.audit_events FOR SELECT TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager', 'hse_officer'));
CREATE POLICY audit_insert ON public.audit_events FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = public.current_org_id()
    AND actor_id = (public.current_profile()).id
    AND actor_name = (public.current_profile()).full_name
    AND actor_role = (public.current_profile()).role
  );

-- Storage Bucket (Private, Authenticated Only, 5MiB Max File Size, JPEG/WebP/PNG only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('hse-evidence', 'hse-evidence', FALSE, 5242880, ARRAY['image/jpeg', 'image/webp', 'image/png'])
ON CONFLICT (id) DO NOTHING;

CREATE POLICY storage_hse_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'hse-evidence' AND (storage.foldername(name))[1] = public.current_org_id()::text);

CREATE POLICY storage_hse_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'hse-evidence' AND (storage.foldername(name))[1] = public.current_org_id()::text);


-- Function grants for a fresh installation. SECURITY DEFINER helpers are never
-- executable by anonymous clients; authenticated users get only the required RPCs.
REVOKE ALL ON FUNCTION public.current_profile() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_org_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_hse_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_profile() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_org_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_hse_staff() TO authenticated, service_role;
