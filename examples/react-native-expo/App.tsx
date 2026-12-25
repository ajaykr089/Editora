import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditoraReviewBar, EditoraToolbar, EditoraView, useEditora, useEditorState, filterMentions, type CommentThread, type MentionItem, type PickedImage, type UploadContext } from '@editora/react-native';

const TIME = '2026-12-20T09:30:00.000Z';
const CONTENT = [
  '<h2>Launch notes</h2>',
  '<p>The editor runs <span id="offline-anchor" class="rte-comment-anchor" data-comment-id="offline"><strong>offline</strong></span> inside the app. ',
  `It starts <span class="rte-track-delete" data-track-change="delete" data-track-author="Priya" data-track-time="${TIME}">slowly</span>`,
  `<span class="rte-track-insert" data-track-change="insert" data-track-author="Priya" data-track-time="${TIME}">quickly</span> on most phones.</p>`,
  '<ul><li>Bold, headings, lists and <a href="https://editorakit.dev">links</a></li><li>Track changes</li></ul>',
].join('');

/** Saved next to the HTML, which only holds the text they are about. */
const COMMENTS: CommentThread[] = [
  {
    id: 'offline',
    anchorId: 'offline-anchor',
    quote: 'offline',
    author: { id: 'priya', name: 'Priya Sharma' },
    text: 'Can we say that photos need a connection?',
    createdAt: TIME,
    resolved: false,
    replies: [{ id: 'offline-1', author: { id: 'jose', name: 'José Ortega' }, text: 'Only to be stored. Writing works without.', createdAt: '2026-12-20T10:05:00.000Z' }],
  },
];

/** The gallery or the camera, whichever the user chooses. */
async function pick({ multiple }: { multiple: boolean }): Promise<PickedImage[] | null> {
  const source = await new Promise<'camera' | 'library' | null>((resolve) =>
    Alert.alert('Add a photo', undefined, [
      { text: 'Take a photo', onPress: () => resolve('camera') },
      { text: 'Choose from the gallery', onPress: () => resolve('library') },
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
    ], { cancelable: true, onDismiss: () => resolve(null) }),
  );
  if (!source) return null;
  if (source === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('The camera is not allowed. You can change that in the settings.');
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: 'images', quality: 0.6, base64: true };
  const result = await (source === 'camera'
    ? ImagePicker.launchCameraAsync(options)
    : ImagePicker.launchImageLibraryAsync({ ...options, allowsMultipleSelection: multiple, selectionLimit: multiple ? 10 : 1 }));
  return result.canceled ? null : result.assets;
}

/**
 * Stands in for your server: it takes a moment, and gives the photo itself back as its address. Send `image.uri` to
 * your storage here, and return the `https:` address it answers with.
 */
async function upload(image: PickedImage, { onProgress, signal }: UploadContext): Promise<string> {
  for (let step = 1; step <= 20; step += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (signal.aborted) throw new Error('Cancelled');
    onProgress(step / 20);
  }
  return `data:${image.mimeType ?? 'image/jpeg'};base64,${image.base64}`;
}

const PEOPLE: MentionItem[] = [
  { id: 'priya', label: 'Priya Sharma', meta: 'Design' },
  { id: 'jose', label: 'José Ortega', meta: 'Engineering' },
  { id: 'amina', label: 'Amina Diallo', meta: 'Marketing' },
  { id: 'liu', label: 'Liu Wei', meta: 'Engineering' },
  { id: 'prakash', label: 'Prakash Rao', meta: 'Support' },
  { id: 'sofia', label: 'Sofia Rossi', meta: 'Sales' },
  { id: 'tom', label: 'Tom Becker', meta: 'Legal' },
];

/** Stands in for your server, which would search with `query` and answer with the same fields. */
async function findPeople(query: string): Promise<MentionItem[]> {
  await new Promise((resolve) => setTimeout(resolve, 250));
  return filterMentions(PEOPLE, query);
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Note />
    </SafeAreaProvider>
  );
}

function Note() {
  const insets = useSafeAreaInsets();
  const [html, setHtml] = useState<string | null>(null);
  const [startedAt] = useState(() => Date.now());
  const [startup, setStartup] = useState<number | null>(null);
  const dark = useColorScheme() === 'dark';
  const colors = dark ? DARK : LIGHT;
  const editor = useEditora({
    theme: 'auto',
    initialHTML: CONTENT,
    placeholder: 'Write something…',
    trackChanges: { author: 'You', enabled: true },
    images: { pick, upload },
    mentions: { search: findPeople, onPress: ({ text }) => Alert.alert(text) },
    comments: {
      currentUser: { id: 'you', name: 'You' },
      initialThreads: COMMENTS,
      // Save them here, together with the HTML.
      onChange: (threads, { reason }) => console.log(`${reason}: ${threads.length} comments`),
    },
    onReady: () => setStartup(Date.now() - startedAt),
    onLinkPress: (url) => Linking.openURL(url),
    onError: (message) => console.warn('Editora:', message),
  });
  const { trackChanges } = useEditorState(editor);

  return (
    <View style={[styles.screen, { backgroundColor: colors.page, paddingTop: insets.top }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      <KeyboardAvoidingView style={styles.editor} behavior="padding">
        <View style={[styles.header, { borderBottomColor: colors.line }]}>
          <Text maxFontSizeMultiplier={1.3} style={[styles.title, { color: colors.muted }]}>{startup === null ? 'Starting…' : `Ready in ${startup} ms`}</Text>
          <Pressable accessibilityRole="button" onPress={() => editor.run('toggleTrackChanges')} style={styles.action}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.actionText, { color: colors.action }]}>{trackChanges ? 'Suggesting' : 'Editing'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => (html === null ? editor.getHTML().then(setHtml) : setHtml(null))}
            style={styles.action}
          >
            <Text maxFontSizeMultiplier={1.3} style={[styles.actionText, { color: colors.action }]}>{html === null ? 'Show HTML' : 'Hide HTML'}</Text>
          </Pressable>
        </View>
        {html !== null && (
          <ScrollView style={[styles.html, { backgroundColor: colors.bar }]}>
            <Text selectable testID="html" style={{ color: colors.muted }}>{html}</Text>
          </ScrollView>
        )}
        <EditoraView editor={editor} />
        <EditoraReviewBar editor={editor} />
        <EditoraToolbar editor={editor} />
      </KeyboardAvoidingView>
      {/* Android draws its navigation buttons over the app. The keyboard covers this strip when it opens. */}
      <View style={{ height: insets.bottom, backgroundColor: colors.bar }} />
    </View>
  );
}

const LIGHT = { page: '#fff', bar: '#f4f4f5', line: '#d4d4d8', muted: '#52525b', action: '#1d4ed8' };
const DARK = { page: '#18181b', bar: '#27272a', line: '#3f3f46', muted: '#a1a1aa', action: '#93c5fd' };

const styles = StyleSheet.create({
  screen: { flex: 1 },
  editor: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { flex: 1 },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  actionText: { fontWeight: '600' },
  html: { maxHeight: 160, padding: 12 },
});
