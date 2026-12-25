import type * as React from "react";
import { docs } from "../data/site";
import { documentsCode, editorCode, iconsCode, reviewCode, uiCode, viewerCode } from "../react-native-page/examples";
import { reactNativeFaqs } from "../react-native-page/faq";
import { iconArt } from "../react-native-page/icon-art";
import CodeView from "../shell/CodeView";
import { CopyCommand } from "../shell/CopyCommand";
import { ArrowRight } from "../shell/icons";
import "../react-native-page/react-native-page.css";

/** A screenshot of a phone. The light one shows on the light site and the dark one on the dark site. */
function Phone({ shot, alt, eager }: { shot: string; alt: string; eager?: boolean }) {
  return (
    <div className="rn-phone">
      {(["light", "dark"] as const).map((mode) => (
        <img
          key={mode}
          className={`rn-shot-${mode}`}
          src={`/react-native/${shot}-${mode}.webp`}
          alt={alt}
          width={600}
          height={1300}
          loading={eager ? undefined : "lazy"}
          decoding="async"
        />
      ))}
    </div>
  );
}

/** The editor in use. People who asked their device for less motion get a still picture. */
function EditorInUse({ eager }: { eager?: boolean }) {
  return (
    <div className="rn-phone">
      <picture>
        <source media="(prefers-reduced-motion: reduce)" srcSet="/react-native/editor.webp" />
        <img
          src="/react-native/editor.gif"
          alt="Writing a note on the phone: a heading, bold text, a checklist, a highlighted word and a ticked box"
          width={360}
          height={780}
          loading={eager ? undefined : "lazy"}
          decoding="async"
        />
      </picture>
    </div>
  );
}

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
    art: <Phone shot="note" alt="A note with headings, a mention, a checklist, a table and a quote, drawn by the viewer" />,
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
    art: <Phone shot="review" alt="The review screen: four corrected words marked in the text, with buttons to accept or reject the current one" />,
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
    art: <Phone shot="share" alt="A sheet with the choices PDF, Word and Markdown over a note" />,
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
    art: <Phone shot="form" alt="A form with a text field, a switch, date and time fields, a list of guests and buttons" />,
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
            An editor to write with, a viewer to read with, AI review, PDF and Word files, a UI kit and icons. Six
            free packages for iOS and Android. Use one, or all of them.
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
            <a href="#ai-review">AI review</a>
            <a href="#documents">Documents</a>
            <a href="#ui">UI kit</a>
            <a href="#icons">Icons</a>
          </nav>
        </div>
        <div className="rn-stage">
          <Phone eager shot="review" alt="The AI review screen with corrections marked in a note" />
          <EditorInUse eager />
        </div>
      </div>

      {packs.map((p) => (
        <section key={p.id} id={p.id} className="rn-pack" aria-labelledby={`${p.id}-title`}>
          <div className="rn-art">{p.art}</div>
          <div className="rn-copy">
            <h2 id={`${p.id}-title`}>{p.title}</h2>
            <p>{p.body}</p>
            <ul className="rn-points">
              {p.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <CopyCommand command={p.command} />
            <CodeView filename={p.file} code={p.code} />
            <a className="text-link" href={docs(`react-native/${p.id}`)}>
              {p.docsLabel} <ArrowRight />
            </a>
          </div>
        </section>
      ))}

      <section className="rn-together" aria-labelledby="rn-together-title">
        <h2 id="rn-together-title">See them in one app</h2>
        <p>
          Most pictures on this page come from a small notes app. The tutorial builds it step by step, with the full
          code of every file.
        </p>
        <a className="btn primary" href={docs("react-native/build-a-notes-app")}>
          Build the notes app <ArrowRight />
        </a>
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
