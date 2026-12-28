# @editora/paste-cleaner

## 0.4.2

### Patch Changes

- 8257055: A plugin's `destroy` hook now runs, once for every `init`.

  - `destroy` runs when an editor is removed, before `<editora-editor>` is built again (`setConfig()`, or a move in the page), when the React editor unmounts, and when a plugin leaves its list. It used to be never called.
  - `destroy` gets `{ editorElement }`, the editor that is going away. The same plugin object can serve several editors, so undo only what was done for that one. The object can be started again afterwards.
  - `<editora-editor>` runs `init` once per build, with `{ editorElement }`. It used to run a second time without it.
  - The React editor runs `init` when the editor is on the page instead of while rendering. A plugin object that stays in the list is no longer started again when other props change.
  - The built-in plugins clean up only the editor that goes away. The others on the page keep their open panels, menus, tracking, approval lock and live connection.
  - With two editors on a page, slash commands work only in the editors that have the plugin, each with its own commands.
  - AI review, agent, authorship and paste cleaner listen from `init` on instead of from the moment they are created. A page that uses these plugins without an Editora editor has to call `init()` itself.

## 0.4.1

### Patch Changes

- 17c6bdd: Clearer descriptions and keywords, and a link to the right page of the docs, so that the package is easier to find on npm and in search engines.

## 0.4.0

### Minor Changes

- 3f706b0: Smart paste cleans Word and Google Docs with `@editora/paste-cleaner`.

  - Lists, headings and tables come in as real ones, and the pictures Word puts on the clipboard come along. A picture that cannot be read is reported.
  - Fidelity keeps colours, fonts and sizes. For this, `cleanPaste` has a new option, `keepFonts`.
  - Spaces between formatted words and the line breaks of code are kept.

## 0.3.0

### Minor Changes

- bd47fd9: Word pastes keep more of what was copied.

  - Pictures: Word points its HTML at files on the author's computer (`file:///.../clip_image001.png`), so they were dropped. `cleanPaste` takes the clipboard's RTF as a new `rtf` input and gives those pictures their data from it. `attachPasteCleaner` and the Editora plugin read the RTF themselves, only when the HTML points at local files. Shapes and text boxes Word draws as images are left out.
  - Bold marked `mso-bidi-font-weight: normal` (normal only for right-to-left text) was dropped as if it were Google Docs' non-bold wrapper.
  - A paragraph that continues a list item (same indent, no bullet) stays in that item. It used to end the list.
  - A numbered list starts at the number Word showed (`start`).
  - A level Word skips is kept as depth, under an item with no marker, and the numbers after it are kept (`value`).
  - Empty bookmark ends between list paragraphs no longer split a list in two, so sub-items stay under their item.
  - Items Word wrote as a real `<ul>` between list paragraphs are nested with them.
  - A short line in Word's default size is no longer made a heading when the rest of the copy is set smaller by hand.
  - Google Docs lists with skipped levels keep their numbers the same way.

### Patch Changes

- aebea0a: Numbered headings pasted from Word ("1. Scope" in a numbered Heading style) stay headings. They used to become list items, which lost the heading. The number is kept as text, since the list that numbered them is not kept.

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
