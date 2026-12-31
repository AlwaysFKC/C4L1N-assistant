import type { Key } from "../i18n/en";

/** What the assistant knows about the app right now. Built from local data, no network. */
export interface Snapshot {
  /** Hour of the day, 0 to 23, used for the greeting. */
  hour: number;
  notes: number;
  pinned: number;
  files: number;
  courses: number;
  /** Events that overlap today and have not ended. */
  todayEvents: number;
  /** Tasks that are not done. */
  tasksOpen: number;
  /** Open tasks due today or overdue. */
  tasksToday: number;
  /** Already formatted for display, for example "Exam, Tue 9:00 AM". Null if nothing is coming up. */
  nextEvent: string | null;
  signedIn: boolean;
  /** Sync status label, already translated. */
  syncStatus: string;
}

export type Intent =
  | "greeting"
  | "today"
  | "next"
  | "summary"
  | "tasks"
  | "newNote"
  | "upload"
  | "calendar"
  | "sync"
  | "search"
  | "install"
  | "backup"
  | "thanks"
  | "help"
  | "unknown";

export interface Reply {
  key: Key;
  vars?: Record<string, string | number>;
  /** Optional shortcut to a page, shown as a button under the message. */
  link?: { to: string; label: Key };
}

/** Lower case, no accents, single spaces. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Words that point to each intent, in English and Spanish (without accents). */
const KEYWORDS: Record<Exclude<Intent, "unknown">, string[]> = {
  greeting: ["hi", "hello", "hey", "hola", "buenas", "buenos dias", "buenas tardes", "buenas noches", "good morning", "good evening"],
  today: ["today", "hoy", "agenda", "my day", "mi dia", "plan", "planned", "planeado"],
  next: ["next", "upcoming", "proximo", "siguiente", "when is", "cuando", "pronto", "soon"],
  summary: ["summary", "resumen", "how many", "cuantas", "cuantos", "stats", "status", "estado", "numbers", "numeros"],
  tasks: ["task", "tasks", "tarea", "tareas", "todo", "to do", "pending", "pendiente", "pendientes", "what do i have to do", "que me falta", "checklist", "deadline", "due"],
  newNote: ["note", "notes", "nota", "notas", "write", "escribir", "escribo", "create", "crear", "markdown", "pin", "fijar"],
  upload: ["upload", "file", "files", "archivo", "archivos", "subir", "document", "documento", "pdf", "attach", "adjuntar"],
  calendar: ["calendar", "calendario", "event", "events", "evento", "eventos", "date", "fecha", "ics", "exam", "examen"],
  sync: ["sync", "sincronizar", "sincroniza", "sincronizacion", "phone", "celular", "telefono", "pc", "account", "cuenta", "login", "sign in", "iniciar sesion"],
  search: ["search", "find", "buscar", "busca", "encontrar", "where is", "donde"],
  install: ["install", "instalar", "app", "android", "windows", "home screen", "pantalla de inicio"],
  backup: ["backup", "respaldo", "copia", "export", "exportar", "restore", "restaurar", "save all", "guardar todo"],
  thanks: ["thanks", "thank you", "gracias", "thx", "ty"],
  help: ["help", "ayuda", "what can you do", "que puedes", "que sabes", "options", "opciones", "menu"],
};

/** Order matters when two intents score the same: the first one listed wins. */
const ORDER: Exclude<Intent, "unknown">[] = [
  "today",
  "next",
  "summary",
  "tasks",
  "calendar",
  "upload",
  "sync",
  "backup",
  "install",
  "search",
  "newNote",
  "thanks",
  "help",
  "greeting",
];

function scoreOf(padded: string, words: string[]): number {
  let score = 0;
  for (const w of words) {
    if (padded.includes(` ${w} `)) score += w.includes(" ") ? 2 : 1;
  }
  return score;
}

/** Picks the intent whose keywords appear most in the text. */
export function detectIntent(text: string): Intent {
  const padded = ` ${normalize(text)} `;
  if (padded.trim() === "") return "unknown";
  let best: Intent = "unknown";
  let bestScore = 0;
  for (const intent of ORDER) {
    const s = scoreOf(padded, KEYWORDS[intent]);
    if (s > bestScore) {
      best = intent;
      bestScore = s;
    }
  }
  return best;
}

export function greetingKey(hour: number): Key {
  if (hour < 12) return "assistant.morning";
  if (hour < 19) return "assistant.afternoon";
  return "assistant.evening";
}

/**
 * Chooses the reply for an intent. `turn` rotates between variants of the same reply, so
 * asking twice does not give the identical sentence.
 */
export function reply(intent: Intent, s: Snapshot, turn = 0): Reply {
  const pick = <T,>(options: T[]): T => options[turn % options.length]!;
  switch (intent) {
    case "greeting":
      return pick<Reply>([
        { key: "assistant.greet1", vars: { notes: s.notes, files: s.files, today: s.todayEvents, tasksToday: s.tasksToday } },
        { key: "assistant.greet2" },
      ]);
    case "today":
      if (s.todayEvents === 0) return { key: "assistant.todayNone", link: { to: "/calendar", label: "assistant.openCalendar" } };
      return {
        key: s.todayEvents === 1 ? "assistant.todayOne" : "assistant.todayMany",
        vars: { n: s.todayEvents, next: s.nextEvent ?? "" },
        link: { to: "/calendar", label: "assistant.openCalendar" },
      };
    case "next":
      return s.nextEvent
        ? { key: "assistant.next", vars: { next: s.nextEvent }, link: { to: "/calendar", label: "assistant.openCalendar" } }
        : { key: "assistant.nextNone", link: { to: "/calendar", label: "assistant.openCalendar" } };
    case "summary":
      return { key: "assistant.summary", vars: { notes: s.notes, pinned: s.pinned, files: s.files, courses: s.courses, tasks: s.tasksOpen } };
    case "tasks":
      return s.tasksOpen === 0
        ? { key: "assistant.tasksNone", link: { to: "/tasks", label: "assistant.openTasks" } }
        : { key: "assistant.tasksSome", vars: { open: s.tasksOpen, today: s.tasksToday }, link: { to: "/tasks", label: "assistant.openTasks" } };
    case "newNote":
      return { key: "assistant.newNote", link: { to: "/notes", label: "assistant.openNotes" } };
    case "upload":
      return { key: "assistant.upload", link: { to: "/files", label: "assistant.openFiles" } };
    case "calendar":
      return { key: "assistant.calendar", link: { to: "/calendar", label: "assistant.openCalendar" } };
    case "sync":
      return s.signedIn
        ? { key: "assistant.syncOn", vars: { status: s.syncStatus } }
        : { key: "assistant.syncOff", link: { to: "/settings", label: "assistant.openSettings" } };
    case "search":
      return { key: "assistant.search" };
    case "install":
      return { key: "assistant.install" };
    case "backup":
      return { key: "assistant.backup", link: { to: "/settings", label: "assistant.openSettings" } };
    case "thanks":
      return pick<Reply>([{ key: "assistant.thanks1" }, { key: "assistant.thanks2" }]);
    case "help":
      return { key: "assistant.help" };
    case "unknown":
      return { key: "assistant.unknown" };
  }
}

/** The shortcut buttons under the chat. Each one asks for an intent. */
export const SHORTCUTS: { intent: Intent; label: Key }[] = [
  { intent: "today", label: "assistant.q.today" },
  { intent: "tasks", label: "assistant.q.tasks" },
  { intent: "summary", label: "assistant.q.summary" },
  { intent: "newNote", label: "assistant.q.newNote" },
  { intent: "upload", label: "assistant.q.upload" },
  { intent: "sync", label: "assistant.q.sync" },
  { intent: "backup", label: "assistant.q.backup" },
  { intent: "install", label: "assistant.q.install" },
];
