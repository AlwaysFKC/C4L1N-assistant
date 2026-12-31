import { useEffect, useState } from "react";
import { fromDateInput, toDateInput } from "../../core/dates";
import type { Task } from "../../core/types";
import { useT } from "../../i18n";
import { useApp } from "../app-context";

/** One task: a checkbox, an editable title, a due date and a delete button. */
export function TaskRow({ task }: { task: Task }) {
  const { store } = useApp();
  const t = useT();
  const [title, setTitle] = useState(task.title);
  // Show a rename that arrives from another device.
  useEffect(() => setTitle(task.title), [task.title]);

  const toggle = () => void store.update("tasks", task.id, { done: !task.done, doneAt: task.done ? null : Date.now() });
  const rename = () => {
    const next = title.trim();
    if (!next) return setTitle(task.title);
    if (next !== task.title) void store.update("tasks", task.id, { title: next });
  };

  return (
    <li className={task.done ? "task done" : "task"}>
      <input type="checkbox" checked={task.done} onChange={toggle} aria-label={t("tasks.toggle", { title: task.title })} />
      <input
        className="task-title"
        aria-label={t("tasks.rename")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      <input
        className="task-due"
        type="date"
        aria-label={t("tasks.due")}
        value={task.due !== null ? toDateInput(task.due) : ""}
        onChange={(e) => void store.update("tasks", task.id, { due: e.target.value ? fromDateInput(e.target.value) : null })}
      />
      <button className="danger icon-btn" aria-label={t("tasks.delete", { title: task.title })} onClick={() => void store.remove("tasks", task.id)}>
        ✕
      </button>
    </li>
  );
}

/** A one-line form that adds a task, optionally for a given day. */
export function AddTask({ due, placeholder }: { due?: number | null; placeholder?: string }) {
  const { store } = useApp();
  const t = useT();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");

  return (
    <form
      className="add-task"
      onSubmit={(e) => {
        e.preventDefault();
        const text = title.trim();
        if (!text) return;
        const dueDay = due !== undefined ? due : date ? fromDateInput(date) : null;
        void store.create("tasks", { title: text, done: false, doneAt: null, due: dueDay, courseId: null, noteId: null });
        setTitle("");
        setDate("");
      }}
    >
      <input
        className="grow"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={placeholder ?? t("tasks.placeholder")}
        aria-label={placeholder ?? t("tasks.placeholder")}
      />
      {due === undefined && <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t("tasks.due")} />}
      <button type="submit" className="primary">
        {t("tasks.add")}
      </button>
    </form>
  );
}
