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

      <section className="pg-notes" aria-labelledby="pg-notes-title">
        <h2 id="pg-notes-title">What to try here</h2>
        <p>
          The panel next to the editor shows the HTML that your app would save.
          It changes with every key press, so you can see exactly what each
          button does.
        </p>
        <ul>
          <li>
            <strong>Paste something real.</strong> Copy a page with a list and a
            table from Word or Google Docs, and read the HTML that comes out.{" "}
            <a href="/guides/paste-from-word/">What happens in a paste</a>{" "}
            explains what to look for.
          </li>
          <li>
            <strong>Join two blocks.</strong> Put the caret at the start of a
            paragraph with bold text below a heading, and press Backspace. In a
            plain editable element,{" "}
            <a href="/guides/browser-differences/">
              Firefox loses part of that line
            </a>
            .
          </li>
          <li>
            <strong>Type Markdown.</strong> In Essentials, <code>##</code> and a
            space starts a heading, and a dash and a space starts a list.
          </li>
          <li>
            <strong>Use only the keyboard.</strong> Reach the toolbar, move
            through its buttons and return to the text.
          </li>
        </ul>
        <h2>Which preset fits</h2>
        <p>
          Start with Essentials for comments, notes and messages: people write
          short texts there and rarely miss a table. Lite suits articles, help
          pages and descriptions, where writers need tables, images and
          alignment. Everything is for trying features out. Few apps need
          both math and comments, so pick from the list and import the plugins
          by name.
        </p>
        <p>
          The step from one preset to the next costs download time for every
          visitor. <a href="/guides/editor-bundle-size/">How big is a rich text
          editor?</a> shows how to measure that in your own app and how to load
          the editor only when someone wants to write.
        </p>
      </section>
    </div>
  );
}
