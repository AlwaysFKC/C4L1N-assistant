import { compareVersion } from "../core/merge";
import type { TableName, Tables } from "../core/types";
import type { PullResult, SyncAdapter } from "./adapter";

type Stored<K extends TableName> = { row: Tables[K]; seq: number };

/**
 * An in-memory "server". Several MemoryAdapter instances can share one
 * MemoryServer to stand in for several devices. Used by tests and demos.
 */
export class MemoryServer {
  seq = 0;
  tables: Record<TableName, Map<string, Stored<TableName>>> = {
    courses: new Map(),
    notes: new Map(),
    events: new Map(),
    files: new Map(),
    tasks: new Map(),
  };
  blobs = new Map<string, Blob>();
}

export class MemoryAdapter implements SyncAdapter {
  readonly name = "memory";
  readonly id = "memory";
  constructor(
    private readonly server: MemoryServer,
    private readonly pageSize = 50,
  ) {}

  async pull<K extends TableName>(table: K, cursor: string | null): Promise<PullResult<Tables[K]>> {
    const after = cursor ? Number(cursor) : 0;
    const all = [...this.server.tables[table].values()]
      .filter((s) => s.seq > after)
      .sort((a, b) => a.seq - b.seq);
    const page = all.slice(0, this.pageSize);
    const last = page[page.length - 1];
    return {
      rows: page.map((s) => s.row as Tables[K]),
      cursor: last ? String(last.seq) : cursor,
      hasMore: all.length > page.length,
    };
  }

  async push<K extends TableName>(table: K, rows: Tables[K][]): Promise<void> {
    const map = this.server.tables[table];
    for (const row of rows) {
      const existing = map.get(row.id);
      if (existing && compareVersion(row, existing.row) <= 0) continue;
      map.set(row.id, { row, seq: ++this.server.seq });
    }
  }

  async putBlob(path: string, blob: Blob): Promise<void> {
    this.server.blobs.set(path, blob);
  }

  async getBlob(path: string): Promise<Blob> {
    const b = this.server.blobs.get(path);
    if (!b) throw new Error(`blob not found: ${path}`);
    return b;
  }

  async removeBlob(path: string): Promise<void> {
    this.server.blobs.delete(path);
  }
}
