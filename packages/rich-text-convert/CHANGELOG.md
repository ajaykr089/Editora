# @editora/rich-text-convert

## 0.4.0

### Minor Changes

- 5bf05ff: Reading HTML:

  - A formula drawn by KaTeX, MathJax or MathML is read once, where it came out three times before. Its MathML is kept, for formats that can show it (HTML, PDF, Word); the others get a line of text with superscripts and subscripts.
  - Footnotes and tables of contents are known as such, and footnote numbers link to their note.
  - Indents, first-line indents, line heights, and lists with letters or roman numerals are kept, and written back to HTML.
  - An `<svg>` drawn in the page is read as an image, with its filters and HTML labels, also in the middle of a paragraph.
  - Table captions are kept, and the summary of a collapsible section no longer runs into its text.

## 0.3.2

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.3.1

### Patch Changes

- 81689d0: Reading Markdown no longer slows to a crawl on a long paragraph with many marks that never close, such as stray `*` or `<b>`: 100 KB of them took up to a minute, and now takes less than a tenth of a second. The result is the same.

  A paragraph that starts like a numbered list ("1. one") is written as `1\. one`. It was written as `\1. one`, which shows the backslash.

## 0.3.0

### Minor Changes

- b37e00a: Text colour, shading, size and font, alignment, image size and link, column widths and cell colours are now part of the document tree.

  HTML, Lexical, Slate and Plate read and write them. Tiptap gets alignment, image sizes and column widths, and text styles with the new `tiptap: { textStyle: true }` option (Tiptap rejects marks it does not know, so it is off by default). Other formats report what they cannot hold, so `--strict` can now fail on styled content that passed before.

  Two images in a row, each on its own line, no longer end up side by side in HTML.

  HTML keeps the marks that show which text a comment is about (`data-comment-id`), as Editora's comments plugin writes them. Other formats say when they are lost.

## 0.2.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.2.0

### Minor Changes

- 21d4541: Page breaks are kept. The document tree has a new `{ type: 'pageBreak' }` block.

  - **HTML** reads the page-break plugin's `<div class="rte-page-break">`, Word's and Google Docs' page-break markup, and `page-break-before/after: always` or `break-before/after: page` on any block. Breaks that meet count as one. It writes the plugin's `<div>`, with a style that also breaks the page when printed elsewhere.
  - **Markdown** keeps a page break as that same raw HTML.
  - **Tiptap, ProseMirror, Lexical, Slate and Portable Text** read the page-break nodes their extensions use (`pageBreak`, `page_break`, `page-break`). None of these formats, nor Editora's Editor.js output, has a built-in page-break node, so writing to them drops page breaks with a warning.
  - **Word** reads page-break runs, "Page break before" (set on a paragraph or inherited from its style) and next-page section breaks. A break before the first block or after the last one is left out, because it would only add a blank page. Word files are written with Word's own page breaks. Column breaks are still dropped, and the warning now says "Column breaks were dropped".

  If your code switches over every block type, add a `pageBreak` case.

## 0.1.1

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 0.1.0

### Minor Changes

- e6f1deb: New package: convert rich text between Tiptap/ProseMirror JSON, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown, with a report of everything that could not be carried over. Includes a `rich-text-convert` CLI.
