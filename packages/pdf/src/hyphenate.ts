/**
 * Hyphenation with Liang's algorithm, the one TeX uses: patterns with numbers between their letters vote on each place in
 * a word, and an odd winner allows a break. The patterns come from the app, in the form the `hyphenation.*` packages on
 * npm have them (hyphenation.en-us, hyphenation.de, and some forty more).
 */

export interface HyphenationPatterns {
  /** Letters that must stay before and after a break. */
  leftmin: number;
  rightmin: number;
  /** Patterns joined together, by their length. */
  patterns: Record<string, string>;
  /** Words with their breaks, such as `as-so-ciate, project`. */
  exceptions?: string;
}

export type Hyphenation = HyphenationPatterns | { default: HyphenationPatterns } | ((word: string) => string[]);

/** Shorter words are left whole. */
const SHORTEST = 6;

export function hyphenator(source: Hyphenation): (word: string) => string[] {
  const split = typeof source === 'function' ? source : liang('default' in source ? source.default : source);
  const cache = new Map<string, string[]>();
  return (word) => {
    if (word.length < SHORTEST) return [word];
    let pieces = cache.get(word);
    if (!pieces) {
      // Letters only: punctuation around a word stays with its ends, and codes, numbers and addresses stay whole.
      const [, before, letters, after] = /^([^\p{L}\p{N}]*)(\p{L}+)([^\p{L}\p{N}]*)$/u.exec(word) ?? [];
      const parts = letters && letters.length >= SHORTEST && !/\p{Lu}.*\p{Lu}/u.test(letters) ? split(letters) : undefined;
      pieces = parts && parts.length > 1 && parts.join('') === letters ? parts.slice() : [word];
      if (pieces.length > 1) {
        pieces[0] = before + pieces[0];
        pieces[pieces.length - 1] += after;
      }
      cache.set(word, pieces);
    }
    return pieces;
  };
}

function liang(source: HyphenationPatterns): (word: string) => string[] {
  if (!source?.patterns) throw new TypeError('hyphenation takes patterns (such as the hyphenation.en-us package) or a function');
  const patterns = new Map<string, number[]>();
  let longest = 0;
  for (const [size, joined] of Object.entries(source.patterns)) {
    const length = Number(size);
    for (let at = 0; at + length <= joined.length; at += length) {
      const letters: string[] = [];
      const votes = [0];
      for (const char of joined.slice(at, at + length)) {
        if (/\d/.test(char)) votes[votes.length - 1] = Number(char);
        else {
          letters.push(char);
          votes.push(0);
        }
      }
      longest = Math.max(longest, letters.length);
      patterns.set(letters.join(''), votes);
    }
  }
  const exceptions = new Map((source.exceptions ?? '').split(/[,\s]+/).filter(Boolean).map((word) => [word.replace(/[-\u2027]/g, '').toLowerCase(), word.split(/[-\u2027]/).map((part) => part.length)]));

  return (word) => {
    const lower = word.toLowerCase();
    // A few capitals change their length in lower case.
    if (lower.length !== word.length) return [word];
    const known = exceptions.get(lower);
    if (known) {
      let at = 0;
      return known.map((length) => word.slice(at, (at += length)));
    }
    const text = `_${lower}_`;
    const votes = new Array<number>(text.length + 1).fill(0);
    for (let start = 0; start < text.length; start += 1) {
      for (let end = start + 1; end <= Math.min(text.length, start + longest); end += 1) {
        patterns.get(text.slice(start, end))?.forEach((vote, index) => {
          if (vote > votes[start + index]) votes[start + index] = vote;
        });
      }
    }
    const pieces: string[] = [];
    let from = 0;
    for (let at = Math.max(2, source.leftmin); at <= word.length - Math.max(2, source.rightmin); at += 1) {
      if (votes[at + 1] % 2 === 0) continue;
      pieces.push(word.slice(from, at));
      from = at;
    }
    return [...pieces, word.slice(from)];
  };
}
