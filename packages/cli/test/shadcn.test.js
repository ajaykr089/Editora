const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { buildShadcnRegistry, writeShadcnRegistry } = require("../lib/shadcn");
const { copyComponents } = require("../lib/copy");

const repo = path.resolve(__dirname, "..", "..", "..");

test("items carry the files `editora add --copy` writes, under the components alias", async () => {
  const { items, index } = await buildShadcnRegistry({ source: repo, names: ["button", "block-login"] });
  const button = items.button;
  assert.equal(button.$schema, "https://ui.shadcn.com/schema/registry-item.json");
  assert.equal(button.type, "registry:ui");
  assert.equal(button.title, "Button");
  assert.ok(button.dependencies.some((dep) => dep.startsWith("@editora/icons")));
  assert.ok(!button.dependencies.includes("react"), "react is the project's own");

  const project = fs.mkdtempSync(path.join(os.tmpdir(), "editora-shadcn-test-"));
  fs.writeFileSync(path.join(project, "package.json"), "{}");
  const copied = await copyComponents(["Button"], { projectDir: project, react: true, dir: "components/editora", dryRun: true, collect: true, source: repo });
  assert.deepEqual(
    button.files.map((file) => [file.target, file.content]),
    copied.files.map((file) => [`@components/${file.file.slice("components/".length)}`, file.content])
  );
  for (const file of button.files) {
    assert.match(file.target, /^@components\/editora\/(core|react)\//);
    assert.equal(file.type, "registry:component");
    assert.doesNotMatch(file.content, /<ui-button\b|'ui-button'/, "elements are renamed to app-*");
  }

  const block = items["block-login"];
  assert.equal(block.type, "registry:block");
  assert.match(block.description, /sign-in/i);
  assert.deepEqual(block.dependencies, ["@editora/ui-react"]);

  assert.equal(index.$schema, "https://ui.shadcn.com/schema/registry.json");
  assert.equal(index.name, "editora");
  for (const item of index.items) for (const file of item.files) assert.equal(file.content, undefined, "the index lists files without their content");
});

test("BlockControls is a component item, and dialog is in the registry like it is in --copy", async () => {
  const { items, skipped } = await buildShadcnRegistry({ source: repo, names: ["block-controls", "dialog", "alert-dialog"] });
  assert.equal(items["block-controls"].type, "registry:ui");
  assert.equal(items["block-controls"].title, "BlockControls");
  assert.deepEqual(skipped, []);
  for (const name of ["dialog", "alert-dialog"]) {
    assert.ok(items[name].files.length > 0, `${name} has files`);
    for (const file of items[name].files) assert.doesNotMatch(file.content, /from ["']@editora\/ui-core["']/, `${file.path} does not import the ui-core root`);
  }
});

test("writeShadcnRegistry writes registry.json and one file per item", async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "editora-shadcn-out-"));
  const { names } = await writeShadcnRegistry(out, { source: repo, names: ["badge", "block-faq"] });
  assert.deepEqual(names.sort(), ["badge", "block-faq"]);
  assert.deepEqual(fs.readdirSync(out).sort(), ["badge.json", "block-faq.json", "registry.json"]);
  const registry = JSON.parse(fs.readFileSync(path.join(out, "registry.json"), "utf8"));
  assert.deepEqual(registry.items.map((item) => item.name).sort(), ["badge", "block-faq"]);
});
