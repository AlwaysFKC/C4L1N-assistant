import { useRef, useState } from "react";
import { exportBackup, importBackup, parseBackup } from "../../core/backup";
import { useApp, useSession, useSyncState } from "../app-context";
import { useCourses } from "../hooks";

const COLORS = ["#38bdf8", "#34d399", "#fbbf24", "#f87171", "#a78bfa", "#f472b6", "#fb923c"];

function Account() {
  const { supabase } = useApp();
  const { session, ready } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!supabase) {
    return (
      <section className="card">
        <h2>Sync</h2>
        <p>
          Sync is not set up. The app works fully on this device. To sync with your other devices, follow{" "}
          <code>docs/supabase-setup.md</code>.
        </p>
      </section>
    );
  }
  if (!ready) return <section className="card">Loading…</section>;

  const run = async (kind: "in" | "up") => {
    setBusy(true);
    setMessage(null);
    const res =
      kind === "in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    setBusy(false);
    if (res.error) setMessage(res.error.message);
    else if (kind === "up" && !res.data.session) setMessage("Check your email to confirm the account, then sign in.");
  };

  if (session) {
    return (
      <section className="card">
        <h2>Account</h2>
        <p>
          Signed in as <strong>{session.user.email}</strong>
        </p>
        <button onClick={() => void supabase.auth.signOut()}>Sign out</button>
      </section>
    );
  }

  return (
    <section className="card">
      <h2>Sign in to sync</h2>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void run("in");
        }}
      >
        <label>
          Email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Password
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
            Sign in
          </button>
          <button type="button" disabled={busy || !email || password.length < 8} onClick={() => void run("up")}>
            Create account
          </button>
        </div>
      </form>
    </section>
  );
}

function SyncStatus() {
  const { engine } = useApp();
  const s = useSyncState();
  if (s.status === "local-only") return null;
  return (
    <section className="card">
      <h2>Sync status</h2>
      <p>
        {s.status === "error" ? <span className="error">{s.error}</span> : s.status}
        {s.lastSyncAt ? ` · last sync ${new Date(s.lastSyncAt).toLocaleTimeString()}` : ""}
      </p>
      <button onClick={() => void engine.syncNow()} disabled={s.status === "syncing"}>
        Sync now
      </button>
    </section>
  );
}

function Courses() {
  const { store } = useApp();
  const courses = useCourses();
  const [name, setName] = useState("");
  return (
    <section className="card">
      <h2>Courses</h2>
      <ul className="list">
        {courses.map((c) => (
          <li key={c.id} className="file-row">
            <input
              type="color"
              aria-label={`Color of ${c.name}`}
              value={c.color}
              onChange={(e) => void store.update("courses", c.id, { color: e.target.value })}
            />
            <input
              className="grow"
              aria-label="Course name"
              defaultValue={c.name}
              onBlur={(e) => e.target.value.trim() && e.target.value !== c.name && void store.update("courses", c.id, { name: e.target.value.trim() })}
            />
            <button className="danger" onClick={() => confirm(`Delete course ${c.name}?`) && void store.remove("courses", c.id)}>
              Delete
            </button>
          </li>
        ))}
        {courses.length === 0 && <li className="empty">No courses yet.</li>}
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
        <input className="grow" placeholder="New course" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="primary">
          Add
        </button>
      </form>
    </section>
  );
}

function Backup() {
  const { db } = useApp();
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
      setMessage(`Restored ${changed} items.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="card">
      <h2>Backup</h2>
      <p>Saves notes, events and file details. File contents are not included.</p>
      <div className="dialog-bar">
        <button onClick={() => void save()}>Export backup</button>
        <button onClick={() => input.current?.click()}>Restore backup</button>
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

export function SettingsPage() {
  return (
    <div className="page settings">
      <Account />
      <SyncStatus />
      <Courses />
      <Backup />
    </div>
  );
}
