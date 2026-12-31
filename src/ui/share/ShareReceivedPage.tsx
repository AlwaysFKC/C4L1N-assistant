import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useT } from "../../i18n";
import { takeShared } from "../../share-cache";
import { useApp } from "../app-context";

/** Landing page after Android's share sheet sends something to C4L1N. */
export function ShareReceivedPage() {
  const { store } = useApp();
  const t = useT();
  const navigate = useNavigate();
  const [message, setMessage] = useState(t("share.saving"));
  const done = useRef(false);

  useEffect(() => {
    // StrictMode runs effects twice in development; take the shared data only once.
    if (done.current) return;
    done.current = true;
    void (async () => {
      const shared = await takeShared();
      if (!shared) return navigate("/notes", { replace: true });
      for (const f of shared.files) await store.addFile(f, f.name);
      if (shared.text.trim() || (shared.title.trim() && shared.files.length === 0)) {
        const n = await store.create("notes", {
          title: shared.title.trim() || t("share.sharedNote"),
          body: shared.text,
          courseId: null,
          tags: ["shared"],
          pinned: false,
        });
        return navigate(`/notes/${n.id}`, { replace: true });
      }
      setMessage(t("share.savedFiles", { n: shared.files.length }));
      navigate("/files", { replace: true });
    })().catch((e: unknown) => setMessage(e instanceof Error ? e.message : String(e)));
  }, [store, navigate, t]);

  return <p className="notice">{message}</p>;
}
