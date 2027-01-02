import { guides, guidePath } from "../guides";
import "../guides/guides.css";
import { docs, DOCS_URL, GITHUB_URL, STORYBOOK_URL } from "../data/site";
import { CopyCommand } from "../shell/CopyCommand";
import { ArrowRight, ArrowUpRight } from "../shell/icons";
import { useSiteMeta } from "../shell/SiteMetaContext";
import { faqs } from "../data/faq";

const npm = (pkg: string) => `https://www.npmjs.com/package/${pkg}`;

export function Proof() {
  const { editorKb } = useSiteMeta();
  const stats = [
    {
      value: editorKb ? `${editorKb} KB` : "64 KB",
      label: editorKb
        ? "The editor at the top of this page, gzipped: core, 11 plugins and styles. Measured when this page was built."
        : "A quick-start editor, gzipped, stylesheet included.",
      href: docs("packages/plugins"),
    },
    {
      value: "10.5 KB",
      label:
        "One ui-react Button, gzipped, React not counted. Each component brings only what it renders.",
      href: npm("@editora/ui-react"),
    },
    {
      value: "60",
      label:
        "Editor plugins, from bold to track changes, PII redaction and translation workflow.",
      href: docs("packages/plugins"),
    },
    {
      value: "MIT",
      label:
        "Free for any use. Typed packages that also import and render on the server.",
      href: `${GITHUB_URL}/blob/main/LICENSE`,
    },
  ];
  return (
    <section className="home-section proof" aria-label="Facts">
      <ul className="proof-grid">
        {stats.map((s) => (
          <li key={s.value}>
            <a href={s.href}>
              <span className="proof-value">{s.value}</span>
              <span className="proof-label">{s.label}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const presets = [
  {
    name: "Lite",
    path: "@editora/plugins/lite",
    count: "31 plugins",
    body: "Formatting, headings, lists, links, tables, colours, fonts, history, find and replace, markdown shortcuts.",
  },
  {
    name: "Enterprise",
    path: "@editora/plugins/enterprise",
    count: "22 plugins",
    body: "Track changes, comments, approval workflow, version diff, PII redaction, translation, document schema, citations.",
  },
  {
    name: "One at a time",
    path: "@editora/plugins/<name>",
    count: "Any plugin",
    body: "Import only the plugins you use. Six common ones (bold, italic, headings, lists, links, history) cost 20 KB gzipped.",
  },
];

export function Presets() {
  return (
    <section className="home-section presets" aria-labelledby="presets-title">
      <div className="section-head">
        <div className="section-title">
          <span className="eyebrow">Editor</span>
          <h2 id="presets-title">
            Start small, <mark>add as you go</mark>
          </h2>
        </div>
        <div className="section-intro">
          <p className="lede">
            Every entry point tree-shakes: your bundle gets the plugins you
            import, whichever entry they come from. The enterprise plugins are
            free too.
          </p>
          <a className="text-link" href="/editor/">
            Compare presets in the editor playground <ArrowRight />
          </a>
        </div>
      </div>
      <ul className="preset-grid">
        {presets.map((p) => (
          <li key={p.name} className="preset">
            <span className="preset-count">{p.count}</span>
            <h3>{p.name}</h3>
            <code className="preset-path">{p.path}</code>
            <p>{p.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Pkg = { name: string; body: string; docs?: string; story?: boolean };

// Six packages in every group: the three cards stand side by side and share their row lines, so a
// group with fewer or more would leave a hole.
const groups: { title: string; packages: Pkg[] }[] = [
  {
    title: "Editor",
    packages: [
      {
        name: "@editora/core",
        body: "The editor engine and the <editora-editor> web component.",
        docs: docs("packages/core"),
      },
      {
        name: "@editora/react",
        body: "The React editor, controlled or uncontrolled, server-render safe.",
        docs: docs("packages/react"),
      },
      {
        name: "@editora/plugins",
        body: "60 plugins with lite, enterprise and per-plugin entry points.",
        docs: docs("packages/plugins"),
      },
      {
        name: "@editora/themes",
        body: "Default, dark and custom editor themes.",
        docs: docs("packages/themes"),
      },
      {
        name: "@editora/markdown-editor",
        body: "Write Markdown with a live preview beside it.",
        docs: docs("packages/markdown-editor"),
      },
      {
        name: "@editora/light-code-editor",
        body: "A small code editor with highlighting, search and folding.",
        docs: docs("packages/light-code-editor"),
      },
    ],
  },
  {
    title: "UI kit",
    packages: [
      {
        name: "@editora/ui-react",
        body: "150+ React components, blocks and headless hooks.",
        docs: docs("ui-react"),
        story: true,
      },
      {
        name: "@editora/ui-core",
        body: "The same components as framework-free web components.",
        docs: docs("ui-core"),
        story: true,
      },
      {
        name: "@editora/icons",
        body: "The icon set, with React components in @editora/react-icons.",
        docs: docs("packages/icons"),
      },
      {
        name: "@editora/toast",
        body: "Toasts with a promise API, keyboard support and React bindings.",
        docs: docs("toast"),
      },
      {
        name: "@editora/workflow",
        body: "A workflow builder with a branching canvas and a run view.",
        docs: docs("workflow"),
      },
      {
        name: "@editora/cli",
        body: "Adds editors, components and blocks to your project.",
        docs: docs("reference/cli"),
      },
    ],
  },
  {
    title: "Content tools",
    packages: [
      {
        name: "@editora/pdf",
        body: "PDF files with real text, formulas and sharp SVG, tagged for screen readers.",
        docs: docs("content-tools/pdf"),
      },
      {
        name: "@editora/docx",
        body: "Import and export Word documents, with no dependencies.",
        docs: docs("content-tools/docx"),
      },
      {
        name: "@editora/paste-cleaner",
        body: "Clean paste from Word, Google Docs and the web.",
        docs: docs("content-tools/paste-cleaner"),
      },
      {
        name: "@editora/content-a11y",
        body: "Accessibility checks and fixes for authored content.",
        docs: docs("content-tools/content-a11y"),
      },
      {
        name: "@editora/email-html",
        body: "Turn editor HTML into email-client-safe HTML.",
        docs: docs("content-tools/email-html"),
      },
      {
        name: "@editora/ai-review",
        body: "AI review suggestions with your own model or Ollama.",
        docs: docs("content-tools/ai-review"),
      },
    ],
  },
];

// Shown in two columns: an even number keeps them ending on the same line.
const nativePackages: Pkg[] = [
  {
    name: "@editora/react-native",
    body: "The editor for iOS and Android, with a native toolbar.",
    docs: docs("react-native/editor"),
  },
  {
    name: "@editora/react-native-viewer",
    body: "Shows saved rich text as native text and views, without a WebView.",
    docs: docs("react-native/viewer"),
  },
  {
    name: "@editora/react-native-markdown",
    body: "Markdown and AI answers as native text, while they are written.",
    docs: docs("react-native/markdown"),
  },
  {
    name: "@editora/react-native-composer",
    body: "The message box of a chat, with mentions, files and voice notes.",
    docs: docs("react-native/composer"),
  },
  {
    name: "@editora/react-native-drafts",
    body: "Keeps drafts, and sends when there is a connection.",
    docs: docs("react-native/drafts"),
  },
  {
    name: "@editora/react-native-ai-review",
    body: "A screen where people accept or reject what AI changed.",
    docs: docs("react-native/ai-review"),
  },
  {
    name: "@editora/react-native-documents",
    body: "PDF, Word and Markdown files, made and opened on the phone.",
    docs: docs("react-native/documents"),
  },
  {
    name: "@editora/react-native-ui",
    body: "24 components with date pickers, sheets, toasts and one theme.",
    docs: docs("react-native/ui"),
  },
  {
    name: "@editora/react-native-sortable",
    body: "Lists, grids, tags and boards that people put in order by hand.",
    docs: docs("react-native/sortable"),
  },
  {
    name: "@editora/react-native-charts",
    body: "Lines, bars, candlesticks, donuts, gauges, heat maps and sparklines.",
    docs: docs("react-native/charts"),
  },
  {
    name: "@editora/react-native-data-grid",
    body: "Thousands of rows to sort, filter, group and edit, with CSV and Excel.",
    docs: docs("react-native/data-grid"),
  },
  {
    name: "@editora/react-native-workflow",
    body: "Workflows people build with a finger, and how each run went.",
    docs: docs("react-native/workflow"),
  },
  {
    name: "@editora/react-native-signature",
    body: "Signatures, and drawings on photos, saved as PNG or SVG.",
    docs: docs("react-native/signature"),
  },
  {
    name: "@editora/react-native-document-preview",
    body: "PDF, Word, Markdown, CSV, code and pictures, shown inside the app.",
    docs: docs("react-native/document-preview"),
  },
  {
    name: "@editora/react-native-icons",
    body: "504 icons, imported one by one.",
    docs: docs("react-native/icons"),
  },
];

function PackageRow({ pkg }: { pkg: Pkg }) {
  return (
    <li className="pkg">
      <div className="pkg-top">
        <code>{pkg.name}</code>
        <span className="pkg-links">
          {pkg.docs ? <a href={pkg.docs}>Docs</a> : null}
          <a href={npm(pkg.name)}>npm</a>
          {pkg.story ? <a href={STORYBOOK_URL}>Storybook</a> : null}
        </span>
      </div>
      <p>{pkg.body}</p>
    </li>
  );
}

export function Ecosystem() {
  return (
    <section className="home-section ecosystem" aria-labelledby="eco-title">
      <div className="section-head">
        <div className="section-title">
          <span className="eyebrow">Packages</span>
          <h2 id="eco-title">
            One system, <mark>use any part</mark>
          </h2>
        </div>
        <div className="section-intro">
          <p className="lede">
            The editor and the UI kit share tokens, icons and themes, and each
            package works on its own.
          </p>
        </div>
      </div>
      <div className="eco-groups">
        {groups.map((g) => (
          <div key={g.title} className="eco-group">
            <h3>{g.title}</h3>
            <ul>
              {g.packages.map((p) => (
                <PackageRow key={p.name} pkg={p} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="eco-native">
        <div className="eco-native-copy">
          <h3>React Native</h3>
          <p>
            The editor, a UI kit and the parts around them, for iOS and Android.
            Works in Expo and plain React Native.
          </p>
          <a className="text-link" href="/react-native/">
            See them on a phone <ArrowRight />
          </a>
          <img
            src="/react-native/hero.webp"
            width={1064}
            height={1204}
            loading="lazy"
            decoding="async"
            alt="The editor on an iPhone, with a photo selected, and on an Android phone, with a checklist and the keyboard open"
          />
        </div>
        <ul>
          {nativePackages.map((p) => (
            <PackageRow key={p.name} pkg={p} />
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Learn() {
  return (
    <section className="home-section" aria-labelledby="learn-title">
      <div className="section-head">
        <div className="section-title">
          <span className="eyebrow">Guides</span>
          <h2 id="learn-title">What we learned building it</h2>
        </div>
        <div className="section-intro">
          <p className="lede">
            Tested answers to problems every editor on the web has, whichever
            one you use. <a href="/guides/">All guides</a>
          </p>
        </div>
      </div>
      <ul className="guide-list">
        {guides.slice(0, 3).map((g) => (
          <li key={g.slug}>
            <h3>
              <a href={guidePath(g.slug)}>{g.title}</a>
            </h3>
            <p>{g.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ForAI() {
  const items = [
    {
      label: "components.json",
      body: "Every component's package, name, docs page and Storybook story, for code generators.",
      href: `${DOCS_URL}/components.json`,
    },
    {
      label: "llms.txt",
      body: "The docs in one plain-text file for language models.",
      href: `${DOCS_URL}/llms.txt`,
    },
    {
      label: "AI guide",
      body: "How to ask an assistant for Editora code that runs the first time.",
      href: docs("ai-usage"),
    },
  ];
  return (
    <section className="home-section for-ai" aria-labelledby="ai-title">
      <div className="ai-copy">
        <span className="eyebrow">For AI assistants</span>
        <h2 id="ai-title">Your assistant can read the catalogue</h2>
        <p className="lede">
          Run the MCP server and your coding assistant can search the
          components, read their docs and copy their source into your project.
        </p>
        <CopyCommand command="npx @editora/cli mcp" />
      </div>
      <ul className="ai-links">
        {items.map((i) => (
          <li key={i.label}>
            <a href={i.href}>
              <code>{i.label}</code>
              <span>{i.body}</span>
              <ArrowUpRight className="ext" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Closing() {
  return (
    <section className="home-section closing" aria-labelledby="closing-title">
      <h2 id="closing-title">
        Add an editor in <mark>one command</mark>
      </h2>
      <p className="lede">
        The CLI finds your package manager, installs what the editor needs and
        shows the code to paste.
      </p>
      <CopyCommand command="npx @editora/cli add editor" />
      <div className="actions">
        <a className="btn primary" href={docs("getting-started/quick-start")}>
          Read the quick start <ArrowRight />
        </a>
        <a className="btn" href={GITHUB_URL}>
          View on GitHub
        </a>
      </div>
    </section>
  );
}

export function Faq() {
  const { editorKb } = useSiteMeta();
  return (
    <section className="home-section faq" aria-labelledby="faq-title">
      <div className="section-head">
        <span className="eyebrow">Questions</span>
        <h2 id="faq-title">
          Before you <mark>choose</mark>
        </h2>
        <p className="lede">
          Something else on your mind? Ask on the{" "}
          <a href="/support/">support page</a>.
        </p>
      </div>
      <div className="faq-list">
        {faqs(editorKb).map((f) => (
          <details key={f.q} className="faq-item">
            <summary>
              <h3>{f.q}</h3>
            </summary>
            <p>
              {f.a}
              {f.link ? (
                <>
                  {" "}
                  <a href={f.link.href}>{f.link.label}</a>.
                </>
              ) : null}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
