---
"@editora/paste-cleaner": minor
---

Markdown: `![alt](src)` images now convert (http(s) and `data:image` sources only), and a new `taskList` option (`cleanPaste`, `textToHtml`, `markdownToHtml`) writes task items as Editora's checklist markup (`'checklist'`) instead of ☐ / ☑ glyphs (`'glyph'`, the default). `markdownToHtml` takes an options object as its second argument; the old boolean (autolink) still works.
