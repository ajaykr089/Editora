---
title: "@editora/pdf"
sidebar_label: PDF export
sidebar_position: 7
description: "Export rich text editor content to accessible PDF with real, selectable text, bookmarks, tables, images and embedded fonts. Passes PDF/UA-1, with no dependencies."
keywords: [editora, pdf, pdf export, accessible pdf, pdf/ua, tagged pdf, tiptap pdf, lexical pdf, html to pdf]
---

# @editora/pdf

Export what people write in any rich text editor as a PDF with **real text**: it can be selected, searched and
copied, links work, headings become bookmarks, and the file is tagged for screen readers. With your own font
embedded it passes **PDF/UA-1**. No dependencies, runs in the browser and Node, about 30 kB gzipped.

The usual browser route (html2canvas + jsPDF) puts a screenshot of the page into a PDF: no selectable text, no
links, blurry when zoomed, and nothing for screen readers. This lays out the content itself.

## Install

```bash
npm i @editora/pdf @editora/rich-text-convert
```

```js
import { writePdf } from '@editora/pdf';
import { read } from '@editora/rich-text-convert';

// From Editora, Tiptap (editor.getHTML()), or any format rich-text-convert reads.
const { data, pageCount, pdfua, warnings } = await writePdf(read(editor.getContent(), 'html'), {
  title: 'Quarterly report',
  page: 'a4',
  footer: { left: 'Quarterly report', right: 'Page {page} of {pages}' },
});
```

`@editora/rich-text-convert` reads Tiptap and ProseMirror JSON, Lexical, Slate, Plate, Portable Text, Editor.js,
HTML and Markdown, so the same call works from any of them.

## Export button

```js
import { downloadPdf, openPdf } from '@editora/pdf/ui';

saveButton.onclick = () => downloadPdf(read(editor.getContent(), 'html'), 'Report.pdf', { title: 'Report' });
previewButton.onclick = () => openPdf(read(editor.getContent(), 'html'), { title: 'Report' });
```

The PDF is made in the page and handed to the browser; nothing is uploaded. A report card says when it is saved,
or lists what could not be kept. It follows light and dark mode, works on phones, can be themed with `--pdf-ui-*`
custom properties and translated with `labels`.

## What goes into the PDF

| Content | In the PDF |
| --- | --- |
| Headings | Text in heading sizes, bookmarks, `H1` to `H6` tags, anchors for `#links` |
| Bold, italic, underline, strike, code, highlight, sub and superscript | The same, as text |
| Bulleted, numbered and task lists, nested | Bullets, numbers from the start value, checkboxes; list tags |
| Quotes, code blocks, rules, page breaks | A side bar; monospace text that keeps its indentation; a line; a new page |
| Links | Clickable for web, mail and phone links, and for `#anchors` to headings |
| Images | JPEG as is (turned by its EXIF orientation), PNG with transparency, other formats through a canvas in browsers |
| Tables | Widths from the content, merged cells, header rows repeated on each page, tall rows split between lines |

Text that needs other scripts uses fallback fonts you pass, such as Noto Sans for Chinese or Devanagari. Scripts
that need shaping (Arabic, the Indic scripts, Thai) are written letter by letter for now, with a warning.

## Fonts and PDF/UA

Without font files, text uses the fonts every PDF reader has (Helvetica, Times, Courier), which cover Western
European languages. Pass `.ttf`, `.otf` or `.ttc` files to use your own font and to reach other scripts:

```js
await writePdf(doc, {
  fonts: {
    body: { regular: interRegular, bold: interBold },
    code: { regular: jetBrainsMono },
    fallback: [notoSansSC, notoSansDevanagari],
  },
});
```

Only the glyphs used are embedded, so a large CJK font adds tens of kilobytes. The file declares PDF/UA-1 (`pdfua`
in the result) when every font is embedded, it has a title, and every image has alt text. veraPDF passes these files.

## Command line

```bash
npx @editora/pdf notes.md -o notes.pdf
npx @editora/pdf report.docx -o report.pdf --font-file Inter.ttf --page-numbers
```

## Options

| Option | Default | |
| --- | --- | --- |
| `title`, `author`, `subject`, `keywords`, `lang` | title: the first heading; lang: `en-US` | Document information |
| `page`, `margin` | `letter`, `72` | `letter`, `a4` or a size in points; margins in points |
| `font`, `fontSize`, `lineHeight` | `Helvetica`, `11`, `1.35` | Built-in body font and text size |
| `fonts` | | Font files: `body`, `code`, `fallback` |
| `header`, `footer`, `pageNumbers` | | Text in the margins; `{page}` and `{pages}` are replaced |
| `bookmarks` | `true` | Bookmarks from the headings |
| `loadImage`, `rasterizeImage` | | Load images yourself; turn GIF, WebP, SVG into PNG outside browsers |
| `baseUrl` | | Resolves relative links and images |
| `date` | | Creation date (left out by default, so the same input gives the same bytes) |
