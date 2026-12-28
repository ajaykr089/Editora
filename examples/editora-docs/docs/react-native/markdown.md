---
title: React Native Markdown with streaming for AI
sidebar_label: Markdown
sidebar_position: 5
description: "Show Markdown and AI answers in React Native and Expo as native text while they stream in: tables, code with a copy button, checklists, dark mode, no WebView."
keywords: [react native markdown, streaming markdown, ai chat react native, expo markdown, llm answer]
---

# React Native Markdown with streaming for AI

**Package:** `@editora/react-native-markdown`

Shows Markdown in a React Native or Expo app as native text and views, also while an AI is still writing it. There is no WebView.

- **Made for answers that stream in.** `**bold` shows as bold before its end arrives, and half a link, table or formula does not flash by as symbols
- **Stays quick.** Only the end of the text is read and drawn again; what is finished is left alone
- Headings, nested lists, checklists, tables, quotes, footnotes, formulas and pictures (CommonMark and GitHub's additions)
- Code with colors for the common languages, its name and a copy button
- Light and dark, right-to-left text, the phone's text size, screen readers
- Links are limited to safe addresses, and you decide which pictures may load

![An AI answer with a list, a table and code with a copy button: light on an iPhone, dark on an Android phone](/img/react-native/markdown.webp)

## Install

```bash
npm install @editora/react-native-markdown
```

It needs React 18 or later and React Native 0.76 or later. There is nothing to link and no native code to build. It draws with [`@editora/react-native-viewer`](./viewer.md), which npm installs with it.

## Use

```tsx
import { Markdown } from '@editora/react-native-markdown';

<Markdown text={message.text} />
```

While the text is being written, say so. Give it the whole text so far each time, not only the new part:

```tsx
<Markdown text={message.text} streaming={!message.done} cursor />
```

`Markdown` does not scroll by itself: put it in a `ScrollView` or in a message of your list. For one long document use `MarkdownList`, which scrolls and draws only what is near the screen.

## Props

| Prop | What it does |
| --- | --- |
| `text` | The whole Markdown text so far. |
| `streaming` | More text is coming. Half-written marks are finished or left out until the rest is there. |
| `cursor` | Shown after the last word while `streaming`: `true` for `▍`, or characters of your own. Not inside code and tables. |
| `onCopyCode(code, language)` | Puts a copy button on code. See below. |
| `allowImage(src)` | Which pictures may load. One that may not is shown as a link. See below. |
| `baseUrl` | The address that links and pictures such as `/files/cat.png` belong to. Without it they are left out. |
| `math` | Reads `$x$`, `$$x$$`, `\(x\)` and `\[x\]` as formulas. Default `true`. |
| `breaks` | Shows every new line in the text as a new line. Default `false`, as the standard says. |
| `highlightCode` | Colors code. Default `true`. |
| `codeColors` | Your own colors for code: `comment`, `string`, `number`, `keyword`, `function`, `type`, `property`, `tag`, `inserted`, `deleted`. |
| `colorScheme` | `auto` (default), `light` or `dark`. |
| `theme` | Text size, fonts, spacing and colors, as in [the viewer](./viewer.md#theme). |
| `onLinkPress(url)` | Called instead of opening the link. |
| `onImagePress({ src, alt })` | Makes pictures pressable. |
| `selectable` | Lets people select and copy text. |
| `maxFontSizeMultiplier` | The most the phone's text size setting may enlarge the text. |
| `imageComponent`, `imageSource(src)` | Draws the pictures, for example with `Image` from `expo-image`, and gives their source. |
| `renderers` | Your own component for `code`, `formula`, `image`, `table`, `gallery` or `media`. |
| `labels` | The words the package says itself: `copy`, `copied`, `checked`, `unchecked` and those of the viewer. |

`MarkdownList` also takes `listProps`, for its `FlatList`.

## Pictures in AI answers

A picture is loaded as soon as it is shown. Someone who gets their own words into what your AI reads can make it answer with a picture whose address holds the reader's data, and loading it sends that data away. If your AI reads mail, web pages or files, allow only addresses you know:

```tsx
<Markdown text={text} allowImage={(src) => src.startsWith('https://files.example.com/')} />
```

## Examples

### A chat with an answer that streams in

```tsx
import { memo } from 'react';
import { FlatList, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Markdown } from '@editora/react-native-markdown';

type Message = { id: string; role: 'user' | 'assistant'; text: string; done: boolean };

const copy = (code: string) => { Clipboard.setStringAsync(code); };

const Bubble = memo(function Bubble({ message }: { message: Message }) {
  if (message.role === 'user') {
    return (
      <View style={{ alignSelf: 'flex-end', maxWidth: '85%', padding: 12, borderRadius: 16, backgroundColor: '#e8f0ff' }}>
        <Text style={{ fontSize: 16 }}>{message.text}</Text>
      </View>
    );
  }
  return <Markdown text={message.text} streaming={!message.done} cursor onCopyCode={copy} colorScheme="light" />;
});

/** `messages` has the newest first, which keeps the end of the answer in view. */
export function Chat({ messages }: { messages: Message[] }) {
  return (
    <FlatList
      inverted
      data={messages}
      keyExtractor={(message) => message.id}
      renderItem={({ item }) => <Bubble message={item} />}
      contentContainerStyle={{ padding: 16, gap: 20 }}
    />
  );
}
```

### Reading the stream

Models send many small parts a second. Put them together, and update the screen about twenty times a second:

```tsx
import { useEffect, useState } from 'react';

/** `open` starts the answer: any function that gives the parts of the text as they come. */
export function useAnswer(open: (signal: AbortSignal) => AsyncIterable<string>) {
  const [answer, setAnswer] = useState({ text: '', done: false });

  useEffect(() => {
    const controller = new AbortController();
    let text = '';
    let done = false;
    const timer = setInterval(() => setAnswer((shown) => (shown.text === text ? shown : { text, done })), 50);
    (async () => {
      try {
        for await (const part of open(controller.signal)) text += part;
      } catch {
        if (controller.signal.aborted) return;
        text += '\n\n*The answer was cut off.*';
      }
      done = true;
      clearInterval(timer);
      setAnswer({ text, done });
    })();
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [open]);

  return answer; // { text, done } for <Markdown text={text} streaming={!done} />
}
```

Keep the key of your AI service on your server, and let the app talk to that: a key inside an app can be read by anyone who has the app.

### Formulas drawn as formulas

By default a formula shows its source. Draw it with the component your app uses:

```tsx
import type { ContentRenderers } from '@editora/react-native-markdown';

// Outside your component, so that it stays the same function.
const renderers: ContentRenderers = {
  formula: ({ formula, inline }) => <MyFormula source={formula} inline={inline} />,
};

<Markdown text={text} renderers={renderers} />
```

A formula is left out while it is being written, so your component never gets half of one.

### The first words, for a list of chats

```tsx
import { markdownToText } from '@editora/react-native-markdown';

<Text numberOfLines={2}>{markdownToText(chat.lastAnswer, { maxLength: 120 })}</Text>
```

On a server, import it from `@editora/react-native-markdown/parser`, which does not load React or React Native. `parseMarkdown` from there gives the text as typed blocks, and `MarkdownReader` reads text that grows.

## What to know

- Pictures stand on their own: one in the middle of a sentence divides it.
- HTML in the text is read where it adds something, such as `<br>`, `<sub>` and tables. Scripts are never run, and an unknown tag is shown as text.
- One tilde, as in "~5 minutes", is a tilde. Two strike text through.
- Colors for code go by words, not by grammar. Code longer than 40,000 characters has none.
- Selecting text goes up to the end of a paragraph, and in code up to 30 lines. That is why code has a copy button.

## Goes well with

- [`@editora/react-native-viewer`](./viewer.md): shows what the Editora editor saved, in the same look
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts
- [`@editora/react-native-ai-review`](./ai-review.md): AI edits people accept or reject one by one
- [`@editora/react-native-icons`](./icons.md): 504 icons

## Compared with other libraries

[React Native Markdown libraries compared](../compare-libraries/react-native-markdown-libraries.md): what else there is, and when another one is the better choice.
