import * as React from "react";
import { HERO_DOC_HTML, HERO_TYPED_LINE } from "./doc";

const LiveEditor = React.lazy(() => import("./LiveEditor"));

type Phase = "preview" | "typing" | "live";

const prefersReducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The hero's editor. The pre-rendered page shows the document as a static preview (no editor code
 * needed for first paint). After hydration the preview types one line, the one scripted moment on the
 * page, while the real editor loads; then the real editor takes over. Clicking, tapping or focusing the
 * preview skips straight to the real editor.
 */
export function HeroEditor() {
  const [phase, setPhase] = React.useState<Phase>("preview");
  // The full line is in the pre-rendered HTML, so it is there without JavaScript and for anyone who
  // prefers less motion. With motion, CSS keeps it invisible (but in place) until the typing starts.
  const [typed, setTyped] = React.useState(HERO_TYPED_LINE);
  const [typingStarted, setTypingStarted] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [focusOnMount, setFocusOnMount] = React.useState(false);
  const typingDone = React.useRef(false);

  // Start loading the editor right after hydration.
  React.useEffect(() => {
    let cancelled = false;
    import("./LiveEditor").then(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, []);

  // Type the last line once, unless the visitor prefers less motion.
  React.useEffect(() => {
    if (prefersReducedMotion()) {
      typingDone.current = true;
      setTyped(HERO_TYPED_LINE);
      return;
    }
    setPhase("typing");
    setTypingStarted(true);
    setTyped("");
    let i = 0;
    let timer = 0;
    const step = () => {
      i += 1;
      setTyped(HERO_TYPED_LINE.slice(0, i));
      if (i < HERO_TYPED_LINE.length)
        timer = window.setTimeout(step, 22 + Math.random() * 30);
      else typingDone.current = true;
    };
    timer = window.setTimeout(step, 700);
    return () => window.clearTimeout(timer);
  }, []);

  // Hand over once both the typing and the editor download are done.
  React.useEffect(() => {
    if (phase === "live" || !loaded) return;
    if (typingDone.current) {
      setPhase("live");
      return;
    }
    const id = window.setInterval(() => {
      if (typingDone.current) {
        window.clearInterval(id);
        setPhase("live");
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [loaded, phase]);

  const takeOver = () => {
    if (phase === "live") return;
    typingDone.current = true;
    setTyped(HERO_TYPED_LINE);
    setFocusOnMount(true);
    setPhase("live");
  };

  return (
    <figure className="hero-editor" aria-label="A live Editora editor">
      <div className="he-chrome">
        <span className="he-dots" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <span className="he-file">release-notes.html</span>
        <span className={`he-status${phase === "live" ? " is-live" : ""}`}>
          {phase === "live" ? "Live editor" : "Loading editor"}
        </span>
      </div>

      <div className="he-body">
        {phase === "live" ? (
          <React.Suspense
            fallback={<Preview typed={typed} showCaret={false} />}
          >
            <LiveEditor focusOnMount={focusOnMount} />
          </React.Suspense>
        ) : (
          <div
            className="he-preview"
            role="button"
            tabIndex={0}
            aria-label="Start editing"
            onPointerDown={takeOver}
            onFocus={takeOver}
          >
            <Preview typed={typed} showCaret pending={!typingStarted} />
          </div>
        )}
      </div>

      <figcaption className="he-caption">
        Real editor, 11 plugins from <code>@editora/plugins/lite</code>. Try
        markdown shortcuts, ⌘F or Ctrl+F to find, and undo.
      </figcaption>
    </figure>
  );
}

// The placeholder toolbar, drawn like the real one: letters for text styles, line icons for the rest
// (text glyphs such as ↶ and ⌕ render tiny and faint on phones).
const TOOLBAR: (string | string[])[] = [
  ["M9 14 4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"], // undo
  ["m15 14 5-5-5-5", "M20 9H9.5a5.5 5.5 0 0 0 0 11H13"], // redo
  "H",
  "B",
  "I",
  "U",
  "S",
  [
    "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
    "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71",
  ], // link
  ["M9 6h11", "M9 12h11", "M9 18h11", "M4.5 6h.01", "M4.5 12h.01", "M4.5 18h.01"], // bullets
  ["M10 6h10", "M10 12h10", "M10 18h10", "M4 6h1v4", "M4 10h2", "M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"], // numbers
  [
    "M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z",
    "M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z",
  ], // quote
  ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "m21 21-4.3-4.3"], // find
];

function Preview({
  typed,
  showCaret,
  pending = false,
}: {
  typed: string;
  showCaret: boolean;
  /** Before the typing starts: the line is in the page but hidden from people who accept motion. */
  pending?: boolean;
}) {
  return (
    <>
      <div className="he-toolbar" aria-hidden>
        {TOOLBAR.map((item, i) => (
          <span key={i} className={item === "B" ? "on" : undefined}>
            {typeof item === "string" ? (
              item
            ) : (
              <svg viewBox="0 0 24 24" focusable="false">
                {item.map((d) => (
                  <path key={d} d={d} />
                ))}
              </svg>
            )}
          </span>
        ))}
      </div>
      <div className="he-content">
        <div dangerouslySetInnerHTML={{ __html: HERO_DOC_HTML }} />
        <p className={pending ? "he-typed-pending" : undefined}>
          {typed}
          {showCaret ? <span className="he-caret" aria-hidden /> : null}
        </p>
      </div>
    </>
  );
}
