---
'@editora/rich-text-convert': minor
'@editora/docx': minor
---

Page breaks are kept. The document tree has a new `{ type: 'pageBreak' }` block.

- **HTML** reads the page-break plugin's `<div class="rte-page-break">`, Word's and Google Docs' page-break markup, and `page-break-before/after: always` or `break-before/after: page` on any block. Breaks that meet count as one. It writes the plugin's `<div>`, with a style that also breaks the page when printed elsewhere.
- **Markdown** keeps a page break as that same raw HTML.
- **Tiptap, ProseMirror, Lexical, Slate and Portable Text** read the page-break nodes their extensions use (`pageBreak`, `page_break`, `page-break`). None of these formats, nor Editora's Editor.js output, has a built-in page-break node, so writing to them drops page breaks with a warning.
- **Word** reads page-break runs, "Page break before" (set on a paragraph or inherited from its style) and next-page section breaks. A break before the first block or after the last one is left out, because it would only add a blank page. Word files are written with Word's own page breaks. Column breaks are still dropped, and the warning now says "Column breaks were dropped".

If your code switches over every block type, add a `pageBreak` case.
