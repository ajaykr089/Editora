---
title: Build a notes app with React Native and Expo
sidebar_label: Build a notes app
sidebar_position: 2
description: "Step by step: an Expo notes app that shows rich text, improves it with AI, shares it as PDF or Word and imports Word files, with a light and a dark theme."
keywords: [react native tutorial, expo tutorial, notes app, rich text, pdf export, ai]
---

# Build a notes app

You will build an app that lists notes, shows them with their formatting, lets AI improve them, shares them as PDF, Word or
Markdown, and imports Word files. It takes five files.

![The note list, a note, and the AI review with one change to accept or reject](/img/react-native/notes-app.webp)

## 1. Make the app

```bash
npx create-expo-app@latest notes --template blank-typescript
cd notes
npx expo install react-native-svg react-native-safe-area-context expo-file-system expo-sharing
npm install @editora/react-native-viewer @editora/react-native-ai-review @editora/react-native-documents @editora/react-native-ui @editora/react-native-icons
```

## 2. Some notes

A note is an id and the HTML the editor saved.

```ts title="notes.ts"
export type Note = { id: string; html: string };

// What the Editora editor saves is HTML. Yours comes from your server or the phone's storage.
export const NOTES: Note[] = [
  {
    id: '1',
    html: `<h1>Team trip to Lisbon</h1>
<p>We was in Lisbon for <strong>three day</strong> and met the new team. Thanks to <span class="rte-mention" data-mention-id="4">@Ana Lee</span> for organise everything!</p>
<h2>What we agreed</h2>
<ul data-type="checklist"><li data-type="checklist-item" data-checked="true">Move the office to <a href="https://example.com">the river</a></li><li data-type="checklist-item" data-checked="false">Hire two designer until May</li></ul>
<table><tbody><tr><th>Day</th><th>Plan</th></tr><tr><td>Monday</td><td>Workshop</td></tr><tr><td>Tuesday</td><td>Customer visits</td></tr></tbody></table>
<blockquote><p>The best meeting was the one on the boat.</p></blockquote>`,
  },
  { id: '2', html: '<h1>Reading list</h1><p>Three books for the winter, and one to finish before that.</p>' },
  { id: '3', html: '<h1>Questions for the plumber</h1><ol><li>Why is the kitchen tap so loud?</li><li>Can the boiler move to the cellar?</li></ol>' },
];
```

## 3. The list

`toPlainText` from the viewer gives the title and the first words. The **Import** button opens a Word, Markdown, HTML or
text file and turns it into a note.

```tsx title="NoteList.tsx"
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DocumentError, importDocument } from '@editora/react-native-documents';
import { pickDocument } from '@editora/react-native-documents/expo';
import { FileIcon } from '@editora/react-native-icons/icons/file';
import { UploadIcon } from '@editora/react-native-icons/icons/upload';
import { Button, Heading, ListItem, Separator, useTheme, useToast } from '@editora/react-native-ui';
import { toPlainText } from '@editora/react-native-viewer';
import type { Note } from './notes';

type Props = { notes: Note[]; onOpen: (id: string) => void; onImport: (html: string) => void };

export function NoteList({ notes, onOpen, onImport }: Props) {
  const { colors } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setBusy(true);
    try {
      const picked = await pickDocument();
      if (picked) onImport((await importDocument(picked)).html);
    } catch (error) {
      toast.show({ tone: 'danger', message: error instanceof DocumentError ? error.message : 'The file could not be opened.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingTop: top + 16, paddingBottom: bottom + 16 }}
      ListHeaderComponent={
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16 }}>
          <Heading level={1}>Notes</Heading>
          <Button size="sm" variant="soft" icon={UploadIcon} loading={busy} onPress={open}>Import</Button>
        </View>
      }
      data={notes}
      keyExtractor={(note) => note.id}
      ItemSeparatorComponent={Separator}
      renderItem={({ item }) => {
        const [title, ...rest] = toPlainText(item.html, { maxLength: 120 }).split('\n').filter(Boolean);
        return <ListItem title={title ?? 'New note'} description={rest.join(' ')} leading={FileIcon} onPress={() => onOpen(item.id)} />;
      }}
    />
  );
}
```

`DocumentError` has a message written for people, such as that the file has a password.

## 4. One note

The viewer draws the note, a menu shares it, and the review changes it. Every change can be undone, because the old HTML is
kept in the toast's action.

```tsx title="NoteScreen.tsx"
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AIReviewModal, createServerProvider } from '@editora/react-native-ai-review';
import { exportDocument, type ExportFormat } from '@editora/react-native-documents';
import { shareDocument } from '@editora/react-native-documents/expo';
import { ArrowLeftIcon } from '@editora/react-native-icons/icons/arrow-left';
import { ShareIcon } from '@editora/react-native-icons/icons/share';
import { SparklesIcon } from '@editora/react-native-icons/icons/sparkles';
import { TrashIcon } from '@editora/react-native-icons/icons/trash';
import { Button, IconButton, Menu, useTheme, useToast } from '@editora/react-native-ui';
import { EditoraContent } from '@editora/react-native-viewer';
import type { Note } from './notes';

const provider = createServerProvider({ url: 'https://api.example.com/ai-review' });

type Props = {
  note: Note;
  onChange: (html: string) => void;
  /** Deletes the note, and returns what brings it back. */
  onDelete: () => () => void;
  onBack: () => void;
};

export function NoteScreen({ note, onChange, onDelete, onBack }: Props) {
  const { colors, mode, tones } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [reviewing, setReviewing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);

  const share = async (format: ExportFormat) => {
    setBusy(true);
    try {
      await shareDocument(await exportDocument(note.html, format));
    } catch {
      toast.show({ tone: 'danger', message: 'The file could not be made.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 8 }}>
        <IconButton icon={ArrowLeftIcon} label="Back" onPress={onBack} />
        <View style={{ flex: 1 }} />
        <IconButton icon={ShareIcon} label="Share" loading={busy} onPress={() => setSharing(true)} />
        <IconButton icon={TrashIcon} label="Delete" onPress={() => { const undo = onDelete(); toast.show({ message: 'Note deleted', action: { label: 'Undo', onPress: undo } }); }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 16 }}>
        <EditoraContent html={note.html} colorScheme={mode} theme={{ colors: { background: colors.background, link: tones.primary.text } }} />
      </ScrollView>

      <View style={{ padding: 16 }}>
        <Button icon={SparklesIcon} onPress={() => setReviewing(true)}>Improve with AI</Button>
      </View>

      <Menu
        visible={sharing}
        onClose={() => setSharing(false)}
        title="Share as"
        items={[
          { label: 'PDF', onPress: () => share('pdf') },
          { label: 'Word', onPress: () => share('word') },
          { label: 'Markdown', onPress: () => share('markdown') },
        ]}
      />
      <AIReviewModal
        visible={reviewing}
        html={note.html}
        provider={provider}
        colorScheme={mode}
        insets={insets}
        notice="Your text is sent to Example AI."
        onApply={(html, { accepted }) => {
          const before = note.html;
          onChange(html);
          setReviewing(false);
          toast.show({ tone: 'success', message: `${accepted} changes applied`, action: { label: 'Undo', onPress: () => onChange(before) } });
        }}
        onClose={() => setReviewing(false)}
      />
    </View>
  );
}
```

## 5. Put it together

```tsx title="App.tsx"
import { useState } from 'react';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconProvider } from '@editora/react-native-icons/provider';
import { UIProvider, useTheme } from '@editora/react-native-ui';
import { NoteList } from './NoteList';
import { NoteScreen } from './NoteScreen';
import { NOTES, type Note } from './notes';

function Notes() {
  const { colors } = useTheme();
  const [notes, setNotes] = useState(NOTES);
  const [openId, setOpenId] = useState<string>();
  const open = notes.find((note) => note.id === openId);

  const add = (html: string) => {
    const note: Note = { id: String(Date.now()), html };
    setNotes((now) => [note, ...now]);
    setOpenId(note.id);
  };
  const change = (id: string, html: string) => setNotes((now) => now.map((note) => (note.id === id ? { ...note, html } : note)));

  return (
    <IconProvider color={colors.text} size={22}>
      {open ? (
        <NoteScreen
          note={open}
          onChange={(html) => change(open.id, html)}
          onDelete={() => { setNotes(notes.filter((note) => note !== open)); setOpenId(undefined); return () => setNotes(notes); }}
          onBack={() => setOpenId(undefined)}
        />
      ) : (
        <NoteList notes={notes} onOpen={setOpenId} onImport={add} />
      )}
    </IconProvider>
  );
}

function Themed() {
  return (
    <UIProvider theme={{ colors: { primary: '#2f5bea' } }} insets={useSafeAreaInsets()}>
      <Notes />
    </UIProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Themed />
    </SafeAreaProvider>
  );
}
```

`UIProvider` gives all components one theme and follows the phone's light or dark mode. `IconProvider` gives the icons that
stand alone the same color. For dark mode, set `"userInterfaceStyle": "automatic"` in `app.json`.

```bash
npx expo start
```

## 6. Connect a model

The review needs an address to send the text to. Keep the key of your AI service on a server, never in the app. In a
Next.js app, this is the whole endpoint:

```ts title="app/api/ai-review/route.ts"
import { createAIReviewHandler, ollamaCloudProvider } from '@editora/ai-review/server';

export const POST = createAIReviewHandler({
  providers: { ollama: ollamaCloudProvider(process.env.OLLAMA_API_KEY) },
  authorize: (request) => isSignedIn(request), // yours: who may use it
});
```

To try it without a server, use [Ollama on your computer](./ai-review.md#try-it-with-ollama-on-your-computer).

## 7. Let people write

So far the notes are read only. The [editor](./editor.md) changes that with one more screen:

```bash
npx expo install react-native-webview
npm install @editora/react-native
```

```tsx title="NoteEditor.tsx"
import { useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditoraToolbar, EditoraView, useEditora } from '@editora/react-native';
import { Button, useTheme, useToast } from '@editora/react-native-ui';

export function NoteEditor({ html, onDone }: { html: string; onDone: (html: string) => void }) {
  const { colors } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const editor = useEditora({ initialHTML: html, theme: 'auto' });

  const done = async () => {
    setSaving(true);
    try {
      onDone(await editor.getHTML());
    } catch {
      setSaving(false);
      toast.show({ tone: 'danger', message: 'The note could not be saved. Try again.' });
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: top }}>
      <View style={{ alignItems: 'flex-end', padding: 8 }}>
        <Button size="sm" loading={saving} onPress={done}>Done</Button>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <EditoraView editor={editor} />
        <EditoraToolbar editor={editor} />
      </KeyboardAvoidingView>
      <View style={{ height: bottom }} />
    </View>
  );
}
```

In `NoteScreen.tsx`, give the header an edit button and show the editor instead of the note while it is on:

```tsx title="NoteScreen.tsx"
import { EditIcon } from '@editora/react-native-icons/icons/edit';
import { NoteEditor } from './NoteEditor';

// with the other states
const [editing, setEditing] = useState(false);

// before the big return
if (editing) return <NoteEditor html={note.html} onDone={(html) => { onChange(html); setEditing(false); }} />;

// next to the Share button
<IconButton icon={EditIcon} label="Edit" onPress={() => setEditing(true)} />
```

## Where to go from here

- Keep the notes: save the HTML with `expo-sqlite`, or on your server.
- Pictures in PDF and Word files: pass [`loadImage` and `convertImage`](./documents.md#pictures).
- Your own look: [colors, radius and fonts](./ui.md#theme) in one place.
- Writing on the web: the [React editor](../packages/react.md) reads and saves the same HTML.
