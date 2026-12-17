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
    WHERE c.table_schema = 'public'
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
      WHEN 'd' THEN 'SET DEFAULT' ELSE 'NO ACTION' END;
    update_action := CASE fk.confupdtype
      WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT'
      WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN format('SET NULL (%I)', fk.child_column)
      WHEN 'd' THEN 'SET DEFAULT' ELSE 'NO ACTION' END;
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
REVOKE ALL ON public.incident_sensitive_notes FROM PUBLIC, anon;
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

COMMIT;
