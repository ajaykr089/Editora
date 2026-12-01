# @editora/markdown-shortcuts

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
