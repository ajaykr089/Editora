# @editora/pdf

Write PDFs with real text from rich-text content, in the browser or Node, with **no dependencies**. Text can be
selected, searched and copied, and links can be clicked. It takes the same document tree as
[@editora/docx](../docx), so with [@editora/rich-text-convert](../rich-text-convert) it works from Tiptap,
ProseMirror, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown.

```js
import { writePdf } from '@editora/pdf';
import { read } from '@editora/rich-text-convert';

const { data, pageCount, warnings } = await writePdf(read(editor.getHTML(), 'html'), { title: 'Report', page: 'a4' });
download(new Blob([data], { type: 'application/pdf' }), 'report.pdf');
```

**Status: in development, not published yet.** What works today:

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
- Every piece of text is marked with the structure element it belongs to, and decorations are marked as artifacts,
  ready for the tagged (PDF/UA) output that comes next.
- The same input always gives the same bytes, unless you pass `date`.

Not yet: the structure tree, bookmarks, headers, footers and page numbers. Scripts that need shaping (Arabic, Devanagari and the other Indic
scripts, Thai, Khmer...) are written letter by letter, and right-to-left text left to right; both get a warning.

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
| `compress` | `true` | `false` writes readable content streams, for debugging |

## License

MIT
