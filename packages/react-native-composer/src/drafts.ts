import { EMPTY, type Content, type Mention } from './text';

/** AsyncStorage fits, and so does anything else with these three. */
export interface DraftStorage {
  getItem(key: string): Promise<string | null> | string | null;
  setItem(key: string, value: string): Promise<unknown> | unknown;
  removeItem(key: string): Promise<unknown> | unknown;
}

export interface Drafts {
  storage: DraftStorage;
  /** One for each conversation, such as `chat-42`. */
  key: string;
}

/** A draft that cannot be saved or read is not worth an error on the screen. */
export async function writeDraft({ storage, key }: Drafts, { text, mentions }: Content): Promise<void> {
  try {
    await (text.trim() ? storage.setItem(key, JSON.stringify({ text, mentions })) : storage.removeItem(key));
  } catch {
    // See above.
  }
}

export async function readDraft({ storage, key }: Drafts): Promise<Content> {
  try {
    const saved = JSON.parse((await storage.getItem(key)) ?? 'null') as Partial<Content> | null;
    if (typeof saved?.text !== 'string') return EMPTY;
    const { text } = saved;
    const fits = (mention: Mention) => mention && typeof mention.id === 'string' && mention.start >= 0 && mention.end > mention.start && mention.end <= text.length;
    return { text, mentions: Array.isArray(saved.mentions) ? saved.mentions.filter(fits) : [] };
  } catch {
    return EMPTY;
  }
}

/** Two texts as one, the older first. */
export function join(a: Content, b: Content): Content {
  if (!a.text.trim()) return b;
  if (!b.text.trim()) return a;
  const by = a.text.length + 1;
  return { text: `${a.text}\n${b.text}`, mentions: [...a.mentions, ...b.mentions.map((mention) => ({ ...mention, start: mention.start + by, end: mention.end + by }))] };
}
