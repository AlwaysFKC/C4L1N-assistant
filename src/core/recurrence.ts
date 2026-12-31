import { DAY_MS, startOfDay } from "./dates";
import type { CalEvent, Repeat } from "./types";

export type RepeatingEvent = Pick<CalEvent, "start" | "end" | "allDay"> & {
  repeat?: Repeat;
  repeatUntil?: number | null;
};

export interface Occurrence<T extends RepeatingEvent = RepeatingEvent> {
  event: T;
  /** Position in the series: 0 is the event itself. */
  index: number;
  start: number;
  end: number;
}

/** Longest series we will walk through for one event, as a safety limit. */
const MAX_STEPS = 6000;

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** Start of occurrence `i`, keeping the local time of day. Day 31 in a short month becomes its last day. */
function startOf(ev: RepeatingEvent, i: number): number {
  const repeat = ev.repeat ?? "none";
  const d = new Date(ev.start);
  const [y, m, day, h, mi, s, ms] = [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()];
  switch (repeat) {
    case "none":
      return ev.start;
    case "daily":
      return new Date(y, m, day + i, h, mi, s, ms).getTime();
    case "weekly":
      return new Date(y, m, day + 7 * i, h, mi, s, ms).getTime();
    case "monthly": {
      const first = new Date(y, m + i, 1);
      const dd = Math.min(day, daysInMonth(first.getFullYear(), first.getMonth()));
      return new Date(first.getFullYear(), first.getMonth(), dd, h, mi, s, ms).getTime();
    }
    case "yearly": {
      const dd = Math.min(day, daysInMonth(y + i, m));
      return new Date(y + i, m, dd, h, mi, s, ms).getTime();
    }
  }
}

/** The i-th occurrence of an event, with the same length as the original. */
export function occurrenceAt<T extends RepeatingEvent>(ev: T, i: number): Occurrence<T> {
  const start = startOf(ev, i);
  let end: number;
  if (ev.allDay) {
    const days = Math.max(1, Math.round((ev.end - ev.start) / DAY_MS));
    const d = new Date(start);
    end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
  } else {
    end = start + (ev.end - ev.start);
  }
  return { event: ev, index: i, start, end };
}

/** A safe first index to look at, so we do not walk a long series from its beginning. */
function firstIndexFor(ev: RepeatingEvent, from: number): number {
  const repeat = ev.repeat ?? "none";
  const length = Math.max(0, ev.end - ev.start);
  const gap = from - ev.start - length;
  if (gap <= 0) return 0;
  switch (repeat) {
    case "none":
      return 0;
    case "daily":
      return Math.max(0, Math.floor(gap / DAY_MS) - 2);
    case "weekly":
      return Math.max(0, Math.floor(gap / (7 * DAY_MS)) - 2);
    case "monthly":
      return Math.max(0, Math.floor(gap / (31 * DAY_MS)) - 2);
    case "yearly":
      return Math.max(0, Math.floor(gap / (366 * DAY_MS)) - 2);
  }
}

const overlaps = (o: { start: number; end: number }, from: number, to: number) =>
  o.start < to && (Math.max(o.end, o.start) > from || o.start >= from);

/** Every occurrence that overlaps the time range [from, to). */
export function occurrencesInRange<T extends RepeatingEvent>(ev: T, from: number, to: number): Occurrence<T>[] {
  const repeat = ev.repeat ?? "none";
  if (repeat === "none") {
    const o = occurrenceAt(ev, 0);
    return overlaps(o, from, to) ? [o] : [];
  }
  const out: Occurrence<T>[] = [];
  const until = ev.repeatUntil ?? null;
  const first = firstIndexFor(ev, from);
  for (let i = first; i < first + MAX_STEPS; i++) {
    const o = occurrenceAt(ev, i);
    if (o.start >= to) break;
    if (until !== null && startOfDay(o.start) > until) break;
    if (overlaps(o, from, to)) out.push(o);
  }
  return out;
}

/** Occurrences of many events that fall on the day starting at `dayStart`, earliest first. */
export function occurrencesOnDay<T extends RepeatingEvent>(events: T[], dayStart: number): Occurrence<T>[] {
  const dayEnd = new Date(new Date(dayStart).getFullYear(), new Date(dayStart).getMonth(), new Date(dayStart).getDate() + 1).getTime();
  return events.flatMap((e) => occurrencesInRange(e, dayStart, dayEnd)).sort((a, b) => a.start - b.start);
}

/** The first occurrence that has not ended by `now`, or null. Used for "next event". */
export function nextOccurrence<T extends RepeatingEvent>(ev: T, now: number): Occurrence<T> | null {
  const repeat = ev.repeat ?? "none";
  if (repeat === "none") {
    const o = occurrenceAt(ev, 0);
    return Math.max(o.end, o.start) >= now ? o : null;
  }
  const until = ev.repeatUntil ?? null;
  const first = firstIndexFor(ev, now);
  for (let i = first; i < first + MAX_STEPS; i++) {
    const o = occurrenceAt(ev, i);
    if (until !== null && startOfDay(o.start) > until) return null;
    if (Math.max(o.end, o.start) >= now) return o;
  }
  return null;
}
