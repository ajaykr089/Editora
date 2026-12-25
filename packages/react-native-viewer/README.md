# @editora/react-native-viewer

Shows what the [Editora](https://editorakit.dev/) editor saved in a React Native or Expo app, as native text and views. There is no WebView, and no editor in the bundle.

- Everything people write: headings, nested lists, checklists, quotes, tables with merged cells, pictures, galleries, code, formulas, mentions and footnotes
- Comments and suggestions (track changes), marked or accepted
- Light and dark, with the colors people chose kept readable in both
- Right-to-left text, the phone's text size, screen readers
- Scripts are never run, and links and pictures are limited to safe addresses
- No dependencies besides React and React Native

It reads HTML, so it also shows documents from other editors. It is not a browser: style sheets and page layouts are left out.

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

## What to know

- Links open only when they are web, mail, phone or message links. Links to a place in the same document do nothing.
- Raised and lowered text uses the characters made for it (m², H₂O). Letters without one, as in 4th, are smaller but not raised.
- The viewer cannot show the text as it was before the suggestions, only marked or accepted.
- Page breaks are left out: a phone has no pages.
- To change a document, use the Editora editor.

## License

MIT
