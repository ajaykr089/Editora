import * as React from "react";
import data from "../data/components.generated.json";
import { DOCS_URL, STORYBOOK_URL } from "../data/site";
import { ArrowUpRight, CloseIcon } from "../shell/icons";
import { previews as previewNames } from "./preview-names";

const Preview = React.lazy(() => import("./previews"));
const CodeView = React.lazy(() => import("../shell/CodeView"));

type Entry = (typeof data.components)[number];

const GROUP_ORDER = [
  "Forms",
  "Data display",
  "Dates and time",
  "Overlays",
  "Navigation",
  "Layout",
  "Feedback",
  "Motion",
  "Utilities",
];

// Tiles whose component needs two rows of height, so the rows around them stay compact.
const TALL = new Set<string>(["Calendar"]);

const byName = new Map(data.components.map((c) => [c.name, c]));

function useNear<T extends HTMLElement>(margin = "400px 0px") {
  const ref = React.useRef<T>(null);
  const [near, setNear] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!("IntersectionObserver" in window)) return setNear(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [margin]);
  return [ref, near] as const;
}

/** The "try them" grid: real components, loaded as one chunk when it comes near. */
export function LivePreviews() {
  const [ref, near] = useNear<HTMLElement>();
  return (
    <section ref={ref} className="gl-live" aria-labelledby="gl-live-title">
      <h2 id="gl-live-title">Try them</h2>
      <ul className="gl-live-grid">
        {previewNames.map((name) => {
          const c = byName.get(name);
          return (
            <li
              key={name}
              className={`gl-tile${TALL.has(name) ? " is-tall" : ""}`}
            >
              <div className="gl-tile-stage">
                {near ? (
                  <React.Suspense
                    fallback={<span className="gl-tile-wait" aria-hidden />}
                  >
                    <Preview name={name} />
                  </React.Suspense>
                ) : (
                  <span className="gl-tile-wait" aria-hidden />
                )}
              </div>
              <div className="gl-tile-foot">
                <a href={`#c-${c?.slug ?? name}`}>{name}</a>
                <span className="gl-tile-actions">
                  <TileCode name={name} slug={c?.slug ?? name} docs={c?.docs} />
                  {c?.docs ? (
                    <a
                      className="gl-tile-docs"
                      href={`${DOCS_URL}${c.docs}`}
                      aria-label={`${name} docs`}
                    >
                      Docs
                    </a>
                  ) : null}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** "Code": the example's source in a dialog, loaded when it is first opened. */
function TileCode({
  name,
  slug,
  docs,
}: {
  name: string;
  slug: string;
  docs?: string | null;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const [open, setOpen] = React.useState(false);
  const titleId = `code-${slug}-title`;
  return (
    <>
      <button
        type="button"
        className="gl-tile-code"
        aria-haspopup="dialog"
        aria-label={`${name} example code`}
        onClick={() => {
          setOpen(true);
          ref.current?.showModal();
        }}
      >
        Code
      </button>
      <dialog
        ref={ref}
        className="code-dialog"
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        // A click on the backdrop lands on the dialog itself, outside its inner box: close.
        onClick={(e) => {
          if (e.target === ref.current) ref.current.close();
        }}
      >
        <div className="cd-inner">
          <div className="cd-head">
            <h2 id={titleId}>{name}</h2>
            <button
              type="button"
              className="cd-close"
              aria-label="Close"
              onClick={() => ref.current?.close()}
            >
              <CloseIcon />
            </button>
          </div>
          {open ? (
            <React.Suspense fallback={<p>Loading the code…</p>}>
              <CodeView
                filename={`${slug}-example.tsx`}
                load={() =>
                  import("./preview-source").then((m) => m.sourceFor(name))
                }
              />
            </React.Suspense>
          ) : null}
          <p className="cd-foot">
            <span>
              Install: <code>npm i @editora/ui-react</code>
            </span>
            {docs ? (
              <a href={`${DOCS_URL}${docs}`}>{name} guide and props</a>
            ) : null}
          </p>
        </div>
      </dialog>
    </>
  );
}

function CopyAdd({ name, cli }: { name: string; cli: string }) {
  const [copied, setCopied] = React.useState(false);
  const command = `npx @editora/cli add ${cli}`;
  return (
    <button
      type="button"
      className="gl-add"
      aria-label={
        copied
          ? `Copied: ${command}`
          : `Copy the install command for ${name}: ${command}`
      }
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(command);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard refused: the command stays visible to copy by hand.
        }
      }}
    >
      <code>add {cli}</code>
      <span aria-hidden>{copied ? "Copied" : "Copy"}</span>
    </button>
  );
}

function Card({ c }: { c: Entry }) {
  return (
    <li id={`c-${c.slug}`} className="gl-card">
      <h4>{c.name}</h4>
      <p>{c.description || `${c.group} component from @editora/ui-react.`}</p>
      <div className="gl-links">
        {c.docs ? <a href={`${DOCS_URL}${c.docs}`}>Guide</a> : null}
        {c.api && c.api !== c.docs ? (
          <a href={`${DOCS_URL}${c.api}`}>API</a>
        ) : null}
        {c.storybook ? (
          <a href={`${STORYBOOK_URL}${c.storybook}`}>
            Storybook <ArrowUpRight className="ext" />
          </a>
        ) : null}
      </div>
      {c.cli ? <CopyAdd name={c.name} cli={c.cli} /> : null}
    </li>
  );
}

export function ComponentIndex() {
  const [query, setQuery] = React.useState("");
  const [group, setGroup] = React.useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const matches = (c: Entry) =>
    (!group || c.group === group) &&
    (!q ||
      c.name.toLowerCase().includes(q) ||
      c.slug.includes(q) ||
      c.description.toLowerCase().includes(q));
  const shown = data.components.filter(matches).length;

  return (
    <section className="gl-index" aria-labelledby="gl-index-title">
      <div className="gl-index-head">
        <h2 id="gl-index-title">All {data.count} components</h2>
        <div className="gl-filters">
          <label className="gl-search">
            <span className="visually-hidden">Filter components</span>
            <input
              id="gl-search"
              type="search"
              placeholder="Filter by name or purpose"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </label>
          <div className="gl-groups" role="group" aria-label="Show one kind">
            <button
              type="button"
              aria-pressed={group === null}
              onClick={() => setGroup(null)}
            >
              All
            </button>
            {GROUP_ORDER.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={group === g}
                onClick={() => setGroup(group === g ? null : g)}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
        <p className="gl-count" role="status">
          {shown === data.count
            ? `Showing all ${shown}`
            : `Showing ${shown} of ${data.count}`}
        </p>
      </div>

      {GROUP_ORDER.map((g) => {
        const items = data.components.filter((c) => c.group === g);
        const visible = items.filter(matches);
        return (
          <div key={g} className="gl-group" hidden={visible.length === 0}>
            <h3 className="gl-group-title">
              {g} <span>{items.length}</span>
            </h3>
            <ul className="gl-cards">
              {items.map((c) => (
                <React.Fragment key={c.name}>
                  {matches(c) ? <Card c={c} /> : null}
                </React.Fragment>
              ))}
            </ul>
          </div>
        );
      })}

      {shown === 0 ? (
        <p className="gl-empty">
          Nothing matches “{query}”. The <a href={STORYBOOK_URL}>Storybook</a>{" "}
          has every story, or try a shorter word.
        </p>
      ) : null}
    </section>
  );
}
