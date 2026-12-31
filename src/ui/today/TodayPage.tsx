import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { fromDateInput, nextDay, startOfDay, toDateInput } from "../../core/dates";
import { occurrencesOnDay } from "../../core/recurrence";
import { useI18n, useT } from "../../i18n";
import { useApp } from "../app-context";
import { useCourses } from "../hooks";
import { draftOf, EventDialog, newDraft, timeLabel, type Draft } from "../calendar/CalendarPage";
import { AddTask, TaskRow } from "../tasks/TaskRow";

/** The seven days of the week (Monday first) that contains `day`. */
export function weekOf(day: number): number[] {
  const d = new Date(day);
  const offset = (d.getDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset + i).getTime());
}

/** Everything for one day: the schedule, the tasks, and the notes touched that day. */
export function TodayPage() {
  const { db } = useApp();
  const t = useT();
  const { locale } = useI18n();
  const navigate = useNavigate();
  const courses = useCourses();
  const [params, setParams] = useSearchParams();
  const today = startOfDay(Date.now());
  const param = params.get("d");
  const day = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? fromDateInput(param) : today;
  const [draft, setDraft] = useState<Draft | null>(null);

  const week = useMemo(() => weekOf(day), [day]);
  const weekEnd = nextDay(week[6]!);

  const data = useLiveQuery(
    async () => {
      const [events, tasks, notes] = await Promise.all([
        db.events
          .filter(
            (e) =>
              e.deletedAt === null &&
              e.start < weekEnd &&
              ((e.repeat ?? "none") !== "none" ? e.repeatUntil == null || e.repeatUntil >= week[0]! : Math.max(e.end, e.start) >= week[0]!),
          )
          .toArray(),
        db.tasks.filter((x) => x.deletedAt === null).toArray(),
        db.notes.filter((n) => n.deletedAt === null && n.updatedAt >= day && n.updatedAt < nextDay(day)).toArray(),
      ]);
      return { events, tasks, notes };
    },
    [db, day, weekEnd],
    { events: [], tasks: [], notes: [] },
  );

  const colorOf = (id: string | null) => courses.find((c) => c.id === id)?.color ?? "#4fa3ad";
  const schedule = occurrencesOnDay(data.events, day);
  const dueToday = data.tasks.filter((x) => x.due === day).sort((a, b) => Number(a.done) - Number(b.done) || a.updatedAt - b.updatedAt);
  const overdue = day === today ? data.tasks.filter((x) => !x.done && x.due !== null && x.due < today).sort((a, b) => a.due! - b.due!) : [];
  const isToday = day === today;
  const empty = schedule.length === 0 && dueToday.length === 0 && overdue.length === 0 && data.notes.length === 0;

  const go = (ms: number) => setParams(ms === today ? {} : { d: toDateInput(ms) }, { replace: true });
  const shift = (n: number) => go(new Date(new Date(day).getFullYear(), new Date(day).getMonth(), new Date(day).getDate() + n).getTime());

  return (
    <div className="today-page">
      <header className="page-head">
        <div className="head-title">
          <h1>{new Date(day).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}</h1>
          <p className="subtitle">{new Date(day).toLocaleDateString(locale, { year: "numeric" })}</p>
        </div>
        <button onClick={() => shift(-1)} aria-label={t("today.prevDay")}>
          ←
        </button>
        <button onClick={() => go(today)} disabled={isToday}>
          {t("today.today")}
        </button>
        <button onClick={() => shift(1)} aria-label={t("today.nextDay")}>
          →
        </button>
      </header>

      <div className="week" role="group" aria-label={t("today.week")}>
        {week.map((d) => {
          const events = occurrencesOnDay(data.events, d).length;
          const tasks = data.tasks.filter((x) => x.due === d && !x.done).length;
          const cls = ["week-day", d === day ? "selected" : "", d === today ? "today" : ""].filter(Boolean).join(" ");
          return (
            <button key={d} className={cls} onClick={() => go(d)} title={t("today.openDay", { events, tasks })}>
              <small>{new Date(d).toLocaleDateString(locale, { weekday: "short" })}</small>
              <strong>{new Date(d).getDate()}</strong>
              <span className="dots">
                {events > 0 && <i style={{ background: "var(--teal)" }} />}
                {tasks > 0 && <i style={{ background: "var(--accent)" }} />}
              </span>
            </button>
          );
        })}
      </div>

      <section>
        <div className="section-head">
          <h2 className="section-title">{t("today.schedule")}</h2>
          <button onClick={() => setDraft(newDraft(day))}>+ {t("today.addEvent")}</button>
        </div>
        <ul className="list">
          {schedule.map((o) => (
            <li key={`${o.event.id}-${o.index}`}>
              <button className="row" onClick={() => setDraft(draftOf(o.event))}>
                <strong>
                  <span className="swatch" style={{ background: colorOf(o.event.courseId) }} /> {o.event.title}
                </strong>
                <small>{timeLabel(o.event, t, locale, o)}</small>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="section-title">{t("today.tasks")}</h2>
        <AddTask due={day} placeholder={t("today.addTask")} />
        {overdue.length > 0 && (
          <>
            <h3 className="section-title overdue">{t("today.overdue")}</h3>
            <ul className="list tasks">
              {overdue.map((x) => (
                <TaskRow key={x.id} task={x} />
              ))}
            </ul>
          </>
        )}
        <ul className="list tasks">
          {dueToday.map((x) => (
            <TaskRow key={x.id} task={x} />
          ))}
        </ul>
      </section>

      {data.notes.length > 0 && (
        <section>
          <h2 className="section-title">{t("today.notes")}</h2>
          <ul className="list">
            {data.notes.map((n) => (
              <li key={n.id}>
                <button className="row" onClick={() => navigate(`/notes/${n.id}`)}>
                  <strong>{n.title || t("notes.untitled")}</strong>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {empty && <p className="empty">{t("today.nothing")}</p>}
      {draft && <EventDialog draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}
