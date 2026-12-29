import { shareDocument, writeTemporaryFile } from '@editora/react-native-documents/expo';
import { ShareIcon } from '@editora/react-native-icons/icons/share';
import { SignatureField, type SignatureHandle } from '@editora/react-native-signature';
import { Alert, Button, Heading, Menu, Text, TextField, useEditoraProps, useToast } from '@editora/react-native-ui';
import { EditoraContentList } from '@editora/react-native-viewer';
import { useLocales } from 'expo-localization';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '@/Page';
import { clock } from '@/clock';
import { toDocument, toFile, type Format } from '@/data/document';
import { changeJob, useJob, type Job } from '@/data/jobs';
import { outbox, useDelivery } from '@/data/outbox';
import { changeReport, useReport } from '@/data/reports';

export default function SignScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const job = useJob(id);
  const { html } = useReport(id);
  if (!job || !html) return <Page><Alert tone="warning" title="There is no report to read" /></Page>;
  return <Reader job={job} />;
}

/** The report as the customer reads it, and signs it below. */
function Reader({ job }: { job: Job }) {
  const report = useReport(job.id);
  const delivery = useDelivery(job.id);
  const looks = useEditoraProps();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const toast = useToast();
  const [locale] = useLocales();
  const signature = useRef<SignatureHandle>(null);
  const [busy, setBusy] = useState<'share' | 'send' | null>(null);
  const [sharing, setSharing] = useState(false);
  const html = useMemo(() => toDocument(job, report), [job, report]);
  const left = job.steps.filter((step) => !step.done).length;
  const closed = !!report.sentAt || !!delivery;
  const signedBy = report.signedBy.trim();

  // The field paints the signature, as only the phone has the letters of a name that was typed.
  const makeFile = async (format: Format) =>
    toFile(format, job, report, (await signature.current?.toPng({ trim: true })) ?? null, { lang: locale.languageTag, letter: locale.measurementSystem === 'us' });
  const share = async (format: Format) => {
    setBusy('share');
    try {
      await shareDocument(await makeFile(format));
    } catch (error) {
      console.warn('Share', error);
      toast.show({ message: 'The file could not be made', tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };
  const send = async () => {
    setBusy('send');
    try {
      const file = await writeTemporaryFile(await makeFile('pdf'));
      // Resolves once it is kept on the phone. When it is sent, is up to the connection.
      await outbox.add('sendReport', { jobId: job.id }, { replace: job.id, files: [file] });
      changeJob(job.id, (before) => ({ ...before, status: 'done' }));
      toast.show({ message: outbox.getState().online ? 'The report is on its way' : 'Kept on this phone, and sent when there is a connection', tone: 'success' });
      router.dismissTo('/');
    } catch (error) {
      console.warn('Send', error);
      toast.show({ message: 'The report could not be kept. Is there space left on the phone?', tone: 'danger' });
      setBusy(null);
    }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Read and sign', headerRight: () => <Button size="sm" variant="ghost" icon={ShareIcon} loading={busy === 'share'} onPress={() => setSharing(true)}>Share</Button> }} />
      <Menu visible={sharing} onClose={() => setSharing(false)} title="Share the report" items={[{ label: 'As PDF', onPress: () => share('pdf') }, { label: 'As a Word file', onPress: () => share('word') }]} />
      <EditoraContentList
        html={html}
        {...looks.viewer}
        listProps={{
          contentInsetAdjustmentBehavior: 'automatic',
          automaticallyAdjustKeyboardInsets: true,
          keyboardShouldPersistTaps: 'handled',
          contentContainerStyle: { padding: 16, paddingBottom: 24 + insets.bottom, width: '100%', maxWidth: 720, alignSelf: 'center' },
          ListFooterComponent: (
            <View style={{ gap: 16, paddingTop: 24 }}>
              <Heading level={2}>Signature</Heading>
              {left && !closed ? <Alert tone="warning">{left === 1 ? 'One step of the checklist is not ticked.' : `${left} steps of the checklist are not ticked.`}</Alert> : null}
              <TextField label="Name of the customer" autoComplete="name" autoCapitalize="words" value={report.signedBy} disabled={closed} onChangeText={(name) => changeReport(job.id, { signedBy: name })} />
              <SignatureField ref={signature} label="Sign here" value={report.signature} disabled={closed} onChange={(drawing) => changeReport(job.id, { signature: drawing })} {...looks.signature} />
              {report.sentAt ? (
                <Alert tone="success">{`Sent, ${clock(report.sentAt)}`}</Alert>
              ) : delivery ? (
                <Alert tone={delivery.tone} title={delivery.text}>{delivery.failed}</Alert>
              ) : (
                <>
                  <Button loading={busy === 'send'} disabled={!report.signature || !signedBy} onPress={send}>Send the report</Button>
                  <Text tone="muted" size="sm">{!report.signature || !signedBy ? 'The customer has to write their name and sign first.' : 'Sample: this app has no server, so nothing leaves your phone.'}</Text>
                </>
              )}
            </View>
          ),
        }}
      />
    </>
  );
}
