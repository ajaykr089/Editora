# @editora/react-native

The Editora rich text editor for React Native and Expo, with a native toolbar, track changes and comments. HTML in, HTML out.

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor.gif" width="640" alt="The editor on an iPhone and an Android phone: writing, a photo with its tools, cropping, a table, highlights, mentions, comments, suggested changes, dark mode and a toolbar of your own">
</p>

- **Formatting:** bold, italic, underline, strikethrough, headings, text color, highlight, alignment, lists, checklists, quotes, links, undo and redo
- **Photos:** from the gallery or the camera, with upload progress and retry; tap one to resize, align, describe, caption, replace or move it
- **Tables:** rows, columns, headers, merged cells, resizing by finger
- **Track changes:** suggestions as you type, with accept and reject, by touch
- **Comments** on the text, with replies, resolve and reopen; the same as the web editor's
- **Clean paste** from Word, Google Docs and web pages
- **Works offline.** The editor is built into the package and loads nothing from the network
- **Native bars** above the keyboard, with your own buttons, colours and translations
- **Dark mode, screen readers, large text,** and right-to-left paragraphs

The text itself is edited in a WebView; the bars are React Native views.

## Install

```bash
npx expo install react-native-webview
npm install @editora/react-native
```

Without Expo: `npm install @editora/react-native react-native-webview`, then `npx pod-install`.

Tested on Expo 57 with React Native 0.86; it also installs, type-checks and bundles in a new Expo 58 app with React Native 0.88. It needs iOS 15.4, or an Android WebView from 2022 (version 99) or later. Expo for web is not supported: use [`@editora/react`](https://www.npmjs.com/package/@editora/react) there.

## Use

```tsx
import { KeyboardAvoidingView } from 'react-native';
import { EditoraReviewBar, EditoraToolbar, EditoraView, useEditora } from '@editora/react-native';

export function Note({ html, save }: { html: string; save: (html: string) => void }) {
  const editor = useEditora({
    initialHTML: html,
    placeholder: 'Write something',
    theme: 'auto',
    trackChanges: { author: 'Ana', enabled: true },
    onChange: save,
  });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <EditoraView editor={editor} />
      <EditoraReviewBar editor={editor} />
      <EditoraToolbar editor={editor} />
    </KeyboardAvoidingView>
  );
}
```

Leave room under the toolbar for the system's own bar, or Android's navigation buttons cover it and take its taps. With `react-native-safe-area-context`, put `<View style={{ height: useSafeAreaInsets().bottom }} />` after the `KeyboardAvoidingView`. If there is a header above the editor, give its height to `keyboardVerticalOffset`.

A complete app is in [`examples/react-native-expo`](https://github.com/ajaykr089/Editora/tree/main/examples/react-native-expo). Its `npm run storage` starts a small server on your computer to try uploads with: see `server.mjs`. `npm run collab` starts one to write together with: see `collab.mjs`.

## Saving

`onChange` is called with the whole document a moment after the user stops typing. Before you close the screen, ask for the text, which includes what was not reported yet:

```ts
const html = await editor.getHTML();
```

It is rejected when the editor is closed or does not answer in 5 seconds. An empty document is `''`.

`editor.setHTML(html)` loads another document. It starts afresh: Undo does not go back to the one before, photos still being uploaded for that one are cancelled, its comments go, and `onChange` is not called. Text typed in the last moment is not reported any more, so ask for it before you load the next one.

`editor.replaceHTML(html)` puts other text in the same document, such as what [AI review](https://www.npmjs.com/package/@editora/react-native-ai-review) made of it. That is one step for Undo, `onChange` is called and the comments stay:

```ts
const from = await editor.getHTML();
const better = await improve(from); // takes a while
const done = await editor.replaceHTML(better, { from });
```

With `from`, nothing is lost that was written since: when the document is not that text any more, it stays as it is and `done` is `false`. It is also `false` while a photo is uploaded, and in a shared document where the user may only read or suggest. With `trackChanges`, the new text is no suggestion.

The HTML is cleaned when it is loaded and when it is pasted, and no script in it can run in the editor. Clean it on your server all the same before you show it on a web page: a server cannot know what sent it.

## Options

`useEditora(options)`:

| Option | |
| --- | --- |
| `initialHTML` | The document to start with. Later, use `editor.setHTML()`. |
| `editable` | `false` to read only. Links can then be tapped: see `onLinkPress`. |
| `placeholder` | Shown while the document is empty. |
| `theme` | `light` (default), `dark`, or `auto` to follow the phone. The bars follow it. |
| `colors` | Colors for the document: `text`, `mutedText`, `link`, `border`, `surface` (behind code and the first row of a table), `primary` and `onPrimary` (ticked boxes, the caret, what is selected), `mentionText`, `mentionBackground`. |
| `barColors` | Colors for every bar: `background`, `border`, `text`, `mutedText`, `activeBackground`, `activeText`. The `colors` of one bar win over them. |
| `contentCSS` | CSS for the document, for example `.editora-content { font-family: Georgia; font-size: calc(18px * var(--editora-text-scale)); }`, where the variable is the text size set on an iPhone. It wins over the editor's own and over `colors`. |
| `images` | `{ pick, upload }`: see Photos. |
| `videos` | `{ pick, upload }`, or `{}` for YouTube and Vimeo only: see Videos and files. |
| `audio` | `{ record, pick, upload }`: see Recordings. |
| `files` | `{ pick, upload }`: see Videos and files. |
| `mentions` | `{ items }` or `{ search }`: see Mentions. |
| `comments` | `{ currentUser, initialThreads, onChange }`: see Comments. |
| `collaboration` | `{ url, room, token }`: see Writing together. |
| `trackChanges` | `{ author, enabled, role }`. Read once, at the start. With `role: 'reviewer'` every change is a suggestion. |
| `onChange(html)` | The document changed. |
| `onReady()` | The editor can be used. Commands sent earlier are kept until then. |
| `onLinkPress(url)` | A link, a file, or a YouTube or Vimeo video was tapped in a read-only editor, or the user pressed **Open** for one. |
| `onError(message)` | The editor could not start, or a command was refused, such as a link without a valid address. |

`<EditoraView>` fills the space it has. With `autoHeight` it grows with the text, between `minHeight` and `maxHeight`. `accessibilityLabel` is what a screen reader calls it.

## Commands

```ts
editor.run('bold');
editor.run('setLink', { url: 'https://example.com', text: 'Example' });
editor.addImages(); // opens your picker
editor.setHTML('<p>Another document</p>');
editor.replaceHTML('<p>Other text</p>'); // the same document, and Undo goes back
editor.focus();
editor.blur();
```

`bold`, `italic`, `underline`, `strikethrough`, `clearFormatting`, `paragraph`, `heading1` to `heading3`, `setTextColor`, `setHighlight`, `align`, `bulletList`, `orderedList`, `checklist`, `toggleChecked`, `indent`, `outdent`, `blockquote`, `setLink`, `removeLink`, `startMention`, `insertMention`, `insertImage`, `updateImage`, `removeImage`, `moveImageUp`, `moveImageDown`, `deselectImage`, `insertVideo`, `insertAudio`, `insertFile`, `updateMedia`, `cancelMediaChange`, `removeMedia`, `moveMediaUp`, `moveMediaDown`, `deselectMedia`, `playMedia`, `stopMedia`, `insertTable`, `addRowAbove`, `addRowBelow`, `addColumnLeft`, `addColumnRight`, `deleteRow`, `deleteColumn`, `deleteTable`, `toggleHeaderRow`, `toggleHeaderColumn`, `mergeRight`, `mergeDown`, `splitCell`, `narrowColumn`, `widenColumn`, `setColumnWidth`, `fitTable`, `resetTableSize`, `nextCell`, `previousCell`, `undo`, `redo`, `toggleTrackChanges`, `nextChange`, `previousChange`, `acceptChange`, `rejectChange`, `acceptAllChanges`, `rejectAllChanges`.

`useEditorState(editor)` tells what the caret is in, for a toolbar of your own.

## Photos

Tell the editor how the user picks photos and where you store them. The toolbar then has a button for them.

```tsx
import * as ImagePicker from 'expo-image-picker';

const editor = useEditora({
  images: {
    pick: async ({ multiple }) => {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        allowsMultipleSelection: multiple,
        quality: 0.6,
        base64: true, // to show the photo while it uploads
      });
      return result.canceled ? null : result.assets;
    },
    upload: async (image, { onProgress, signal }) => {
      const { url } = await sendToYourStorage(image.uri, { onProgress, signal }); // yours
      return url;
    },
  },
});
```

Any picker will do: return `{ uri, base64, mimeType, width, height }` for each photo.

Each photo is shown at once, with how far its upload is, while the user goes on writing. Tap it to cancel the upload, or to try a failed one again: the toolbar has buttons for both. Pictures pasted from the clipboard and cropped ones are uploaded the same way. Those are no files on the phone: their `uri` is a `data:` address, so send `base64` where your storage needs a file.

**A photo is not in the HTML until it is stored.** Wait for `useEditorState(editor).uploading` to be 0 before you close the screen, or the photo is lost.

Without `upload`, photos are kept in the document itself, made smaller than 1600 pixels and without the place they were taken at. That suits a few photos in a short note, no more.

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-photo.webp" width="560" alt="A selected photo, with buttons to crop, replace, comment, resize, caption and delete it">
</p>

A tap on a picture selects it. Drag the handle to resize it; the toolbar offers the rest: crop and rotate, replace, size, side, description, caption, up, down and delete. The description is for people who cannot see the picture.

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-crop.webp" width="560" alt="Cropping a photo, with buttons to rotate, flip and choose a shape">
</p>

**Crop and rotate** opens the picture over the text: drag the corners and sides, choose a shape such as 4:3, turn it or mirror it. The result goes through your `upload` as a new photo of at most 4096 pixels a side, and takes the place of the old one once it is stored. **Original picture** goes back to the one before, so keep that file: its address stays in the HTML as `data-original-src`, the web editor's name for it. A picture kept in the document itself has no address, and only Undo brings it back. GIFs cannot be cropped, as they would stop moving.

A picture from another server is read by the app when that server does not let web pages read it. This only works for an address that needs no sign-in of its own.

In a toolbar of your own, run `cropImage`, then `rotateCropLeft`, `rotateCropRight`, `flipCrop`, `flipCropVertical`, `setCropShape` with `{ shape: '4:3' }`, and `applyCrop` or `cancelCrop`. `useEditorState(editor).crop` tells how far it is.

To add one you have the address of:

```ts
editor.run('insertImage', { url: 'https://example.com/cat.jpg', alt: 'A cat asleep', align: 'center', caption: 'Tom' });
```

The address has to start with `https://` or `http://`, or be a `data:image` one. A `file://` address is refused: it would mean nothing on another phone.

## Videos and files

They work as photos do: say how the user picks one and where you store it.

```tsx
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

const editor = useEditora({
  videos: {
    pick: async () => {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'videos' });
      return result.canceled ? null : result.assets;
    },
    upload: async (video, { onProgress, signal }) => {
      const { url } = await sendToYourStorage(video.uri, { onProgress, signal }); // yours
      return url;
    },
  },
  files: {
    pick: async ({ multiple }) => {
      const result = await DocumentPicker.getDocumentAsync({ multiple });
      return result.canceled ? null : result.assets;
    },
    upload: async (file, { onProgress, signal }) => {
      const { url } = await sendToYourStorage(file.uri, { onProgress, signal });
      return url;
    },
  },
  onLinkPress: (url) => Linking.openURL(url),
});
```

`upload` is needed for both: they are too large for the document. Refuse in it what you do not want, such as a video over 100 MB, by throwing an error: the user sees that it was not uploaded, and `onError` gets the message. Your `upload` gets the file as the user picked it: a video can still hold the place it was filmed at, so take that out on your server if it should not be shared. An iPhone plays a video only from a server that answers range requests, as storage services do.

**Videos** are shown in the text with a button on them; **Play** opens the selected one over the text. The rest is as for a picture: replace, size, side, caption, description, up, down and delete. **Replace** takes another video from the phone or by its link; the old one stays until the new one is stored.

The video button also takes a link to YouTube, to Vimeo or to a video file. YouTube and Vimeo become their player, as in the web editor. On the phone it is a dark card, because the editor's page loads no other page: a tap on **Open** hands its address to `onLinkPress`. With `videos: {}` there are only links.

**Files** are links in a paragraph of their own, so every program that reads your HTML shows them: `<p><a class="rte-file" href="https://…/report.pdf" data-file-size="2400000" data-file-type="application/pdf">report.pdf</a></p>`. The user can open, replace, rename, move and delete them. Deleting one takes it out of the document, not out of your storage.

```ts
editor.run('insertVideo', { url: 'https://youtu.be/dQw4w9WgXcQ' });
editor.run('insertVideo', { url: 'https://example.com/cat.mp4', width: 1920, height: 1080 });
editor.run('insertFile', { url: 'https://example.com/r.pdf', name: 'Report.pdf', size: 2400000, type: 'application/pdf' });
```

`useEditorState(editor).media` is the one that is selected, and `editor.retryUpload(id)` tries one again. `editor.replaceMedia()` opens your picker for another one, and `editor.run('updateMedia', { url })` puts the one of that address in its place.

## Recordings

The microphone is your app's: the editor does not choose a library for it. Begin the recording in `record` and return what ends it. The toolbar then shows how long it is, with buttons to pause, to throw it away and to add it to the text, and the user can go on writing meanwhile. With `expo-audio`:

```tsx
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';

const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
const end = async () => {
  await recorder.stop();
  await setAudioModeAsync({ allowsRecording: false }); // or an iPhone plays everything quietly
};
const editor = useEditora({
  audio: {
    record: async () => {
      if (!(await requestRecordingPermissionsAsync()).granted) return null;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      return {
        pause: () => recorder.pause(), // leave out both and there is no button for it
        resume: () => recorder.record(),
        cancel: end,
        stop: async () => {
          await end();
          return { uri: recorder.uri!, mimeType: 'audio/mp4', fileName: 'recording.m4a' };
        },
      };
    },
    upload: async (audio, { onProgress, signal }) => {
      const { url } = await sendToYourStorage(audio.uri, { onProgress, signal }); // yours
      return url;
    },
  },
});
```

Your app has to say why it needs the microphone: `NSMicrophoneUsageDescription` on an iPhone and `RECORD_AUDIO` on Android, which the plugin of `expo-audio` adds. An error you throw goes to `onError`. When the editor is closed, the recording is thrown away.

With `pick`, the user can also choose a recording that is on the phone. A tap on a recording selects it, and **Play** plays it under the text. It has a caption and a description, for people who cannot hear it.

```ts
editor.recordAudio(); // then editor.recording.pause(), resume(), finish() or cancel()
editor.run('insertAudio', { url: 'https://example.com/note.m4a' });
```

## Tables

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-table.webp" width="560" alt="A table with a handle on the edge of a column, and its tools in groups in the toolbar: Row, Column, Cell and Table">
</p>

The table button asks how many rows and columns, and inserts the table. While the caret is in a table, its tools open by themselves in two rows: **Row**, **Column**, **Cell** and **Table** above, with buttons for the cell before and the next one, and the tools of each below. On a narrow screen those two buttons are in **Cell**. **Aa** goes back to the buttons for the text, and the table button returns. **Next cell** adds a row after the last one.

To resize, drag the handle on the edge of the column the caret is in, or the dot on the corner for the whole table. **Narrower**, **Wider** and **Fit screen** do the same by button, and **Reset size** lets every column go by its text again. The widths are saved in the HTML the way the web editor saves them. A table wider than the screen scrolls by itself.

```ts
editor.run('insertTable', { rows: 3, columns: 2, headerRow: true });
editor.run('addRowBelow');
editor.run('setColumnWidth', { width: 160 }); // the column the caret is in
editor.run('fitTable');
```

`useEditorState(editor).table` tells which cell the caret is in, what can be merged or split, and the width its column was given.

## Colors, alignment and checklists

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-colors.webp" width="560" alt="A selected word and a row of highlight colors">
</p>

The toolbar opens a row of colors for text and highlight. They go on the selected words, or on what is typed next. Offer your own instead:

```tsx
<EditoraToolbar editor={editor} textColors={[{ color: '#7c3aed', label: 'Brand' }]} />
```

`label` is what a screen reader says.

A tap on the box of a checklist item ticks it, without opening the keyboard. A screen reader says "Done" or "Not done"; for other words, set `:root { --editora-checked: 'Fertig'; --editora-unchecked: 'Offen'; }` in `contentCSS`. Track changes does not record a tick: it says how far the work is, and changes no text.

```ts
editor.run('setTextColor', { color: '#b91c1c' }); // null takes it off
editor.run('setHighlight', { color: '#fef08a' });
editor.run('align', { align: 'center' });
editor.run('checklist');
editor.run('toggleChecked'); // the item the caret is in
```

## Mentions

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-mention.webp" width="560" alt="Typing @ opens a list of people above the toolbar">
</p>

Tell the editor who can be mentioned. When the user types `@`, or presses the button the toolbar then has, the people who match are listed above the toolbar. A tap puts the name in the text as one piece: Backspace takes out all of it.

```tsx
const editor = useEditora({
  mentions: {
    items: [
      { id: 'u1', label: 'Priya Sharma', meta: 'Design', image: 'https://example.com/priya.jpg' },
      { id: 'u2', label: 'José Ortega', meta: 'Engineering' },
    ],
  },
});
```

`meta` is a second line and `image` a picture; without one, the first letters of the name are shown. `jose` finds José.

With more people than the phone should hold, ask your server:

```tsx
const editor = useEditora({
  mentions: {
    search: async (query, { trigger, signal }) => {
      const answer = await fetch(`https://example.com/people?q=${encodeURIComponent(query)}`, { signal });
      return answer.json(); // [{ id, label, meta, image }]
    },
  },
});
```

It is called a moment after the user stops typing, and with an empty query right after the `@`. An answer that comes after the user has typed on is left out. When it fails, the list says so and offers to try again.

| Option | |
| --- | --- |
| `items` | Who can be mentioned. |
| `search(query, { trigger, signal })` | Finds them instead. |
| `triggers` | One character each, for example `['@', '#']`. Defaults to `['@']`. |
| `limit` | How many to show. Defaults to 20. |
| `onPress({ id, text })` | A mention was tapped in a read-only editor. |

In the HTML a mention is `<span class="rte-mention" data-mention="true" data-mention-id="u1" …>@Priya Sharma</span>`, the same as the web editor's. To tell people they were mentioned, look for `data-mention-id` on your server when the document is saved, and check there that the author may mention them.

With a toolbar of your own, put `<EditoraMentionList editor={editor} />` above it, or draw your own list from `editor.getMentions()` and `editor.chooseMention(item)`. `renderMention` on the toolbar, or `renderItem` on the list, draws the rows your way.

```ts
editor.run('startMention'); // types the @
editor.run('insertMention', { id: 'u1', label: 'Priya Sharma' });
```

## Comments

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-comment.webp" width="560" alt="A comment with a reply, opened from the marked words">
</p>

Say who is writing, load the comments saved with the document, and save them when they change. The toolbar then has a button for them.

```tsx
const editor = useEditora({
  initialHTML: note.html,
  onChange: (html) => save({ html }),
  comments: {
    currentUser: { id: 'u42', name: 'Ada Lovelace', avatar: 'https://example.com/ada.png' },
    initialThreads: note.comments,
    onChange: (threads, { reason, threadId }) => save({ comments: threads }),
  },
});
```

Select text and press the button to comment on it. A picture, a video, a recording or a file that is selected has the button too. Without a selection, the button opens all comments, where **+** adds a note about the whole document. With the caret in commented text, a line above the toolbar shows the comment; a tap opens it.

**Save the HTML and the comments together.** The HTML holds which text each comment is about, and the threads hold what was said. They are the web editor's own, so a document commented on the phone opens on the web, and the other way round. The one on a picture has no text to quote: `quote` is then its description or caption, or missing. `editor.setHTML(html, { comments })` loads another document with its comments; without `comments`, it has none.

A comment whose text is deleted is no longer shown, but stays in what `onChange` gives you: Undo brings back the text, and the comment with it.

| Option | |
| --- | --- |
| `currentUser` | `{ id, name, avatar }`, or a name. |
| `initialThreads` | The comments to start with. Later, use `editor.comments.set()`. |
| `onChange(threads, { reason, threadId })` | After every change by the user, with all threads. `reason` is `create`, `reply`, `edit`, `resolve`, `reopen`, `delete` or `document`, when Undo or an edit of the text changed them. |
| `canModify(author, user)` | Who may edit or delete what someone wrote. By default its author, or anyone when there are no ids. |
| `readOnly` | `true` to read the comments and nothing else. |

This decides what the phone offers. Check on your server who may change what.

People can comment on a document they may not edit: with `editable: false`, a tap on commented text opens the comment. Commenting changes the HTML there too, because it marks the text.

For what other people write meanwhile, use these. They do not call `onChange`:

```ts
editor.comments.upsert(thread); // new, or changed
editor.comments.remove(threadId);
editor.comments.set(threads);
```

For a design of your own, `useComments(editor)` gives the threads in the order of the text, and `editor.comments` has `start()`, `startNote()`, `post(text)`, `open(id)`, `close()`, `reply(id, text)`, `edit(id, text, replyId)`, `resolve(id)`, `reopen(id)` and `delete(id, replyId)`. Without `EditoraToolbar`, put `<EditoraComments editor={editor} />` under the editor.

## Writing together

Several people can write in one document at the same time, on phones and in the web editor with [`@editora/collaboration`](https://www.npmjs.com/package/@editora/collaboration). It needs a server: run [`@editora/collab-server`](https://www.npmjs.com/package/@editora/collab-server), and let your backend sign a token for each user, as its README shows.

```tsx
const editor = useEditora({
  initialHTML: note.html, // only used when nobody has written in the room yet
  collaboration: {
    url: 'wss://collab.example.com',
    room: `doc-${note.id}`,
    token: () => fetchToken(note.id), // asked again when one has expired
    storage: unsentChanges, // what could not be sent yet, see below
  },
});

<EditoraPresence editor={editor} />
<EditoraView editor={editor} />
```

`EditoraPresence` shows who else is there and whether there is a connection. For a design of your own, `useCollaboration(editor)` gives `{ status, role, people, problem, reason }`.

- The text is read-only until the document has arrived. Without a connection the user writes on, and it is sent later.
- Undo takes back only the user's own changes. Comments are shared too.
- The token's role decides who may write. A `viewer` reads. A `reviewer` suggests, and needs `trackChanges: { role: 'reviewer', author }`, where `author` is the name in the token.
- After `status: 'stopped'`, for example when the token is refused, `editor.collaboration.reconnect()` tries again.
- **Give a `storage` too**, or what the user writes without a connection is gone when the app is closed. `storage: { load(room), save(room, state) }` keeps it, in a file for example: `state` is a string, or null when the server has everything. The next time, the document opens with it even if there is still no connection. Delete it when someone signs out of a shared phone.
- `editor.setHTML()` is refused in a shared document. Another `room` opens another one. `editor.replaceHTML()` works, for those who may write.

## The bars

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-custom.webp" width="560" alt="A toolbar with fewer buttons, an emoji button of the app, and purple as the color of active buttons">
</p>

```tsx
<EditoraToolbar
  editor={editor}
  items={['bold', 'italic', 'link', { key: 'emoji', label: 'Emoji', onPress: openEmoji }, 'hideKeyboard']}
  labels={{ bold: 'Fett', italic: 'Kursiv', link: 'Link', hideKeyboard: 'Tastatur schließen' }}
  colors={{ activeText: '#7c3aed', activeBackground: '#ede9fe' }}
/>
```

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-review.webp" width="560" alt="The review bar over the toolbar: who suggested the change, with Reject and Accept">
</p>

<p align="center">
  <img src="https://docs.editorakit.dev/img/react-native/editor-dark.webp" width="560" alt="The editor and its toolbar in the dark theme">
</p>

With [`@editora/react-native-ui`](https://www.npmjs.com/package/@editora/react-native-ui), `useEditora({ ...useEditoraProps().editor })` gives the editor and its bars the colors of your app. Otherwise set `colors` and `barColors`, once for light and once for dark.

Keep `hideKeyboard` in the list: an iPhone has no other way to close the keyboard. The review bar takes `labels` and `colors` too, and `canResolve={false}` for people who may not decide.

## Working on it

```bash
npm run build          # the page, then the package
npm test               # the native side
npm run check:page     # the page, in Chromium and WebKit through Playwright
npm run build:icons    # after a change of icons
```

Build again after a change in `web/` or in the plugins the page uses. The checks do not replace trying it on a phone: keyboards rewrite the word before the caret as people type, and each does it in its own way.
