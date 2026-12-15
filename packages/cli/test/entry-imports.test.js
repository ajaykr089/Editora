const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cli = require("../bin/editora.js");
const { writeStyleImports } = require("../lib/entry-imports.js");

const THEME = "@editora/themes/themes/default.css";
const PLUGINS = "@editora/plugins/styles.css";

function project(t, files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-cli-write-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}

function edit(t, entry, text, styles = [THEME, PLUGINS]) {
  const dir = project(t, { [entry]: text });
  const result = writeStyleImports({ projectDir: dir, entry, styles });
  return { result, text: fs.readFileSync(path.join(dir, entry), "utf8"), dir };
}

function capture(argv, options = {}) {
  const lines = [];
  const status = cli.run(argv, { env: {}, log: (text = "") => lines.push(String(text)), error: (text = "") => lines.push(String(text)), ...options });
  return { status, output: lines.join("\n") };
}

test("adds the imports after the last import, before the app's own CSS, in the file's quote style", (t) => {
  const { text } = edit(
    t,
    "src/main.tsx",
    'import { createRoot } from "react-dom/client"\nimport {\n  App,\n} from "./App"\nimport "./index.css"\n\ncreateRoot(document.body).render(<App />)\n'
  );
  assert.equal(
    text,
    `import { createRoot } from "react-dom/client"\nimport {\n  App,\n} from "./App"\nimport "${THEME}"\nimport "${PLUGINS}"\nimport "./index.css"\n\ncreateRoot(document.body).render(<App />)\n`
  );
});

test("keeps semicolons, CRLF line ends, and directives first", (t) => {
  assert.equal(
    edit(t, "app/layout.tsx", "'use client';\r\n\r\nexport default function Layout() {}\r\n").text,
    `'use client';\r\nimport '${THEME}';\r\nimport '${PLUGINS}';\r\n\r\nexport default function Layout() {}\r\n`
  );
});

test("runs twice without adding anything the second time, and skips styles already there", (t) => {
  const { dir } = edit(t, "src/main.ts", `import '${PLUGINS}';\nconsole.log(1);\n`);
  const first = fs.readFileSync(path.join(dir, "src/main.ts"), "utf8");
  assert.equal(first, `import '${PLUGINS}';\nimport '${THEME}';\nconsole.log(1);\n`);
  const again = writeStyleImports({ projectDir: dir, entry: "src/main.ts", styles: [THEME, PLUGINS] });
  assert.deepEqual(again.added, []);
  assert.equal(fs.readFileSync(path.join(dir, "src/main.ts"), "utf8"), first);
});

test("ignores dynamic imports and code after the import block", (t) => {
  const { text } = edit(t, "src/index.js", "import a from 'a';\nconst lazy = () => import('./lazy');\nimport later from 'later';\n", [THEME]);
  assert.equal(text, `import a from 'a';\nimport '${THEME}';\nconst lazy = () => import('./lazy');\nimport later from 'later';\n`);
});

test("Astro: into the frontmatter, which it adds when there is none", (t) => {
  assert.equal(edit(t, "src/layouts/Layout.astro", "---\nconst { title } = Astro.props;\n---\n<html></html>\n", [THEME]).text, `---\nimport '${THEME}';\nconst { title } = Astro.props;\n---\n<html></html>\n`);
  assert.equal(edit(t, "src/layouts/Layout.astro", "<html></html>\n", [THEME]).text, `---\nimport '${THEME}';\n---\n<html></html>\n`);
});

test("writes nothing when there is no entry file, or on a dry run", (t) => {
  assert.equal(writeStyleImports({ projectDir: os.tmpdir(), entry: null, styles: [THEME] }).reason, "no entry file found");
  assert.match(writeStyleImports({ projectDir: os.tmpdir(), entry: "nope/main.tsx", styles: [THEME] }).reason, /does not exist/);
  const dir = project(t, { "index.html": "<html></html>" });
  assert.match(writeStyleImports({ projectDir: dir, entry: "index.html", styles: [THEME] }).reason, /not a script/);
  const dry = project(t, { "src/main.tsx": "import x from 'x';\n" });
  const planned = writeStyleImports({ projectDir: dry, entry: "src/main.tsx", styles: [THEME], dryRun: true });
  assert.deepEqual(planned.added, [`import '${THEME}';`]);
  assert.equal(fs.readFileSync(path.join(dry, "src/main.tsx"), "utf8"), "import x from 'x';\n");
});

test("editora add --write: edits the Vite entry after installing, and says so instead of the manual step", (t) => {
  const dir = project(t, {
    "package.json": { name: "app", dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" }, devDependencies: { vite: "^6.0.0" } },
    "src/main.tsx": "import { createRoot } from 'react-dom/client';\nimport './index.css';\n"
  });
  const calls = [];
  const result = capture(["add", "editor", "--write"], { cwd: dir, spawn: (cmd, args) => (calls.push(cmd), { status: 0 }) });
  assert.equal(result.status, 0);
  assert.equal(calls.length, 1, "installed first");
  assert.match(result.output, /Added to src\/main\.tsx:\n  \+ import '@editora\/themes\/themes\/default\.css';/);
  assert.match(result.output, /Styles: imported in src\/main\.tsx\./);
  assert.doesNotMatch(result.output, /Import the styles once/);
  const text = fs.readFileSync(path.join(dir, "src/main.tsx"), "utf8");
  assert.ok(text.indexOf(THEME) > 0 && text.indexOf(THEME) < text.indexOf("./index.css"));

  const again = capture(["add", "editor", "--write"], { cwd: dir, spawn: () => ({ status: 0 }) });
  assert.match(again.output, /src\/main\.tsx already imports the styles\./);
  assert.equal(fs.readFileSync(path.join(dir, "src/main.tsx"), "utf8"), text);
});

test("editora add --write --dry-run changes nothing; a failed install writes nothing", (t) => {
  const files = { "package.json": { name: "app", dependencies: { react: "^19.0.0" }, devDependencies: { vite: "^6.0.0" } }, "src/main.tsx": "import x from 'x';\n" };
  const dir = project(t, files);
  const dry = capture(["add", "editor", "--write", "--dry-run"], { cwd: dir, spawn: () => assert.fail("must not install") });
  assert.match(dry.output, /Would add to src\/main\.tsx:/);
  assert.match(dry.output, /Styles: would be imported in src\/main\.tsx\./);
  assert.equal(fs.readFileSync(path.join(dir, "src/main.tsx"), "utf8"), "import x from 'x';\n");

  const failed = capture(["add", "editor", "--write"], { cwd: dir, spawn: () => ({ status: 3 }) });
  assert.equal(failed.status, 3);
  assert.equal(fs.readFileSync(path.join(dir, "src/main.tsx"), "utf8"), "import x from 'x';\n");
});

test("editora add --write without an entry file falls back to the manual step; --copy refuses --write", (t) => {
  const dir = project(t, { "package.json": { name: "plain" } });
  const result = capture(["add", "web-editor", "--write", "--dry-run"], { cwd: dir });
  assert.match(result.output, /--write changed nothing: no entry file found\./);
  assert.match(result.output, /Import the styles once, in your app's entry file:/);

  const copy = capture(["add", "button", "--copy", "--write"], { cwd: dir });
  assert.equal(copy.status, 1);
  assert.match(copy.output, /Leave out --write/);
});

test("help lists --write", () => {
  assert.match(capture(["--help"]).output, /--write {16}Also add the stylesheet imports/);
});
