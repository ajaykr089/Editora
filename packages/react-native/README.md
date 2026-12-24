# @editora/react-native

**Prototype. Not published.** The Editora editor for React Native, with a native toolbar and track changes.

The editor runs in a WebView. Its page is built into the package as one string, so it works offline and loads nothing from the network. The toolbar and the review bar are React Native views, above the keyboard.

```tsx
import { EditoraReviewBar, EditoraToolbar, EditoraView, useEditora } from '@editora/react-native';

function Note() {
  const editor = useEditora({
    initialHTML: '<p>Hello</p>',
    placeholder: 'Write something',
    trackChanges: { author: 'Ana', enabled: true },
    onChange: (html) => save(html),
  });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <EditoraView editor={editor} style={{ flex: 1 }} />
      <EditoraReviewBar editor={editor} />
      <EditoraToolbar editor={editor} />
    </KeyboardAvoidingView>
  );
}
```

Leave room under the toolbar for the system's own bar, or Android's navigation buttons cover it and take its taps. With `react-native-safe-area-context`, put a `<View style={{ height: useSafeAreaInsets().bottom }} />` after the `KeyboardAvoidingView`, as the example app does.

It needs `react-native-webview`. A complete app is in [`examples/react-native-expo`](../../examples/react-native-expo).

## What it does

Bold, italic, underline, strikethrough, headings, lists, quotes, links, undo and redo. Suggestions as you type, with accept and reject. HTML in and out. A height that follows the text (`autoHeight`).

Not there: tables, pictures and other media, collaboration, and Expo for web.

## Working on it

```bash
npm run build
```

builds the page, then the package. The page has to be rebuilt after a change in `web/` or in the plugins it uses.

```bash
node scripts/check-page.mjs
```

drives the page in Chromium and WebKit through Playwright. That does not replace trying it on a phone: Android keyboards rewrite the word before the caret as people type, and each does it in its own way.
