# @editora/pdf

Write PDFs with **real text** from rich-text content, in the browser or Node, with **no dependencies** (about 45 kB
gzipped, plus 3 kB for the optional export UI; the parts for formulas, SVG and web fonts load only when a document has them). Text can be selected, searched and copied, links can be clicked,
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

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/pdf/docs/images/report.png" alt="Two pages of a PDF: a report with a table of contents and page numbers, a formula, a quote, tables whose header is repeated on the second page, footnotes at the bottom of the page, a diagram with a chart, and a header and footer" width="900">
</p>

The usual browser route (html2canvas + jsPDF) takes a screenshot of the page and puts it in a PDF: the text cannot
be selected or searched, links do not work, it is blurry when zoomed, and screen readers find nothing. This lays the
content out itself, as text.

## What goes into the PDF

- Headings, paragraphs, bold, italic, underline, strike, inline code, highlight, subscript and superscript.
- Bulleted, numbered (with start numbers, letters or roman numerals) and task lists, nested; indents, first-line indents
  and line heights; quotes; code blocks that keep indentation and wrap
  long lines; horizontal rules; page breaks.
- Images, as blocks or inside text, scaled down to fit. JPEGs go in as they are, turned the way their EXIF orientation
  says (as browsers show phone photos); PNG, GIF, WebP, AVIF and BMP keep their transparency, in Node
  and workers too.
- SVG images as vectors, sharp at any size, with text that can be selected: shapes, paths, gradients, patterns, clipping,
  masks, shadows, blurs, blending, markers, `use`, CSS rules and HTML labels.
- Tables with column widths taken from their content, merged cells, header rows repeated on every page the table
  continues on, and rows taller than a page split between lines. Rows are never cut otherwise.
- Lines break between words, after hyphens and at soft hyphens, and between CJK characters (never before closing
  punctuation such as 。 or after opening brackets); words longer than a line are cut. Headings stay with what follows
  them, and a paragraph never leaves one line alone at the top or bottom of a page.
- Your own fonts (.ttf, .otf, .ttc, .woff, .woff2) for the body and code, and fallback fonts for characters they lack, such as other
  scripts and symbols. TrueType fonts are cut down to the glyphs used, so a 23 MB CJK font adds tens of kilobytes.
  Text in embedded fonts copies and searches as the original characters.
- Formulas made with KaTeX or MathJax, and MathML, with real fractions, roots and matrices.
- Footnotes at the bottom of their page, page numbers in the table of contents, table captions, and collapsible sections,
  opened.
- Links to `http(s)`, `mailto`, `tel` and `ftp` URLs are clickable. Relative links are clickable when you pass
  `baseUrl`. Script and data URLs never are.
- Tagged PDF: a structure tree of headings, paragraphs, lists (with their numbering), quotes, code, figures with
  their alt text, tables with header scope and merged cells, and links tied to their clickable areas. Decorations,
  repeated table headers, headers and footers are marked as artifacts, so screen readers skip them.
- Bookmarks from the headings, and links to `#anchors` that go to the heading whose anchor matches (as GitHub makes
  them: `#getting-started` for "Getting started!", `#notes-1` for a second "Notes").
- Headers and footers with page numbers.
- The same input gives the same bytes on every run, unless you pass `date`. Layout, text and tags are also the same in
  every browser and in Node, but browsers compress a little differently; `compress: 'stable'` gives the
  [same file everywhere](#the-same-file-everywhere).

Anything that cannot go into the PDF is listed in `warnings`: images that could not be loaded, characters no font
has, links to places that are not in the document. `unreadable` lists the characters and scripts that cannot be read in the
file (`missing`, `unshaped`), so you can ask before handing it over.

**Limits.**

- **Languages outside Western Europe need a font file from you.** Without one their letters print as `?`.
- **Arabic, Hindi, Thai and other scripts whose letters join or combine also need the `harfbuzzjs` package.** Without it
  their letters are written one by one.

Both give a warning. [Languages](#languages-which-fonts-to-supply) says which font to get and how to supply it. OpenType fonts with PostScript outlines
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

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/pdf/docs/images/export-card.png" alt="A page with a Download PDF button, and a card that says the file was saved and lists two things that could not be kept: an image that did not load, and characters the standard fonts cannot show" width="620">
</p>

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
    fallback: [await font('/fonts/NotoSansSC-Regular.ttf'), await font('/fonts/NotoSans-Regular.ttf')],
  },
});
```

`load` is asked for more fonts only when the document has characters the others cannot show; see
[Languages](#languages-which-fonts-to-supply) for an example.

The command line looks for a suitable font on the computer by itself and says which it used; `--no-system-fonts` turns
that off, and so does `--stable`, for a file that must come out the same everywhere.

- Each character uses the first font that has it: the body (or code) font, then the fallbacks in order, then the
  built-in fonts.
- Missing bold or italic files are drawn from the regular one (thickened, or slanted).
- A font in a `.ttc` collection is picked with `{ data, index }`.
- OpenType fonts with PostScript (CFF) outlines are embedded whole for now; prefer `.ttf` files for smaller PDFs.
- WOFF and WOFF2 files work too, in every browser and in Node. Browsers that cannot unpack WOFF2 themselves (Chrome and Firefox at
  the time of writing) load a decoder of 57 kB for it, only when there is a WOFF2 file; the `.woff` or `.ttf` file does without.
- Fonts whose licence forbids embedding are refused, as are damaged files, with a `PdfFontError` whose message you can
  show.

### Languages: which fonts to supply

No font ships with the package: one for Chinese alone is several megabytes. What a font can do depends on the script.

| Text in | Without a font | With a font that has the letters |
| --- | --- | --- |
| English, French, German, Spanish and other Western European languages | Correct | Correct |
| Chinese, Japanese, Korean | `?` | Correct |
| Russian, Vietnamese, Polish, Turkish | `?` for the letters the built-in fonts lack | Correct |
| Greek | Correct, but not in the look of the text around it, and `?` for letters with accents | Correct |
| Hebrew | `?` | Correct; vowel points need `harfbuzzjs` too |
| Arabic, Persian, Urdu | `?` | Correct with `harfbuzzjs`, see [below](#arabic-hindi-thai-add-harfbuzz) |
| Hindi, Bengali, Tamil and other Indic scripts, Thai, Khmer | `?` | Correct with `harfbuzzjs`, see [below](#arabic-hindi-thai-add-harfbuzz) |

**Every language outside Western Europe: supply a font.**

1. Get a `.ttf` file. The [Noto fonts](https://fonts.google.com/noto) are free and cover nearly every language: open one
   (Noto Sans SC for simplified Chinese, TC for traditional, JP for Japanese, KR for Korean, plain Noto Sans for Russian,
   Greek and Vietnamese), choose *Get font*, then *Download all*.
2. Take the `-Regular.ttf` file from the `static` folder of the download. The variable font beside it prints in its default
   weight, which can be very thin.
3. Put it where your app can load it, such as `public/fonts`, and give it to `fonts.load`. It is fetched only for documents
   that need it, and only the characters used go into the PDF:

```js
const FONTS = {
  Hangul: '/fonts/NotoSansKR-Regular.ttf',
  Hiragana: '/fonts/NotoSansJP-Regular.ttf',
  Katakana: '/fonts/NotoSansJP-Regular.ttf',
  Han: '/fonts/NotoSansSC-Regular.ttf',
  Cyrillic: '/fonts/NotoSans-Regular.ttf',
  Greek: '/fonts/NotoSans-Regular.ttf',
  Latin: '/fonts/NotoSans-Regular.ttf',
  Arabic: '/fonts/NotoSansArabic-Regular.ttf',
  Hebrew: '/fonts/NotoSansHebrew-Regular.ttf',
  Devanagari: '/fonts/NotoSansDevanagari-Regular.ttf',
  Thai: '/fonts/NotoSansThai-Regular.ttf',
};

await writePdf(doc, {
  fonts: {
    load: async ({ scripts }) => {
      const files = new Set(Object.keys(FONTS).filter((script) => scripts.includes(script)).map((script) => FONTS[script]));
      return Promise.all([...files].map(async (file) => new Uint8Array(await (await fetch(file)).arrayBuffer())));
    },
  },
});
```

Fonts are tried in the order you return them. Chinese and Japanese share characters that are drawn a little differently, so
this list puts the Japanese font first when a document has kana.

### Arabic, Hindi, Thai: add HarfBuzz

Arabic letters join, and the letters of Hindi, Thai and other scripts combine and move around each other. The rules are in
the font; [HarfBuzz](https://harfbuzz.github.io/harfbuzzjs/), the engine Chrome and Firefox use, reads them. From version
0.4, install it beside this package (MIT, about 200 kB to download) and pass it on. It is loaded only for documents with
such text:

```bash
npm install harfbuzzjs
```

```js
await writePdf(doc, {
  lang: 'ar',
  fonts: {
    fallback: [await font('/fonts/NotoSansArabic-Regular.ttf')],
    shaper: () => import('harfbuzzjs'),
  },
});
```

The command line uses `harfbuzzjs` when it is installed.

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/pdf/docs/images/languages.png" alt="A PDF page with English, Arabic from right to left, Hindi, Thai, Chinese and Japanese" width="620">
</p>

- The font needs OpenType rules for the script, as the Noto fonts have. Some fonts have the letters and no rules (Arial
  Unicode for Bengali and Thai, Apple's own Arabic fonts): the text is then written letter by letter, with a warning.
- Right-to-left text needs no option: each paragraph, list and table goes by its first letter, and lists, quotes and tables
  are mirrored. `dir: 'rtl'` or `'ltr'` sets one direction for the whole document.
- Thai, Lao, Burmese and Khmer lines break between words, which takes `Intl.Segmenter` (Node, and all current browsers).
- Text copies and searches as it was written. Some PDF tools turn a joined لا around when they extract Arabic, also from
  PDFs that browsers make.
- `unreadable` lists what could not be written well: `missing` characters, and `unshaped` scripts whose letters were not
  joined. Check it before handing the file over.

## Images

Images are loaded once each, before layout: `data:` URLs are decoded, and http(s) URLs are fetched (relative ones
against `baseUrl`). On a server that converts content from users, pass `loadImage` to decide what may be fetched.

```js
await writePdf(doc, {
  loadImage: async (src) => (src.startsWith('/uploads/') ? readFile(`./public${src}`) : undefined),
  rasterizeImage: async (data, type) => sharp(data).resize({ width: 1600, withoutEnlargement: true }).jpeg().toBuffer(), // smaller files
});
```

GIF, WebP, AVIF and BMP pictures need no option, in Node either:

```js
import { readFile, writeFile } from 'node:fs/promises';

const doc = read('<h1>Trip</h1><p><img src="dusk.avif" alt="Hills at dusk" width="450"></p>', 'html');
const { data } = await writePdf(doc, { title: 'Trip', loadImage: (src) => readFile(`./photos/${src}`) });
await writeFile('trip.pdf', data);
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/pdf/docs/images/pictures.png" alt="A PDF page made in Node with an AVIF picture of hills at dusk, a WebP and a GIF picture, and an AVIF logo whose clear parts show the yellow of the table cell" width="620">
</p>

SVG images are drawn as vectors, sharp at any size, with text that can be selected:

```js
const html = `<p><img src="data:image/svg+xml,${encodeURIComponent(svg)}" alt="Orders by day" width="600"></p>`;
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/pdf/docs/images/svg.png" alt="An SVG image in a PDF: three boxes joined by arrows above a bar chart. Next to it a part three times larger, still sharp" width="900">
</p>

That includes masks, patterns, blending,
every filter, text on a path, pictures inside the drawing, and HTML labels: tables, lists, form fields, flex boxes, grids,
floats, boxes with a position of their own, drawings, and films as the picture they start with. A step of a filter that PDF
has nothing for, such as light on the drawing, becomes a picture of that part alone, and its words can still be found and
copied. Such steps need the outlines of the letters, so give text under them a font through `fonts`: the standard ones
are not in the file. What cannot be drawn (`iframe`, `object` or MathML inside an SVG, or such a filter on text in a
standard font) goes through `rasterizeImage` (a canvas, in browsers); where there is none, and with `compress: 'stable'`, the
image is drawn without those parts, with a warning.

An animation shows its first picture. AVIF images can have 8,
10 or 12 bits, any chroma, tiles, film grain and transparency. Wide colours (Display P3, Adobe RGB, BT.2020) are brought into
sRGB, and HDR ones (PQ and HLG) are toned down to what paper and ordinary screens can show. AVIF images that load in layers,
each better than the last, are not read here: browsers still show them, elsewhere they need `rasterizeImage`. The part that
reads AVIF (52 kB gzipped) is loaded only for documents that need it.

An image that cannot be loaded or read is written as its alt text, and the warnings say why. Images over 50
megapixels are refused rather than decoded.

## Formulas, footnotes and contents

Put formulas in the HTML as KaTeX or MathJax write them, or as MathML. The contents and the
notes are marked with `data-type`, and a footnote number is a link to its note:

```js
import katex from 'katex';

const html = `
  <div data-type="toc"><ul><li><a href="#results">Results</a></li></ul></div>
  <h2>Results</h2>
  <p>The roots are ${katex.renderToString('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}')}.<sup><a href="#fn-1">1</a></sup></p>
  <section data-type="footnotes"><ol><li id="fn-1">For a other than zero.</li></ol></section>`;

await writePdf(read(html, 'html'), { title: 'Results' });
```

<p align="center">
  <img src="https://raw.githubusercontent.com/ajaykr089/Editora/main/packages/pdf/docs/images/formulas.png" alt="Typeset formulas in a PDF: the roots of a quadratic equation, a sum, an integral and a matrix" width="760">
</p>

- **Formulas** from KaTeX, MathJax or MathML are typeset as a book has them: fraction bars, roots, limits above and
  below sums, matrices, and brackets that grow. They are drawn as lines and letters, not as a picture, and described in
  words for screen readers (`x = (−b ± √(b^2 − 4ac))/(2a)`). Letters come from your body font; without font files, from
  Times and Symbol. For signs your font lacks, such as ∀ or ∇, add a fallback font that has them.
- **Footnotes** go to the bottom of the page their number is on, also from inside a table; long ones go on on the next
  page. `footnotes: 'end'` keeps them at the end.
- **A table of contents** (Editora's, or any element with `data-type="toc"`) gets dots and the number of the page each entry
  is on.

## Hyphenation

Long words are broken at the end of a line when you pass patterns for the language. The `hyphenation.*` packages on npm
have them for some forty languages (`hyphenation.en-us`, `hyphenation.de`, `hyphenation.fr`...):

```js
import english from 'hyphenation.en-us';

await writePdf(doc, { lang: 'en', hyphenation: english });
```

A function `(word) => ['hy', 'phen', 'ation']` works too. Headings, code, numbers and addresses are never broken, and no
more than two lines in a row end in a hyphen. Broken words copy and read aloud as whole words.

## The same file everywhere

The same document gives the same bytes on every run. Between browsers the bytes still differ a little, because each has its
own compressor. When files made in different places must match, for signatures, caches or tests, ask for a stable one:

```js
import { createHash } from 'node:crypto';

const { data } = await writePdf(doc, { compress: 'stable', fonts: { body: { regular } } });
createHash('sha256').update(data).digest('hex'); // the same in Node, Chrome, Firefox and WebKit (Safari)
```

```bash
npx @editora/pdf contract.md -o contract.pdf --stable --font-file Inter.ttf
```

- Give the same content, options and font files everywhere, and set `date` yourself or leave it out.
- It uses a compressor of our own (2.8 kB, loaded only then). Files are as small as usual, and take two to five times as long.
- Pictures are read by this package too, not by the browser. Parts of an SVG image that need the browser's canvas (`iframe`,
  `object`, MathML) are left out with a warning.
- Checked in Chrome, Firefox, WebKit and Node 18 to 24. A new version of this package may write other bytes.

## Archive files (PDF/A)

`pdfa: true` writes PDF/A-2a, the form of PDF that archives, courts and public offices ask for: everything needed to show
the file in years to come is inside it. It needs your own fonts (`fonts.body`, and `fonts.code` for code), a font for
every character, and no CMYK pictures. When something is missing, `pdfa` is `false` in the result and a warning says why.

## Accessible PDF (PDF/UA)

Every file is tagged. It also declares PDF/UA-1 conformance (`pdfua: true` in the result) when it can meet it: every
font is embedded (pass `fonts.body`; the built-in fonts are not embedded), the document has a title (`title`, or a
heading), and every image has alt text. Images without alt text get a warning.

Checked with [veraPDF](https://verapdf.org) 1.30 (PDF/UA-1 profile): files covering text and marks, links inside
and outside the document, nested and task lists, quotes, code, page breaks, long tables with repeated headers,
merged and empty cells, rows split across pages, inline and block images (JPEG, PNG with and without transparency),
fallback fonts for CJK and Devanagari, faked bold and italic, an OpenType code font, and headers and footers all
pass. So do formulas, footnotes, contents with page numbers, lettered lists, and SVG drawings with masks, shadows and HTML
labels, both as PDF/UA-1 and, with `pdfa: true`, as PDF/A-2a. To check again:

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
| `dir` | `auto` | Text direction: `auto` goes by the first letter of each paragraph, list and table; or `ltr`, `rtl` |
| `page` | `letter` | `letter`, `a4`, or `{ width, height }` in points |
| `margin` | `72` | Points; one number or `{ top, right, bottom, left }` |
| `font` | `Helvetica` | `Helvetica`, `Times` or `Courier`; code uses Courier |
| `fonts` | | Font files to embed: `body`, `code`, `fallback`, `load` (see Fonts) |
| `fontSize`, `lineHeight` | `11`, `1.35` | |
| `footnotes` | `page` | Footnotes at the bottom of the page their number is on, or at the `end` |
| `contentsPageNumbers` | `true` | Page numbers in a table of contents |
| `hyphenation` | | Break long words: patterns or a function (see [Hyphenation](#hyphenation)) |
| `pdfa` | `false` | Write PDF/A-2a, for archives (see [Archive files](#archive-files-pdfa)) |
| `baseUrl` | | Resolves relative links |
| `date` | | Stored as the creation date |
| `loadImage`, `rasterizeImage` | | See Images |
| `header`, `footer`, `pageNumbers` | | See Headers and footers |
| `bookmarks` | `true` | Bookmarks from the headings |
| `pause` | none | Called between blocks and pages. Return a promise to let the page draw during a long document |
| `compress` | `true` | `'stable'` gives the same bytes in every browser and in Node; `false` writes readable content streams, for debugging |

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
`--strict` exits with code 1 when anything was lost. `--stable` writes the same bytes on every computer; it uses only the fonts you name. `--help` lists every option.

## In a React Native app

[`@editora/react-native-documents`](https://www.npmjs.com/package/@editora/react-native-documents) makes the PDF on the phone, without a server:

```ts
import { exportPdf } from '@editora/react-native-documents';
import { shareDocument } from '@editora/react-native-documents/expo';

await shareDocument(await exportPdf(html, { title: 'Report' }));
```

## Tested

- **Unit tests** for the file structure, fonts, line breaking, pagination, images, tables, tags and the UI
  (jsdom). PNG decoding is checked against images built with every colour type, bit depth, row filter and
  interlacing.
- **Other readers:** every kind of file was opened with poppler (`pdftotext`, `pdffonts`, `pdfimages`,
  `pdfinfo -struct-text`), pypdf in strict mode, macOS Quartz (Preview's renderer) and Chrome's PDF viewer.
- **PDF/UA-1 and PDF/A-2a:** veraPDF passes every file in `scripts/check-pdfua.mjs` with both profiles (see above).
- **SVG drawings:** compared with Chrome's own rendering, in Poppler, macOS Quartz and PDFium (the reader in Chrome).
- **WOFF2 decoder:** compared with Node's own on every quality, window size and mode, 400 random texts and damaged files.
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
