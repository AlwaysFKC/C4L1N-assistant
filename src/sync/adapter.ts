import type { TableName, Tables } from "../core/types";

export interface PullResult<T> {
  rows: T[];
  /** Opaque position to pass to the next pull. */
  cursor: string | null;
  /** True when more rows are waiting and the caller should pull again. */
  hasMore: boolean;
}

/**
 * A place C4L1N can sync with. The cloud server (Supabase) is the main one.
 * A direct phone-to-PC adapter (LAN or WebRTC) implements the same interface,
 * so the sync engine and the rest of the app do not change.
 *
 * Contract:
 * - push is idempotent and never fails because a row is older than the one the
 *   remote already has; the remote just keeps the newer one.
 * - pull may return rows the caller already has. Merging them is harmless.
 */
export interface SyncAdapter {
  readonly name: string;
  /** Identifies the remote and account, for example "supabase:<user id>". Pull cursors are stored per id. */
  readonly id: string;
  pull<K extends TableName>(table: K, cursor: string | null): Promise<PullResult<Tables[K]>>;
  push<K extends TableName>(table: K, rows: Tables[K][]): Promise<void>;
  putBlob(path: string, blob: Blob): Promise<void>;
  getBlob(path: string): Promise<Blob>;
  removeBlob(path: string): Promise<void>;
}
