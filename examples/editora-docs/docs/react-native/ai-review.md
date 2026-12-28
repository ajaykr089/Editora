---
title: AI text suggestions for React Native
sidebar_label: AI review
sidebar_position: 5
description: "Let people improve text with AI in a React Native or Expo app and accept or reject each change: a ready screen, streaming, and your own server or model."
keywords: [react native ai, ai writing, track changes, llm, ollama, openai, expo]
---

# AI text suggestions for React Native

**Package:** `@editora/react-native-ai-review`

Lets people edit text with AI in a React Native or Expo app, and decide on every change themselves.

- **A finished screen:** choose what to do, watch the model write, accept or reject each change, apply
- **Only the words that change:** the new text is compared with the old one word by word
- **Formatting too, when it is asked for:** bold, italic, headings, lists and quotes, each a change to accept or reject
- **HTML in, HTML out.** Accepted changes are cut into your HTML. Formatting, links and pictures around them stay exactly as they were
- **Your model:** through your own server, or any service that speaks the OpenAI chat API
- Streaming, dark mode, right-to-left text, screen readers, and every word can be translated
- Nothing to link, and no dependencies besides React and React Native

It works with the [Editora](https://editorakit.dev/) editor and with any other that gives you HTML.

![Choosing what to change, reviewing the changes, and the note after applying them](/img/react-native/ai-review.webp)

## Install

```bash
npm install @editora/react-native-ai-review
```

It needs React 18 or later and React Native 0.76 or later.

## Use

```tsx
import { AIReviewModal, createServerProvider } from '@editora/react-native-ai-review';

const provider = createServerProvider({
  url: 'https://api.example.com/ai-review',
  headers: { Authorization: `Bearer ${session}` }, // who is signed in to your app
});

<AIReviewModal
  visible={open}
  html={html}
  provider={provider}
  notice="Your text is sent to Example AI."
  onApply={(next) => { setHtml(next); setOpen(false); }}
  onClose={() => setOpen(false)}
/>
```

The person chooses an action, or types their own, and which paragraphs to change. Nothing is sent before that.

`AIReviewPanel` is the same without the modal, for a screen of your own.

With the Editora editor, ask it for the text first and give the result back:

```tsx
const html = await editor.getHTML();
// ...and in onApply:
editor.setHTML(next);
```

`setHTML` loads a document afresh, so the editor's own Undo does not go back to the text before the review. Keep that text, and offer the way back yourself until the person types again:

```tsx
const [before, setBefore] = useState<string>();

// in onApply:
setBefore(html);
editor.setHTML(next);

// next to the editor, whose onChange calls setBefore(undefined):
{before !== undefined && <Button title="Undo AI changes" onPress={() => { editor.setHTML(before); setBefore(undefined); }} />}
```

In a document that several people write in at the same time, the editor refuses `setHTML`, so a review cannot be applied there.

## Your server

**Do not put the key of an AI service in an app that you publish.** Anyone who has the app can read it and use it at your cost. Keep it on a server. [`@editora/ai-review`](../content-tools/ai-review.md) has one ready:

```ts
import { createAIReviewHandler, ollamaCloudProvider } from '@editora/ai-review/server';

export const POST = createAIReviewHandler({
  providers: { ollama: ollamaCloudProvider(process.env.OLLAMA_API_KEY) },
  authorize: (request) => isSignedIn(request), // yours
});
```

Other ways to reach a model:

| | |
| --- | --- |
| `createOpenAIProvider({ baseUrl, model, apiKey })` | A service that speaks the OpenAI chat API, with a key the user typed in. |
| `createOllamaProvider({ baseUrl, model })` | Ollama on a computer in the same network, to try things out. A phone does not know that computer as `localhost`. |
| your own | An object with `id` and `stream({ system, prompt, signal, onComplete })`, which gives the answer piece by piece. Call `onComplete()` at the end when the service said that the answer is complete. |

A provider made with `@editora/ai-review` itself has the same shape, but its requests need a `fetch` that streams, and React Native's does not. The ones here bring their own. `streamingFetch` is exported for a provider of yours.

Tell people which company reads their text, with `notice`. Apple and Google ask for it, and Apple wants consent before personal data goes to an AI service of someone else.

## Props

| Prop | |
| --- | --- |
| `html` | The text to change. |
| `provider` | Where the model is. |
| `onApply(html, { accepted })` | **Apply** was pressed. |
| `onClose()` | The person left without changing anything. When changes were accepted, they are asked first. |
| `instruction` | Starts with this at once, on the whole text, without the first page. |
| `presets` | `[{ id, label, instruction, formatting }]`: the actions offered. `DEFAULT_PRESETS` has the ones shown without it. |
| `formatting` | Whether the model may change formatting. By default it may for what the person types, and for presets with `formatting: true`, such as **Headings & lists**. `false`: never. `true`: always. |
| `customInstruction` | `false` leaves out the field for an instruction of one's own. |
| `notice` | Shown before anything is sent. |
| `context` | Text the model may read but not change, such as the message that is answered. |
| `guidelines` | More rules for the model, such as your house style. |
| `model`, `temperature`, `maxTokens` | Passed to the provider. |
| `requestLength` | How many characters go in one request (6000). A longer text takes several, one after the other. |
| `timeout` | How many seconds to wait for the model to go on (60). |
| `labels` | The words on the screen, in your user's language. |
| `colorScheme`, `colors` | `auto`, `light` or `dark`, and colors of your own. |
| `insets` | `{ top, bottom }`: room for the bars of the phone, from `useSafeAreaInsets()` of `react-native-safe-area-context`. |
| `onError(error)` | What went wrong, with a `code`: `offline`, `denied`, `busy`, `too-long`, `timeout`, `empty` or `failed`. The person sees a short message and can try again. |

## A screen of your own

```tsx
import { useAIReview } from '@editora/react-native-ai-review';

const { review, snapshot, start, close } = useAIReview();

start({ html, provider, instruction: 'Make it shorter.' });
snapshot.paragraphs; // the text in pieces: same, deleted, inserted
snapshot.changes; // [{ id, type, deleted, inserted, decision }]
review.accept(id); // or reject(id), reset(id), acceptAll(), rejectAll(), stop(), retry()
review.toHTML(); // with the accepted changes
```

With `formatting: true` in `start`, a change can also be `bold` or `italic`, a `block` that becomes a heading, list item or quote, an `add` of a new one, or a `split` of a paragraph into several. In `snapshot.paragraphs`, `turns`, `before` and `after` say where they show. Without it, every change is a `text`.

`AIReviewSession` does the same without React. It also comes from `@editora/react-native-ai-review/core`, which does not load React Native.

## Examples

### A note with an AI button

A whole screen, with a way back after the changes:

```tsx
import { useState } from 'react';
import { Button, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AIReviewModal, createServerProvider } from '@editora/react-native-ai-review';
import { EditoraContent } from '@editora/react-native-viewer'; // or your editor

const provider = createServerProvider({ url: 'https://api.example.com/ai-review' });

export function NoteScreen({ saved }: { saved: string }) {
  const [html, setHtml] = useState(saved);
  const [before, setBefore] = useState<string>();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <EditoraContent html={html} />
      </ScrollView>
      <Button title="Improve with AI" onPress={() => setOpen(true)} />
      {before !== undefined && <Button title="Undo AI changes" onPress={() => { setHtml(before); setBefore(undefined); }} />}
      <AIReviewModal
        visible={open}
        html={html}
        provider={provider}
        insets={useSafeAreaInsets()}
        notice="Your text is sent to Example AI."
        onApply={(next) => { setBefore(html); setHtml(next); setOpen(false); }}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}
```

### One tap: fix the spelling

With `instruction`, the review starts at once, without the page of choices:

```tsx
import { AIReviewModal, type AIProvider } from '@editora/react-native-ai-review';

type Props = { html: string; provider: AIProvider; visible: boolean; onDone: (html?: string) => void };

export function SpellingReview({ html, provider, visible, onDone }: Props) {
  return (
    <AIReviewModal
      visible={visible}
      html={html}
      provider={provider}
      instruction="Fix spelling, grammar and punctuation. Change nothing else."
      formatting={false}
      onApply={(next) => onDone(next)}
      onClose={() => onDone()}
    />
  );
}
```

The text is sent as soon as this opens, so tell people before they press your button.

### Your own actions and house style

```tsx
import { AIReviewModal, DEFAULT_PRESETS, type AIProvider, type Preset } from '@editora/react-native-ai-review';

const PRESETS: Preset[] = [
  ...DEFAULT_PRESETS,
  { id: 'support', label: 'Reply to a customer', instruction: 'Make this a warm and clear answer to a customer. Keep every fact.' },
  { id: 'steps', label: 'As steps', instruction: 'Turn this into numbered steps.', formatting: true },
];

type Props = { html: string; question: string; provider: AIProvider; visible: boolean; onApply: (html: string) => void; onClose: () => void };

export function ReplyReview({ question, ...props }: Props) {
  return (
    <AIReviewModal
      {...props}
      presets={PRESETS}
      guidelines="Write British English. Say “we”, never “I”. Do not promise dates."
      context={question} // the model reads it, but does not change it
    />
  );
}
```

### Try it with Ollama on your computer

No key and no server. Start Ollama so that your network can reach it, and use the address of your computer:

```bash
OLLAMA_HOST=0.0.0.0 ollama serve
```

```tsx
import { createOllamaProvider } from '@editora/react-native-ai-review';

export const provider = createOllamaProvider({ baseUrl: 'http://192.168.1.20:11434', model: 'llama3.1' });
```

This is for development: everyone in your network can use the model then, and the connection is not encrypted.

### Your own list of changes

```tsx
import { useEffect } from 'react';
import { Button, ScrollView, Text, View } from 'react-native';
import { useAIReview, type AIProvider } from '@editora/react-native-ai-review';

export function ChangeList({ html, provider, onDone }: { html: string; provider: AIProvider; onDone: (html: string) => void }) {
  const { review, snapshot, start } = useAIReview();
  useEffect(() => { start({ html, provider, instruction: 'Make it shorter.' }); }, [html, provider, start]);

  if (!review || !snapshot) return null;
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      {snapshot.status === 'writing' ? <Text>Writing…</Text> : null}
      {snapshot.error ? <Button title="Try again" onPress={() => review.retry()} /> : null}
      {snapshot.changes.filter((change) => change.decision === 'pending').map((change) => (
        <View key={change.id} style={{ gap: 4 }}>
          <Text><Text style={{ textDecorationLine: 'line-through' }}>{change.deleted}</Text> {change.inserted}</Text>
          <Button title="Accept" onPress={() => review.accept(change.id)} />
          <Button title="Reject" onPress={() => review.reject(change.id)} />
        </View>
      ))}
      <Button title="Done" disabled={snapshot.status === 'writing'} onPress={() => onDone(review.toHTML())} />
    </ScrollView>
  );
}
```

## What to know

- With formatting, the model can change bold, italic, headings, bulleted and numbered lists and quotes. It cannot make links, tables or colors. In table cells, checklists and nested list items it changes words, bold and italic only. HTML in its answer is written as text.
- Models differ in how well they keep to the marks for formatting. Try yours with your own kind of text.
- Code blocks are left out. Mentions, formulas, footnote numbers and files are kept: a change that would alter one is not offered, and the screen says so.
- Without formatting, new text looks like the text it replaces, and a paragraph the model adds becomes a new line in the one before it.
- Text that is already suggested for deletion (track changes) is not sent. Accepted AI changes are part of the text, not suggestions of the editor.
- An answer that breaks off is an error, and the paragraphs that were finished stay. Your server says when an answer is complete from `@editora/ai-review` 0.4.0 on. With an older one, a loss exactly at the end of a sentence cannot be noticed.
- If the app goes to the background while the model writes, the phone may end the request. What was finished stays, and **Try again** does the rest.

## Goes well with

- [`@editora/react-native-icons`](./icons.md): 504 icons
- [`@editora/react-native-viewer`](./viewer.md): shows what the editor saved, as native text
- [`@editora/react-native-documents`](./documents.md): Word, PDF and Markdown files, made and read on the phone
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts

Each works by itself. None of them needs the others.
