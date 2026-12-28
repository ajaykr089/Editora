---
title: React Native PDF and document viewer
sidebar_label: Document preview
sidebar_position: 11
description: "Show PDF, Word, Markdown, CSV, code and pictures inside a React Native or Expo app, with search, zoom and dark mode. Works in Expo Go."
keywords: [react native pdf viewer, expo pdf viewer, react native document viewer, docx viewer, file preview, csv viewer, react native pdf]
---

# React Native PDF and document viewer

**Package:** `@editora/react-native-document-preview`

Shows documents inside your React Native or Expo app: PDF, Word, Markdown, HTML, tables, code, text and pictures. One component, one look, one search.

![Documents on an iPhone and an Android phone: a PDF with search, a table from a CSV file, and Markdown in the dark theme](/img/react-native/document-preview.gif)

Files are opened on the phone. Nothing is sent to a server, and it runs in Expo Go.

- **PDF** with zoom, search, page numbers, a table of contents, links, text people can select, and a prompt for password-protected files.
- **Word, Markdown and HTML** as native text that fits the screen, not as a shrunken page.
- **Tables** from CSV and TSV files with columns that line up and a header that stays.
- **Code** with line numbers and colors, and **text** files with tens of thousands of lines.
- **Pictures** with pinch and double tap. Large photos stay sharp when they are enlarged.
- **Search in all of them**, with a count, next and previous, and match case.
- **For everyone.** Screen reader labels, large text, dark mode, right-to-left apps, and colors that can be read for any brand.

## Install

```bash
npx expo install react-native-webview
npm install @editora/react-native-document-preview
```

It needs React Native 0.76 or later, React 18 or later and `react-native-webview` 13.12 or later. Only PDF files use the WebView.

## Start

```tsx
import { DocumentPreview } from '@editora/react-native-document-preview';

export default function Invoice() {
  return <DocumentPreview source="https://example.com/invoice.pdf" />;
}
```

It fills its parent, so give the parent a height, such as `flex: 1`. In a modal, with buttons to close and to share:

```tsx
import { Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DocumentPreview, type DocumentSource } from '@editora/react-native-document-preview';

export function Preview({ source, onClose, onShare }: { source: DocumentSource | null; onClose: () => void; onShare: (source: DocumentSource) => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!source} animationType="slide" onRequestClose={onClose}>
      {source ? <DocumentPreview source={source} onClose={onClose} onShare={onShare} insets={insets} /> : null}
    </Modal>
  );
}
```

`onShare` gets the source back. Open the share sheet there, for example with `expo-sharing`.

## Where a file comes from

```tsx
<DocumentPreview source="https://example.com/report.docx" />
<DocumentPreview source={{ uri: 'https://api.example.com/files/7', headers: { Authorization: `Bearer ${token}` }, name: 'report.docx' }} />
<DocumentPreview source={{ uri: picked.uri, name: picked.name, type: picked.mimeType }} />
<DocumentPreview source={{ data: '# Notes\n\nSome **bold** text.', name: 'notes.md' }} />
<DocumentPreview source={{ base64, type: 'application/pdf' }} />
```

`picked` is a file from `expo-document-picker`.

The kind is found from the first bytes, then the name, then the type. Use `kind` when you know better. An address without an ending works, because the server's type and file name are read too.

| Kind | Files |
| --- | --- |
| `pdf` | PDF |
| `word` | DOCX |
| `markdown` | MD |
| `html` | HTML |
| `table` | CSV, TSV |
| `code` | JavaScript, TypeScript, JSON, Python, CSS and other source files |
| `text` | TXT, LOG and everything else that is text |
| `image` | PNG, JPEG, GIF, WebP, BMP, and HEIC where the phone can read it |

For any other file, such as a spreadsheet, a presentation or a video, people see its name and size with the share button. Draw your own card with `renderError`:

```tsx
<DocumentPreview source={source} renderError={({ error, name, children }) => (error.code === 'unsupported' ? <OpenElsewhere name={name} /> : children)} />
```

## Control it

```tsx
import { useRef } from 'react';
import { Button, View } from 'react-native';
import { DocumentPreview, type DocumentPreviewHandle } from '@editora/react-native-document-preview';

export function Contract() {
  const preview = useRef<DocumentPreviewHandle>(null);
  return (
    <View style={{ flex: 1 }}>
      <DocumentPreview
        ref={preview}
        source="https://example.com/contract.pdf"
        initialPage={3}
        onOpen={({ pages }) => console.log(pages)}
        onPageChange={(page) => console.log(page)}
      />
      <Button title="Find the price" onPress={() => preview.current?.search('price')} />
    </View>
  );
}
```

| Method | |
| --- | --- |
| `goToPage(page)` | From 1. PDF |
| `zoomTo(zoom)` | A number, `'width'` or `'page'`. PDF |
| `zoomBy(factor)` | `1.25` is a quarter larger. PDF |
| `search(text, { matchCase, wholeWords })` | Opens the search bar. An empty text ends the search |
| `nextMatch()`, `previousMatch()` | |

`search` can be called at once: it waits until the document is open.

## Chinese, Japanese and Korean PDF files

Most of these files have their fonts with them and need nothing. Some older ones only name them. For those, pass the character tables. They add about 1.5 MB to your app, so they are separate:

```tsx
import { CMAPS } from '@editora/react-native-document-preview/cjk';

<DocumentPreview source={source} cjk={CMAPS} />
```

## Only the PDF view

`PdfView` has no bars. Build your own around it:

```tsx
import { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { PdfView, type PdfViewHandle } from '@editora/react-native-document-preview/pdf';

export function Pages({ uri }: { uri: string }) {
  const pdf = useRef<PdfViewHandle>(null);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  return (
    <View style={{ flex: 1 }}>
      <PdfView ref={pdf} source={uri} onOpen={(details) => setPages(details.pages)} onPageChange={setPage} />
      <Text onPress={() => pdf.current?.goToPage(1)}>{`${page} / ${pages}`}</Text>
    </View>
  );
}
```

It also has `onZoomChange`, `onMatches`, `onTap`, `backgroundColor`, `insets` for bars that lie over the pages, `goToOutline(index)`, and `onPasswordNeeded` with `submitPassword(password)`.

## Props

| Prop | Default | |
| --- | --- | --- |
| `source` | | An address, or an object with `uri`, `data` or `base64`, and `name`, `type`, `headers` |
| `title` | the file's name | In the header |
| `kind` | found | What the file is |
| `header` | `true` | The bar at the top |
| `onClose` | | Shows a button to close |
| `onShare` | | Shows a button to share. Gets the source |
| `actions` | | Your own buttons in the header |
| `insets` | | Parts of the screen that are not free: `useSafeAreaInsets()` |
| `password` | | Of a PDF file. Without it, people are asked |
| `initialPage` | `1` | PDF |
| `fit` | `'width'` | Or `'page'`: a whole page is in view. PDF |
| `maxZoom` | `5` | PDF and pictures |
| `darkPages` | `false` | Light text on dark pages. PDF |
| `cjk` | | See above. PDF |
| `maxSize` | 100 MB | In bytes. Larger files are not loaded |
| `selectable` | `true` | Text can be selected and copied |
| `allowImage` | all | `(src) => boolean`, for pictures in Word, Markdown and HTML files |
| `imageComponent` | `Image` | Draws those pictures, for example the one from `expo-image` |
| `onImagePress` | | One of those pictures was pressed |
| `onLinkPress` | opens it | Gets web, mail, phone and message links |
| `renderError` | | Your own view for a file that cannot be shown |
| `colorScheme` | `'auto'` | `'light'`, `'dark'`, or as the phone |
| `theme` | | `colors`, `fontSize`, `fontFamily`, `boldFontFamily`, `content` |
| `labels` | English | Every text, also those for screen readers |
| `onOpen` | | `{ kind, name, size, pages, title }` |
| `onProgress` | | From 0 to 1 while a file is loaded, or `null` when its size is not known |
| `onPageChange` | | PDF |
| `onError` | | A `PreviewError` with a `code` |

The codes: `network`, `http` (with `status`), `too-large`, `unsupported`, `protected`, `damaged` and `outdated`.

## Colors and words

```tsx
<DocumentPreview
  source={source}
  theme={{ colors: { primary: '#7c3aed', behind: '#f5f3ff' }, fontSize: 17 }}
  labels={{ search: 'Suchen', close: 'Schließen', page: (page, pages) => `Seite ${page} von ${pages}`, errors: { damaged: 'Die Datei ist beschädigt.' } }}
/>
```

A color that could not be read on its background is made darker or lighter until it can.

## Safe with files from others

A PDF is opened in a page that cannot reach the network and does not run scripts from the file. HTML and Word files become native text: scripts, forms and styles in them do nothing. Links only open for `http`, `https`, `mailto`, `tel` and `sms`.

Pictures in Markdown, HTML and Word files can lie on a server, which then learns that the file was opened. To stop that:

```tsx
<DocumentPreview source={source} allowImage={(src) => src.startsWith('data:')} />
```

## Good to know

- **Size.** The PDF engine is part of your app, about 1 MB compressed, so PDF files open without a connection.
- **Old Android phones.** PDF files are drawn by the phone's WebView, which updates itself through the Play Store. We test from version 120 on. When it is too old for PDF files, people are told so (`outdated`), and everything else still works.
- **Memory.** The whole file is held while it is open. Lower `maxSize` when your app is for small phones.
- **Long files.** Text is shown up to 4 MB, with a note when there is more.
- **PDF forms** are shown as they were filled in, and cannot be changed. Pages scroll from top to bottom.
- **Old Word files** (`.doc`) are not supported, only `.docx`.
- **Not for the web.** Use the browser's own PDF viewer there.

## Related

- [`@editora/react-native`](https://www.npmjs.com/package/@editora/react-native): a rich text editor
- [`@editora/react-native-documents`](./documents.md): makes PDF, Word and Markdown files, and reads Word files
- [`@editora/react-native-markdown`](./markdown.md): Markdown while it is written

## Goes well with

- [`@editora/react-native-documents`](./documents.md): make Word, PDF and Markdown files on the phone
- [`@editora/react-native-viewer`](./viewer.md): show what people wrote in the editor
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts

## Compared with other libraries

[React Native PDF viewers compared](../compare-libraries/react-native-pdf-viewers.md): what else there is, and when another one is the better choice.
