// Test app for photos, signatures, bar codes, drafts with photos and sending later. The upload is only acted here.
import { useEffect, useRef, useState } from 'react';
import { BackHandler, I18nManager, Pressable, ScrollView, Text, useColorScheme, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import * as Camera from 'expo-camera';
import * as FileSystem from 'expo-file-system';
import * as signature from '@editora/react-native-signature';
import { createDrafts, createOutbox, permanent } from '@editora/react-native-drafts';
import { answersOf, DraftForm, filesIn, formSender, sendLater, SendingList } from '@editora/react-native-forms';
import { expoDevice, expoFiles } from '@editora/react-native-forms/expo';

const device = { ...expoDevice({ ImagePicker, DocumentPicker, Location, Camera, FileSystem }), signature };
const drafts = createDrafts({ storage: AsyncStorage });
const pause = (time) => new Promise((done) => setTimeout(done, time));
let sentTo;
const outbox = createOutbox({
  storage: AsyncStorage,
  files: expoFiles(FileSystem, 'outbox'),
  network: (listener) => NetInfo.addEventListener(({ isConnected }) => listener(isConnected !== false)),
  handlers: {
    visit: formSender({
      upload: async (file, { onProgress }) => {
        const real = new FileSystem.File(file.uri);
        if (!real.exists) throw new Error('The file is gone: ' + file.name);
        for (let part = 0; part < 5; part++) { await pause(700); onProgress(part / 5); }
        return `https://example.com/${file.name}#${real.size}`;
      },
      send: async (answers) => { await pause(500); if (answers.plate === 'X') throw permanent('This plate is not known.'); sentTo?.(answers); },
    }),
  },
});
const form = { title: 'Vehicle return', version: 1, pages: [
  { title: 'Vehicle', fields: [
    { name: 'plate', type: 'text', label: 'Number plate', scan: true },
    { name: 'photos', type: 'photo', label: 'Photos', hint: 'From all sides', max: 4, required: true },
    { name: 'papers', type: 'file', label: 'Papers', types: ['application/pdf', 'image/*'], maxSize: 10 },
    { name: 'where', type: 'location', label: 'Where is it?' },
  ] },
  { title: 'Damage', fields: [
    { name: 'damages', type: 'list', label: 'Damages', fields: [{ name: 'what', type: 'text', label: 'What?' }, { name: 'photos', type: 'photo', label: 'Photos', from: 'gallery', max: 2 }] },
    { name: 'driver', type: 'signature', label: 'Driver', required: true },
  ] },
] };
function Main() {
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';
  const handle = useRef(null);
  const [round, setRound] = useState(0);
  const [again, setAgain] = useState(null);
  const [status, setStatus] = useState('');
  const [said, setSaid] = useState('');
  useEffect(() => { sentTo = (answers) => setSaid('Server got: ' + filesIn(form, answers).map(({ at, file }) => `${at}=${file.uri}`).join(' ') + ` signature=${answers.driver?.strokes.length} where=${answers.where?.latitude}`); }, []);
  useEffect(() => { const back = BackHandler.addEventListener('hardwareBackPress', () => handle.current?.back() ?? false); return () => back.remove(); }, []);
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: dark ? '#0b0f19' : '#ffffff', direction: I18nManager.isRTL ? 'rtl' : 'ltr' }}>
      <StatusBar style="auto" />
      <Pressable testID="said" onLongPress={() => I18nManager.forceRTL(!I18nManager.isRTL)} onPress={() => { const folder = (name) => { const at = new FileSystem.Directory(FileSystem.Paths.document, name); return at.exists ? at.list().length : 0; }; setSaid(`kept: forms ${folder('forms')}, outbox ${folder('outbox')}`); }}><Text testID="said-text" style={{ paddingHorizontal: 16, fontSize: 12, color: dark ? '#bbbbbb' : '#444444' }}>{`Draft: ${status}. ${said}`}</Text></Pressable>
      <ScrollView style={{ flexGrow: 0, maxHeight: 220 }} contentContainerStyle={{ paddingHorizontal: 16 }}>
        <SendingList outbox={outbox} onOpen={(job) => { setAgain(job); setRound(round + 1); }} onRemove={(job) => outbox.remove(job.id)} />
      </ScrollView>
      <DraftForm key={round} ref={handle} form={form} drafts={drafts} draftKey={again ? again.id : 'visit'} answers={again ? answersOf(again) : undefined} device={device} summary onDraftStatus={setStatus} bottomInset={insets.bottom}
        onSubmit={async (answers) => { await sendLater(outbox, 'visit', form, answers, { title: `Car ${answers.plate ?? ''}` }); if (again) await outbox.remove(again.id); setAgain(null); setRound((round) => round + 1); }} />
    </View>
  );
}
export default () => <SafeAreaProvider><Main /></SafeAreaProvider>;
