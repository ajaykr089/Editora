---
title: Editora for React Native
sidebar_label: Overview
sidebar_position: 1
description: "Sixteen free packages for React Native and Expo: rich text, AI chats, offline sending, Word and PDF files, drag and drop, charts, data grids, workflows, forms, signatures, and a UI kit."
keywords: [react native, expo, rich text, html, markdown, chat, offline, pdf, docx, drag and drop, charts, data grid, workflow, forms, signature, ui kit, icons, ai]
---

# Editora for React Native

Fifteen packages for apps with text in them. Each works by itself, in Expo and in plain React Native, on iOS and Android.

![The editor on an iPhone and an Android phone: writing, a photo with its tools, cropping, a table, highlights, mentions, comments, suggested changes, dark mode and a toolbar of your own](/img/react-native/editor.gif)

| Package | What it does | Also needs |
| --- | --- | --- |
| [`react-native`](./editor.md) | The editor: people write, format, comment and suggest changes | `react-native-webview` |
| [`react-native-viewer`](./viewer.md) | Shows saved rich text as native text and views | Nothing |
| [`react-native-ai-review`](./ai-review.md) | AI improves a text, and people accept or reject each change | A model, through your server |
| [`react-native-markdown`](./markdown.md) | Shows Markdown as native text, also while an AI is still writing it | The viewer, which npm installs with it |
| [`react-native-composer`](./composer.md) | The message box of a chat: mentions, files, voice notes, and a stop button for AI answers | Your own picker, recorder and upload |
| [`react-native-drafts`](./drafts.md) | Keeps drafts, and sends requests and files when there is a connection | A storage, such as `expo-sqlite` |
| [`react-native-documents`](./documents.md) | Makes Word, PDF and Markdown files on the phone, and opens Word, Markdown, HTML and text files | `expo-file-system` and `expo-sharing`, to share and pick files |
| [`react-native-document-preview`](./document-preview.md) | Shows PDF, Word, Markdown, CSV, code and pictures inside the app, with search and zoom | `react-native-webview`, for PDF files |
| [`react-native-ui`](./ui.md) | Buttons, fields, sheets, date pickers, toasts and more, with one theme | Nothing |
| [`react-native-sortable`](./sortable.md) | Lists, grids, tags and boards that people put in order by hand | Nothing |
| [`react-native-charts`](./charts.md) | Lines, bars, candlesticks, donuts, gauges, heat maps and sparklines | `react-native-svg` |
| [`react-native-data-grid`](./data-grid.md) | Tables with thousands of rows: sort, filters, groups, editing, and CSV and Excel files | Nothing |
| [`react-native-workflow`](./workflow.md) | Workflows people build and follow by hand: steps, lines, settings and runs | `react-native-svg`, for the icons |
| [`react-native-forms`](./forms.md) | Forms described in JSON, also those made with SurveyJS: conditions, repeated parts, photos, signatures, drafts, offline sending, answers as PDF, CSV and Excel files, and the same checks on a server | Nothing |
| [`react-native-signature`](./signature.md) | Signatures and drawing, with PNG and SVG export | `react-native-svg` |
| [`react-native-icons`](./icons.md) | 504 icons | `react-native-svg` |

Two packages use a WebView: the editor for the text you type in, and the document preview for the pages of a PDF. Everything else is native.

## Which one do I need?

- **“People should write on the phone.”** The [editor](./editor.md).
- **“Our website has an editor, and the app has to show the posts.”** The [viewer](./viewer.md).
- **“People want the document as a PDF.”** [Documents](./documents.md): `exportPdf`, then `shareDocument`.
- **“Customers send us Word files.”** [Documents](./documents.md): `pickDocument`, then `importDocument`.
- **“People should see an attached PDF or Word file without leaving the app.”** [Document preview](./document-preview.md).
- **“Add an improve-my-text button.”** [AI review](./ai-review.md).
- **“We are building a chat, with people or with an AI.”** The [message box](./composer.md) to write in, and [Markdown](./markdown.md) for the answers.
- **“People lose what they wrote when the connection is gone.”** [Drafts and offline](./drafts.md).
- **“We are starting an app and need the basic components.”** The [UI kit](./ui.md) and [icons](./icons.md).
- **“Let people put tasks or photos in order.”** [Drag and drop](./sortable.md).
- **“Show our numbers.”** [Charts](./charts.md), or the [data grid](./data-grid.md) for the rows behind them.
- **“People should correct a table on the phone.”** The [data grid](./data-grid.md).
- **“Customers should set up their own automations.”** The [workflow builder](./workflow.md).
- **“Our forms change often, without a new version of the app.”** [Forms](./forms.md).
- **“The driver needs a signature.”** [Signature](./signature.md).

The editor, viewer, AI review and documents packages read and write HTML. That is what the Editora editor saves on the web, so a text can be
started in the browser and finished on the phone, or the other way around.

## Install

For everything, in an Expo app:

```bash
npx expo install react-native-webview react-native-svg react-native-safe-area-context expo-file-system expo-sharing expo-sqlite
npm install @editora/react-native @editora/react-native-viewer @editora/react-native-ai-review @editora/react-native-documents @editora/react-native-ui @editora/react-native-icons @editora/react-native-markdown @editora/react-native-composer @editora/react-native-drafts @editora/react-native-sortable @editora/react-native-charts @editora/react-native-data-grid @editora/react-native-workflow @editora/react-native-signature @editora/react-native-forms @editora/react-native-document-preview
```

Take only the packages you need. The Markdown package uses the viewer, and the document preview uses the viewer, Markdown and documents. npm installs them with it.

## The first screen

```tsx
import { ScrollView } from 'react-native';
import { EditoraContent } from '@editora/react-native-viewer';

const html = '<h1>Hello</h1><p>Written on the web, read on the <strong>phone</strong>.</p>';

export default function App() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 64 }}>
      <EditoraContent html={html} />
    </ScrollView>
  );
}
```

Next: [build a notes app](./build-a-notes-app.md) that uses them together.

## What they need

| | |
| --- | --- |
| React | 18 or later |
| React Native | 0.76 or later |
| Expo | Any SDK with that React Native. The file helpers of `react-native-documents` need SDK 56 |
| Expo Go | Works: there is no native code of ours to build |

They were tried on an Android emulator and an iPhone simulator, with React Native 0.86 and Expo SDK 57.
