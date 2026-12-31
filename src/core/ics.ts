import { nextDay, startOfDay } from "./dates";
import type { CalEvent, Repeat } from "./types";

/** The fields of an event that an .ics file can carry. */
export interface IcsEvent {
  uid: string;
  title: string;
  description: string;
  start: number;
  end: number;
  allDay: boolean;
  repeat: Repeat;
  /** Last day of a repeating event (start of that day), or null. */
  repeatUntil: number | null;
  /** True when the file had a repeat rule that C4L1N cannot represent, so it was imported as a single event. */
  unsupportedRepeat: boolean;
}

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function formatUtc(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getUTCFullYear(), 4)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getFullYear(), 4)}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
}

function escapeText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function unescapeText(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\" && i + 1 < s.length) {
      const n = s[++i]!;
      out += n === "n" || n === "N" ? "\n" : n;
    } else out += c;
  }
  return out;
}

/** Folds a line at 75 octets, as RFC 5545 requires, without splitting a character. */
function fold(line: string): string[] {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > limit) {
      out.push(cur);
      cur = " ";
      bytes = 1;
      limit = 75;
    }
    cur += ch;
    bytes += n;
  }
  out.push(cur);
  return out;
}

const FREQ: Record<Exclude<Repeat, "none">, string> = { daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY" };

export function toIcs(
  events: (Pick<CalEvent, "id" | "title" | "description" | "start" | "end" | "allDay"> & { repeat?: Repeat; repeatUntil?: number | null })[],
  now = Date.now(),
): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//C4L1N//Calendar//EN", "CALSCALE:GREGORIAN"];
  for (const e of events) {
    lines.push("BEGIN:VEVENT", `UID:${e.id}`, `DTSTAMP:${formatUtc(now)}`);
    if (e.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${formatDate(e.start)}`, `DTEND;VALUE=DATE:${formatDate(e.end)}`);
    } else {
      lines.push(`DTSTART:${formatUtc(e.start)}`, `DTEND:${formatUtc(e.end)}`);
    }
    if (e.repeat && e.repeat !== "none") {
      let rule = `RRULE:FREQ=${FREQ[e.repeat]}`;
      if (e.repeatUntil != null) rule += e.allDay ? `;UNTIL=${formatDate(e.repeatUntil)}` : `;UNTIL=${formatUtc(nextDay(e.repeatUntil) - 1000)}`;
      lines.push(rule);
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`);
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.flatMap(fold).join("\r\n") + "\r\n";
}

function unfold(text: string): string[] {
  const raw = text.split(/\r?\n/);
  const out: string[] = [];
  for (const line of raw) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length > 0) out[out.length - 1] += line.slice(1);
    else out.push(line);
  }
  return out;
}

/** Parses DATE, floating date-time or UTC date-time values. Returns ms and whether it was a DATE. */
function parseValue(value: string): { ms: number; dateOnly: boolean } | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (h === undefined) return { ms: new Date(Number(y), Number(mo) - 1, Number(d)).getTime(), dateOnly: true };
  const args = [Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0)] as const;
  const ms = z ? Date.UTC(...args) : new Date(...args).getTime();
  return { ms, dateOnly: false };
}

/**
 * Reads the events of an .ics file. Events without a usable start date are skipped.
 * Time zones given with TZID are read as local time, and recurrence rules are ignored.
 */
export function parseIcs(text: string): IcsEvent[] {
  const events: IcsEvent[] = [];
  let cur: Record<string, { params: string; value: string }> | null = null;
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") cur = {};
    else if (line === "END:VEVENT" && cur) {
      const ev = build(cur);
      if (ev) events.push(ev);
      cur = null;
    } else if (cur) {
      const colon = line.indexOf(":");
      if (colon < 0) continue;
      const head = line.slice(0, colon);
      const semi = head.indexOf(";");
      const name = (semi < 0 ? head : head.slice(0, semi)).toUpperCase();
      cur[name] = { params: semi < 0 ? "" : head.slice(semi + 1).toUpperCase(), value: line.slice(colon + 1) };
    }
  }
  return events;
}

function build(f: Record<string, { params: string; value: string }>): IcsEvent | null {
  const startField = f["DTSTART"];
  if (!startField) return null;
  const start = parseValue(startField.value);
  if (!start) return null;
  const allDay = start.dateOnly || startField.params.includes("VALUE=DATE");
  let end = start.ms;
  const endField = f["DTEND"];
  if (endField) {
    const e = parseValue(endField.value);
    if (e) end = e.ms;
  } else if (allDay) {
    const d = new Date(start.ms);
    d.setDate(d.getDate() + 1);
    end = d.getTime();
  }
  if (end < start.ms) end = start.ms;
  const rule = parseRule(f["RRULE"]?.value);
  return {
    uid: f["UID"]?.value ?? "",
    title: unescapeText(f["SUMMARY"]?.value ?? "").trim() || "Untitled event",
    description: unescapeText(f["DESCRIPTION"]?.value ?? ""),
    start: start.ms,
    end,
    allDay,
    repeat: rule.repeat,
    repeatUntil: rule.until,
    unsupportedRepeat: rule.unsupported,
  };
}

/** Reads a simple repeat rule: FREQ with an optional UNTIL. Anything else is reported as unsupported. */
function parseRule(value: string | undefined): { repeat: Repeat; until: number | null; unsupported: boolean } {
  if (!value) return { repeat: "none", until: null, unsupported: false };
  const parts = Object.fromEntries(
    value.split(";").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).toUpperCase(), p.slice(i + 1)];
    }),
  ) as Record<string, string>;
  const freq = ({ DAILY: "daily", WEEKLY: "weekly", MONTHLY: "monthly", YEARLY: "yearly" } as Record<string, Repeat>)[parts["FREQ"] ?? ""];
  const extra = Object.keys(parts).filter((k) => !["FREQ", "UNTIL", "WKST"].includes(k) && !(k === "INTERVAL" && parts[k] === "1"));
  if (!freq || extra.length > 0) return { repeat: "none", until: null, unsupported: true };
  let until: number | null = null;
  if (parts["UNTIL"]) {
    const v = parseValue(parts["UNTIL"]);
    if (v) until = startOfDay(v.ms);
  }
  return { repeat: freq, until, unsupported: false };
}
