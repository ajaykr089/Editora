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
  assert.deepEqual(await names(remote()), ["list_components", "get_component_docs", "get_component_source", "get_copy_files", "install_command", "list_editor_plugins", "get_editor_plugin", "get_editor_setup"]);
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

// A minimal JSON Schema check for what output schemas use: type (and type lists), properties, required, items, enum.
function conforms(value, schema, at = "$") {
  const types = [].concat(schema.type || []);
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
  if (types.length && !types.includes(kind) && !(kind === "integer" && types.includes("number"))) throw new Error(`${at}: ${kind} is not ${types.join("|")}`);
  if (schema.enum && !schema.enum.includes(value)) throw new Error(`${at}: ${value} not in enum`);
  if (kind === "object") {
    for (const key of schema.required || []) if (!(key in value)) throw new Error(`${at}.${key} is required`);
    for (const [key, sub] of Object.entries(schema.properties || {})) if (key in value) conforms(value[key], sub, `${at}.${key}`);
  }
  if (kind === "array" && schema.items) value.forEach((item, i) => conforms(item, schema.items, `${at}[${i}]`));
}

test("every tool has a title, annotations and an output schema, and its results conform", async () => {
  const docs = {
    base: "https://docs.editorakit.dev",
    list: async () => [{ path: "theming/dark-mode.md", url: "https://docs.editorakit.dev/docs/theming/dark-mode", title: "Dark Mode", excerpt: "Dark." }],
    search: async () => [{ title: "Dark Mode", url: "https://docs.editorakit.dev/docs/theming/dark-mode", path: "/docs/theming/dark-mode", excerpt: "Dark." }],
    page: async (page) => (String(page).includes("dark-mode") ? { title: "Dark Mode", url: "https://docs.editorakit.dev/docs/theming/dark-mode", markdown: "# Dark Mode\n\nBody" } : null),
  };
  const handle = remote({ docs });
  const { tools } = (await handle({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result;
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
  for (const tool of tools) {
    assert.ok(tool.title, tool.name);
    assert.equal(tool.outputSchema.type, "object", tool.name);
    assert.equal(tool.annotations.readOnlyHint, true, tool.name);
    assert.equal(tool.annotations.openWorldHint, false, tool.name);
  }
  const calls = {
    list_components: [{ query: "date" }, { query: "zzzz-none" }],
    get_component_docs: [{ name: "Button" }, { name: "block-login" }],
    get_component_source: [{ name: "spinner" }],
    get_copy_files: [{ names: ["spinner"], packageManager: "pnpm" }],
    install_command: [{ names: ["toast"] }],
    search_docs: [{ query: "dark" }],
    get_doc_page: [{ page: "/docs/theming/dark-mode" }],
    list_editor_plugins: [{}, { query: "table" }, { query: "zzzz-none" }, { entry: "enterprise" }],
    get_editor_plugin: [{ name: "TrackChangesPlugin" }, { name: "bold" }, { name: "media-manager" }],
    get_editor_setup: [{}, { framework: "web-component", plugins: ["mentions", "link"] }, { plugins: ["all"], packageManager: "pnpm" }],
  };
  for (const [name, list] of Object.entries(calls)) {
    for (const args of list) {
      const answer = await call(handle, name, args);
      assert.ok(!answer.isError, `${name}: ${answer.content[0].text}`);
      assert.ok(answer.structuredContent, name);
      conforms(answer.structuredContent, byName[name].outputSchema, name);
    }
  }
  const copy = (await call(handle, "get_copy_files", { names: ["spinner"], prefix: "acme" })).structuredContent;
  assert.ok(copy.files.every((file) => file.path.startsWith("src/components/editora/") && file.source && file.content));
  assert.deepEqual(copy.remaining, []);
  assert.equal((await call(handle, "get_component_docs", { name: "block-login" })).structuredContent.kind, "block");
  assert.equal((await call(handle, "install_command", { names: ["toast"], packageManager: "bun" })).structuredContent.command, "bun add @editora/toast");
});

test("copy_components is the one tool that writes, and says so; its result has structured content", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "editora-mcp-structured-"));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "p", dependencies: { react: "^18.3.1" } }));
  const local = createMcpHandler({ cwd: dir, source: repo, version: "test", cli: { findProject: cli.findProject, findPackageManager: cli.findPackageManager } });
  const { tools } = (await local({ jsonrpc: "2.0", id: 1, method: "tools/list" })).result;
  const copyTool = tools.find((tool) => tool.name === "copy_components");
  assert.deepEqual(copyTool.annotations, { title: copyTool.title, readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false });
  const answer = await call(local, "copy_components", { names: ["spinner"], dryRun: true });
  conforms(answer.structuredContent, copyTool.outputSchema);
  assert.equal(answer.structuredContent.dryRun, true);
  assert.ok(answer.structuredContent.files.length > 1);
});

test("resources: catalog, component API template, docs pages with paging", async () => {
  const pages = Array.from({ length: 150 }, (_, i) => ({ path: `p${i}.md`, url: `https://docs.editorakit.dev/docs/p${i}`, title: `Page ${i}`, excerpt: "x" }));
  const docs = {
    base: "https://docs.editorakit.dev",
    list: async () => pages,
    search: async () => [],
    page: async (page) => (page === "https://docs.editorakit.dev/docs/p7" ? { title: "Page 7", url: page, markdown: "# Page 7" } : null),
  };
  const handle = remote({ docs });
  const rpc = async (method, params) => handle({ jsonrpc: "2.0", id: 3, method, params });
  const first = (await rpc("resources/list")).result;
  assert.equal(first.resources.length, 100);
  assert.equal(first.resources[0].uri, "editora://components");
  assert.equal(first.nextCursor, "100");
  const second = (await rpc("resources/list", { cursor: first.nextCursor })).result;
  assert.equal(second.resources.length, 53);
  assert.equal(second.nextCursor, undefined);
  assert.equal((await rpc("resources/list", { cursor: "abc" })).error.code, -32602);

  const templates = (await rpc("resources/templates/list")).result.resourceTemplates.map((t) => t.uriTemplate);
  assert.deepEqual(templates, ["editora://components/{name}/api", "editora://editor/plugins/{name}", "https://docs.editorakit.dev/docs/{+path}"]);

  const catalog = JSON.parse((await rpc("resources/read", { uri: "editora://components" })).result.contents[0].text);
  assert.ok(catalog.react.includes("Button") && catalog.elements.includes("ui-button") && catalog.blocks.some((b) => b.name === "block-login"));
  const api = (await rpc("resources/read", { uri: "editora://components/DatePicker/api" })).result.contents[0];
  assert.equal(api.mimeType, "text/markdown");
  assert.match(api.text, /^# DatePicker API/);
  assert.match((await rpc("resources/read", { uri: "editora://components/date-picker/api" })).result.contents[0].text, /^# DatePicker API/);
  assert.equal((await rpc("resources/read", { uri: "https://docs.editorakit.dev/docs/p7" })).result.contents[0].text, "# Page 7");

  for (const name of ["../../../README", "a/../../intro", "..", "x.md"]) {
    assert.equal((await call(handle, "get_component_docs", { name })).isError, true, name);
  }
  for (const uri of ["editora://components/%2E%2E%2F%2E%2E%2Fintro/api", "editora://components/constructor/api", "editora://components/NoSuch/api", "https://docs.editorakit.dev/docs/nope", "file:///etc/passwd", "editora://components/%E0%A4%A/api"]) {
    const missing = await rpc("resources/read", { uri });
    assert.equal(missing.error.code, -32002, uri);
  }
  assert.equal((await rpc("resources/read", {})).error.code, -32602);
  // Locally there are no docs: the catalog and the API template only.
  const local = remote({ mode: "local" });
  const localList = (await local({ jsonrpc: "2.0", id: 1, method: "resources/list" })).result;
  assert.deepEqual(localList.resources.map((r) => r.uri), ["editora://components", "editora://editor/plugins", "editora://editor/props"]);
  const init = (await local({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} })).result;
  assert.deepEqual(init.capabilities, { tools: {}, resources: {}, prompts: {} });
});

test("editor tools: find plugins by any name, show options, and set up React or the web component", async () => {
  const handle = remote();
  const plugin = async (name) => (await call(handle, "get_editor_plugin", { name })).structuredContent;
  for (const name of ["TrackChangesPlugin", "trackChanges", "track-changes", "trackchanges", "Track Changes"]) assert.equal((await plugin(name)).export, "TrackChangesPlugin", name);
  assert.equal((await plugin("bullist")).export, "ListPlugin");
  assert.equal((await plugin("undo")).export, "HistoryPlugin");
  const track = await plugin("trackChanges");
  assert.equal(track.import, "@editora/plugins/enterprise");
  assert.equal(track.imports.subpath, "@editora/plugins/track-changes");
  assert.match(track.options, /export interface TrackChangesPluginOptions \{[\s\S]*author\?: string/);
  const bold = await plugin("bold");
  assert.equal(bold.hasOptions, false);
  assert.equal(bold.options, null);
  assert.equal((await plugin("table")).docsUrl, "https://docs.editorakit.dev/docs/plugins/table");
  for (const name of ["constructor", "__proto__", "nope", "../../x"]) assert.equal((await call(handle, "get_editor_plugin", { name })).isError, true, name);
  assert.equal((await call(handle, "get_editor_plugin", {})).isError, true);

  const all = (await call(handle, "list_editor_plugins", {})).structuredContent.plugins;
  assert.ok(all.length >= 50);
  assert.ok(all.every((p) => p.import.startsWith("@editora/plugins/")));
  assert.ok((await call(handle, "list_editor_plugins", { entry: "lite" })).structuredContent.plugins.every((p) => p.import === "@editora/plugins/lite"));
  assert.equal((await call(handle, "list_editor_plugins", { entry: "pro" })).isError, true);
  assert.deepEqual((await call(handle, "list_editor_plugins", { query: "track changes" })).structuredContent.plugins.map((p) => p.export), ["TrackChangesPlugin"]);

  const react = (await call(handle, "get_editor_setup", { plugins: ["bold", "table", "trackChanges", "history", "math"], packageManager: "yarn" })).structuredContent;
  assert.equal(react.installCommand, "yarn add @editora/core @editora/react @editora/plugins @editora/themes");
  assert.match(react.code, /import \{ BoldPlugin, TablePlugin, HistoryPlugin \} from '@editora\/plugins\/lite';/);
  assert.match(react.code, /import \{ TrackChangesPlugin \} from '@editora\/plugins\/enterprise';/);
  assert.match(react.code, /import \{ MathPlugin \} from '@editora\/plugins\/math';/);
  assert.match(react.code, /TrackChangesPlugin\(\{ \/\* author: … \*\/ \}\)/);
  assert.equal(react.toolbar, "undo redo | bold table trackchanges math");
  assert.deepEqual(react.needsOptions, ["TrackChangesPlugin"]);
  assert.match(react.props, /export interface RichTextEditorProps/);
  // Every plugin's import names a real export of that entry point (lite.ts, enterprise.ts or its subpath).
  for (const p of all) {
    const from = p.import.replace("@editora/plugins/", "");
    const file = ["lite", "enterprise"].includes(from) ? `packages/plugins/src/${from}.ts` : `packages/plugins/${from}/src/index.ts`;
    assert.match(fs.readFileSync(path.join(repo, file), "utf8"), new RegExp(`\\b${p.export}\\b`), `${p.export} from ${p.import}`);
  }

  const wc = (await call(handle, "get_editor_setup", { framework: "web-component", plugins: ["bold", "mentions", "trackChanges"] })).structuredContent;
  assert.equal(wc.installCommand, "npm install @editora/core @editora/plugins @editora/themes");
  assert.match(wc.code, /<editora-editor name="body" plugins="bold mentions trackChanges"/);
  assert.match(wc.code, /pluginConfig: \{ mentions: \{ \/\* items: … \*\/ \}, trackChanges: \{ \/\* author: … \*\/ \} \}/);
  assert.equal(wc.props, null);
  const everything = (await call(handle, "get_editor_setup", { plugins: ["all"] })).structuredContent;
  assert.ok(everything.plugins.length >= 50 && !everything.plugins.includes("CollaborationPlugin"));
  assert.deepEqual((await call(handle, "get_editor_setup", {})).structuredContent.plugins, ["HeadingPlugin", "BoldPlugin", "ItalicPlugin", "UnderlinePlugin", "ListPlugin", "LinkPlugin", "HistoryPlugin"]);
  for (const args of [{ framework: "vue" }, { plugins: ["bold", "nope"] }, { plugins: "bold" }, { plugins: Array(41).fill("bold") }]) {
    assert.equal((await call(handle, "get_editor_setup", args)).isError, true, JSON.stringify(args).slice(0, 60));
  }
});

test("editor resources and prompts", async () => {
  const handle = remote();
  const rpc = async (method, params) => handle({ jsonrpc: "2.0", id: 4, method, params });
  const catalog = JSON.parse((await rpc("resources/read", { uri: "editora://editor/plugins" })).result.contents[0].text);
  assert.ok(catalog.plugins.some((p) => p.export === "TablePlugin") && catalog.versions["@editora/plugins"]);
  assert.match((await rpc("resources/read", { uri: "editora://editor/props" })).result.contents[0].text, /RichTextEditorProps/);
  assert.match((await rpc("resources/read", { uri: "editora://editor/plugins/track-changes" })).result.contents[0].text, /^# TrackChangesPlugin/);
  for (const uri of ["editora://editor/plugins/nope", "editora://editor/plugins/constructor", "editora://editor/plugins/a/b"]) assert.equal((await rpc("resources/read", { uri })).error.code, -32002, uri);

  const prompts = (await rpc("prompts/list")).result.prompts;
  assert.deepEqual(prompts.map((p) => p.name), ["add-rich-text-editor", "build-ui-with-editora", "editora-theming"]);
  const editor = (await rpc("prompts/get", { name: "add-rich-text-editor", arguments: { features: "tables", framework: "react" } })).result;
  assert.equal(editor.messages[0].role, "user");
  assert.match(editor.messages[0].content.text, /with tables[\s\S]*get_editor_setup with framework "react"/);
  assert.match((await rpc("prompts/get", { name: "add-rich-text-editor" })).result.messages[0].content.text, /^Add the Editora rich-text editor to this project\./);
  assert.equal((await rpc("prompts/get", { name: "build-ui-with-editora", arguments: {} })).error.code, -32602);
  assert.equal((await rpc("prompts/get", { name: "build-ui-with-editora", arguments: { screen: 5 } })).error.code, -32602);
  assert.equal((await rpc("prompts/get", { name: "constructor" })).error.code, -32602);
  assert.equal((await rpc("prompts/get", {})).error.code, -32602);
});

test("an index without editor data says so instead of failing", async () => {
  const handle = createMcpCore({
    version: "t",
    mode: "remote",
    getIndex: async () => ({ index: { schema: 1, files: {}, elements: {}, react: {}, blocks: {} } }),
    readSources: async () => ({}),
    readDoc: async () => null,
  });
  const answer = await call(handle, "list_editor_plugins", {});
  assert.equal(answer.isError, true);
  assert.match(answer.content[0].text, /no editor data/);
  assert.equal((await handle({ jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "editora://editor/plugins" } })).error.code, -32602);
});
