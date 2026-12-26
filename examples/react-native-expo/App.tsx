import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { EditoraPresence, EditoraReviewBar, EditoraToolbar, EditoraView, useEditora, useEditorState, filterMentions, type AudioRecorder, type CommentThread, type MentionItem, type PickedAudio, type PickedFile, type PickedImage, type PickedVideo, type UploadContext } from '@editora/react-native';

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

/** Where `npm run storage` listens. Without it, the example has nowhere to store anything, and says so. */
const STORAGE = process.env.EXPO_PUBLIC_UPLOAD_URL;
const NOT_STORED = 'https://example.com/not-stored/';
/** Without a storage, a video or a recording is kept in the note itself, which gets slow with a large one. */
const LARGEST = 12_000_000;

/** Sends a file to the storage. Yours will want a signed address or a token; the rest is the same. */
function send(uri: string, name: string, type: string, { onProgress, signal }: UploadContext): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${STORAGE}/${encodeURIComponent(name)}`);
    request.setRequestHeader('Content-Type', type);
    request.upload.onprogress = ({ loaded, total }) => total > 0 && onProgress(loaded / total);
    request.onload = () => (request.status === 201 ? resolve(JSON.parse(request.responseText).url) : reject(new Error(`The storage answered ${request.status}.`)));
    request.onerror = () => reject(new Error('The storage could not be reached.'));
    signal.addEventListener('abort', () => request.abort());
    // A pasted or cropped photo is no file on the phone: its address is the photo itself.
    if (uri.startsWith('data:')) request.send(Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), (letter) => letter.charCodeAt(0)).buffer);
    else request.send({ uri, name, type } as unknown as Blob);
  });
}

/** Stands in for sending something, where there is no storage. */
async function pretend({ onProgress, signal }: UploadContext): Promise<void> {
  for (let step = 1; step <= 20; step += 1) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    if (signal.aborted) throw new Error('Cancelled');
    onProgress(step / 20);
  }
}

async function upload(image: PickedImage, context: UploadContext): Promise<string> {
  const type = image.mimeType ?? 'image/jpeg';
  if (STORAGE) return send(image.uri, image.fileName ?? 'photo.jpg', type, context);
  await pretend(context);
  return `data:${type};base64,${image.base64}`;
}

async function pickVideo(): Promise<PickedVideo[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'videos', videoExportPreset: ImagePicker.VideoExportPreset.MediumQuality });
  return result.canceled ? null : result.assets;
}

async function uploadVideo(video: PickedVideo, context: UploadContext): Promise<string> {
  // iPhones film in QuickTime files. Their type says so, and Android plays most of them as MP4.
  const type = video.mimeType ?? 'video/mp4';
  if (STORAGE) return send(video.uri, video.fileName ?? 'video.mp4', type, context);
  return keep(video.uri, type === 'video/quicktime' ? 'video/mp4' : type, context);
}

async function keep(uri: string, type: string, context: UploadContext): Promise<string> {
  const file = new File(uri);
  if ((file.size ?? 0) > LARGEST) {
    Alert.alert('This is too large to try here', 'The example has no storage, so it keeps videos and recordings in the note itself, up to 12 MB. Your app would send it to your server.');
    throw new Error('Too large to keep in the note.');
  }
  await pretend(context);
  return `data:${type};base64,${await file.base64()}`;
}

/** Records with expo-audio, as an MPEG-4 file that every browser plays. */
function useRecord(): () => Promise<AudioRecorder> {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  return async () => {
    if (!(await requestRecordingPermissionsAsync()).granted) throw new Error('The microphone is not allowed. You can change that in the settings.');
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    // An iPhone plays everything quietly, as in a call, until this is off again.
    const end = async () => {
      if (recorder.isRecording || recorder.currentTime > 0) await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
    };
    await recorder.prepareToRecordAsync();
    recorder.record();
    return {
      pause: () => recorder.pause(),
      resume: () => recorder.record(),
      cancel: end,
      stop: async () => {
        await end();
        if (!recorder.uri) throw new Error('Nothing was recorded.');
        return { uri: recorder.uri, mimeType: 'audio/mp4', fileName: 'recording.m4a', fileSize: new File(recorder.uri).size };
      },
    };
  };
}

async function pickAudio({ multiple }: { multiple: boolean }): Promise<PickedAudio[] | null> {
  const result = await DocumentPicker.getDocumentAsync({ multiple, type: 'audio/*' });
  return result.canceled ? null : result.assets.map(({ uri, name, mimeType, size }) => ({ uri, fileName: name, mimeType, fileSize: size }));
}

async function uploadAudio(audio: PickedAudio, context: UploadContext): Promise<string> {
  const type = audio.mimeType ?? 'audio/mp4';
  return STORAGE ? send(audio.uri, audio.fileName ?? 'recording.m4a', type, context) : keep(audio.uri, type, context);
}

async function pickFiles({ multiple }: { multiple: boolean }): Promise<PickedFile[] | null> {
  const result = await DocumentPicker.getDocumentAsync({ multiple });
  return result.canceled ? null : result.assets;
}

async function uploadFile(file: PickedFile, context: UploadContext): Promise<string> {
  if (STORAGE) return send(file.uri, file.name, file.mimeType ?? 'application/octet-stream', context);
  await pretend(context);
  return NOT_STORED + encodeURIComponent(file.name);
}

function openLink(url: string): void {
  if (url.startsWith(NOT_STORED)) Alert.alert('Not stored', 'The example has no storage, so there is no file to open. In your app, this opens the address your upload returned.');
  else void Linking.openURL(url).catch(() => Alert.alert('This link could not be opened', url));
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

/** Where `npm run collab` listens. With it, everyone who opens the example writes in the same note. */
const COLLAB = process.env.EXPO_PUBLIC_COLLAB_URL;
const ROOM = 'launch-notes';
/** Stands in for signing in: a name for each kind of phone. */
const ME = !COLLAB ? 'You' : Platform.OS === 'ios' ? 'Ines' : 'Arun';

async function fetchToken(): Promise<string> {
  const response = await fetch(`${COLLAB}/token?room=${ROOM}&name=${ME}`);
  if (!response.ok) throw new Error(`No token: ${response.status}`);
  return response.text();
}

/** Keeps what could not be sent, so that closing the app without a connection loses nothing. */
const unsentIn = (room: string) => new File(Paths.document, `unsent-${room}.json`);
const unsent = {
  load: async (room: string) => (unsentIn(room).exists ? unsentIn(room).text() : null),
  save: (room: string, state: string | null) => {
    if (state !== null) unsentIn(room).write(state);
    else if (unsentIn(room).exists) unsentIn(room).delete();
  },
};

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
  const record = useRecord();
  const editor = useEditora({
    theme: 'auto',
    initialHTML: CONTENT,
    placeholder: 'Write something…',
    trackChanges: { author: ME, enabled: true },
    collaboration: COLLAB ? { url: COLLAB.replace(/^http/, 'ws'), room: ROOM, token: fetchToken, storage: unsent } : undefined,
    images: { pick, upload },
    videos: { pick: pickVideo, upload: uploadVideo },
    audio: { record, pick: pickAudio, upload: uploadAudio },
    files: { pick: pickFiles, upload: uploadFile },
    mentions: { search: findPeople, onPress: ({ text }) => Alert.alert(text) },
    comments: {
      currentUser: { id: ME.toLowerCase(), name: ME },
      initialThreads: COMMENTS,
      // Save them here, together with the HTML.
      onChange: (threads, { reason }) => console.log(`${reason}: ${threads.length} comments`),
    },
    onReady: () => setStartup(Date.now() - startedAt),
    onLinkPress: openLink,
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
        {COLLAB && <EditoraPresence editor={editor} />}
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
