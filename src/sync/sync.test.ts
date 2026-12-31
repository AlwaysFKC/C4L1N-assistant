import "fake-indexeddb/auto";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { C4Db } from "../core/db";
import { compareVersion, resolve } from "../core/merge";
import { Store } from "../core/store";
import type { Note, SyncMeta, TableName, Tables } from "../core/types";
import { SyncEngine } from "./engine";
import { MemoryAdapter, MemoryServer } from "./memory";

let dbCounter = 0;

function device(server: MemoryServer, id: string, clock: { t: number }) {
  const db = new C4Db(`test-${dbCounter++}`);
  const store = new Store(db, id, () => clock.t);
  const engine = new SyncEngine(store, new MemoryAdapter(server, 2));
  return { db, store, engine };
}

const meta = fc.record({
  id: fc.constant("x"),
  updatedAt: fc.integer({ min: 0, max: 5 }),
  deletedAt: fc.constant(null),
  deviceId: fc.constantFrom("a", "b", "c"),
});

describe("merge", () => {
  it("compareVersion is antisymmetric", () => {
    fc.assert(
      fc.property(meta, meta, (a, b) => {
        expect(Math.sign(compareVersion(a, b)) + Math.sign(compareVersion(b, a))).toBe(0);
      }),
    );
  });

  it("resolve picks the same winner whichever side asks", () => {
    fc.assert(
      fc.property(meta, meta, (a: SyncMeta, b: SyncMeta) => {
        const ab = resolve(a, b);
        const ba = resolve(b, a);
        expect(compareVersion(ab, ba)).toBe(0);
      }),
    );
  });
});

describe("sync", () => {
  it("shows a note made on the phone on the PC", async () => {
    const server = new MemoryServer();
    const clock = { t: 1000 };
    const phone = device(server, "phone", clock);
    const pc = device(server, "pc", clock);

    const note = await phone.store.create("notes", {
      title: "Physics",
      body: "# Kinematics",
      courseId: null,
      tags: [],
      pinned: false,
    });
    await phone.engine.syncNow();
    await pc.engine.syncNow();

    const seen = await pc.db.notes.get(note.id);
    expect(seen?.title).toBe("Physics");
    expect(seen?.dirty).toBe(0);
    expect((await phone.db.notes.get(note.id))?.dirty).toBe(0);
  });

  it("keeps the later edit when both devices edit while offline", async () => {
    const server = new MemoryServer();
    const clock = { t: 1000 };
    const phone = device(server, "phone", clock);
    const pc = device(server, "pc", clock);
    const base = { title: "T", body: "v0", courseId: null, tags: [], pinned: false };
    const note = await phone.store.create("notes", base);
    await phone.engine.syncNow();
    await pc.engine.syncNow();

    clock.t = 2000;
    await phone.store.update("notes", note.id, { body: "from phone" });
    clock.t = 3000;
    await pc.store.update("notes", note.id, { body: "from pc" });
    await phone.engine.syncNow();
    await pc.engine.syncNow();
    await phone.engine.syncNow();

    expect((await phone.db.notes.get(note.id))?.body).toBe("from pc");
    expect((await pc.db.notes.get(note.id))?.body).toBe("from pc");
  });

  it("keeps syncing the other tables when one table fails", async () => {
    const server = new MemoryServer();
    const clock = { t: 1000 };
    const phone = device(server, "phone", clock);
    const pc = device(server, "pc", clock);
    // A server that does not have the tasks table yet.
    class NoTasks extends MemoryAdapter {
      override async push<K extends TableName>(table: K, rows: Tables[K][]): Promise<void> {
        if (table === "tasks") throw new Error("relation tasks does not exist");
        return super.push(table, rows);
      }
    }
    const engine = new SyncEngine(phone.store, new NoTasks(server));
    const note = await phone.store.create("notes", { title: "still syncs", body: "", courseId: null, tags: [], pinned: false });
    await phone.store.create("tasks", { title: "t", done: false, doneAt: null, due: null, courseId: null, noteId: null });
    await engine.syncNow();
    expect(engine.state.status).toBe("error");
    await pc.engine.syncNow();
    expect((await pc.db.notes.get(note.id))?.title).toBe("still syncs");
  });

  it("syncs tasks between devices", async () => {
    const server = new MemoryServer();
    const clock = { t: 1000 };
    const phone = device(server, "phone", clock);
    const pc = device(server, "pc", clock);
    const task = await phone.store.create("tasks", { title: "read ch. 3", done: false, doneAt: null, due: 5000, courseId: null, noteId: null });
    await phone.engine.syncNow();
    await pc.engine.syncNow();
    clock.t = 2000;
    await pc.store.update("tasks", task.id, { done: true, doneAt: 2000 });
    await pc.engine.syncNow();
    await phone.engine.syncNow();
    const seen = await phone.db.tasks.get(task.id);
    expect([seen?.done, seen?.doneAt, seen?.due]).toEqual([true, 2000, 5000]);
  });

  it("propagates deletes", async () => {
    const server = new MemoryServer();
    const clock = { t: 1000 };
    const phone = device(server, "phone", clock);
    const pc = device(server, "pc", clock);
    const note = await phone.store.create("notes", {
      title: "gone",
      body: "",
      courseId: null,
      tags: [],
      pinned: false,
    });
    await phone.engine.syncNow();
    await pc.engine.syncNow();
    clock.t = 2000;
    await pc.store.remove("notes", note.id);
    await pc.engine.syncNow();
    await phone.engine.syncNow();
    expect((await phone.db.notes.get(note.id))?.deletedAt).not.toBeNull();
  });

  it("uploads a file from the phone and downloads it on the PC", async () => {
    const server = new MemoryServer();
    const clock = { t: 1000 };
    const phone = device(server, "phone", clock);
    const pc = device(server, "pc", clock);
    const rec = await phone.store.addFile(new Blob(["hello class"], { type: "text/plain" }), "class.txt");
    await phone.engine.syncNow();
    await pc.engine.syncNow();

    expect(await pc.db.blobs.get(rec.id)).toBeUndefined();
    const blob = await pc.engine.getFileBlob(rec.id);
    expect(await blob?.text()).toBe("hello class");
    expect(await pc.db.blobs.get(rec.id)).toBeDefined();
  });

  it("converges for any order of edits on two devices", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            who: fc.constantFrom("phone", "pc"),
            text: fc.string({ maxLength: 8 }),
            sync: fc.boolean(),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        async (steps) => {
          const server = new MemoryServer();
          const clock = { t: 1000 };
          const devices: Record<"phone" | "pc", ReturnType<typeof device>> = {
            phone: device(server, "phone", clock),
            pc: device(server, "pc", clock),
          };
          const first = await devices.phone.store.create("notes", {
            title: "n",
            body: "",
            courseId: null,
            tags: [],
            pinned: false,
          });
          await devices.phone.engine.syncNow();
          await devices.pc.engine.syncNow();
          for (const step of steps) {
            clock.t += 10;
            await devices[step.who].store.update("notes", first.id, { body: step.text });
            if (step.sync) await devices[step.who].engine.syncNow();
          }
          for (let i = 0; i < 2; i++) {
            await devices.phone.engine.syncNow();
            await devices.pc.engine.syncNow();
          }
          const a = (await devices.phone.db.notes.get(first.id)) as Note;
          const b = (await devices.pc.db.notes.get(first.id)) as Note;
          expect(a.body).toBe(b.body);
          expect(a.updatedAt).toBe(b.updatedAt);
        },
      ),
      { numRuns: 25 },
    );
  });
});

