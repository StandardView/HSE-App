#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:=127.0.0.1}"
: "${PGPORT:=5432}"
: "${PGDATABASE:=postgres}"
: "${PGUSER:=postgres}"
: "${PGPASSWORD:=postgres}"
export PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD

psql -v ON_ERROR_STOP=1 -f tests/postgres_migration_bootstrap.sql
psql -v ON_ERROR_STOP=1 -f supabase/schema.sql
psql -v ON_ERROR_STOP=1 -f supabase/rls.sql

migrations=(
  supabase/migrations/202612150001_permit_cloud_workflow.sql
  supabase/migrations/202612150002_permit_edit_workflow.sql
  supabase/migrations/202612160001_hse_cloud_persistence.sql
  supabase/migrations/202612160002_finding_photo_path.sql
  supabase/migrations/202612160003_production_security_integrity.sql
  supabase/migrations/202612160004_split_permissive_write_policies.sql
  supabase/migrations/202612160005_emergency_drills.sql
  supabase/migrations/202612160006_emergency_drills_lifecycle.sql
  supabase/migrations/202612160007_emergency_drill_recurrence_aar_approval.sql
  supabase/migrations/202612160008_emergency_drills_advanced_workflows.sql
  supabase/migrations/202612160009_emergency_drills_storage_security.sql
  supabase/migrations/202612170000_emergency_drill_aar_review_history.sql
  supabase/migrations/202612170001_tenant_and_incident_privacy_hardening.sql
  supabase/migrations/202612170002_atomic_drill_workflows_and_permit_expiry.sql
  supabase/migrations/202612170003_atomic_user_management.sql
  supabase/migrations/202612180001_hse_equipment_lending.sql
)

for migration in "${migrations[@]}"; do
  echo "Applying ${migration}"
  if grep -nE '^AS \$$|^\$;$' "${migration}"; then
    echo "Invalid single-dollar PL/pgSQL delimiter found in ${migration}" >&2
    exit 1
  fi
  psql -v ON_ERROR_STOP=1 -f "${migration}"
done

psql -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF to_regclass('public.incident_sensitive_notes') IS NULL THEN
    RAISE EXCEPTION 'incident_sensitive_notes table was not created';
  END IF;
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='incidents'
      AND column_name='sensitive_notes_restricted'
  ) THEN
    RAISE EXCEPTION 'Sensitive notes column remains on incidents';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE contype='f' AND conname LIKE 'tenant_fk_%'
  ) THEN
    RAISE EXCEPTION 'Tenant-aware foreign keys were not created';
  END IF;
  IF to_regprocedure('public.expire_due_permits()') IS NULL
     OR to_regprocedure('public.create_managed_profile(uuid,uuid,text,text,text,uuid)') IS NULL
     OR to_regprocedure('public.update_managed_profile(uuid,uuid,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Expected security RPCs are missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname='emergency_drill_aar_review_history' AND NOT tgisinternal
  ) THEN
    RAISE EXCEPTION 'AAR review history trigger is missing';
  END IF;
  IF to_regclass('public.hse_loan_equipment') IS NULL
     OR to_regclass('public.hse_equipment_loans') IS NULL
     OR to_regclass('public.hse_equipment_loan_items') IS NULL
     OR to_regclass('public.hse_equipment_returns') IS NULL THEN
    RAISE EXCEPTION 'HSE equipment lending tables are missing';
  END IF;
  IF to_regprocedure('public.create_hse_equipment_loan(jsonb,jsonb,timestamptz,text,text)') IS NULL
     OR to_regprocedure('public.return_hse_equipment_loan(uuid,text,jsonb,text,text)') IS NULL THEN
    RAISE EXCEPTION 'HSE equipment lending RPCs are missing';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.create_hse_equipment_loan(jsonb,jsonb,timestamptz,text,text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.create_hse_equipment_loan(jsonb,jsonb,timestamptz,text,text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'HSE equipment lending RPC grants are not least-privilege';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.incident_sensitive_notes', 'SELECT')
     OR has_table_privilege('anon', 'public.incident_sensitive_notes', 'SELECT') THEN
    RAISE EXCEPTION 'Sensitive-note table grants are not least-privilege';
  END IF;
  IF has_function_privilege('authenticated', 'public.create_managed_profile(uuid,uuid,text,text,text,uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.create_managed_profile(uuid,uuid,text,text,text,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Managed-profile RPC grants are not service-role-only';
  END IF;
  IF has_table_privilege('authenticated', 'public.emergency_drill_aar_reviews', 'INSERT')
     OR has_table_privilege('service_role', 'public.emergency_drill_aar_reviews', 'INSERT') THEN
    RAISE EXCEPTION 'AAR review history must be append-only through its trigger';
  END IF;
END $$;

BEGIN;
DO $$
DECLARE
  org_a uuid;
  org_b uuid;
  dept_a uuid;
  dept_b uuid;
  cross_tenant_blocked boolean := false;
BEGIN
  INSERT INTO public.organizations (slug, name) VALUES ('tenant-a-smoke', 'Tenant A') RETURNING id INTO org_a;
  INSERT INTO public.organizations (slug, name) VALUES ('tenant-b-smoke', 'Tenant B') RETURNING id INTO org_b;
  INSERT INTO public.departments (organization_id, code, name) VALUES (org_a, 'A-HR', 'A Department') RETURNING id INTO dept_a;
  INSERT INTO public.departments (organization_id, code, name) VALUES (org_b, 'B-HR', 'B Department') RETURNING id INTO dept_b;

  BEGIN
    INSERT INTO public.profiles (organization_id, full_name, email, role, department_id)
    VALUES (org_b, 'Cross Tenant Probe', 'cross-tenant-probe@example.invalid', 'employee', dept_a);
  EXCEPTION WHEN foreign_key_violation THEN
    cross_tenant_blocked := true;
  END;
  IF NOT cross_tenant_blocked THEN
    RAISE EXCEPTION 'Composite tenant FK accepted a cross-organization profile department reference';
  END IF;

  INSERT INTO public.profiles (organization_id, full_name, email, role, department_id)
  VALUES (org_b, 'Same Tenant Probe', 'same-tenant-probe@example.invalid', 'employee', dept_b);

  BEGIN
    INSERT INTO public.emergency_drills
      (organization_id, code, title, drill_type, planned_at, status,
       participants_count, accounted_count, unaccounted_count)
    VALUES (org_a, 'DR-SMOKE', 'Headcount Probe', 'fire', now(),
            'completed', 2, 1, 0);
    RAISE EXCEPTION 'Completed drill accepted inconsistent headcount';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;
END $$;
ROLLBACK;
SQL

echo "PostgreSQL 17 migration smoke test passed."
