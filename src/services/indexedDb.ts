import type { AppEnvironment, HseDatabaseSnapshot, SyncQueueItem } from '../types/hse';

const DB_NAME = 'hotel_araz_hse_idb';
const DB_VERSION = 1;
const STORE_SNAPSHOTS = 'snapshots';
const STORE_SYNC_QUEUE = 'sync_queue';
const STORE_META = 'meta';

/**
 * Medical notes are deliberately excluded from the persistent production cache.
 * They may remain in the authenticated in-memory snapshot for the current session,
 * but must be fetched again from the protected cloud table after a reload.
 */
export function sanitizeProductionSnapshot(snapshot: HseDatabaseSnapshot): HseDatabaseSnapshot {
  return {
    ...snapshot,
    incidents: snapshot.incidents.map((incident) =>
      incident.sensitive_notes_restricted
        ? { ...incident, sensitive_notes_restricted: '' }
        : incident
    ),
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
        db.createObjectStore(STORE_SNAPSHOTS, { keyPath: 'env' });
      }
      if (!db.objectStoreNames.contains(STORE_SYNC_QUEUE)) {
        const store = db.createObjectStore(STORE_SYNC_QUEUE, { keyPath: 'operation_id' });
        store.createIndex('by_org', 'organization_id', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadSnapshotFromIdb(env: AppEnvironment): Promise<HseDatabaseSnapshot | null> {
  const db = await openDb();
  const stored = await new Promise<HseDatabaseSnapshot | null>((resolve, reject) => {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readonly');
    const req = tx.objectStore(STORE_SNAPSHOTS).get(env);
    req.onsuccess = () => resolve(req.result?.snapshot ?? null);
    req.onerror = () => reject(req.error);
    tx.onabort = () => reject(tx.error || new Error('خواندن Snapshot از IndexedDB لغو شد.'));
  });
  if (!stored || env !== 'production') return stored;

  const sanitized = sanitizeProductionSnapshot(stored);
  const hadCachedSensitiveNotes = stored.incidents.some((incident) => Boolean(incident.sensitive_notes_restricted));
  if (hadCachedSensitiveNotes) await saveSnapshotToIdb(env, sanitized);
  return sanitized;
}

export async function saveSnapshotToIdb(env: AppEnvironment, snapshot: HseDatabaseSnapshot): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SNAPSHOTS, 'readwrite');
    const persistedSnapshot = env === 'production' ? sanitizeProductionSnapshot(snapshot) : snapshot;
    tx.objectStore(STORE_SNAPSHOTS).put({ env, snapshot: persistedSnapshot, saved_at: new Date().toISOString() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('ذخیره Snapshot در IndexedDB لغو شد.'));
  });
}

/**
 * Remove all browser-persisted operational data for one environment on logout.
 * Production snapshots can contain employee and incident data; the pending queue
 * is scoped to the authenticated organization and must not survive that session.
 */
export async function clearEnvironmentData(env: AppEnvironment, organizationId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_SNAPSHOTS, STORE_SYNC_QUEUE, STORE_META], 'readwrite');
    tx.objectStore(STORE_SNAPSHOTS).delete(env);
    tx.objectStore(STORE_META).delete(`active_user_${env}`);

    const queueStore = tx.objectStore(STORE_SYNC_QUEUE);
    const cursorRequest = queueStore.openCursor();
    cursorRequest.onsuccess = () => {
      const cursor = cursorRequest.result;
      if (!cursor) return;
      if ((cursor.value as SyncQueueItem).organization_id === organizationId) cursor.delete();
      cursor.continue();
    };
    cursorRequest.onerror = () => tx.abort();

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('پاک‌سازی اطلاعات محلی هنگام خروج ناموفق بود.'));
  });
}

export async function loadSyncQueue(orgId: string): Promise<SyncQueueItem[]> {
  const db = await openDb();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readonly');
    const idx = tx.objectStore(STORE_SYNC_QUEUE).index('by_org');
    const req = idx.getAll(orgId);
    req.onsuccess = () => {
      const items = (req.result || []) as SyncQueueItem[];
      items.sort((a, b) => b.created_at.localeCompare(a.created_at));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
    tx.onabort = () => reject(tx.error || new Error('خواندن صف همگام‌سازی از IndexedDB لغو شد.'));
  });
}

// Idempotent enqueue: unique operation_id prevents duplicate submissions
export async function enqueueSyncOperation(item: SyncQueueItem): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_SYNC_QUEUE);
    const checkReq = store.get(item.operation_id);
    checkReq.onsuccess = () => {
      if (!checkReq.result) store.put(item);
    };
    checkReq.onerror = () => tx.abort();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('ثبت عملیات در صف همگام‌سازی لغو شد.'));
  });
}

export async function updateSyncOperation(item: SyncQueueItem): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    tx.objectStore(STORE_SYNC_QUEUE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('به‌روزرسانی صف همگام‌سازی لغو شد.'));
  });
}

export async function clearSyncQueueForOrg(orgId: string): Promise<void> {
  const db = await openDb();
  const existing = await loadSyncQueue(orgId);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SYNC_QUEUE, 'readwrite');
    const store = tx.objectStore(STORE_SYNC_QUEUE);
    for (const item of existing) store.delete(item.operation_id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('پاک‌سازی صف همگام‌سازی لغو شد.'));
  });
}

export async function saveMeta(key: string, value: unknown): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadMeta<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve((req.result?.value as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

// Conflict detector: never overwrite a newer server record silently
export function detectConflict(
  localBaseUpdatedAt: string,
  serverUpdatedAt: string | null | undefined
): boolean {
  if (!serverUpdatedAt) return false;
  return new Date(serverUpdatedAt).getTime() > new Date(localBaseUpdatedAt).getTime();
}
