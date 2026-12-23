# @editora/pdf

Write PDFs with **real text** from rich-text content, in the browser or Node, with **no dependencies** (about 30 kB
gzipped, plus 3 kB for the optional export UI). Text can be selected, searched and copied, links can be clicked,
headings become bookmarks, and the file is tagged for screen readers: with your own font embedded it passes
**PDF/UA-1**. It takes the same document tree as [@editora/docx](../docx), so with
[@editora/rich-text-convert](../rich-text-convert) it works from Tiptap, ProseMirror, Lexical, Slate, Plate,
Portable Text, Editor.js, HTML and Markdown.

```js
import { writePdf } from '@editora/pdf';
import { read } from '@editora/rich-text-convert';

const { data, pageCount, pdfua, unreadable, warnings } = await writePdf(read(editor.getHTML(), 'html'), { title: 'Report', page: 'a4' });
download(new Blob([data], { type: 'application/pdf' }), 'report.pdf');
```

The usual browser route (html2canvas + jsPDF) takes a screenshot of the page and puts it in a PDF: the text cannot
be selected or searched, links do not work, it is blurry when zoomed, and screen readers find nothing. This lays the
content out itself, as text.

## What goes into the PDF

- Headings, paragraphs, bold, italic, underline, strike, inline code, highlight, subscript and superscript.
- Bulleted, numbered (with start numbers) and task lists, nested; quotes; code blocks that keep indentation and wrap
  long lines; horizontal rules; page breaks.
- Images, as blocks or inside text, scaled down to fit. JPEGs go in as they are, turned the way their EXIF orientation
  says (as browsers show phone photos); PNGs keep their transparency. In browsers, GIF, WebP, SVG, BMP and AVIF images
  are drawn to a canvas first; elsewhere pass `rasterizeImage`.
- Tables with column widths taken from their content, merged cells, header rows repeated on every page the table
  continues on, and rows taller than a page split between lines. Rows are never cut otherwise.
- Lines break between words, after hyphens and at soft hyphens, and between CJK characters (never before closing
  punctuation such as 。 or after opening brackets); words longer than a line are cut. Headings stay with what follows
  them, and a paragraph never leaves one line alone at the top or bottom of a page.
- Your own fonts (.ttf, .otf, .ttc) for the body and code, and fallback fonts for characters they lack, such as other
  scripts and symbols. TrueType fonts are cut down to the glyphs used, so a 23 MB CJK font adds tens of kilobytes.
  Text in embedded fonts copies and searches as the original characters.
- Links to `http(s)`, `mailto`, `tel` and `ftp` URLs are clickable. Relative links are clickable when you pass
  `baseUrl`. Script and data URLs never are.
- Tagged PDF: a structure tree of headings, paragraphs, lists (with their numbering), quotes, code, figures with
  their alt text, tables with header scope and merged cells, and links tied to their clickable areas. Decorations,
  repeated table headers, headers and footers are marked as artifacts, so screen readers skip them.
- Bookmarks from the headings, and links to `#anchors` that go to the heading whose anchor matches (as GitHub makes
  them: `#getting-started` for "Getting started!", `#notes-1` for a second "Notes").
- Headers and footers with page numbers.
- The same input always gives the same bytes, unless you pass `date`.

Anything that cannot go into the PDF is listed in `warnings`: images that could not be loaded, characters no font
has, links to places that are not in the document. `unreadable` lists the characters and scripts that cannot be read in the
file (`missing`, `unshaped`, `reversed`), so you can ask before handing it over.

**Limits.** Scripts that need shaping (Arabic, Devanagari and the other Indic scripts, Thai, Khmer...) are written
letter by letter, and right-to-left text left to right; both get a warning. For documents in those scripts, the browser's
own print dialog (Save as PDF) draws the letters correctly. OpenType fonts with PostScript outlines
(.otf) are embedded whole rather than cut down. Without font files, text in a named
font is written in the closest of Helvetica, Times and Courier.

## Export UI

`@editora/pdf/ui` adds a download button's worth of UI to any editor and any framework: it makes the PDF, hands it to
the browser, and shows a short report card.

```js
import { downloadPdf, openPdf } from '@editora/pdf/ui';
import { read } from '@editora/rich-text-convert';

saveButton.addEventListener('click', () => downloadPdf(read(editor.getContent(), 'html'), 'Report.pdf', { title: 'Report' }));
// Opens the browser's PDF viewer in a new tab. Call it straight from the click, so pop-up blockers allow the tab.
previewButton.addEventListener('click', () => openPdf(read(editor.getContent(), 'html'), { title: 'Report' }));
```

- While images load a card says the PDF is being made; then it says it was saved, or lists what could not be kept.
  Errors (a damaged font, say) are announced as alerts. Success cards close by themselves; others close with their
  button or Escape.
- Light and dark themes follow the page (`prefers-color-scheme`, or `data-theme="dark"`), the layout works on
  phones, and motion is off for `prefers-reduced-motion`. Theme it with `--pdf-ui-*` custom properties, translate
  it with `labels`, or pass `injectStyles: false` and use the exported `pdfUiCss` under a strict content security
  policy. `report: false` leaves the card out.
- `showPdfReport()` and `summarizeWarnings()` are exported for building your own UI.

## Fonts

Without font files, text uses the fonts every PDF reader has built in: Helvetica, Times or Courier. They cover
Western European languages; other characters become "?", listed in a warning. Pass font files to go further:

```js
const font = async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer());

await writePdf(doc, {
  fonts: {
    body: { regular: await font('/fonts/Inter-Regular.ttf'), bold: await font('/fonts/Inter-Bold.ttf') },
    code: { regular: await font('/fonts/JetBrainsMono-Regular.ttf') },
    fallback: [await font('/fonts/NotoSansSC-Regular.ttf'), await font('/fonts/NotoSansDevanagari-Regular.ttf')],
  },
});
```

A font for Chinese is megabytes, and most documents do not need one. `load` is asked for more fonts only when the
document has characters the others cannot show:

```js
await writePdf(doc, {
  fonts: {
    load: ({ scripts }) => {
      if (scripts.some((script) => ['Han', 'Hiragana', 'Katakana'].includes(script))) return font('/fonts/NotoSansJP-Regular.ttf');
      if (scripts.includes('Cyrillic') || scripts.includes('Greek')) return font('/fonts/NotoSans-Regular.ttf');
    },
  },
});
```

The command line looks for a suitable font on the computer by itself and says which it used; `--no-system-fonts` turns
that off, for a file that must come out the same everywhere.

- Each character uses the first font that has it: the body (or code) font, then the fallbacks in order, then the
  built-in fonts.
- Missing bold or italic files are drawn from the regular one (thickened, or slanted).
- A font in a `.ttc` collection is picked with `{ data, index }`.
- OpenType fonts with PostScript (CFF) outlines are embedded whole for now; prefer `.ttf` files for smaller PDFs.
- WOFF files cannot be embedded, and fonts whose licence forbids embedding are refused. Both throw a `PdfFontError`
  with a message you can show, as does a damaged font file.

## Images

Images are loaded once each, before layout: `data:` URLs are decoded, and http(s) URLs are fetched (relative ones
against `baseUrl`). On a server that converts content from users, pass `loadImage` to decide what may be fetched.

```js
await writePdf(doc, {
  loadImage: async (src) => (src.startsWith('/uploads/') ? readFile(`./public${src}`) : undefined),
  rasterizeImage: async (data, type) => sharp(data).png().toBuffer(), // GIF, WebP, SVG... in Node
});
```

An image that cannot be loaded or read is written as its alt text, and the warnings say why. Images over 50
megapixels are refused rather than decoded.

## Accessible PDF (PDF/UA)

Every file is tagged. It also declares PDF/UA-1 conformance (`pdfua: true` in the result) when it can meet it: every
font is embedded (pass `fonts.body`; the built-in fonts are not embedded), the document has a title (`title`, or a
heading), and every image has alt text. Images without alt text get a warning.

Checked with [veraPDF](https://verapdf.org) 1.30 (PDF/UA-1 profile): files covering text and marks, links inside
and outside the document, nested and task lists, quotes, code, page breaks, long tables with repeated headers,
merged and empty cells, rows split across pages, inline and block images (JPEG, PNG with and without transparency),
fallback fonts for CJK and Devanagari, faked bold and italic, an OpenType code font, and headers and footers all
pass. To check again:

```bash
npm run build -w @editora/pdf -w @editora/rich-text-convert
VERAPDF=/path/to/verapdf node packages/pdf/scripts/check-pdfua.mjs
```

## Headers and footers

```js
await writePdf(doc, {
  header: 'Quarterly report',                                   // centred
  footer: { left: 'Confidential', right: 'Page {page} of {pages}' },
});
await writePdf(doc, { pageNumbers: true });                     // "Page 1 of 3", centred at the bottom
```

Each place takes a string or a function of `{ number, count }`. The text is drawn in the margin, one line, cut if
too long.

## Options

| Option | Default | |
| --- | --- | --- |
| `title`, `author`, `subject`, `keywords` | title: the first heading | Document information |
| `lang` | `en-US` | Document language |
| `page` | `letter` | `letter`, `a4`, or `{ width, height }` in points |
| `margin` | `72` | Points; one number or `{ top, right, bottom, left }` |
| `font` | `Helvetica` | `Helvetica`, `Times` or `Courier`; code uses Courier |
| `fonts` | | Font files to embed: `body`, `code`, `fallback` (see Fonts) |
| `fontSize`, `lineHeight` | `11`, `1.35` | |
| `baseUrl` | | Resolves relative links |
| `date` | | Stored as the creation date |
| `loadImage`, `rasterizeImage` | | See Images |
| `header`, `footer`, `pageNumbers` | | See Headers and footers |
| `bookmarks` | `true` | Bookmarks from the headings |
| `compress` | `true` | `false` writes readable content streams, for debugging |

## CLI

```bash
npx @editora/pdf notes.md -o notes.pdf
npx @editora/pdf post.json --from tiptap -o post.pdf --page a4 --page-numbers
npx @editora/pdf report.docx -o report.pdf --font-file Inter.ttf --bold-file Inter-Bold.ttf
```

The input format comes from the extension (`.md`, `.html`, `.json`, `.docx`) or `--from`. Inputs other than `ast`
need `@editora/rich-text-convert` installed next to it, and `.docx` needs `@editora/docx`; the
file's page size, margins, header and footer are used unless you pass your own. Local images are read
relative to the input file, and only from inside its folder (or `--images <folder>`). Warnings go to stderr;
`--strict` exits with code 1 when anything was lost. `--help` lists every option.

## Tested

- **Unit tests** for the file structure, fonts, line breaking, pagination, images, tables, tags and the UI
  (jsdom). PNG decoding is checked against images built with every colour type, bit depth, row filter and
  interlacing.
- **Other readers:** every kind of file was opened with poppler (`pdftotext`, `pdffonts`, `pdfimages`,
  `pdfinfo -struct-text`), pypdf in strict mode, macOS Quartz (Preview's renderer) and Chrome's PDF viewer.
- **PDF/UA-1:** veraPDF passes every file in `scripts/check-pdfua.mjs` (see above).
- **Damaged fonts:** 150 font files with random damage either embed or throw a `PdfFontError`, never anything else.
- **Size:** a 120-section document (52 pages) is written in about 0.2 s; 27 pages of Chinese with a 23 MB font in
  0.25 s and 51 kB.
- **Browser:** the demo makes, previews, downloads and opens PDFs with a real Editora editor in Chrome, including the
  canvas route for SVG images, dark mode and phone width.

**Not yet done:** opening the files in Adobe Acrobat and checking them with a screen reader (NVDA, VoiceOver).

## Demo

```bash
npm run build -w @editora/core -w @editora/pdf -w @editora/rich-text-convert
node packages/pdf/demo/server.mjs   # http://localhost:5198
```

Edit the document and the preview updates. Pick the embedded font to see a PDF/UA file.

## License

MIT
