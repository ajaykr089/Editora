import type { SpellCheckDictionary } from './dictionary';

/**
 * Finds the words in a stretch of text that are worth checking, and decides which of them are wrong.
 *
 * A checker people keep switched on is one that is quiet about things that are not prose: addresses, file names, tags,
 * code, abbreviations and names.
 */

export interface FoundWord {
  start: number;
  end: number;
  /** As written, without invisible characters and with a plain apostrophe. */
  word: string;
  /** First word of a sentence, where a capital says nothing about whether it is a name. */
  startsSentence: boolean;
}

/** Things made of letters that are not words. Each match is blanked out before the words are looked for. */
const NOT_PROSE = [
  /\{\{.*?\}\}|\{%.*?%\}|\$\{.*?\}/g, // merge tags
  /(?:https?|ftp|file|mailto|tel):\S+|\bwww\.\S+/gi,
  /[^\s@<>()]+@[^\s@<>()]+/g, // addresses
  /(?:^|\s)[@#][\p{L}\p{N}_-]+/gu, // mentions and tags
  /(?:^|\s)(?:~|\.{1,2})?\/[^\s]+/g, // paths
  /[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*\.[a-z]{2,6}(?![\p{L}\p{N}])(?:\/\S*)?/gu, // example.com, report.docx
  /[\p{L}\p{N}]*[_\p{N}][\p{L}\p{N}_]*/gu, // snake_case, 4pm, B2B
];

const WORD = /[\p{L}\p{M}\u00ad\u200b-\u200d]+(?:['\u2019][\p{L}\p{M}]+)*/gu;
const INVISIBLE = /[\u00ad\u200b-\u200d]/g;
/** Prefixes that stand before a hyphen and are not words by themselves. */
const PREFIXES = new Set('anti auto bi bio co counter cross de eco electro euro ex extra geo hyper infra inter intra macro mega meta micro mid mini mono multi nano neo non omni over pan para poly post pre pro proto pseudo psycho quasi re self semi socio sub super techno tele thermo trans tri ultra un under uni vice'.split(' '));

export function findWords(text: string): FoundWord[] {
  let prose = text;
  for (const pattern of NOT_PROSE) prose = prose.replace(pattern, (match) => ' '.repeat(match.length));

  const found: FoundWord[] = [];
  for (const match of prose.matchAll(WORD)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const word = match[0].replace(INVISIBLE, '').replace(/\u2019/g, "'");
    if ([...word].length < 2) continue;
    if (word === word.toUpperCase() && word !== word.toLowerCase()) continue; // NASA
    if (/\p{Ll}\p{Lu}/u.test(word)) continue; // camelCase, iPhone
    if (text[end] === '-' && PREFIXES.has(word.toLowerCase())) continue;
    if (text[start - 1] === '-' && word === 'ons') continue; // add-ons
    const before = text.slice(0, start).replace(/[\s"'\u201c\u201d\u2018\u2019([\u2022*-]+$/u, '');
    found.push({ start, end, word, startsSentence: before === '' || /[.!?:;\u2026]$/u.test(before) });
  }
  return found;
}

const CONTRACTION = /'(?:s|d|ll|ve|re)$/i;

/** "caf\u00e9" is in most word lists as "cafe". */
const withoutAccents = (word: string) => word.normalize('NFD').replace(/\p{M}/gu, '');

export function isKnown(word: string, dictionary: SpellCheckDictionary): boolean {
  const check = (form: string) => dictionary.has(form) || dictionary.has(withoutAccents(form));
  return check(word) || (CONTRACTION.test(word) && check(word.replace(CONTRACTION, '')));
}

/** Suggestions written the way the word was: with a capital when it had one. */
export function suggestFor(word: string, dictionary: SpellCheckDictionary): string[] {
  const list = dictionary.suggest?.(word) ?? [];
  const capital = /^\p{Lu}/u.test(word);
  const written = capital ? list.map((item) => item[0].toUpperCase() + item.slice(1)) : list;
  return [...new Set(written)].filter((item) => item !== word);
}

/** One slip away: a letter too many, too few, wrong or swapped. */
export type IsCloseMatch = (word: string, suggestion: string) => boolean;

/**
 * True for a word to underline. An unknown word with a capital is taken for a name, except at the start of a sentence
 * when it is one slip away from a word ("Ths report").
 */
export function isMisspelled(found: FoundWord, dictionary: SpellCheckDictionary, isCloseMatch: IsCloseMatch): boolean {
  if (isKnown(found.word, dictionary)) return false;
  if (!/^\p{Lu}/u.test(found.word)) return true;
  if (!found.startsSentence) return false;
  const [best] = suggestFor(found.word, dictionary);
  return best !== undefined && isCloseMatch(found.word, best);
}
