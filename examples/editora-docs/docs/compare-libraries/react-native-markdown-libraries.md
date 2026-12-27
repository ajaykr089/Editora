---
title: "React Native Markdown libraries compared (2026)"
sidebar_label: React Native Markdown libraries
sidebar_position: 3
description: "react-native-markdown-display had its last release in 2023. Maintained Markdown renderers compared: streaming AI answers, Expo Go, tables, math."
keywords: [react native markdown, react-native-markdown-display alternative, expo markdown, react native streaming markdown, react native markdown ai chat, react-native-marked, react native enriched markdown, streamdown react native]
---

# React Native Markdown libraries compared

`react-native-markdown-display` is still the most downloaded (1.1 million a week), but its last release was in December 2023. Since then Markdown in apps changed: most of it now comes from AI models, a few words at a time, which older libraries were not made for.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **AI answers, in Expo Go or without native code**: [`@editora/react-native-markdown`](#editora).
- **AI answers, and the smoothest result matters more than setup**: [`react-native-streamdown`](#streamdown-and-enriched-markdown), which works off the JavaScript thread.
- **Very long documents**: [`react-native-nitro-markdown`](#nitro-markdown), which parses in C++.
- **Keep your markdown-display code**: [the `@ronradtke` fork](#forks-of-markdown-display).

## At a glance

| | Editora | Streamdown | Enriched Markdown | Nitro Markdown | react-native-marked | markdown-display |
| --- | --- | --- | --- | --- | --- | --- |
| Version | 0.2.0 | 0.3.0 | 1.2.0 | 0.18.2 | 8.4.0 | 7.0.2 |
| Released | December 2026 | September 2026 | November 2026 | December 2026 | December 2026 | December 2023 |
| Downloads a week | 297 | 153,000 | 998,000 | 84,000 | 305,000 | 1.1 million |
| Runs in Expo Go | Yes | No | No | No | Yes | Yes |
| Made for streaming | Yes | Yes | Through Streamdown | Yes | Not in its README | No |
| Half-written marks are hidden | Yes | Yes | Through Streamdown | See its docs | Not in its README | No |
| Tables | Yes | Yes | Yes | Yes | Yes | Yes |
| Math | Shown as text, or your own component | LaTeX, drawn | LaTeX, drawn | LaTeX, optional | Not in its README | With a plugin |
| Code colors | Built in | See its docs | See its docs | Built in | Your own component | Your own rule |
| Markdown **input** | No | No | Yes | No | No | No |

All six are MIT.

## Editora

[`@editora/react-native-markdown`](../react-native/markdown.md) reads Markdown with its own parser and draws native text. While text is coming in, tell it so:

```tsx
import { Markdown } from '@editora/react-native-markdown';

<Markdown text={message.text} streaming={message.isWriting} cursor />
```

**Better at**: streaming without setup. `**bold` is bold before its end arrives, half a link does not flash by as symbols, and only the end of the text is read again. There is no native code, no Babel setting and one dependency. You decide which pictures may load, which matters when a model writes the addresses.

**Worse at**: raw speed on huge documents, because it parses in JavaScript. Formulas are not typeset unless you bring a component. It is new and has few users.

## Streamdown and Enriched Markdown

[react-native-enriched-markdown](https://github.com/software-mansion/enriched-markdown) by Software Mansion renders Markdown as fully native text and also has a Markdown **input**. [react-native-streamdown](https://github.com/software-mansion-labs/react-native-streamdown) adds streaming on top, in a worklet thread.

**Better at**: smoothness under load, drawn LaTeX, native text selection, and features such as spoilers and link menus.

**Worse at**: setup. Both need the New Architecture and a development build, and Streamdown needs the Bundle Mode of `react-native-worklets` with changes to your Babel configuration.

## Nitro Markdown

[react-native-nitro-markdown](https://github.com/JoaoPauloCMarra/react-native-nitro-markdown) parses in C++ through Nitro Modules and draws React Native components. It has virtualization, streaming and a syntax tree without UI. Its README says plainly that Expo Go cannot load it.

## react-native-marked

[react-native-marked](https://github.com/gmsgowtham/react-native-marked) builds on the `marked` parser and draws into a `FlatList`. It is a good choice for articles and help pages in Expo Go. HTML inside Markdown is shown as plain text.

## Forks of markdown-display

[@ronradtke/react-native-markdown-display](https://github.com/RonRadtke/react-native-markdown-display) (9.0.3, June 2026) keeps the original alive with newer dependencies. It is the shortest way off the unmaintained package if you wrote many custom rules.

## Moving from react-native-markdown-display to Editora

| markdown-display | Editora |
| --- | --- |
| `<Markdown>{text}</Markdown>` | `<Markdown text={text} />` |
| `style={{ body, heading1, … }}` | `theme` |
| `rules` | `renderers` for code, tables, pictures and formulas |
| `onLinkPress` returns `true` or `false` | `onLinkPress(url)` is called instead of opening |
| Images load from anywhere | `allowImage(src)` decides |

## Related

- [Chat UI for React Native](./react-native-chat-ui-libraries.md): the message box and list around the answers
- [Rendering HTML in React Native](./react-native-render-html-alternatives.md)

## Sources

- npm: [react-native-markdown-display](https://www.npmjs.com/package/react-native-markdown-display), [react-native-streamdown](https://www.npmjs.com/package/react-native-streamdown), [react-native-enriched-markdown](https://www.npmjs.com/package/react-native-enriched-markdown), [react-native-nitro-markdown](https://www.npmjs.com/package/react-native-nitro-markdown), [react-native-marked](https://www.npmjs.com/package/react-native-marked), [@editora/react-native-markdown](https://www.npmjs.com/package/@editora/react-native-markdown)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
