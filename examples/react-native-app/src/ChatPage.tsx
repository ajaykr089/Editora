import type { ReactElement, ReactNode } from 'react';
import { FlatList, View } from 'react-native';
import { useTheme } from '@editora/react-native-ui';
import { KeyboardPage } from './KeyboardPage';

interface ChatPageProps<Message> {
  /** The newest first: an inverted list keeps the end of the chat in view while an answer grows. */
  messages: Message[];
  render: (message: Message) => ReactElement;
  empty?: ReactNode;
  /** The message box. */
  children: ReactNode;
}

export function ChatPage<Message extends { id: string }>({ messages, render, empty, children }: ChatPageProps<Message>) {
  return (
    <KeyboardPage>
      {messages.length ? (
        <FlatList
          inverted
          data={messages}
          keyExtractor={(message) => message.id}
          renderItem={({ item }) => render(item)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        />
      ) : (
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12 }}>{empty}</View>
      )}
      {children}
    </KeyboardPage>
  );
}

export function Bubble({ mine, children }: { mine: boolean; children: ReactNode }) {
  const { tones, colors } = useTheme();
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '85%', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: mine ? tones.primary.soft : colors.surface }}>
      {children}
    </View>
  );
}
