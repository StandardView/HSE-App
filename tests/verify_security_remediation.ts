import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const aarHistory = read('../supabase/migrations/202612170000_emergency_drill_aar_review_history.sql');
const tenant = read('../supabase/migrations/202612170001_tenant_and_incident_privacy_hardening.sql');
const drills = read('../supabase/migrations/202612170002_atomic_drill_workflows_and_permit_expiry.sql');
const users = read('../supabase/migrations/202612170003_atomic_user_management.sql');
const edge = read('../supabase/functions/manage-user/index.ts');
const workspace = read('../src/modules/EmergencyDrillsWorkspace.tsx');
const cloud = read('../src/services/hseCloud.ts');
const context = read('../src/context/HseContext.tsx');
const exports = read('../src/utils/exportUtils.ts');
const docs = read('../docs/SUPABASE_SETUP.md');

assert.match(aarHistory, /CREATE OR REPLACE FUNCTION public\.record_emergency_drill_aar_review/);
assert.match(aarHistory, /SECURITY DEFINER/);
assert.match(aarHistory, /REVOKE ALL ON FUNCTION public\.record_emergency_drill_aar_review\(\) FROM PUBLIC, anon, authenticated/);
assert.match(aarHistory, /CREATE TRIGGER emergency_drill_aar_review_history/);
assert.match(tenant, /FOREIGN KEY \(%I, organization_id\)/);
assert.match(tenant, /incident_sensitive_notes/);
assert.match(tenant, /CREATE POLICY incident_sensitive_notes_select/);
assert.match(tenant, /REVOKE ALL ON public\.incident_sensitive_notes FROM PUBLIC, anon, authenticated/);
assert.match(tenant, /DROP COLUMN IF EXISTS sensitive_notes_restricted/);
assert.match(tenant, /create_incident_with_sensitive_notes/);
assert.match(tenant, /update_incident_with_sensitive_notes/);
assert.match(tenant, /AS \$\$/);
assert.match(tenant, /GRANT EXECUTE ON FUNCTION public\.create_incident_with_sensitive_notes\(uuid,text,text,timestamptz/);
assert.match(cloud, /from\('incident_sensitive_notes'\)/);
assert.match(cloud, /\['super_admin', 'hse_manager', 'hse_officer'\]/);
assert.match(context, /rpc\('create_incident_with_sensitive_notes'/);
assert.match(context, /rpc\('update_incident_with_sensitive_notes'/);

assert.match(drills, /emergency_drill_completed_headcount_valid/);
assert.match(drills, /NEW\.end_time <= now\(\)/);
assert.match(drills, /CREATE OR REPLACE FUNCTION public\.expire_due_permits/);
assert.match(context, /rpc\('expire_due_permits'/);
assert.match(drills, /CREATE OR REPLACE FUNCTION public\.start_emergency_drill/);
assert.match(drills, /CREATE OR REPLACE FUNCTION public\.complete_emergency_drill/);
assert.match(drills, /CREATE OR REPLACE FUNCTION public\.record_emergency_drill_observation/);
assert.match(drills, /ON CONFLICT \(organization_id, client_op_id\)/);
assert.match(drills, /Idempotency key was already used with a different observation payload/);
assert.match(drills, /CREATE OR REPLACE FUNCTION public\.create_drill_observation_capa/);
assert.match(drills, /auth\.uid\(\)/);
assert.match(drills, /recorded_by = \(public\.current_profile\(\)\)\.id/);
assert.match(drills, /evaluated_by = \(public\.current_profile\(\)\)\.id/);
assert.match(drills, /assignment_role IN \('controller','evaluator'\)/);
assert.match(drills, /assignment_role = 'evaluator'/);
assert.match(drills, /delivered_by IS NULL OR delivered_by = \(public\.current_profile\(\)\)\.id/);
assert.match(drills, /uploaded_by = \(public\.current_profile\(\)\)\.id/);
assert.match(drills, /prevent_drill_document_uploader_reassignment/);
assert.match(drills, /prevent_msel_delivery_actor_reassignment/);
assert.match(drills, /REVOKE ALL ON public\.emergency_drill_aar_reviews FROM PUBLIC, anon, authenticated, service_role/);
assert.match(drills, /REVOKE ALL ON public\.emergency_drill_aar_reviews FROM PUBLIC, anon, authenticated, service_role/);
assert.match(workspace, /rpc\('start_emergency_drill'/);
assert.match(workspace, /rpc\('complete_emergency_drill'/);
assert.match(workspace, /rpc\('record_emergency_drill_observation'/);
assert.match(workspace, /rpc\('create_drill_observation_capa'/);
assert.match(workspace, /هیچ رکوردی ذخیره یا به‌روزرسانی نشد/);


for (const [name, sql] of [['AAR history', aarHistory], ['tenant privacy', tenant], ['drill workflows', drills], ['user management', users]]) {
  assert.doesNotMatch(sql, /^AS \$$/m, name + ' has an invalid single-dollar function opener');
  assert.doesNotMatch(sql, /^\$;$/m, `${name} has an invalid single-dollar function closer`);
  assert.equal((sql.match(/AS \$\$/g) || []).length, (sql.match(/^\$\$;$/gm) || []).length, `${name} has unbalanced dollar-quoted function bodies`);
}

assert.match(users, /CREATE OR REPLACE FUNCTION public\.create_managed_profile/);
assert.match(users, /CREATE OR REPLACE FUNCTION public\.update_managed_profile/);
assert.match(users, /FOR UPDATE/);
assert.match(users, /The last active Super Admin cannot be demoted or deactivated/);
assert.match(users, /INSERT INTO public\.audit_events/);
assert.match(edge, /admin\.rpc\("create_managed_profile"/);
assert.match(edge, /admin\.rpc\("update_managed_profile"/);
assert.doesNotMatch(edge, /\.from\("profiles"\)\.(insert|update)\(/);

assert.match(exports, /application_snapshot_not_full_database_backup/);
assert.match(exports, /storage_objects/);
assert.match(exports, /sensitive_notes_restricted: ''/);
assert.match(docs, /ترتیب کامل اجرای Migrationها/);
assert.match(docs, /202612170000_emergency_drill_aar_review_history/);
assert.match(docs, /202612170001_tenant_and_incident_privacy_hardening/);
assert.match(docs, /202612170002_atomic_drill_workflows_and_permit_expiry/);
assert.match(docs, /202612170003_atomic_user_management/);

console.log('Security remediation source-contract checks passed.');
