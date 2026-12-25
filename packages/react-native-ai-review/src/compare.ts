import { diffText, diffTokens, opsToChanges, tokenize, type TextChange } from '../../ai-review/src/core/diff';

/** Beyond it a paragraph counts as written anew. It also bounds the time a comparison can take on a phone. */
const MAX_DISTANCE = 600;
/** When less than this share of a paragraph's words is left, one change is easier to judge than dozens. */
const KEPT = 0.35;

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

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

/**
 * One new version for each paragraph. Models are asked to keep the number of paragraphs, and do not always. Then each new
 * paragraph goes to the one it has the most words in common with, in order. `undefined`: the answer broke off in or before
 * it, in the middle of a sentence, so what is missing was not left out on purpose.
 */
export function align(before: string[], after: string[]): Array<string | undefined> {
  if (before.length === 1 || before.length === after.length) {
    const versions: Array<string | undefined> = before.length === 1 ? [after.join('\n\n')] : after.slice();
    const end = versions.length - 1;
    if (stopsShort(before[end], versions[end]!)) versions[end] = undefined;
    return versions;
  }

  const counts = (text: string) => {
    const map = new Map<string, number>();
    for (const word of wordsOf(text)) map.set(word, (map.get(word) ?? 0) + 1);
    return map;
  };
  const old = before.map(counts);
  const fresh = after.map(counts);
  const size = (map: Map<string, number>) => Array.from(map.values()).reduce((sum, count) => sum + count, 0);
  const alike = (a: Map<string, number>, b: Map<string, number>) => {
    let shared = 0;
    b.forEach((count, word) => (shared += Math.min(count, a.get(word) ?? 0)));
    return (2 * shared) / Math.max(1, size(a) + size(b));
  };
  // best[i][j]: the most that the first j new paragraphs can have in common with the first i old ones.
  const best = Array.from({ length: before.length + 1 }, () => new Array<number>(after.length + 1).fill(0));
  const score = old.map((a) => fresh.map((b) => alike(a, b) + 1e-6));
  for (let j = 1; j <= after.length; j += 1) best[0][j] = -Infinity;
  for (let i = 1; i <= before.length; i += 1) for (let j = 1; j <= after.length; j += 1) best[i][j] = Math.max(best[i - 1][j], best[i][j - 1] + score[i - 1][j - 1]);

  const groups: string[][] = before.map(() => []);
  for (let i = before.length, j = after.length; i > 0 && j > 0; ) {
    if (best[i][j] === best[i - 1][j]) i -= 1;
    else {
      groups[i - 1].unshift(after[j - 1]);
      j -= 1;
    }
  }
  const versions: Array<string | undefined> = groups.map((group) => group.join('\n\n'));
  if (after.length < before.length && !ENDS.test(after[after.length - 1] ?? '') && ENDS.test(before[before.length - 1])) {
    let from = versions.length - 1;
    while (from > 0 && !versions[from]) from -= 1;
    for (let index = from; index < versions.length; index += 1) versions[index] = undefined;
  }
  return versions;
}
