---
title: "JavaScript DOCX libraries compared (2026)"
sidebar_label: JavaScript DOCX libraries
sidebar_position: 8
description: "mammoth, docx, docxtemplater, html-to-docx, docx-preview and @editora/docx compared: which one reads, writes, shows or fills in Word files."
keywords: [javascript docx library, mammoth js alternative, docx to html javascript, html to docx javascript, html-docx-js alternative, docxtemplater alternative, convert docx to html react, export docx javascript, tiptap docx export free]
---

# JavaScript DOCX libraries compared

"I need Word files" can mean five different jobs: **read** a file into HTML, **write** one from code, **convert** HTML to Word, **fill in** a template, or **show** a file as it looks. Most libraries do one of them. Pick by the job.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

| Your job | Use |
| --- | --- |
| Word to clean HTML | [mammoth](#mammoth) |
| Build a file from code, with every Word feature | [docx](#docx) |
| Invoices and contracts from a template made in Word | [docxtemplater](#docxtemplater) |
| HTML to Word | [`@turbodocx/html-to-docx`](#html-to-docx) or [`@editora/docx`](#editora-docx) |
| Show a Word file on screen with its layout | [docx-preview](#docx-preview) |
| An editor: import Word, edit, export Word | [`@editora/docx`](#editora-docx) |

## At a glance

| | mammoth | docx | docxtemplater | html-to-docx (TurboDocx) | docx-preview | @editora/docx |
| --- | --- | --- | --- | --- | --- | --- |
| Version | 1.13.1 | 9.21.0 | 3.72.0 | 1.25.0 | 0.4.1 | 0.4.0 |
| Released | December 2026 | December 2026 | December 2026 | December 2026 | September 2026 | December 2026 |
| Downloads a week | 18.8 million | 13.4 million | 1.8 million | 263,000 | 4.7 million | 631 |
| License | BSD-2-Clause | MIT | MIT core, paid modules | MIT | Apache-2.0 | MIT |
| Reads Word files | Yes | Can change existing files | As templates | No | Yes, to show them | Yes |
| Writes Word files | No | Yes | Yes | Yes | No | Yes |
| Works with | HTML | Its own API | Tags in a Word file | HTML | HTML on screen | HTML, Markdown, Tiptap, Lexical, Slate and more |
| Comments kept | Only if you ask for them | Can write them | In the template | No | See its docs | Both ways, with replies |
| Dependencies | 8 | 3 | 1 | 15 | 1 | None; HTML and JSON formats need `@editora/rich-text-convert` |

## mammoth

[mammoth](https://github.com/mwilliamson/mammoth.js) reads Word files into simple, clean HTML. It looks at styles ("Heading 1" becomes `h1`) and ignores fonts, sizes and colors on purpose. You can map your own Word styles to classes. If you want text for a CMS, it is the best-tested choice.

**Not for**: keeping how the text looks, or writing Word files.

## docx

[docx](https://github.com/dolanmiu/docx) builds files in code: sections, headers, tables, numbering, charts, table of contents. If Word can do it, there is probably a class for it.

**Not for**: HTML from an editor. You would write the translation from HTML to its objects yourself.

## docxtemplater

[docxtemplater](https://docxtemplater.com/) fills in `{placeholders}`, loops and conditions in a file that anyone can design in Word. The core is MIT. Images, HTML, charts and Excel are paid modules: 500 € a year for one, 1,250 € for four, 3,000 € for all.

**Not for**: free text from an editor, unless you buy the HTML module.

## html-to-docx

There are two: the original [html-to-docx](https://github.com/privateOmega/html-to-docx) (2.0.0, November 2026) and TurboDocx's [fork](https://github.com/TurboDocx/html-to-docx) by a company that sells document services. Both turn an HTML string into a Word file without a browser. The old `html-docx-js` had its last release in May 2016 and wraps HTML in a way Google Docs and LibreOffice do not open well.

## docx-preview

[docx-preview](https://github.com/VolodymyrBaydalka/docxjs) draws a Word file as HTML that looks like the pages, in the browser. It is for looking, not for editing. Page breaks are shown only where the file has them.

## Editora DOCX

[`@editora/docx`](../content-tools/docx.md) goes both ways through one document tree, so a file that is imported, edited and exported keeps its structure:

```js
import { readDocx, writeDocx } from '@editora/docx';
import { convert, read } from '@editora/rich-text-convert';

// Word -> your editor
const { doc, warnings } = await readDocx(await file.arrayBuffer());
editor.commands.setContent(convert(doc, { from: 'ast', to: 'tiptap' }).output);

// Your editor -> Word
const { data } = await writeDocx(read(editor.getJSON(), 'tiptap'), { title: 'Report' });
```

**Better at**: rich text editors, and not only ours. Nested lists, merged cells, colors, alignment, footnotes, comments with replies, page size and charts are read; whatever cannot be kept is listed in `warnings` instead of disappearing. About 33 kB gzipped, and it has an optional import and export interface for users.

**Worse at**: everything outside a flowing document. It has no templates, no API for every Word feature like `docx`, and it does not try to reproduce pages like docx-preview. Headers are text only. It is young: mammoth has seen far more strange files.

## Related

- [HTML to PDF in JavaScript](./html-to-pdf-javascript-libraries.md)
- [Tiptap alternatives](../compare/tiptap-alternatives.md), if DOCX is why you look at paid plans

## Sources

- Prices: [docxtemplater.com/pricing](https://docxtemplater.com/pricing/), read on 27 December 2026
- npm: [mammoth](https://www.npmjs.com/package/mammoth), [docx](https://www.npmjs.com/package/docx), [docxtemplater](https://www.npmjs.com/package/docxtemplater), [@turbodocx/html-to-docx](https://www.npmjs.com/package/@turbodocx/html-to-docx), [docx-preview](https://www.npmjs.com/package/docx-preview), [@editora/docx](https://www.npmjs.com/package/@editora/docx)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
