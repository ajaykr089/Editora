import { MarkdownEditor } from "@editora/markdown-editor";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { createSlugger } from "./analyse";

export type Katex = typeof import("katex").default;

/**
 * The document as HTML, exactly as the preview shows it: the editor itself renders it, off screen, so it is
 * sanitised the same way. What only makes sense inside the editor is then taken out, headings get anchors so
 * links between sections work, and math becomes MathML, which needs no stylesheet or fonts.
 */
export function renderHtml(markdown: string, katex: Katex | null): string {
  // The editor's sanitiser drops MathML, so formulas leave a marker behind and are put in afterwards.
  const token = `formula-${Math.random().toString(36).slice(2)}-`;
  const formulas: string[] = [];
  const renderMath = (tex: string, displayMode: boolean) => {
    formulas.push(
      katex!.renderToString(tex, {
        displayMode,
        output: "mathml",
        throwOnError: false,
      }),
    );
    return `<span>${token}${formulas.length - 1}</span>`;
  };

  const host = document.createElement("div");
  const root = createRoot(host);
  let body: HTMLElement;
  try {
    flushSync(() =>
      root.render(
        <MarkdownEditor
          mode="preview"
          value={markdown}
          renderMath={katex ? renderMath : undefined}
        />,
      ),
    );
    body = host.querySelector(".md-preview")!.cloneNode(true) as HTMLElement;
  } finally {
    root.unmount();
  }

  body.querySelector(".md-front-matter")?.remove();
  body.querySelector(".md-empty-state")?.remove();

  for (const el of body.querySelectorAll("span"))
    if (el.childElementCount === 0 && el.textContent?.startsWith(token))
      el.outerHTML = formulas[Number(el.textContent.slice(token.length))] ?? "";

  for (const box of body.querySelectorAll(".md-task-box")) {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.disabled = true;
    input.toggleAttribute(
      "checked",
      box.getAttribute("aria-checked") === "true",
    );
    input.setAttribute("aria-label", box.getAttribute("aria-label") ?? "");
    box.closest("li")?.classList.add("task");
    box.replaceWith(input);
  }

  // The prefix that keeps two editors on one page apart is not needed in a document of its own.
  for (const el of body.querySelectorAll("*"))
    for (const name of ["id", "href", "aria-describedby"]) {
      const value = el.getAttribute(name);
      if (value && /^#?md\d+-footnote-/.test(value))
        el.setAttribute(name, value.replace(/md\d+-/, ""));
    }

  const slugOf = createSlugger();
  for (const h of body.querySelectorAll("h1, h2, h3, h4, h5, h6"))
    if (!h.id) h.id = slugOf(h.textContent ?? "");

  for (const el of body.querySelectorAll("[data-md-line]"))
    el.removeAttribute("data-md-line");
  for (const a of body.querySelectorAll('a[href^="#"]')) {
    a.removeAttribute("target");
    a.removeAttribute("rel");
  }
  return body.innerHTML.trim();
}

const escapeHtml = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const STYLE = `
:root { color-scheme: light dark; --text: #1c1f26; --quiet: #565d6b; --line: #d9dde4; --soft: #f3f4f7; --link: #2f5bea; }
@media screen and (prefers-color-scheme: dark) {
  :root { --text: #e8eaf0; --quiet: #a9afbd; --line: #343a47; --soft: #1d212c; --link: #8ea8ff; }
  body { background: #12141a; }
}
* { box-sizing: border-box; }
body { margin: 0; color: var(--text); font: 16px/1.65 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; overflow-wrap: break-word; }
main { max-width: 760px; margin: 0 auto; padding: 48px 20px 80px; }
main > :first-child { margin-top: 0; }
h1, h2, h3, h4, h5, h6 { line-height: 1.25; margin: 1.6em 0 0.5em; }
h1 { font-size: 2em; } h2 { font-size: 1.5em; } h3 { font-size: 1.2em; } h4, h5, h6 { font-size: 1em; }
a { color: var(--link); }
img { max-width: 100%; height: auto; }
blockquote { margin: 1em 0; padding-left: 1em; border-left: 4px solid var(--line); color: var(--quiet); }
hr { border: 0; border-top: 1px solid var(--line); margin: 2em 0; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; font-size: 0.94em; }
th, td { border: 1px solid var(--line); padding: 8px 12px; text-align: left; vertical-align: top; }
[align="center"] { text-align: center; } [align="right"] { text-align: right; }
th { background: var(--soft); }
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; }
.md-inline-code { padding: 2px 5px; border-radius: 4px; background: var(--soft); }
.md-code-block { margin: 1em 0; padding: 14px 16px; border-radius: 8px; background: #0f172a; color: #f8fafc; overflow: auto; line-height: 1.5; }
.md-token-keyword { color: #f472b6; } .md-token-string { color: #86efac; } .md-token-number { color: #fbbf24; }
.md-token-boolean { color: #93c5fd; } .md-token-comment { color: #94a3b8; font-style: italic; } .md-token-key { color: #f9a8d4; }
li.task { list-style: none; } li.task > input { margin: 0 0.5em 0 -1.4em; }
.md-math-display { display: block; margin: 1em 0; overflow-x: auto; text-align: center; }
sup, sub { line-height: 0; }
.footnotes { margin-top: 3em; border-top: 1px solid var(--line); font-size: 0.9em; color: var(--quiet); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media print {
  @page { margin: 18mm; }
  main { max-width: none; padding: 0; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; }
  tr, img, blockquote { break-inside: avoid; }
  .md-code-block { background: #f3f4f7; color: #1c1f26; border: 1px solid #d9dde4; white-space: pre-wrap; }
  .md-code-block span { color: inherit; }
}
`;

/** A whole page around the document. It needs nothing else: no script, stylesheet or font to load. */
export function htmlPage(body: string, title: string, lang = "en"): string {
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
}

/** Opens the browser's print dialog for the document alone, where it can be saved as a PDF. */
export function printPage(html: string) {
  document.getElementById("mdp-print")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "mdp-print";
  frame.title = "Print preview";
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;width:800px;height:600px;border:0";
  frame.srcdoc = html;
  frame.onload = () => {
    const page = frame.contentWindow;
    if (!page) return;
    page.addEventListener("afterprint", () =>
      window.setTimeout(() => frame.remove()),
    );
    page.focus();
    page.print();
  };
  document.body.append(frame);
}
