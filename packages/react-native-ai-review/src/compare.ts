import { diffText, diffTokens, opsToChanges, tokenize, type TextChange } from '../../ai-review/src/core/diff';

/** Beyond it a paragraph counts as written anew. It also bounds the time a comparison can take on a phone. */
const MAX_DISTANCE = 600;
/** When less than this share of a paragraph's words is left, one change is easier to judge than dozens. */
const KEPT = 0.35;

// Made once: Hermes would build this large pattern again for every paragraph.
const WORDS = /[\p{L}\p{N}]+/gu;
export const wordsOf = (text: string) => text.toLowerCase().match(WORDS) ?? [];

/** The changes that turn a paragraph into its new version. */
export function compare(before: string, after: string): TextChange[] {
  if (before === after) return [];
  const whole = [{ start: 0, end: before.length, deleted: before, inserted: after }];
  const changes = diffText(before, after, MAX_DISTANCE);
  if (!changes) return whole;
  const words = wordsOf(before).length;
  const gone = changes.reduce((sum, change) => sum + wordsOf(change.deleted).length, 0);
  return changes.length > 2 && words > 0 && (words - gone) / words < KEPT ? whole : changes;
}

/** The changes so far, while the new version is still being written: what the model has not come to yet is not gone. */
export function compareUnfinished(before: string, after: string): TextChange[] {
  const ops = diffTokens(tokenize(before), tokenize(after), MAX_DISTANCE);
  if (!ops) return [];
  while (ops.length && ops[ops.length - 1].type === 'delete') ops.pop();
  return opsToChanges(ops);
}

/** Whether the new version ends in the middle of a sentence and the last words of the old one are missing. */
function stopsShort(before: string, after: string): boolean {
  if (ENDS.test(after) || !ENDS.test(before)) return false;
  const last = compare(before, after).pop();
  return !!last && last.end === before.length && wordsOf(last.deleted).length - wordsOf(last.inserted).length > 3;
}

const ENDS = /[.!?…:;。！？؟।"'”’)\]]\s*$/;

/** How much two texts have in common, from 0 to 1. */
export function alike(a: Map<string, number>, b: Map<string, number>): number {
  let shared = 0;
  let size = 0;
  a.forEach((count) => (size += count));
  b.forEach((count, word) => {
    size += count;
    shared += Math.min(count, a.get(word) ?? 0);
  });
  return (2 * shared) / Math.max(1, size);
}

/** How the answer ended. When nobody can tell, a stop in the middle of a sentence counts as broken. */
export type Ending = 'whole' | 'broken' | 'unknown';

/**
 * Which new paragraphs belong to which old one. Models are asked to keep the number of paragraphs, and do not always. Then
 * each new paragraph goes to the one it has the most words in common with, in order. `undefined`: the answer broke off in
 * or before it, so what is missing was not left out on purpose.
 */
export function assign(before: string[], after: string[], ending: Ending): Array<number[] | undefined> {
  const groups: Array<number[] | undefined> = before.map(() => []);
  if (before.length === 1) groups[0] = after.map((_, index) => index);
  else if (before.length === after.length && ending !== 'broken') after.forEach((_, index) => (groups[index] = [index]));
  else {
    const counts = (text: string) => {
      const map = new Map<string, number>();
      for (const word of wordsOf(text)) map.set(word, (map.get(word) ?? 0) + 1);
      return map;
    };
    const old = before.map(counts);
    const fresh = after.map(counts);
    // best[i][j]: the most that the first j new paragraphs can have in common with the first i old ones.
    const best = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
    const score = old.map((a) => fresh.map((b) => alike(a, b) + 1e-6));
    for (let j = 1; j <= after.length; j += 1) best[0][j] = -Infinity;
    for (let i = 1; i <= before.length; i += 1) for (let j = 1; j <= after.length; j += 1) best[i][j] = Math.max(best[i - 1][j], best[i][j - 1] + score[i - 1][j - 1]);
    for (let i = before.length, j = after.length; i > 0 && j > 0; ) {
      if (best[i][j] === best[i - 1][j]) i -= 1;
      else {
        groups[i - 1]!.unshift(j - 1);
        j -= 1;
      }
    }
  }

  let end = before.length - 1;
  while (end > 0 && !groups[end]!.length) end -= 1;
  const last = groups[end]!.map((index) => after[index]).join('\n\n');
  const isShort =
    ending === 'broken' ||
    (ending === 'unknown' && (end === before.length - 1 ? stopsShort(before[end], last) : !ENDS.test(after[after.length - 1] ?? '') && ENDS.test(before[before.length - 1])));
  if (isShort) for (let index = end; index < before.length; index += 1) groups[index] = undefined;
  return groups;
}

/** One new version for each paragraph. */
export function align(before: string[], after: string[], ending: Ending): Array<string | undefined> {
  return assign(before, after, ending).map((group) => group?.map((index) => after[index]).join('\n\n'));
}
