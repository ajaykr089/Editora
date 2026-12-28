import * as React from "react";
import { SearchIcon } from "./icons";

// The palette (and the ui-core element behind it) loads on first use, so it costs nothing until then.
const SearchPalette = React.lazy(() => import("./SearchPalette"));

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

export function Search() {
  const [open, setOpen] = React.useState(false);
  const [requested, setRequested] = React.useState(false);
  const [mac, setMac] = React.useState(true);
  const returnFocus = React.useRef<HTMLElement | null>(null);

  const show = React.useCallback(() => {
    returnFocus.current = document.activeElement as HTMLElement | null;
    setRequested(true);
    setOpen(true);
  }, []);

  const hide = React.useCallback(() => {
    setOpen(false);
    // The palette does not hand focus back itself; return it to whatever opened it.
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el && document.contains(el)) requestAnimationFrame(() => el.focus());
  }, []);

  React.useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    const onKey = (event: KeyboardEvent) => {
      const k = event.key.toLowerCase();
      if (k === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        show();
      } else if (
        event.key === "/" &&
        !isTypingTarget(event.target) &&
        !event.metaKey &&
        !event.ctrlKey
      ) {
        event.preventDefault();
        show();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [show]);

  return (
    <>
      <button
        type="button"
        className="search-trigger"
        onClick={show}
        // Start fetching the palette as soon as the visitor shows intent.
        onPointerEnter={() => setRequested(true)}
        onFocus={() => setRequested(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts={mac ? "Meta+K" : "Control+K"}
      >
        <SearchIcon />
        <span className="label" aria-hidden>
          Search
        </span>
        <span className="visually-hidden">Search</span>
        <span className="kbd" aria-hidden>
          {mac ? "⌘" : "Ctrl"}
          <span>K</span>
        </span>
      </button>
      {requested ? (
        <React.Suspense fallback={null}>
          <SearchPalette open={open} onClose={hide} />
        </React.Suspense>
      ) : null}
    </>
  );
}
