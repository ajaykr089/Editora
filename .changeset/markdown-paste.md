---
"@editora/markdown-shortcuts": minor
"@editora/plugins": minor
"@editora/core": minor
---

Pasting Markdown: with the Markdown shortcuts plugin, plain text that clearly is Markdown (a chat assistant's Copy button, a README, notes from a code editor) comes in formatted: headings, bold and italic, links and images, nested lists, task lists as checklist items, quotes, code blocks and tables. Like a typed shortcut it is two undo steps, so Undo gives back the text as pasted; Cmd/Ctrl+Shift+V pastes plain text, nothing converts inside code, and formatted HTML on the clipboard is left to the editor's usual paste. Turn it off with `rules: { paste: false }`. Uses `@editora/paste-cleaner`'s converter, bundled in.
