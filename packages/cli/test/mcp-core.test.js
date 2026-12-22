const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const cli = require("../bin/editora.js");
const { createMcpHandler } = require("../lib/mcp");
const { createMcpCore, negotiateVersion } = require("../lib/mcp-core");
const { loadIndex, readSources } = require("../lib/copy");
const { posix } = require("../lib/copy-graph");

const repo = path.resolve(__dirname, "..", "..", "..");
const loaded = loadIndex({ source: repo });

// The hosted server's environment, read from this checkout instead of Worker assets.
function remote(extra = {}) {
  return createMcpCore({
    version: "test",
    mode: "remote",
    getIndex: () => loaded,
    readSources: async (index, files) => readSources(index, (await loaded).packagesDir, files),
    readDoc: async (doc) => {
      const file = path.join(repo, "examples/editora-docs/docs", doc);
      return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
    },
    ...extra,
  });
}

const call = async (handle, name, args) => (await handle({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: args } })).result;
const files = (body) => Object.fromEntries(body.split("\n\n===== ").slice(1).map((part) => {
  const [head, ...rest] = part.split("\n");
  return [head.replace(/ =====$/, ""), rest.join("\n")];
}));

test("remote mode lists get_copy_files instead of copy_components, and docs tools only with docs", async () => {
  const names = async (handle) => (await handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result.tools.map((tool) => tool.name);
  assert.deepEqual(await names(remote()), ["list_components", "get_component_docs", "get_component_source", "get_copy_files", "install_command"]);
  const docs = { search: async () => [], page: async () => null };
  assert.deepEqual((await names(remote({ docs }))).slice(-2), ["search_docs", "get_doc_page"]);
  const refused = await remote()({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "copy_components", arguments: { names: ["button"] } } });
  assert.equal(refused.error.code, -32602);
  assert.match((await call(remote(), "list_components", { query: "date" })).content[0].text, /get_copy_files/);
});

test("get_copy_files returns exactly what copy_components writes", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-mcp-parity-"));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "p", dependencies: { react: "^18.3.1" } }));
  fs.mkdirSync(path.join(dir, "src"));
  const local = createMcpHandler({ cwd: dir, source: repo, version: "test", cli: { findProject: cli.findProject, findPackageManager: cli.findPackageManager } });
  const copied = await call(local, "copy_components", { names: ["button", "block-login"], prefix: "acme" });
  assert.ok(!copied.isError, copied.content[0].text);

  const result = await call(remote(), "get_copy_files", { names: ["button", "block-login"], prefix: "acme" });
  assert.ok(!result.isError, result.content[0].text);
  const body = result.content[0].text;
  assert.match(body, /Then install what they import: npm install /);
  const given = files(body);
  assert.ok(Object.keys(given).length > 3);
  for (const [rel, content] of Object.entries(given)) {
    assert.equal(content, fs.readFileSync(path.join(dir, rel), "utf8"), rel);
  }
  // Every file the CLI wrote was returned (editora.json is the CLI's own record).
  const written = [];
  const walk = (folder) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(full);
      else written.push(path.relative(dir, full).split(path.sep).join("/"));
    }
  };
  walk(path.join(dir, "src"));
  assert.deepEqual(written.sort(), Object.keys(given).sort());
  assert.match(given["src/components/editora/core/components/ui-button.ts"], /acme-button/);
});

test("get_copy_files: files subset, package manager, bad input", async () => {
  const handle = remote();
  const first = (await call(handle, "get_copy_files", { names: ["spinner"], dir: "app/ui/" })).content[0].text;
  const all = Object.keys(files(first));
  assert.ok(all.every((file) => file.startsWith("app/ui/")), all.join());
  const one = (await call(handle, "get_copy_files", { names: ["spinner"], files: ["ui-core/src/components/ui-spinner.ts"], packageManager: "pnpm" })).content[0].text;
  assert.deepEqual(Object.keys(files(one)), ["src/components/editora/core/components/ui-spinner.ts"]);
  assert.match(one, /1 asked for here/);
  assert.equal((await call(handle, "get_copy_files", { names: ["spinner"], files: ["ui-core/src/nope.ts"] })).isError, true);
  assert.equal((await call(handle, "get_copy_files", { names: ["spinner"], dir: "../outside" })).isError, true);
  assert.equal((await call(handle, "get_copy_files", { names: ["spinner"], dir: "/etc" })).isError, true);
  assert.equal((await call(handle, "get_copy_files", { names: ["spinner"], prefix: "Bad-Prefix" })).isError, true);
  assert.match((await call(handle, "get_copy_files", { names: ["nope-nope"] })).content[0].text, /Unknown names: nope-nope/);
  assert.equal((await call(handle, "get_copy_files", { names: [] })).isError, true);
});

test("maxFilesPerCall reads only that many files and lists the rest", async () => {
  let read = 0;
  const handle = remote({ maxFilesPerCall: 3, readSources: async (index, files) => {
    read = Math.max(read, files.length);
    return readSources(index, (await loaded).packagesDir, files);
  } });
  const first = (await call(handle, "get_copy_files", { names: ["menu"] })).content[0].text;
  assert.equal(read, 3);
  assert.equal(Object.keys(files(first)).length, 3);
  const rest = JSON.parse(first.match(/plus files: (\[.*\])/)[1]);
  assert.ok(rest.length > 3);
  const next = (await call(handle, "get_copy_files", { names: ["menu"], files: rest.slice(0, 3) })).content[0].text;
  assert.equal(Object.keys(files(next)).length, 3);
  const source = (await call(handle, "get_component_source", { name: "menu" })).content[0].text;
  assert.match(source, /more files not shown/);
});

test("install_command takes a package manager; the remote default is npm", async () => {
  const handle = remote();
  assert.equal((await call(handle, "install_command", { names: ["data-table", "toast"] })).content[0].text, "npm install @editora/ui-react @editora/toast");
  assert.equal((await call(handle, "install_command", { names: ["toast"], packageManager: "pnpm" })).content[0].text, "pnpm add @editora/toast");
  assert.equal((await call(handle, "install_command", { names: ["toast"], packageManager: "pip" })).isError, true);
  assert.equal((await call(handle, "install_command", { names: ["nope-nope"] })).isError, true);
});

test("docs tools format search results and pages", async () => {
  const docs = {
    search: async (query, limit) => [{ title: "Theming", url: "https://docs.editorakit.dev/docs/theming", excerpt: `${query} ${limit}` }],
    page: async (page) => (page.includes("theming") ? { title: "Theming", url: "https://docs.editorakit.dev/docs/theming", markdown: "Body" } : null),
  };
  const handle = remote({ docs });
  const found = (await call(handle, "search_docs", { query: "dark", limit: 99 })).content[0].text;
  assert.match(found, /1\. Theming\n {3}https:\/\/docs\.editorakit\.dev\/docs\/theming\n {3}dark 20/);
  assert.match((await call(handle, "get_doc_page", { page: "/docs/theming" })).content[0].text, /^# Theming\nSource: .*\n\nBody$/);
  assert.equal((await call(handle, "get_doc_page", { page: "/docs/nope" })).isError, true);
  assert.equal((await call(handle, "search_docs", { query: " " })).isError, true);
  assert.match((await call(handle, "search_docs", { query: "x".repeat(201) })).content[0].text, /too long/);
  assert.match((await call(handle, "search_docs", { query: "dark", limit: "5" })).content[0].text, /limit must be a number/);
});

test("negotiates the protocol version and rejects malformed messages", async () => {
  assert.equal(negotiateVersion("2025-06-18"), "2025-06-18");
  assert.equal(negotiateVersion("1999-01-01"), "2025-11-25");
  const handle = remote();
  const init = await handle({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } });
  assert.equal(init.result.protocolVersion, "2025-03-26");
  assert.match(init.result.instructions, /get_copy_files/);
  assert.equal((await handle([])).error.code, -32600);
  assert.equal((await handle({ jsonrpc: "2.0", id: 4 })).error.code, -32600);
  assert.equal(await handle({ jsonrpc: "2.0" }), null);
});

test("posix path helpers match Node's for the paths copies use", () => {
  const cases = [["a/b", "c"], ["a/b/", "../c"], ["src/components/editora", "core/components/ui-button.ts"]];
  for (const parts of cases) assert.equal(posix.join(...parts), path.posix.join(...parts));
  const rel = [["src/x/react/components", "src/x/core/standalone/button"], ["a/b", "a/b/c"], ["a", "a"]];
  for (const [from, to] of rel) assert.equal(posix.relative(from, to), path.posix.relative(from, to));
  for (const value of ["a/b/c.ts", "c.ts", "/a"]) assert.equal(posix.dirname(value), path.posix.dirname(value));
});

test("names never reach Object.prototype, and arguments are checked", async () => {
  const handle = remote();
  for (const name of ["constructor", "__proto__", "toString", "hasOwnProperty", "block-constructor"]) {
    const result = await call(handle, "get_copy_files", { names: [name] });
    assert.equal(result.isError, true, name);
    assert.match(result.content[0].text, /Unknown names/, name);
    assert.equal((await call(handle, "get_component_source", { name })).isError, true, name);
  }
  assert.equal((await call(handle, "get_component_docs", { name: "block-__proto__" })).isError, true);
  const bad = [
    ["get_component_docs", { name: { a: 1 } }, /name must be a string/],
    ["get_component_docs", {}, /name is required/],
    ["get_copy_files", { names: [{}] }, /non-empty strings/],
    ["get_copy_files", { names: Array.from({ length: 31 }, (_, i) => `n${i}`) }, /at most 30/],
    ["get_copy_files", { names: ["x".repeat(101)] }, /at most 100 characters/],
    ["get_copy_files", { names: ["button"], files: "x" }, /files must be a non-empty array/],
    ["get_copy_files", { names: ["button"], dir: "C:/x" }, /relative folder/],
    ["get_copy_files", { names: ["button"], dir: "~/x" }, /relative folder/],
    ["get_copy_files", { names: ["button"], dir: "a//b" }, /relative folder/],
    ["get_copy_files", { names: ["button"], react: "yes" }, /true or false/],
    ["list_components", { query: { x: 1 } }, /query must be a string/],
    ["list_components", { kind: "nope" }, /kind must be/],
    ["install_command", { names: ["toast"], packageManager: 3 }, /must be a string/],
  ];
  for (const [name, args, message] of bad) {
    const result = await call(handle, name, args);
    assert.equal(result.isError, true, `${name} ${JSON.stringify(args).slice(0, 60)}`);
    assert.match(result.content[0].text, message);
  }
  // Repeated names count once.
  const twice = (await call(handle, "get_copy_files", { names: ["spinner", "spinner", " spinner "] })).content[0].text;
  assert.match(twice, /^Spinner: /);
});

test("a server fault is reported without its details in remote mode", async () => {
  const seen = [];
  const handle = remote({ readSources: async () => { throw new Error("secret path /srv/x"); }, onError: (error, tool) => seen.push([tool, error.message]) });
  const result = await call(handle, "get_component_source", { name: "spinner" });
  assert.equal(result.isError, true);
  assert.doesNotMatch(result.content[0].text, /secret/);
  assert.deepEqual(seen, [["get_component_source", "secret path /srv/x"]]);
});
