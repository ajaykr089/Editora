# @editora/docx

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
