/** Fields every synced record carries. */
export interface SyncMeta {
  /** UUID, generated on the device that creates the record. */
  id: string;
  /** Epoch milliseconds of the last edit. Strictly increases per record. */
  updatedAt: number;
  /** Epoch milliseconds when the record was deleted, or null. Deletes are soft. */
  deletedAt: number | null;
  /** Device that made the last edit. Breaks ties when updatedAt is equal. */
  deviceId: string;
}

export interface Course extends SyncMeta {
  name: string;
  color: string;
}

export interface Note extends SyncMeta {
  title: string;
  /** Markdown. */
  body: string;
  courseId: string | null;
  tags: string[];
  pinned: boolean;
}

export interface CalEvent extends SyncMeta {
  title: string;
  description: string;
  /** Epoch milliseconds. */
  start: number;
  /** Epoch milliseconds. For all-day events, the end of the last day. */
  end: number;
  allDay: boolean;
  courseId: string | null;
  noteId: string | null;
}

export interface FileRecord extends SyncMeta {
  name: string;
  mime: string;
  size: number;
  /** Object path in remote storage, relative to the user's folder. */
  storagePath: string;
  courseId: string | null;
  noteId: string | null;
}

export interface Tables {
  courses: Course;
  notes: Note;
  events: CalEvent;
  files: FileRecord;
}

export type TableName = keyof Tables;
export const TABLE_NAMES: readonly TableName[] = ["courses", "notes", "events", "files"];

/** A record as stored on this device: the synced fields plus a local dirty flag. */
export type Local<T> = T & { dirty: 0 | 1 };

/** What a caller supplies when creating a record. */
export type NewData<K extends TableName> = Omit<Tables[K], keyof SyncMeta>;
