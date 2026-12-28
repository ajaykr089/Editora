---
title: Create Word and PDF files in React Native
sidebar_label: Word, PDF and Markdown
sidebar_position: 6
description: "Make Word, PDF and Markdown files on the phone in React Native and Expo, and open Word files, without a server, a WebView or native code."
keywords: [react native pdf, react native docx, export pdf expo, html to pdf react native, word import]
---

# Create Word and PDF files in React Native

**Package:** `@editora/react-native-documents`

Word, PDF and Markdown files for React Native and Expo, made on the phone from the HTML the Editora editor saves. It also reads Word, Markdown, HTML and text files into HTML for the editor.

- **No server.** Documents stay on the phone.
- **No WebView and no native code.** Everything is JavaScript, so it runs in Expo Go.
- **Real documents.** Headings are headings, tables are tables, and the text of a PDF can be selected and searched.
- **Nothing lost in silence.** Every result lists what the file could not hold.

![Sharing a note as a PDF on an iPhone and an Android phone: choosing the format, then the share sheet with the finished file](/img/react-native/documents.gif)

## Install

```sh
npm install @editora/react-native-documents
```

To share, save and pick files with Expo (SDK 56 or later):

```sh
npx expo install expo-file-system expo-sharing
```

## Export

```tsx
import { exportPdf } from '@editora/react-native-documents/pdf';
import { shareDocument } from '@editora/react-native-documents/expo';

async function share(html: string) {
  const file = await exportPdf(html, { pageNumbers: true });
  await shareDocument(file);
}
```

| Function | Import from | Makes |
|---|---|---|
| `exportWord(html, options)` | `/word` | A `.docx` file, with the editor's `comments` if you pass them |
| `exportPdf(html, options)` | `/pdf` | A `.pdf` file |
| `exportMarkdown(html, options)` | `/markdown` | A `.md` file; `toMarkdown(html).markdown` is the text |
| `exportDocument(html, format, options)` | the package itself | One of them: `word`, `pdf` or `markdown` |

A phone's bundle holds everything a file imports, so import from the short paths when you need one format only.

The result is `{ name, mimeType, data, warnings }`, with the bytes in `data`. The name comes from the first heading unless you pass `fileName`. For a file library that takes text, use `toBase64(file.data)`.

Options for Word and PDF: `title`, `author`, `subject`, `keywords`, `lang`, `page` (`a4`, `letter` or a size), `margin`, `header`, `footer`, `pageNumbers`, `font`, `fontSize`, `baseUrl` and `date`.

Suggestions are written as if they were accepted. Videos become links. A PDF has formulas as they look on the page, and a Word file has them as equations that can be edited in Word; in Markdown they become text.

### Pictures

Pictures with `data:` and web addresses are read for you. For the rest there are two helpers:

```tsx
import { loadImage } from '@editora/react-native-documents/expo';
import { convertImage } from '@editora/react-native-documents/expo-images';

await exportPdf(html, { loadImage, convertImage });
```

- `loadImage` reads pictures kept on the phone (`file:` and `content:` addresses). Pass your own for pictures that need a sign-in.
- `convertImage` turns pictures the file cannot hold, such as WebP and HEIC, into PNG or JPEG. It also turns photos the right way up for Word. It needs `expo-image-manipulator`. SVG pictures are not converted.

### Other scripts in a PDF

The fonts every PDF reader has hold Western letters only. For other scripts, pass a font file:

```tsx
await exportPdf(html, {
  fonts: { load: async ({ scripts }) => (scripts.includes('Cyrillic') ? await readFont('NotoSans-Regular.ttf') : undefined) },
});
```

`readFont` stands for your own code that returns the bytes of the file.

Hebrew is written from right to left once you add a font that has its letters. Scripts whose letters join or combine, such as Arabic and Devanagari, cannot be written correctly yet, with any font. Look at `file.unreadable` before you share a PDF: when one of its lists is not empty, offer Word instead, which has no such limit.

## Import

```tsx
import { importDocument, DocumentError } from '@editora/react-native-documents';
import { pickDocument } from '@editora/react-native-documents/expo';

try {
  const picked = await pickDocument();
  if (picked) {
    const { html, comments, warnings } = await importDocument(picked);
    // Give the HTML and the comments to the editor.
  }
} catch (error) {
  if (error instanceof DocumentError) alert(error.message); // Written for people.
  else throw error;
}
```

It tells Word, Markdown, HTML and text files apart by their content, type and name. `importWord(bytes)` from `/word` and `importMarkdown(text)` from `/markdown` read one kind.

- The HTML is built from scratch. Scripts, event handlers and addresses that could run something do not get through.
- Pictures become `data:` addresses. Pass `saveImage` to store or upload them and return an address of your own.
- Every Word file numbers its comments from 0. When the document has comments already, pass their ids as `takenCommentIds`.
- `trackedChanges: 'reject'` reads a Word file as it was before its tracked changes. The default accepts them.
- `layout` has the page, margins, header and footer of a Word file. `exportWord(html, { ...layout })` writes them again.

`DocumentError` has a `code`: `unsupported`, `protected` (a password, or the old `.doc` format), `too-large` or `damaged`. By default a file may be 50 MB, and unpack to 200 MB: see `maxSize` and `maxUncompressedSize`.

## With Expo

| Function from `/expo` | What it does |
|---|---|
| `shareDocument(file)` | Opens the share sheet |
| `saveDocument(file)` | Asks for a folder and saves the file there, with a number behind the name when it is taken; `null` when cancelled |
| `pickDocument({ maxSize })` | Asks for a file; `null` when cancelled. One over 50 MB is refused before it is read |
| `writeTemporaryFile(file)` | Gives a file address, for uploading or previewing |
| `clearTemporaryFiles()` | Deletes the files the functions above left. Call it when the app starts |

Without Expo, write `file.data` with the file library you have, and give `importDocument` the bytes you read.

## Examples

### An export menu

One button for each format, with a spinner and a message when it goes wrong:

```tsx
import { useState } from 'react';
import { ActivityIndicator, Alert, Button, View } from 'react-native';
import { exportDocument, type ExportFormat } from '@editora/react-native-documents';
import { loadImage, shareDocument } from '@editora/react-native-documents/expo';

const FORMATS: Array<{ format: ExportFormat; label: string }> = [
  { format: 'pdf', label: 'PDF' },
  { format: 'word', label: 'Word' },
  { format: 'markdown', label: 'Markdown' },
];

export function ExportButtons({ html }: { html: string }) {
  const [busy, setBusy] = useState(false);

  const share = async (format: ExportFormat) => {
    setBusy(true);
    try {
      const file = await exportDocument(html, format, { loadImage });
      if (file.warnings.length) console.log(file.warnings); // what the file could not hold
      await shareDocument(file);
    } catch {
      Alert.alert('The file could not be made', 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (busy) return <ActivityIndicator />;
  return (
    <View style={{ gap: 8 }}>
      {FORMATS.map(({ format, label }) => <Button key={format} title={`Share as ${label}`} onPress={() => share(format)} />)}
    </View>
  );
}
```

### An import button

```tsx
import { Alert, Button } from 'react-native';
import { DocumentError, importDocument } from '@editora/react-native-documents';
import { pickDocument } from '@editora/react-native-documents/expo';

export function ImportButton({ onImport }: { onImport: (html: string) => void }) {
  const open = async () => {
    try {
      const picked = await pickDocument();
      if (!picked) return; // the person changed their mind
      const { html, warnings } = await importDocument(picked);
      onImport(html);
      if (warnings.length) Alert.alert('Some parts were left out', warnings.join('\n'));
    } catch (error) {
      Alert.alert('The file could not be opened', error instanceof DocumentError ? error.message : 'Please try again.');
    }
  };
  return <Button title="Open a Word file" onPress={open} />;
}
```

### A letter or an invoice

```tsx
import { exportPdf } from '@editora/react-native-documents/pdf';
import { shareDocument } from '@editora/react-native-documents/expo';

export async function shareInvoice(html: string, number: string) {
  const file = await exportPdf(html, {
    fileName: `invoice-${number}`,
    title: `Invoice ${number}`,
    author: 'Example Ltd',
    lang: 'en',
    page: 'a4',
    header: 'Example Ltd',
    footer: `Invoice ${number}`,
    pageNumbers: true,
  });
  await shareDocument(file, { title: `Invoice ${number}` });
}
```

### Send the file to your server

```tsx
import { exportWord } from '@editora/react-native-documents/word';
import { writeTemporaryFile } from '@editora/react-native-documents/expo';

export async function upload(html: string, token: string) {
  const file = await exportWord(html);
  const body = new FormData();
  // React Native reads the file from this address by itself.
  body.append('file', { uri: await writeTemporaryFile(file), name: file.name, type: file.mimeType } as unknown as Blob);
  const response = await fetch('https://api.example.com/files', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
  if (!response.ok) throw new Error(`Status ${response.status}`);
}
```

### Upload the pictures of an imported file

Pictures would otherwise be inside the HTML, which makes it large:

```tsx
import { importDocument, type FileToImport } from '@editora/react-native-documents';

export async function importWithUploads(file: FileToImport, uploadPicture: (data: Uint8Array, type: string) => Promise<string>) {
  const { html } = await importDocument(file, {
    saveImage: ({ data, contentType }) => uploadPicture(data, contentType), // returns the new address
  });
  return html;
}
```

### Only the text of a Markdown file

This small part does not load Word or PDF code:

```tsx
import { importMarkdown, toMarkdown } from '@editora/react-native-documents/markdown';

export const html = importMarkdown('# Hello\n\n- one\n- two').html;
export const markdown = toMarkdown('<h1>Hello</h1><p>From the <strong>editor</strong></p>').markdown;
```

## Good to know

- The work is done on the JavaScript thread, about a tenth of a second for each page on an Android emulator. The app gets a turn between the steps, so a spinner is drawn first and buttons still answer, if slowly: with 70 pages the longest wait was about 2 seconds on a slow emulator.
- Pictures are read four at a time, and a web picture that does not answer in 20 seconds is left out.
- Tried with React Native 0.86 and Expo SDK 57, with the Hermes engine. Older versions may work, but have not been tried.
- PDF, RTF and old `.doc` files cannot be imported.
- Blank lines are kept in Word and PDF files, but not when a file is imported. Lists are always numbered 1, 2, 3.
- An error thrown by your own `saveImage` comes back as it is, not as a `DocumentError`.
- Nothing is added to your app's globals.

## Goes well with

- [`@editora/react-native-icons`](./icons.md): 504 icons
- [`@editora/react-native-viewer`](./viewer.md): shows what the editor saved, as native text
- [`@editora/react-native-ai-review`](./ai-review.md): AI edits people accept or reject one by one
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts

Each works by itself. None of them needs the others.
