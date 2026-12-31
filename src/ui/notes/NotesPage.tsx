import { useLiveQuery } from "dexie-react-hooks";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { Note } from "../../core/types";
import { useT } from "../../i18n";
import { useApp } from "../app-context";
import { useCourses } from "../hooks";

// The Markdown renderer is large, so it loads only when a preview is opened.
const Markdown = lazy(() => import("react-markdown"));

function preview(body: string): string {
  return body.replace(/[#*_`>\-\[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 90);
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
            <Markdown>{body || t("notes.previewEmpty")}</Markdown>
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

export function NotesPage() {
  const { db, store } = useApp();
  const t = useT();
  const { "*": selectedId } = useParams();
  const navigate = useNavigate();
  const courses = useCourses();
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("");

  const notes = useLiveQuery(() => db.notes.filter((n) => n.deletedAt === null).toArray(), [db], []);
  const selected = useLiveQuery(
    async () => (selectedId ? db.notes.get(selectedId) : undefined),
    [db, selectedId],
  );

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => !courseFilter || n.courseId === courseFilter)
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.tags.some((t) => t.toLowerCase().includes(q)),
      )
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, query, courseFilter]);

  const create = async () => {
    const n = await store.create("notes", {
      title: "",
      body: "",
      courseId: courseFilter || null,
      tags: [],
      pinned: false,
    });
    navigate(`/notes/${n.id}`);
  };

  const editing = selected && selected.deletedAt === null ? selected : null;

  return (
    <div className={editing ? "split has-selection" : "split"}>
      <section className="list-pane">
        <div className="toolbar">
          <input
            type="search"
            placeholder={t("notes.search")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("notes.search")}
          />
          <select value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)} aria-label={t("notes.filterByCourse")}>
            <option value="">{t("common.allCourses")}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button className="primary" onClick={() => void create()}>
            {t("notes.new")}
          </button>
        </div>
        <ul className="list">
          {shown.map((n) => (
            <li key={n.id}>
              <button className={n.id === selectedId ? "row active" : "row"} onClick={() => navigate(`/notes/${n.id}`)}>
                <strong>
                  {n.pinned ? "📌 " : ""}
                  {n.title || t("notes.untitled")}
                </strong>
                <small>{preview(n.body) || t("notes.noContent")}</small>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="empty">{t("notes.empty")}</li>}
        </ul>
      </section>
      <section className="detail-pane">
        {editing ? <NoteEditor key={editing.id} note={editing} /> : <div className="empty">{t("notes.select")}</div>}
      </section>
    </div>
  );
}
