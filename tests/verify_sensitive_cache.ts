import assert from 'node:assert/strict';
import { sanitizeProductionSnapshot } from '../src/services/indexedDb';
import type { HseDatabaseSnapshot } from '../src/types/hse';

const snapshot = {
  incidents: [
    { id: 'incident-1', sensitive_notes_restricted: 'Confidential medical details' },
    { id: 'incident-2', sensitive_notes_restricted: '' },
  ],
} as unknown as HseDatabaseSnapshot;

const sanitized = sanitizeProductionSnapshot(snapshot);
assert.equal(sanitized.incidents[0].sensitive_notes_restricted, '');
assert.equal(sanitized.incidents[1].sensitive_notes_restricted, '');
assert.equal(snapshot.incidents[0].sensitive_notes_restricted, 'Confidential medical details', 'Sanitization must not mutate the in-memory source snapshot');
assert.notEqual(sanitized, snapshot);
console.log('Production sensitive-cache sanitization checks passed.');
