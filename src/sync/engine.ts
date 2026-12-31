import { compareVersion } from "../core/merge";
import type { Store } from "../core/store";
import { TABLE_NAMES, type Local, type TableName, type Tables } from "../core/types";
import type { SyncAdapter } from "./adapter";

export type SyncStatus = "local-only" | "idle" | "syncing" | "offline" | "error";

export interface SyncState {
  status: SyncStatus;
  lastSyncAt: number | null;
  error: string | null;
}

const PUSH_BATCH = 100;

function strip<K extends TableName>(row: Local<Tables[K]>): Tables[K] {
  const { dirty: _dirty, ...rest } = row;
  return rest as unknown as Tables[K];
}

/**
 * Pushes local changes and pulls remote ones. Safe to call at any time and from
 * several triggers at once: overlapping calls are merged into one more run.
 */
export class SyncEngine {
  private current: SyncState;
  private listeners = new Set<(s: SyncState) => void>();
  private running = false;
  private again = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private cleanups: Array<() => void> = [];

  constructor(
    private readonly store: Store,
    private adapter: SyncAdapter | null,
  ) {
    this.current = { status: adapter ? "idle" : "local-only", lastSyncAt: null, error: null };
  }

  get state(): SyncState {
    return this.current;
  }

  subscribe(fn: (s: SyncState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<SyncState>): void {
    this.current = { ...this.current, ...patch };
    for (const fn of this.listeners) fn(this.current);
  }

  /** Swap the adapter, for example after sign-in or sign-out. */
  setAdapter(adapter: SyncAdapter | null): void {
    this.adapter = adapter;
    this.set({ status: adapter ? "idle" : "local-only", error: null });
  }

  /** Starts automatic sync: on local edits, on reconnect, on focus and every 30 s. */
  start(): void {
    if (this.cleanups.length > 0) return;
    const schedule = () => this.schedule(1500);
    this.cleanups.push(this.store.onLocalChange(schedule));
    if (typeof window !== "undefined") {
      const now = () => void this.syncNow();
      window.addEventListener("online", now);
      const visible = () => {
        if (document.visibilityState === "visible") now();
      };
      document.addEventListener("visibilitychange", visible);
      const interval = setInterval(now, 30_000);
      this.cleanups.push(() => {
        window.removeEventListener("online", now);
        document.removeEventListener("visibilitychange", visible);
        clearInterval(interval);
      });
    }
    void this.syncNow();
  }

  stop(): void {
    for (const fn of this.cleanups.splice(0)) fn();
    clearTimeout(this.timer);
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.syncNow(), ms);
  }

  async syncNow(): Promise<void> {
    if (!this.adapter) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.set({ status: "offline" });
      return;
    }
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.set({ status: "syncing", error: null });
    try {
      let firstError: unknown = null;
      do {
        this.again = false;
        for (const table of TABLE_NAMES) {
          // One table failing (for example a table the server does not have yet) must not stop the others.
          try {
            await this.pushTable(table);
            await this.pullTable(table);
          } catch (e) {
            firstError ??= e;
          }
        }
      } while (this.again);
      if (firstError) throw firstError;
      this.set({ status: "idle", lastSyncAt: Date.now() });
    } catch (e) {
      this.set({ status: "error", error: e instanceof Error ? e.message : String(e) });
    } finally {
      this.running = false;
    }
  }

  private async pushTable<K extends TableName>(table: K): Promise<void> {
    const adapter = this.adapter;
    if (!adapter) return;
    const { db } = this.store;
    const t = db.rows(table);
    const dirty = await t.where("dirty").equals(1).toArray();
    for (let i = 0; i < dirty.length; i += PUSH_BATCH) {
      const batch = dirty.slice(i, i + PUSH_BATCH);
      if (table === "files") await this.pushBlobs(batch as unknown as Local<Tables["files"]>[]);
      await adapter.push(table, batch.map((r) => strip<K>(r)));
      await db.transaction("rw", t, async () => {
        for (const sent of batch) {
          const cur = await t.get(sent.id);
          // Only clear the flag if nobody edited the row while we were pushing.
          if (cur && cur.updatedAt === sent.updatedAt && cur.deviceId === sent.deviceId) {
            await t.put({ ...cur, dirty: 0 } as never);
          }
        }
      });
    }
  }

  private async pushBlobs(rows: Local<Tables["files"]>[]): Promise<void> {
    const adapter = this.adapter;
    if (!adapter) return;
    const { db } = this.store;
    for (const row of rows) {
      if (row.deletedAt !== null) {
        await adapter.removeBlob(row.storagePath).catch(() => undefined);
        continue;
      }
      const uploadedKey = `uploaded:${row.id}`;
      if (await db.meta.get(uploadedKey)) continue;
      const blob = await db.blobs.get(row.id);
      if (!blob) continue;
      await adapter.putBlob(row.storagePath, blob.blob);
      await db.meta.put({ key: uploadedKey, value: "1" });
    }
  }

  private async pullTable<K extends TableName>(table: K): Promise<void> {
    const adapter = this.adapter;
    if (!adapter) return;
    const { db } = this.store;
    const t = db.rows(table);
    const cursorKey = `cursor:${adapter.id}:${table}`;
    let cursor = (await db.meta.get(cursorKey))?.value ?? null;
    for (;;) {
      const res = await adapter.pull(table, cursor);
      await db.transaction("rw", t, db.blobs, async () => {
        for (const remote of res.rows) {
          const local = await t.get(remote.id);
          if (local && compareVersion(remote, local) <= 0) continue;
          await t.put({ ...remote, dirty: 0 } as never);
          if (table === "files" && remote.deletedAt !== null) await db.blobs.delete(remote.id);
        }
      });
      if (res.cursor && res.cursor !== cursor) {
        cursor = res.cursor;
        await db.meta.put({ key: cursorKey, value: cursor });
      }
      if (!res.hasMore) break;
    }
  }

  /**
   * Returns a file's contents. Uses the copy on this device when there is one,
   * otherwise downloads it and keeps it for next time.
   */
  async getFileBlob(id: string): Promise<Blob | null> {
    const { db } = this.store;
    const cached = await db.blobs.get(id);
    if (cached) return cached.blob;
    const row = await db.files.get(id);
    if (!row || row.deletedAt !== null || !this.adapter) return null;
    const blob = await this.adapter.getBlob(row.storagePath);
    await db.blobs.put({ id, blob });
    await db.meta.put({ key: `uploaded:${id}`, value: "1" });
    return blob;
  }
}

