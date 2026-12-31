import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { nextDay } from "./dates";
import { parseIcs, toIcs } from "./ics";

const text = fc.string({ maxLength: 200 }).filter((s) => !s.includes("\r"));

describe("ics", () => {
  it("round-trips timed events with awkward text", () => {
    fc.assert(
      fc.property(
        fc.uuid(),
        text,
        text,
        fc.integer({ min: 0, max: 4_000_000_000 }),
        fc.integer({ min: 0, max: 100_000 }),
        (id, title, description, startSec, lenSec) => {
          const start = startSec * 1000;
          const end = start + lenSec * 1000;
          const [ev] = parseIcs(toIcs([{ id, title, description, start, end, allDay: false }]));
          expect(ev).toBeDefined();
          expect(ev!.uid).toBe(id);
          expect(ev!.title).toBe(title.trim() || "Untitled event");
          expect(ev!.description).toBe(description);
          expect([ev!.start, ev!.end, ev!.allDay]).toEqual([start, end, false]);
        },
      ),
    );
  });

  it("round-trips all-day events", () => {
    const start = new Date(2026, 2, 8).getTime(); // a DST-change week in many zones
    const end = nextDay(nextDay(start));
    const [ev] = parseIcs(toIcs([{ id: "a", title: "Trip", description: "", start, end, allDay: true }]));
    expect([ev!.start, ev!.end, ev!.allDay]).toEqual([start, end, true]);
  });

  it("folds long lines to 75 octets and unfolds them again", () => {
    const title = "ñ".repeat(120);
    const ics = toIcs([{ id: "a", title, description: "", start: 0, end: 1000, allDay: false }]);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(parseIcs(ics)[0]!.title).toBe(title);
  });

  it("round-trips repeat rules, with and without an end day", () => {
    const start = new Date(2026, 2, 2, 8).getTime();
    const until = new Date(2026, 5, 30).getTime();
    for (const repeat of ["daily", "weekly", "monthly", "yearly"] as const) {
      for (const repeatUntil of [null, until]) {
        const [ev] = parseIcs(toIcs([{ id: "a", title: "Class", description: "", start, end: start + 3_600_000, allDay: false, repeat, repeatUntil }]));
        expect([ev!.repeat, ev!.repeatUntil, ev!.unsupportedRepeat]).toEqual([repeat, repeatUntil, false]);
      }
    }
    const day = new Date(2026, 2, 2).getTime();
    const [allDay] = parseIcs(toIcs([{ id: "b", title: "Trip", description: "", start: day, end: nextDay(day), allDay: true, repeat: "weekly", repeatUntil: until }]));
    expect([allDay!.repeat, allDay!.repeatUntil]).toEqual(["weekly", until]);
  });

  it("imports a rule it cannot represent as a single event and says so", () => {
    const sample = ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "DTSTART:20260601T120000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE", "SUMMARY:Gym", "END:VEVENT", "END:VCALENDAR"].join("\n");
    const [ev] = parseIcs(sample);
    expect([ev!.repeat, ev!.unsupportedRepeat]).toEqual(["none", true]);
  });

  it("reads a file written by another app", () => {
    const sample = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "UID:x@example.com",
      "DTSTART:20260601T120000Z",
      "SUMMARY:Lunch\\, with team",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "SUMMARY:No date",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\n");
    const events = parseIcs(sample);
    expect(events).toHaveLength(1);
    expect(events[0]!.title).toBe("Lunch, with team");
    expect(events[0]!.start).toBe(Date.UTC(2026, 5, 1, 12));
    expect(events[0]!.end).toBe(events[0]!.start);
  });
});
