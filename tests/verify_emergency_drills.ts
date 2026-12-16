import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const migration = read('../supabase/migrations/202612160005_emergency_drills.sql');
const moduleSource = read('../src/modules/EmergencyDrillsModule.tsx');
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
assert.match(moduleSource, /accounted \+ unaccounted > participants/);
assert.match(moduleSource, /emergency_drill_observations/);
assert.match(moduleSource, /corrective_actions/);
assert.match(moduleSource, /environment === 'production'/);
assert.match(app, /activeRoute === 'emergency-drills'/);
assert.match(shell, /id: 'emergency-drills'/);
assert.match(context, /'emergency-drills'/);
console.log('Emergency drills schema, route, validation and CAPA contract checks passed.');
