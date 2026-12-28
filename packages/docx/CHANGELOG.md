# @editora/docx

## 0.5.0

### Minor Changes

- 0877c0a: Equations work both ways. Formulas (KaTeX, MathJax or MathML in the HTML) become Word equations that can be edited in Word, and equations in Word files are read as formulas instead of running text.

### Patch Changes

- Updated dependencies [5bf05ff]
  - @editora/rich-text-convert@0.4.0

## 0.4.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.
- Updated dependencies [17c6bdd]
  - @editora/rich-text-convert@0.3.2

## 0.4.0

### Minor Changes

- 2eeb4e1: New `pause` option for writing long documents: it is called between blocks and pages, and may return a promise, so that the page can draw and answer clicks in the meantime. Throwing in it stops the work. PDF files are also finished faster.

### Patch Changes

- Updated dependencies [81689d0]
  - @editora/rich-text-convert@0.3.1

## 0.3.1

### Patch Changes

- 0d797a4: Checklists made with a box as the bullet (Google Docs, and Word lists with the Wingdings boxes) are now read as task lists, not as plain bullets.

  Task lists it writes have a tab stop right after the box, so that Google Docs does not push their text a level further in.

## 0.3.0

### Minor Changes

- a4b0224: Word files keep their look, and the files it writes hold up in Word.

  **Kept both ways now:** text colour, shading, size and font, alignment, image size, side and link, column widths, cell colours, and links to places inside the document. Pass `formatting: false` to `readDocx` for structure only, as before. Use it with `@editora/rich-text-convert` 0.3 or later, which carries these to your editor.

  **New in `writeDocx`:** `header`, `footer`, `pageNumbers`, `orientation`, `margin`, more page sizes, `subject`, `keywords`, `baseUrl` for relative links and images, and `rasterizeImage`. In browsers, SVG, WebP, AVIF and HEIC images are converted to PNG. The command line has the matching options and reads images next to the file.

  **Headers, footers, comments and charts are read too:**

  - `readDocx` returns `layout`: page size, margins, header and footer. `writeDocx(doc, { ...layout })` writes them again.
  - `readDocx` returns `comments`, with replies and what is resolved, in the shape Editora's comments plugin uses. `writeDocx(doc, { comments })` writes them as Word comments.
  - Charts become pictures drawn from the numbers in the file, or tables with `charts: 'table'`. The newest kinds (sunburst, waterfall...) are still left out, with a warning.

  **Fixed when writing:**

  - Some characters and link addresses made a file that Word reports as damaged.
  - Bullets inside numbered lists became numbers, and nested lists lost their start number.
  - Every table got a header look, and two tables in a row became one.
  - Code, tables and paragraphs in a list item left the list. Task lists showed a bullet and a box; they are now boxes you can tick.
  - Arabic and Hebrew paragraphs started on the left.
  - An image wider than its table cell, or taller than the page, ran off it.

  **Fixed when reading:**

  - Numbered headings became list items, and a list that continued after a paragraph restarted at 1.
  - Hidden text was shown. It is now left out, with a warning.
  - Links that could run scripts were kept. They are now removed, with a warning.
  - Links and images in footnotes could point at the wrong target.

### Patch Changes

- Updated dependencies [b37e00a]
  - @editora/rich-text-convert@0.3.0

## 0.2.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.
- Updated dependencies [df380f3]
  - @editora/rich-text-convert@0.2.1

## 0.2.0

### Minor Changes

- 21d4541: Page breaks are kept. The document tree has a new `{ type: 'pageBreak' }` block.

  - **HTML** reads the page-break plugin's `<div class="rte-page-break">`, Word's and Google Docs' page-break markup, and `page-break-before/after: always` or `break-before/after: page` on any block. Breaks that meet count as one. It writes the plugin's `<div>`, with a style that also breaks the page when printed elsewhere.
  - **Markdown** keeps a page break as that same raw HTML.
  - **Tiptap, ProseMirror, Lexical, Slate and Portable Text** read the page-break nodes their extensions use (`pageBreak`, `page_break`, `page-break`). None of these formats, nor Editora's Editor.js output, has a built-in page-break node, so writing to them drops page breaks with a warning.
  - **Word** reads page-break runs, "Page break before" (set on a paragraph or inherited from its style) and next-page section breaks. A break before the first block or after the last one is left out, because it would only add a blank page. Word files are written with Word's own page breaks. Column breaks are still dropped, and the warning now says "Column breaks were dropped".

  If your code switches over every block type, add a `pageBreak` case.

### Patch Changes

- Updated dependencies [21d4541]
  - @editora/rich-text-convert@0.2.0

## 0.1.2

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.
- Updated dependencies [da1196b]
  - @editora/rich-text-convert@0.1.1

## 0.1.1

### Patch Changes

- b7d7881: Typings now resolve in TypeScript projects that use `moduleResolution: "NodeNext"` or `"node16"` (they failed with TS2834 because relative imports had no file extension).

## 0.1.0

### Minor Changes

- 4c1f09d: New package: read and write Word .docx files with no dependencies, through the same document tree as @editora/rich-text-convert. Real headings, nested numbered lists, links, images, tables with merged cells, footnotes and tracked changes, structure inferred for files that have none, and warnings for anything that cannot be carried over. Includes an import/export UI (`@editora/docx/ui`: drag and drop, file picker, accessible report cards, download) and an `editora-docx` CLI.
