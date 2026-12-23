import * as React from "react";
import { docs } from "../data/site";
import { PLAYGROUND_HTML } from "../editor-page/doc";
import { CopyCommand } from "../shell/CopyCommand";
import { useSiteMeta } from "../shell/SiteMetaContext";
import "../editor-page/editor-page.css";

type PresetId = "essentials" | "lite" | "full";

const PRESETS: {
  id: PresetId;
  name: string;
  summary: string;
  load: () => Promise<{
    default: React.ComponentType<{
      value: string;
      onChange: (html: string) => void;
    }>;
    names: string[];
  }>;
  code: string;
}[] = [
  {
    id: "essentials",
    name: "Essentials",
    summary:
      "Headings, marks, lists, quotes, links, history, find and replace, markdown shortcuts.",
    load: () => import("../editor-page/presets/Essentials"),
    code: `import { EditoraEditor } from "@editora/react";
import {
  BoldPlugin, ItalicPlugin, UnderlinePlugin, StrikethroughPlugin,
  HeadingPlugin, ListPlugin, BlockquotePlugin, LinkPlugin, HistoryPlugin,
} from "@editora/plugins/lite";
import { FindReplacePlugin } from "@editora/plugins/find-replace";
import { MarkdownShortcutsPlugin } from "@editora/plugins/markdown-shortcuts";
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";

const plugins = [
  HeadingPlugin(), BoldPlugin(), ItalicPlugin(), UnderlinePlugin(), StrikethroughPlugin(),
  ListPlugin(), BlockquotePlugin(), LinkPlugin(), HistoryPlugin(),
  FindReplacePlugin(), MarkdownShortcutsPlugin(),
];

export function Editor() {
  return <EditoraEditor plugins={plugins} defaultValue="<p>Hello</p>" />;
}`,
  },
  {
    id: "lite",
    name: "Lite",
    summary:
      "Every common plugin: tables, colours, fonts, alignment, images, checklists and more.",
    load: () => import("../editor-page/presets/Lite"),
    code: `import { EditoraEditor } from "@editora/react";
import * as lite from "@editora/plugins/lite";
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";

// Every plugin in the lite entry. In an app, import only the ones you use.
const plugins = Object.entries(lite)
  .filter(([name]) => name.endsWith("Plugin"))
  .map(([, Plugin]) => Plugin());

export function Editor() {
  return <EditoraEditor plugins={plugins} defaultValue="<p>Hello</p>" />;
}`,
  },
  {
    id: "full",
    name: "Everything",
    summary:
      "Lite plus review, workflow and structured authoring: track changes, comments, templates, math, PII redaction.",
    load: () => import("../editor-page/presets/Full"),
    code: `import { EditoraEditor } from "@editora/react";
import * as all from "@editora/plugins";
import "@editora/themes/themes/default.css";
import "@editora/plugins/styles.css";

// Every plugin except real-time collaboration, which needs a sync server.
const plugins = Object.entries(all)
  .filter(([name]) => name.endsWith("Plugin") && name !== "CollaborationPlugin")
  .map(([, Plugin]) => Plugin());

export function Editor() {
  return <EditoraEditor plugins={plugins} defaultValue="<p>Hello</p>" />;
}`,
  },
];

type Side = "html" | "code";

function formatHtml(html: string) {
  // One block per line is enough to read the output; this is not a full pretty-printer.
  return html
    .replace(/></g, ">\n<")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export default function EditorPage() {
  const meta = useSiteMeta();
  const [preset, setPreset] = React.useState<PresetId>("essentials");
  const [html, setHtml] = React.useState(PLAYGROUND_HTML);
  const [side, setSide] = React.useState<Side>("html");
  const [loaded, setLoaded] = React.useState<{
    id: PresetId;
    Component: React.ComponentType<{
      value: string;
      onChange: (html: string) => void;
    }>;
    names: string[];
  } | null>(null);
  const [loading, setLoading] = React.useState(true);
  const htmlRef = React.useRef(html);
  htmlRef.current = html;

  React.useEffect(() => {
    let live = true;
    setLoading(true);
    PRESETS.find((p) => p.id === preset)!
      .load()
      .then((mod) => {
        if (!live) return;
        setLoaded({ id: preset, Component: mod.default, names: mod.names });
        setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [preset]);

  const current = PRESETS.find((p) => p.id === preset)!;
  const facts = meta.presets?.[preset];

  return (
    <div className="frame playground">
      <header className="page-head">
        <span className="eyebrow">Editor</span>
        <h1>
          Try the rich text editor <mark>before</mark> you install it
        </h1>
        <p className="lede">
          Pick a preset and the editor reloads with those plugins and keeps your
          text. Each size is what that preset adds to a page, gzipped, measured
          when this site was built. Prefer Markdown?{" "}
          <a href="/markdown/">Try the Markdown editor</a>.
        </p>
      </header>

      <fieldset className="pg-presets">
        <legend className="visually-hidden">Plugin preset</legend>
        {PRESETS.map((p) => {
          const f = meta.presets?.[p.id];
          return (
            <label key={p.id} className="pg-preset">
              <input
                type="radio"
                name="pg-preset"
                value={p.id}
                checked={preset === p.id}
                onChange={() => setPreset(p.id)}
              />
              <span className="pg-preset-body">
                <span className="pg-preset-name">{p.name}</span>
                <span className="pg-preset-facts">
                  {f ? `${f.count} plugins` : ""}
                  {f?.kb ? ` · ${f.kb} KB` : ""}
                </span>
                <span className="pg-preset-summary">{p.summary}</span>
              </span>
            </label>
          );
        })}
      </fieldset>

      <div className="pg-work">
        <div className="pg-stage" aria-busy={loading}>
          {loaded ? (
            // Keyed by preset, so switching mounts a fresh editor that starts from the current HTML.
            <loaded.Component
              key={loaded.id}
              value={htmlRef.current}
              onChange={setHtml}
            />
          ) : (
            <div className="pg-wait">Loading the editor…</div>
          )}
          {loading && loaded ? (
            <div className="pg-switching">Loading {current.name}…</div>
          ) : null}
        </div>

        <aside className="pg-side" aria-label="Output">
          <div className="pg-side-tabs" role="tablist" aria-label="Output">
            {(["html", "code"] as Side[]).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`pg-tab-${id}`}
                aria-selected={side === id}
                aria-controls="pg-side-panel"
                tabIndex={side === id ? 0 : -1}
                onClick={() => setSide(id)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                    e.preventDefault();
                    const next = side === "html" ? "code" : "html";
                    setSide(next);
                    document.getElementById(`pg-tab-${next}`)?.focus();
                  }
                }}
              >
                {id === "html" ? "HTML output" : "Code"}
              </button>
            ))}
          </div>
          <div
            id="pg-side-panel"
            role="tabpanel"
            aria-labelledby={`pg-tab-${side}`}
            className="pg-side-panel"
            tabIndex={0}
          >
            <pre>
              <code>{side === "html" ? formatHtml(html) : current.code}</code>
            </pre>
          </div>
        </aside>
      </div>

      <section className="pg-included" aria-labelledby="pg-included-title">
        <h2 id="pg-included-title">
          In {current.name}
          {facts ? ` (${facts.count})` : ""}
        </h2>
        {loaded?.id === preset ? (
          <ul>
            {loaded.names.map((n) => (
              <li key={n}>
                <code>{n}</code>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pg-wait-line">Loading the list…</p>
        )}
        <p className="pg-note">
          Sizes include the editor core, the React wrapper, these plugins and
          their styles, not React itself. Every entry point tree-shakes, so in
          your app you pay for the plugins you import.{" "}
          <a href={docs("packages/plugins")}>Plugin catalogue</a>.
        </p>
        <CopyCommand command="npx @editora/cli add editor" />
      </section>
    </div>
  );
}
