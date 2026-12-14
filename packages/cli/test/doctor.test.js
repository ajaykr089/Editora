const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cli = require("../bin/editora.js");

// A project folder from { "path": content }; objects are written as JSON.
function project(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-doctor-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}

const pkg = (name, version, extra = {}) => ({ [`node_modules/${name}/package.json`]: { name, version, ...extra } });

// A React editor app that is set up right.
function healthy(overrides = {}) {
  return {
    "package.json": {
      name: "app",
      dependencies: { "@editora/react": "^1.2.1", "@editora/core": "^1.5.2", "@editora/plugins": "^1.4.3", "@editora/themes": "^1.1.5", react: "^19.0.0", "react-dom": "^19.0.0" },
      devDependencies: { vite: "^6.0.0" }
    },
    "package-lock.json": "{}",
    ...pkg("@editora/react", "1.2.1", { peerDependencies: { "@editora/core": "^1.5.2", "@editora/plugins": "^1.4.3", "@editora/themes": "^1.1.4", react: ">=16.8 <21", "react-dom": ">=16.8 <21" } }),
    ...pkg("@editora/core", "1.5.2"),
    ...pkg("@editora/plugins", "1.4.3", { peerDependencies: { "@editora/core": "^1.5.2" } }),
    ...pkg("@editora/themes", "1.1.5"),
    ...pkg("react", "19.0.0"),
    ...pkg("react-dom", "19.0.0"),
    "src/main.tsx": "import '@editora/themes/themes/default.css';\nimport '@editora/plugins/styles.css';\n",
    ...overrides
  };
}

function doctor(dir, extra = []) {
  const lines = [];
  const status = cli.run(["doctor", ...extra], { cwd: dir, env: {}, log: (text = "") => lines.push(String(text)), error: (text = "") => lines.push(String(text)) });
  return { status, output: lines.join("\n") };
}

function json(dir) {
  const result = doctor(dir, ["--json"]);
  const report = JSON.parse(result.output);
  return { status: result.status, report, check: (id) => report.checks.find((check) => check.id === id) };
}

test("a project set up right passes every check", (t) => {
  const { status, output } = doctor(project(t, healthy()));
  assert.equal(status, 0);
  assert.match(output, /Editora doctor {2}app \(Vite \+ React\)/);
  assert.match(output, /✔ Installed +4 @editora packages, all installed/);
  assert.match(output, /✔ React +react and react-dom 19\.0\.0/);
  assert.match(output, /- Server Components +not a Next\.js app/);
  assert.match(output, /Everything looks right\./);
});

test("versions: a peer out of range fails, with the install command for the range", (t) => {
  const { status, check } = json(project(t, healthy(pkg("@editora/core", "1.4.0"))));
  assert.equal(status, 1);
  assert.equal(check("versions").status, "fail");
  assert.ok(check("versions").details.includes("@editora/react 1.2.1 needs @editora/core ^1.5.2; 1.4.0 is installed"));
  assert.ok(check("versions").details.some((line) => line.startsWith("package.json asks for @editora/core ^1.5.2, but 1.4.0")));
  assert.ok(check("versions").commands.includes("npm install @editora/core@^1.5.2"));
});

test("installed: a dependency that was never installed fails, and a missing peer is named", (t) => {
  const files = healthy();
  delete files["node_modules/@editora/plugins/package.json"];
  const { check } = json(project(t, files));
  assert.equal(check("installed").status, "fail");
  assert.match(check("installed").summary, /@editora\/plugins is in package\.json but not installed/);
  assert.deepEqual(check("installed").commands, ["npm install"]);
  assert.ok(check("versions").details.includes("@editora/react 1.2.1 needs @editora/plugins ^1.4.3, which is not installed"));
});

test("duplicates: a second ui-core nested under ui-react fails", (t) => {
  const dir = project(t, {
    "package.json": { name: "app", dependencies: { "@editora/ui-react": "^0.11.1", "@editora/ui-core": "^0.12.3", react: "^19.0.0", "react-dom": "^19.0.0" } },
    "pnpm-lock.yaml": "",
    ...pkg("@editora/ui-react", "0.11.1", { dependencies: { "@editora/ui-core": "^0.11.0" }, peerDependencies: { react: ">=16.8 <21", "react-dom": ">=16.8 <21" } }),
    ...pkg("@editora/ui-react/node_modules/@editora/ui-core", "0.11.0"),
    ...pkg("@editora/ui-core", "0.12.3"),
    ...pkg("react", "19.0.0"),
    ...pkg("react-dom", "19.0.0")
  });
  const { status, check } = json(dir);
  assert.equal(status, 1);
  assert.equal(check("duplicates").status, "fail");
  assert.match(check("duplicates").details[0], /^@editora\/ui-core: 0\.12\.3 \(node_modules\/@editora\/ui-core\), 0\.11\.0 \(node_modules\/@editora\/ui-react\/node_modules\/@editora\/ui-core\)$/);
  assert.deepEqual(check("duplicates").commands, ["pnpm dedupe", "pnpm add @editora/ui-core@0.12.3"]);
});

test("duplicates: a copy in a parent folder that a nearer copy shadows is never loaded, so it does not count", (t) => {
  const outer = project(t, {
    ...pkg("@editora/ui-core", "0.10.0"),
    "app/package.json": { name: "app", dependencies: { "@editora/ui-core": "^0.12.3" } },
    "app/node_modules/@editora/ui-core/package.json": { name: "@editora/ui-core", version: "0.12.3" }
  });
  assert.equal(json(path.join(outer, "app")).check("duplicates").status, "ok");
});

test("duplicates: a copy nothing loads is not a duplicate", (t) => {
  const dir = project(t, {
    "package.json": { name: "app", dependencies: { "@editora/ui-react": "^0.11.1" } },
    ...pkg("@editora/ui-react", "0.11.1", { dependencies: { "@editora/ui-core": "^0.11.0" } }),
    ...pkg("@editora/ui-react/node_modules/@editora/ui-core", "0.11.0"),
    ...pkg("@editora/ui-core", "0.12.3")
  });
  assert.equal(json(dir).check("duplicates").status, "ok");
});

test("duplicates: pnpm's store, through the links", (t) => {
  const dir = project(t, {
    "package.json": { name: "app", dependencies: { "@editora/ui-react": "^0.11.1", "@editora/ui-core": "^0.12.3" } },
    "node_modules/.pnpm/@editora+ui-react@0.11.1/node_modules/@editora/ui-react/package.json": { name: "@editora/ui-react", version: "0.11.1", dependencies: { "@editora/ui-core": "0.11.0" } },
    "node_modules/.pnpm/@editora+ui-core@0.11.0/node_modules/@editora/ui-core/package.json": { name: "@editora/ui-core", version: "0.11.0" },
    "node_modules/.pnpm/@editora+ui-core@0.12.3/node_modules/@editora/ui-core/package.json": { name: "@editora/ui-core", version: "0.12.3" }
  });
  const link = (target, at) => {
    fs.mkdirSync(path.dirname(path.join(dir, at)), { recursive: true });
    fs.symlinkSync(path.join(dir, target), path.join(dir, at), "dir");
  };
  link("node_modules/.pnpm/@editora+ui-react@0.11.1/node_modules/@editora/ui-react", "node_modules/@editora/ui-react");
  link("node_modules/.pnpm/@editora+ui-core@0.12.3/node_modules/@editora/ui-core", "node_modules/@editora/ui-core");
  link("node_modules/.pnpm/@editora+ui-core@0.11.0/node_modules/@editora/ui-core", "node_modules/.pnpm/@editora+ui-react@0.11.1/node_modules/@editora/ui-core");
  const duplicates = json(dir).check("duplicates");
  assert.equal(duplicates.status, "fail");
  assert.match(duplicates.details[0], /0\.12\.3 .*0\.11\.0/);
});

test("react: react and react-dom of different versions fail", (t) => {
  const { check } = json(project(t, healthy(pkg("react-dom", "18.3.1"))));
  assert.equal(check("react").status, "fail");
  assert.match(check("react").summary, /react 19\.0\.0 and react-dom 18\.3\.1 are different versions/);
  assert.deepEqual(check("react").commands, ["npm install react-dom@19.0.0"]);
});

test("styles: a stylesheet no file imports is a warning, fixed with add --write; any theme file counts", (t) => {
  const missing = doctor(project(t, healthy({ "src/main.tsx": "import '@editora/themes/themes/dark.css';\n" })));
  assert.equal(missing.status, 0, "a warning does not fail the run");
  assert.match(missing.output, /! Styles +1 stylesheet is not imported/);
  assert.match(missing.output, /@editora\/react needs @editora\/plugins\/styles\.css, which no file imports/);
  assert.match(missing.output, /Fix: npx @editora\/cli add editor --write/);
  assert.doesNotMatch(missing.output, /needs a theme/);
  assert.match(missing.output, /1 warning\./);

  // A CSS @import counts as much as a JS import.
  const css = project(t, healthy({ "src/main.tsx": "", "src/index.css": "@import '@editora/themes/themes/default.css';\n@import '@editora/plugins/styles.css';\n" }));
  assert.equal(json(css).check("styles").status, "ok");
});

test("Next.js: an app/ file that imports the editor without 'use client' is a warning", (t) => {
  const next = (page) =>
    healthy({
      "package.json": { name: "app", dependencies: { ...healthy()["package.json"].dependencies, next: "^15.0.0" } },
      "app/layout.tsx": "import '@editora/themes/themes/default.css';\nimport '@editora/plugins/styles.css';\n",
      "app/editor/page.tsx": page,
      "src/main.tsx": ""
    });
  const server = json(project(t, next("import { EditoraEditor } from '@editora/react';\nexport default function Page() { return <EditoraEditor />; }\n")));
  assert.equal(server.check("ssr").status, "warn");
  assert.deepEqual(server.check("ssr").details[0], 'app/editor/page.tsx imports @editora/react without "use client"');
  const client = json(project(t, next("// The editor page\n'use client';\nimport { EditoraEditor } from '@editora/react';\n")));
  assert.equal(client.check("ssr").status, "ok");
});

test("--json: the whole report, and exit 1 only for failures", (t) => {
  const { status, report } = json(project(t, healthy()));
  assert.equal(status, 0);
  assert.equal(report.project, "app");
  assert.equal(report.packageManager, "npm");
  assert.deepEqual(report.checks.map((check) => check.id), ["installed", "versions", "duplicates", "react", "styles", "ssr"]);
  assert.equal(report.failed, 0);
});

test("no package.json: nothing to check", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-doctor-empty-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { status, output } = doctor(dir);
  assert.equal(status, 1);
  assert.match(output, /no project to check/);
});

test("version ranges", () => {
  const { satisfies } = require("../lib/doctor.js");
  assert.ok(satisfies("1.5.2", "^1.5.2") && !satisfies("1.4.9", "^1.5.2") && !satisfies("2.0.0", "^1.5.2"));
  assert.ok(satisfies("0.12.3", "^0.12.3") && !satisfies("0.13.0", "^0.12.3"));
  assert.ok(satisfies("19.2.0", ">=16.8 <21") && !satisfies("21.0.0", ">=16.8 <21"));
  assert.ok(satisfies("18.3.1", "^18 || ^19") && !satisfies("17.0.2", "^18 || ^19"));
  assert.ok(satisfies("1.2.9", "~1.2.3") && !satisfies("1.3.0", "~1.2.3"));
  assert.ok(!satisfies("1.0.0-beta.1", "^1.0.0") && satisfies("1.2.0", "1.x"));
});
