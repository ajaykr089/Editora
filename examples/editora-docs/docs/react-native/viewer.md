---
title: React Native HTML and rich text viewer
sidebar_label: Viewer
sidebar_position: 4
description: "Show saved rich text in React Native and Expo as native text and views: tables, checklists, comments, track changes and dark mode, without a WebView."
keywords: [react native html renderer, render html react native, rich text viewer, expo, no webview]
---

# React Native HTML and rich text viewer

**Package:** `@editora/react-native-viewer`

Shows what the [Editora](https://editorakit.dev/) editor saved in a React Native or Expo app, as native text and views. There is no WebView, and no editor in the bundle.

- Everything people write: headings, nested lists, checklists, quotes, tables with merged cells, pictures, galleries, code, formulas, mentions and footnotes
- Comments and suggestions (track changes), marked or accepted
- Light and dark, with the colors people chose kept readable in both
- Right-to-left text, the phone's text size, screen readers
- Scripts are never run, and links and pictures are limited to safe addresses
- No dependencies besides React and React Native

It reads HTML, so it also shows documents from other editors. It is not a browser: style sheets and page layouts are left out.

![A note in the light theme on an iPhone and in the dark theme on an Android phone](/img/react-native/viewer.webp)

## Install

```bash
npm install @editora/react-native-viewer
```

It needs React 18 or later and React Native 0.76 or later. There is nothing to link and no native code to build.

## Use

```tsx
import { EditoraContent } from '@editora/react-native-viewer';

<ScrollView contentContainerStyle={{ padding: 16 }}>
  <EditoraContent html={post.html} />
</ScrollView>
```

`EditoraContent` does not scroll by itself. For a long document use `EditoraContentList`, which does, and which draws only what is near the screen:

```tsx
import { EditoraContentList } from '@editora/react-native-viewer';

<EditoraContentList html={doc.html} style={{ flex: 1 }} listProps={{ contentContainerStyle: { padding: 16 }, ListHeaderComponent: <Header /> }} />
```

In a feed, show the start of each post as plain text:

```tsx
import { toPlainText } from '@editora/react-native-viewer';

<Text numberOfLines={3}>{toPlainText(post.html, { maxLength: 200 })}</Text>
```

## Props

| Prop | What it does |
| --- | --- |
| `html` | The HTML the editor saved. |
| `blocks` | Blocks from `parseContent`, in place of `html`. |
| `baseUrl` | The address that links and pictures such as `/files/cat.png` belong to. Without it they are left out. |
| `changes` | `show` (default) marks suggestions; `accept` shows the text with all of them accepted. |
| `colorScheme` | `auto` (default), `light` or `dark`. |
| `theme` | Text size, fonts, spacing and colors. See below. |
| `onLinkPress(url)` | Called instead of opening the link. |
| `onMentionPress({ id, text })` | Makes mentions pressable. |
| `onCommentPress({ id, resolved })` | Highlights text with a comment, and makes it pressable. Without it comments are not shown. |
| `onImagePress({ src, alt })` | Makes pictures pressable. A picture with a link opens its link. |
| `selectable` | Lets people select and copy text. |
| `maxFontSizeMultiplier` | The most the phone's text size setting may enlarge the text. |
| `imageComponent` | Draws the pictures, for example `Image` from `expo-image`. |
| `imageSource(src)` | The source for a picture. See below. |
| `renderers` | Your own component for a kind of content. See below. |
| `labels` | The words the viewer says itself, in your reader's language. |

## Theme

```tsx
<EditoraContent
  html={html}
  theme={{
    fontSize: 17,
    fontFamily: { regular: 'Inter-Regular', bold: 'Inter-Bold', italic: 'Inter-Italic', boldItalic: 'Inter-BoldItalic' },
    colors: { link: '#7c3aed', background: '#fafafa' },
  }}
/>
```

The viewer does not paint `colors.background`. Set it to the color of your screen: a text color that cannot be read on it is made lighter or darker.

`colors` applies to both light and dark. When they differ, pick them yourself with `useColorScheme()`.

## Videos, formulas and your own components

React Native has no video player and no formula renderer, so by default a video or an embedded player is a card that opens it, and a formula shows its source. A renderer draws them your way:

```tsx
<EditoraContent
  html={html}
  renderers={{
    media: (block, { children }) => (block.kind === 'video' ? <MyVideo uri={block.src} /> : children),
    formula: ({ formula, inline }) => <MyFormula source={formula} inline={inline} />,
  }}
/>
```

There are renderers for `media`, `code`, `formula`, `image`, `gallery` and `table`. Each gets the content and `{ theme, children }`, where `children` is what the viewer would draw. Define the functions outside your component, or with `useCallback`, so that the document is not drawn again each time.

## Pictures that need a token

Documents can hold pictures from any address, so send a token only to your own server:

```tsx
<EditoraContent
  html={html}
  imageSource={(uri) => (uri.startsWith('https://files.example.com/') ? { uri, headers: { Authorization: token } } : { uri })}
/>
```

## Reading without drawing

`parseContent` turns HTML into typed blocks, and `toPlainText` into text. Both also come from `@editora/react-native-viewer/text`, which does not load React or React Native, so a server can use them:

```ts
import { parseContent, toPlainText } from '@editora/react-native-viewer/text';
```

## Examples

### An article screen

Loads a post, and handles the wait and the failure:

```tsx
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Button, ScrollView, Text, View } from 'react-native';
import { EditoraContent } from '@editora/react-native-viewer';

export function ArticleScreen({ id }: { id: string }) {
  const [html, setHtml] = useState<string>();
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await fetch(`https://api.example.com/posts/${id}`);
      if (!response.ok) throw new Error(`Status ${response.status}`);
      setHtml((await response.json()).html);
    } catch {
      setFailed(true);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (failed) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', gap: 12 }}>
        <Text style={{ textAlign: 'center' }}>The article could not be loaded.</Text>
        <Button title="Try again" onPress={load} />
      </View>
    );
  }
  if (html === undefined) return <ActivityIndicator style={{ flex: 1 }} />;
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <EditoraContent html={html} baseUrl="https://example.com" selectable />
    </ScrollView>
  );
}
```

### A feed with a picture and a preview

`parseContent` finds the first picture, `toPlainText` makes the preview:

```tsx
import { useMemo } from 'react';
import { FlatList, Image, Pressable, Text, View } from 'react-native';
import { parseContent, toPlainText } from '@editora/react-native-viewer';

type Post = { id: string; title: string; html: string };

function Preview({ post, onOpen }: { post: Post; onOpen: (id: string) => void }) {
  const { cover, text } = useMemo(() => {
    const picture = parseContent(post.html).find((block) => block.type === 'image');
    return { cover: picture?.type === 'image' ? picture.src : undefined, text: toPlainText(post.html, { maxLength: 160 }) };
  }, [post.html]);
  return (
    <Pressable accessibilityRole="button" onPress={() => onOpen(post.id)} style={{ padding: 16, gap: 8 }}>
      {cover ? <Image source={{ uri: cover }} style={{ height: 180, borderRadius: 12 }} accessible={false} /> : null}
      <Text style={{ fontSize: 18, fontWeight: '600' }}>{post.title}</Text>
      <Text numberOfLines={3}>{text}</Text>
    </Pressable>
  );
}

export function Feed({ posts, onOpen }: { posts: Post[]; onOpen: (id: string) => void }) {
  return (
    <FlatList
      data={posts}
      keyExtractor={(post) => post.id}
      renderItem={({ item }) => <Preview post={item} onOpen={onOpen} />}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: '#e4e4e7' }} />}
    />
  );
}
```

### Links, mentions and comments

```tsx
import { ScrollView } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { EditoraContent } from '@editora/react-native-viewer';

type Props = { html: string; openPerson: (id: string) => void; openThread: (id: string) => void };

export function DocumentScreen({ html, openPerson, openThread }: Props) {
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <EditoraContent
        html={html}
        onLinkPress={(url) => { WebBrowser.openBrowserAsync(url); }} // stays in the app
        onMentionPress={({ id }) => openPerson(id)}
        onCommentPress={({ id }) => openThread(id)}
      />
    </ScrollView>
  );
}
```

`openBrowserAsync` takes web addresses only. If your documents have mail or phone links, send those to `Linking.openURL(url)`.

### In the colors of your app

```tsx
import { useColorScheme } from 'react-native';
import { EditoraContent } from '@editora/react-native-viewer';

const LIGHT = { fontSize: 17, colors: { background: '#ffffff', link: '#7c3aed' } };
const DARK = { fontSize: 17, colors: { background: '#18181b', link: '#c4b5fd' } };

export function Body({ html }: { html: string }) {
  const dark = useColorScheme() === 'dark';
  return <EditoraContent html={html} colorScheme={dark ? 'dark' : 'light'} theme={dark ? DARK : LIGHT} />;
}
```

### The first words, on a server

For a notification or a search index, in Node.js:

```ts
import { toPlainText } from '@editora/react-native-viewer/text';

export function notificationFor(post: { title: string; html: string }) {
  return { title: post.title, body: toPlainText(post.html, { maxLength: 120 }) };
}
```

## What to know

- Links open only when they are web, mail, phone or message links. Links to a place in the same document do nothing.
- Raised and lowered text uses the characters made for it (m², H₂O). Letters without one, as in 4th, are smaller but not raised.
- The viewer cannot show the text as it was before the suggestions, only marked or accepted.
- Page breaks are left out: a phone has no pages.
- To change a document, use the Editora editor.

## Goes well with

- [`@editora/react-native-markdown`](./markdown.md): Markdown and AI answers in the same look
- [`@editora/react-native-icons`](./icons.md): 504 icons
- [`@editora/react-native-documents`](./documents.md): Word, PDF and Markdown files, made and read on the phone
- [`@editora/react-native-ai-review`](./ai-review.md): AI edits people accept or reject one by one
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts

Each works by itself. None of them needs the others.

## Compared with other libraries

[react-native-render-html alternatives](../compare-libraries/react-native-render-html-alternatives.md): what else there is, and when another one is the better choice.
