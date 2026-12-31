import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { CalEvent } from "../core/types";
import { fromWire, toWire } from "./supabase";

describe("wire format", () => {
  it("maps camelCase fields to snake_case columns", () => {
    expect(toWire({ allDay: true, courseId: "c", deletedAt: null })).toEqual({
      all_day: true,
      course_id: "c",
      deleted_at: null,
    });
  });

  it("drops server-only columns when reading", () => {
    const row = fromWire<{ id: string }>({ id: "1", user_id: "u", server_updated_at: "t" });
    expect(row).toEqual({ id: "1" });
  });

  it("round-trips an event", () => {
    fc.assert(
      fc.property(
        fc.record({
          id: fc.uuid(),
          updatedAt: fc.integer({ min: 0 }),
          deletedAt: fc.option(fc.integer({ min: 0 }), { nil: null }),
          deviceId: fc.string(),
          title: fc.string(),
          description: fc.string(),
          start: fc.integer({ min: 0 }),
          end: fc.integer({ min: 0 }),
          allDay: fc.boolean(),
          courseId: fc.option(fc.uuid(), { nil: null }),
          noteId: fc.option(fc.uuid(), { nil: null }),
        }),
        (ev: CalEvent) => {
          expect(fromWire<CalEvent>(toWire(ev))).toEqual(ev);
        },
      ),
    );
  });
});
