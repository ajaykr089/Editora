import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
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

// Stands in for a picture the user picked and the app uploaded.
const PICTURE = 'data:image/png;base64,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';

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
        <EditoraToolbar editor={editor} onImagePress={() => editor.run('insertImage', { url: PICTURE, alt: 'Three hills under a sun', width: 240 })} />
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
