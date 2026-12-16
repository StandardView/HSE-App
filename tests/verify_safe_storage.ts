import assert from 'node:assert/strict';
import { readJson, writeJson } from '../src/utils/safeStorage';
const store = new Map<string, string>();
let quotaExceeded = false;
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (quotaExceeded) { const error = new Error('Quota exceeded'); error.name = 'QuotaExceededError'; throw error; }
      store.set(key, value);
    },
    removeItem: (key: string) => { store.delete(key); },
  },
});
assert.deepEqual(readJson('missing', { items: [] }), { items: [] });
store.set('broken', '{not-json');
assert.deepEqual(readJson('broken', [] as string[]), []);
assert.equal(store.has('broken'), false);
assert.equal(writeJson('valid', { ok: true }), true);
assert.deepEqual(readJson('valid', {}), { ok: true });
quotaExceeded = true;
assert.equal(writeJson('quota', { value: 1 }), false);
console.log('Safe local storage JSON verification passed.');
