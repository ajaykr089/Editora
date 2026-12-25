# @editora/react-native-documents

Word, PDF and Markdown files for React Native and Expo, made on the phone from the HTML the Editora editor saves. It also reads Word, Markdown, HTML and text files into HTML for the editor.

- **No server.** Documents stay on the phone.
- **No WebView and no native code.** Everything is JavaScript, so it runs in Expo Go.
- **Real documents.** Headings are headings, tables are tables, and the text of a PDF can be selected and searched.
- **Nothing lost in silence.** Every result lists what the file could not hold.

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
| `exportMarkdown(html, options)` | `/markdown` | A `.md` file; `toMarkdown(html)` gives the text |
| `exportDocument(html, format, options)` | the package itself | One of them: `word`, `pdf` or `markdown` |

A phone's bundle holds everything a file imports, so import from the short paths when you need one format only.

The result is `{ name, mimeType, data, warnings }`, with the bytes in `data`. The name comes from the first heading unless you pass `fileName`. For a file library that takes text, use `toBase64(file.data)`.

Options for Word and PDF: `title`, `author`, `subject`, `keywords`, `lang`, `page` (`a4`, `letter` or a size), `margin`, `header`, `footer`, `pageNumbers`, `font`, `fontSize`, `baseUrl` and `date`.

Suggestions are written as if they were accepted. Videos become links, and formulas become text.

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

Arabic, Hebrew, and scripts whose letters join or combine, such as Devanagari, cannot be written correctly yet, with any font. Look at `file.unreadable` before you share a PDF: when one of its lists is not empty, offer Word instead, which has no such limit.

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

## Good to know

- The work is done on the JavaScript thread, about a tenth of a second for each page on an Android emulator. The app gets a turn between the steps, so a spinner is drawn first and buttons still answer, if slowly: with 70 pages the longest wait was about 2 seconds on a slow emulator.
- Pictures are read four at a time, and a web picture that does not answer in 20 seconds is left out.
- Tried with React Native 0.86 and Expo SDK 57, with the Hermes engine. Older versions may work, but have not been tried.
- PDF, RTF and old `.doc` files cannot be imported.
- Blank lines are kept in Word and PDF files, but not when a file is imported. Lists are always numbered 1, 2, 3.
- An error thrown by your own `saveImage` comes back as it is, not as a `DocumentError`.
- Nothing is added to your app's globals.

## License

MIT. The compression code is from [fflate](https://github.com/101arrowz/fflate) (MIT, see `LICENSE-fflate`).
