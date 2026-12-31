import { useLiveQuery } from "dexie-react-hooks";
import { nextDay, startOfDay } from "../../core/dates";
import type { CalEvent } from "../../core/types";
import type { Snapshot } from "../../assistant/engine";
import { useI18n } from "../../i18n";
import { useApp, useSession, useSyncState } from "../app-context";

/** "Exam, Tue, Jan 6, 9:00 AM" in the current language. */
export function describeEvent(e: Pick<CalEvent, "title" | "start" | "allDay">, locale: string): string {
  const when = e.allDay
    ? new Date(e.start).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })
    : new Date(e.start).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `${e.title}, ${when}`;
}

/** Live summary of the user's data, for the assistant and the notes page. Null while loading. */
export function useSnapshot(): Snapshot | null {
  const { db } = useApp();
  const { locale, t } = useI18n();
  const { session } = useSession();
  const sync = useSyncState();

  const raw = useLiveQuery(async () => {
    const now = Date.now();
    const today = startOfDay(now);
    const tomorrow = nextDay(today);
    const [notes, files, courses, events] = await Promise.all([
      db.notes.filter((n) => n.deletedAt === null).toArray(),
      db.files.filter((f) => f.deletedAt === null).count(),
      db.courses.filter((c) => c.deletedAt === null).count(),
      db.events.filter((e) => e.deletedAt === null && Math.max(e.end, e.start) >= now).toArray(),
    ]);
    events.sort((a, b) => a.start - b.start);
    return {
      notes: notes.length,
      pinned: notes.filter((n) => n.pinned).length,
      files,
      courses,
      todayEvents: events.filter((e) => e.start < tomorrow).length,
      next: events[0] ?? null,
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
    nextEvent: raw.next ? describeEvent(raw.next, locale) : null,
    signedIn: Boolean(session),
    syncStatus: t(`sync.${sync.status}`),
  };
}
