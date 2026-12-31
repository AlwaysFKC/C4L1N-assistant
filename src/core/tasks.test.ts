import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { groupTasks } from "./tasks";
import type { Task } from "./types";

const DAY = 86_400_000;
const today = 1_000 * DAY;

const task = (over: Partial<Task>): Task => ({
  id: String(Math.random()),
  title: "t",
  done: false,
  doneAt: null,
  due: null,
  courseId: null,
  noteId: null,
  updatedAt: 1,
  deletedAt: null,
  deviceId: "d",
  ...over,
});

describe("groupTasks", () => {
  it("puts each task in the right group", () => {
    const late = task({ due: today - DAY });
    const now = task({ due: today });
    const soon = task({ due: today + DAY });
    const loose = task({});
    const finished = task({ done: true, doneAt: 5, due: today - DAY });
    const gone = task({ deletedAt: 3 });
    const g = groupTasks([late, now, soon, loose, finished, gone], today);
    expect(g.overdue).toEqual([late]);
    expect(g.today).toEqual([now]);
    expect(g.upcoming).toEqual([soon]);
    expect(g.noDate).toEqual([loose]);
    expect(g.done).toEqual([finished]);
  });

  it("orders by due date and shows the most recently finished first", () => {
    const a = task({ due: today + 3 * DAY });
    const b = task({ due: today + DAY });
    expect(groupTasks([a, b], today).upcoming).toEqual([b, a]);
    const d1 = task({ done: true, doneAt: 10 });
    const d2 = task({ done: true, doneAt: 20 });
    expect(groupTasks([d1, d2], today).done).toEqual([d2, d1]);
  });

  it("every live task lands in exactly one group", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            done: fc.boolean(),
            due: fc.option(fc.integer({ min: -3, max: 3 }).map((n) => today + n * DAY), { nil: null }),
            deleted: fc.boolean(),
          }),
          { maxLength: 30 },
        ),
        (items) => {
          const tasks = items.map((i) => task({ done: i.done, due: i.due, deletedAt: i.deleted ? 1 : null }));
          const g = groupTasks(tasks, today, 1000);
          const total = g.overdue.length + g.today.length + g.upcoming.length + g.noDate.length + g.done.length;
          expect(total).toBe(tasks.filter((t) => t.deletedAt === null).length);
        },
      ),
    );
  });
});
