import Dexie, { type Table } from "dexie";
import type { Course, CalEvent, FileRecord, Local, Note, TableName, Tables, Task } from "./types";

export interface BlobRow {
  id: string;
  blob: Blob;
}

export interface MetaRow {
  key: string;
  value: string;
}

export class C4Db extends Dexie {
  courses!: Table<Local<Course>, string>;
  notes!: Table<Local<Note>, string>;
  events!: Table<Local<CalEvent>, string>;
  files!: Table<Local<FileRecord>, string>;
  tasks!: Table<Local<Task>, string>;
  /** File contents cached on this device. Never synced as rows. */
  blobs!: Table<BlobRow, string>;
  /** Small key/value store: sync cursors, device id. */
  meta!: Table<MetaRow, string>;

  constructor(name = "c4l1n") {
    super(name);
    this.version(1).stores({
      courses: "id, updatedAt, dirty, deletedAt",
      notes: "id, updatedAt, dirty, deletedAt, courseId",
      events: "id, updatedAt, dirty, deletedAt, start, courseId",
      files: "id, updatedAt, dirty, deletedAt, courseId, noteId",
      blobs: "id",
      meta: "key",
    });
    // Version 2 adds tasks. Existing data is kept.
    this.version(2).stores({
      tasks: "id, updatedAt, dirty, deletedAt, due, done",
    });
  }

  /** Typed access to a synced table by name. */
  rows<K extends TableName>(name: K): Table<Local<Tables[K]>, string> {
    return this.table(name) as Table<Local<Tables[K]>, string>;
  }
}

/** Returns the id of this device, creating and saving one the first time. */
export async function getDeviceId(db: C4Db): Promise<string> {
  const row = await db.meta.get("deviceId");
  if (row) return row.value;
  const value = crypto.randomUUID();
  await db.meta.put({ key: "deviceId", value });
  return value;
}
