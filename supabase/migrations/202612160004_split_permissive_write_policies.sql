-- Replace FOR ALL policies that overlap SELECT policies with explicit
-- write policies. This preserves access semantics while avoiding duplicate
-- permissive SELECT policy evaluation.

DROP POLICY IF EXISTS dept_manage ON public.departments;
DROP POLICY IF EXISTS dept_insert ON public.departments;
DROP POLICY IF EXISTS dept_update ON public.departments;
DROP POLICY IF EXISTS dept_delete ON public.departments;
CREATE POLICY dept_insert ON public.departments FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY dept_update ON public.departments FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'))
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY dept_delete ON public.departments FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));

DROP POLICY IF EXISTS loc_manage ON public.locations;
DROP POLICY IF EXISTS loc_insert ON public.locations;
DROP POLICY IF EXISTS loc_update ON public.locations;
DROP POLICY IF EXISTS loc_delete ON public.locations;
CREATE POLICY loc_insert ON public.locations FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY loc_update ON public.locations FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'))
  WITH CHECK (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));
CREATE POLICY loc_delete ON public.locations FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.current_user_role() IN ('super_admin', 'hse_manager'));

DROP POLICY IF EXISTS tmpl_manage ON public.inspection_templates;
DROP POLICY IF EXISTS tmpl_insert ON public.inspection_templates;
DROP POLICY IF EXISTS tmpl_update ON public.inspection_templates;
DROP POLICY IF EXISTS tmpl_delete ON public.inspection_templates;
CREATE POLICY tmpl_insert ON public.inspection_templates FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY tmpl_update ON public.inspection_templates FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY tmpl_delete ON public.inspection_templates FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

DROP POLICY IF EXISTS items_manage ON public.inspection_items;
DROP POLICY IF EXISTS items_insert ON public.inspection_items;
DROP POLICY IF EXISTS items_update ON public.inspection_items;
DROP POLICY IF EXISTS items_delete ON public.inspection_items;
CREATE POLICY items_insert ON public.inspection_items FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY items_update ON public.inspection_items FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY items_delete ON public.inspection_items FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

DROP POLICY IF EXISTS resp_write ON public.inspection_responses;
DROP POLICY IF EXISTS resp_insert ON public.inspection_responses;
DROP POLICY IF EXISTS resp_update ON public.inspection_responses;
DROP POLICY IF EXISTS resp_delete ON public.inspection_responses;
CREATE POLICY resp_insert ON public.inspection_responses FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY resp_update ON public.inspection_responses FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY resp_delete ON public.inspection_responses FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

DROP POLICY IF EXISTS assets_manage ON public.assets;
DROP POLICY IF EXISTS assets_insert ON public.assets;
DROP POLICY IF EXISTS assets_update ON public.assets;
DROP POLICY IF EXISTS assets_delete ON public.assets;
CREATE POLICY assets_insert ON public.assets FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY assets_update ON public.assets FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY assets_delete ON public.assets FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());

DROP POLICY IF EXISTS risk_manage ON public.risk_assessments;
DROP POLICY IF EXISTS risk_insert ON public.risk_assessments;
DROP POLICY IF EXISTS risk_update ON public.risk_assessments;
DROP POLICY IF EXISTS risk_delete ON public.risk_assessments;
CREATE POLICY risk_insert ON public.risk_assessments FOR INSERT TO authenticated
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY risk_update ON public.risk_assessments FOR UPDATE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff())
  WITH CHECK (organization_id = public.current_org_id() AND public.is_hse_staff());
CREATE POLICY risk_delete ON public.risk_assessments FOR DELETE TO authenticated
  USING (organization_id = public.current_org_id() AND public.is_hse_staff());
