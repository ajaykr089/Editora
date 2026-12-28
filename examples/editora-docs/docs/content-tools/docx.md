---
title: "@editora/docx"
sidebar_label: Word import and export
sidebar_position: 7
description: "Import and export Word DOCX files in any rich text editor, in the browser or Node.js, with no dependencies: headings, lists, links, images and tables."
keywords: [editora, docx, word import, word export, docx to html, html to docx, tiptap docx, lexical docx, mammoth alternative, rich text editor word]
---

# @editora/docx

Read and write Word `.docx` files in the browser or Node, with **no dependencies** (about 33 kB gzipped, plus 8 kB when a file has charts and 4 kB
for the optional import and export UI). Both directions use one document tree, so a Word file comes out as real
headings, nested numbered lists, links, images, merged table cells, colours, sizes and alignment, and goes back into
Word the same way. Anything that cannot be carried over is listed in `warnings`.

Until now this took two libraries, one per direction (mammoth to read, docx to write), with an HTML step in the
middle.

## Try it

Drop a Word file onto the editor or pick one, then edit it and download it again. Everything happens in this page;
nothing is uploaded. **Round trip** writes the content as a `.docx` and reads it straight back, to show what
survives.

```tsx live
function WordImportExportDemo() {
  const editor = React.useRef(null);
  const importer = React.useRef(null);
  const [status, setStatus] = React.useState('');
  const toHtml = (doc) => convert(doc, { from: 'ast', to: 'html' }).output;
  const doc = () => read(editor.current.getContent(), 'html');

  React.useEffect(() => {
    importer.current = createDocxImport({
      dropTarget: editor.current, // shows "Drop a Word file to import it" while a file is dragged over
      onImport: ({ doc, file }) => {
        editor.current.setContent(toHtml(doc));
        setStatus(`Imported ${file.name}.`);
      },
    });
    return () => importer.current.destroy();
  }, []);

  const roundTrip = async () => {
    const { data } = await writeDocx(doc(), { title: 'Project update' });
    const back = await readDocx(data);
    editor.current.setContent(toHtml(back.doc));
    setStatus(`Wrote ${Math.round(data.length / 1024)} KB of Word and read it back. ${back.warnings.join(' ') || 'Nothing was lost.'}`);
  };

  return (
    <>
      <editora-editor
        ref={editor}
        height="360"
        plugins="heading bold italic underline strikethrough list link table code pageBreak history"
        toolbar-items="undo redo | heading | bold italic underline strikethrough | bullist numlist | link table | insertPageBreak"
      >
        <h1>Project update</h1>
        <p>Status is <strong>green</strong>. See <a href="https://example.com/plan">the plan</a>.</p>
        <h2>Done</h2>
        <ol start="3"><li>Search<ol><li>3x faster</li></ol></li><li>Dark mode</li></ol>
        <blockquote><p>Ship it, carefully.</p></blockquote>
        <h2>Risks</h2>
        <table><tbody>
          <tr><th>Risk</th><th>Owner</th><th>Plan</th></tr>
          <tr><td>Slow rollout</td><td>Sam</td><td>Stage it over a week</td></tr>
          <tr><td colSpan={2}>Old browsers</td><td>Fall back to the classic page</td></tr>
        </tbody></table>
      </editora-editor>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>
        <button className="button button--primary" type="button" onClick={() => importer.current.open()}>Import a Word file</button>
        <button className="button button--secondary" type="button" onClick={() => downloadDocx(doc(), 'Project update.docx', { title: 'Project update' })}>
          Download .docx
        </button>
        <button className="button button--secondary" type="button" onClick={roundTrip}>Round trip</button>
      </div>
      {status && <p aria-live="polite">{status}</p>}
    </>
  );
}
```

## Install

```bash
npm i @editora/docx @editora/rich-text-convert
```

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

`readDocx` and `writeDocx` both return promises. With [`@editora/rich-text-convert`](./rich-text-convert), the
document tree goes to and from Tiptap, ProseMirror, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and
Markdown, and [`@editora/pdf`](./pdf) turns the same tree into a PDF.

## Import and export UI

`@editora/docx/ui` adds the pieces people use: drag a Word file onto the editor (or pick one), then see a short
report. Exporting downloads the file and shows the same kind of report. It works with any editor and any framework.

```js
import { createDocxImport, downloadDocx } from '@editora/docx/ui';
import { convert, read } from '@editora/rich-text-convert';

const importer = createDocxImport({
  dropTarget: editorElement,
  onImport: ({ doc }) => editor.setContent(convert(doc, { from: 'ast', to: 'html' }).output),
});
importButton.addEventListener('click', () => importer.open());

saveButton.addEventListener('click', () => downloadDocx(read(editor.getContent(), 'html'), 'Report.docx', { title: 'Report' }));
```

- **The report says what matters.** Content that could not be kept (shapes, embedded objects...) is listed. Formatting
  that was simplified (the body font, heading numbers) and structure that was added (headings, lists) get one
  short line each, so a clean import of a plain file does not look like a failure. A header, footer or comments
  in the file are mentioned too, because they are not in the text.
- **Errors are plain.** Wrong file types, old `.doc` files, password-protected or damaged files and files that are
  too large each get a sentence that says what to do.
- **Accessible.** Errors are announced as alerts and results as status messages. Every card closes with its button
  or Escape. The drop overlay is hidden from screen readers, because the picker does the same job.
- **Fits in.** Light and dark themes follow the page (`prefers-color-scheme`, or `data-theme="dark"`), the layout
  works on phones, and motion is off for `prefers-reduced-motion`. Theme it with `--docx-ui-*` custom properties,
  translate it with `labels`, or pass `injectStyles: false` and use the exported `docxUiCss` under a strict content
  security policy.
- Only file drops are taken over: text and HTML dropped on the editor still reach it.
- `importer.importFile(file)` imports a file from your own input or drop zone; `showDocxReport()` and
  `summarizeWarnings()` are exported for building your own UI.

## Reading Word files

| In the Word file | In the document tree |
| --- | --- |
| Heading 1 to 6 and Title styles, custom styles based on them, outline levels | Headings |
| Numbered and bulleted lists, nested, with start numbers and restarts (also from list styles) | Nested lists |
| Bold, italic, underline, strike, subscript, superscript, highlight; Strong and Emphasis styles; monospace fonts | Marks (monospace becomes code) |
| Hyperlinks, including `HYPERLINK` fields and links to bookmarks | Links |
| Quote and code paragraph styles | Quotes and code blocks |
| Tables with header rows and merged cells | Tables with colspan and rowspan |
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
| ☐ and ☑ at the start of list items or as the bullet | Task-list checkboxes |
| Page breaks, "Page break before", next-page section breaks | Page breaks |

Files with no structure at all (from Pages, TextEdit, or written by hand) get it inferred: typed bullets and
numbers followed by a tab become real lists, and in a document with no heading styles, short bold paragraphs set
larger than the body text become headings. The warnings say when this happened; `inferStructure: false` turns it
off.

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

By default images become `data:` URLs; pass `image` to upload them and keep a URL instead.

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
  bundle is out of their reach ([more](../plugins/comments.md)).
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
| `corrupt` | Damaged or cut short; the original error is kept as `cause` |

Only the parts that are read get decompressed (the document, styles, numbering, notes, comments, headers, charts and images), and each stops
as soon as the total passes `maxUncompressedSize`, so a "zip bomb" is rejected without filling memory. That makes
it safe to read files people upload on a server.

## Writing Word files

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

The file uses Word's own built-in styles, so it looks and behaves like a document written in Word:

- Headings use the Heading 1 to 6 styles, so they appear in the navigation pane and the table of contents.
- Lists are real Word numbering that renumbers when items move.
- Links work, and images are embedded at their real size, scaled to fit the page.
- Tables have a repeating header row and merged cells.
- Quotes, code and code spans use their own styles, a rule is a bordered paragraph, and a page break is a Word page
  break.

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

The same input always gives the same bytes.

## Command line

```bash
npx @editora/docx report.docx --to markdown -o report.md
npx @editora/docx report.docx --to html --images ./images -o report.html
npx @editora/docx notes.md -o notes.docx --title "Notes" --page a4 --page-numbers
```

A `.docx` input is converted `--to` a format (default `html`); any other input is written as a `.docx`, with
images next to it read from disk. Formats
other than `ast` need `@editora/rich-text-convert` installed next to it. `--reject-changes` rejects tracked
changes, warnings go to stderr, and `--strict` exits with code 1 when anything was lost. `--help` lists every
option.

## Tested

- **Microsoft's own validator:** the Open XML SDK finds no error in the files it writes, including 132 real Word files
  that were read and written back.
- **LibreOffice** opens all of them, and Apple's Quick Look shows the samples.
- **Real files in:** of 148 files from the Apache POI and mammoth test collections, 132 are read. The other 16 are
  password-protected, damaged or cut short on purpose, and are turned away with a `DocxError`.
- **Round trips:** for every block, mark and style the document tree has, writing a `.docx` and reading it back gives
  the same document.
- **Damaged files:** 150 files with random damage, plus files cut short, either read or throw a `DocxError`.
- **Size:** a long document (8,400 blocks) is written in about 0.4 s and read in about 0.7 s on a laptop.

Three of the sample files were also opened by hand in Microsoft Word without a problem. Google Docs opens them too, with lists, tables, images, headers, footers and comments, and 18 public documents downloaded from it as Word files were read with their text complete. If a file reads or opens wrongly, please
[open an issue](https://github.com/ajaykr089/Editora/issues) with the file attached.

## See also

- [`@editora/rich-text-convert`](./rich-text-convert): the formats a Word file can go to and come from.
- [`@editora/pdf`](./pdf): the same document tree as a PDF.
- [Content tools overview](./overview).

## Compared with other libraries

[JavaScript DOCX libraries compared](../compare-libraries/javascript-docx-libraries.md): what else there is, and when another one is the better choice.
