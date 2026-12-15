import type { SyncState } from '../types/hse';

export function mergeCloudAndLocal<T extends {
  id: string;
  organization_id: string;
  sync_state?: SyncState;
}>(remote: T[], local: T[], organizationId: string): T[] {
  const remoteIds = new Set(remote.map((row) => row.id));
  const localOnly = local
    .filter((row) => row.organization_id === organizationId && !remoteIds.has(row.id))
    .map((row) => ({ ...row, sync_state: 'sync_failed' as const }));
  return [...remote, ...localOnly];
}
