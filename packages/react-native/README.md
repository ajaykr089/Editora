# @editora/react-native

The Editora rich text editor for React Native and Expo, with a native toolbar and track changes. HTML in, HTML out.

- **Formatting:** bold, italic, underline, strikethrough, headings, lists, quotes, links, pictures, undo and redo
- **Track changes:** suggestions as you type, with accept and reject, by touch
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

Tested with Expo 57 and React Native 0.86. It needs iOS 15.4, or an Android WebView from 2022 (version 99) or later. Expo for web is not supported: use [`@editora/react`](https://www.npmjs.com/package/@editora/react) there.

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

A complete app is in [`examples/react-native-expo`](https://github.com/ajaykr089/Editora/tree/main/examples/react-native-expo).

## Saving

`onChange` is called with the whole document a moment after the user stops typing. Before you close the screen, ask for the text, which includes what was not reported yet:

```ts
const html = await editor.getHTML();
```

It is rejected when the editor is closed or does not answer in 5 seconds. An empty document is `''`.

The HTML is cleaned when it is loaded and when it is pasted, and no script in it can run in the editor. Clean it on your server all the same before you show it on a web page: a server cannot know what sent it.

## Options

`useEditora(options)`:

| Option | |
| --- | --- |
| `initialHTML` | The document to start with. Later, use `editor.setHTML()`. |
| `editable` | `false` to read only. Links can then be tapped: see `onLinkPress`. |
| `placeholder` | Shown while the document is empty. |
| `theme` | `light` (default), `dark`, or `auto` to follow the phone. The bars follow it. |
| `contentCSS` | CSS for the document, for example `.editora-content { font-family: Georgia; font-size: calc(18px * var(--editora-text-scale)); }`, where the variable is the text size set on an iPhone. It wins over the editor's own. |
| `trackChanges` | `{ author, enabled, role }`. Read once, at the start. With `role: 'reviewer'` every change is a suggestion. |
| `onChange(html)` | The document changed. |
| `onReady()` | The editor can be used. Commands sent earlier are kept until then. |
| `onLinkPress(url)` | A link was tapped in a read-only editor. |
| `onError(message)` | The editor could not start, or a command was refused, such as a link without a valid address. |

`<EditoraView>` fills the space it has. With `autoHeight` it grows with the text, between `minHeight` and `maxHeight`. `accessibilityLabel` is what a screen reader calls it.

## Commands

```ts
editor.run('bold');
editor.run('setLink', { url: 'https://example.com', text: 'Example' });
editor.run('insertImage', { url: 'https://example.com/cat.jpg', alt: 'A cat asleep', width: 240 });
editor.setHTML('<p>New text</p>');
editor.focus();
editor.blur();
```

`bold`, `italic`, `underline`, `strikethrough`, `clearFormatting`, `paragraph`, `heading1` to `heading3`, `bulletList`, `orderedList`, `indent`, `outdent`, `blockquote`, `setLink`, `removeLink`, `insertImage`, `undo`, `redo`, `toggleTrackChanges`, `nextChange`, `previousChange`, `acceptChange`, `rejectChange`, `acceptAllChanges`, `rejectAllChanges`.

`useEditorState(editor)` tells what the caret is in, for a toolbar of your own.

## Pictures

The toolbar shows a picture button when you give it `onImagePress`. Let the user pick one, upload it, and insert its address:

```tsx
<EditoraToolbar
  editor={editor}
  onImagePress={async () => {
    const picture = await pickAndUpload(); // yours
    if (picture) editor.run('insertImage', { url: picture.url, alt: picture.description });
  }}
/>
```

The address has to start with `https://` (or `http://`), or be a `data:image` one. A `file://` address is refused: it would mean nothing on another phone. `alt` describes the picture for people who cannot see it; use `''` for one that only decorates.

## The bars

```tsx
<EditoraToolbar
  editor={editor}
  items={['bold', 'italic', 'link', { key: 'mention', label: 'Mention', onPress: openMentions }, 'hideKeyboard']}
  labels={{ bold: 'Fett', italic: 'Kursiv', link: 'Link', hideKeyboard: 'Tastatur schließen' }}
  colors={{ activeText: '#7c3aed', activeBackground: '#ede9fe' }}
/>
```

Keep `hideKeyboard` in the list: an iPhone has no other way to close the keyboard. The review bar takes `labels` and `colors` too, and `canResolve={false}` for people who may not decide.

## Not there yet

Editing tables (they are shown and kept), video and files, mentions, comments, and writing together live.

## Working on it

```bash
npm run build          # the page, then the package
npm test               # the native side
npm run check:page     # the page, in Chromium and WebKit through Playwright
npm run build:icons    # after a change of icons
```

Build again after a change in `web/` or in the plugins the page uses. The checks do not replace trying it on a phone: keyboards rewrite the word before the caret as people type, and each does it in its own way.
