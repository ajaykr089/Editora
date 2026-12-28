// A form that comes from example/server.mjs, in the language of the phone. Expo app: put this in App.js.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Button, SafeAreaView, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Form, filesIn, mapFiles } from '@editora/react-native-forms';
import { expoDevice } from '@editora/react-native-forms/expo';

/** The address of your computer in your network. The Android emulator calls it 10.0.2.2, the iPhone simulator localhost. */
const SERVER = 'http://localhost:4000';

const device = expoDevice({ ImagePicker });

export default function App() {
  const [form, setForm] = useState(null);
  const [failed, setFailed] = useState(false);
  const [sent, setSent] = useState(false);
  /** The same for every attempt, so that the server keeps these answers once. */
  const [id, setId] = useState(newId);

  const load = useCallback(() => {
    setFailed(false);
    fetch(`${SERVER}/form`).then((answer) => (answer.ok ? answer.json() : Promise.reject(new Error(String(answer.status))))).then(setForm).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (!form || sent) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>
        {sent ? <Text testID="sent" style={{ textAlign: 'center', fontSize: 18 }}>Thank you!</Text> : failed ? <Text style={{ textAlign: 'center' }}>The form could not be loaded.</Text> : <ActivityIndicator />}
        {sent ? <Button title="Another one" onPress={() => { setId(newId()); setSent(false); }} /> : failed ? <Button title="Try again" onPress={load} /> : null}
      </SafeAreaView>
    );
  }
  const send = async (answers) => {
    // The photos first. The server says where each of them is now.
    const addresses = new Map();
    for (const { at, file } of filesIn(form, answers)) {
      if (!uploaded.has(file.uri)) uploaded.set(file.uri, await upload(file));
      addresses.set(at, uploaded.get(file.uri));
    }
    const body = JSON.stringify({ id, version: form.version, answers: mapFiles(form, answers, (file, at) => ({ ...file, uri: addresses.get(at) })) });
    const answer = await fetch(`${SERVER}/answers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
    const said = await answer.json();
    // These go to their fields.
    if (answer.status === 422) return { errors: said.errors };
    if (!answer.ok) throw new Error(said.error);
    setSent(true);
  };
  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={{ flex: 1 }}><Form form={form} device={device} onSubmit={send} /></View>
    </SafeAreaView>
  );
}

/** Photos that are already on the server, so that another try does not send them again. */
const uploaded = new Map();
async function upload(file) {
  const photo = await (await fetch(file.uri)).blob();
  const answer = await fetch(`${SERVER}/photos`, { method: 'POST', headers: { 'content-type': file.type }, body: photo });
  const said = await answer.json();
  if (!answer.ok) throw new Error(said.error);
  return said.url;
}

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
