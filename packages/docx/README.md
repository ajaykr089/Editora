# @editora/docx

Read and write Word `.docx` files, in the browser or Node, with **no dependencies** (about 33 kB gzipped, plus 8 kB when a file has charts and 4 kB
for the optional import/export UI). Both directions use one document tree, so a Word file comes out as real headings,
nested numbered lists, links, images, merged table cells, colours, sizes and alignment, and goes back into Word the
same way. Anything that cannot be carried over is listed in `warnings`.

Together with [@editora/rich-text-convert](../rich-text-convert) it converts Word files to and from Tiptap,
ProseMirror, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown.

```js
import { readDocx, writeDocx } from '@editora/docx';
import { convert, read } from '@editora/rich-text-convert';

// Word -> your editor
const { doc, warnings } = await readDocx(await file.arrayBuffer());
editor.commands.setContent(convert(doc, { from: 'ast', to: 'tiptap' }).output);

// Your editor -> Word
const { data } = await writeDocx(read(editor.getJSON(), 'tiptap'), { title: 'Report' });
download(new Blob([data]), 'report.docx');
```

Before this you needed two libraries, one per direction (mammoth to read, docx to write), and an HTML step in the
middle.

## Import and export UI

`@editora/docx/ui` adds the pieces people use: drag a Word file onto the editor (or pick one), then see a short
report. Exporting downloads the file and shows the same kind of report. It works with any editor and any framework.

```js
import { createDocxImport, downloadDocx } from '@editora/docx/ui';
import { convert, read } from '@editora/rich-text-convert';

const importer = createDocxImport({
  dropTarget: editorElement,   // shows "Drop a Word file to import it" while a file is dragged over
  onImport: ({ doc }) => editor.setContent(convert(doc, { from: 'ast', to: 'html' }).output),
});
importButton.addEventListener('click', () => importer.open());

saveButton.addEventListener('click', () => downloadDocx(read(editor.getContent(), 'html'), 'Report.docx', { title: 'Report' }));
```

- **The report says what matters.** Content that could not be kept (shapes, embedded objects...) is listed. Formatting that
  was simplified (the body font, heading numbers) and structure that was added (headings, lists) get one short line
  each, so a clean import of a plain file does not look like a failure. A header, footer or comments
  in the file are mentioned too, because they are not in the text.
- **Errors are plain.** Wrong file types, old `.doc` files, password-protected or damaged files and files that are
  too large each get a sentence that says what to do.
- **Accessible.** Errors are announced as alerts and results as status messages. Every card can be closed with its
  button or Escape. The drop overlay is hidden from screen readers, because the picker does the same job.
- **Fits in.** Light and dark themes follow the page (`prefers-color-scheme`, or `data-theme="dark"`), the layout
  works on phones, and motion is turned off for `prefers-reduced-motion`. Theme it with `--docx-ui-*` custom
  properties, translate it with `labels`, or pass `injectStyles: false` and use the exported `docxUiCss` under a
  strict content security policy.
- `showDocxReport()` and `summarizeWarnings()` are exported for building your own UI.

Success cards close by themselves; cards with warnings stay until dismissed. Only file drops are taken over: text
and HTML dropped on the editor still reach it.

## Reading

| In the Word file | In the document tree |
| --- | --- |
| Heading 1–6 and Title styles, custom styles based on them, outline levels | Headings |
| Numbered and bulleted lists, nested, with start numbers and restarts (also from list styles) | Nested lists |
| Bold, italic, underline, strike, subscript, superscript, highlight; Strong/Emphasis styles; monospace fonts | Marks (monospace becomes code) |
| Hyperlinks, including `HYPERLINK` fields and links to bookmarks | Links |
| Quote and code paragraph styles | Quotes and code blocks |
| Tables with header rows (marked as repeating, or styled as a first row), `gridSpan` and vertical merges | Tables with colspan and rowspan |
| Text colour, shading, size and font, where they differ from the document's body text; alignment | Text styles and alignment |
| Images, with alt text, title, displayed size, side and link | Images (`data:` URLs, or your own URLs via `image`) |
| Column widths and cell colours | Kept on the table |
| Charts: column, bar, line, area, pie, doughnut, scatter, bubble, radar, stock | Pictures (SVG) drawn from the numbers in the file, with the numbers as alt text; or tables |
| Comments, with replies, authors, dates and what is resolved | `comments`, and marks on the text they are about |
| Page size, margins, header and footer | `layout` |
| Bookmarks that links point at | Ids on the heading or paragraph |
| Equations | Formulas (MathML), with the same as text for formats that have no formulas |
| Footnotes and endnotes | Superscript numbers, with the notes as a numbered list at the end |
| Tracked changes | Accepted (or rejected, with `trackedChanges: 'reject'`) |
| Text boxes, content controls, smart tags | Their content |
| ☐/☑ at the start of list items or as the bullet, and Word's clickable check boxes | Task-list checkboxes |
| Page breaks, "Page break before" (on a paragraph or its style), next-page section breaks | Page breaks |

Files with no structure at all (from Pages, TextEdit, or written by hand) get it inferred: typed bullets and numbers
followed by a tab become real lists, and in a document with no heading styles, short bold paragraphs set larger than
the body text become headings. The warnings say when this happened; `inferStructure: false` turns it off.

Lists that use list styles (`numStyleLink`, common in company templates), numbering inherited from paragraph
styles, and level overrides that restart or reformat a list are all followed.

Reported in `warnings` rather than dropped silently: numbers in front of headings, hidden text, column breaks, the newer
kinds of chart (sunburst, waterfall, box plot...), SmartArt, shapes, embedded objects, links
that could run scripts, and EMF/WMF images, which browsers cannot show. The font of the body text is left to your page's
own style, and the warning names it.

```js
const { doc } = await readDocx(bytes, {
  image: async ({ data, contentType, path }) => (await upload(new Blob([data], { type: contentType }))).url,
  trackedChanges: 'accept',      // or 'reject'
  formatting: true,              // false keeps structure and marks only: no colours, sizes, alignment or widths
  keepEmptyParagraphs: false,    // Word files often use empty paragraphs for spacing
  inferStructure: true,
  charts: 'image',               // or 'table', or false
  comments: true,
  maxSize: 100 * 1024 * 1024,              // largest file accepted
  maxUncompressedSize: 500 * 1024 * 1024,  // most it may expand to
});
```

### Headers, comments and charts

`readDocx` also returns what a Word file keeps outside its text:

```js
const { doc, layout, comments, warnings } = await readDocx(bytes);

// Write the file again with its own page, header, footer and comments
await writeDocx(editedDoc, { ...layout, comments });
```

- **`layout`** has `page` and `margin` in points, and `header` and `footer` as text on the left, in the middle and on the
  right, with `{page}` and `{pages}` where Word has page numbers. `writeDocx` and `@editora/pdf` take it as it is.
  Pictures and text styles in headers are left out, and so are a different first-page or even-page header and the
  headers of later sections. The warnings say so.
- **`comments`** are threads in the shape that Editora's comments plugin uses:

  ```js
  import { setCommentThreads, getCommentThreads } from '@editora/plugins';

  editor.setContent(convert(doc, { from: 'ast', to: 'html' }).output);
  setCommentThreads(editor, comments);

  // and back to Word
  await writeDocx(read(editor.getContent(), 'html'), { comments: getCommentThreads(editor) });
  ```

  The text a comment is about is marked in HTML with `data-comment-id`. Other formats have no place for the marks, and
  say so. A comment whose text is no longer in the document goes to the start of the Word file. `comments: false` leaves
  comments out. These calls need the plugin from `@editora/plugins`; the copy inside the standalone `<editora-editor>`
  bundle is out of their reach ([more](https://docs.editorakit.dev/docs/plugins/comments)).
- **Charts** become pictures, because an editor has no charts of its own: they look much like they do in Word, but they
  are not charts any more when written back. `charts: 'table'` gives you the numbers as a table instead, and
  `charts: false` leaves them out. Pictures go through `image` like any other. In Node, `writeDocx` needs
  `rasterizeImage` to write them, because Word needs a PNG.

### Errors and limits

Files that cannot be read throw a `DocxError` with a message you can show, and a `code`:

| `code` | When |
| --- | --- |
| `not-docx` | Not a ZIP file, or an Excel or PowerPoint file (the message says which) |
| `legacy-or-encrypted` | A Word 97-2003 `.doc` file, or a password-protected document |
| `too-large` | Over `maxSize`, or expanding past `maxUncompressedSize` |
| `corrupt` | Damaged or cut short. The original error is kept as `cause` |

Only the parts that are read get decompressed (the document, styles, numbering, notes, comments, headers, charts and images), and each stops
as soon as the total passes `maxUncompressedSize`. A "zip bomb" is rejected without filling memory, and large
embedded files that are not read cost nothing.

## Writing

```js
const { data, warnings } = await writeDocx(doc, {
  title: 'Quarterly report',     // also author, subject and keywords
  page: 'a4',                    // letter (default), legal, a3, a4, a5, or { width, height } in points
  orientation: 'landscape',
  margin: { top: 54, bottom: 54 },   // points; one number sets all four sides
  font: 'Calibri',
  fontSize: 11,
  lang: 'en-GB',
  header: { left: 'Example Ltd', right: 'Confidential' },
  footer: '{page} / {pages}',    // or pageNumbers: true for "Page 1 of 3"
  comments,                      // threads from readDocx or your editor; replies and resolved ones too
  baseUrl: 'https://example.com/',   // makes relative links and images full addresses
});
```

The file uses Word's own built-in styles, so it looks and behaves like a document written in Word. Headings use the
Heading 1–6 styles (they appear in the navigation pane and the table of contents). Lists are real Word numbering
that renumbers when items move. Links work, and images are embedded at their real size, scaled to fit the page.
Tables have a repeating header row and merged cells. Quotes, code and code spans use their own styles, a rule is
a bordered paragraph, and a page break is a Word page break.

Text colours, sizes, fonts and alignment, image sizes and column widths are written too. Formulas (KaTeX, MathJax or MathML in
the HTML) become Word equations that can be edited there. Task lists become boxes you can
tick in Word. Right-to-left paragraphs (Arabic, Hebrew) start on the right. Links to `#a-heading` jump to that heading.

**Images** come from `data:`, `blob:` and http(s) URLs, six at a time; pass `loadImage` to load them yourself. PNG, JPEG,
GIF, BMP and TIFF are embedded as they are. In a browser, SVG, WebP, AVIF and HEIC are converted to PNG when the browser
can draw them, and phone photos are turned the right way up. In Node, pass `rasterizeImage` to do that (for example
with sharp):

```js
import sharp from 'sharp';

await writeDocx(doc, { rasterizeImage: (data) => sharp(data).rotate().png().toBuffer() });
```

An image that cannot be loaded is written as its alt text, with a warning; what a file really holds is checked, so an
error page saved as `photo.png` does not become a broken picture. Code-block languages are not kept, because Word has
nowhere to store them; the warning says so.

A page size Word cannot open, or margins that leave no room for text, throw a `RangeError`.

## CLI

```bash
npx @editora/docx report.docx --to markdown -o report.md
npx @editora/docx report.docx --to html --images ./images -o report.html
npx @editora/docx notes.md -o notes.docx --title "Notes" --page a4 --page-numbers
```

Images next to a Markdown or HTML file are read from disk. `--help` lists every option (page size, landscape, margins,
header, footer, fonts...). Formats other than `ast` need `@editora/rich-text-convert` installed next to it. Warnings go to stderr; `--strict`
exits with code 1 when anything was lost.

## In a React Native app

[`@editora/react-native-documents`](https://www.npmjs.com/package/@editora/react-native-documents) reads and writes Word files on the phone, without a server:

```ts
import { exportWord, importDocument } from '@editora/react-native-documents';
import { pickDocument, shareDocument } from '@editora/react-native-documents/expo';

await shareDocument(await exportWord(html, { title: 'Report' }));

const picked = await pickDocument();
if (picked) setHtml((await importDocument(picked)).html);
```

## Tested

- **Microsoft's own validator:** the Open XML SDK (Microsoft 365 rules) finds no error in the sample files, in 19 awkward
  documents (empty and nested tables, deep mixed lists, odd characters and links, right-to-left text, oversized images...)
  or in 132 real Word files that were read and written back. The parts also validate against the ISO/IEC 29500
  schemas, except check boxes and comment replies, which are Word extensions.
- **LibreOffice** opens all of those files and turns them into PDF, and **Apple's** Quick Look shows the samples.
- **Real files in:** of 148 files from the Apache POI and mammoth test collections, 132 are read. The other 16 are
  password-protected, damaged or cut short on purpose, and are turned away with a `DocxError`.
- **Round trips:** for every block, mark and style the document tree has, writing a `.docx` and reading it back gives the
  same document. The same input always gives the same bytes.
- **Damaged files:** 150 files with random byte damage, plus files cut short at many points, all either read or
  throw a `DocxError`, never anything else. So do 450 files with damaged chart, comment and header parts.
- **Size:** a long document (8,400 blocks) is written in about 0.4 s and read in about 0.7 s on a laptop.
- **Browser:** files are imported and exported with a real Editora editor and its comments plugin in Chrome, including drag and drop, image
  conversion, error cards, Escape to close, dark mode and phone width. The UI also has jsdom tests.

**By hand:** three of the sample files (a business report, images, and comments with a header and footer) and a page of task lists were opened in
Microsoft Word without a problem.

**Google Docs:** 18 public documents, downloaded from it as Word files, are read with their text complete. Five of our
files were opened in it: lists, tables, images, colours, headers, footers and comments come through. The second line of
a long task starts under its box there, not under the text. To look for yourself, run

```bash
npm run build -w @editora/docx -w @editora/rich-text-convert
node packages/docx/scripts/make-samples.mjs
```

and open the nine files in `packages/docx/samples-out/`. If a file reads or opens wrongly, please
[open an issue](https://github.com/ajaykr089/Editora/issues) with the file attached.

## Demo

```bash
npm run build -w @editora/docx -w @editora/rich-text-convert
node packages/docx/demo/server.mjs   # http://localhost:5196
```

## License

MIT
