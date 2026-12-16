import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = read('../supabase/migrations/202612160005_emergency_drills.sql');
const lifecycleMigration = read('../supabase/migrations/202612160006_emergency_drills_lifecycle.sql');
const workspace = read('../src/modules/EmergencyDrillsWorkspace.tsx');
const recurrenceMigration = read('../supabase/migrations/202612160007_emergency_drill_recurrence_aar_approval.sql');
const moduleSource = read('../src/modules/EmergencyDrillsWorkspace.tsx');
const app = read('../src/App.tsx');
const shell = read('../src/components/AppShell.tsx');
const context = read('../src/context/HseContext.tsx');

assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.emergency_drills/i);
assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.emergency_drill_observations/i);
assert.match(migration, /ENABLE ROW LEVEL SECURITY/i);
assert.match(migration, /organization_id = public\.current_org_id\(\)/i);
assert.match(migration, /public\.is_hse_staff\(\)/i);
assert.match(migration, /REFERENCES public\.corrective_actions\(id\)/i);
assert.match(migration, /accounted_count \+ unaccounted_count <= participants_count/i);
assert.match(moduleSource, /evacuation_duration_seconds/);
assert.match(moduleSource, /a\+u!==p/);
assert.match(moduleSource, /emergency_drill_observations/);
assert.match(moduleSource, /corrective_actions/);
assert.match(moduleSource, /const start=/);
assert.match(moduleSource, /status:'in_progress'/);
assert.match(moduleSource, /filtered/);
assert.match(moduleSource, /برای پایان مانور/);
assert.match(moduleSource, /environment==='production'/);
assert.match(app, /activeRoute === 'emergency-drills'/);
assert.match(shell, /id: 'emergency-drills'/);
assert.match(context, /'emergency-drills'/);
console.log('Emergency drills schema, route, validation and CAPA contract checks passed.');

assert.match(lifecycleMigration, /emergency_drill_events/);
assert.match(lifecycleMigration, /emergency_drill_objectives/);
assert.match(lifecycleMigration, /emergency_drill_evaluations/);
assert.match(lifecycleMigration, /after_action_report/);
assert.match(lifecycleMigration, /ENABLE ROW LEVEL SECURITY/);
assert.match(workspace, /Timeline رویدادها/);
assert.match(workspace, /ارزیابی عملکرد بر اساس Target/);
assert.match(workspace, /گزارش پس از مانور/);
assert.match(workspace, /برنامه‌ریزی مانور جدید/);
assert.match(workspace, /ایجاد اقدام اصلاحی/);
assert.match(workspace, /تقویم برنامه مانورها/);
assert.match(workspace, /report_status/);

assert.match(workspace, /calendarDays/);
assert.match(workspace, /trendData/);
assert.match(workspace, /چاپ \/ ذخیره PDF/);

assert.match(workspace, /recurrence_frequency/);
assert.match(workspace, /approveReport/);
assert.match(workspace, /تأیید نهایی مدیر HSE/);
assert.match(workspace, /ماهانه/);
assert.match(recurrenceMigration, /enforce_emergency_drill_aar_approval/);
assert.match(recurrenceMigration, /Only HSE managers can approve an AAR/);
assert.match(recurrenceMigration, /recurrence_group_id/);
