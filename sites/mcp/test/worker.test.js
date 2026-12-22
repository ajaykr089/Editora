import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import worker from "../src/worker.js";
import { resetCache, MAX_FILES_PER_CALL } from "../src/env.js";
import { assets, makeEnv, post, tool } from "./helpers.js";

if (!fs.existsSync(`${assets}/../data/copy-index.json`)) throw new Error("Run `npm run build` in sites/mcp before the tests.");

test("initialize, tools/list and a notification", async () => {
  const env = makeEnv();
  const init = await post(worker, env, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } });
  assert.equal(init.status, 200);
  assert.equal(init.headers.get("Content-Type"), "application/json");
  assert.equal(init.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(init.headers.get("Mcp-Session-Id"), null);
  const body = await init.json();
  assert.equal(body.id, 1);
  assert.equal(body.result.protocolVersion, "2025-06-18");
  assert.equal(body.result.serverInfo.name, "editora");

  const note = await post(worker, env, { jsonrpc: "2.0", method: "notifications/initialized" });
  assert.equal(note.status, 202);
  assert.equal(await note.text(), "");

  const list = await (await post(worker, env, { jsonrpc: "2.0", id: 2, method: "tools/list" }, { "MCP-Protocol-Version": "2025-06-18" })).json();
  assert.deepEqual(list.result.tools.map((t) => t.name), ["list_components", "get_component_docs", "get_component_source", "get_copy_files", "install_command", "list_editor_plugins", "get_editor_plugin", "get_editor_setup", "search_docs", "get_doc_page"]);
});

test("transport errors", async () => {
  const env = makeEnv();
  const status = async (request) => (await worker.fetch(request, env)).status;
  const url = "https://mcp.editorakit.dev/mcp";
  assert.equal((await post(worker, env, "{not json")).status, 400);
  assert.equal((await (await post(worker, env, "{not json")).json()).error.code, -32700);
  assert.equal((await post(worker, env, [{ jsonrpc: "2.0", id: 1, method: "ping" }, { jsonrpc: "2.0", id: 2, method: "ping" }])).status, 400);
  assert.deepEqual(await (await post(worker, env, [{ jsonrpc: "2.0", id: 1, method: "ping" }])).json(), { jsonrpc: "2.0", id: 1, result: {} });
  assert.equal((await post(worker, env, { id: 1, method: "ping" })).status, 400);
  assert.equal((await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" }, { "MCP-Protocol-Version": "1999-01-01" })).status, 400);
  assert.equal((await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" }, { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await post(worker, env, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", pad: "x".repeat(70000) }))).status, 413);
  assert.equal(await status(new Request(url, { headers: { Accept: "text/event-stream" } })), 405);
  assert.equal(await status(new Request(url, { method: "DELETE" })), 405);
  const page = await worker.fetch(new Request(url, { headers: { Accept: "text/html" } }), env);
  assert.equal(page.status, 302);
  const preflight = await worker.fetch(new Request(url, { method: "OPTIONS" }), env);
  assert.equal(preflight.status, 204);
  assert.match(preflight.headers.get("Access-Control-Allow-Headers"), /MCP-Protocol-Version/);
  const unknown = await (await post(worker, env, { jsonrpc: "2.0", id: 3, method: "nope" })).json();
  assert.equal(unknown.error.code, -32601);
});

test("landing page, health and 404", async () => {
  const env = makeEnv();
  const home = await worker.fetch(new Request("https://mcp.editorakit.dev/"), env);
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /claude mcp add --transport http editora https:\/\/mcp\.editorakit\.dev\/mcp/);
  const health = await (await worker.fetch(new Request("https://mcp.editorakit.dev/health"), env)).json();
  assert.equal(health.ok, true);
  assert.match(health.version, /^\d+\.\d+\.\d+/);
  assert.match(String(health.commit), /^[0-9a-f]{40}/);
  assert.match(html, new RegExp(`Serving Editora ${health.version.replace(/\./g, "\\.")}`));
  assert.match(home.headers.get("Content-Security-Policy"), /default-src 'none'/);
  assert.equal(home.headers.get("X-Content-Type-Options"), "nosniff");
  assert.match(await (await worker.fetch(new Request("https://mcp.editorakit.dev/robots.txt"), env)).text(), /Disallow: \/mcp/);
  assert.equal((await worker.fetch(new Request("https://mcp.editorakit.dev/.well-known/oauth-protected-resource"), env)).status, 404);
  assert.equal((await worker.fetch(new Request("https://mcp.editorakit.dev/copy-index.json"), env)).status, 404);
});

test("rate limit answers 429 with Retry-After", async () => {
  const env = makeEnv({ limit: 1 });
  assert.equal((await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" })).status, 200);
  const limited = await post(worker, env, { jsonrpc: "2.0", id: 2, method: "ping" });
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("Retry-After"), "60");
  assert.match((await limited.json()).error.message, /120 per minute/);
});

test("component tools read from the assets", async () => {
  resetCache();
  const env = makeEnv();
  assert.match((await tool(worker, env, "list_components", { query: "date" })).content[0].text, /DatePicker/);
  const docs = (await tool(worker, env, "get_component_docs", { name: "Button" })).content[0].text;
  assert.match(docs, /^# Button API/);
  const source = (await tool(worker, env, "get_component_source", { name: "spinner" })).content[0].text;
  assert.match(source, /===== ui-core\/src\/components\/ui-spinner\.ts =====/);
  const copy = (await tool(worker, env, "get_copy_files", { names: ["button"], prefix: "acme", packageManager: "pnpm" })).content[0].text;
  assert.match(copy, /===== src\/components\/editora\/core\/components\/ui-button\.ts =====/);
  assert.match(copy, /Then install what they import: pnpm add /);
  assert.equal((await tool(worker, env, "install_command", { names: ["toast"], packageManager: "yarn" })).content[0].text, "yarn add @editora/toast");
});

test("one call never reads more source files than the subrequest budget", async () => {
  resetCache();
  const env = makeEnv();
  const text = (await tool(worker, env, "get_copy_files", { names: ["DataViewToolbar", "FiltersBar", "Menubar"] })).content[0].text;
  const reads = env.reads.filter((rel) => rel.startsWith("sources/"));
  assert.ok(reads.length <= MAX_FILES_PER_CALL, `${reads.length} reads`);
  assert.match(text, /files are not shown/);
  // The second call for the same files reads nothing: the isolate keeps them.
  const before = env.reads.length;
  await tool(worker, env, "get_component_source", { name: "Menubar" });
  assert.ok(env.reads.length - before <= MAX_FILES_PER_CALL);
});

test("docs tools", async () => {
  resetCache();
  const env = makeEnv();
  const found = (await tool(worker, env, "search_docs", { query: "dark mode theme" })).content[0].text;
  assert.match(found, /https:\/\/docs\.editorakit\.dev\/docs\/theming\/dark-mode/);
  const page = (await tool(worker, env, "get_doc_page", { page: "https://docs.editorakit.dev/docs/theming/dark-mode" })).content[0].text;
  assert.match(page, /^Source: https:\/\/docs\.editorakit\.dev\/docs\/theming\/dark-mode\n\n# Dark Mode\n/);
  assert.equal(page.match(/^# Dark Mode$/gm).length, 1);
  assert.doesNotMatch(page, /^---$/m);
  assert.equal((await tool(worker, env, "get_doc_page", { page: "/docs/no-such-page" })).isError, true);
  assert.equal((await tool(worker, env, "get_doc_page", { page: "https://example.com/docs/theming/dark-mode" })).isError, true);
});

test("hardened transport: Accept, streamed bodies, headers, server version", async () => {
  const env = makeEnv();
  assert.equal((await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" }, { Accept: "text/event-stream" })).status, 406);
  assert.equal((await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" }, { Accept: "*/*" })).status, 200);
  // A body with no Content-Length (streamed) is still capped.
  const big = new TextEncoder().encode(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", pad: "x".repeat(80000) }));
  const stream = new ReadableStream({ start(controller) { for (let i = 0; i < big.length; i += 8192) controller.enqueue(big.slice(i, i + 8192)); controller.close(); } });
  const streamed = await worker.fetch(new Request("https://mcp.editorakit.dev/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: stream, duplex: "half" }), env);
  assert.equal(streamed.status, 413);
  const ok = await post(worker, env, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal(ok.headers.get("Cache-Control"), "no-store");
  assert.equal(ok.headers.get("X-Content-Type-Options"), "nosniff");
  const meta = JSON.parse(fs.readFileSync(`${assets}/../data/meta.json`, "utf8"));
  assert.equal((await ok.json()).result.serverInfo.version, meta.version);
  assert.equal((await worker.fetch(new Request("https://mcp.editorakit.dev/mcp", { method: "HEAD" }), env)).status, 405);
  assert.equal((await worker.fetch(new Request("https://mcp.editorakit.dev/mcp", { method: "PUT", body: "x" }), env)).status, 405);
});

test("a tool that breaks on the server says so without details", async () => {
  resetCache();
  const env = makeEnv();
  const broken = { ...env, ASSETS: { fetch: async (input) => (String(input.url || input).includes("/sources/") ? new Response("boom", { status: 500 }) : env.ASSETS.fetch(input)) } };
  const errors = [];
  const original = console.error;
  console.error = (line) => errors.push(line);
  try {
    const result = await tool(worker, broken, "get_component_source", { name: "spinner" });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /failed on the server/);
    assert.doesNotMatch(result.content[0].text, /HTTP 500/);
  } finally {
    console.error = original;
  }
  assert.ok(errors.some((line) => /HTTP 500/.test(line)));
  resetCache();
});

test("resources over HTTP: every docs page, the catalog and component API pages", async () => {
  resetCache();
  const env = makeEnv();
  const rpc = async (method, params) => (await post(worker, env, { jsonrpc: "2.0", id: 5, method, params })).json();
  const uris = [];
  let cursor;
  do {
    const page = (await rpc("resources/list", cursor ? { cursor } : undefined)).result;
    uris.push(...page.resources.map((r) => r.uri));
    cursor = page.nextCursor;
  } while (cursor);
  const docsIndex = JSON.parse(fs.readFileSync(`${assets}/../data/docs-index.json`, "utf8"));
  assert.equal(uris.length, docsIndex.pages.length + 3);
  assert.equal(new Set(uris).size, uris.length);
  const page = (await rpc("resources/read", { uri: "https://docs.editorakit.dev/docs/theming/dark-mode" })).result.contents[0];
  assert.equal(page.mimeType, "text/markdown");
  assert.match(page.text, /^# Dark Mode/);
  assert.match((await rpc("resources/read", { uri: "editora://components/Button/api" })).result.contents[0].text, /^# Button API/);
  assert.equal((await rpc("resources/read", { uri: "https://docs.editorakit.dev/docs/nope" })).error.code, -32002);
  const templates = (await rpc("resources/templates/list")).result.resourceTemplates;
  assert.equal(templates.length, 3);
});

test("tool results carry structured content", async () => {
  const env = makeEnv();
  const search = await tool(worker, env, "search_docs", { query: "dark mode" });
  assert.equal(search.structuredContent.results[0].url, "https://docs.editorakit.dev/docs/theming/dark-mode");
  const copy = await tool(worker, env, "get_copy_files", { names: ["badge"] });
  assert.ok(copy.structuredContent.files.length > 3);
  assert.deepEqual(copy.structuredContent.remaining, []);
});

test("the per-isolate limit holds one address to the limit even when the binding lets everything through", async () => {
  const env = makeEnv(); // binding never refuses, as in a busy location before counts sync
  const from = (ip) => ({ "CF-Connecting-IP": ip });
  const statuses = [];
  for (let i = 0; i < 125; i++) statuses.push((await post(worker, env, { jsonrpc: "2.0", id: i, method: "ping" }, from("203.0.113.7"))).status);
  assert.equal(statuses.filter((s) => s === 200).length, 120);
  assert.deepEqual(statuses.slice(120), [429, 429, 429, 429, 429]);
  // Another address is counted on its own; GET pages are not counted.
  assert.equal((await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" }, from("203.0.113.8"))).status, 200);
  assert.equal((await worker.fetch(new Request("https://mcp.editorakit.dev/health", { headers: from("203.0.113.7") }), env)).status, 200);
});

test("without the binding the server still limits, warns once and says so on /health", async () => {
  const env = makeEnv();
  delete env.RATE_LIMITER;
  const health = await (await worker.fetch(new Request("https://mcp.editorakit.dev/health"), env)).json();
  assert.deepEqual(health.rateLimit, { perMinute: 120, binding: false, isolate: true });
  assert.equal((await (await worker.fetch(new Request("https://mcp.editorakit.dev/health"), makeEnv())).json()).rateLimit.binding, true);
  const warnings = [];
  const original = console.warn;
  console.warn = (line) => warnings.push(line);
  try {
    for (let i = 0; i < 121; i++) await post(worker, env, { jsonrpc: "2.0", id: i, method: "ping" }, { "CF-Connecting-IP": "198.51.100.9" });
  } finally {
    console.warn = original;
  }
  assert.ok(warnings.length <= 1);
  assert.equal((await post(worker, env, { jsonrpc: "2.0", id: 1, method: "ping" }, { "CF-Connecting-IP": "198.51.100.9" })).status, 429);
});

test("editor tools over HTTP: every plugin's docs link is a page the server can read", async () => {
  const env = makeEnv();
  const plugins = (await tool(worker, env, "list_editor_plugins", {})).structuredContent.plugins;
  assert.ok(plugins.length >= 50);
  let withDocs = 0;
  for (const p of plugins) {
    const detail = (await tool(worker, env, "get_editor_plugin", { name: p.export })).structuredContent;
    if (!detail.docsUrl) continue;
    withDocs++;
    const page = await tool(worker, env, "get_doc_page", { page: detail.docsUrl });
    assert.ok(!page.isError, `${p.export}: ${detail.docsUrl}`);
  }
  assert.ok(withDocs >= 15);
  const setup = await tool(worker, env, "get_editor_setup", { plugins: ["bold", "comments"] });
  assert.match(setup.structuredContent.code, /CommentsPlugin\(\)/);
  const prompts = (await (await post(worker, env, { jsonrpc: "2.0", id: 1, method: "prompts/list" })).json()).result.prompts;
  assert.equal(prompts.length, 3);
});
