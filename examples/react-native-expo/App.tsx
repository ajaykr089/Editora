import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditoraReviewBar, EditoraToolbar, EditoraView, useEditora, useEditorState } from '@editora/react-native';

const TIME = '2026-12-20T09:30:00.000Z';
const CONTENT = [
  '<h2>Launch notes</h2>',
  '<p>The editor runs <strong>offline</strong> inside the app. ',
  `It starts <span class="rte-track-delete" data-track-change="delete" data-track-author="Priya" data-track-time="${TIME}">slowly</span>`,
  `<span class="rte-track-insert" data-track-change="insert" data-track-author="Priya" data-track-time="${TIME}">quickly</span> on most phones.</p>`,
  '<ul><li>Bold, headings, lists and <a href="https://editorakit.dev">links</a></li><li>Track changes</li></ul>',
].join('');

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
  const editor = useEditora({
    initialHTML: CONTENT,
    placeholder: 'Write something…',
    trackChanges: { author: 'You', enabled: true },
    onReady: () => setStartup(Date.now() - startedAt),
    onError: (message) => console.warn('Editora:', message),
  });
  const { trackChanges } = useEditorState(editor);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.editor} behavior="padding">
        <View style={styles.header}>
          <Text style={styles.title}>{startup === null ? 'Starting…' : `Ready in ${startup} ms`}</Text>
          <Pressable accessibilityRole="button" onPress={() => editor.run('toggleTrackChanges')} style={styles.action}>
            <Text style={styles.actionText}>{trackChanges ? 'Suggesting' : 'Editing'}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => (html === null ? editor.getHTML().then(setHtml) : setHtml(null))}
            style={styles.action}
          >
            <Text style={styles.actionText}>{html === null ? 'Show HTML' : 'Hide HTML'}</Text>
          </Pressable>
        </View>
        {html !== null && (
          <ScrollView style={styles.html}>
            <Text selectable testID="html">{html}</Text>
          </ScrollView>
        )}
        <EditoraView editor={editor} />
        <EditoraReviewBar editor={editor} />
        <EditoraToolbar editor={editor} />
      </KeyboardAvoidingView>
      {/* Android draws its navigation buttons over the app. The keyboard covers this strip when it opens. */}
      <View style={[styles.navigation, { height: insets.bottom }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fff' },
  editor: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#d4d4d8' },
  title: { flex: 1, color: '#52525b' },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  actionText: { color: '#1d4ed8', fontWeight: '600' },
  html: { maxHeight: 160, backgroundColor: '#f4f4f5', padding: 12 },
  navigation: { backgroundColor: '#f4f4f5' },
});
