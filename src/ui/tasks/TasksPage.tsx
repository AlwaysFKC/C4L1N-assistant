import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { startOfDay } from "../../core/dates";
import { groupTasks } from "../../core/tasks";
import { useT } from "../../i18n";
import type { Key } from "../../i18n/en";
import { useApp } from "../app-context";
import { AddTask, TaskRow } from "./TaskRow";

const SECTIONS: { id: "overdue" | "today" | "upcoming" | "noDate" | "done"; label: Key }[] = [
  { id: "overdue", label: "tasks.overdue" },
  { id: "today", label: "tasks.today" },
  { id: "upcoming", label: "tasks.upcoming" },
  { id: "noDate", label: "tasks.noDate" },
  { id: "done", label: "tasks.done" },
];

export function TasksPage() {
  const { db } = useApp();
  const t = useT();
  const tasks = useLiveQuery(() => db.tasks.filter((x) => x.deletedAt === null).toArray(), [db], []);
  const groups = useMemo(() => groupTasks(tasks, startOfDay(Date.now())), [tasks]);
  const any = SECTIONS.some((s) => groups[s.id].length > 0);

  return (
    <div className="tasks-page">
      <header className="page-head">
        <div className="head-title">
          <h1>{t("tasks.title")}</h1>
        </div>
      </header>
      <AddTask />
      {SECTIONS.map(
        (s) =>
          groups[s.id].length > 0 && (
            <section key={s.id}>
              <h2 className={s.id === "overdue" ? "section-title overdue" : "section-title"}>
                {t(s.label)} <span className="count">{groups[s.id].length}</span>
              </h2>
              <ul className="list tasks">
                {groups[s.id].map((task) => (
                  <TaskRow key={task.id} task={task} />
                ))}
              </ul>
            </section>
          ),
      )}
      {!any && <p className="empty">{t("tasks.empty")}</p>}
    </div>
  );
}
