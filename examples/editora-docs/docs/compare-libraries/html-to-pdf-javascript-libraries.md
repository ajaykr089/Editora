---
title: "HTML to PDF in JavaScript: libraries compared (2026)"
sidebar_label: HTML to PDF libraries
sidebar_position: 9
description: "html2pdf.js, jsPDF, pdfmake, React-pdf, Puppeteer and @editora/pdf compared: real text or a picture, browser or server, CSS and accessible PDF/UA."
keywords: [html to pdf javascript, html2pdf.js alternative, jspdf alternative, react pdf generator, html to pdf without puppeteer, accessible pdf javascript, pdf ua javascript, pdfmake alternative, html2pdf text not selectable]
---

# HTML to PDF in JavaScript

The first question is not which library, but **what ends up in the file**: real text, or a picture of text. With a picture, nobody can search, copy, or read it with a screen reader, and it is blurry when enlarged.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **The PDF must look exactly like the page**, and you have a server: [Puppeteer](#puppeteer).
- **Text from an editor or Markdown, with real text and accessible, also in the browser**: [`@editora/pdf`](#editora-pdf).
- **Invoices and reports you design in code**: [React-pdf](#react-pdf) or [pdfmake](#pdfmake).
- **Fill in, merge or stamp an existing PDF**: [pdf-lib](#pdf-lib).
- **A quick "save as PDF" button for a chart or a receipt**: [html2pdf.js](#html2pdfjs-and-jspdf).

## At a glance

| | Puppeteer | @editora/pdf | React-pdf | pdfmake | html2pdf.js | pdf-lib |
| --- | --- | --- | --- | --- | --- | --- |
| Version | 26.3.0 | 0.4.1 | 4.9.2 | 0.3.16 | 0.14.0 | 1.17.1 |
| Released | December 2026 | December 2026 | November 2026 | December 2026 | January 2026 | November 2021 |
| Downloads a week | 13.4 million | 841 | 9.9 million | 5.3 million | 1.4 million | 40.1 million |
| License | Apache-2.0 | MIT | MIT | MIT | MIT | MIT |
| Input | Any web page | HTML text, Markdown, editor JSON | Its own React components | Its own JSON | Any element | Its own drawing API |
| Text in the PDF | Real | Real | Real | Real | A picture | Real |
| Your CSS | All of it | No | Its own styles | Its own styles | What html2canvas supports | No |
| In the browser | No | Yes | Yes | Yes | Yes | Yes |
| On a server | Yes, with Chrome | Yes | Yes | Yes | No | Yes |
| PDF/UA-1, for screen readers | Tagged, not checked here | Yes, with your own font | Not in its README | Not in its README (it lists PDF/A) | No | No |

## Puppeteer

[Puppeteer](https://github.com/puppeteer/puppeteer) prints the page with Chrome, so every CSS rule, web font and chart works. The price is a browser on your server: hundreds of megabytes, memory for each job, and care with HTML from other people. Playwright does the same.

## Editora PDF

[`@editora/pdf`](../content-tools/pdf.md) lays out **content**, not web pages. It takes HTML or JSON from an editor and writes headings, lists, tables, images, links and footnotes as text:

```js
import { writePdf } from '@editora/pdf';
import { read } from '@editora/rich-text-convert';

const { data, warnings } = await writePdf(read(html, 'html'), { title: 'Report', page: 'a4' });
const url = URL.createObjectURL(new Blob([data], { type: 'application/pdf' }));
```

**Better at**: documents. Table headers repeat on each page, headings become bookmarks, and the file is tagged for screen readers. With your own font embedded it passes PDF/UA-1 in veraPDF, which matters where the law asks for accessible documents. Formulas are typeset, footnotes stand at the bottom of their page, the table of contents has page numbers, and SVG stays sharp. WebP and AVIF pictures work in Node too. It can write PDF/A for archives, and with `compress: 'stable'` (from version 0.6) the same file, byte for byte, in every browser and in Node. It has no dependencies and is about 45 kB gzipped, in the browser or Node.

**Worse at**: design. It does not read your style sheets, so a page with columns, cards and a hero image comes out as plain content. Use Puppeteer for that. Fonts beyond Latin must be supplied by you.

## React-pdf

[React-pdf](https://github.com/diegomura/react-pdf) (`@react-pdf/renderer`) has its own components, such as `<Page>`, `<View>` and `<Text>`, with flexbox. It is excellent for invoices and tickets in a React team. It does not take HTML. Do not confuse it with `react-pdf`, which *shows* PDFs.

## pdfmake

[pdfmake](https://github.com/bpampuch/pdfmake) describes a document as a JavaScript object: tables that break across pages, headers, a table of contents, QR codes, encryption and PDF/A. Good for reports from data, on the server or in the browser. HTML must be translated first.

## html2pdf.js and jsPDF

[html2pdf.js](https://github.com/eKoopmans/html2pdf.js) draws an element on a canvas with html2canvas and puts the picture into a PDF with [jsPDF](https://github.com/parallax/jsPDF). It needs three lines of code, and has 1.4 million downloads a week. Text cannot be selected or searched, lines can be cut at a page end, and it does not run in Node. For short receipts it is fine.

jsPDF alone (4.2.1, 21.1 million a week) writes real text, but you place each line yourself.

## pdf-lib

[pdf-lib](https://github.com/Hopding/pdf-lib) opens an existing PDF to fill in forms, add pages, merge or stamp. No other library here does this as well. Its last release was in November 2021. It has no layout engine, so it is not a way from HTML to PDF.

## How to choose

1. Open a sample in a PDF reader and try to **select a sentence**. If you cannot, neither can a search engine or a screen reader.
2. Print a table that is longer than a page.
3. Test your languages. Arabic, Hindi and Japanese fail quietly in many libraries.

## Related

- [JavaScript DOCX libraries compared](./javascript-docx-libraries.md)
- [React Native PDF viewers compared](./react-native-pdf-viewers.md)

## Sources

- npm: [puppeteer](https://www.npmjs.com/package/puppeteer), [@editora/pdf](https://www.npmjs.com/package/@editora/pdf), [@react-pdf/renderer](https://www.npmjs.com/package/@react-pdf/renderer), [pdfmake](https://www.npmjs.com/package/pdfmake), [html2pdf.js](https://www.npmjs.com/package/html2pdf.js), [jspdf](https://www.npmjs.com/package/jspdf), [pdf-lib](https://www.npmjs.com/package/pdf-lib)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
