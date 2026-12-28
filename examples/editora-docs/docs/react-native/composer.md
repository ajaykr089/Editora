---
title: React Native chat input and message box
sidebar_label: Chat composer
sidebar_position: 6
description: "A chat message box for React Native and Expo: mentions, commands, file uploads with progress, voice notes, drafts for each conversation and a stop button for AI."
keywords: [react native chat input, message composer, mentions, voice notes, expo chat, ai chat]
---

# React Native chat input and message box

**Package:** `@editora/react-native-composer`

The message box of a chat, for React Native and Expo. It grows with the text, finds people and commands, uploads files, records voice notes, keeps drafts, and has a stop button for AI answers.

It has no other dependencies and no native code, so it runs in Expo Go.

- **Nothing is lost.** A message that could not be sent comes back, with its files. Drafts are kept for each conversation.
- **Made for AI chats.** Send turns into Stop while an answer is written, and the next message can be typed already.
- **Mentions and commands.** `@`, `#`, `/` or any other sign opens a list from your own search. You get ids, not only names.
- **Files with progress.** Try again, remove, and limits for number and size.
- **Voice.** A recording is attached, or turned into text.
- **Your own libraries.** Pickers, recorder, upload and storage are small functions that you write, with the packages you already use.
- **For everyone.** Screen reader labels, large text, dark mode, right-to-left text, and colors that can be read for any brand.

![The chat message box: a list of people after @ on an iPhone, and a photo and a file being uploaded on an Android phone](/img/react-native/composer.webp)

## Install

```bash
npm install @editora/react-native-composer
```

It needs React Native 0.76 or later and React 18 or later.

## Start

```tsx
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text } from 'react-native';
import { Composer } from '@editora/react-native-composer';

export default function Chat() {
  const [messages, setMessages] = useState<string[]>([]);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <FlatList style={{ flex: 1 }} data={messages} renderItem={({ item }) => <Text style={{ padding: 12 }}>{item}</Text>} keyboardShouldPersistTaps="handled" />
      <Composer onSend={({ text }) => setMessages((all) => [...all, text])} />
    </KeyboardAvoidingView>
  );
}
```

With a header above the chat, give `KeyboardAvoidingView` its height as `keyboardVerticalOffset`. For the home indicator, pass `bottomInset={useSafeAreaInsets().bottom}`.

## Sending

`onSend` gets `{ text, mentions, attachments }`. The box is empty at once. When `onSend` rejects or gives `false`, the message comes back in front of what was written since, with a note that it was not sent.

For an AI chat, resolve when your server **has the message**, not when the answer is complete. Otherwise an answer that breaks off puts a message back that was sent.

```tsx
<Composer
  onSend={async ({ text }) => {
    await saveMessage(text);
    void streamAnswer(text);
  }}
  busy={answering}
  onStop={stopAnswer}
/>
```

[`@editora/react-native-markdown`](./markdown.md) shows the answer while it is written.

## Mentions and commands

```tsx
<Composer
  onSend={send}
  suggestions={[
    { trigger: '@', search: (query) => findPeople(query) },
    {
      trigger: '/',
      onlyAtStart: true,
      search: (query) =>
        [
          { id: 'sum', label: 'summarize', description: 'Shorten a text', insert: 'Summarize this: ' },
          { id: 'clear', label: 'clear', description: 'Start again', onPick: startAgain },
        ].filter(({ label }) => label.startsWith(query)),
    },
  ]}
/>
```

A suggestion is `{ id, label, description?, image?, icon?, data? }`. Choosing it writes a mention. With `insert` it writes that text, and with `onPick` it only runs your function.

`search` may return a list or a promise. It is asked after a short pause, and answers that come too late are dropped. The query ends at a space, so let `search` match any part of a name.

Each mention says where it is: `{ id, label, trigger, start, end, data }`. To write them the way your server wants:

```ts
import { writeMentions } from '@editora/react-native-composer';

const body = writeMentions(message, ({ id }) => `<@${id}>`); // "Hi <@7> …"
```

A mention that is edited becomes ordinary text.

## Files

```tsx
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

const photo = async () => {
  const { assets } = await ImagePicker.launchImageLibraryAsync({ allowsMultipleSelection: true });
  return assets?.map(({ uri, fileName, mimeType, fileSize }) => ({ uri, name: fileName ?? undefined, type: mimeType, size: fileSize }));
};
const document = async () => {
  const { assets } = await DocumentPicker.getDocumentAsync();
  return assets?.map(({ uri, name, mimeType, size }) => ({ uri, name, type: mimeType, size }));
};

<Composer
  onSend={send}
  attach={[{ label: 'Photo', pick: photo }, { label: 'File', pick: document }]}
  upload={(file, { signal, onProgress }) => uploadToServer(file, signal, onProgress)}
  maxFiles={5}
  maxFileSize={20_000_000}
/>
```

What `upload` returns comes back as `attachments[n].uploaded`. Send waits until every file is uploaded, and for a file that failed the person can try again or remove it. `signal` is aborted when a file is removed. Without `upload`, you get the files as they were picked.

`maxFileSize` only works when the picker says how large a file is, so check it on your server too.

## Voice

Three functions connect your recording library, here `expo-audio`:

```tsx
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';

function MessageBox() {
  const audio = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  return (
    <Composer
      onSend={send}
      recorder={{
        start: async () => {
          const { granted } = await AudioModule.requestRecordingPermissionsAsync();
          if (!granted) throw new Error('No microphone');
          await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
          await audio.prepareToRecordAsync();
          audio.record();
        },
        stop: async () => {
          await audio.stop();
          return audio.uri ? { uri: audio.uri, type: 'audio/mp4' } : null;
        },
        cancel: () => audio.stop(),
      }}
    />
  );
}
```

With `transcribe={(file) => speechToText(file)}` the words are written into the box and the recording is not attached. Closing the screen stops the microphone.

## Drafts

```tsx
import AsyncStorage from '@react-native-async-storage/async-storage';

<Composer onSend={send} drafts={{ storage: AsyncStorage, key: `chat-${chatId}` }} />
```

The draft is saved while typing, when the app goes to the background and when the screen closes, and it is removed when the message is sent. A new `key` changes to another conversation. Text and mentions are kept, files are not: a recording that is running is discarded, and a file that is still being picked is not added to the other conversation. The draft is stored as plain text, so for private messages use a storage that encrypts.

## Editing, replying, formatting

```tsx
const box = useRef<ComposerRef>(null);

<Composer
  ref={box}
  onSend={send}
  replyTo={{ title: 'Ana Silva', text: 'Shall we meet at four?', onCancel: stopReplying }}
  formatting
  tools={<ModelPicker />}
/>
```

`replyTo` shows what the message belongs to. It is also right for editing: `box.current.setContent(oldText)` and a title such as "Edit message". `formatting` adds buttons that write Markdown, all of them or a list such as `['bold', 'code']`. `tools` is a place for your own controls under the text.

The ref has `focus()`, `blur()`, `clear()`, `getContent()`, `setContent(content)`, `insertText(text)` and `addFiles(files)`.

## Props

| Prop | |
| --- | --- |
| `onSend(message)` | Needed. See [Sending](#sending). |
| `busy`, `onStop` | An answer is being written, and how to stop it. |
| `onChange({ text, mentions })` | After each change, such as to tell others that someone is typing. |
| `placeholder`, `disabled`, `autoFocus` | |
| `sendOnReturn` | The return key sends. New lines can then only be pasted. |
| `maxLines` | How far the box grows. Default 6. |
| `maxLength` | Longer messages can be written but not sent. What is left shows near the end. |
| `attach`, `upload`, `maxFiles`, `maxFileSize` | See [Files](#files). `maxFiles` is 10 without it. |
| `suggestions` | See [Mentions and commands](#mentions-and-commands). |
| `recorder`, `transcribe` | See [Voice](#voice). |
| `drafts` | See [Drafts](#drafts). |
| `replyTo`, `formatting`, `tools` | See [Editing, replying, formatting](#editing-replying-formatting). |
| `bottomInset` | Space for the home indicator while the keyboard is closed. |
| `colorScheme` | `light`, `dark` or `auto`, the default. |
| `theme` | `{ colors, radius, fontSize, fontFamily, boldFontFamily }`. Colors are `background`, `surface`, `text`, `mutedText`, `border`, `primary` and `danger`, as `#rrggbb` or `rgb()`. |
| `labels` | Every word it shows or a screen reader says, for other languages. |
| `inputProps` | For the `TextInput`, such as `autoCorrect`. |
| `maxFontSizeMultiplier` | How far the text follows the size set on the phone. Default 2. |
| `style` | Around everything. |

## Good to know

- A hardware keyboard's Enter makes a new line. React Native does not say whether Shift was held.
- It is the box only. The list of messages is yours.
- It has been checked on an iPhone simulator (iOS 26) and an Android 12 emulator, not yet on real phones.

## Goes well with

- [`@editora/react-native-markdown`](./markdown.md): shows the answer while it is written
- [`@editora/react-native-drafts`](./drafts.md): sends messages and files when the connection is back
- [`@editora/react-native-viewer`](./viewer.md): shows formatted text without a WebView

## Compared with other libraries

[React Native chat UI libraries compared](../compare-libraries/react-native-chat-ui-libraries.md): what else there is, and when another one is the better choice.
