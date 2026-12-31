import type { SyncMeta } from "./types";

/**
 * Orders two versions of the same record. The later edit is greater. When the
 * timestamps are equal, the device id decides, so every device reaches the same
 * answer without talking to the others. The Postgres trigger in
 * supabase/migrations uses the same ordering.
 */
export function compareVersion(a: SyncMeta, b: SyncMeta): number {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? -1 : 1;
  if (a.deviceId === b.deviceId) return 0;
  return a.deviceId < b.deviceId ? -1 : 1;
}

/** Last write wins. Returns the record that should survive. */
export function resolve<T extends SyncMeta>(local: T, remote: T): T {
  return compareVersion(remote, local) > 0 ? remote : local;
}
