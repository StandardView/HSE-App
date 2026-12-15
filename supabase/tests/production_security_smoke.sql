-- Read-only production smoke checks. Run after migration
-- 202612160003_production_security_integrity.

-- 1) No SECURITY DEFINER function in public may be executable by anon.
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.prosecdef
  AND has_function_privilege('anon', p.oid, 'EXECUTE');

-- 2) Required hardened policies.
SELECT tablename, policyname, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND policyname IN ('findings_insert', 'findings_update', 'ca_update', 'incidents_insert', 'audit_insert')
ORDER BY tablename, policyname;

-- 3) Privileged function grants.
SELECT p.proname,
       has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'current_profile', 'current_org_id', 'current_user_role', 'is_hse_staff',
    'import_legacy_permit', 'return_permit_for_revision',
    'transition_permit_status', 'update_permit', 'record_asset_inspection_bundle'
  )
ORDER BY p.proname;

-- 4) Fixed search_path for trigger function.
SELECT p.proname, p.proconfig
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'set_updated_at';
