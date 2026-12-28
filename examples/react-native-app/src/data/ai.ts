import type { AIProvider, Preset } from '@editora/react-native-ai-review';

/**
 * Not an AI: it knows these words and nothing else, so the example works without an account. In your app this would be
 * `createServerProvider({ url })`, and the key of the AI service would stay on your server.
 */
const SPELLING: Record<string, string> = {
  teh: 'the', mashine: 'machine', thru: 'through', temporarly: 'temporarily', somone: 'someone', matterial: 'material', recieved: 'received',
  seperate: 'separate', drity: 'dirty', cleand: 'cleaned', boler: 'boiler', burnner: 'burner', presure: 'pressure', leek: 'leak', tomorow: 'tomorrow',
};
const SHORT: Record<string, string> = { 'w/': 'with', 'approx.': 'about', pls: 'please', asap: 'as soon as possible', hrs: 'hours', temp: 'temperature', nr: 'number' };

export const PRESETS: Preset[] = [
  { id: 'spelling', label: 'Fix the spelling', instruction: 'Fix the spelling. Change nothing else.' },
  { id: 'long', label: 'Fix it and write it out', instruction: 'Fix the spelling and write out what is shortened, so that a customer understands it.' },
];
export const NOTICE = 'Sample: the answer comes from a short list of words in this app. Nothing is sent.';

export const provider: AIProvider = {
  id: 'sample',
  async *stream({ prompt, signal, onComplete }) {
    const text = /<text>\n([^]*)\n<\/text>/.exec(prompt)?.[1] ?? '';
    const words = prompt.startsWith(`Instruction: ${PRESETS[1].instruction}`) ? { ...SPELLING, ...SHORT } : SPELLING;
    const better = text.replace(/[\p{L}/]+\.?/gu, (word) => {
      const known = words[word.toLowerCase()] ?? (word.endsWith('.') && words[word.slice(0, -1).toLowerCase()] ? `${words[word.slice(0, -1).toLowerCase()]}.` : null);
      if (!known) return word;
      return /^\p{Lu}/u.test(word) ? known[0].toUpperCase() + known.slice(1) : known;
    });
    yield* slowly(better, signal);
    onComplete?.();
  },
};

/** A few words at a time, as a model writes. */
export async function* slowly(text: string, signal?: AbortSignal): AsyncGenerator<string> {
  for (const part of text.match(/\s*\S+(\s+\S+){0,2}|\s+$/g) ?? []) {
    await new Promise((resolve) => setTimeout(resolve, 45));
    if (signal?.aborted) return;
    yield part;
  }
}
