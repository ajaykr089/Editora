import { EditoraToolbar, EditoraView, useEditora, useEditorState } from '@editora/react-native';
import { AIReviewModal } from '@editora/react-native-ai-review';
import { useDraft } from '@editora/react-native-drafts';
import { CameraIcon } from '@editora/react-native-icons/icons/camera';
import { ImageIcon } from '@editora/react-native-icons/icons/image';
import { SparklesIcon } from '@editora/react-native-icons/icons/sparkles';
import { Alert, Button, IconButton, Menu, useEditoraProps, useToastOffset, useTheme, useToast } from '@editora/react-native-ui';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardPage } from '@/KeyboardPage';
import { Page } from '@/Page';
import { clock } from '@/clock';
import { NOTICE, PRESETS, provider } from '@/data/ai';
import { useJob } from '@/data/jobs';
import { PEOPLE } from '@/data/people';
import { drafts, getReport, saveReport } from '@/data/reports';
import { takePhotos, type PhotoSource } from '@/photos';

export default function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const job = useJob(id);
  if (!job) return <Page><Alert tone="warning" title="This job is not there any more" /></Page>;
  return <Writer key={id} id={id} />;
}

function Writer({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // What was saved when the screen opened. The text itself lives in the editor.
  const [{ html: saved }] = useState(() => getReport(id));
  const [saving, setSaving] = useState(false);
  const [toolbar, setToolbar] = useState(0);
  useToastOffset(toolbar);
  const [choosing, setChoosing] = useState(false);
  /** What the AI is asked to correct. */
  const [reviewed, setReviewed] = useState<string | null>(null);
  const answer = useRef<(source: PhotoSource | null) => void>(undefined);

  const looks = useEditoraProps();
  const editor = useEditora({
    ...looks.editor,
    initialHTML: saved,
    placeholder: 'What did you find, and what did you do?',
    onChange: (html) => draft.save(html),
    onError: (message) => toast.show({ message, tone: 'danger' }),
    // Without `upload` the photos are kept in the text itself, so they are there without a connection.
    images: {
      pick: async ({ multiple }) => {
        const source = await new Promise<PhotoSource | null>((resolve) => {
          answer.current = resolve;
          setChoosing(true);
        });
        return source && takePhotos(source, { multiple, embedded: true });
      },
    },
    mentions: { items: PEOPLE },
  });
  const draft = useDraft(drafts, id, { saved, read: () => editor.getHTML() });
  const { uploading } = useEditorState(editor);

  const save = async () => {
    setSaving(true);
    try {
      // The newest text: `onChange` comes a moment after the last letter.
      await draft.submit(await editor.getHTML(), (html) => saveReport(id, html));
      router.back();
    } catch (error) {
      console.warn('Save', error);
      setSaving(false);
      toast.show({ message: 'The report could not be saved. Please try again.', tone: 'danger' });
    }
  };

  const correct = async () => {
    // Fails when the editor has not started yet, on a very slow phone.
    const html = await editor.getHTML().catch(() => null);
    if (html) setReviewed(html);
    else toast.show(html === null ? { message: 'The editor is not ready yet. Try again.', tone: 'warning' } : { message: 'Write something first', tone: 'info' });
  };
  const apply = async (html: string) => {
    const from = reviewed!;
    setReviewed(null);
    // As one step for Undo, and not over something that was written since.
    if (await editor.replaceHTML(html, { from }).catch(() => false)) toast.show({ message: 'The text is corrected', tone: 'success', action: { label: 'Undo', onPress: () => editor.run('undo') } });
    else toast.show({ message: 'The changes were not taken over, because the text is another one now', tone: 'warning' });
  };

  return (
    <KeyboardPage>
      <Stack.Screen options={{ title: 'Report', headerRight: () => (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <IconButton icon={SparklesIcon} label="Correct with AI" variant="ghost" disabled={uploading > 0} onPress={correct} />
            <Button size="sm" variant="ghost" loading={saving} disabled={uploading > 0} onPress={save}>Save</Button>
          </View>
        ) }} />
      {draft.found ? (
        <View style={{ padding: 12 }}>
          <Alert
            tone="info"
            title={`You have text from ${clock(draft.found.savedAt)} that was not saved`}
            actions={
              <>
                <Button size="sm" onPress={() => editor.setHTML(draft.restore() ?? saved)}>Go on with it</Button>
                <Button size="sm" variant="ghost" onPress={() => draft.dismiss()}>Remove it</Button>
              </>
            }
          />
        </View>
      ) : null}
      <Menu
        visible={choosing}
        onClose={() => setChoosing(false)}
        // Runs after the action that was chosen, if there was one.
        onClosed={() => setTimeout(() => answer.current?.(null))}
        title="Add a photo"
        items={[
          { label: 'Take a photo', icon: CameraIcon, onPress: () => answer.current?.('camera') },
          { label: 'Choose from the gallery', icon: ImageIcon, onPress: () => answer.current?.('gallery') },
        ]}
      />
      <AIReviewModal
        visible={reviewed !== null}
        html={reviewed ?? ''}
        provider={provider}
        presets={PRESETS}
        customInstruction={false}
        notice={NOTICE}
        onApply={apply}
        onClose={() => setReviewed(null)}
        insets={insets}
        {...looks.aiReview}
      />
      <EditoraView editor={editor} accessibilityLabel="Report" />
      <View onLayout={({ nativeEvent }) => setToolbar(nativeEvent.layout.height)}>
        <EditoraToolbar editor={editor} />
      </View>
      <View style={{ height: insets.bottom, backgroundColor: colors.surface }} />
    </KeyboardPage>
  );
}
