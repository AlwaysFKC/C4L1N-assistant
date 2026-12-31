import type { CalEvent } from "./types";

const DAY_MS = 86_400_000;

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** First instant of the following day. Built from the calendar date, so it is right across DST changes. */
export function nextDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/**
 * The 42 days (6 weeks, Monday first) shown in a month grid.
 * `month` is 0-based like Date.
 */
export function monthGrid(year: number, month: number): number[] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  // Built from the calendar date each time, so a day with no midnight (a DST change) stays correct.
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i).getTime());
}

/** True if the event overlaps the day that starts at `dayStart`. */
export function eventOnDay(ev: Pick<CalEvent, "start" | "end">, dayStart: number): boolean {
  const dayEnd = nextDay(dayStart);
  const end = Math.max(ev.end, ev.start);
  return ev.start < dayEnd && (end > dayStart || ev.start >= dayStart);
}

export function eventsOnDay<T extends Pick<CalEvent, "start" | "end">>(events: T[], dayStart: number): T[] {
  return events.filter((e) => eventOnDay(e, dayStart)).sort((a, b) => a.start - b.start);
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(ms: number): string {
  const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

export function fromLocalInput(value: string): number {
  return new Date(value).getTime();
}

/** Value for <input type="date"> in local time. */
export function toDateInput(ms: number): string {
  return toLocalInput(ms).slice(0, 10);
}

export function fromDateInput(value: string): number {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime();
}

export { DAY_MS };
