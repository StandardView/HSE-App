import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = read('../supabase/migrations/202612160003_production_security_integrity.sql');
const rls = read('../supabase/rls.sql');
const schema = read('../supabase/schema.sql');
const edge = read('../supabase/functions/manage-user/index.ts');
const userManagementMigration = read('../supabase/migrations/202612170003_atomic_user_management.sql');
const findingAuditMigration = read('../supabase/migrations/202612180001_atomic_finding_status_audit.sql');
const context = read('../src/context/HseContext.tsx');
const cloud = read('../src/services/hseCloud.ts');
const backupUi = read('../src/modules/ReportsBackupModule.tsx');
const dollar = String.fromCharCode(36);

assert.match(migration, /REVOKE ALL ON FUNCTION public\.current_profile\(\) FROM PUBLIC, anon/i);
assert.match(migration, /REVOKE ALL ON FUNCTION public\.update_permit/i);
assert.match(migration, /record_asset_inspection_bundle/i);
assert.match(migration, /actor_id = \(public\.current_profile\(\)\)\.id/i);
assert.match(migration, /status = 'open'/i);
assert.match(migration, /reported_by = \(public\.current_profile\(\)\)\.id/i);
assert.match(migration, /department_id = \(public\.current_profile\(\)\)\.department_id/i);
assert.match(migration, /file_size_limit = 5242880/i);

assert.match(edge, /auth\.getUser\(token\)/);
assert.match(edge, /actor\.role !== "super_admin"/);
assert.match(edge, /inviteUserByEmail/);
assert.match(edge, /admin\.auth\.admin\.updateUserById/);
assert.match(userManagementMigration, /last active Super Admin/i);
assert.match(findingAuditMigration, /FUNCTION public\.update_finding_status_with_audit/i);
assert.match(findingAuditMigration, /auth\.uid\(\)/i);
assert.match(findingAuditMigration, /FOR UPDATE/i);
assert.match(findingAuditMigration, /INSERT INTO public\.audit_events/i);
assert.match(findingAuditMigration, /department_manager/i);
assert.match(context, /rpc\('update_finding_status_with_audit'/);
assert.doesNotMatch(context, /from\('findings'\)\.update\(\{[\s\S]{0,300}status: nextStatus/);

assert.match(context, /functions\.invoke\('manage-user'/);
assert.match(context, /rpc\('record_asset_inspection_bundle'/);
assert.match(context, /بازیابی بکاپ در Production غیرفعال است/);
assert.ok(context.includes('Promise.allSettled'));
assert.ok(context.includes('removeEvidencePaths'));
assert.match(cloud, /\.range\(offset, end\)/);
assert.match(backupUi, /disabled=\{!snapshot\.organization\.is_demo\}/);

assert.match(rls, /SET search_path = pg_catalog, public, pg_temp/);
assert.match(rls, /5242880/);
assert.ok(schema.includes('AS ' + dollar + 'trigger' + dollar));
console.log('Production security/integrity source-contract checks passed.');
