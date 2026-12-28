# @editora/markdown-shortcuts

## 0.2.4

### Patch Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

- Updated dependencies [8257055]
  - @editora/core@1.10.0

## 0.2.3

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/core@1.9.1

## 0.2.2

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.2.1

### Patch Changes

- f292fdb: Plain Node can now import every package, on any Node version from 16 to the newest release. Until now the ES build
  was published only as `.js` in packages that also ship CommonJS, so Node read it as CommonJS: `import` failed on
  Node 16, 18 and 20.0-20.18, and newer Nodes only managed by guessing from the syntax. Each ES file now also ships as
  an `.mjs` copy, and the `import` condition points Node at it.

  Nothing changes for apps that use a bundler: a new `module` condition, ahead of `import`, keeps webpack (4 and 5),
  Vite, esbuild, Rollup and Next.js on exactly the `.js` files they used before. The `module` and `main` fields,
  `require`, and every existing file path (CDN links and import maps included) are unchanged.

- Updated dependencies [17f7c54]
- Updated dependencies [f292fdb]
  - @editora/core@1.5.2

## 0.2.0

### Minor Changes

- d498a8d: Pasting Markdown: with the Markdown shortcuts plugin, plain text that clearly is Markdown (a chat assistant's Copy button, a README, notes from a code editor) comes in formatted: headings, bold and italic, links and images, nested lists, task lists as checklist items, quotes, code blocks and tables. Like a typed shortcut it is two undo steps, so Undo gives back the text as pasted; Cmd/Ctrl+Shift+V pastes plain text, nothing converts inside code, and formatted HTML on the clipboard is left to the editor's usual paste. Turn it off with `rules: { paste: false }`. Uses `@editora/paste-cleaner`'s converter, bundled in.

### Patch Changes

- Updated dependencies [d498a8d]
  - @editora/core@1.4.0

## 0.1.0

### Minor Changes

- 35d03b8: New Markdown shortcuts plugin: format as you type. At the start of a paragraph, `# ` to `###### ` make headings, `- ` and `1. ` lists (continuing a list above), `[ ] ` checklist items and `> ` quotes; `---` and Enter makes a horizontal rule and ` ``` ` opens the code sample dialog. `**bold**`, `*italic*`, `` `code` `` and `~~struck~~` format as you type the closing characters, and the caret stays outside the formatting. Each shortcut is two undo steps, so Undo (or Backspace straight after) leaves what you typed. `snake_case`, `2*3*4` and code are left alone. Optional typography (em dash, ellipsis, arrows, ©). Import `MarkdownShortcutsPlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/markdown-shortcuts`; `<editora-editor plugins="... markdownShortcuts">` loads it in the web component.

### Patch Changes

- Updated dependencies [18f5509]
- Updated dependencies [35d03b8]
  - @editora/core@1.3.0
