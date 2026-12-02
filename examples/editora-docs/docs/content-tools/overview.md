---
title: Content tools overview
sidebar_label: Overview
sidebar_position: 1
description: Eight packages for what people write in any rich text editor - clean pastes, check accessibility, review AI rewrites, send as email, convert formats, import and export Word files, export accessible PDF, and record and replay how a document was written.
keywords: [editora, paste cleaner, accessibility, ai review, email html, rich text converter, docx, word import, pdf export, writing replay, authorship, tiptap, lexical]
---

# Content tools overview

Eight packages that work on the content itself rather than on the editor. Each one has no runtime dependencies, runs
with Editora or any other editor (Tiptap, Lexical, ProseMirror, Quill, a plain `contenteditable`), and most also run
on a server.

| Package | What it does | Where it runs |
| --- | --- | --- |
| [`@editora/paste-cleaner`](./paste-cleaner) | Turns pastes from Word, Google Docs, Sheets, Excel, Pages and web pages into clean HTML with real lists, headings and tables; Markdown pastes get structure too | Editor plugin, any `contenteditable`, Tiptap/ProseMirror hooks, server |
| [`@editora/content-a11y`](./content-a11y) | Checks what authors write (alt text, headings, link text, tables, contrast...) against WCAG 2.2 and offers fixes | Editor plugin, any `contenteditable`, server, CLI for CI |
| [`@editora/ai-review`](./ai-review) | Shows an AI rewrite as word-level suggestions the user accepts or rejects, like tracked changes | Editor plugin, any `contenteditable`, headless, server proxy |
| [`@editora/email-html`](./email-html) | Turns editor HTML into email-safe HTML for Outlook, Gmail and Apple Mail, plus a plain-text version | Node, browser, CLI |
| [`@editora/rich-text-convert`](./rich-text-convert) | Converts between Tiptap/ProseMirror JSON, Lexical, Slate, Plate, Portable Text, Editor.js, HTML and Markdown, and reports what could not be carried over | Node, browser, CLI |
| [`@editora/docx`](./docx) | Imports and exports Word `.docx` files with real headings, numbered lists, links, images and merged cells, with a drop-a-file UI and a report | Node, browser, CLI |
| [`@editora/pdf`](./pdf) | Exports content as a PDF with real, selectable text, bookmarks, tables and images, tagged for screen readers (PDF/UA-1 with an embedded font) | Node, browser, CLI |
| [`@editora/authorship`](./authorship) | Records where every part of a document came from (typed, pasted from which app, written by AI, a collaborator), replays how it was written, and exports a record a server can verify | Editor plugin, any `contenteditable`, headless, server |

## Using them together in Editora

The first three are Editora plugins:

```bash
npm i @editora/core @editora/paste-cleaner @editora/content-a11y @editora/ai-review
```

```js
import '@editora/core/webcomponent';
import '@editora/core/webcomponent.css';
import { PasteCleanerPlugin } from '@editora/paste-cleaner/editora';
import { ContentA11yPlugin } from '@editora/content-a11y/editora';
import { AIReviewPlugin } from '@editora/ai-review/editora';

const editor = document.querySelector('editora-editor');
editor.setConfig({
  plugins: [
    'heading', 'bold', 'italic', 'link', 'list', 'table', 'history',
    PasteCleanerPlugin(),
    ContentA11yPlugin({ minHeadingLevel: 2 }),
    AIReviewPlugin(),
  ],
  toolbar: 'undo redo | heading bold italic link | bullist table | openAIReview toggleContentA11y',
});
```

The others work on the HTML you get out of the editor:

```js
import { toEmailHtml } from '@editora/email-html';
import { convert, read } from '@editora/rich-text-convert';
import { writePdf } from '@editora/pdf';

const html = editor.getContent();
const email = toEmailHtml(html, { title: 'Weekly update' }); // { html, text, warnings }
const { output: markdown } = convert(html, { from: 'html', to: 'markdown' });
const { data: pdf } = await writePdf(read(html, 'html'), { title: 'Weekly update' }); // { data, pageCount, pdfua, warnings }
```

For a download button with a report card, use `downloadPdf` from `@editora/pdf/ui`; the [PDF export page](./pdf)
has a live example.
