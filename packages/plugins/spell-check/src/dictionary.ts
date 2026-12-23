import { getSuggestions } from './suggestions';

/** What the checker asks of a dictionary. */
export interface SpellCheckDictionary {
  /** True when the word is spelled correctly. The word comes as it is written, with "'" for any apostrophe. */
  has(word: string): boolean;
  /** Words to offer instead, best first. */
  suggest?(word: string): string[];
}

/** A dictionary, or just its words with the commonest first (that order decides between equally good suggestions). */
export type SpellCheckDictionarySource = SpellCheckDictionary | Iterable<string>;

const MAX_SUGGESTIONS = 5;

/** Unpacks the front-coded list that scripts/build-spell-dictionary.mjs writes. */
export function decodeWords(coded: string): { words: Set<string>; suggestable: string[] } {
  const words = new Set<string>();
  const common: string[] = [];
  const others: string[] = [];
  let previous = '';
  for (const entry of coded.match(/[0-?][^0-?]*/g) ?? []) {
    const mark = entry[entry.length - 1];
    const marked = mark === '*' || mark === '!';
    const word = previous.slice(0, entry.charCodeAt(0) - 48) + entry.slice(1, marked ? -1 : undefined);
    words.add(word);
    if (mark === '*') common.push(word);
    else if (mark !== '!') others.push(word);
    previous = word;
  }
  return { words, suggestable: common.concat(others) };
}

function fromWords(words: ReadonlySet<string>, suggestable: Iterable<string>): SpellCheckDictionary {
  return {
    has: (word) => words.has(word) || words.has(word.toLowerCase()),
    suggest: (word) => getSuggestions(word, suggestable, MAX_SUGGESTIONS),
  };
}

export function toDictionary(source: SpellCheckDictionarySource): SpellCheckDictionary {
  if (typeof (source as SpellCheckDictionary).has === 'function' && !(source instanceof Set)) return source as SpellCheckDictionary;
  const words = [...(source as Iterable<string>)];
  return fromWords(new Set(words), words);
}

let english: Promise<SpellCheckDictionary> | null = null;

/** The built-in English dictionary: American and British spellings. Loaded once, when it is first needed. */
export function loadEnglish(): Promise<SpellCheckDictionary> {
  english ??= import('./dictionary.en')
    .then(({ ENGLISH_WORDS }) => {
      const { words, suggestable } = decodeWords(ENGLISH_WORDS);
      return fromWords(words, suggestable);
    })
    .catch((error) => {
      english = null; // Let the next try load it again.
      throw error;
    });
  return english;
}
