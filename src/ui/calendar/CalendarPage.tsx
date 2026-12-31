import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useRef, useState } from "react";
import {
  eventsOnDay,
  fromDateInput,
  fromLocalInput,
  monthGrid,
  nextDay,
  startOfDay,
  toDateInput,
  toLocalInput,
} from "../../core/dates";
import { parseIcs, toIcs } from "../../core/ics";
import type { CalEvent } from "../../core/types";
import { useI18n, useT, type TFunction } from "../../i18n";
import type { Key } from "../../i18n/en";
import { useApp } from "../app-context";
import { useCourses } from "../hooks";

/** Short weekday names, Monday first, in the given language. 2024-01-01 was a Monday. */
export function weekdayNames(locale: string): string[] {
  return Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: "short" }));
}

function timeLabel(e: CalEvent, t: TFunction, locale: string): string {
  if (e.allDay) return t("cal.allDay");
  const fmt = (ms: number) => new Date(ms).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return `${fmt(e.start)} – ${fmt(e.end)}`;
}

interface Draft {
  id: string | null;
  title: string;
  description: string;
  allDay: boolean;
  /** datetime-local value, or date value when allDay. */
  start: string;
  end: string;
  courseId: string;
  noteId: string;
}

function newDraft(day: number): Draft {
  const start = day + 9 * 3_600_000;
  return {
    id: null,
    title: "",
    description: "",
    allDay: false,
    start: toLocalInput(start),
    end: toLocalInput(start + 3_600_000),
    courseId: "",
    noteId: "",
  };
}

function draftOf(e: CalEvent): Draft {
  return {
    id: e.id,
    title: e.title,
    description: e.description,
    allDay: e.allDay,
    start: e.allDay ? toDateInput(e.start) : toLocalInput(e.start),
    end: e.allDay ? toDateInput(e.end - 1) : toLocalInput(e.end),
    courseId: e.courseId ?? "",
    noteId: e.noteId ?? "",
  };
}

/** Returns the event fields for a draft, or an error message. */
export function parseDraft(d: Draft): { ok: true; value: Omit<CalEvent, "id" | "updatedAt" | "deletedAt" | "deviceId"> } | { ok: false; error: Key } {
  if (!d.title.trim()) return { ok: false, error: "cal.errTitle" };
  const start = d.allDay ? fromDateInput(d.start) : fromLocalInput(d.start);
  const end = d.allDay ? nextDay(fromDateInput(d.end)) : fromLocalInput(d.end);
  if (Number.isNaN(start) || Number.isNaN(end)) return { ok: false, error: "cal.errDates" };
  if (end < start) return { ok: false, error: "cal.errOrder" };
  return {
    ok: true,
    value: {
      title: d.title.trim(),
      description: d.description,
      start,
      end,
      allDay: d.allDay,
      courseId: d.courseId || null,
      noteId: d.noteId || null,
    },
  };
}

function EventDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { db, store } = useApp();
  const t = useT();
  const courses = useCourses();
  const notes = useLiveQuery(() => db.notes.filter((n) => n.deletedAt === null).toArray(), [db], []);
  const [d, setD] = useState(draft);
  const [error, setError] = useState<Key | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  const save = async () => {
    const r = parseDraft(d);
    if (!r.ok) return setError(r.error);
    if (d.id) await store.update("events", d.id, r.value);
    else await store.create("events", r.value);
    onClose();
  };

  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-label={t("cal.event")}>
      <form
        className="dialog form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <label>
          {t("common.title")}
          <input autoFocus value={d.title} onChange={(e) => set("title", e.target.value)} />
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={d.allDay}
            onChange={(e) => {
              const all = e.target.checked;
              setD((p) => ({
                ...p,
                allDay: all,
                start: all ? p.start.slice(0, 10) : `${p.start.slice(0, 10)}T09:00`,
                end: all ? p.end.slice(0, 10) : `${p.end.slice(0, 10)}T10:00`,
              }));
            }}
          />
          {t("cal.allDay")}
        </label>
        <label>
          {t("cal.start")}
          <input
            type={d.allDay ? "date" : "datetime-local"}
            value={d.start}
            onChange={(e) => set("start", e.target.value)}
          />
        </label>
        <label>
          {t("cal.end")}
          <input type={d.allDay ? "date" : "datetime-local"} value={d.end} onChange={(e) => set("end", e.target.value)} />
        </label>
        <label>
          {t("common.course")}
          <select value={d.courseId} onChange={(e) => set("courseId", e.target.value)}>
            <option value="">{t("common.none")}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("cal.linkedNote")}
          <select value={d.noteId} onChange={(e) => set("noteId", e.target.value)}>
            <option value="">{t("common.none")}</option>
            {notes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title || t("notes.untitled")}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("cal.description")}
          <textarea rows={3} value={d.description} onChange={(e) => set("description", e.target.value)} />
        </label>
        {error && <p className="error">{t(error)}</p>}
        <div className="dialog-bar">
          {d.id && (
            <button
              type="button"
              className="danger"
              onClick={() => void store.remove("events", d.id!).then(onClose)}
            >
              {t("common.delete")}
            </button>
          )}
          <span className="grow" />
          <button type="button" onClick={onClose}>
            {t("common.cancel")}
          </button>
          <button type="submit" className="primary">
            {t("common.save")}
          </button>
        </div>
      </form>
    </div>
  );
}

export function CalendarPage() {
  const { db, store } = useApp();
  const t = useT();
  const { locale } = useI18n();
  const weekdays = useMemo(() => weekdayNames(locale), [locale]);
  const icsInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const today = startOfDay(Date.now());
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [selected, setSelected] = useState(today);
  const [draft, setDraft] = useState<Draft | null>(null);

  const grid = useMemo(() => monthGrid(cursor.y, cursor.m), [cursor]);
  const first = grid[0]!;
  const last = nextDay(grid[41]!);
  const events = useLiveQuery(
    () => db.events.filter((e) => e.deletedAt === null && e.start < last && Math.max(e.end, e.start) >= first).toArray(),
    [db, first, last],
    [],
  );
  const courses = useCourses();
  const colorOf = (id: string | null) => courses.find((c) => c.id === id)?.color ?? "#38bdf8";

  const move = (delta: number) =>
    setCursor((c) => {
      const d = new Date(c.y, c.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  const exportIcs = async () => {
    const all = await db.events.filter((e) => e.deletedAt === null).toArray();
    const url = URL.createObjectURL(new Blob([toIcs(all)], { type: "text/calendar" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "c4l1n-calendar.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const importIcs = async (file: File) => {
    const parsed = parseIcs(await file.text());
    const existing = await db.events.filter((e) => e.deletedAt === null).toArray();
    const seen = new Set(existing.map((e) => `${e.title}|${e.start}|${e.end}`));
    let added = 0;
    for (const p of parsed) {
      const key = `${p.title}|${p.start}|${p.end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      await store.create("events", { title: p.title, description: p.description, start: p.start, end: p.end, allDay: p.allDay, courseId: null, noteId: null });
      added++;
    }
    setNotice(t("cal.imported", { added, total: parsed.length }));
  };

  const title = new Date(cursor.y, cursor.m, 1).toLocaleDateString(locale, { month: "long", year: "numeric" });
  const agenda = eventsOnDay(events, selected);

  return (
    <div className="calendar">
      <div className="toolbar">
        <button onClick={() => move(-1)} aria-label={t("cal.prev")}>
          ←
        </button>
        <h2 className="grow month-title">{title}</h2>
        <button
          onClick={() => {
            const d = new Date();
            setCursor({ y: d.getFullYear(), m: d.getMonth() });
            setSelected(today);
          }}
        >
          {t("cal.today")}
        </button>
        <button onClick={() => move(1)} aria-label={t("cal.next")}>
          →
        </button>
      </div>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="month" role="grid">
        {weekdays.map((w) => (
          <div key={w} className="weekday" role="columnheader">
            {w}
          </div>
        ))}
        {grid.map((day) => {
          const dayEvents = eventsOnDay(events, day);
          const cls = [
            "day",
            new Date(day).getMonth() !== cursor.m ? "other" : "",
            day === today ? "today" : "",
            day === selected ? "selected" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <button key={day} className={cls} onClick={() => setSelected(day)} aria-label={new Date(day).toLocaleDateString(locale, { dateStyle: "full" })}>
              <span className="num">{new Date(day).getDate()}</span>
              <span className="dots">
                {dayEvents.slice(0, 4).map((e) => (
                  <i key={e.id} style={{ background: colorOf(e.courseId) }} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <section className="agenda">
        <div className="toolbar">
          <h3 className="grow">{new Date(selected).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}</h3>
          <button onClick={() => icsInput.current?.click()}>{t("cal.import")}</button>
          <button onClick={() => void exportIcs()}>{t("cal.export")}</button>
          <button className="primary" onClick={() => setDraft(newDraft(selected))}>
            {t("cal.add")}
          </button>
          <input
            ref={icsInput}
            type="file"
            accept=".ics,text/calendar"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importIcs(f);
              e.target.value = "";
            }}
          />
        </div>
        <ul className="list">
          {agenda.map((e) => (
            <li key={e.id}>
              <button className="row" onClick={() => setDraft(draftOf(e))}>
                <strong>
                  <span className="swatch" style={{ background: colorOf(e.courseId) }} /> {e.title}
                </strong>
                <small>{timeLabel(e, t, locale)}</small>
                {e.description && <small>{e.description}</small>}
              </button>
            </li>
          ))}
          {agenda.length === 0 && <li className="empty">{t("cal.empty")}</li>}
        </ul>
      </section>
      {draft && <EventDialog draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}
