import * as React from "react";
import { docs } from "../data/site";
import CodeView from "../shell/CodeView";
import { markdownFaqs } from "../markdown-page/faq";
import { CopyCommand } from "../shell/CopyCommand";
import "../markdown-page/markdown-page.css";

const CODE = `import { useState } from "react";
import { MarkdownEditor } from "@editora/markdown-editor";
import "@editora/themes/themes/default.css";
import "@editora/light-code-editor/light-code-editor.css";

export function Notes() {
  const [text, setText] = useState("# Hello");

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "notes.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };

  return (
    <>
      <MarkdownEditor value={text} onChange={setText} height={560} />
      <button type="button" onClick={download}>Download .md</button>
    </>
  );
}
`;

export default function MarkdownPage() {
  const [Workspace, setWorkspace] = React.useState<React.ComponentType | null>(
    null,
  );
  const [failed, setFailed] = React.useState(false);

  // The editor needs the browser, and is large, so it loads after the page has been shown.
  React.useEffect(() => {
    let live = true;
    import("../markdown-page/Workspace").then(
      (m) => live && setWorkspace(() => m.default),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="frame mdp">
      <header className="page-head">
        <span className="eyebrow">Markdown</span>
        <h1>
          <mark>WYSIWYG</mark> Markdown editor
        </h1>
        <p className="lede">
          A free online Markdown editor with live preview. Edit rich text or the
          Markdown source, then export to .md, HTML or PDF. No account, and your
          documents stay in this browser.
        </p>
      </header>

      {Workspace ? (
        <Workspace />
      ) : (
        <div className="mdp-wait" aria-busy={!failed}>
          {failed ? (
            <p role="alert">
              The editor could not be loaded. Check your connection and{" "}
              <a href="/markdown/">reload the page</a>.
            </p>
          ) : (
            <p>Loading the editor…</p>
          )}
        </div>
      )}

      <section className="mdp-about" aria-labelledby="mdp-about-title">
        <div>
          <h2 id="mdp-about-title">A React Markdown editor for your app</h2>
          <p>
            This page is the published <code>@editora/markdown-editor</code>{" "}
            component, open source and MIT licensed, with a file menu around it.
            The value you read and write is the Markdown itself, so what you
            save is what was typed.
          </p>
          <ul>
            <li>
              GitHub-flavored Markdown, front matter, footnotes and highlighted
              code. LaTeX math when you add KaTeX.
            </li>
            <li>Source and preview scroll together, line by line.</li>
            <li>The preview is sanitised, so scripts in a file do not run.</li>
          </ul>
          <CopyCommand command="npm i @editora/markdown-editor @editora/themes" />
          <p>
            <a href={docs("packages/markdown-editor")}>
              React Markdown editor documentation
            </a>
          </p>
        </div>
        <CodeView filename="Notes.tsx" load={async () => CODE} />
      </section>

      <section className="mdp-faq" aria-labelledby="mdp-faq-title">
        <h2 id="mdp-faq-title">Questions about the Markdown editor</h2>
        <dl>
          {markdownFaqs.map((f) => (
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
