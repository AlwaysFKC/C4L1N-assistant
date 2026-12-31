import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { detectIntent, greetingKey, reply, SHORTCUTS, type Intent, type Reply } from "../../assistant/engine";
import { useT } from "../../i18n";
import type { Key } from "../../i18n/en";
import { useSnapshot } from "./useSnapshot";

interface Message {
  id: number;
  from: "bot" | "me";
  text: string;
  link?: { to: string; label: Key };
}

/**
 * A small helper with ready-made answers. It does not use any AI or network: it matches
 * keywords to a fixed set of replies and fills them in with the user's own data.
 */
export function Assistant() {
  const t = useT();
  const navigate = useNavigate();
  const snapshot = useSnapshot();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const turn = useRef(0);
  const nextId = useRef(1);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const say = (from: Message["from"], body: string, link?: Message["link"]) =>
    setMessages((m) => [...m, { id: nextId.current++, from, text: body, link }]);

  const answer = (intent: Intent) => {
    if (!snapshot) return;
    const r: Reply = reply(intent, snapshot, turn.current++);
    const greeting = t(greetingKey(snapshot.hour));
    say("bot", t(r.key, { greeting, ...r.vars }), r.link);
  };

  // First time it opens, it says hello.
  useEffect(() => {
    if (open && snapshot && messages.length === 0) answer("greeting");
  }, [open, snapshot]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (!q) return;
    setText("");
    say("me", q);
    answer(detectIntent(q));
  };

  return (
    <>
      {open && (
        <section className="assistant" role="dialog" aria-label={t("assistant.name")}>
          <header className="assistant-head">
            <strong>{t("assistant.name")}</strong>
            <button className="link" onClick={() => setOpen(false)} aria-label={t("assistant.close")}>
              ✕
            </button>
          </header>
          <div className="assistant-log" ref={log} role="log" aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`bubble bubble-${m.from}`}>
                <p>{m.text}</p>
                {m.link && (
                  <button
                    className="bubble-link"
                    onClick={() => {
                      navigate(m.link!.to);
                      setOpen(false);
                    }}
                  >
                    {t(m.link.label)}
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="shortcuts">
            {SHORTCUTS.map((s) => (
              <button
                key={s.intent}
                className="chip"
                onClick={() => {
                  say("me", t(s.label));
                  answer(s.intent);
                }}
              >
                {t(s.label)}
              </button>
            ))}
          </div>
          <form className="assistant-form" onSubmit={send}>
            <input
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("assistant.placeholder")}
              aria-label={t("assistant.placeholder")}
            />
            <button type="submit" className="primary">
              {t("assistant.send")}
            </button>
          </form>
        </section>
      )}
      <button className="assistant-fab" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? t("assistant.close") : t("assistant.open")}>
        {t("assistant.name")}
      </button>
    </>
  );
}
