# @editora/ai-review

## 0.4.2

### Patch Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

## 0.4.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.4.0

### Minor Changes

- 0337f28: An answer that is not complete is now an error instead of a suggestion to delete the rest. The OpenAI-compatible and Ollama providers notice when the connection ends before the service says that it is done, and when the length limit cuts the answer. `createAIReviewHandler` tells clients that ask for it where an answer ends, and `createProxyProvider` asks. Older servers and clients keep working together with new ones. Providers of your own can call `request.onComplete()`.

## 0.3.3

### Patch Changes

- 9677738: After an AI review ends, the document has the keyboard focus again, with the caret after the reviewed text. When a site cannot reach Ollama because Ollama does not accept that site, the message says how to allow it; it only said Ollama was not running.

## 0.3.2

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.3.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 0.3.0

### Minor Changes

- 2d925b8: New package `@editora/agent`: an AI agent that reads and edits the whole document, with every edit shown as a suggestion to accept or reject. It ships seven document tools, an agent loop with Ollama, OpenAI-compatible and Claude providers (plus a server-side proxy for keys), a chat panel and Editora plugin, and `editora-mcp`, an MCP server that lets Claude Desktop, Claude Code, Cursor or any MCP client edit the document open in your page.

  `@editora/ai-review`: `AIReview.update()` and `finish()` also take one proposed string per block, where an empty string deletes that block's text as an inline suggestion. `textBlocks` and `BLOCK_SELECTOR` are exported.

## 0.2.1

### Patch Changes

- c8aff5f: New package `@editora/authorship`: record where every piece of text came from (typed, pasted with its source app, AI with its model, collaborator, editor tool, external), highlight it, replay the writing, export annotated HTML, and verify records with a witness server that only sees hashes.

  `@editora/ai-review` suggestion marks now carry `data-provenance="ai"` with the model and provider, and `@editora/collaboration` announces remote edits with a `provenance:expect` event, so authorship recorders label that text without extra code.

- 553d978: Typings now resolve in TypeScript projects that use `moduleResolution: "NodeNext"` or `"node16"` (they failed with TS2834 because relative imports had no file extension).

## 0.2.0

### Minor Changes

- c2ea539: Ollama Cloud (https://ollama.com) is offered in Model settings as soon as you pass a server endpoint (`userSettings.proxy.url`), so users without a local Ollama have an online option; with a server key (`keyOptional`) it becomes the default. The local option shows its URL (http://localhost:11434), checks whether Ollama is running there and links to the download if not. When a rewrite fails, the error has a "Model settings" button, and messages from your server are shown without the technical prefix. New exports: `OLLAMA_CLOUD_CHOICE`, `proxyChoicesFor`, `defaultSettingsFor`, `isOllamaRunning`.

## 0.1.0

### Minor Changes

- 86017c2: New package: AI rewrites shown as word-level accept/reject suggestions in any contenteditable, with an Editora plugin, streaming, a server proxy, and providers for Ollama (free cloud models through a local Ollama), any OpenAI-compatible API with the user's own key, and Claude.
