import { Composer } from '@editora/react-native-composer';
import { Markdown } from '@editora/react-native-markdown';
import { Button, Heading, Text, useEditoraProps, useToast } from '@editora/react-native-ui';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Bubble, ChatPage } from '@/ChatPage';
import { slowly } from '@/data/ai';
import { answerTo, QUESTIONS } from '@/data/assistant';
import { useJobs } from '@/data/jobs';

interface Message {
  id: string;
  mine: boolean;
  text: string;
  done: boolean;
}

/** Shows how an answer of an AI is written piece by piece. The answers are prepared: see `data/assistant.ts`. */
export default function AssistantScreen() {
  const jobs = useJobs();
  const toast = useToast();
  const { composer, markdown } = useEditoraProps();
  const [messages, setMessages] = useState<Message[]>([]);
  const running = useRef<AbortController>(undefined);
  const count = useRef(0);
  const busy = messages[0]?.done === false;

  useEffect(() => () => running.current?.abort(), []);

  const ask = (question: string) => {
    const id = String(++count.current);
    setMessages((all) => [{ id: `${id}a`, mine: false, text: '', done: false }, { id: `${id}q`, mine: true, text: question, done: true }, ...all]);
    const { signal } = (running.current = new AbortController());
    const show = (text: string, done: boolean) => setMessages((all) => all.map((message) => (message.id === `${id}a` ? { ...message, text, done } : message)));
    (async () => {
      let text = '';
      for await (const part of slowly(answerTo(question, jobs), signal)) show((text += part), false);
      show(signal.aborted ? `${text}\n\n*Stopped.*` : text, true);
    })();
  };
  const copy = (code: string) => Clipboard.setStringAsync(code).then(() => toast.show({ message: 'Copied', tone: 'success' }));

  return (
    <ChatPage
      messages={messages}
      below={49}
      empty={
        <View style={{ gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
          <Heading level={2} style={{ textAlign: 'center' }}>What do you need?</Heading>
          <Text tone="muted" style={{ textAlign: 'center' }}>Sample: these answers are prepared on this phone. Nothing is sent.</Text>
          {QUESTIONS.map((question) => <Button key={question} variant="soft" onPress={() => ask(question)}>{question}</Button>)}
        </View>
      }
      render={(message) =>
        message.mine ? <Bubble mine><Text selectable>{message.text}</Text></Bubble> : <Markdown text={message.text} streaming={!message.done} cursor onCopyCode={copy} {...markdown} />
      }
    >
      <Composer placeholder="Ask something" onSend={({ text }) => ask(text)} busy={busy} onStop={() => running.current?.abort()} {...composer} />
    </ChatPage>
  );
}
