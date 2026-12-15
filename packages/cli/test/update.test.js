const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const cli = require("../bin/editora.js");
const { merge3 } = require("../lib/merge3.js");

const packages = path.join(__dirname, "..", "..");

// A git checkout holding this repository's copyable sources, so a test can move "upstream" forward a commit.
function checkout(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-update-src-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const rel of ["ui-core/src", "ui-core/package.json", "ui-react/src", "ui-react/blocks", "ui-react/package.json"]) {
    fs.cpSync(path.join(packages, rel), path.join(dir, "packages", rel), { recursive: true });
  }
  const git = (...args) => {
    const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "base");
  return { dir, git };
}

function app(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-update-app-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "app", dependencies: { react: "^19.0.0" } }));
  fs.mkdirSync(path.join(dir, "src"));
  return dir;
}

async function run(dir, argv) {
  const lines = [];
  const status = await cli.run(argv, { cwd: dir, env: {}, log: (text = "") => lines.push(String(text)), error: (text = "") => lines.push(String(text)) });
  return { status, output: lines.join("\n") };
}

function edit(file, change) {
  const before = fs.readFileSync(file, "utf8");
  const after = change(before);
  assert.notEqual(after, before, `no change to ${file}`);
  fs.writeFileSync(file, after);
}

const onDefineLine = (note) => (text) => text.replace(/^(if \(typeof customElements.*)$/m, `$1 // ${note}`);

test("update: takes upstream where you changed nothing, merges where you both did, marks real conflicts", async (t) => {
  const src = checkout(t);
  const dir = app(t);
  const copied = await run(dir, ["add", "badge", "--copy", "--source", src.dir, "--no-install"]);
  assert.equal(copied.status, 0, copied.output);
  const first = JSON.parse(fs.readFileSync(path.join(dir, "editora.json"), "utf8")).copy.commit;
  assert.equal(first, src.git("rev-parse", "HEAD"), "a clean checkout's commit is recorded");

  // Upstream moves on...
  edit(path.join(src.dir, "packages/ui-react/src/components/Badge.tsx"), (text) => `// upstream at the top\n${text}`);
  edit(path.join(src.dir, "packages/ui-core/src/components/ui-badge.ts"), onDefineLine("upstream"));
  const domElement = spawnSync("git", ["ls-files", "*domElement.ts"], { cwd: src.dir, encoding: "utf8" }).stdout.trim().split("\n")[0];
  edit(path.join(src.dir, domElement), (text) => `${text}\n// upstream appended\n`);
  src.git("commit", "-qam", "upstream");
  // ...and so do you.
  const copies = path.join(dir, "src/components/editora");
  edit(path.join(copies, "react/components/Badge.tsx"), (text) => `${text.replace(/\n$/, "")}\n// mine at the bottom\n`);
  edit(path.join(copies, "core/components/ui-badge.ts"), onDefineLine("mine"));
  edit(path.join(copies, "core/ElementBase.ts"), (text) => `// mine only\n${text}`);

  const dry = await run(dir, ["update", "--source", src.dir, "--dry-run"]);
  assert.equal(dry.status, 1);
  assert.match(dry.output, /Would update Badge/);
  assert.match(dry.output, /1 file would need you/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "editora.json"), "utf8")).copy.commit, first, "a dry run writes nothing");
  assert.doesNotMatch(fs.readFileSync(path.join(copies, "react/components/Badge.tsx"), "utf8"), /upstream at the top/);

  const result = await run(dir, ["update", "--source", src.dir]);
  assert.equal(result.status, 1, "a conflict needs you");
  assert.match(result.output, /M src\/components\/editora\/react\/components\/Badge\.tsx {2}\(your edits and upstream's, merged\)/);
  assert.match(result.output, /! src\/components\/editora\/core\/components\/ui-badge\.ts {2}\(1 conflict: resolve the <<<<<<< markers\)/);
  assert.match(result.output, /~ src\/components\/editora\/core\/domElement\.ts {2}\(updated from upstream\)/);
  assert.match(result.output, /\* src\/components\/editora\/core\/ElementBase\.ts {2}\(only you changed it: kept\)/);

  const badge = fs.readFileSync(path.join(copies, "react/components/Badge.tsx"), "utf8");
  assert.ok(badge.startsWith("// upstream at the top\n") && badge.endsWith("// mine at the bottom\n"));
  const element = fs.readFileSync(path.join(copies, "core/components/ui-badge.ts"), "utf8");
  assert.match(element, /<<<<<<< yours\n.*app-badge.*\/\/ mine\n\|\|\|\|\|\|\| as copied \([0-9a-f]{8}\)\n.*app-badge.*\{\n=======\n.*\/\/ upstream\n>>>>>>> upstream \([0-9a-f]{8}\)/);
  assert.match(fs.readFileSync(path.join(copies, "core/ElementBase.ts"), "utf8"), /^\/\/ mine only\n/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "editora.json"), "utf8")).copy.commit, src.git("rev-parse", "HEAD"));

  // Resolved by hand, the merged files are your changes on top of the new upstream.
  edit(path.join(copies, "core/components/ui-badge.ts"), (text) => text.replace(/<<<<<<< yours\n([^\n]*)\n[\s\S]*?>>>>>>> [^\n]*\n/, "$1\n"));
  const after = await run(dir, ["update", "--source", src.dir]);
  assert.equal(after.status, 0, after.output);
  assert.match(after.output, /Checked Badge/);
  assert.match(after.output, /Everything is up to date\./);
});

test("update: when the copied version cannot be had, a file you both changed is kept as it is", async (t) => {
  const src = checkout(t);
  const dir = app(t);
  await run(dir, ["add", "badge", "--copy", "--source", src.dir, "--no-install"]);
  edit(path.join(src.dir, "packages/ui-core/src/components/ui-badge.ts"), onDefineLine("upstream"));
  src.git("commit", "-qam", "upstream");
  const file = path.join(dir, "src/components/editora/core/components/ui-badge.ts");
  edit(file, onDefineLine("mine"));
  const mine = fs.readFileSync(file, "utf8");
  // A commit the checkout does not have.
  const config = JSON.parse(fs.readFileSync(path.join(dir, "editora.json"), "utf8"));
  config.copy.commit = "0".repeat(40);
  fs.writeFileSync(path.join(dir, "editora.json"), JSON.stringify(config));

  const result = await run(dir, ["update", "--source", src.dir]);
  assert.equal(result.status, 1);
  assert.match(result.output, /\? src\/components\/editora\/core\/components\/ui-badge\.ts {2}\(you and upstream both changed it, and the copied version could not be downloaded: kept yours/);
  assert.equal(fs.readFileSync(file, "utf8"), mine);
});

test("update: nothing copied here", async (t) => {
  const result = await run(app(t), ["update"]);
  assert.equal(result.status, 1);
  assert.match(result.output, /Could not update: No editora\.json here/);
});

test("merge3: one side's change wins, the same change on both sides is taken once, different changes conflict", () => {
  const base = "a\nb\nc\nd\ne\n";
  assert.deepEqual(merge3(base, "a\nB\nc\nd\ne\n", "a\nb\nc\nd\nE\n"), { text: "a\nB\nc\nd\nE\n", conflicts: 0 });
  assert.deepEqual(merge3(base, "a\nB\nc\nd\ne\n", "a\nB\nc\nd\ne\n"), { text: "a\nB\nc\nd\ne\n", conflicts: 0 });
  assert.deepEqual(merge3(base, "a\nc\nd\ne\n", "a\nb\nc\nD\ne\n"), { text: "a\nc\nD\ne\n", conflicts: 0 }, "a deletion merges too");
  assert.deepEqual(merge3(base, "top\na\nb\nc\nd\ne\n", "a\nb\nc\nd\ne\nend\n"), { text: "top\na\nb\nc\nd\ne\nend\n", conflicts: 0 });
  const conflict = merge3(base, "a\nb\nmine\nd\ne\n", "a\nb\ntheirs\nd\ne\n");
  assert.equal(conflict.conflicts, 1);
  assert.equal(conflict.text, "a\nb\n<<<<<<< yours\nmine\n||||||| as copied\nc\n=======\ntheirs\n>>>>>>> upstream\nd\ne\n");
});
