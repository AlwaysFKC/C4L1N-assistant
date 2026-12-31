import { useEffect } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { SupabaseAdapter } from "../sync/supabase";
import { useApp, useSession, useSyncState } from "./app-context";
import { CalendarPage } from "./calendar/CalendarPage";
import { FilesPage } from "./files/FilesPage";
import { NotesPage } from "./notes/NotesPage";
import { SettingsPage } from "./settings/SettingsPage";
import { ShareReceivedPage } from "./share/ShareReceivedPage";

/** Connects the sync engine to Supabase while a user is signed in. */
function useSyncBinding() {
  const { engine, supabase } = useApp();
  const { session } = useSession();
  const userId = session?.user.id;
  useEffect(() => {
    if (!supabase || !userId) {
      engine.stop();
      engine.setAdapter(null);
      return;
    }
    engine.setAdapter(new SupabaseAdapter(supabase, userId));
    engine.start();
    // Realtime is a nudge only: any change triggers a normal sync, which does the merging.
    let nudge: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase.channel("c4l1n-changes");
    for (const table of ["courses", "notes", "events", "files"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        clearTimeout(nudge);
        nudge = setTimeout(() => void engine.syncNow(), 300);
      });
    }
    channel.subscribe();
    return () => {
      clearTimeout(nudge);
      void supabase.removeChannel(channel);
      engine.stop();
    };
  }, [engine, supabase, userId]);
}

const LABEL: Record<string, string> = {
  "local-only": "Local only",
  idle: "Synced",
  syncing: "Syncing…",
  offline: "Offline",
  error: "Sync error",
};

function SyncBadge() {
  const s = useSyncState();
  return (
    <span className={`badge badge-${s.status}`} title={s.error ?? undefined}>
      {LABEL[s.status]}
    </span>
  );
}

const NAV = [
  { to: "/notes", label: "Notes", icon: "📝" },
  { to: "/files", label: "Files", icon: "📁" },
  { to: "/calendar", label: "Calendar", icon: "📅" },
  { to: "/settings", label: "Settings", icon: "⚙️" },
];

export function App() {
  useSyncBinding();
  return (
    <div className="shell">
      <nav className="nav" aria-label="Main">
        <div className="brand">C4L1N</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
            <span aria-hidden="true">{n.icon}</span>
            <span>{n.label}</span>
          </NavLink>
        ))}
        <div className="nav-spacer" />
        <SyncBadge />
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Navigate to="/notes" replace />} />
          <Route path="/notes/*" element={<NotesPage />} />
          <Route path="/files" element={<FilesPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/share-received" element={<ShareReceivedPage />} />
          <Route path="*" element={<Navigate to="/notes" replace />} />
        </Routes>
      </main>
    </div>
  );
}
