import { useLiveQuery } from "dexie-react-hooks";
import type { Course } from "../core/types";
import { useApp } from "./app-context";

/** Live list of courses that are not deleted, sorted by name. */
export function useCourses(): Course[] {
  const { db } = useApp();
  return useLiveQuery(
    async () => (await db.courses.filter((c) => c.deletedAt === null).toArray()).sort((a, b) => a.name.localeCompare(b.name)),
    [db],
    [],
  );
}

export interface FolderCounts {
  /** Notes in each course, by course id. */
  byCourse: Map<string, number>;
  /** All notes that are not deleted. */
  total: number;
}

/** Live count of notes per course ("folder"). */
export function useFolderCounts(): FolderCounts {
  const { db } = useApp();
  return useLiveQuery(
    async () => {
      const notes = await db.notes.filter((n) => n.deletedAt === null).toArray();
      const byCourse = new Map<string, number>();
      for (const n of notes) if (n.courseId) byCourse.set(n.courseId, (byCourse.get(n.courseId) ?? 0) + 1);
      return { byCourse, total: notes.length };
    },
    [db],
    { byCourse: new Map<string, number>(), total: 0 },
  );
}
