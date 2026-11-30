---
"@editora/markdown-shortcuts": minor
"@editora/plugins": minor
"@editora/core": minor
---

New Markdown shortcuts plugin: format as you type. At the start of a paragraph, `# ` to `###### ` make headings, `- ` and `1. ` lists (continuing a list above), `[ ] ` checklist items and `> ` quotes; `---` and Enter makes a horizontal rule and ` ``` ` opens the code sample dialog. `**bold**`, `*italic*`, `` `code` `` and `~~struck~~` format as you type the closing characters, and the caret stays outside the formatting. Each shortcut is two undo steps, so Undo (or Backspace straight after) leaves what you typed. `snake_case`, `2*3*4` and code are left alone. Optional typography (em dash, ellipsis, arrows, ©). Import `MarkdownShortcutsPlugin` from `@editora/plugins` (also in `/lite`) or `@editora/plugins/markdown-shortcuts`; `<editora-editor plugins="... markdownShortcuts">` loads it in the web component.
