"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { run, parseArgs, toPackageName, runScriptCommand, templates } = require("../lib/create");

const TEMPLATES_DIR = path.join(__dirname, "..", "templates");

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "create-editora-"));
}

/* Runs create-editora with captured output and a recording spawn. `answers` feeds the prompts in order. */
async function create(argv, { cwd = tempDir(), env = {}, answers, interactive, spawnResults = {} } = {}) {
  const lines = [];
  const errors = [];
  const calls = [];
  const queue = answers ? [...answers] : null;
  const status = await run(argv, {
    cwd,
    env,
    color: false,
    nodeVersion: "22.12.0",
    interactive: interactive !== undefined ? interactive : Boolean(queue),
    ask: async (question) => {
      lines.push(question);
      return queue && queue.length > 0 ? queue.shift() : null;
    },
    spawn: (cmd, args, options) => {
      calls.push({ cmd, args, cwd: options && options.cwd });
      const key = `${cmd} ${args[0]}`;
      return spawnResults[key] || { status: 0, stdout: "" };
    },
    stdout: (text) => lines.push(text),
    stderr: (text) => errors.push(text)
  });
  return { status, cwd, calls, out: lines.join(""), err: errors.join("") };
}

test("parseArgs reads the folder, the starter and the flags", () => {
  const args = parseArgs(["my-app", "vue", "--no-install", "--no-git", "--package-manager=pnpm", "-y"]);
  assert.equal(args.dir, "my-app");
  assert.equal(args.template, "vue");
  assert.equal(args.install, false);
  assert.equal(args.git, false);
  assert.equal(args.packageManager, "pnpm");
  assert.equal(args.yes, true);
  assert.deepEqual(args.errors, []);

  const flagged = parseArgs(["my-app", "--", "--template", "react"]);
  assert.equal(flagged.template, "react");
  assert.deepEqual(flagged.errors, []);

  assert.deepEqual(parseArgs(["--template"]).errors, ["--template needs a value"]);
  assert.deepEqual(parseArgs(["--bogus"]).errors, ["Unknown option: --bogus"]);
  assert.deepEqual(parseArgs(["a", "b", "c"]).errors, ["Too many arguments: c"]);
});

test("toPackageName makes a valid npm name from a folder name", () => {
  assert.equal(toPackageName("My App!"), "my-app");
  assert.equal(toPackageName("  .hidden_thing "), "hidden_thing");
  assert.equal(toPackageName("café"), "caf");
  assert.equal(toPackageName("!!!"), "my-editora-app");
});

test("runScriptCommand speaks each package manager", () => {
  assert.equal(runScriptCommand("npm", "dev"), "npm run dev");
  assert.equal(runScriptCommand("npm", "start"), "npm start");
  assert.equal(runScriptCommand("pnpm", "dev"), "pnpm dev");
  assert.equal(runScriptCommand("yarn", "start"), "yarn start");
  assert.equal(runScriptCommand("bun", "dev"), "bun run dev");
});

test("every starter is built: package.json, its run script, _gitignore, no lock files", () => {
  for (const template of templates) {
    const dir = path.join(TEMPLATES_DIR, template.name);
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    assert.ok(pkg.scripts && pkg.scripts[template.run], `${template.name}: no "${template.run}" script`);
    assert.ok(fs.existsSync(path.join(dir, "_gitignore")), `${template.name}: no _gitignore`);
    assert.ok(!fs.existsSync(path.join(dir, ".gitignore")), `${template.name}: .gitignore would be dropped by npm`);
    for (const lock of ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock"]) {
      assert.ok(!fs.existsSync(path.join(dir, lock)), `${template.name}: ships ${lock}`);
    }
    assert.ok(!fs.existsSync(path.join(dir, "node_modules")), `${template.name}: ships node_modules`);
    for (const [name, range] of Object.entries(pkg.dependencies || {})) {
      if (name.startsWith("@editora/")) assert.match(range, /^\^\d/, `${template.name}: ${name} is ${range}, not a published range`);
    }
  }
});

test("--yes creates the editor starter in my-editora-app and installs it with npm", async () => {
  const result = await create(["--yes", "--no-git"]);
  assert.equal(result.status, 0, result.err);
  const dir = path.join(result.cwd, "my-editora-app");
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  assert.equal(pkg.name, "my-editora-app");
  assert.equal(pkg.version, "0.1.0");
  assert.ok(fs.existsSync(path.join(dir, ".gitignore")));
  assert.ok(!fs.existsSync(path.join(dir, "_gitignore")));
  assert.ok(fs.existsSync(path.join(dir, "src", "App.tsx")));
  assert.deepEqual(result.calls, [{ cmd: "npm", args: ["install"], cwd: dir }]);
  assert.match(result.out, /cd my-editora-app\n {2}npm run dev\n/);
  assert.doesNotMatch(result.out, / {2}npm install\n/);
  assert.match(result.out, /http:\/\/localhost:5173/);
});

test("the folder and starter can be given as words, and pnpm is used when pnpm started it", async () => {
  const result = await create(["shop", "express", "--no-git"], { env: { npm_config_user_agent: "pnpm/9.12.0 npm/? node/v22.12.0" } });
  assert.equal(result.status, 0, result.err);
  assert.equal(result.calls[0].cmd, "pnpm");
  assert.ok(fs.existsSync(path.join(result.cwd, "shop", "server.js")));
  assert.match(result.out, / {2}pnpm start\n/);
  assert.match(result.out, /pnpm dlx @editora\/cli add toast/);
  assert.match(result.out, /demo account/);
});

test("--no-install prints the install command; --package-manager overrides the user agent", async () => {
  const result = await create(["app", "vue", "--no-install", "--no-git", "--package-manager", "bun"], {
    env: { npm_config_user_agent: "npm/10.0.0" }
  });
  assert.equal(result.status, 0, result.err);
  assert.deepEqual(result.calls, []);
  assert.match(result.out, / {2}bun install\n {2}bun run dev\n/);
});

test("a folder that is not empty is refused without --force, and kept with it", async () => {
  const cwd = tempDir();
  const dir = path.join(cwd, "existing");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "notes.txt"), "mine");
  fs.writeFileSync(path.join(dir, "README.md"), "old readme");

  const refused = await create(["existing", "editor", "--no-install", "--no-git"], { cwd });
  assert.equal(refused.status, 1);
  assert.match(refused.err, /not empty \(notes\.txt, README\.md\)|not empty \(README\.md, notes\.txt\)/);
  assert.ok(!fs.existsSync(path.join(dir, "package.json")));

  const forced = await create(["existing", "editor", "--no-install", "--no-git", "--force"], { cwd });
  assert.equal(forced.status, 0, forced.err);
  assert.equal(fs.readFileSync(path.join(dir, "notes.txt"), "utf8"), "mine");
  assert.notEqual(fs.readFileSync(path.join(dir, "README.md"), "utf8"), "old readme");
});

test("a folder with only .git in it counts as empty", async () => {
  const cwd = tempDir();
  fs.mkdirSync(path.join(cwd, "repo", ".git"), { recursive: true });
  const result = await create(["repo", "editor", "--no-install", "--no-git"], { cwd });
  assert.equal(result.status, 0, result.err);
});

test("an unknown starter exits 1 and names the starters", async () => {
  const result = await create(["app", "nextjs"]);
  assert.equal(result.status, 1);
  assert.match(result.err, /Unknown starter: nextjs\. The starters are: editor, react, vue, angular, svelte, express\./);
  assert.ok(!fs.existsSync(path.join(result.cwd, "app")));
});

test("without a terminal and without a starter it lists them and exits 1", async () => {
  const result = await create(["app"], { interactive: false });
  assert.equal(result.status, 1);
  assert.match(result.err, /npm create editora@latest app react/);
  assert.match(result.err, /svelte/);
  assert.ok(!fs.existsSync(path.join(result.cwd, "app")));
});

test("the prompts take a folder and a starter number or name", async () => {
  const byNumber = await create(["--no-install", "--no-git"], { answers: ["blog", "3"] });
  assert.equal(byNumber.status, 0, byNumber.err);
  assert.ok(fs.existsSync(path.join(byNumber.cwd, "blog", "src", "App.vue")));

  const retry = await create(["--no-install", "--no-git"], { answers: ["", "99", "angular"] });
  assert.equal(retry.status, 0, retry.err);
  assert.match(retry.out, /Answer with a number/);
  assert.ok(fs.existsSync(path.join(retry.cwd, "my-editora-app", "angular.json")));
});

test("Ctrl+C at a prompt creates nothing", async () => {
  const result = await create([], { answers: [] , interactive: true });
  assert.equal(result.status, 1);
  assert.match(result.out, /Cancelled: nothing was created\./);
  assert.deepEqual(fs.readdirSync(result.cwd), []);
});

test("a failed install keeps the files, says so, and exits with an error", async () => {
  const result = await create(["app", "editor", "--no-git"], {
    env: { npm_config_user_agent: "yarn/4.0.0" },
    spawnResults: { "yarn install": { status: null, error: Object.assign(new Error("spawn yarn ENOENT"), { code: "ENOENT" }) } }
  });
  assert.equal(result.status, 1);
  assert.match(result.err, /yarn install did not finish \(not installed\)/);
  assert.ok(fs.existsSync(path.join(result.cwd, "app", "package.json")));
  assert.match(result.out, / {2}yarn install\n {2}yarn dev\n/);
});

test("git: a repository with a first commit, after the install so the lock file is in it", async () => {
  const result = await create(["app", "editor"], {
    spawnResults: { "git rev-parse": { status: 128, stdout: "" } }
  });
  assert.equal(result.status, 0, result.err);
  assert.deepEqual(
    result.calls.map((call) => `${call.cmd} ${call.args.join(" ")}`),
    ["npm install", "git --version", "git rev-parse --is-inside-work-tree", "git init -q", "git add -A", "git commit -q -m Initial commit from create-editora"]
  );
  assert.match(result.out, /Created a git repository with a first commit/);
});

test("git: no new repository inside an existing one", async () => {
  const result = await create(["app", "editor", "--no-install"], {
    spawnResults: { "git rev-parse": { status: 0, stdout: "true\n" } }
  });
  assert.equal(result.status, 0, result.err);
  assert.ok(!result.calls.some((call) => call.args[0] === "init"));
  assert.match(result.out, /already in a git repository/);
});

test("--help, --version and --list need no folder", async () => {
  assert.match((await create(["--help"])).out, /npm create editora@latest \[folder\] \[starter\]/);
  assert.match((await create(["--version"])).out, /^\d+\.\d+\.\d+/m);
  assert.match((await create(["--list"])).out, /Rich text editor/);
});
