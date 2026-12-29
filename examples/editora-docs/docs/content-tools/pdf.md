---
title: "@editora/pdf"
sidebar_label: PDF export
sidebar_position: 8
description: "Export rich text to accessible PDF (PDF/UA-1) with selectable text, bookmarks, tables, images and embedded fonts, with no dependencies. Try it live."
keywords: [editora, pdf, pdf export, accessible pdf, pdf/ua, tagged pdf, tiptap pdf, lexical pdf, html to pdf, export pdf react, jspdf alternative]
---

# @editora/pdf

Export what people write in any rich text editor as a PDF with **real text**: it can be selected, searched and
copied, links work, headings become bookmarks, and the file is tagged for screen readers. With your own font
embedded it passes **PDF/UA-1**. No dependencies, runs in the browser and Node, about 45 kB gzipped.

The usual browser route (html2canvas + jsPDF) puts a screenshot of the page into a PDF: no selectable text, no
links, blurry when zoomed, and nothing for screen readers. This lays out the content itself.

![Two pages of a PDF: a report with a table of contents and page numbers, a formula, a quote, tables whose header is repeated on the second page, footnotes at the bottom of the page, a diagram with a chart, and a header and footer](/img/pdf/report.webp)

## Try it

Edit the document, then preview, download or open the PDF. It is made in this page; nothing is uploaded.

```tsx live
function PdfExportDemo() {
  const editor = React.useRef(null);
  const [preview, setPreview] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const options = { title: 'Project update', page: 'a4', pageNumbers: true };
  const doc = () => read(editor.current.getContent(), 'html');

  const showPreview = async () => {
    const result = await writePdf(doc(), options);
    const url = URL.createObjectURL(new Blob([result.data], { type: 'application/pdf' }));
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return url;
    });
    const pages = `${result.pageCount} page${result.pageCount === 1 ? '' : 's'}, ${Math.round(result.data.length / 1024)} KB`;
    setSummary(result.warnings.length ? `${pages}. ${result.warnings.join(' ')}` : pages);
  };
  React.useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  return (
    <>
      <editora-editor
        ref={editor}
        height="360"
        plugins="heading bold italic underline strikethrough list link table code pageBreak history"
        toolbar-items="undo redo | heading | bold italic underline strikethrough | bullist numlist | link table | insertPageBreak"
      >
        <h1>Project update</h1>
        <p>Status is <strong>green</strong>. See <a href="https://example.com/plan">the plan</a> and the <a href="#risks">risks below</a>.</p>
        <h2>Done</h2>
        <ul><li>Search<ul><li>3x faster</li></ul></li><li>Dark mode</li></ul>
        <blockquote><p>Ship it, carefully.</p></blockquote>
        <pre><code>npm run deploy -- --env production</code></pre>
        <h2>Risks</h2>
        <table><tbody>
          <tr><th>Risk</th><th>Owner</th><th>Plan</th></tr>
          <tr><td>Slow rollout</td><td>Sam</td><td>Stage it over a week, watching error rates</td></tr>
          <tr><td>Old browsers</td><td>Ana</td><td>Fall back to the classic page</td></tr>
        </tbody></table>
      </editora-editor>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>
        <button className="button button--primary" type="button" onClick={showPreview}>Preview</button>
        <button className="button button--secondary" type="button" onClick={() => downloadPdf(doc(), 'Project update.pdf', options)}>
          Download PDF
        </button>
        {/* openPdf opens the tab inside the click, before the PDF is made, so pop-up blockers allow it. */}
        <button className="button button--secondary" type="button" onClick={() => openPdf(doc(), { ...options, name: 'Project update' })}>
          Open in a new tab
        </button>
      </div>
      {summary && <p aria-live="polite">{summary}</p>}
      {preview && <iframe title="PDF preview" src={preview} style={{ width: '100%', height: 520, border: '1px solid var(--ifm-color-emphasis-300)', borderRadius: 8 }} />}
    </>
  );
}
```

This page has no extra fonts: Chinese, Hindi or Arabic text prints as `?` here. See
[which fonts to supply](#languages-which-fonts-to-supply).

The built-in fonts used here are not embedded, so this file is tagged but does not declare PDF/UA. See
[Fonts](#fonts) for that.

## Install

```bash
npm i @editora/pdf @editora/rich-text-convert
```

```js
import { writePdf } from '@editora/pdf';
import { read } from '@editora/rich-text-convert';

// From Editora, Tiptap (editor.getHTML()), or any format rich-text-convert reads.
const { data, pageCount, pdfua, unreadable, warnings } = await writePdf(read(editor.getContent(), 'html'), {
  title: 'Quarterly report',
  page: 'a4',
  footer: { left: 'Quarterly report', right: 'Page {page} of {pages}' },
});
```

`writePdf` takes a document tree. `@editora/rich-text-convert` makes one from Tiptap and ProseMirror JSON, Lexical,
Slate, Plate, Portable Text, Editor.js, HTML and Markdown, so the same call works from any of them, and
[`@editora/docx`](./docx) makes one from a Word file.

| Result | |
| --- | --- |
| `data` | The PDF file, a `Uint8Array` |
| `pageCount` | Number of pages |
| `unreadable` | Characters and scripts the file cannot show (`missing`, `unshaped`): ask before handing it over when a list is not empty |
| `pdfua` | Whether the file declares PDF/UA-1 (see [Accessible PDF](#accessible-pdf-pdfua)) |
| `pdfa` | Whether it declares PDF/A-2a (see [Archive files](#archive-files-pdfa)) |
| `warnings` | What could not be carried over, in sentences you can show |

In Node, write `data` with `fs.writeFile`; in a browser, use the export UI below or a `Blob`.

## Export button

`@editora/pdf/ui` adds a download button's worth of UI to any editor and any framework: it makes the PDF, hands it
to the browser, and shows a short report card.

```js
import { downloadPdf, openPdf } from '@editora/pdf/ui';

saveButton.onclick = () => downloadPdf(read(editor.getContent(), 'html'), 'Report.pdf', { title: 'Report' });
// Opens the browser's PDF viewer in a new tab. Call it straight from the click, so pop-up blockers allow the tab.
previewButton.onclick = () => openPdf(read(editor.getContent(), 'html'), { title: 'Report' });
```

![A page with a Download PDF button, and a card that says the file was saved and lists two things that could not be kept: an image that did not load, and characters the standard fonts cannot show](/img/pdf/export-card.webp)

- While images load, a card says the PDF is being made; then it says it was saved, or lists what could not be
  kept. Errors (a damaged font, say) are announced as alerts. Success cards close by themselves; others close with
  their button or Escape.
- Light and dark themes follow the page (`prefers-color-scheme`, or `data-theme="dark"`), the layout works on
  phones, and motion is off for `prefers-reduced-motion`.
- Theme it with `--pdf-ui-*` custom properties, translate it with `labels`, or pass `injectStyles: false` and use
  the exported `pdfUiCss` under a strict content security policy. `report: false` leaves the card out.
- `showPdfReport()` and `summarizeWarnings()` are exported for building your own UI.

## What goes into the PDF

| Content | In the PDF |
| --- | --- |
| Headings | Text in heading sizes, bookmarks, `H1` to `H6` tags, anchors for `#links` |
| Bold, italic, underline, strike, code, highlight, sub and superscript | The same, as text |
| Text and background colours, sizes, fonts | The same; without font files, a named font becomes the closest of Helvetica, Times and Courier |
| Alignment, indents, first-line indents, line heights | The same |
| Formulas (KaTeX, MathJax, MathML) | Typeset with real fractions, roots and matrices, and described for screen readers |
| Footnotes | At the bottom of the page their number is on |
| Table of contents | Dots and page numbers, each entry a link |
| Bulleted, numbered and task lists, nested | Bullets; numbers, letters or roman numerals from the start value; checkboxes; list tags |
| Quotes, code blocks, rules | A side bar; monospace text that keeps its indentation; a line |
| Page breaks | A new page |
| Links | Clickable for web, mail and phone links, and for `#anchors` to headings and to paragraphs with an `id` |
| Images | JPEG as is (turned by its EXIF orientation), PNG with transparency, GIF, WebP, AVIF and BMP with their transparency, SVG as vectors; the width, height, alignment and link of the document |
| Tables | The document's column widths, or widths from the content; cell colours, merged cells, header rows repeated on each page, tall rows split between lines |

A heading is never left alone at the bottom of a page, and table rows are not cut through a line of text.

### Page breaks

In Editora, the `pageBreak` plugin (toolbar item `insertPageBreak`) inserts them. From HTML,
`@editora/rich-text-convert` also reads the page breaks Word, Google Docs and print stylesheets write
(`page-break-before/after: always`, `break-before/after: page`), and Markdown keeps them as Editora's page-break
`<div>`. Tiptap, Lexical and the other JSON formats have no standard page-break node.

## Fonts

Without font files, text uses the fonts every PDF reader has built in: Helvetica, Times or Courier (`font`). They
cover Western European languages; other characters become `?`, listed in a warning. Pass `.ttf`, `.otf`, `.ttc`, `.woff` or
`.woff2` files to use your own font and to reach other scripts:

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

- Only the glyphs used are embedded, so even a large CJK font adds only tens of kilobytes.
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

![A PDF page with English, Arabic from right to left, Hindi, Thai, Chinese and Japanese](/img/pdf/languages.webp)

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
against `baseUrl`). On a server that converts content from users, pass `loadImage` to decide what may be fetched:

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

![A PDF page made in Node with an AVIF picture of hills at dusk, a WebP and a GIF picture, and an AVIF logo whose clear parts show the yellow of the table cell](/img/pdf/pictures.webp)

SVG images are drawn as vectors, sharp at any size, with text that can be selected:

```js
const html = `<p><img src="data:image/svg+xml,${encodeURIComponent(svg)}" alt="Orders by day" width="600"></p>`;
```

![An SVG image in a PDF: three boxes joined by arrows above a bar chart. Next to it a part three times larger, still sharp](/img/pdf/svg.webp)

That includes masks, patterns, blending,
every filter, text on a path, pictures inside the drawing, and HTML labels: tables, lists, form fields, flex boxes, grids,
floats, boxes with a position of their own, drawings, and films as the picture they start with. A step of a filter that PDF
has nothing for, such as light on the drawing, becomes a picture of that part alone, and its words can still be found and
copied. Such steps need the outlines of the letters, so give text under them a font through `fonts`: the standard ones
are not in the file. What cannot be drawn (`iframe`, `object` or MathML inside an SVG, or such a filter on text in a
standard font) goes through `rasterizeImage` (a canvas, in browsers); where there is none, and with `compress: 'stable'`, the
image is drawn without those parts, with a warning.

An animation shows its first picture. Wide colours in AVIF
images (Display P3, Adobe RGB, BT.2020) are brought into sRGB, and HDR ones are toned down to what paper and ordinary screens
can show. AVIF images that load in layers, each better than the last, are read by browsers only; elsewhere they need
`rasterizeImage`. An image that cannot be loaded or read is written as its alt text, and the warnings say why. Images over 50 megapixels are refused rather than decoded.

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

![Typeset formulas in a PDF: the roots of a quadratic equation, a sum, an integral and a matrix](/img/pdf/formulas.webp)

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

Every file is tagged: headings, paragraphs, lists, tables, links and images carry their roles, in reading order,
and decoration such as page numbers is marked as such. The file also declares PDF/UA-1 conformance (`pdfua: true`)
when it can meet it:

- every font is embedded (pass `fonts.body`; the built-in fonts are not embedded),
- the document has a title (`title`, or the first heading),
- every image has alt text (images without it get a warning).

Files covering every kind of content (text and marks, links, lists, quotes, code, page breaks, long tables with repeated headers
and merged cells, images, formulas, footnotes, contents, SVG drawings, fallback fonts for CJK and Devanagari, headers and
footers) pass [veraPDF](https://verapdf.org) 1.30 with the PDF/UA-1 profile and, with `pdfa: true`, the PDF/A-2a profile. Not yet checked: Adobe Acrobat's accessibility
checker and screen readers (NVDA, VoiceOver).

## Headers and footers

```js
await writePdf(doc, {
  header: 'Quarterly report',                                   // centred
  footer: { left: 'Confidential', right: 'Page {page} of {pages}' },
});
await writePdf(doc, { pageNumbers: true });                     // "Page 1 of 3", centred at the bottom
```

Each place takes a string or a function of `{ number, count }`. The text is drawn in the margin, on one line, cut
if too long.

## Command line

```bash
npx @editora/pdf notes.md -o notes.pdf
npx @editora/pdf post.json --from tiptap -o post.pdf --page a4 --page-numbers
npx @editora/pdf report.docx -o report.pdf --font-file Inter.ttf --bold-file Inter-Bold.ttf
```

The input format comes from the extension (`.md`, `.html`, `.json`, `.docx`) or `--from`. Inputs other than `ast`
need `@editora/rich-text-convert` installed next to it, and `.docx` needs `@editora/docx`. Local images are read
relative to the input file, and only from inside its folder (or `--images <folder>`). Warnings go to stderr;
`--strict` exits with code 1 when anything was lost. `--stable` writes the same bytes on every computer; it uses only the fonts you name. `--help` lists every option.

## Options

| Option | Default | |
| --- | --- | --- |
| `title`, `author`, `subject`, `keywords` | title: the first heading | Document information |
| `lang` | `en-US` | Document language, for screen readers |
| `dir` | `auto` | Text direction: `auto` goes by the first letter of each paragraph, list and table; or `ltr`, `rtl` |
| `page` | `letter` | `letter`, `a4`, or `{ width, height }` in points |
| `margin` | `72` | Points (72 is one inch); one number or `{ top, right, bottom, left }` |
| `font` | `Helvetica` | `Helvetica`, `Times` or `Courier`; code uses Courier |
| `fonts` | | Font files to embed: `body`, `code`, `fallback`, `load` (see [Fonts](#fonts)) |
| `fontSize`, `lineHeight` | `11`, `1.35` | Body text size in points, and line height |
| `header`, `footer`, `pageNumbers` | | See [Headers and footers](#headers-and-footers) |
| `bookmarks` | `true` | Bookmarks from the headings |
| `footnotes` | `page` | Footnotes at the bottom of the page their number is on, or at the `end` |
| `contentsPageNumbers` | `true` | Page numbers in a table of contents |
| `hyphenation` | | Break long words: patterns or a function (see [Hyphenation](#hyphenation)) |
| `pdfa` | `false` | Write PDF/A-2a, for archives (see [Archive files](#archive-files-pdfa)) |
| `loadImage`, `rasterizeImage` | | See [Images](#images) |
| `baseUrl` | | Resolves relative links and images |
| `date` | | Creation date; left out by default, so the same input gives the same bytes on every run. Browsers compress differently: add `compress: 'stable'` for the same bytes in all of them and in Node |
| `compress` | `true` | `'stable'` gives the same bytes in every browser and in Node (see [The same file everywhere](#the-same-file-everywhere)). `false` writes readable content streams, for debugging |

## See also

- [`@editora/rich-text-convert`](./rich-text-convert): the formats `writePdf` can start from.
- [`@editora/docx`](./docx): Word files in and out, with the same document tree.
- [Content tools overview](./overview): the other packages that work on what people write.

## Compared with other libraries

[HTML to PDF libraries compared](../compare-libraries/html-to-pdf-javascript-libraries.md): what else there is, and when another one is the better choice.
