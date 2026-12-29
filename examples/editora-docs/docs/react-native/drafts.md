---
title: React Native offline drafts and sending
sidebar_label: Drafts and offline
sidebar_position: 7
description: "Autosave and offline sending for React Native and Expo: drafts that survive a crash, conflicts, and an outbox for requests and uploads."
keywords: [react native offline, autosave, drafts, outbox, retry upload, expo offline queue]
---

# React Native offline drafts and sending

**Package:** `@editora/react-native-drafts`

Drafts and offline sending for React Native and Expo. What people write is kept while they write it, and what they send arrives, also when the connection is gone or the app is closed.

It has no other dependencies, no native code and no look of its own: only functions and hooks.

- **Drafts:** saved after a pause and when the app goes to the background, found again after a crash.
- **Nothing is written over by accident.** You are told when the server has a newer version, and a draft nobody has decided about is kept.
- **Outbox:** requests and uploads wait for a connection, are tried again, and keep their order.
- **Uploads are not repeated.** A message with five photos goes on at the fourth after the app was closed.
- **Large documents.** A text is kept in parts, as Android cannot read more than 2 MB at once from AsyncStorage. If the app is closed while it is written, the one before is still whole.
- **Your storage:** AsyncStorage, `expo-sqlite`, MMKV, or anything with three functions.

![Messages that wait for a connection in a chat on an iPhone, and a draft that was found again on an Android phone](/img/react-native/drafts.webp)

## Install

```bash
npm install @editora/react-native-drafts
```

It needs React Native 0.76 or later and React 18 or later. For the storage, use what you have, or:

```bash
npx expo install expo-sqlite
```

## Drafts

Create them once, outside of components:

```ts
// drafts.ts
import Storage from 'expo-sqlite/kv-store';
import { createDrafts } from '@editora/react-native-drafts';

export const drafts = createDrafts<string>({ storage: Storage });
```

Then, on the screen where something is written:

```tsx
import { useState } from 'react';
import { Button, Text, TextInput, View } from 'react-native';
import { useDraft } from '@editora/react-native-drafts';
import { drafts } from './drafts';

export function EditNote({ note }: { note: Note }) {
  const draft = useDraft(drafts, `note-${note.id}`, { saved: note.text, revision: note.version });
  const [text, setText] = useState(note.text);
  if (draft.status === 'loading') return null;
  return (
    <View>
      {draft.found && (
        <View>
          <Text>{draft.conflict ? 'The note was changed since you wrote this:' : 'You have a draft:'} {draft.found.value}</Text>
          <Button title="Go on with it" onPress={() => setText(draft.restore() ?? text)} />
          <Button title="Remove it" onPress={() => draft.dismiss()} />
        </View>
      )}
      <TextInput
        multiline
        value={text}
        onChangeText={(next) => {
          setText(next);
          draft.save(next);
        }}
      />
      <Button title="Save" onPress={() => draft.submit(text, (value) => saveNote(note.id, value))} />
      <Text>{{ clean: 'Saved', unsaved: '…', saving: '…', saved: 'Kept on this phone', failed: 'Not kept: the storage is full' }[draft.status]}</Text>
    </View>
  );
}
```

`submit` removes the draft once your function resolves. When it rejects, the draft is still there, and so is what was written meanwhile.

| From `useDraft` | |
| --- | --- |
| `status` | `loading`, `clean` (nothing that is not on the server), `unsaved`, `saving`, `saved` (on the phone) or `failed`. A write that failed is tried again. |
| `found` | `{ value, savedAt, revision }` of the draft that was there when the screen opened, until `restore`, `dismiss` or `discard`. |
| `conflict` | The draft was made from another `revision` than the one you gave. |
| `save(value)` | Call it with every change. |
| `restore()` | Gives the value of `found`, to go on with. |
| `dismiss()` | Removes `found`. What was written since stays. |
| `discard()` | Removes everything of this draft. |
| `submit(value, send)` | See above. |
| `flush()` | Writes now. Resolves to whether it is kept. |
| `versions()` | Earlier versions, if you keep them. |
| `savedAt`, `error` | |

A draft can be anything JSON can hold. If the user types before deciding about `found`, that draft becomes an earlier version and is not lost.

### With the Editora editor

The editor reports changes a moment after the user stops typing. `read` asks it for the latest text when the app goes to the background:

```tsx
import { EditoraView, useEditora } from '@editora/react-native';

function Editor({ html, id }: { html: string; id: string }) {
  const editor = useEditora({ initialHTML: html, onChange: (next) => draft.save(next) });
  const draft = useDraft(drafts, id, { saved: html, read: () => editor.getHTML() });
  return <EditoraView editor={editor} />;
}
```

To go on with a draft, `editor.setHTML(draft.restore() ?? html)`.

### More

```tsx
export const drafts = createDrafts<Post>({
  storage: Storage,
  name: `drafts-${userId}`, // each user their own
  maxAge: 30 * 24 * 60 * 60 * 1000,
  versions: 5,
  describe: (post) => ({ title: post.title }), // for lists
  onError: (error) => report(error),
});

function DraftList() {
  const all = useDrafts(drafts);
  return all?.map(({ key, about, savedAt }) => <Text key={key}>{about.title}, {new Date(savedAt).toLocaleString()}</Text>);
}
```

| Option | Default | |
| --- | --- | --- |
| `delay`, `maxWait` | 400, 3000 | Milliseconds without a change before it is written, and the longest wait while someone writes on. |
| `maxAge` | none | Older drafts are removed. |
| `versions`, `versionEvery` | 0, 5 minutes | How many earlier versions are kept, and the least time between two. They are removed first when the storage is full. |
| `schema`, `migrate(value, from)` | 1 | For when the shape of your drafts changes in an update. Without `migrate`, those of another `schema` are ignored. |
| `isEmpty(value)` | nothing, or a text without letters | Not worth a draft. |
| `describe(value, key)` | | Kept beside the draft, so that a list need not read all of them. |

`drafts` itself has `open(key)`, `list()`, `read(key)`, `remove(key)`, `clear()`, `flush()` and `subscribe(listener)`, for use without React.

## Outbox

An outbox keeps what is to be sent, and sends it when it can:

```ts
// outbox.ts
import NetInfo from '@react-native-community/netinfo';
import Storage from 'expo-sqlite/kv-store';
import { checkResponse, createOutbox } from '@editora/react-native-drafts';

export const outbox = createOutbox({
  storage: Storage,
  network: (listener) => NetInfo.addEventListener(({ isConnected }) => listener(isConnected !== false)),
  handlers: {
    saveNote: async (note: { id: string; text: string }, { id, signal }) => {
      const response = await fetch(`https://example.com/notes/${note.id}`, {
        method: 'PUT',
        headers: { 'Idempotency-Key': id },
        body: JSON.stringify(note),
        signal,
      });
      checkResponse(response);
    },
  },
});
```

```ts
await outbox.add('saveNote', { id: '42', text }, { replace: '42' });
```

`add` resolves when the job is **kept**, not when it is sent. Together with a draft, the user can save and leave the screen without a connection:

```ts
await draft.submit(text, (value) => outbox.add('saveNote', { id: '42', text: value }, { replace: '42' }));
```

When that note is opened again before it was sent, your server still has the old text. The newest is in the outbox:

```ts
const waiting = await outbox.find('saveNote', '42');
const newest = waiting?.payload.text ?? note.text;
```

**A job may arrive twice.** If the connection breaks after your server got it and before the answer is back, it is sent again. Send `id` along, which stays the same, and let the server skip what it has seen.

### Files

The address a picker gives is only good for a while, and on iOS every address changes when the app is updated. With `files`, the outbox copies them when you add a job, and removes the copies when it is done:

```ts
import { Directory, File, Paths } from 'expo-file-system';

const folder = new Directory(Paths.document, 'outbox');
const files = {
  async keep(uri: string) {
    folder.create({ intermediates: true, idempotent: true });
    const name = `${Date.now()}-${Math.random().toString(36).slice(2)}-${uri.split('/').pop()}`;
    await new File(uri).copy(new File(folder, name));
    return name;
  },
  uri: (name: string) => new File(folder, name).uri,
  remove(name: string) {
    const file = new File(folder, name);
    if (file.exists) file.delete();
  },
};

export const outbox = createOutbox({
  storage: Storage,
  files,
  handlers: {
    sendMessage: async (message: { text: string }, { id, files: photos, step, onProgress }) => {
      const urls: string[] = [];
      for (const [index, uri] of photos.entries()) {
        urls.push(await step(`photo ${index}`, () => upload(uri)));
        onProgress((index + 1) / photos.length);
      }
      await postMessage({ id, text: message.text, urls });
    },
  },
});
```

```ts
await outbox.add('sendMessage', { text: 'Hello' }, { group: 'chat-7', files: [photo.uri] });
```

A `step` is done once. When the job is tried again, also after the app was closed, it gives what it gave before.

### What is waiting

```tsx
function Waiting() {
  const { jobs, online } = useOutbox(outbox);
  return jobs.map((job) => (
    <Pressable key={job.id} disabled={job.state !== 'failed'} onPress={() => outbox.retry(job.id)}>
      <Text>{job.state === 'failed' ? `Not sent: ${job.error}. Tap to try again` : online ? `Sending ${Math.round((job.progress ?? 0) * 100)}%` : 'Waits for a connection'}</Text>
    </Pressable>
  ));
}
```

### When something fails

| | |
| --- | --- |
| No connection | Waits, and does not count as an attempt. |
| The app went to the background during it | The same. |
| Any other error | Tried again after 2 seconds, then 4, 8, and so on up to 5 minutes. After 8 attempts it is `failed`. |
| An error with `permanent: true` | `failed` at once. `throw permanent('Too large')` makes one, and `checkResponse` does for answers such as 400 or 413. |
| An error with `retryAfter` | Tried again after that many milliseconds. `checkResponse` takes it from the `Retry-After` header. |
| No progress for 2 minutes | Given up, and counts as an attempt. `onProgress` and a finished `step` start the time again. |
| The app is closed five times during the same job | `failed`, as the job most likely crashes the app. |

`failed` jobs are never removed. They wait for `retry` or `remove`.

| Option | Default | |
| --- | --- | --- |
| `network` | | Tells whether there is a connection. Without it, jobs are tried again after a while and when the app comes back. |
| `concurrency` | 2 | Jobs at the same time. |
| `attempts`, `backoff(attempt)`, `timeout` | 8, see above, 2 minutes | |
| `name` | `outbox` | Each user their own: `outbox-${userId}`. |
| `onDone(job, result)`, `onFailed(job, error)`, `onError(error)` | | `onError` is for the storage. |

| For `add` | |
| --- | --- |
| `replace` | Takes the place of a job of the same type and name that was not sent yet. Ten edits offline are one request. |
| `group` | Jobs of a group are sent one after the other. One that `failed` does not hold up the rest. |
| `files` | See [Files](#files). |

A job in `jobs` has `id`, `type`, `payload`, `state`, `progress`, `attempts`, `error`, and `files` with the addresses of its files now, for instance to show a photo that waits.

`outbox` also has `retry()` for all that failed, `remove(id)`, `clear()`, `pause()` and `resume()`, `getState()`, `subscribe(listener)` and `close()`. After `flush()` everything was tried once, which is what a background task needs:

```ts
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

TaskManager.defineTask('send', async () => {
  await outbox.flush();
  return BackgroundTask.BackgroundTaskResult.Success;
});
```

## Storage

`expo-sqlite/kv-store` and AsyncStorage can be given as they are. AsyncStorage holds 6 MB in all on Android unless you raise it, so for long documents the first is better. For MMKV:

```ts
const storage = {
  getItem: (key: string) => mmkv.getString(key) ?? null,
  setItem: (key: string, value: string) => mmkv.set(key, value),
  removeItem: (key: string) => mmkv.remove(key), // `delete` before version 4
  getAllKeys: () => mmkv.getAllKeys(),
};
```

Another storage must write all of a value or nothing. `createMemoryStorage()` is one for tests.

## Good to know

- **Signing out:** `await drafts.clear()` and `await outbox.clear()`, or give each user a `name` of their own and `outbox.close()`.
- What is kept is not encrypted. For private texts, give a storage that encrypts, such as MMKV with a key.
- Create one outbox for each `name`. Two of the same would send everything twice.
- Sending stops while the system holds the app in the background, and goes on when it comes back.
- It has been checked on an iPhone simulator (iOS 26) and an Android 12 emulator with the storage of AsyncStorage, and closing the app in the middle. Not yet on real phones.

## Goes well with

- [`@editora/react-native`](./editor.md): the editor
- [`@editora/react-native-composer`](./composer.md): the message box of a chat
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts
