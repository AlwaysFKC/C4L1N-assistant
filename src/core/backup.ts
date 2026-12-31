import type { C4Db } from "./db";
import { compareVersion } from "./merge";
import { TABLE_NAMES, type TableName, type Tables } from "./types";

export interface Backup {
  app: "c4l1n";
  version: 1;
  exportedAt: number;
  tables: { [K in TableName]: Tables[K][] };
}

/** Copies every row, including soft-deleted ones. File contents are not included. */
export async function exportBackup(db: C4Db, now = Date.now()): Promise<Backup> {
  const tables = {} as Backup["tables"];
  for (const name of TABLE_NAMES) {
    const rows = await db.rows(name).toArray();
    (tables as Record<string, unknown>)[name] = rows.map(({ dirty: _dirty, ...rest }) => rest);
  }
  return { app: "c4l1n", version: 1, exportedAt: now, tables };
}

function isRow(v: unknown): v is Tables[TableName] {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r["id"] === "string" &&
    typeof r["updatedAt"] === "number" &&
    typeof r["deviceId"] === "string" &&
    (r["deletedAt"] === null || typeof r["deletedAt"] === "number")
  );
}

/** Checks the shape of a parsed JSON value. Throws a readable error if it is not a C4L1N backup. */
export function parseBackup(value: unknown): Backup {
  if (typeof value !== "object" || value === null) throw new Error("This is not a C4L1N backup.");
  const b = value as Partial<Backup>;
  if (b.app !== "c4l1n" || b.version !== 1 || typeof b.tables !== "object" || b.tables === null) {
    throw new Error("This is not a C4L1N backup, or it is from a newer version.");
  }
  const tables = b.tables as Record<string, unknown>;
  for (const name of TABLE_NAMES) {
    // Backups made before tasks existed have no "tasks" list.
    if (tables[name] === undefined && name === "tasks") tables[name] = [];
    const rows = tables[name];
    if (!Array.isArray(rows) || !rows.every(isRow)) throw new Error(`The backup has invalid data in "${name}".`);
  }
  return b as Backup;
}

/**
 * Merges a backup into the database with the usual last-write-wins rule, so restoring an old
 * backup never overwrites newer edits. Restored rows are marked dirty and sync to other devices.
 * Returns how many rows were added or replaced.
 */
export async function importBackup(db: C4Db, backup: Backup): Promise<number> {
  let changed = 0;
  for (const name of TABLE_NAMES) {
    const t = db.rows(name);
    await db.transaction("rw", t, async () => {
      for (const row of backup.tables[name]) {
        const local = await t.get(row.id);
        if (local && compareVersion(row, local) <= 0) continue;
        await t.put({ ...row, dirty: 1 } as never);
        changed++;
      }
    });
  }
  return changed;
}
