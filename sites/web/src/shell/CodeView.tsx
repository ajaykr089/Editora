import * as React from "react";
import { highlight } from "./highlight";
import "./code-view.css";

type Props = {
  /** Shown above the code, and names the scrollable region for screen readers. */
  filename: string;
} & (
  | {
      /** The source itself. It is in the pre-rendered page then. */
      code: string;
      load?: undefined;
    }
  | {
      code?: undefined;
      /** Loads the source on demand. */
      load: () => Promise<string>;
    }
);

/**
 * Source code with a copy button. Loaded lazily (React.lazy) by the pages that show it, so neither this
 * component nor the source it loads is in a page's first download.
 */
export default function CodeView({ filename, code: given, load }: Props) {
  const [code, setCode] = React.useState<string | null>(given ?? null);
  const [failed, setFailed] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const preRef = React.useRef<HTMLPreElement>(null);

  React.useEffect(() => {
    if (!load) return;
    let off = false;
    load()
      .then((c) => !off && setCode(c))
      .catch(() => !off && setFailed(true));
    return () => {
      off = true;
    };
    // `load` is recreated on every render by callers; the file name identifies the source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filename]);

  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard refused: select the code so it can be copied by hand.
      const el = preRef.current;
      if (!el) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  };

  return (
    <div className="code-view">
      <div className="cv-head">
        <span className="cv-file">{filename}</span>
        <button
          type="button"
          className="copy-btn"
          onClick={copy}
          disabled={!code}
          aria-label={copied ? `Copied ${filename}` : `Copy ${filename}`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <span className="visually-hidden" role="status">
          {copied ? "Code copied" : ""}
        </span>
      </div>
      {/* Focusable so the code can be scrolled with the keyboard. */}
      <pre
        ref={preRef}
        className="cv-pre"
        tabIndex={0}
        aria-label={`Source of ${filename}`}
      >
        <code>
          {failed
            ? "The source could not be loaded."
            : code === null
              ? "Loading…"
              : highlight(code)}
        </code>
      </pre>
    </div>
  );
}
