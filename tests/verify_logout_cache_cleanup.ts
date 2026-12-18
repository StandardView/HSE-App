import assert from 'node:assert/strict';
import { clearEnvironmentData } from '../src/services/indexedDb';

const queue = [
  { operation_id: 'op-prod', organization_id: 'org-prod' },
  { operation_id: 'op-demo', organization_id: 'org-demo' },
];
const deletedSnapshots: string[] = [];
const deletedMeta: string[] = [];
let transactionCompleted = false;

const tx: any = {
  oncomplete: null,
  onerror: null,
  onabort: null,
  objectStore(name: string) {
    if (name === 'snapshots') return { delete: (key: string) => deletedSnapshots.push(key) };
    if (name === 'meta') return { delete: (key: string) => deletedMeta.push(key) };
    if (name === 'sync_queue') {
      return {
        openCursor() {
          const request: any = { result: null, onsuccess: null, onerror: null };
          let index = 0;
          const advance = () => queueMicrotask(() => {
            if (index >= queue.length) {
              transactionCompleted = true;
              tx.oncomplete?.();
              return;
            }
            const item = queue[index];
            request.result = {
              value: item,
              delete: () => { (item as any).deleted = true; },
              continue: () => { index += 1; advance(); },
            };
            request.onsuccess?.();
          });
          advance();
          return request;
        },
      };
    }
    throw new Error(`Unexpected object store: ${name}`);
  },
};
const fakeDb = { transaction: () => tx };
Object.defineProperty(globalThis, 'indexedDB', {
  configurable: true,
  value: {
    open: () => {
      const request: any = { result: fakeDb, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  },
});

await clearEnvironmentData('production', 'org-prod');
assert.deepEqual(deletedSnapshots, ['production']);
assert.deepEqual(deletedMeta, ['active_user_production']);
assert.equal((queue[0] as any).deleted, true, 'Production organization queue must be deleted');
assert.equal((queue[1] as any).deleted, undefined, 'Other organizations must remain untouched');
assert.equal(transactionCompleted, true, 'Cleanup must await the IndexedDB transaction');
console.log('Production logout IndexedDB purge verification passed.');
