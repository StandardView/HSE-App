-- Security remediation: tenant-safe foreign keys and restricted incident medical notes.
-- Apply after the existing schema, RLS, and migrations 001-009.
-- This migration is transactional: any pre-existing cross-tenant reference aborts it.

BEGIN;

-- F-09: every organization-scoped row must reference parent rows in the same organization.
-- Add candidate composite unique indexes first. These are safe for existing IDs because
-- id is already the primary key; the second column makes the tenant boundary explicit.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tab
      ON tab.table_schema = c.table_schema AND tab.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND tab.table_type = 'BASE TABLE'
      AND c.column_name IN ('id', 'organization_id')
    GROUP BY c.table_name
    HAVING count(DISTINCT c.column_name) = 2
  LOOP
    EXECUTE format(
      'CREATE UNIQUE INDEX IF NOT EXISTS %I ON public.%I (id, organization_id)',
      left('uq_' || t.table_name || '_id_org', 63),
      t.table_name
    );
  END LOOP;
END $$;

-- Validate all candidate references before changing any constraint. Existing bad data
-- must be reconciled explicitly rather than silently reassigned to another tenant.
DO $$
DECLARE
  fk record;
  mismatch_exists boolean;
BEGIN
  FOR fk IN
    SELECT con.oid, con.conname, child.relname AS child_table,
           parent.relname AS parent_table, child_col.attname AS child_column,
           con.confdeltype, con.confupdtype, con.condeferrable, con.condeferred
    FROM pg_constraint con
    JOIN pg_class child ON child.oid = con.conrelid
    JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
    JOIN pg_class parent ON parent.oid = con.confrelid
    JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
    JOIN pg_attribute child_col
      ON child_col.attrelid = child.oid AND child_col.attnum = con.conkey[1]
    JOIN pg_attribute parent_col
      ON parent_col.attrelid = parent.oid AND parent_col.attnum = con.confkey[1]
    WHERE con.contype = 'f'
      AND child_ns.nspname = 'public'
      AND parent_ns.nspname = 'public'
      AND array_length(con.conkey, 1) = 1
      AND array_length(con.confkey, 1) = 1
      AND parent_col.attname = 'id'
      AND EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema='public' AND c.table_name=child.relname
                    AND c.column_name='organization_id')
      AND EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema='public' AND c.table_name=parent.relname
                    AND c.column_name='organization_id')
  LOOP
    EXECUTE format(
      'SELECT EXISTS (SELECT 1 FROM public.%I c JOIN public.%I p ON p.id = c.%I WHERE c.%I IS NOT NULL AND c.organization_id IS DISTINCT FROM p.organization_id)',
      fk.child_table, fk.parent_table, fk.child_column, fk.child_column
    ) INTO mismatch_exists;
    IF mismatch_exists THEN
      RAISE EXCEPTION 'F-09 blocked: cross-organization references exist in %.% -> %', fk.child_table, fk.child_column, fk.parent_table
        USING ERRCODE = '23503';
    END IF;
  END LOOP;
END $$;

-- Replace each single-column FK to an organization-scoped parent with a composite FK.
-- SET NULL is limited to the referenced column so organization_id remains intact.
DO $$
DECLARE
  fk record;
  delete_action text;
  update_action text;
  deferrability text;
  new_name text;
BEGIN
  FOR fk IN
    SELECT con.oid, con.conname, child.relname AS child_table,
           parent.relname AS parent_table, child_col.attname AS child_column,
           con.confdeltype, con.confupdtype, con.condeferrable, con.condeferred
    FROM pg_constraint con
    JOIN pg_class child ON child.oid = con.conrelid
    JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
    JOIN pg_class parent ON parent.oid = con.confrelid
    JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
    JOIN pg_attribute child_col
      ON child_col.attrelid = child.oid AND child_col.attnum = con.conkey[1]
    JOIN pg_attribute parent_col
      ON parent_col.attrelid = parent.oid AND parent_col.attnum = con.confkey[1]
    WHERE con.contype = 'f'
      AND child_ns.nspname = 'public'
      AND parent_ns.nspname = 'public'
      AND array_length(con.conkey, 1) = 1
      AND array_length(con.confkey, 1) = 1
      AND parent_col.attname = 'id'
      AND EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema='public' AND c.table_name=child.relname
                    AND c.column_name='organization_id')
      AND EXISTS (SELECT 1 FROM information_schema.columns c
                  WHERE c.table_schema='public' AND c.table_name=parent.relname
                    AND c.column_name='organization_id')
  LOOP
    delete_action := CASE fk.confdeltype
      WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT'
      WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN format('SET NULL (%I)', fk.child_column)
      WHEN 'd' THEN format('SET DEFAULT (%I)', fk.child_column) ELSE 'NO ACTION' END;
    update_action := CASE fk.confupdtype
      WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT'
      WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN format('SET NULL (%I)', fk.child_column)
      WHEN 'd' THEN format('SET DEFAULT (%I)', fk.child_column) ELSE 'NO ACTION' END;
    deferrability := CASE
      WHEN fk.condeferrable AND fk.condeferred THEN ' DEFERRABLE INITIALLY DEFERRED'
      WHEN fk.condeferrable THEN ' DEFERRABLE INITIALLY IMMEDIATE'
      ELSE ' NOT DEFERRABLE' END;
    new_name := left('tenant_fk_' || fk.child_table || '_' || fk.child_column, 63);

    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', fk.child_table, fk.conname);
    EXECUTE format(
      'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (%I, organization_id) REFERENCES public.%I (id, organization_id) ON DELETE %s ON UPDATE %s%s',
      fk.child_table, new_name, fk.child_column, fk.parent_table,
      delete_action, update_action, deferrability
    );
  END LOOP;
END $$;

-- F-01: move restricted medical/sensitive notes out of the broadly readable incidents row.
CREATE TABLE IF NOT EXISTS public.incident_sensitive_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  incident_id uuid NOT NULL,
  medical_notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT incident_sensitive_notes_one_per_incident UNIQUE (incident_id),
  CONSTRAINT incident_sensitive_notes_tenant_fk
    FOREIGN KEY (incident_id, organization_id)
    REFERENCES public.incidents(id, organization_id) ON DELETE CASCADE
);

INSERT INTO public.incident_sensitive_notes (organization_id, incident_id, medical_notes)
SELECT organization_id, id, sensitive_notes_restricted
FROM public.incidents
WHERE sensitive_notes_restricted IS NOT NULL
  AND btrim(sensitive_notes_restricted) <> ''
ON CONFLICT (incident_id) DO UPDATE
SET medical_notes = EXCLUDED.medical_notes,
    updated_at = now();


ALTER TABLE public.incident_sensitive_notes
  DROP CONSTRAINT IF EXISTS incident_sensitive_notes_created_by_fkey;
ALTER TABLE public.incident_sensitive_notes
  ADD CONSTRAINT incident_sensitive_notes_created_by_tenant_fk
  FOREIGN KEY (created_by, organization_id)
  REFERENCES public.profiles(id, organization_id)
  ON DELETE SET NULL (created_by);

ALTER TABLE public.incident_sensitive_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.incident_sensitive_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.incident_sensitive_notes TO authenticated;

DROP POLICY IF EXISTS incident_sensitive_notes_select ON public.incident_sensitive_notes;
CREATE POLICY incident_sensitive_notes_select
ON public.incident_sensitive_notes FOR SELECT TO authenticated
USING (
  organization_id = public.current_org_id()
  AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer')
);

DROP POLICY IF EXISTS incident_sensitive_notes_insert ON public.incident_sensitive_notes;
CREATE POLICY incident_sensitive_notes_insert
ON public.incident_sensitive_notes FOR INSERT TO authenticated
WITH CHECK (
  organization_id = public.current_org_id()
  AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer')
  AND created_by = (public.current_profile()).id
  AND EXISTS (
    SELECT 1 FROM public.incidents i
    WHERE i.id = incident_id AND i.organization_id = public.current_org_id()
  )
);

DROP POLICY IF EXISTS incident_sensitive_notes_update ON public.incident_sensitive_notes;
CREATE POLICY incident_sensitive_notes_update
ON public.incident_sensitive_notes FOR UPDATE TO authenticated
USING (
  organization_id = public.current_org_id()
  AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer')
)
WITH CHECK (
  organization_id = public.current_org_id()
  AND public.current_user_role() IN ('super_admin','hse_manager','hse_officer')
  AND EXISTS (
    SELECT 1 FROM public.incidents i
    WHERE i.id = incident_id AND i.organization_id = public.current_org_id()
  )
);

DROP POLICY IF EXISTS incident_sensitive_notes_delete ON public.incident_sensitive_notes;
CREATE POLICY incident_sensitive_notes_delete
ON public.incident_sensitive_notes FOR DELETE TO authenticated
USING (
  organization_id = public.current_org_id()
  AND public.current_user_role() IN ('super_admin','hse_manager')
);

-- Remove the sensitive field only after its data has been copied successfully.
ALTER TABLE public.incidents DROP COLUMN IF EXISTS sensitive_notes_restricted;


-- Incident writes keep the incident row, restricted notes and audit event in one transaction.
CREATE OR REPLACE FUNCTION public.create_incident_with_sensitive_notes(
  p_incident_id uuid,
  p_code text,
  p_incident_type text,
  p_occurred_at timestamptz,
  p_location_id uuid,
  p_department_id uuid,
  p_title text,
  p_description text,
  p_immediate_action text,
  p_investigation_findings text DEFAULT '',
  p_root_cause text DEFAULT '',
  p_is_confidential boolean DEFAULT true,
  p_medical_notes text DEFAULT ''
)
RETURNS public.incidents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_incident public.incidents%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active organization profile required.' USING ERRCODE = '42501';
  END IF;
  IF p_incident_type NOT IN ('incident','near_miss','property_damage','fire_event','environmental','work_injury')
     OR p_occurred_at IS NULL
     OR NULLIF(btrim(p_code),'') IS NULL
     OR NULLIF(btrim(p_title),'') IS NULL
     OR NULLIF(btrim(p_description),'') IS NULL
     OR NULLIF(btrim(p_immediate_action),'') IS NULL THEN
    RAISE EXCEPTION 'Required incident fields are invalid.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.locations WHERE id=p_location_id AND organization_id=v_profile.organization_id)
     OR NOT EXISTS (SELECT 1 FROM public.departments WHERE id=p_department_id AND organization_id=v_profile.organization_id) THEN
    RAISE EXCEPTION 'Incident location and department must belong to the active organization.' USING ERRCODE = '23503';
  END IF;
  IF NULLIF(btrim(COALESCE(p_medical_notes,'')),'') IS NOT NULL
     AND v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'Only HSE staff may submit restricted medical notes.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.incidents
    (id, organization_id, code, incident_type, occurred_at, location_id, department_id,
     title, description, immediate_action, investigation_findings, root_cause,
     is_confidential, status, reported_by, created_by, updated_by)
  VALUES
    (p_incident_id, v_profile.organization_id, btrim(p_code), p_incident_type, p_occurred_at,
     p_location_id, p_department_id, btrim(p_title), btrim(p_description),
     btrim(p_immediate_action), NULLIF(btrim(COALESCE(p_investigation_findings,'')),''),
     NULLIF(btrim(COALESCE(p_root_cause,'')),''),
     COALESCE(p_is_confidential,true), 'reported', v_profile.id, v_profile.id, v_profile.id)
  RETURNING * INTO v_incident;

  IF NULLIF(btrim(COALESCE(p_medical_notes,'')),'') IS NOT NULL THEN
    INSERT INTO public.incident_sensitive_notes
      (organization_id, incident_id, medical_notes, created_by)
    VALUES (v_profile.organization_id, v_incident.id, p_medical_notes, v_profile.id);
  END IF;

  INSERT INTO public.audit_events
    (organization_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES
    (v_profile.organization_id, v_profile.id, v_profile.full_name, v_profile.role,
     'ثبت گزارش حادثه / شبه حادثه', 'incident', v_incident.id,
     jsonb_build_object('code', v_incident.code, 'title', v_incident.title));
  RETURN v_incident;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_incident_with_sensitive_notes(
  p_incident_id uuid,
  p_status text,
  p_investigation_findings text,
  p_root_cause text,
  p_immediate_action text,
  p_medical_notes text
)
RETURNS public.incidents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_incident public.incidents%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_profile FROM public.profiles
  WHERE auth_user_id = auth.uid() AND status = 'active' LIMIT 1;
  IF NOT FOUND OR v_profile.role NOT IN ('super_admin','hse_manager','hse_officer') THEN
    RAISE EXCEPTION 'Active HSE profile required.' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('reported','investigating','action_required','closed') THEN
    RAISE EXCEPTION 'Invalid incident status.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_incident FROM public.incidents
  WHERE id = p_incident_id AND organization_id = v_profile.organization_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incident not found in the active organization.' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.incidents
  SET status = p_status,
      investigation_findings = NULLIF(btrim(COALESCE(p_investigation_findings,'')),''),
      root_cause = NULLIF(btrim(COALESCE(p_root_cause,'')),''),
      immediate_action = btrim(COALESCE(p_immediate_action,'')),
      updated_by = v_profile.id,
      updated_at = now()
  WHERE id = p_incident_id
  RETURNING * INTO v_incident;

  IF NULLIF(btrim(COALESCE(p_medical_notes,'')),'') IS NULL THEN
    DELETE FROM public.incident_sensitive_notes
    WHERE incident_id = p_incident_id AND organization_id = v_profile.organization_id;
  ELSE
    INSERT INTO public.incident_sensitive_notes
      (organization_id, incident_id, medical_notes, created_by)
    VALUES (v_profile.organization_id, p_incident_id, p_medical_notes, v_profile.id)
    ON CONFLICT (incident_id) DO UPDATE
    SET medical_notes = EXCLUDED.medical_notes,
        updated_at = now();
  END IF;

  INSERT INTO public.audit_events
    (organization_id, actor_id, actor_name, actor_role, action, entity_type, entity_id, details)
  VALUES
    (v_profile.organization_id, v_profile.id, v_profile.full_name, v_profile.role,
     'به‌روزرسانی بررسی حادثه', 'incident', v_incident.id,
     jsonb_build_object('code', v_incident.code, 'status', v_incident.status));
  RETURN v_incident;
END;
$$;

REVOKE ALL ON FUNCTION public.create_incident_with_sensitive_notes(uuid,text,text,timestamptz,uuid,uuid,text,text,text,text,text,boolean,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_incident_with_sensitive_notes(uuid,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_incident_with_sensitive_notes(uuid,text,text,timestamptz,uuid,uuid,text,text,text,text,text,boolean,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_incident_with_sensitive_notes(uuid,text,text,text,text,text) TO authenticated;

COMMIT;
