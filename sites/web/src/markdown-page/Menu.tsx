import * as React from "react";

type Props = {
  label: React.ReactNode;
  /** Read instead of the label when the label alone does not say enough. */
  name?: string;
  align?: "start" | "end";
  children: (close: () => void) => React.ReactNode;
};

/** A button that shows a panel of ordinary buttons. Escape, a click outside or tabbing away closes it. */
export function Menu({ label, name, align = "start", children }: Props) {
  const [open, setOpen] = React.useState(false);
  const root = React.useRef<HTMLDivElement>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const panel = React.useRef<HTMLDivElement>(null);
  const id = React.useId();

  // The buttons wrap, so a panel can start anywhere in the row: move it back when it leaves the screen.
  React.useLayoutEffect(() => {
    const el = panel.current;
    if (!open || !el) return;
    const place = () => {
      el.style.translate = "";
      const { left, right } = el.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const shift = left < 16 ? 16 - left : Math.min(0, width - 16 - right);
      if (shift) el.style.translate = `${shift}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("focusin", away);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("focusin", away);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="mdp-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="mdp-btn"
        aria-expanded={open}
        aria-controls={id}
        aria-label={name}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <svg viewBox="0 0 12 12" aria-hidden="true" className="mdp-caret">
          <path
            d="m3 4.5 3 3 3-3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      <div
        id={id}
        ref={panel}
        className="mdp-panel"
        data-align={align}
        hidden={!open}
      >
        {open
          ? children(() => {
              setOpen(false);
              button.current?.focus();
            })
          : null}
      </div>
    </div>
  );
}
