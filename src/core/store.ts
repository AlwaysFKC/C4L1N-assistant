import type { C4Db } from "./db";
import type { FileRecord, Local, NewData, TableName, Tables } from "./types";

type Listener = () => void;

/**
 * All writes to the local database go through here. Each write stamps the
 * record (updatedAt, deviceId) and marks it dirty so the sync engine pushes it.
 */
export class Store {
  private listeners = new Set<Listener>();

  constructor(
    readonly db: C4Db,
    readonly deviceId: string,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Called after every local write. The sync engine uses it to schedule a push. */
  onLocalChange(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn();
  }

  /** A timestamp that is never lower than prev + 1, even if the clock went back. */
  private stamp(prev: number): number {
    return Math.max(this.now(), prev + 1);
  }

  async create<K extends TableName>(table: K, data: NewData<K>): Promise<Local<Tables[K]>> {
    const row = {
      ...data,
      id: crypto.randomUUID(),
      updatedAt: this.stamp(0),
      deletedAt: null,
      deviceId: this.deviceId,
      dirty: 1,
    } as unknown as Local<Tables[K]>;
    await this.db.rows(table).add(row as never);
    this.notify();
    return row;
  }

  async update<K extends TableName>(
    table: K,
    id: string,
    patch: Partial<NewData<K>>,
  ): Promise<Local<Tables[K]> | undefined> {
    const t = this.db.rows(table);
    const result = await this.db.transaction("rw", t, async () => {
      const prev = await t.get(id);
      if (!prev || prev.deletedAt !== null) return undefined;
      const next = {
        ...prev,
        ...patch,
        updatedAt: this.stamp(prev.updatedAt),
        deviceId: this.deviceId,
        dirty: 1,
      } as Local<Tables[K]>;
      await t.put(next as never);
      return next;
    });
    if (result) this.notify();
    return result;
  }

  /** Soft delete: the row stays so the deletion can sync to other devices. */
  async remove<K extends TableName>(table: K, id: string): Promise<void> {
    const t = this.db.rows(table);
    const changed = await this.db.transaction("rw", t, this.db.blobs, async () => {
      const prev = await t.get(id);
      if (!prev || prev.deletedAt !== null) return false;
      const at = this.stamp(prev.updatedAt);
      await t.put({ ...prev, deletedAt: at, updatedAt: at, deviceId: this.deviceId, dirty: 1 } as never);
      if (table === "files") await this.db.blobs.delete(id);
      return true;
    });
    if (changed) this.notify();
  }

  /** Brings back a soft-deleted record. Files cannot be restored because their contents are removed. */
  async restore<K extends Exclude<TableName, "files">>(table: K, id: string): Promise<void> {
    const t = this.db.rows(table);
    const changed = await this.db.transaction("rw", t, async () => {
      const prev = await t.get(id);
      if (!prev || prev.deletedAt === null) return false;
      await t.put({ ...prev, deletedAt: null, updatedAt: this.stamp(prev.updatedAt), deviceId: this.deviceId, dirty: 1 } as never);
      return true;
    });
    if (changed) this.notify();
  }

  /** Saves a file on this device. The sync engine uploads it later. */
  async addFile(
    file: Blob,
    name: string,
    links: { courseId?: string | null; noteId?: string | null } = {},
  ): Promise<Local<FileRecord>> {
    const id = crypto.randomUUID();
    const row: Local<FileRecord> = {
      id,
      name,
      mime: file.type || "application/octet-stream",
      size: file.size,
      storagePath: id,
      courseId: links.courseId ?? null,
      noteId: links.noteId ?? null,
      updatedAt: this.stamp(0),
      deletedAt: null,
      deviceId: this.deviceId,
      dirty: 1,
    };
    await this.db.transaction("rw", this.db.files, this.db.blobs, async () => {
      await this.db.blobs.put({ id, blob: file });
      await this.db.files.add(row);
    });
    this.notify();
    return row;
  }
}
