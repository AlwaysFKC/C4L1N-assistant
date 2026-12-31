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
