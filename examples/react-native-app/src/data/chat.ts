import type { ComposerMessage, PickedFile } from '@editora/react-native-composer';
import { Directory, File, Paths } from 'expo-file-system';
import { keep, useKept, type Kept } from './storage';

export interface ChatFile {
  /** In the folder below. An iPhone moves that folder when the app is updated, so its address is not kept. */
  stored: string;
  name: string;
  type?: string;
}
export interface ChatMessage {
  id: string;
  mine: boolean;
  text: string;
  at: number;
  files: ChatFile[];
}

const folder = new Directory(Paths.document, 'chat');
export const uriOf = (file: ChatFile) => new File(folder, file.stored).uri;

const HELLO: Record<string, Omit<ChatMessage, 'at'>[]> = {
  1041: [{ id: 'hello', mine: false, text: 'The bakery called: they need warm water before 11.', files: [] }],
  1042: [{ id: 'hello', mine: false, text: 'Please send a photo of the wall when you are there.', files: [] }],
};

const chats = new Map<string, Kept<ChatMessage[]>>();
function chatOf(jobId: string): Kept<ChatMessage[]> {
  let chat = chats.get(jobId);
  if (!chat) {
    const start = (HELLO[jobId] ?? []).map((message) => ({ ...message, at: Date.now() - 3600000 }));
    chat = keep<ChatMessage[]>(`chat-${jobId}`, (stored) => (Array.isArray(stored) ? (stored as ChatMessage[]) : start));
    chats.set(jobId, chat);
  }
  return chat;
}

/** The newest first, as an inverted list wants them. */
export const useChat = (jobId: string) => useKept(chatOf(jobId));
export const addMessage = (jobId: string, message: ChatMessage) => chatOf(jobId).set((all) => (all.some(({ id }) => id === message.id) ? all : [message, ...all]));

let count = 0;
/** What was picked is only there for a moment, so it is copied. */
async function keepFile({ uri, name, type }: PickedFile): Promise<ChatFile> {
  folder.create({ intermediates: true, idempotent: true });
  const safe = name ?? uri.split('/').pop() ?? 'file';
  const stored = `${Date.now()}-${++count}${/\.\w+$/.exec(safe)?.[0] ?? ''}`;
  await new File(uri).copy(new File(folder, stored));
  return { stored, name: safe, type };
}

export async function writeMessage(jobId: string, { text, attachments }: ComposerMessage): Promise<ChatMessage> {
  const files = await Promise.all(attachments.map(keepFile));
  const message = { id: `${Date.now()}-${++count}`, mine: true, text, at: Date.now(), files };
  addMessage(jobId, message);
  return message;
}

export function resetChats(ids: string[]) {
  ids.forEach((id) => chatOf(id).set((HELLO[id] ?? []).map((message) => ({ ...message, at: Date.now() - 3600000 }))));
  if (folder.exists) folder.delete();
}

/** What the office writes back in this example. It names what it answers, so that it is seen to arrive. */
export function officeAnswers(jobId: string, message: ChatMessage) {
  const text = message.files.length ? `Sample answer: thank you, ${message.files.length === 1 ? 'the file is' : 'the files are'} here.` : 'Sample answer: thank you, we have read it.';
  setTimeout(() => addMessage(jobId, { id: `${message.id}-answer`, mine: false, text, at: Date.now(), files: [] }), 1500);
}
