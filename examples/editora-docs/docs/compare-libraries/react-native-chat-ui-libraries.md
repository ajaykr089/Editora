---
title: "react-native-gifted-chat alternatives for chat and AI apps"
sidebar_label: React Native chat UI
sidebar_position: 7
description: "react-native-gifted-chat is in maintenance mode. Compare its maintained fork, Stream Chat, and building an AI chat from a message box and Markdown."
keywords: [react-native-gifted-chat alternative, react native chat ui, react native ai chat, expo chat ui, react native chat input, stream chat react native alternative, react native message composer, react native mentions input]
---

# react-native-gifted-chat alternatives

The README of `react-native-gifted-chat` now says the package is in maintenance mode and gets no new features, and that new projects should use a maintained fork. That is a good moment to ask what you need: a **whole chat screen**, a **chat service**, or **parts** for your own screen.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **You use Gifted Chat**: move to the fork, [`@kesha-antonov/react-native-chat`](#gifted-chat-and-its-fork). Its authors describe it as mostly a rename, with a codemod.
- **You need the server too** (channels, push, moderation): [Stream Chat](#stream-chat), a paid service with a free tier.
- **An AI chat or your own design**: a `FlatList` plus [parts](#build-your-own-from-parts), such as Editora's message box and streaming Markdown.

## At a glance

| | Gifted Chat | Its fork | Stream Chat | Editora parts |
| --- | --- | --- | --- | --- |
| Package | `react-native-gifted-chat` | `@kesha-antonov/react-native-chat` | `stream-chat-react-native`, `stream-chat-expo` | `@editora/react-native-composer` and others |
| Version | 3.6.0 | 7.8.0 | 10.7.1 | 0.1.0 |
| Released | November 2026 | December 2026 | December 2026 | December 2026 |
| License | MIT | MIT | Its own license, needs a Stream account | MIT |
| Message list and bubbles | Yes | Yes | Yes | No, use `FlatList` |
| Message box | Yes | Yes | Yes | Yes |
| Mentions and commands with ids | Links in the text | See its docs | Yes | Yes |
| Uploads with progress and retry | Yours | See its docs | Yes | Yes, with your upload function |
| Stop button for AI answers | No | Yes | See its docs | Yes |
| Drafts and sending offline | Yours | See its docs | Yes | Yes, with `@editora/react-native-drafts` |
| Server included | No | No | Yes | No |
| Works in Expo Go | Yes | See its docs | See its docs | Yes |

## Gifted Chat and its fork

[Gifted Chat](https://github.com/FaridSafi/react-native-gifted-chat) is a complete screen: bubbles, avatars, days, typing indicator, replies, reactions. You bring the messages and a server. It still gets fixes, but development moved to [the fork](https://github.com/kesha-antonov/react-native-chat), which adds AI messages that stream in, with a Stop control. For a classic messenger look, this is the least work of all the options here.

## Stream Chat

[Stream](https://getstream.io/chat/) is a chat backend with a very complete React Native UI: threads, polls, voice messages, receipts and translation. The free plan covers 1,000 monthly active users and 100 concurrent connections. Paid plans start at $399 a month billed yearly ($499 monthly) for 10,000 active users. You save months of server work, and your messages live with a vendor.

## Build your own from parts

An AI chat is often simpler than a messenger: one list, one box, long formatted answers. Three packages of ours cover the difficult parts, and each works alone:

- [`@editora/react-native-composer`](../react-native/composer.md): the message box. It grows, finds people and commands, uploads files, records voice, and turns Send into Stop while an answer is written. A message that failed comes back with its files.
- [`@editora/react-native-markdown`](../react-native/markdown.md): the answers, while they stream in.
- [`@editora/react-native-drafts`](../react-native/drafts.md): drafts for each conversation, and messages that are sent when the phone is online again.

```tsx
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Text } from 'react-native';
import { Composer } from '@editora/react-native-composer';

export default function Chat() {
  const [messages, setMessages] = useState<string[]>([]);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <FlatList style={{ flex: 1 }} data={messages} renderItem={({ item }) => <Text style={{ padding: 12 }}>{item}</Text>} />
      <Composer onSend={({ text }) => setMessages((all) => [...all, text])} />
    </KeyboardAvoidingView>
  );
}
```

**Better at**: fitting your design, and AI chats. No native code and no extra dependencies.

**Worse at**: anything a ready screen gives you. The list, bubbles, avatars, receipts and reactions are yours to build. The packages are new and were tested on simulators more than on real phones.

**Only mentions?** [react-native-controlled-mentions](https://github.com/dabakovich/react-native-controlled-mentions) adds them to a plain `TextInput` and has been around longer.

## Related

- [React Native Markdown libraries compared](./react-native-markdown-libraries.md)
- [React Native PDF viewers compared](./react-native-pdf-viewers.md), for attachments

## Sources

- Maintenance notice: [react-native-gifted-chat README](https://github.com/FaridSafi/react-native-gifted-chat#readme)
- Stream: [chat pricing](https://getstream.io/chat/pricing/), read on 27 December 2026
- npm: [react-native-gifted-chat](https://www.npmjs.com/package/react-native-gifted-chat), [@kesha-antonov/react-native-chat](https://www.npmjs.com/package/@kesha-antonov/react-native-chat), [stream-chat-react-native](https://www.npmjs.com/package/stream-chat-react-native), [@editora/react-native-composer](https://www.npmjs.com/package/@editora/react-native-composer)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
