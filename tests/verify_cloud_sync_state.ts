import assert from 'node:assert/strict';
import { mergeCloudAndLocal } from '../src/services/cloudMerge';

const remote = [
  { id: 'remote-1', organization_id: 'org-1', value: 'server', sync_state: 'synced' as const },
];
const local = [
  { id: 'remote-1', organization_id: 'org-1', value: 'stale-local', sync_state: 'synced' as const },
  { id: 'local-1', organization_id: 'org-1', value: 'local-only', sync_state: 'synced' as const },
  { id: 'other-org', organization_id: 'org-2', value: 'must-not-leak', sync_state: 'synced' as const },
];

const merged = mergeCloudAndLocal(remote, local, 'org-1');
assert.equal(merged.length, 2, 'Only cloud rows and local-only rows for the active organization are retained');
assert.equal(merged[0].value, 'server', 'The server version wins when IDs match');
assert.equal(merged[1].id, 'local-1');
assert.equal(merged[1].sync_state, 'sync_failed', 'Local-only data must never be shown as synchronized');
console.log('Cloud/local reconciliation verification passed.');
