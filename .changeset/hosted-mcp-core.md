---
"@editora/cli": patch
---

`editora mcp` now runs on a shared core (`lib/mcp-core.js`) that the hosted MCP server at mcp.editorakit.dev also uses, so both servers answer from the same tool code. `copy_components` and `install_command` accept an optional `packageManager`, and the server answers `initialize` with a protocol version it supports instead of echoing whatever the client sent. Copying with `editora add --copy` is unchanged.

The MCP Registry entry (`npm run mcp:server-json`) now lists the hosted server as a `streamable-http` remote, and the README points clients that cannot run `npx` to it.

Names such as `constructor` or `__proto__` no longer match Object.prototype when looking up components to copy (`editora add constructor --copy` reported a copy of 0 files), and the MCP tools check their arguments (types, lengths, at most 30 names per call) before doing any work.
