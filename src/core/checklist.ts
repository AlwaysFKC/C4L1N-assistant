/** A Markdown checklist item: "- [ ] text" or "- [x] text" (also * and + bullets, and "1." numbers). */
const ITEM = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](\s|$)/;
const FENCE = /^\s*(```|~~~)/;

/** Calls `visit` for each checklist line, skipping fenced code blocks. Lines are 0-based. */
function eachItem(lines: string[], visit: (index: number, checked: boolean) => void): void {
  let inFence = false;
  lines.forEach((line, i) => {
    if (FENCE.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    const m = ITEM.exec(line);
    if (m) visit(i, m[2] !== " ");
  });
}

/** How many checklist items a note has, and how many are checked. */
export function checklistProgress(body: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  eachItem(body.split("\n"), (_i, checked) => {
    total++;
    if (checked) done++;
  });
  return { done, total };
}

/** Flips the checklist item on the given 1-based line. Other lines, or a line that is not an item, are left alone. */
export function toggleChecklistLine(body: string, line: number): string {
  const lines = body.split("\n");
  eachItem(lines, (i, checked) => {
    if (i !== line - 1) return;
    lines[i] = lines[i]!.replace(ITEM, (_m, lead: string, _mark: string, tail: string) => `${lead}[${checked ? " " : "x"}]${tail}`);
  });
  return lines.join("\n");
}
