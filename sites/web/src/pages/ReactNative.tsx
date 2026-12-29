import type * as React from "react";
import { docs } from "../data/site";
import { chartsCode, composerCode, dataGridCode, documentPreviewCode, documentsCode, draftsCode, editorCode, iconsCode, markdownCode, reviewCode, signatureCode, sortableCode, uiCode, viewerCode, workflowCode } from "../react-native-page/examples";
import { reactNativeFaqs } from "../react-native-page/faq";
import { iconArt } from "../react-native-page/icon-art";
import CodeView from "../shell/CodeView";
import { CopyCommand } from "../shell/CopyCommand";
import { ArrowRight } from "../shell/icons";
import "../react-native-page/react-native-page.css";

/** An iPhone in front of an Android phone, both drawn with their outline on a see-through background. */
function Phones({ shot, alt, eager }: { shot: string; alt: string; eager?: boolean }) {
  return (
    <img
      className="rn-phones"
      src={`/react-native/${shot}.webp`}
      alt={alt}
      width={1064}
      height={1204}
      loading={eager ? undefined : "lazy"}
      decoding="async"
    />
  );
}

/** The editor in use. People who asked their device for less motion get a still picture. */
function EditorInUse() {
  return (
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet="/react-native/editor.webp" />
      <img
        className="rn-film"
        src="/react-native/editor.gif"
        alt="The editor on an iPhone and an Android phone: writing, a photo with its tools, cropping, a table, highlights, mentions, comments, suggested changes, dark mode and a toolbar of your own"
        width={720}
        height={800}
        loading="lazy"
        decoding="async"
      />
    </picture>
  );
}

/** What the toolbar turns into, one picture for each. */
const tools: { shot: string; title: string; body: string }[] = [
  { shot: "photo", title: "Photos", body: "Resize, replace, comment, caption, delete" },
  { shot: "crop", title: "Crop and rotate", body: "Drag the corners, turn or mirror the picture" },
  { shot: "table", title: "Tables", body: "Drag to resize, add and delete rows and columns" },
  { shot: "colors", title: "Colors", body: "Text color and highlight, or your own set" },
  { shot: "mention", title: "Mentions", body: "Type @ and choose a person" },
  { shot: "comment", title: "Comments", body: "Reply, edit and resolve on the text" },
  { shot: "review", title: "Suggested changes", body: "See who changed what, then accept or reject" },
  { shot: "custom", title: "Your own toolbar", body: "Choose the buttons, add yours, set the colors" },
  { shot: "dark", title: "Dark mode", body: "Follows the phone, or your setting" },
];

type Pack = {
  id: string;
  title: string;
  body: string;
  points: string[];
  command: string;
  file: string;
  code: string;
  docsLabel: string;
  art: React.ReactNode;
  extra?: React.ReactNode;
};

const packs: Pack[] = [
  {
    id: "editor",
    title: "Write, format and comment by touch",
    body: "The whole Editora editor, with bars made for thumbs. It reads and saves the same HTML as the web editor, so a text can move between the two.",
    points: [
      "Photos, tables, checklists, mentions and voice recordings",
      "Comments, tracked changes and writing together",
      "Keeps working when the phone is offline",
    ],
    command: "npx expo install react-native-webview @editora/react-native",
    file: "Note.tsx",
    code: editorCode,
    docsLabel: "Editor docs",
    art: <EditorInUse />,
  },
  {
    id: "viewer",
    title: "Show what people wrote on the web",
    body: "Give the viewer the HTML your editor saved. It draws native text and views, without a WebView, so it scrolls and reads aloud like the rest of the app.",
    points: [
      "Tables, checklists, pictures, video links, code and mentions",
      "Comments and tracked changes, shown in the text",
      "Links and pictures call your own code when tapped",
    ],
    command: "npm install @editora/react-native-viewer",
    file: "Post.tsx",
    code: viewerCode,
    docsLabel: "Viewer docs",
    art: <Phones shot="note" alt="A note with a checklist, a table and a quote: light on an iPhone, dark on an Android phone" />,
  },
  {
    id: "markdown",
    title: "Show AI answers while they are written",
    body: "Markdown becomes native text as it streams in. Half a link or half a table does not flash by as symbols, and only the end is drawn again.",
    points: [
      "Lists, tables, checklists, quotes, footnotes and formulas",
      "Code in color, with a copy button",
      "You decide which pictures may load",
    ],
    command: "npm install @editora/react-native-markdown",
    file: "Answer.tsx",
    code: markdownCode,
    docsLabel: "Markdown docs",
    art: <Phones shot="markdown" alt="An AI answer with a list, a table and code with a copy button: light on an iPhone, dark on an Android phone" />,
  },
  {
    id: "composer",
    title: "A message box for your chat",
    body: "It grows with the text and moves with the keyboard. A message that could not be sent comes back, with its files.",
    points: [
      "Mentions and commands from your own search",
      "Photos, files and voice notes, with upload progress",
      "Send turns into Stop while an AI answers",
    ],
    command: "npm install @editora/react-native-composer",
    file: "Chat.tsx",
    code: composerCode,
    docsLabel: "Message box docs",
    art: <Phones shot="composer" alt="The chat message box: a list of people after @ on an iPhone, and a photo and a file being uploaded on an Android phone" />,
  },
  {
    id: "drafts",
    title: "Nothing lost without a connection",
    body: "What people write is kept while they write it, and what they send waits for a connection. It has no look of its own: only functions and hooks.",
    points: [
      "Drafts are found again after a crash",
      "Finished uploads are not repeated",
      "Tells you when the server has a newer version",
    ],
    command: "npm install @editora/react-native-drafts",
    file: "outbox.ts",
    code: draftsCode,
    docsLabel: "Drafts and offline docs",
    art: <Phones shot="drafts" alt="Messages that wait for a connection in a chat on an iPhone, and a draft that was found again on an Android phone" />,
  },
  {
    id: "ai-review",
    title: "Let AI suggest, and people decide",
    body: "The model's answer arrives as small changes in the text. People accept or reject each one, and nothing is saved before they apply it.",
    points: [
      "Bold, links, tables and mentions stay as they were",
      "Changes appear while the model is still writing",
      "Your key stays on your server",
    ],
    command: "npm install @editora/react-native-ai-review",
    file: "Improve.tsx",
    code: reviewCode,
    docsLabel: "AI review docs",
    art: <Phones shot="review" alt="The review screen: four corrected words marked in the text, with buttons to accept or reject the current one" />,
  },
  {
    id: "documents",
    title: "Share it as PDF or Word",
    body: "The files are made on the phone. No server sees the text, and it works without a connection.",
    points: [
      "PDF with real, selectable text",
      "Word files with headings, lists, tables and comments",
      "Opens Word, Markdown, HTML and text files",
    ],
    command: "npx expo install expo-file-system expo-sharing @editora/react-native-documents",
    file: "files.ts",
    code: documentsCode,
    docsLabel: "Documents docs",
    art: <Phones shot="share" alt="A sheet with the choices PDF, Word and Markdown, and the share sheet of an iPhone with the finished PDF" />,
  },
  {
    id: "ui",
    title: "Build the screens around it",
    body: "24 components for the parts every app has. Set one brand color, and the kit works out readable shades for light and dark.",
    points: [
      "Fields, sheets, dialogs, menus, lists and toasts",
      "Date and time pickers in the phone's language and calendar",
      "Right-to-left layouts and screen readers",
    ],
    command: "npm install @editora/react-native-ui",
    file: "App.tsx",
    code: uiCode,
    docsLabel: "UI kit docs",
    art: <Phones shot="form" alt="A form with a text field, a choice of rooms, a date, a checkbox, a switch and a button, and its calendar" />,
  },
  {
    id: "sortable",
    title: "Lists people put in order",
    body: "Hold an item and move it: in a list, a grid of photos, tags, or a board with columns. The screen scrolls along when it comes near an edge.",
    points: [
      "Between lists, and several selected items at once",
      "Your server can still say no, and the item goes back",
      "Works with a screen reader, without dragging",
    ],
    command: "npm install @editora/react-native-sortable",
    file: "Tasks.tsx",
    code: sortableCode,
    docsLabel: "Drag and drop docs",
    art: <Phones shot="sortable" alt="A card held between two columns of a board on an iPhone, and a photo held over an album with tags on an Android phone" />,
  },
  {
    id: "charts",
    title: "Charts for a thumb",
    body: "Slide along a chart to read it. Long ones scroll and zoom, and the page around them still moves up and down.",
    points: [
      "Lines, areas, bars, scatter, candlesticks, donuts and radar",
      "Gauges, heat maps, a year of days, and sparklines for lists",
      "Dark mode, large text, screen readers, and a table of the numbers",
    ],
    command: "npm install @editora/react-native-charts",
    file: "Revenue.tsx",
    code: chartsCode,
    docsLabel: "Charts docs",
    art: <Phones shot="charts" alt="An area chart, two gauges and stacked bars on an iPhone, and candlesticks, sparklines and a calendar of colored days on an Android phone" />,
  },
  {
    id: "data-grid",
    title: "A real table on a small screen",
    body: "Thousands of rows and dozens of columns, and the name stays in sight. People find, sort and correct what they need without waiting for the laptop.",
    points: [
      "Several sorts, a filter for each column, groups with subtotals",
      "Edit, copy, paste and fill like in a spreadsheet, with undo",
      "Share it as CSV or Excel, and read files back in",
    ],
    command: "npm install @editora/react-native-data-grid",
    file: "Orders.tsx",
    code: dataGridCode,
    docsLabel: "Data grid docs",
    art: <Phones shot="data-grid" alt="A table of orders with colored states and bars behind the totals on an iPhone, and orders grouped by city with subtotals on an Android phone" />,
  },
  {
    id: "workflow",
    title: "Automations, built with a finger",
    body: "Pan, pinch, hold a step to move it, and pull a line to the next one. The workflows are the same as in the web builder, so people go on where they left off.",
    points: [
      "Conditions, settings for each step, and a list of what is missing",
      "Watch a run live, with the result and time of each step",
      "Run on your server or on the phone, and wait for an answer",
    ],
    command: "npx expo install react-native-svg @editora/react-native-workflow",
    file: "Automation.tsx",
    code: workflowCode,
    docsLabel: "Workflow docs",
    art: <Phones shot="workflow" alt="A workflow with a condition and two ways in the editor on an iPhone, and a finished run with the result of each step on an Android phone" />,
  },
  {
    id: "signature",
    title: "Sign here, without a WebView",
    body: "The page stays still while someone signs, also inside tabs and long forms. What was drawn is plain data, sharp at any size.",
    points: [
      "A form field that opens a pad as large as the screen",
      "Pen, marker, eraser and colors, also on a photo",
      "PNG and SVG, on the phone or on your server",
    ],
    command: "npx expo install react-native-svg @editora/react-native-signature",
    file: "Consent.tsx",
    code: signatureCode,
    docsLabel: "Signature docs",
    art: <Phones shot="signature" alt="A delivery form with a signature on an iPhone, and a photo with a red circle and an arrow drawn on it on an Android phone" />,
  },
  {
    id: "document-preview",
    title: "Open the attachment right there",
    body: "An invoice, a contract or a table opens inside your app. People do not have to leave it, and no file goes to a server.",
    points: [
      "PDF, Word, Markdown, HTML, CSV, code, text and pictures",
      "Search with next and previous, zoom, page numbers and contents",
      "Dark mode, large text, screen readers, and passwords for PDF files",
    ],
    command: "npx expo install react-native-webview @editora/react-native-document-preview",
    file: "Invoice.tsx",
    code: documentPreviewCode,
    docsLabel: "Document preview docs",
    art: <Phones shot="document-preview" alt="A PDF report with a search on an iPhone, and Markdown in the dark theme on an Android phone" />,
  },
  {
    id: "icons",
    title: "504 icons, and only the ones you use",
    body: "Outline, solid and duotone. Each icon is its own file, so an app with ten icons ships ten.",
    points: [
      "Any size, color and line width",
      "One provider sets the defaults for a whole screen",
      "Arrows turn around in right-to-left apps",
    ],
    command: "npx expo install react-native-svg @editora/react-native-icons",
    file: "Actions.tsx",
    code: iconsCode,
    docsLabel: "Icons docs",
    art: (
      <Phones shot="icons" alt="The icons on two phones: solid in blue and in red" />
    ),
    extra: (
      <ul className="rn-icons" aria-label="Some of the icons">
        {iconArt.map(([name, svg]) => (
          <li key={name}>
            <span aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
            <span>{name}</span>
          </li>
        ))}
      </ul>
    ),
  },
];

export default function ReactNative() {
  return (
    <div className="frame rn-page">
      <div className="rn-hero">
        <div className="page-head">
          <span className="eyebrow">React Native and Expo</span>
          <h1>
            Rich text for React Native, <mark>made for thumbs</mark>
          </h1>
          <p className="lede">
            An editor to write with, a viewer to read with, AI answers and chat, offline sending, PDF and Word files,
            drag and drop, charts, data grids, workflows, signatures, a UI kit and icons. Fifteen free packages for iOS and
            Android. Use one, or all of them.
          </p>
          <div className="actions">
            <a className="btn primary" href={docs("react-native/overview")}>
              Get started <ArrowRight />
            </a>
            <a className="btn" href={docs("react-native/build-a-notes-app")}>
              Build a notes app
            </a>
          </div>
          <nav className="rn-jump" aria-label="Packages on this page">
            <a href="#editor">Editor</a>
            <a href="#viewer">Viewer</a>
            <a href="#markdown">Markdown</a>
            <a href="#composer">Chat</a>
            <a href="#drafts">Offline</a>
            <a href="#ai-review">AI review</a>
            <a href="#documents">Documents</a>
            <a href="#ui">UI kit</a>
            <a href="#sortable">Drag and drop</a>
            <a href="#charts">Charts</a>
            <a href="#data-grid">Data grid</a>
            <a href="#workflow">Workflows</a>
            <a href="#signature">Signature</a>
            <a href="#icons">Icons</a>
          </nav>
        </div>
        <div className="rn-stage">
          <Phones eager shot="hero" alt="A note with a photo and its toolbar on an iPhone, and a checklist with the keyboard open on an Android phone" />
        </div>
      </div>

      {packs.map((p) => (
        <section key={p.id} id={p.id} className="rn-pack" aria-labelledby={`${p.id}-title`}>
          <div className="rn-main">
            <div className="rn-art">{p.art}</div>
            <div className="rn-copy">
              <h2 id={`${p.id}-title`}>{p.title}</h2>
              <p>{p.body}</p>
              <ul className="rn-points">
                {p.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              {p.extra}
              <CopyCommand command={p.command} />
              <CodeView filename={p.file} code={p.code} />
              <a className="text-link" href={docs(`react-native/${p.id}`)}>
                {p.docsLabel} <ArrowRight />
              </a>
            </div>
          </div>
          {p.id === "editor" ? (
            <ul className="rn-tools" aria-label="The tools of the editor">
              {tools.map((t) => (
                <li key={t.shot}>
                  <img
                    src={`/react-native/editor-${t.shot}.webp`}
                    alt={`${t.title} on an iPhone and an Android phone`}
                    width={1000}
                    height={960}
                    loading="lazy"
                    decoding="async"
                  />
                  <h3>{t.title}</h3>
                  <p>{t.body}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}

      <section className="rn-together" aria-labelledby="rn-together-title">
        <h2 id="rn-together-title">See them in one app</h2>
        <p>
          Sitebook is an app for people who service heating, water and alarms: reports, signatures, chat, a plan and
          more. Download it for Android, or read its code. The tutorial builds a smaller notes app step by step, with
          the full code of every file.
        </p>
        <div className="actions">
          <a className="btn primary" href="/react-native/example-app/">
            Try the example app <ArrowRight />
          </a>
          <a className="btn" href={docs("react-native/build-a-notes-app")}>
            Build the notes app
          </a>
        </div>
        <dl className="rn-needs">
          <div>
            <dt>React Native</dt>
            <dd>0.76 or later</dd>
          </div>
          <div>
            <dt>React</dt>
            <dd>18 or later</dd>
          </div>
          <div>
            <dt>Expo</dt>
            <dd>Works in Expo Go</dd>
          </div>
          <div>
            <dt>License</dt>
            <dd>MIT</dd>
          </div>
        </dl>
      </section>

      <section className="rn-faq" aria-labelledby="rn-faq-title">
        <h2 id="rn-faq-title">Questions about React Native</h2>
        <dl>
          {reactNativeFaqs.map((f) => (
            <div key={f.q}>
              <dt>{f.q}</dt>
              <dd>
                {f.a}
                {f.link ? (
                  <>
                    {" "}
                    <a href={f.link.href}>{f.link.label}</a>
                  </>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
