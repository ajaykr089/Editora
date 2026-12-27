---
title: "React Native rich text editors compared (2026)"
sidebar_label: React Native rich text editors
sidebar_position: 1
description: "10tap, Enriched HTML, Pell and Editora compared: native or WebView, Expo Go, tables, nested lists, comments and track changes."
keywords: [react native rich text editor, expo rich text editor, react native wysiwyg editor, 10tap editor alternative, react-native-pell-rich-editor alternative, react native enriched, react native editor track changes, react native html editor]
---

# React Native rich text editors compared

React Native has no rich text input of its own, so every app picks a library. There are two kinds: a **native** text field with formatting, or a web editor inside a **WebView**. This page compares the four that had a release in 2025 or 2026 and that people use.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **Chat boxes and short posts with mentions**: [React Native Enriched HTML](#react-native-enriched-html). It is really native, so typing feels like any other text field.
- **A document editor you extend yourself**: [10tap](#10tap), which is Tiptap in a WebView with a native toolbar.
- **Documents with tables, comments and suggested changes**: [Editora](#editora). These come ready-made.
- **An old app that already uses it**: [Pell](#react-native-pell-rich-editor) still works, but its last release was in July 2025.

## At a glance

| | Editora | 10tap | Enriched HTML | Pell |
| --- | --- | --- | --- | --- |
| Package | `@editora/react-native` | `@10play/tentap-editor` | `react-native-enriched-html` | `react-native-pell-rich-editor` |
| Version, released | 0.2.1, December 2026 | 1.2.0, December 2026 | 1.3.1, December 2026 | 1.10.0, July 2025 |
| Downloads a week | 682 | 171,000 | 226,000 | 53,000 |
| License | MIT | MIT | MIT | MIT |
| Text is edited in | WebView | WebView (Tiptap) | Native text field | WebView |
| Runs in Expo Go | Yes | Yes (native keyboards need a development build) | No | Yes |
| Tables | Yes: rows, columns, merged cells, resizing | Not in its built-in extensions | No | Not in its README |
| Nested lists | Yes | Yes, through Tiptap | No, one level | Not in its README |
| Checklists | Yes | Through Tiptap | Yes | Yes |
| Track changes and comments | Yes, built in | Build your own | No | No |
| Your own extensions | Limited | Yes, any Tiptap extension | Fixed set of tags | Custom HTML and commands |
| React Native for web | No, use `@editora/react` | See its docs | Yes | No |

## Editora

[`@editora/react-native`](../react-native/editor.md) is the Editora editor for phones. HTML goes in, HTML comes out, and the same document opens in the [web editor](../intro.md).

```tsx
import { KeyboardAvoidingView } from 'react-native';
import { EditoraToolbar, EditoraView, useEditora } from '@editora/react-native';

export function Note({ html, save }: { html: string; save: (html: string) => void }) {
  const editor = useEditora({ initialHTML: html, placeholder: 'Write something', onChange: save });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <EditoraView editor={editor} />
      <EditoraToolbar editor={editor} />
    </KeyboardAvoidingView>
  );
}
```

**Better at**: tables that can be changed with a finger, photos with upload progress and retry, [comments and track changes](../plugins/track-changes.md) that work together with the web editor, clean paste from Word and Google Docs. The editor is inside the package, so it opens without a connection.

**Worse at**: it is a WebView, with the cost described [below](#native-or-webview). It is new, has few users, and you cannot add Tiptap extensions. It needs iOS 15.4 or an Android WebView from 2022 (version 99) or later.

## 10tap

[10tap](https://github.com/10play/10Tap-Editor) wraps Tiptap in a WebView and adds a native toolbar and custom keyboards. It is the most used editor for longer texts and is updated often.

**Better at**: extending. If you know Tiptap, you can bring your own nodes and marks. It has a larger community than Editora, and more answered questions.

**Worse at**: finished document features. Tables, comments and suggestions are not in the extensions it installs, so you add and connect them yourself.

## React Native Enriched HTML

[React Native Enriched HTML](https://github.com/software-mansion/react-native-enriched-html) by Software Mansion was called `react-native-enriched` until 2026; the old name is deprecated on npm. Input and display are fully native.

**Better at**: typing. Autocorrect, selection and screen readers are the phone's own, and there is no WebView to start. Mentions are built in, and it also runs on the web.

**Worse at**: long, structured documents. Its docs list single-level lists only and a fixed set of tags. It needs the New Architecture and a development build.

## React Native Pell Rich Editor

[Pell](https://github.com/wxik/react-native-rich-editor) is the oldest of the four, small and simple. It has 192 open issues and its last release was in July 2025. Keep it where it works. For a new app, one of the others is the safer choice.

## Native or WebView?

A WebView editor needs more memory, takes a moment to start, and every keystroke is handled by the browser engine. In return it can lay out anything HTML can: tables, merged cells, nested lists, pictures between text. A native field starts at once and feels right, but supports only what its authors built for both platforms.

So decide by the text. A comment, a message or a caption: native. A report, a contract or a note with tables: WebView.

## Only showing the text?

You do not need an editor for that. See [libraries that render HTML in React Native](./react-native-render-html-alternatives.md) and [Markdown in React Native](./react-native-markdown-libraries.md).

## Sources

- npm: [@editora/react-native](https://www.npmjs.com/package/@editora/react-native), [@10play/tentap-editor](https://www.npmjs.com/package/@10play/tentap-editor), [react-native-enriched-html](https://www.npmjs.com/package/react-native-enriched-html), [react-native-pell-rich-editor](https://www.npmjs.com/package/react-native-pell-rich-editor)
- 10tap: [introduction](https://10play.github.io/10tap-editor/docs/intro)
- Enriched HTML: [known limitations](https://docs.swmansion.com/react-native-enriched-html/misc/known-limitations), [comparison with other libraries](https://docs.swmansion.com/react-native-enriched-html/misc/comparison-with-other-libraries)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
