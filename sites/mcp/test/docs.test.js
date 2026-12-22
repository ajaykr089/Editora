import test from "node:test";
import assert from "node:assert/strict";
import { buildDocsIndex, docsUrlPath } from "../src/docs-build.js";
import { searchDocs, findPage } from "../src/docs.js";
import { cleanMarkdown, terms } from "../src/text.js";

test("docs addresses follow Docusaurus", () => {
  assert.equal(docsUrlPath("theming/dark-mode.md"), "/docs/theming/dark-mode");
  assert.equal(docsUrlPath("toast/index.md"), "/docs/toast");
  assert.equal(docsUrlPath("ui-react/README.md", "/ui-react/overview"), "/docs/ui-react/overview");
  assert.equal(docsUrlPath("intro.md"), "/docs/intro");
  assert.equal(docsUrlPath("guide/a.md", "b"), "/docs/guide/b");
});

test("terms split camelCase and fold plurals", () => {
  assert.deepEqual(terms("DatePicker components"), ["datepicker", "date", "picker", "component"]);
  assert.deepEqual(terms("the libraries of a"), ["library"]);
});

test("cleanMarkdown drops front matter, MDX comments and imports, not code", () => {
  const out = cleanMarkdown("---\ntitle: X\n---\nimport A from 'a';\n{/* hidden */}\n# X\n\n```js\nimport B from 'b';\n```\n");
  assert.equal(out, "# X\n\n```js\nimport B from 'b';\n```");
});

test("search ranks the page about the query first and finds pages by address", () => {
  const index = buildDocsIndex([
    { path: "theming/dark-mode.md", text: "---\ntitle: Dark Mode\ndescription: Switch themes.\n---\n# Dark Mode\n\nUse data-theme." },
    { path: "toast/index.md", text: "---\ntitle: Toast\n---\n# Toast\n\nNotifications, promise toasts. Dark backgrounds." },
    { path: "intro.md", text: "# Intro\n\nEditora is a rich text editor." },
    { path: "draft.md", text: "---\ndraft: true\ntitle: Hidden\n---\n# Hidden" },
  ]);
  assert.equal(index.pages.length, 3);
  assert.equal(searchDocs(index, "dark mode")[0].title, "Dark Mode");
  assert.equal(searchDocs(index, "toasts promise")[0].url, "https://docs.editorakit.dev/docs/toast");
  assert.equal(searchDocs(index, "notif")[0].title, "Toast");
  assert.deepEqual(searchDocs(index, "zzz"), []);
  assert.equal(findPage(index, "/docs/toast/").path, "toast/index.md");
  assert.equal(findPage(index, "theming/dark-mode").path, "theming/dark-mode.md");
  assert.equal(findPage(index, "https://docs.editorakit.dev/docs/intro#x").path, "intro.md");
  assert.equal(findPage(index, "https://evil.example/docs/intro"), null);
  assert.equal(index.pages.find((p) => p.title === "Toast").excerpt, "Notifications, promise toasts. Dark backgrounds.");
});

test("synonyms find pages by the words the docs use, below a page that uses the reader's word", async () => {
  const { synonymsOf } = await import("../src/docs.js");
  assert.ok(synonymsOf("rte").includes("rich"));
  assert.deepEqual(synonymsOf("wysiwyg"), [], "the docs use the word itself");
  assert.ok(synonymsOf("yjs").includes("collaboration"));
  assert.deepEqual(synonymsOf("table"), []);

  const index = buildDocsIndex([
    { path: "editor.md", text: "---\ntitle: Rich Text Editor\n---\n# Rich Text Editor\n\nA rich text editor for React." },
    { path: "plugins/collaboration.md", text: "---\ntitle: Collaboration Plugin\n---\n# Collaboration\n\nEdit together through Yjs." },
    { path: "plugins/track-changes.md", text: "---\ntitle: Track Changes Plugin\n---\n# Track Changes\n\nSuggestions you accept or reject." },
    { path: "toast.md", text: "---\ntitle: Toast\n---\n# Toast\n\nNotifications." },
  ]);
  assert.equal(searchDocs(index, "rte")[0]?.path, "/docs/editor");
  assert.equal(searchDocs(index, "realtime multiplayer")[0]?.path, "/docs/plugins/collaboration");
  assert.equal(searchDocs(index, "redline")[0]?.path, "/docs/plugins/track-changes");
  // "yjs" is on the collaboration page itself and is also a synonym of collaboration: still one result, first.
  assert.equal(searchDocs(index, "yjs")[0]?.path, "/docs/plugins/collaboration");
  // A word with no page and no synonym still finds nothing.
  assert.deepEqual(searchDocs(index, "kubernetes"), []);
});
