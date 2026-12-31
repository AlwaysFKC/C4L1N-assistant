import { useLiveQuery } from "dexie-react-hooks";
import { startOfDay } from "../../core/dates";
import { nextOccurrence, occurrencesOnDay } from "../../core/recurrence";
import type { CalEvent } from "../../core/types";
import type { Snapshot } from "../../assistant/engine";
import { useI18n } from "../../i18n";
import { useApp, useSession, useSyncState } from "../app-context";

/** "Exam, Tue, Jan 6, 9:00 AM" in the current language. */
export function describeEvent(e: Pick<CalEvent, "title" | "allDay">, start: number, locale: string): string {
  const when = e.allDay
    ? new Date(start).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })
    : new Date(start).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `${e.title}, ${when}`;
}

/** Live summary of the user's data, for CALIN and the notes page. Null while loading. */
export function useSnapshot(): Snapshot | null {
  const { db } = useApp();
  const { locale, t } = useI18n();
  const { session } = useSession();
  const sync = useSyncState();

  const raw = useLiveQuery(async () => {
    const now = Date.now();
    const today = startOfDay(now);
    const [notes, files, courses, events, tasks] = await Promise.all([
      db.notes.filter((n) => n.deletedAt === null).toArray(),
      db.files.filter((f) => f.deletedAt === null).count(),
      db.courses.filter((c) => c.deletedAt === null).count(),
      db.events
        .filter((e) => e.deletedAt === null && ((e.repeat ?? "none") !== "none" ? e.repeatUntil == null || e.repeatUntil >= today : Math.max(e.end, e.start) >= now))
        .toArray(),
      db.tasks.filter((x) => x.deletedAt === null && !x.done).toArray(),
    ]);
    let next: { event: CalEvent; start: number } | null = null;
    for (const e of events) {
      const o = nextOccurrence(e, now);
      if (o && (!next || o.start < next.start)) next = { event: e, start: o.start };
    }
    return {
      notes: notes.length,
      pinned: notes.filter((n) => n.pinned).length,
      files,
      courses,
      todayEvents: occurrencesOnDay(events, today).filter((o) => Math.max(o.end, o.start) >= now).length,
      tasksOpen: tasks.length,
      tasksToday: tasks.filter((x) => x.due !== null && x.due <= today).length,
      next,
    };
  }, [db]);

  if (!raw) return null;
  return {
    hour: new Date().getHours(),
    notes: raw.notes,
    pinned: raw.pinned,
    files: raw.files,
    courses: raw.courses,
    todayEvents: raw.todayEvents,
    tasksOpen: raw.tasksOpen,
    tasksToday: raw.tasksToday,
    nextEvent: raw.next ? describeEvent(raw.next.event, raw.next.start, locale) : null,
    signedIn: Boolean(session),
    syncStatus: t(`sync.${sync.status}`),
  };
}
