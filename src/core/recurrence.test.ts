import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { nextDay } from "./dates";
import { nextOccurrence, occurrenceAt, occurrencesInRange, occurrencesOnDay, type RepeatingEvent } from "./recurrence";
import type { Repeat } from "./types";

const H = 3_600_000;
const at = (y: number, m: number, d: number, h = 0) => new Date(y, m - 1, d, h).getTime();

const repeatKinds: Repeat[] = ["daily", "weekly", "monthly", "yearly"];

const eventArb = fc
  .record({
    start: fc.integer({ min: at(2020, 1, 1), max: at(2030, 12, 31) }),
    lengthH: fc.integer({ min: 0, max: 60 }),
    allDay: fc.boolean(),
    repeat: fc.constantFrom<Repeat>("none", ...repeatKinds),
  })
  .map(({ start, lengthH, allDay, repeat }): RepeatingEvent => {
    if (allDay) {
      const s = new Date(start);
      const day = new Date(s.getFullYear(), s.getMonth(), s.getDate()).getTime();
      return { start: day, end: nextDay(day), allDay, repeat };
    }
    return { start, end: start + lengthH * H, allDay, repeat };
  });

describe("occurrences", () => {
  it("a single event shows only on its own days", () => {
    const ev: RepeatingEvent = { start: at(2026, 3, 10, 9), end: at(2026, 3, 10, 10), allDay: false };
    expect(occurrencesInRange(ev, at(2026, 3, 10), at(2026, 3, 11))).toHaveLength(1);
    expect(occurrencesInRange(ev, at(2026, 3, 11), at(2026, 3, 12))).toHaveLength(0);
  });

  it("a weekly class appears once a week", () => {
    const ev: RepeatingEvent = { start: at(2026, 3, 2, 8), end: at(2026, 3, 2, 10), allDay: false, repeat: "weekly" };
    const march = occurrencesInRange(ev, at(2026, 3, 1), at(2026, 4, 1));
    expect(march.map((o) => new Date(o.start).getDate())).toEqual([2, 9, 16, 23, 30]);
    expect(march.every((o) => new Date(o.start).getHours() === 8)).toBe(true);
  });

  it("a monthly event on the 31st moves to the last day of short months", () => {
    const ev: RepeatingEvent = { start: at(2026, 1, 31, 12), end: at(2026, 1, 31, 13), allDay: false, repeat: "monthly" };
    const days = occurrencesInRange(ev, at(2026, 1, 1), at(2026, 6, 1)).map((o) => [new Date(o.start).getMonth() + 1, new Date(o.start).getDate()]);
    expect(days).toEqual([[1, 31], [2, 28], [3, 31], [4, 30], [5, 31]]);
  });

  it("a yearly event on Feb 29 falls on Feb 28 in other years", () => {
    const ev: RepeatingEvent = { start: at(2024, 2, 29, 9), end: at(2024, 2, 29, 10), allDay: false, repeat: "yearly" };
    const days = occurrencesInRange(ev, at(2024, 1, 1), at(2029, 1, 1)).map((o) => new Date(o.start).getDate());
    expect(days).toEqual([29, 28, 28, 28, 29]);
  });

  it("stops after the last day", () => {
    const ev: RepeatingEvent = { start: at(2026, 3, 2, 8), end: at(2026, 3, 2, 9), allDay: false, repeat: "daily", repeatUntil: at(2026, 3, 5) };
    expect(occurrencesInRange(ev, at(2026, 3, 1), at(2026, 4, 1))).toHaveLength(4);
  });

  it("an all-day event of several days repeats with the same length", () => {
    const start = at(2026, 3, 2);
    const ev: RepeatingEvent = { start, end: at(2026, 3, 5), allDay: true, repeat: "weekly" };
    const second = occurrenceAt(ev, 1);
    expect([new Date(second.start).getDate(), new Date(second.end).getDate()]).toEqual([9, 12]);
  });

  it("finds the next occurrence, and none after the series ends", () => {
    const ev: RepeatingEvent = { start: at(2026, 3, 2, 8), end: at(2026, 3, 2, 9), allDay: false, repeat: "weekly", repeatUntil: at(2026, 3, 16) };
    expect(new Date(nextOccurrence(ev, at(2026, 3, 3))!.start).getDate()).toBe(9);
    expect(nextOccurrence(ev, at(2026, 3, 17))).toBeNull();
  });

  it("onDay lists occurrences of several events in time order", () => {
    const a: RepeatingEvent = { start: at(2026, 3, 9, 15), end: at(2026, 3, 9, 16), allDay: false };
    const b: RepeatingEvent = { start: at(2026, 3, 2, 8), end: at(2026, 3, 2, 9), allDay: false, repeat: "weekly" };
    const list = occurrencesOnDay([a, b], at(2026, 3, 9));
    expect(list.map((o) => o.event)).toEqual([b, a]);
  });

  it("skipping ahead gives the same answer as walking from the start", () => {
    fc.assert(
      fc.property(eventArb, fc.integer({ min: at(2020, 1, 1), max: at(2032, 1, 1) }), fc.integer({ min: 1, max: 40 }), (ev, from, spanDays) => {
        const to = from + spanDays * 24 * H;
        const fast = occurrencesInRange(ev, from, to).map((o) => o.index);
        const slow: number[] = [];
        const count = ev.repeat === "none" || ev.repeat === undefined ? 1 : 6000;
        for (let i = 0; i < count; i++) {
          const o = occurrenceAt(ev, i);
          if (o.start < to && (Math.max(o.end, o.start) > from || o.start >= from)) slow.push(i);
        }
        expect(fast).toEqual(slow);
      }),
      { numRuns: 150 },
    );
  });

  it("occurrences never overlap each other's index order and never start before the event", () => {
    fc.assert(
      fc.property(eventArb, (ev) => {
        let prev = -Infinity;
        for (let i = 0; i < 30; i++) {
          const o = occurrenceAt(ev, i);
          expect(o.start).toBeGreaterThanOrEqual(prev);
          expect(o.start).toBeGreaterThanOrEqual(ev.start);
          prev = o.start;
        }
      }),
    );
  });
});
