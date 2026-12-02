---
title: "@editora/docx"
sidebar_label: Word import and export
sidebar_position: 7
description: "Import and export Word .docx files in any rich text editor, in the browser or Node, with no dependencies: real headings, numbered lists, links, images and merged table cells, both ways. Try it live in the page."
keywords: [editora, docx, word import, word export, docx to html, html to docx, tiptap docx, lexical docx, mammoth alternative, rich text editor word]
---

# @editora/docx

Read and write Word `.docx` files in the browser or Node, with **no dependencies** (about 17 kB gzipped, plus 4 kB
for the optional import and export UI). Both directions use one document tree, so a Word file comes out as real
headings, nested numbered lists, links, images and merged table cells, and goes back into Word the same way.
Anything that cannot be carried over is listed in `warnings`.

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

- **The report says what matters.** Content that could not be kept (charts, comments...) is listed. Formatting
  that was simplified (font sizes, colours, alignment) and structure that was added (headings, lists) get one
  short line each, so a clean import of a plain file does not look like a failure.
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
| Inline images, with alt text and title | Images (`data:` URLs, or your own URLs via `image`) |
| Footnotes and endnotes | Superscript numbers, with the notes as a numbered list at the end |
| Tracked changes | Accepted (or rejected, with `trackedChanges: 'reject'`) |
| Text boxes, content controls, smart tags | Their content |
| ☐ and ☑ at the start of list items | Task-list checkboxes |
| Page breaks, "Page break before", next-page section breaks | Page breaks |

Files with no structure at all (from Pages, TextEdit, or written by hand) get it inferred: typed bullets and
numbers followed by a tab become real lists, and in a document with no heading styles, short bold paragraphs set
larger than the body text become headings. The warnings say when this happened; `inferStructure: false` turns it
off.

Reported in `warnings` rather than dropped silently: text colours, font sizes and alignment, column breaks,
charts, SmartArt, shapes, embedded objects, equations (kept as text), comments, headers and footers, and EMF and
WMF images, which browsers cannot show.

```js
const { doc } = await readDocx(bytes, {
  image: async ({ data, contentType, path }) => (await upload(new Blob([data], { type: contentType }))).url,
  trackedChanges: 'accept',      // or 'reject'
  keepEmptyParagraphs: false,    // Word files often use empty paragraphs for spacing
  inferStructure: true,
  maxSize: 100 * 1024 * 1024,              // largest file accepted
  maxUncompressedSize: 500 * 1024 * 1024,  // most it may expand to
});
```

By default images become `data:` URLs; pass `image` to upload them and keep a URL instead.

### Errors and limits

Files that cannot be read throw a `DocxError` with a message you can show, and a `code`:

| `code` | When |
| --- | --- |
| `not-docx` | Not a ZIP file, or an Excel or PowerPoint file (the message says which) |
| `legacy-or-encrypted` | A Word 97-2003 `.doc` file, or a password-protected document |
| `too-large` | Over `maxSize`, or expanding past `maxUncompressedSize` |
| `corrupt` | Damaged or cut short; the original error is kept as `cause` |

Only the parts that are read get decompressed (the document, styles, numbering, notes and images), and each stops
as soon as the total passes `maxUncompressedSize`, so a "zip bomb" is rejected without filling memory. That makes
it safe to read files people upload on a server.

## Writing Word files

```js
const { data, warnings } = await writeDocx(doc, {
  title: 'Quarterly report',
  author: 'Finance',
  page: 'a4',                    // or 'letter' (default)
  font: 'Calibri',
  fontSize: 11,
  lang: 'en-GB',
  loadImage: async (src) => new Uint8Array(await (await fetch(src)).arrayBuffer()),
});
```

The file uses Word's own built-in styles, so it looks and behaves like a document written in Word:

- Headings use the Heading 1 to 6 styles, so they appear in the navigation pane and the table of contents.
- Lists are real Word numbering that renumbers when items move.
- Links work, and images are embedded at their real size, scaled to fit the page.
- Tables have a repeating header row and merged cells.
- Quotes, code and code spans use their own styles, a rule is a bordered paragraph, and a page break is a Word page
  break.

Images are loaded from `data:` URLs, and from http(s) URLs with `fetch`; pass `loadImage` to load them yourself. An
image that cannot be loaded is written as its alt text, with a warning. SVG images are left out (convert them to
PNG). Code-block languages are not kept, because Word has nowhere to store them; the warning says so.

The same input always gives the same bytes.

## Command line

```bash
npx @editora/docx report.docx --to markdown -o report.md
npx @editora/docx report.docx --to html --images ./images -o report.html
npx @editora/docx notes.md -o notes.docx --title "Notes"
```

A `.docx` input is converted `--to` a format (default `html`); any other input is written as a `.docx`. Formats
other than `ast` need `@editora/rich-text-convert` installed next to it. `--reject-changes` rejects tracked
changes, warnings go to stderr, and `--strict` exits with code 1 when anything was lost. `--help` lists every
option.

## Tested

- **Round trips:** for every block and mark the document tree has, writing a `.docx` and reading it back gives
  the same document.
- **Schema:** the parts it writes validate against the official ISO/IEC 29500 transitional and OPC schemas.
- **Other tools:** mammoth and macOS `textutil` read the files it writes; it reads files from the `docx` library
  and from `textutil`, plus hand-written Word markup for list styles, fields, content controls and bookmarks.
- **Damaged files:** 150 files with random damage, plus files cut short, either read or throw a `DocxError`.
- **Size:** a 100-page report is written in about 0.2 s and read in about 0.4 s on a laptop.

Not yet checked by opening the files in Microsoft Word, LibreOffice or Google Docs. If a file reads or opens wrongly,
please [open an issue](https://github.com/ajaykr089/Editora/issues) with the file attached.

## See also

- [`@editora/rich-text-convert`](./rich-text-convert): the formats a Word file can go to and come from.
- [`@editora/pdf`](./pdf): the same document tree as a PDF.
- [Content tools overview](./overview).
