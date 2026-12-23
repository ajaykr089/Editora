const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
/** Languages written without spaces: a word there has no edges to look for. */
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const ABBREVIATION = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Prof|St|Sr|Jr|vs|etc|e\.g|i\.e|cf|No|Fig|Inc|Ltd|Co|Corp|approx)\.\s*$/i;

export function countWords(text: string): number {
  return text.match(WORD)?.length ?? 0;
}

/** Sentences with their place in the text. Decimals, versions and common abbreviations do not end one. */
export function splitSentences(text: string): { text: string; start: number }[] {
  const parts: { text: string; start: number }[] = [];
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale?: string, options?: object) => { segment(text: string): Iterable<{ segment: string; index: number }> } }).Segmenter;
  if (Segmenter) for (const { segment, index } of new Segmenter(undefined, { granularity: 'sentence' }).segment(text)) parts.push({ text: segment, start: index });
  else for (const match of text.matchAll(/.+?(?:[.!?…]+["'”’)]*(?=\s|$)|[。！？]+|$)\s*/gsu)) parts.push({ text: match[0], start: match.index ?? 0 });

  const sentences: { text: string; start: number }[] = [];
  let joinNext = false;
  parts.forEach((part) => {
    if (joinNext) sentences[sentences.length - 1].text += part.text;
    else sentences.push({ ...part });
    joinNext = ABBREVIATION.test(part.text);
  });
  return sentences.filter((sentence) => /[\p{L}\p{N}]/u.test(sentence.text));
}

/** Where a word or phrase is, whole words only and in any case. */
export function findPhrase(text: string, phrase: string): { start: number; value: string }[] {
  const pattern = phrase.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  if (!pattern) return [];
  const edge = (char: string) => /[\p{L}\p{N}_]/u.test(char) && !UNSPACED.test(char);
  const before = edge(phrase.trim()[0]);
  const after = edge(phrase.trim().slice(-1));
  return Array.from(text.matchAll(new RegExp(pattern, 'giu')))
    .map((match) => ({ start: match.index ?? 0, value: match[0] }))
    .filter(({ start, value }) => !(before && start > 0 && edge(text[start - 1])) && !(after && start + value.length < text.length && edge(text[start + value.length])));
}

function countSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (clean.length <= 3) return 1;
  const groups = clean.match(/[aeiouy]+/g)?.length ?? 1;
  const silent = /[^aeiouyl]e$|[aeiouy]le$|[^aeiouytd]ed$/.test(clean) ? 1 : 0;
  return Math.max(1, groups - silent);
}

const SMALL_WORDS = new Set('a an and are as at be been but by can could do for from had has have he her his i if is it its not of on or our she should so that the their them there they this to was we were what when which who will with would you your'.split(' '));

/** Flesch reading ease, or null where it says nothing: the formula is for English. */
export function readingEase(text: string, sentenceCount: number, language: string): number | null {
  if (language && !/^en\b/i.test(language)) return null;
  const words: string[] = text.match(WORD) ?? [];
  const english = words.filter((word) => /^[a-z0-9'’-]+$/i.test(word));
  if (words.length === 0 || english.length < words.length * 0.8) return null;
  // Other languages use these letters too. A few dozen words of English are never without its small words.
  const small = english.filter((word) => SMALL_WORDS.has(word.toLowerCase())).length;
  if (words.length >= 20 && small < words.length * 0.15) return null;
  const syllables = english.reduce((total, word) => total + countSyllables(word), 0);
  const score = 206.835 - 1.015 * (words.length / Math.max(1, sentenceCount)) - 84.6 * (syllables / english.length);
  return Math.max(0, Math.min(120, score));
}
