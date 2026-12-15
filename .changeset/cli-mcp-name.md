---
"@editora/cli": patch
---

`package.json` now has `mcpName: "io.github.ajaykr089/editora"`, which the official MCP Registry checks before it lists `editora mcp`, and `npm run mcp:server-json` writes the registry entry for the current version.
