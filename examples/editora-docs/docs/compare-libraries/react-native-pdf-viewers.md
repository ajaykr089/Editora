---
title: "React Native PDF viewers compared (2026), with Expo Go"
sidebar_label: React Native PDF viewers
sidebar_position: 4
description: "react-native-pdf, pdf-jsi, pdf-renderer, pdf-light and Editora's document preview compared: Expo Go, search, passwords, links and Word files."
keywords: [react native pdf viewer, expo pdf viewer, expo go pdf, react-native-pdf alternative, react native document viewer, react native docx viewer, react native file viewer, react native pdf search, react-native-pdf expo]
---

# React Native PDF viewers compared

React Native cannot show a PDF by itself. Your choice depends on three questions: must it run in **Expo Go**, do people need to **search or follow links**, and are there **other files than PDF**?

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **Development build, only PDF**: [`react-native-pdf`](#react-native-pdf) is the common choice. For search and forms, look at [`react-native-pdf-jsi`](#react-native-pdf-jsi).
- **Expo Go, or Word, tables and pictures too**: [`@editora/react-native-document-preview`](#editora-document-preview).
- **Opening the file in another app is fine**: [`@react-native-documents/viewer`](#hand-the-file-to-the-phone).
- **Signatures, annotations and a contract**: [Nutrient](#nutrient), which is commercial.

## At a glance

| | Editora | react-native-pdf | pdf-jsi | pdf-renderer | pdf-light |
| --- | --- | --- | --- | --- | --- |
| Version | Not on npm yet | 7.0.5 | 6.2.2 | 3.2.0 | 3.2.1 |
| Released | In the next release | August 2026 | December 2026 | December 2026 | May 2026 |
| Downloads a week | None yet | 881,000 | 134,000 | 87,000 | 134,000 |
| Runs in Expo Go | Yes | No | No | No | No |
| Draws with | pdf.js in a WebView | Native | PDFium and PDFKit | PdfRenderer and PDFKit | PdfRenderer and Core Graphics |
| Search | Yes, with a search bar | Not in its README | Yes, as an API | Not in its README | Not in its README |
| Password files | Yes, asks for it | Yes, as a prop | Yes | No | Not in its README |
| Links in the file | Yes | Yes | See its docs | Not on Android | Not in its README |
| Fill in forms | No, shown only | Not in its README | Yes | No | No |
| Word, CSV, Markdown, pictures | Yes | No | No | No | No |
| Toolbar, page number, share button | Included | Yours | Yours | Yours | Yours |

All five are MIT.

## Editora document preview

[`@editora/react-native-document-preview`](https://github.com/ajaykr089/Editora/tree/main/packages/react-native-document-preview) is a whole screen, not only a page view:

```tsx
import { DocumentPreview } from '@editora/react-native-document-preview';

export default function Invoice() {
  return <DocumentPreview source="https://example.com/invoice.pdf" />;
}
```

**Better at**: covering what people attach. PDF, Word, Markdown, CSV tables, code, text and pictures open in the same screen with the same search. PDFs have a table of contents, page numbers, text that can be selected and a password prompt. Nothing is sent to a server.

**Worse at**: very large PDFs. A native engine is faster and uses less memory, and here the whole file is held while it is open. It adds about 1 MB compressed to your app. Forms are shown but cannot be filled in, and there is no page-by-page swiping. It is brand new.

## react-native-pdf

[react-native-pdf](https://github.com/wonday/react-native-pdf) is the standard: from a URL, a file or an asset, with caching, zoom, sideways or vertical pages and passwords. It also needs `react-native-blob-util`. Its README says it is not available in Expo Go, so an Expo app needs a config plugin and a development build. It had 402 open issues when we looked.

## react-native-pdf-jsi

[react-native-pdf-jsi](https://github.com/126punith/react-native-pdf-jsi) is New Architecture only. Besides showing pages it searches, extracts text, edits, fills in forms, merges and splits. If your app must **change** PDFs for free, start here. It is mostly one person's work, so read its issues first.

## react-native-pdf-renderer and react-native-pdf-light

Both use what the phone already has, which keeps the app small and upgrades easy. [pdf-renderer](https://github.com/douglasjunior/react-native-pdf-renderer) lists its limits openly: no password-protected files, and on Android no text selection, no links and no screen reader access to the content. [pdf-light](https://github.com/alpha0010/react-native-pdf-viewer) gives you single pages to build your own viewer from.

## Hand the file to the phone

[@react-native-documents/viewer](https://react-native-documents.github.io/) and [react-native-file-viewer-turbo](https://github.com/Vadko/react-native-file-viewer-turbo) open QuickLook on iOS and ask Android to start another app. That covers almost any file type with very little code. But on Android people leave your app, and there must be an app that opens the file. The original `react-native-file-viewer` had its last release in December 2021; its fork says it is no longer maintained.

## Nutrient

[Nutrient](https://www.nutrient.io/) (formerly PSPDFKit) is a commercial SDK with annotations, signatures, form filling and collaboration. Without a license key it runs as a demo with a watermark and a 60 minute limit. Prices are on request. If documents are your product, it can be worth it.

## How to choose

1. Test with **your** files: scans, forms, Japanese or Arabic text and a file of 200 pages.
2. If you use Expo Go during development, leave out everything that needs native code, or move to development builds first.
3. If attachments can be anything, count the libraries you would combine for PDF, Word and pictures.

## Sources

- npm: [react-native-pdf](https://www.npmjs.com/package/react-native-pdf), [react-native-pdf-jsi](https://www.npmjs.com/package/react-native-pdf-jsi), [react-native-pdf-renderer](https://www.npmjs.com/package/react-native-pdf-renderer), [react-native-pdf-light](https://www.npmjs.com/package/react-native-pdf-light), [@react-native-documents/viewer](https://www.npmjs.com/package/@react-native-documents/viewer), [@nutrient-sdk/react-native](https://www.npmjs.com/package/@nutrient-sdk/react-native)
- Limits of pdf-renderer: [its README](https://github.com/douglasjunior/react-native-pdf-renderer#readme)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
