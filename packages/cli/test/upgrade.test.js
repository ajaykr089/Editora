const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cli = require("../bin/editora.js");
const { registryUrl, rangeStyle } = require("../lib/upgrade.js");

function project(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-upgrade-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}

// The registry, as { name: latest }; a missing name is a 404.
function registry(latest) {
  const asked = [];
  const fetchJson = async (url) => {
    asked.push(url);
    const name = decodeURIComponent(url.replace(/^https:\/\/registry\.npmjs\.org\//, ""));
    if (!latest[name]) throw new Error(`HTTP 404 for ${url}`);
    return { name, "dist-tags": { latest: latest[name] } };
  };
  return { fetchJson, asked };
}

async function upgrade(dir, argv, { latest, spawn } = {}) {
  const lines = [];
  const calls = [];
  const status = await cli.run(["upgrade", ...argv], {
    cwd: dir,
    env: {},
    log: (text = "") => lines.push(String(text)),
    error: (text = "") => lines.push(String(text)),
    fetchJson: registry(latest || {}).fetchJson,
    spawn: spawn || ((cmd, args) => (calls.push([cmd, ...args].join(" ")), { status: 0 }))
  });
  return { status, output: lines.join("\n"), calls };
}

const APP = {
  "package.json": {
    name: "app",
    dependencies: { "@editora/core": "^1.4.0", "@editora/react": "~1.0.8", "@editora/ui-react": "0.9.0", "@editora/themes": "workspace:*", react: "^19.0.0" },
    devDependencies: { "@editora/ui-testing": "^0.1.0" }
  },
  "pnpm-lock.yaml": ""
};
const LATEST = { "@editora/core": "1.5.2", "@editora/react": "1.2.1", "@editora/ui-react": "0.11.1", "@editora/ui-testing": "0.1.1" };

test("upgrade: every @editora package to latest, keeping each range's style, in one install per kind", async (t) => {
  const { status, output, calls } = await upgrade(project(t, APP), [], { latest: LATEST });
  assert.equal(status, 0);
  assert.deepEqual(calls, [
    "pnpm add @editora/core@^1.5.2 @editora/react@~1.2.1",
    "pnpm add --save-exact @editora/ui-react@0.11.1",
    "pnpm add -D @editora/ui-testing@^0.1.1"
  ]);
  assert.match(output, /@editora\/core +\^1\.4\.0 +->  \^1\.5\.2\n/);
  assert.match(output, /@editora\/ui-react +0\.9\.0 +->  0\.11\.1  breaking/);
  assert.match(output, /Note: @editora\/ui-react moves to a new major/);
  assert.doesNotMatch(output, /@editora\/themes/, "workspace ranges are not the registry's");
  assert.doesNotMatch(output, /@editora\/core.*breaking/);
  assert.match(output, /Upgraded\.\n\nCheck the result with npx @editora\/cli doctor\./);
});

test("upgrade --dry-run installs nothing; npm with exact versions uses --save-exact", async (t) => {
  const dir = project(t, { "package.json": { name: "app", dependencies: { "@editora/icons": "0.3.0" } }, "package-lock.json": "{}" });
  const { status, output, calls } = await upgrade(dir, ["--dry-run"], { latest: { "@editora/icons": "0.3.2" } });
  assert.equal(status, 0);
  assert.deepEqual(calls, []);
  assert.match(output, /npm install --save-exact @editora\/icons@0\.3\.2/);
  assert.match(output, /Dry run: nothing was installed\./);
});

test("upgrade: on its latest release already, nothing to install", async (t) => {
  const dir = project(t, {
    "package.json": { name: "app", dependencies: { "@editora/core": "^1.5.2" } },
    "node_modules/@editora/core/package.json": { name: "@editora/core", version: "1.5.2" }
  });
  const { status, output, calls } = await upgrade(dir, [], { latest: { "@editora/core": "1.5.2" } });
  assert.equal(status, 0);
  assert.deepEqual(calls, []);
  assert.match(output, /@editora\/core +\^1\.5\.2 +up to date/);
  assert.match(output, /Everything is on its latest release\./);
});

test("upgrade <name>: only those; a name not in package.json fails", async (t) => {
  const dir = project(t, APP);
  const some = await upgrade(dir, ["core", "@editora/react"], { latest: LATEST });
  assert.deepEqual(some.calls, ["pnpm add @editora/core@^1.5.2 @editora/react@~1.2.1"]);
  const unknown = await upgrade(dir, ["docx"], { latest: LATEST });
  assert.equal(unknown.status, 1);
  assert.match(unknown.output, /Not in package\.json: @editora\/docx\./);
});

test("upgrade: a package the registry does not answer for is reported, and the run exits 1", async (t) => {
  const dir = project(t, APP);
  const { status, output, calls } = await upgrade(dir, [], { latest: { ...LATEST, "@editora/react": undefined } });
  assert.equal(status, 1);
  assert.match(output, /@editora\/react +could not check: HTTP 404/);
  assert.equal(calls.length, 3, "the others still upgrade");
});

test("upgrade: a failed install stops with the package manager's status", async (t) => {
  const { status } = await upgrade(project(t, APP), [], { latest: LATEST, spawn: () => ({ status: 9 }) });
  assert.equal(status, 9);
});

test("upgrade --json", async (t) => {
  const { status, output } = await upgrade(project(t, APP), ["--json"], { latest: LATEST });
  assert.equal(status, 0);
  const report = JSON.parse(output);
  assert.equal(report.packageManager, "pnpm");
  assert.equal(report.packages.find((item) => item.name === "@editora/ui-react").breaking, true);
  assert.equal(report.commands.length, 3);
});

test("the registry npm is configured with, and range styles", () => {
  assert.equal(registryUrl({}), "https://registry.npmjs.org/");
  assert.equal(registryUrl({ npm_config_registry: "https://npm.example.com" }), "https://npm.example.com/");
  assert.equal(registryUrl({ npm_config_registry: "https://a/", "npm_config_@editora:registry": "https://b/" }), "https://b/");
  assert.deepEqual(["^1.2.3", "~1.2.3", "1.2.3", ">=1.0.0", "1.x", "*"].map(rangeStyle), ["^", "~", "exact", "^", "^", "^"]);
});
