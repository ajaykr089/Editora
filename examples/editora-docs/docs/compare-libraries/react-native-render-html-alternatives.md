---
title: "react-native-render-html is deprecated: what to use (2026)"
sidebar_label: react-native-render-html alternatives
sidebar_position: 2
description: "react-native-render-html is archived and deprecated. Its official successor and the alternatives for showing HTML in React Native, compared."
keywords: [react-native-render-html alternative, react-native-render-html deprecated, react native render html, native-html render, react native html viewer, expo render html, react-native-htmlview, display html react native]
---

# react-native-render-html is deprecated: what to use

`react-native-render-html` still gets 607,000 downloads a week, but its last release was in January 2022, its repository is archived, and npm says: "This package has been replaced with @native-html/render".

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **You use it today and it works**: move to [`@native-html/render`](#native-htmlrender). It is the official successor and keeps the same API.
- **The HTML comes from a rich text editor** (Tiptap, TinyMCE, CKEditor, Quill, Editora): try [`@editora/react-native-viewer`](#editora-viewer), which is made for exactly that.
- **The HTML is a whole web page** with its own CSS and scripts: use `react-native-webview`. No native renderer will look right.

## At a glance

| | @native-html/render | Editora viewer | react-native-htmlview | WebView |
| --- | --- | --- | --- | --- |
| Version, released | 1.0.4, October 2026 | 0.2.1, December 2026 | 0.17.0, November 2023 | 17.2.0, December 2026 |
| Downloads a week | 107,000 | 889 | 41,000 | 9.4 million |
| License | MIT | MIT | ISC | MIT |
| Draws with | Native views | Native views | Native text | The browser engine |
| Runs in Expo Go | Yes | Yes | Yes | Yes |
| Dependencies | 9 | None | 3 | None in JavaScript |
| Tables | With an extra package | Built in, with merged cells | Not in its README | Yes |
| Checklists, comments, suggestions | Your own renderers | Built in | No | Your own CSS |
| Inline CSS | Many properties | Text styles from editors | Your own style sheet | Everything |
| Your own components per tag | Yes, the most flexible | For code, pictures, tables, media and formulas | `renderNode` | No |
| Long documents | You split them | A list that draws what is near | You split them | Yes |

## @native-html/render

[@native-html/render](https://github.com/native-html/render) continues the old package with Software Mansion's support. Its README calls the move plug-and-play:

```bash
npm uninstall react-native-render-html
npm install @native-html/render
```

Then change the import from `react-native-render-html` to `@native-html/render`.

**Better at**: control. You can replace how any tag is drawn, add your own tags and hook into the parser. It knows more CSS than the others here.

**Worse at**: what editors write. Tables need another package, and checklists, footnotes or tracked changes are yours to build.

## Editora viewer

[`@editora/react-native-viewer`](../react-native/viewer.md) shows saved rich text: headings, nested lists, checklists, quotes, tables with merged cells, galleries, code, formulas, mentions, footnotes, comments and tracked changes.

```tsx
import { EditoraContent } from '@editora/react-native-viewer';

<ScrollView contentContainerStyle={{ padding: 16 }}>
  <EditoraContent html={post.html} />
</ScrollView>
```

**Better at**: working at once. There is nothing to configure for dark mode, text size, right-to-left text and screen readers. Colors people chose stay readable in the dark. Scripts never run, and links are limited to safe addresses. `EditoraContentList` draws only what is near the screen.

**Worse at**: anything that is not text content. Style sheets and page layouts are left out on purpose. It is new and has few users, while `@native-html/render` builds on years of use.

## react-native-htmlview

[react-native-htmlview](https://github.com/jsdf/react-native-htmlview) turns simple HTML into native text with a style sheet per tag. The last release was in November 2023. It is enough for a paragraph with links, not for tables or articles.

## WebView

`react-native-webview` shows everything, because it is a browser. The costs: it is slow to start in a list, its height must be measured, and HTML from other people can run scripts unless you turn them off. Set `originWhitelist`, turn JavaScript off if you can, and clean the HTML on your server.

## Moving from react-native-render-html to Editora's viewer

| react-native-render-html | Editora viewer |
| --- | --- |
| `source={{ html }}` | `html={html}` |
| `contentWidth={width}` | Not needed |
| `source={{ baseUrl }}` | `baseUrl` |
| `tagsStyles`, `baseStyle` | `theme` |
| `renderersProps={{ a: { onPress } }}` | `onLinkPress` |
| `renderers={{ img, … }}` | `renderers` for pictures, code, tables, media and formulas |

If you have custom renderers for tags of your own, choose `@native-html/render` instead.

## Related

- [React Native rich text editors compared](./react-native-rich-text-editors.md)
- [Markdown libraries for React Native](./react-native-markdown-libraries.md)

## Sources

- npm: [react-native-render-html](https://www.npmjs.com/package/react-native-render-html), [@native-html/render](https://www.npmjs.com/package/@native-html/render), [@editora/react-native-viewer](https://www.npmjs.com/package/@editora/react-native-viewer), [react-native-htmlview](https://www.npmjs.com/package/react-native-htmlview)
- GitHub: [meliorence/react-native-render-html](https://github.com/meliorence/react-native-render-html) (archived), [native-html/render](https://github.com/native-html/render)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
