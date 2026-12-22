#!/usr/bin/env node
/* Writes server.json, the entry for `editora mcp` in the official MCP Registry (registry.modelcontextprotocol.io),
 * from package.json, so its version is always the version on npm.
 *
 *   npm run mcp:server-json -w @editora/cli        writes packages/cli/server.json (not committed)
 *   cd packages/cli && mcp-publisher publish       after that version is on npm
 *
 * The registry checks that the npm package's "mcpName" equals "name" here, so it only accepts a version that was
 * published with the mcpName field. Run it after a release, never before one.
 */
const fs = require("fs");
const path = require("path");

const SCHEMA = "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json";
const REMOTE_URL = "https://mcp.editorakit.dev/mcp";

function serverJson(pkg = require("../package.json")) {
  return {
    $schema: SCHEMA,
    name: pkg.mcpName,
    title: "Editora UI",
    description: "Find Editora UI components, read their props and events, and copy their source into a project.",
    repository: { url: "https://github.com/ajaykr089/Editora", source: "github", subfolder: "packages/cli" },
    websiteUrl: "https://docs.editorakit.dev/docs/ai-usage",
    version: pkg.version,
    packages: [
      {
        registryType: "npm",
        registryBaseUrl: "https://registry.npmjs.org",
        identifier: pkg.name,
        version: pkg.version,
        runtimeHint: "npx",
        runtimeArguments: [{ type: "named", name: "-y" }],
        packageArguments: [{ type: "positional", value: "mcp" }],
        transport: { type: "stdio" }
      }
    ],
    // The same tools, hosted (sites/mcp), for clients that cannot run npx.
    remotes: [{ type: "streamable-http", url: REMOTE_URL }]
  };
}

if (require.main === module) {
  const json = `${JSON.stringify(serverJson(), null, 2)}\n`;
  if (process.argv.includes("--print")) process.stdout.write(json);
  else {
    const file = path.join(__dirname, "..", "server.json");
    fs.writeFileSync(file, json);
    console.log(`Wrote ${path.relative(process.cwd(), file)} for ${serverJson().name}@${serverJson().version}`);
  }
}

module.exports = { serverJson, SCHEMA, REMOTE_URL };
