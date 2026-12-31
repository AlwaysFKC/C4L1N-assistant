import { useLiveQuery } from "dexie-react-hooks";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { checklistProgress, toggleChecklistLine } from "../../core/checklist";
import type { Course, Note } from "../../core/types";
import { useI18n, useT } from "../../i18n";
import { useApp } from "../app-context";
import { useSnapshot } from "../assistant/useSnapshot";
import { useCourses, useFolderCounts } from "../hooks";

// The Markdown renderer is large, so it loads only when a preview is opened.
const MarkdownView = lazy(() => import("./MarkdownView"));

function preview(body: string): string {
  return body.replace(/[#*_`>\-\[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 140);
}

function NoteEditor({ note }: { note: Note }) {
  const { store } = useApp();
  const t = useT();
  const courses = useCourses();
  const navigate = useNavigate();
  const [title, setTitle] = useState(note.title);
  const [body, setBody] = useState(note.body);
  const [tags, setTags] = useState(note.tags.join(", "));
  const [showPreview, setShowPreview] = useState(false);
  const pending = useRef<Partial<Pick<Note, "title" | "body" | "tags">> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = () => {
    clearTimeout(timer.current);
    const patch = pending.current;
    pending.current = null;
    if (patch) void store.update("notes", note.id, patch);
  };
  const queue = (patch: Partial<Pick<Note, "title" | "body" | "tags">>) => {
    pending.current = { ...pending.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 400);
  };
  // Show edits that arrive from another device, unless this device has unsaved typing.
  useEffect(() => {
    if (pending.current) return;
    setTitle(note.title);
    setBody(note.body);
    setTags((current) => {
      const parsed = current.split(",").map((t) => t.trim()).filter(Boolean);
      return parsed.join("\u0000") === note.tags.join("\u0000") ? current : note.tags.join(", ");
    });
  }, [note.updatedAt, note.title, note.body, note.tags]);

  // Save what is pending when leaving this note.
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="editor">
      <div className="editor-bar">
        <button className="link back" onClick={() => navigate("/notes")}>
          {t("notes.back")}
        </button>
        <select
          aria-label={t("common.course")}
          value={note.courseId ?? ""}
          onChange={(e) => void store.update("notes", note.id, { courseId: e.target.value || null })}
        >
          <option value="">{t("notes.noCourse")}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          className={note.pinned ? "toggle on" : "toggle"}
          onClick={() => void store.update("notes", note.id, { pinned: !note.pinned })}
          aria-pressed={note.pinned}
        >
          {t("notes.pin")}
        </button>
        <button
          className="toggle"
          onClick={() => {
            const next = `${body}${body === "" || body.endsWith("\n") ? "" : "\n"}- [ ] `;
            setBody(next);
            queue({ body: next });
            setShowPreview(false);
          }}
        >
          {t("notes.checklist")}
        </button>
        <button className="toggle" onClick={() => setShowPreview((v) => !v)} aria-pressed={showPreview}>
          {showPreview ? t("notes.edit") : t("notes.preview")}
        </button>
        <button
          className="danger"
          onClick={() => {
            if (!confirm(t("notes.confirmDelete"))) return;
            pending.current = null;
            clearTimeout(timer.current);
            void store.remove("notes", note.id).then(() => navigate("/notes"));
          }}
        >
          {t("common.delete")}
        </button>
      </div>
      <input
        className="title-input"
        placeholder={t("notes.titlePlaceholder")}
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          queue({ title: e.target.value });
        }}
      />
      <input
        className="tags-input"
        placeholder={t("notes.tagsPlaceholder")}
        value={tags}
        onChange={(e) => {
          setTags(e.target.value);
          queue({
            tags: e.target.value
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          });
        }}
      />
      {showPreview ? (
        <div className="markdown">
          <Suspense fallback={<p>{t("common.loading")}</p>}>
            <MarkdownView
              text={body || t("notes.previewEmpty")}
              onToggle={(line) => {
                const next = toggleChecklistLine(body, line);
                setBody(next);
                queue({ body: next });
              }}
            />
          </Suspense>
        </div>
      ) : (
        <textarea
          className="body-input"
          placeholder={t("notes.bodyPlaceholder")}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            queue({ body: e.target.value });
          }}
        />
      )}
    </div>
  );
}

function NoteCard({ note, course, pinned, onOpen }: { note: Note; course: Course | undefined; pinned: boolean; onOpen: () => void }) {
  const t = useT();
  const { locale } = useI18n();
  const style = course ? ({ "--tone": course.color } as CSSProperties) : undefined;
  const progress = checklistProgress(note.body);
  return (
    <button className={pinned ? "note-card pinned" : "note-card"} style={style} onClick={onOpen}>
      <strong className="note-title">{note.title || t("notes.untitled")}</strong>
      <span className="note-text">{preview(note.body) || t("notes.noContent")}</span>
      <span className="note-foot">
        <span className="tags">
          {note.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="tag">
              #{tag}
            </span>
          ))}
        </span>
        <span className="foot-right">
          {progress.total > 0 && (
            <span className="progress" title={t("notes.checklist")}>
              ☑ {t("notes.progress", progress)}
            </span>
          )}
          <time>{new Date(note.updatedAt).toLocaleDateString(locale, { day: "numeric", month: "short" })}</time>
        </span>
      </span>
    </button>
  );
}

export function NotesPage() {
  const { db, store } = useApp();
  const t = useT();
  const { "*": selectedId } = useParams();
  const navigate = useNavigate();
  const courses = useCourses();
  const counts = useFolderCounts();
  const snapshot = useSnapshot();
  const [params, setParams] = useSearchParams();
  const folder = params.get("folder") ?? "";
  const [query, setQuery] = useState("");

  const notes = useLiveQuery(() => db.notes.filter((n) => n.deletedAt === null).toArray(), [db], []);
  // undefined while loading, null when the note does not exist.
  const selected = useLiveQuery(async () => (selectedId ? ((await db.notes.get(selectedId)) ?? null) : null), [db, selectedId]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => !folder || n.courseId === folder)
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.tags.some((tag) => tag.toLowerCase().includes(q)),
      )
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [notes, query, folder]);

  const courseOf = (n: Note) => courses.find((c) => c.id === n.courseId);
  const pinned = shown.filter((n) => n.pinned);
  const others = shown.filter((n) => !n.pinned);
  const folderName = courses.find((c) => c.id === folder)?.name;

  const create = async () => {
    const n = await store.create("notes", { title: "", body: "", courseId: folder || null, tags: [], pinned: false });
    navigate(`/notes/${n.id}`);
  };

  if (selectedId) {
    if (selected === undefined) return null;
    if (selected === null || selected.deletedAt !== null) return <div className="empty">{t("notes.select")}</div>;
    return <NoteEditor key={selected.id} note={selected} />;
  }

  const setFolder = (id: string) => setParams(id ? { folder: id } : {}, { replace: true });

  return (
    <div className="notes-page">
      <header className="page-head">
        <div className="head-title">
          <h1>{folderName ?? t("notes.all")}</h1>
          {snapshot && (
            <p className="subtitle">
              {snapshot.nextEvent ? t("assistant.subtitle", { next: snapshot.nextEvent }) : t("assistant.subtitleNone")}
            </p>
          )}
        </div>
        <input
          type="search"
          placeholder={t("notes.search")}
          aria-label={t("notes.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="primary" onClick={() => void create()}>
          + {t("notes.new")}
        </button>
      </header>

      <div className="chips" role="group" aria-label={t("notes.filterByCourse")}>
        <button className={folder ? "chip" : "chip active"} onClick={() => setFolder("")}>
          {t("notes.allFolders")} <span className="count">{counts.total}</span>
        </button>
        {courses.map((c) => (
          <button key={c.id} className={folder === c.id ? "chip active" : "chip"} onClick={() => setFolder(c.id)}>
            <span className="swatch" style={{ background: c.color }} />
            {c.name} <span className="count">{counts.byCourse.get(c.id) ?? 0}</span>
          </button>
        ))}
      </div>

      {pinned.length > 0 && (
        <section>
          <h2 className="section-title">{t("notes.pinnedHeading")}</h2>
          <div className="note-grid">
            {pinned.map((n) => (
              <NoteCard key={n.id} note={n} course={courseOf(n)} pinned onOpen={() => navigate(`/notes/${n.id}`)} />
            ))}
          </div>
        </section>
      )}

      <section>
        {pinned.length > 0 && others.length > 0 && <h2 className="section-title">{t("notes.othersHeading")}</h2>}
        <div className="note-grid">
          {others.map((n) => (
            <NoteCard key={n.id} note={n} course={courseOf(n)} pinned={false} onOpen={() => navigate(`/notes/${n.id}`)} />
          ))}
        </div>
        {shown.length === 0 && <p className="empty">{t("notes.empty")}</p>}
      </section>
    </div>
  );
}
