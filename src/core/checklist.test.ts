import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checklistProgress, toggleChecklistLine } from "./checklist";

const sample = ["# Plan", "- [ ] read", "- [x] write", "text", "  * [X] nested", "1. [ ] numbered", "- [] not an item", "-[ ] no space"].join("\n");

describe("checklist", () => {
  it("counts items and checked items", () => {
    expect(checklistProgress(sample)).toEqual({ done: 2, total: 4 });
    expect(checklistProgress("")).toEqual({ done: 0, total: 0 });
  });

  it("toggles one line and leaves the rest", () => {
    const out = toggleChecklistLine(sample, 2).split("\n");
    expect(out[1]).toBe("- [x] read");
    expect(out.filter((_, i) => i !== 1)).toEqual(sample.split("\n").filter((_, i) => i !== 1));
    expect(toggleChecklistLine(sample, 3).split("\n")[2]).toBe("- [ ] write");
    expect(toggleChecklistLine(sample, 5).split("\n")[4]).toBe("  * [ ] nested");
  });

  it("ignores lines that are not items", () => {
    expect(toggleChecklistLine(sample, 1)).toBe(sample);
    expect(toggleChecklistLine(sample, 7)).toBe(sample);
    expect(toggleChecklistLine(sample, 99)).toBe(sample);
  });

  it("ignores items inside code blocks", () => {
    const body = ["```", "- [ ] in code", "```", "- [ ] real"].join("\n");
    expect(checklistProgress(body)).toEqual({ done: 0, total: 1 });
    expect(toggleChecklistLine(body, 2)).toBe(body);
    expect(toggleChecklistLine(body, 4).split("\n")[3]).toBe("- [x] real");
  });

  it("toggling twice gives back the same text", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("- [ ] a", "- [x] b", "plain", "# h", "", "```"), { maxLength: 12 }), fc.integer({ min: 1, max: 14 }), (lines, n) => {
        const body = lines.join("\n");
        expect(toggleChecklistLine(toggleChecklistLine(body, n), n)).toBe(body);
      }),
    );
  });
});
