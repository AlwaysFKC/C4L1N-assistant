import { useEffect } from "react";
import { Link, NavLink, Navigate, Route, Routes, useSearchParams } from "react-router-dom";
import { useT } from "../i18n";
import type { Key } from "../i18n/en";
import { SupabaseAdapter } from "../sync/supabase";
import { useApp, useSession, useSyncState } from "./app-context";
import { Assistant } from "./assistant/Assistant";
import { CalendarPage } from "./calendar/CalendarPage";
import { Icon, type IconName } from "./icons";
import { FilesPage } from "./files/FilesPage";
import { useCourses, useFolderCounts } from "./hooks";
import { NotesPage } from "./notes/NotesPage";
import { TasksPage } from "./tasks/TasksPage";
import { TodayPage } from "./today/TodayPage";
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
    for (const table of ["courses", "notes", "events", "files", "tasks"]) {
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

const NAV: { to: string; label: Key; icon: IconName }[] = [
  { to: "/today", label: "nav.today", icon: "today" },
  { to: "/notes", label: "nav.notes", icon: "notes" },
  { to: "/tasks", label: "nav.tasks", icon: "tasks" },
  { to: "/files", label: "nav.files", icon: "files" },
  { to: "/calendar", label: "nav.calendar", icon: "calendar" },
  { to: "/settings", label: "nav.settings", icon: "settings" },
];

/** Courses shown as folders. Each one filters the notes page. Hidden on phones. */
function Folders() {
  const t = useT();
  const courses = useCourses();
  const counts = useFolderCounts();
  const [params] = useSearchParams();
  const active = params.get("folder");
  return (
    <div className="side-folders">
      <div className="side-heading">{t("nav.folders")}</div>
      {courses.map((c) => (
        <Link
          key={c.id}
          to={`/notes?folder=${c.id}`}
          className={active === c.id ? "folder active" : "folder"}
          title={t("notes.folderNotes", { n: counts.byCourse.get(c.id) ?? 0 })}
        >
          <span className="swatch" style={{ background: c.color }} />
          <span className="truncate">{c.name}</span>
          <span className="count">{counts.byCourse.get(c.id) ?? 0}</span>
        </Link>
      ))}
      {courses.length === 0 && <p className="side-hint">{t("nav.noFolders")}</p>}
    </div>
  );
}

function AccountChip() {
  const t = useT();
  const { session } = useSession();
  const s = useSyncState();
  const email = session?.user.email ?? null;
  return (
    <div className="account">
      <span className="avatar" aria-hidden="true">
        {email ? email[0]!.toUpperCase() : "•"}
      </span>
      <span className="account-text">
        <span className="truncate">{email ?? t("sync.local-only")}</span>
        {email && (
          <small className={`status status-${s.status}`} title={s.error ?? undefined}>
            {t(`sync.${s.status}`)}
          </small>
        )}
      </span>
    </div>
  );
}

export function App() {
  useSyncBinding();
  const t = useT();
  return (
    <div className="shell">
      <nav className="nav" aria-label={t("nav.main")}>
        <div className="brand">C4L1N</div>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
            <Icon name={n.icon} />
            <span>{t(n.label)}</span>
          </NavLink>
        ))}
        <Folders />
        <div className="nav-spacer" />
        <AccountChip />
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Navigate to="/today" replace />} />
          <Route path="/today" element={<TodayPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/notes/*" element={<NotesPage />} />
          <Route path="/files" element={<FilesPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/share-received" element={<ShareReceivedPage />} />
          <Route path="*" element={<Navigate to="/today" replace />} />
        </Routes>
      </main>
      <Assistant />
    </div>
  );
}
