import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { exportBackup, importBackup, parseBackup } from "./backup";
import { C4Db } from "./db";
import { Store } from "./store";

let n = 0;
const make = () => {
  const db = new C4Db(`backup-${n++}`);
  const clock = { t: 1000 };
  return { db, store: new Store(db, "dev", () => clock.t), clock };
};

describe("backup", () => {
  it("restores notes, events and deletions into an empty database", async () => {
    const a = make();
    const keep = await a.store.create("notes", { title: "keep", body: "b", courseId: null, tags: ["x"], pinned: true });
    const gone = await a.store.create("notes", { title: "gone", body: "", courseId: null, tags: [], pinned: false });
    await a.store.remove("notes", gone.id);

    const json = JSON.parse(JSON.stringify(await exportBackup(a.db)));
    const b = make();
    await importBackup(b.db, parseBackup(json));

    expect((await b.db.notes.get(keep.id))?.title).toBe("keep");
    expect((await b.db.notes.get(gone.id))?.deletedAt).not.toBeNull();
    expect((await b.db.notes.get(keep.id))?.dirty).toBe(1);
  });

  it("does not overwrite newer edits with an older backup", async () => {
    const a = make();
    const note = await a.store.create("notes", { title: "v1", body: "", courseId: null, tags: [], pinned: false });
    const backup = await exportBackup(a.db);
    a.clock.t = 5000;
    await a.store.update("notes", note.id, { title: "v2" });
    const changed = await importBackup(a.db, backup);
    expect(changed).toBe(0);
    expect((await a.db.notes.get(note.id))?.title).toBe("v2");
  });

  it("accepts a backup made before tasks existed", () => {
    const old = { app: "c4l1n", version: 1, exportedAt: 0, tables: { courses: [], notes: [], events: [], files: [] } };
    expect(parseBackup(old).tables.tasks).toEqual([]);
  });

  it("restores a deleted note and a deleted task, and ignores live ones", async () => {
    const a = make();
    const note = await a.store.create("notes", { title: "n", body: "", courseId: null, tags: [], pinned: false });
    const task = await a.store.create("tasks", { title: "t", done: false, doneAt: null, due: null, courseId: null, noteId: null });
    await a.store.remove("notes", note.id);
    await a.store.remove("tasks", task.id);
    a.clock.t = 9000;
    await a.store.restore("notes", note.id);
    await a.store.restore("tasks", task.id);
    const n = await a.db.notes.get(note.id);
    expect([n?.deletedAt, n?.dirty, n?.updatedAt]).toEqual([null, 1, 9000]);
    expect((await a.db.tasks.get(task.id))?.deletedAt).toBeNull();
    const before = (await a.db.notes.get(note.id))!.updatedAt;
    await a.store.restore("notes", note.id);
    expect((await a.db.notes.get(note.id))!.updatedAt).toBe(before);
  });

  it("rejects files that are not backups", () => {
    expect(() => parseBackup(null)).toThrow();
    expect(() => parseBackup({ app: "other" })).toThrow(/not a C4L1N backup/);
    expect(() => parseBackup({ app: "c4l1n", version: 1, tables: { notes: [{ id: 1 }] } })).toThrow(/invalid data/);
  });
});
