import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FileRecord } from "../../core/types";
import { useT } from "../../i18n";
import { useApp } from "../app-context";
import { useCourses } from "../hooks";

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

const TEXT_EXT = /\.(txt|md|markdown|csv|json|log|ini|yml|yaml|xml|html?|css|js|ts|py|c|cpp|h|java|rs|sql)$/i;

type Kind = "image" | "pdf" | "text" | "other";

export function kindOf(f: Pick<FileRecord, "mime" | "name">): Kind {
  if (f.mime.startsWith("image/")) return "image";
  if (f.mime === "application/pdf" || /\.pdf$/i.test(f.name)) return "pdf";
  if (f.mime.startsWith("text/") || TEXT_EXT.test(f.name)) return "text";
  return "other";
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function Viewer({ file, onClose }: { file: FileRecord; onClose: () => void }) {
  const { engine } = useApp();
  const t = useT();
  const [state, setState] = useState<
    { s: "loading" } | { s: "error"; msg: string } | { s: "ready"; blob: Blob; url: string; text: string | null }
  >({ s: "loading" });
  const kind = kindOf(file);

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    engine
      .getFileBlob(file.id)
      .then(async (blob) => {
        if (!alive) return;
        if (!blob) {
          setState({ s: "error", msg: t("files.unavailable") });
          return;
        }
        const text = kind === "text" ? await blob.text() : null;
        url = URL.createObjectURL(blob);
        if (alive) setState({ s: "ready", blob, url, text });
      })
      .catch((e: unknown) => alive && setState({ s: "error", msg: e instanceof Error ? e.message : String(e) }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [engine, file.id, kind, t]);

  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-label={file.name}>
      <div className="dialog">
        <div className="dialog-bar">
          <strong className="truncate">{file.name}</strong>
          <span className="grow" />
          {state.s === "ready" && (
            <button className="primary" onClick={() => download(state.blob, file.name)}>
              {t("common.download")}
            </button>
          )}
          <button onClick={onClose}>{t("common.close")}</button>
        </div>
        <div className="dialog-body">
          {state.s === "loading" && <p>{t("common.loading")}</p>}
          {state.s === "error" && <p className="error">{state.msg}</p>}
          {state.s === "ready" && kind === "image" && <img src={state.url} alt={file.name} className="preview-img" />}
          {state.s === "ready" && kind === "pdf" && <iframe src={state.url} title={file.name} className="preview-frame" />}
          {state.s === "ready" && kind === "text" && <pre className="preview-text">{state.text}</pre>}
          {state.s === "ready" && kind === "other" && <p>{t("files.noPreview")}</p>}
        </div>
      </div>
    </div>
  );
}

export function FilesPage() {
  const { db, store, engine } = useApp();
  const t = useT();
  const courses = useCourses();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [courseId, setCourseId] = useState("");
  const [open, setOpen] = useState<FileRecord | null>(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const files = useLiveQuery(() => db.files.filter((f) => f.deletedAt === null).toArray(), [db], []);
  const cached = useLiveQuery(async () => new Set(await db.blobs.toCollection().primaryKeys()), [db], new Set<string>());

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return files
      .filter((f) => !courseId || f.courseId === courseId)
      .filter((f) => !q || f.name.toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [files, query, courseId]);

  const add = async (list: FileList | File[]) => {
    const items = Array.from(list);
    for (const f of items) await store.addFile(f, f.name, { courseId: courseId || null });
    if (items.length > 0) setMessage(items.length === 1 ? t("files.addedOne") : t("files.addedMany", { n: items.length }));
  };

  return (
    <div
      className={dragging ? "page dropping" : "page"}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void add(e.dataTransfer.files);
      }}
    >
      <div className="toolbar">
        <input type="search" placeholder={t("files.search")} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t("files.search")} />
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} aria-label={t("common.course")}>
          <option value="">{t("common.allCourses")}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button className="primary" onClick={() => input.current?.click()}>
          {t("files.upload")}
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void add(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <ul className="list">
        {shown.map((f) => (
          <li key={f.id} className="file-row">
            <button className="row" onClick={() => setOpen(f)}>
              <strong className="truncate">{f.name}</strong>
              <small>
                {formatSize(f.size)} · {new Date(f.updatedAt).toLocaleDateString()}
                {f.dirty ? ` · ${t("files.waiting")}` : ""}
                {!cached.has(f.id) ? ` · ${t("files.inCloud")}` : ""}
              </small>
            </button>
            <button
              aria-label={t("files.downloadFile", { name: f.name })}
              onClick={() =>
                void engine
                  .getFileBlob(f.id)
                  .then((b) => (b ? download(b, f.name) : setMessage(t("files.notAvailable"))))
                  .catch((e: unknown) => setMessage(e instanceof Error ? e.message : String(e)))
              }
            >
              ⬇
            </button>
            <button
              className="danger"
              aria-label={t("files.deleteFile", { name: f.name })}
              onClick={() => confirm(t("files.confirmDelete", { name: f.name })) && void store.remove("files", f.id)}
            >
              🗑
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="empty">{t("files.empty")}</li>}
      </ul>
      {open && <Viewer file={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
