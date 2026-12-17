# @editora/paste-cleaner

## 0.2.1

### Patch Changes

- df380f3: The README and homepage shown on npm point at the current sites: editorakit.dev, docs.editorakit.dev and storybook.editorakit.dev. npm shows a package's README and homepage as they were when it was last published, so these still linked to the old Netlify addresses. No code changes.

## 0.2.0

### Minor Changes

- e7db933: Markdown: `![alt](src)` images now convert (http(s) and `data:image` sources only), and a new `taskList` option (`cleanPaste`, `textToHtml`, `markdownToHtml`) writes task items as Editora's checklist markup (`'checklist'`) instead of ☐ / ☑ glyphs (`'glyph'`, the default). `markdownToHtml` takes an options object as its second argument; the old boolean (autolink) still works.

## 0.1.3

### Patch Changes

- da1196b: Export `./package.json`, so `require('<package>/package.json')` works (tools read versions and metadata that way). Before, packages with an `exports` map refused it, and `@editora/ui-core`'s `./*` pattern mapped it to a file that does not exist.

## 0.1.2

### Patch Changes

- 553d978: Typings now resolve in TypeScript projects that use `moduleResolution: "NodeNext"` or `"node16"` (they failed with TS2834 because relative imports had no file extension).

## 0.1.1

### Patch Changes

- 80fff01: `cleanPaste({ text })` works on a server without a DOM: plain text and Markdown no longer need the `parse` option, which is only required for HTML input. For text input, the result's `text` is the pasted text itself.

## 0.1.0

### Minor Changes

- 2fed439: New package: cleans pastes from Word, Word for the web, Google Docs, Google Sheets, Excel, Pages/TextEdit, web pages and VS Code into semantic HTML with real nested lists, headings and header rows, converts Markdown and plain text, and sanitizes against an allow-list. Includes `attachPasteCleaner()` for any contenteditable and an Editora plugin.
