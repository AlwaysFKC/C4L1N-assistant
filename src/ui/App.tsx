import { useEffect } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useT } from "../i18n";
import type { Key } from "../i18n/en";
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

function SyncBadge() {
  const s = useSyncState();
  const t = useT();
  return (
    <span className={`badge badge-${s.status}`} title={s.error ?? undefined}>
      {t(`sync.${s.status}`)}
    </span>
  );
}

const NAV: { to: string; label: Key; icon: string }[] = [
  { to: "/notes", label: "nav.notes", icon: "📝" },
  { to: "/files", label: "nav.files", icon: "📁" },
  { to: "/calendar", label: "nav.calendar", icon: "📅" },
  { to: "/settings", label: "nav.settings", icon: "⚙️" },
];

export function App() {
  useSyncBinding();
  const t = useT();
  return (
    <div className="shell">
      <nav className="nav" aria-label={t("nav.main")}>
        <div className="brand">C4L1N</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
            <span aria-hidden="true">{n.icon}</span>
            <span>{t(n.label)}</span>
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
