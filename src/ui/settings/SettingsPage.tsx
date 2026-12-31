import { useLiveQuery } from "dexie-react-hooks";
import { useRef, useState } from "react";
import { exportBackup, importBackup, parseBackup } from "../../core/backup";
import { LOCALES, useI18n, useT } from "../../i18n";
import { useApp, useSession, useSyncState } from "../app-context";
import { useCourses } from "../hooks";

const COLORS = ["#4fa3ad", "#e2644f", "#d9c7a8", "#8fb0ad", "#e5a69a", "#6b8cb5", "#c9a24c"];

function Account() {
  const { supabase } = useApp();
  const t = useT();
  const { session, ready } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!supabase) {
    return (
      <section className="card">
        <h2>{t("settings.syncOffTitle")}</h2>
        <p>{t("settings.syncOff")}</p>
      </section>
    );
  }
  if (!ready) return <section className="card">{t("common.loading")}</section>;

  const run = async (kind: "in" | "up") => {
    setBusy(true);
    setMessage(null);
    const res =
      kind === "in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (res.error) setMessage(res.error.message);
    else if (kind === "up" && !res.data.session) setMessage(t("settings.confirmEmail"));
  };

  if (session) {
    return (
      <section className="card">
        <h2>{t("settings.account")}</h2>
        <p>{t("settings.signedInAs", { email: session.user.email ?? "" })}</p>
        <button onClick={() => void supabase.auth.signOut()}>{t("settings.signOut")}</button>
      </section>
    );
  }

  return (
    <section className="card">
      <h2>{t("settings.signInTitle")}</h2>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void run("in");
        }}
      >
        <label>
          {t("settings.email")}
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          {t("settings.password")}
          <input
            type="password"
            autoComplete="current-password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {message && <p className="error">{message}</p>}
        <div className="dialog-bar">
          <button type="submit" className="primary" disabled={busy}>
            {t("settings.signIn")}
          </button>
          <button type="button" disabled={busy || !email || password.length < 8} onClick={() => void run("up")}>
            {t("settings.createAccount")}
          </button>
        </div>
      </form>
    </section>
  );
}

function SyncStatus() {
  const { engine } = useApp();
  const s = useSyncState();
  const t = useT();
  const { locale } = useI18n();
  if (s.status === "local-only") return null;
  return (
    <section className="card">
      <h2>{t("settings.syncStatus")}</h2>
      <p>
        {s.status === "error" ? <span className="error">{s.error}</span> : t(`sync.${s.status}`)}
        {s.lastSyncAt ? ` · ${t("settings.lastSync", { time: new Date(s.lastSyncAt).toLocaleTimeString(locale) })}` : ""}
      </p>
      <button onClick={() => void engine.syncNow()} disabled={s.status === "syncing"}>
        {t("settings.syncNow")}
      </button>
    </section>
  );
}

function Courses() {
  const { store } = useApp();
  const t = useT();
  const courses = useCourses();
  const [name, setName] = useState("");
  return (
    <section className="card">
      <h2>{t("settings.courses")}</h2>
      <ul className="list">
        {courses.map((c) => (
          <li key={c.id} className="file-row">
            <input
              type="color"
              aria-label={t("settings.courseColor", { name: c.name })}
              value={c.color}
              onChange={(e) => void store.update("courses", c.id, { color: e.target.value })}
            />
            <input
              className="grow"
              aria-label={t("settings.courseName")}
              defaultValue={c.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && void store.update("courses", c.id, { name: e.target.value.trim() })}
            />
            <button className="danger" onClick={() => confirm(t("settings.confirmDeleteCourse", { name: c.name })) && void store.remove("courses", c.id)}>
              {t("common.delete")}
            </button>
          </li>
        ))}
        {courses.length === 0 && <li className="empty">{t("settings.noCourses")}</li>}
      </ul>
      <form
        className="toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          const n = name.trim();
          if (!n) return;
          void store.create("courses", { name: n, color: COLORS[courses.length % COLORS.length]! });
          setName("");
        }}
      >
        <input className="grow" placeholder={t("settings.newCourse")} value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="primary">
          {t("common.add")}
        </button>
      </form>
    </section>
  );
}

function Backup() {
  const { db } = useApp();
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  const save = async () => {
    const backup = await exportBackup(db);
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `c4l1n-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const restore = async (file: File) => {
    try {
      const changed = await importBackup(db, parseBackup(JSON.parse(await file.text())));
      setMessage(t("settings.restored", { n: changed }));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="card">
      <h2>{t("settings.backup")}</h2>
      <p>{t("settings.backupHelp")}</p>
      <div className="dialog-bar">
        <button onClick={() => void save()}>{t("settings.exportBackup")}</button>
        <button onClick={() => input.current?.click()}>{t("settings.restoreBackup")}</button>
        <input
          ref={input}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void restore(f);
            e.target.value = "";
          }}
        />
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}

const TRASH_DAYS = 30;

/** Deleted notes, events and tasks from the last 30 days, with a Restore button. */
function Trash() {
  const { db, store } = useApp();
  const t = useT();
  const { locale } = useI18n();
  const items = useLiveQuery(
    async () => {
      const since = Date.now() - TRASH_DAYS * 86_400_000;
      const recent = <T extends { deletedAt: number | null }>(r: T) => r.deletedAt !== null && r.deletedAt >= since;
      const [notes, events, tasks] = await Promise.all([
        db.notes.filter(recent).toArray(),
        db.events.filter(recent).toArray(),
        db.tasks.filter(recent).toArray(),
      ]);
      return [
        ...notes.map((r) => ({ table: "notes" as const, id: r.id, title: r.title, at: r.deletedAt! })),
        ...events.map((r) => ({ table: "events" as const, id: r.id, title: r.title, at: r.deletedAt! })),
        ...tasks.map((r) => ({ table: "tasks" as const, id: r.id, title: r.title, at: r.deletedAt! })),
      ].sort((a, b) => b.at - a.at);
    },
    [db],
    [],
  );
  return (
    <section className="card">
      <h2>{t("trash.title")}</h2>
      <p>{t("trash.help")}</p>
      <ul className="list">
        {items.map((i) => (
          <li key={`${i.table}-${i.id}`} className="file-row">
            <div className="row">
              <strong className="truncate">{i.title || t("notes.untitled")}</strong>
              <small>
                {t(`trash.kind.${i.table}`)} · {t("trash.deleted", { date: new Date(i.at).toLocaleDateString(locale) })}
              </small>
            </div>
            <button onClick={() => void store.restore(i.table, i.id)}>{t("trash.restore")}</button>
          </li>
        ))}
        {items.length === 0 && <li className="empty">{t("trash.empty")}</li>}
      </ul>
    </section>
  );
}

function Language() {
  const { locale, setLocale, t } = useI18n();
  return (
    <section className="card">
      <h2>{t("settings.language")}</h2>
      <select aria-label={t("settings.language")} value={locale} onChange={(e) => setLocale(e.target.value as typeof locale)}>
        {LOCALES.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </section>
  );
}

export function SettingsPage() {
  return (
    <div className="page settings">
      <Language />
      <Account />
      <SyncStatus />
      <Courses />
      <Backup />
      <Trash />
    </div>
  );
}
