import { EditoraToolbar, EditoraView, useEditora, useEditorState } from '@editora/react-native';
import { useDraft } from '@editora/react-native-drafts';
import { Alert, Button, useEditoraProps, useTheme, useToast } from '@editora/react-native-ui';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useState } from 'react';
import { KeyboardAvoidingView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '@/Page';
import { clock } from '@/clock';
import { useJob } from '@/data/jobs';
import { PEOPLE } from '@/data/people';
import { drafts, getReport, saveReport } from '@/data/reports';
import { pickPhotos } from '@/photos';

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
  const header = useHeaderHeight();
  // What was saved when the screen opened. The text itself lives in the editor.
  const [{ html: saved }] = useState(() => getReport(id));
  const [saving, setSaving] = useState(false);

  const editor = useEditora({
    ...useEditoraProps().editor,
    initialHTML: saved,
    placeholder: 'What did you find, and what did you do?',
    onChange: (html) => draft.save(html),
    onError: (message) => toast.show({ message, tone: 'danger' }),
    // Without `upload` the photos are kept in the text itself, so they are there without a connection.
    images: { pick: pickPhotos },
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

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={header} style={{ flex: 1, backgroundColor: colors.background }}>
      {/* iOS 26 lets the page run on below the header. An editor scrolls by itself, so its first line would be hidden there. */}
      <Stack.Screen options={{ title: 'Report', headerTransparent: false, headerStyle: { backgroundColor: colors.surface }, headerRight: () => <Button size="sm" variant="ghost" loading={saving} disabled={uploading > 0} onPress={save}>Save</Button> }} />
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
      <EditoraView editor={editor} accessibilityLabel="Report" />
      <EditoraToolbar editor={editor} />
      <View style={{ height: insets.bottom, backgroundColor: colors.surface }} />
    </KeyboardAvoidingView>
  );
}
