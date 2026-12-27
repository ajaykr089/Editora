# @editora/agent

## 0.1.4

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/ai-review@0.4.1

## 0.1.3

### Patch Changes

- Updated dependencies [0337f28]
  - @editora/ai-review@0.4.0

## 0.1.2

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.
- Updated dependencies [df380f3]
  - @editora/ai-review@0.3.2

## 0.1.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/ai-review@0.3.1

## 0.1.0

### Minor Changes

- 2d925b8: New package `@editora/agent`: an AI agent that reads and edits the whole document, with every edit shown as a suggestion to accept or reject. It ships seven document tools, an agent loop with Ollama, OpenAI-compatible and Claude providers (plus a server-side proxy for keys), a chat panel and Editora plugin, and `editora-mcp`, an MCP server that lets Claude Desktop, Claude Code, Cursor or any MCP client edit the document open in your page.

  `@editora/ai-review`: `AIReview.update()` and `finish()` also take one proposed string per block, where an empty string deletes that block's text as an inline suggestion. `textBlocks` and `BLOCK_SELECTOR` are exported.

### Patch Changes

- Updated dependencies [2d925b8]
  - @editora/ai-review@0.3.0
