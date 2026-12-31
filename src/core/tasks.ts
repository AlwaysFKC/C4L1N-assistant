import type { Task } from "./types";

export interface TaskGroups {
  overdue: Task[];
  today: Task[];
  upcoming: Task[];
  noDate: Task[];
  done: Task[];
}

/** Splits tasks into the groups shown on the Tasks page. `today` is the start of today. */
export function groupTasks(tasks: Task[], today: number, doneLimit = 30): TaskGroups {
  const live = tasks.filter((t) => t.deletedAt === null);
  const open = live.filter((t) => !t.done);
  const byDue = (a: Task, b: Task) => (a.due ?? 0) - (b.due ?? 0) || a.updatedAt - b.updatedAt;
  return {
    overdue: open.filter((t) => t.due !== null && t.due < today).sort(byDue),
    today: open.filter((t) => t.due === today).sort(byDue),
    upcoming: open.filter((t) => t.due !== null && t.due > today).sort(byDue),
    noDate: open.filter((t) => t.due === null).sort((a, b) => a.updatedAt - b.updatedAt),
    done: live
      .filter((t) => t.done)
      .sort((a, b) => (b.doneAt ?? b.updatedAt) - (a.doneAt ?? a.updatedAt))
      .slice(0, doneLimit),
  };
}
