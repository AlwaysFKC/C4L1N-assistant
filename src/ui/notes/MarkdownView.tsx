import { createContext, useContext, type ComponentProps } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** The source line of the list item being drawn, so its checkbox knows which line to flip. */
const LineContext = createContext<number | null>(null);

/**
 * Renders Markdown, including tables and checklists. Clicking a checkbox calls `onToggle` with
 * the 1-based line of that item in the note text.
 */
export default function MarkdownView({ text, onToggle }: { text: string; onToggle: (line: number) => void }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      components={{
        li: ({ node, ...props }: ComponentProps<"li"> & { node?: { position?: { start: { line: number } } } }) => (
          <LineContext.Provider value={node?.position?.start.line ?? null}>
            <li {...props} />
          </LineContext.Provider>
        ),
        input: function Checkbox({ node: _node, disabled: _disabled, ...props }: ComponentProps<"input"> & { node?: unknown }) {
          const line = useContext(LineContext);
          if (props.type !== "checkbox") return <input {...props} disabled />;
          return <input {...props} disabled={false} readOnly onChange={() => line !== null && onToggle(line)} />;
        },
      }}
    >
      {text}
    </Markdown>
  );
}
