import { Composer, type PickedFile } from '@editora/react-native-composer';
import type { DocumentSource } from '@editora/react-native-document-preview';
import { useOutbox } from '@editora/react-native-drafts';
import { CameraIcon } from '@editora/react-native-icons/icons/camera';
import { FileTextIcon } from '@editora/react-native-icons/icons/file-text';
import { ImageIcon } from '@editora/react-native-icons/icons/image';
import { Button, Text, useEditoraProps } from '@editora/react-native-ui';
import { File } from 'expo-file-system';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bubble, ChatPage } from '@/ChatPage';
import { clock } from '@/clock';
import { FilePreview } from '@/FilePreview';
import { uriOf, useChat, writeMessage, type ChatFile, type ChatMessage } from '@/data/chat';
import { outbox } from '@/data/outbox';
import { PEOPLE } from '@/data/people';
import { takePhotos, type PhotoSource } from '@/photos';

const photos = async (source: PhotoSource) =>
  (await takePhotos(source, { multiple: true }))?.map(({ uri, fileName, mimeType, fileSize }): PickedFile => ({ uri, name: fileName ?? undefined, type: mimeType, size: fileSize }));
const document = async (): Promise<PickedFile | null> => {
  const { result } = await File.pickFileAsync({});
  return result ? { uri: result.uri, name: result.name, type: result.type, size: result.size ?? undefined } : null;
};
const ATTACH = [
  { label: 'Take a photo', icon: <CameraIcon />, pick: () => photos('camera') },
  { label: 'Photos', icon: <ImageIcon />, pick: () => photos('gallery') },
  { label: 'File', icon: <FileTextIcon />, pick: document },
];
const search = (query: string) => PEOPLE.filter(({ label }) => label.toLowerCase().includes(query.toLowerCase())).map(({ id, label, meta }) => ({ id, label, description: meta }));
const MENTIONS = [{ trigger: '@', search }];

/** What is written to the office about one job. Without a connection it waits in the outbox, like a report. */
export default function ChatScreen() {
  const { id: jobId } = useLocalSearchParams<{ id: string }>();
  const messages = useChat(jobId);
  const { jobs, online } = useOutbox(outbox);
  const { composer } = useEditoraProps();
  const { bottom } = useSafeAreaInsets();
  const [shown, setShown] = useState<DocumentSource | null>(null);

  const state = (message: ChatMessage) => {
    const job = jobs.find(({ type, replace }) => type === 'sendMessage' && replace === message.id);
    if (!job) return clock(message.at);
    if (job.state === 'failed') return 'Not sent';
    return online ? 'Sending…' : 'Waits for a connection';
  };

  return (
    <ChatPage
      messages={messages}
      // The message box has the room for the home indicator in it.
      below={-bottom}
      empty={<Text tone="muted" style={{ textAlign: 'center' }}>Nothing written yet. The office reads this chat.</Text>}
      render={(message) => (
        <Bubble mine={message.mine}>
          {message.files.map((file) => <Attached key={file.stored} file={file} onPress={() => setShown({ uri: uriOf(file), name: file.name, type: file.type })} />)}
          {message.text ? <Text selectable>{message.text}</Text> : null}
          <Text size="xs" tone="muted">{message.mine ? state(message) : `Office, ${clock(message.at)}`}</Text>
          {message.mine && jobs.some((job) => job.replace === message.id && job.state === 'failed') ? <Button size="sm" variant="soft" onPress={() => outbox.retry()}>Try again</Button> : null}
        </Bubble>
      )}
    >
      <Stack.Screen options={{ title: `Office, job ${jobId}` }} />
      <Composer
        placeholder="Message to the office"
        onSend={async (written) => {
          const message = await writeMessage(jobId, written);
          await outbox.add('sendMessage', { jobId, message }, { replace: message.id });
        }}
        attach={ATTACH}
        suggestions={MENTIONS}
        maxFiles={6}
        bottomInset={bottom}
        {...composer}
      />
      <FilePreview source={shown} onClose={() => setShown(null)} />
    </ChatPage>
  );
}

function Attached({ file, onPress }: { file: ChatFile; onPress: () => void }) {
  const picture = file.type?.startsWith('image/');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Open ${file.name}`}>
      {picture ? (
        <Image source={{ uri: uriOf(file) }} style={{ width: 220, height: 160, borderRadius: 10 }} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <FileTextIcon />
          <Text weight="bold" numberOfLines={1} style={{ flexShrink: 1 }}>{file.name}</Text>
        </View>
      )}
    </Pressable>
  );
}
