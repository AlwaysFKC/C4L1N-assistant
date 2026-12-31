import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { eventOnDay, fromDateInput, fromLocalInput, monthGrid, nextDay, startOfDay, toDateInput, toLocalInput } from "./dates";

describe("monthGrid", () => {
  it("always has 42 consecutive days starting on a Monday and containing the month", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1971, max: 2100 }), fc.integer({ min: 0, max: 11 }), (y, m) => {
        const grid = monthGrid(y, m);
        expect(grid).toHaveLength(42);
        expect(new Date(grid[0]!).getDay()).toBe(1);
        for (let i = 1; i < grid.length; i++) expect(grid[i]).toBe(nextDay(grid[i - 1]!));
        const firstOfMonth = new Date(y, m, 1).getTime();
        const lastOfMonth = new Date(y, m + 1, 0).getTime();
        expect(grid).toContain(firstOfMonth);
        expect(grid).toContain(lastOfMonth);
      }),
    );
  });
});

describe("eventOnDay", () => {
  const day = new Date(2026, 5, 10).getTime();

  it("matches events inside the day", () => {
    expect(eventOnDay({ start: day + 3600_000, end: day + 7200_000 }, day)).toBe(true);
  });

  it("matches an event spanning several days on each of them", () => {
    const ev = { start: day - 86_400_000, end: day + 86_400_000 };
    expect(eventOnDay(ev, day)).toBe(true);
  });

  it("does not match the day before or after", () => {
    const ev = { start: day + 3600_000, end: day + 7200_000 };
    expect(eventOnDay(ev, startOfDay(day - 1))).toBe(false);
    expect(eventOnDay(ev, nextDay(day))).toBe(false);
  });

  it("does not match an event that ends exactly at midnight on the next day", () => {
    const ev = { start: day, end: nextDay(day) };
    expect(eventOnDay(ev, nextDay(day))).toBe(false);
  });
});

describe("input conversion", () => {
  it("round-trips datetime-local values to the minute", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 4_000_000_000_000 }), (ms) => {
        const minute = Math.floor(ms / 60_000) * 60_000;
        expect(fromLocalInput(toLocalInput(minute))).toBe(minute);
      }),
    );
  });

  it("round-trips date values", () => {
    const day = new Date(2026, 11, 5).getTime();
    expect(fromDateInput(toDateInput(day))).toBe(day);
  });
});
