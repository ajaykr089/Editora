# Document Manager Plugin

[![Version](https://img.shields.io/npm/v/@editora/document-manager)](https://www.npmjs.com/package/@editora/document-manager)
[![License](https://img.shields.io/npm/l/@editora/document-manager)](https://github.com/ajaykr089/Editora/blob/main/LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Size](https://img.shields.io/bundlephobia/minzip/@editora/document-manager)](https://bundlephobia.com/package/@editora/document-manager)

> [!IMPORTANT]
> **Live Website:** https://docs.editorakit.dev/  
> **Storybook:** https://storybook.editorakit.dev/


Open Word files in the Editora editor, and save the document as Word or PDF.

## What it does

- **Import Word** puts a `.docx` file in the editor: headings, lists, tables with merged cells, links, pictures, colours,
  sizes, fonts, alignment and comments. It replaces the document, as one step that Undo takes back.
- **Export Word** writes a `.docx` file with the same things in it.
- **Export PDF** writes real text, with headings, bookmarks, links, lists, tables and tags for screen readers. It is not a
  picture of the page.

All of it happens in the browser. Nothing is uploaded, unless you set a server for Word export. The reading and writing is
done by `@editora/docx` and `@editora/pdf`, which are loaded when they are first needed.

After each import or export a card says what could not be kept, or why it failed.

## Installation

```bash
npm install @editora/document-manager
```

The plugin is in `@editora/plugins` too, and in the web component as `document-manager`.

## Usage

```tsx
import { EditoraEditor } from '@editora/react';
import { DocumentManagerPlugin } from '@editora/document-manager';

const plugins = [DocumentManagerPlugin()];

export const App = () => <EditoraEditor plugins={plugins} />;
```

With options:

```ts
DocumentManagerPlugin({
  fileName: 'report',
  word: { page: 'letter', footer: 'Page {page} of {pages}' },
  pdf: { page: 'letter', pageNumbers: true },
  onImport: ({ layout, comments, warnings }) => console.log(layout, comments, warnings),
});
```

`setDocumentManagerConfig(options)` sets the same options for every editor on the page; an editor's own come first.

## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `fileName` | `string \| (editor) => string` | The first heading, or `document` | Name of the file, without its extension |
| `word` | Options of `writeDocx`, or a function that returns them | `{ page: 'a4' }` | Page size, margins, header, footer, title, font |
| `pdf` | Options of `writePdf`, or a function that returns them | `{ page: 'a4' }` | The same, and `fonts` for other scripts |
| `wordImport` | Options of `readDocx` | `{}` | Where images go, tracked changes, charts |
| `onImport` | `(result) => void` | | The file, HTML, page layout, comments and warnings |
| `onExport` | `(result) => void` | | Format, file name and warnings |
| `labels` | `Partial<DocumentManagerLabels>` | English | The words on the message cards |
| `apiUrl` | `string` | None | A server that makes the Word file instead of the browser |
| `apiEndpoints.exportWord` | `string` | `/documents/export-word` | Its path |
| `headers` | `Record<string, string>` | `{}` | Headers for that request |
| `useClientSideFallback` | `boolean` | `true` | Make the file in the browser when the server fails or there is none |

## Commands

| Command | Toolbar button | |
| --- | --- | --- |
| `importWord` | Import Word | Refused in a read-only editor |
| `exportWord` | Export Word | Also works in a read-only editor |
| `exportPdf` | Export PDF | Also works in a read-only editor |

With several editors on the page, each command works on the editor whose button was pressed.

## Fonts for a PDF

```ts
DocumentManagerPlugin({
  pdf: async () => ({
    // Fetched when the first PDF is made. See the @editora/pdf README for families and fallbacks.
    fonts: { fallback: [new Uint8Array(await (await fetch('/fonts/NotoSans-Regular.ttf')).arrayBuffer())] },
  }),
});
```

## Making Word files on a server

Set `apiUrl` and the plugin sends a `POST` with `{ "htmlContent": "…", "filename": "report.docx" }`, and expects the file as the
answer. If the request fails, the file is made in the browser and the card says so; with `useClientSideFallback: false` the
export fails with a message instead. You do not need a server for better files: `@editora/docx` writes the same ones in Node.

```ts
DocumentManagerPlugin({
  apiUrl: 'https://api.example.com',
  apiEndpoints: { exportWord: '/documents/export-word' },
  headers: { Authorization: 'Bearer …' },
});
```

## Limits

- **PDF and other scripts.** The fonts every PDF reader has hold Western letters only. For Cyrillic, Greek, Chinese,
  Japanese, Korean and Hebrew, pass a font that has them in `pdf.fonts`. Arabic, Thai and the Indic scripts also need
  `pdf.fonts.shaper: () => import('harfbuzzjs')`, and `@editora/pdf` 0.4 or later. When a PDF would have text that cannot be read, nothing is saved: the person is told which
  script it is, and can use the browser's own print dialog ("Save as PDF") instead, or download the file anyway.
- **PDF fonts.** Text in another font is written in the closest standard one, unless you pass font files.
- **Suggestions** (tracked changes) are written as if they were accepted. **Formulas** are written as text, and **videos and
  embedded pages** as links. Comments go into Word files, not into PDFs.
- Paragraph indents and line spacing are not kept, and right-to-left paragraphs start on the left in Word.
- A Word file's **header and footer** have no place in the editor. `onImport` gets them in `layout`; pass them back in `word`
  to write them again.
- Pictures from another site are left out when that site does not allow your page to read them (CORS).
- Only `.docx` files can be opened, not the older `.doc`, and not files with a password.

## License

MIT
