import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { en } from "../i18n/en";
import { es } from "../i18n/es";
import { detectIntent, greetingKey, normalize, reply, SHORTCUTS, type Intent, type Snapshot } from "./engine";

const snap: Snapshot = {
  hour: 10,
  notes: 6,
  pinned: 3,
  files: 2,
  courses: 4,
  todayEvents: 0,
  tasksOpen: 0,
  tasksToday: 0,
  nextEvent: null,
  signedIn: false,
  syncStatus: "Synced",
};

const ALL: Intent[] = ["greeting", "today", "next", "summary", "tasks", "newNote", "upload", "calendar", "sync", "search", "install", "backup", "thanks", "help", "unknown"];

describe("detectIntent", () => {
  const cases: [string, Intent][] = [
    ["hello", "greeting"],
    ["Hola!", "greeting"],
    ["what's today?", "today"],
    ["¿Qué hay hoy?", "today"],
    ["when is my next event", "next"],
    ["cuál es mi próximo evento", "next"],
    ["how many notes do I have", "summary"],
    ["what are my tasks", "tasks"],
    ["qué tareas tengo pendientes", "tasks"],
    ["cuántas notas tengo", "summary"],
    ["how do I write a note", "newNote"],
    ["cómo subo un archivo", "upload"],
    ["upload files", "upload"],
    ["add an exam to the calendar", "calendar"],
    ["sincronizar con el celular", "sync"],
    ["how do I search", "search"],
    ["instalar la app en android", "install"],
    ["hacer un respaldo", "backup"],
    ["gracias", "thanks"],
    ["what can you do", "help"],
    ["asdf qwerty", "unknown"],
    ["", "unknown"],
  ];
  for (const [text, intent] of cases) {
    it(`"${text}" -> ${intent}`, () => expect(detectIntent(text)).toBe(intent));
  }

  it("never throws and always returns a known intent", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (text) => {
        expect(ALL).toContain(detectIntent(text));
      }),
    );
  });

  it("ignores accents and case", () => {
    expect(detectIntent("SINCRONIZACIÓN")).toBe(detectIntent("sincronizacion"));
  });
});

describe("normalize", () => {
  it("is idempotent", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (s) => {
        expect(normalize(normalize(s))).toBe(normalize(s));
      }),
    );
  });
});

describe("reply", () => {
  it("every reply uses keys that exist in both languages, with all placeholders filled", () => {
    const withEvents: Snapshot = { ...snap, todayEvents: 2, tasksOpen: 5, tasksToday: 2, nextEvent: "Exam, Tue 9:00", signedIn: true };
    for (const s of [snap, withEvents]) {
      for (const intent of ALL) {
        for (const turn of [0, 1, 2]) {
          const r = reply(intent, s, turn);
          for (const dict of [en, es] as Record<string, string>[]) {
            expect(dict[r.key], r.key).toBeDefined();
            const needed = [...dict[r.key]!.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).filter((k) => k !== "greeting");
            for (const name of needed) expect(r.vars, `${r.key} needs {${name}}`).toHaveProperty(name);
          }
          if (r.link) {
            expect(en[r.link.label]).toBeDefined();
            expect(r.link.to.startsWith("/")).toBe(true);
          }
        }
      }
    }
  });

  it("rotates between variants of the same reply", () => {
    expect(reply("thanks", snap, 0).key).not.toBe(reply("thanks", snap, 1).key);
  });

  it("answers differently when there are events today", () => {
    expect(reply("today", snap).key).toBe("assistant.todayNone");
    expect(reply("today", { ...snap, todayEvents: 1, nextEvent: "x" }).key).toBe("assistant.todayOne");
    expect(reply("today", { ...snap, todayEvents: 3, nextEvent: "x" }).key).toBe("assistant.todayMany");
  });

  it("answers about tasks differently with and without open ones", () => {
    expect(reply("tasks", snap).key).toBe("assistant.tasksNone");
    expect(reply("tasks", { ...snap, tasksOpen: 3, tasksToday: 1 }).key).toBe("assistant.tasksSome");
  });

  it("depends on the sign-in state for sync", () => {
    expect(reply("sync", snap).key).toBe("assistant.syncOff");
    expect(reply("sync", { ...snap, signedIn: true }).key).toBe("assistant.syncOn");
  });
});

describe("shortcuts and greeting", () => {
  it("each shortcut label exists and leads to a real answer", () => {
    for (const s of SHORTCUTS) {
      expect(en[s.label]).toBeDefined();
      expect(reply(s.intent, snap).key).not.toBe("assistant.unknown");
    }
  });

  it("greets by time of day", () => {
    expect(greetingKey(8)).toBe("assistant.morning");
    expect(greetingKey(15)).toBe("assistant.afternoon");
    expect(greetingKey(22)).toBe("assistant.evening");
  });
});
