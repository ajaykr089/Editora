const test = require("node:test");
const assert = require("node:assert/strict");
const pkg = require("../package.json");
const { serverJson } = require("../scripts/mcp-server-json");

// The rules the MCP Registry checks (server.schema.json 2025-12-11 and its publish validation).
test("server.json matches the npm package and the registry's rules", () => {
  const server = serverJson();
  assert.equal(server.name, pkg.mcpName, "the registry verifies the npm package by its mcpName");
  assert.match(server.name, /^io\.github\.ajaykr089\/[a-zA-Z0-9._-]+$/, "GitHub namespace of the repository owner");
  assert.ok(server.description.length >= 1 && server.description.length <= 100, `description is ${server.description.length} characters`);
  assert.ok(server.title.length <= 100);
  assert.equal(server.version, pkg.version);
  const [entry] = server.packages;
  assert.equal(entry.identifier, pkg.name);
  assert.equal(entry.version, pkg.version);
  assert.match(entry.version, /^\d+\.\d+\.\d+(-[\w.]+)?$/, "an exact version, never a range or a dist-tag");
  assert.deepEqual(entry.transport, { type: "stdio" });
  assert.deepEqual(entry.packageArguments, [{ type: "positional", value: "mcp" }], "npx -y @editora/cli mcp");
  assert.deepEqual(server.remotes, [{ type: "streamable-http", url: "https://mcp.editorakit.dev/mcp" }], "the hosted server (sites/mcp)");
});
