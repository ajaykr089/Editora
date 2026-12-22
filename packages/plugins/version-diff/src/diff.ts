import type { Block, Props, Token } from './model';

/** Lines two documents up, block by block and then word by word, and says what is different. */

export interface Part {
  type: 'equal' | 'insert' | 'delete' | 'format';
  tokens: Token[];
  /** For `format`: what is different, in words. */
  notes?: string[];
  /** For `format`: the same words as they were. */
  before?: Token[];
}

export interface DiffItem {
  type: 'same' | 'added' | 'removed' | 'changed';
  block: Block;
  /** For `changed`: the block as it was. */
  before?: Block;
  parts: Part[];
  /** What is different about the block itself: "Paragraph changed to Heading 2". */
  notes: string[];
  /** How many separate changes this is. */
  changes: number;
}

export interface DiffResult {
  items: DiffItem[];
  changes: number;
  wordsAdded: number;
  wordsRemoved: number;
  /** Some part was too long to compare word by word, and is shown as removed and added whole. */
  simplified: boolean;
}

export interface DiffOptions {
  mode: 'word' | 'line';
  /** Longest side of a comparison made word by word. */
  maxTokens: number;
  /** Largest table (one side times the other) worked out for a comparison. */
  maxMatrixSize: number;
}

type Step = { type: 'equal' | 'insert' | 'delete'; a: number; b: number };

/** The shortest way from one list of keys to the other; null when it would be too much work. */
function lineUp(a: string[], b: string[], maxMatrixSize: number): Step[] | null {
  const steps: Step[] = [];
  let failed = false;
  const run = (fromA: number, toA: number, fromB: number, toB: number): void => {
    while (fromA < toA && fromB < toB && a[fromA] === b[fromB]) steps.push({ type: 'equal', a: fromA++, b: fromB++ });
    const tail: Step[] = [];
    while (fromA < toA && fromB < toB && a[toA - 1] === b[toB - 1]) tail.push({ type: 'equal', a: --toA, b: --toB });
    const rows = toA - fromA;
    const columns = toB - fromB;
    if (rows === 0 || columns === 0) {
      for (let i = fromA; i < toA; i++) steps.push({ type: 'delete', a: i, b: fromB });
      for (let j = fromB; j < toB; j++) steps.push({ type: 'insert', a: toA, b: j });
    } else if (rows * columns <= maxMatrixSize) {
      longestCommon(fromA, toA, fromB, toB);
    } else {
      // Too long to compare everything with everything: split at what occurs exactly once on both sides.
      const anchors = uniqueAnchors(a, fromA, toA, b, fromB, toB);
      if (anchors.length === 0) {
        failed = true;
        return;
      }
      let atA = fromA;
      let atB = fromB;
      for (const [anchorA, anchorB] of anchors) {
        run(atA, anchorA, atB, anchorB);
        steps.push({ type: 'equal', a: anchorA, b: anchorB });
        atA = anchorA + 1;
        atB = anchorB + 1;
      }
      run(atA, toA, atB, toB);
    }
    steps.push(...tail.reverse());
  };
  const longestCommon = (fromA: number, toA: number, fromB: number, toB: number): void => {
    const width = toB - fromB + 1;
    const table = new Uint32Array((toA - fromA + 1) * width);
    for (let i = toA - fromA - 1; i >= 0; i--) {
      for (let j = width - 2; j >= 0; j--) {
        table[i * width + j] =
          a[fromA + i] === b[fromB + j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (fromA + i < toA || fromB + j < toB) {
      if (fromA + i < toA && fromB + j < toB && a[fromA + i] === b[fromB + j]) steps.push({ type: 'equal', a: fromA + i++, b: fromB + j++ });
      else if (fromB + j >= toB || (fromA + i < toA && table[(i + 1) * width + j] >= table[i * width + j + 1])) steps.push({ type: 'delete', a: fromA + i++, b: fromB + j });
      else steps.push({ type: 'insert', a: fromA + i, b: fromB + j++ });
    }
  };
  run(0, a.length, 0, b.length);
  return failed ? null : steps;
}

/** Keys found once in each stretch, kept in an order that holds on both sides. */
function uniqueAnchors(a: string[], fromA: number, toA: number, b: string[], fromB: number, toB: number): Array<[number, number]> {
  const once = (list: string[], from: number, to: number) => {
    const places = new Map<string, number>();
    for (let i = from; i < to; i++) places.set(list[i], places.has(list[i]) ? -1 : i);
    return places;
  };
  const inB = once(b, fromB, toB);
  const pairs: Array<[number, number]> = [];
  once(a, fromA, toA).forEach((i, key) => {
    const j = inB.get(key);
    if (i >= 0 && j !== undefined && j >= 0) pairs.push([i, j]);
  });
  pairs.sort((x, y) => x[0] - y[0]);
  // The longest run of pairs that also goes up in b.
  const best: number[] = [];
  const previous: number[] = [];
  pairs.forEach(([, j], index) => {
    let low = 0;
    let high = best.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (pairs[best[middle]][1] < j) low = middle + 1;
      else high = middle;
    }
    previous[index] = low > 0 ? best[low - 1] : -1;
    best[low] = index;
  });
  const chain: Array<[number, number]> = [];
  for (let index = best.length ? best[best.length - 1] : -1; index >= 0; index = previous[index]) chain.push(pairs[index]);
  return chain.reverse();
}

const VALUES: Record<string, string> = { on: 'on', true: 'yes', false: 'no', _blank: 'a new tab', _self: 'the same tab' };
const shown = (value: string) => {
  const text = VALUES[value] ?? value;
  return text.length > 90 ? `${text.slice(0, 90)}\u2026` : text;
};

/** "Bold added", "Link changed from a to b", "Alignment removed (center)". */
export function describeProps(before: Props, after: Props): string[] {
  const notes: string[] = [];
  for (const name of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const old = before[name];
    const now = after[name];
    if (old === now) continue;
    if (old === undefined) notes.push(now === 'on' ? `${name} added` : `${name} added: ${shown(now)}`);
    else if (now === undefined) notes.push(old === 'on' ? `${name} removed` : `${name} removed: ${shown(old)}`);
    else notes.push(`${name} changed from ${shown(old)} to ${shown(now)}`);
  }
  return notes;
}

const textKey = (block: Block) => block.tokens.map((token) => token.key).join('\u0001');
const isWord = (token: Token) => token.kind === 'word' && /[\p{L}\p{N}]/u.test(token.text);

/** How much two blocks have in common, 0 to 1. */
function likeness(a: Block, b: Block): number {
  const count = new Map<string, number>();
  const content = (block: Block) => block.tokens.filter((token) => token.kind === 'object' || isWord(token));
  const left = content(a);
  const right = content(b);
  if (left.length + right.length === 0) return a.kind === b.kind ? 1 : 0;
  left.forEach((token) => count.set(token.key, (count.get(token.key) ?? 0) + 1));
  let common = 0;
  right.forEach((token) => {
    const rest = count.get(token.key) ?? 0;
    if (rest > 0) {
      common += 1;
      count.set(token.key, rest - 1);
    }
  });
  return (2 * common) / (left.length + right.length);
}

const MIN_LIKENESS = 0.4;

/** Among blocks that were removed and added in the same place, which became which. */
function pairUp(removed: Block[], added: Block[], maxMatrixSize: number): Map<number, number> {
  const pairs = new Map<number, number>();
  const width = added.length + 1;
  if (removed.length * added.length > Math.min(maxMatrixSize, 40_000)) {
    // A long rewritten stretch: only compare blocks at the same place in it.
    for (let i = 0; i < Math.min(removed.length, added.length); i++) if (likeness(removed[i], added[i]) >= MIN_LIKENESS) pairs.set(i, i);
    return pairs;
  }
  const like = removed.map((before) => added.map((after) => likeness(before, after)));
  const best = new Float64Array((removed.length + 1) * width);
  for (let i = removed.length - 1; i >= 0; i--) {
    for (let j = added.length - 1; j >= 0; j--) {
      const together = like[i][j] >= MIN_LIKENESS ? like[i][j] + best[(i + 1) * width + j + 1] : 0;
      best[i * width + j] = Math.max(together, best[(i + 1) * width + j], best[i * width + j + 1]);
    }
  }
  for (let i = 0, j = 0; i < removed.length && j < added.length; ) {
    const here = best[i * width + j];
    if (like[i][j] >= MIN_LIKENESS && here === like[i][j] + best[(i + 1) * width + j + 1]) pairs.set(i++, j++);
    else if (here === best[(i + 1) * width + j]) i++;
    else j++;
  }
  return pairs;
}

function addPart(parts: Part[], type: Part['type'], tokens: Token[], notes?: string[], before?: Token[]): void {
  const last = parts[parts.length - 1];
  if (last && last.type === type && (last.notes ?? []).join('\n') === (notes ?? []).join('\n')) {
    last.tokens.push(...tokens);
    last.before?.push(...(before ?? []));
  } else parts.push({ type, tokens: [...tokens], ...(notes ? { notes } : {}), ...(before ? { before: [...before] } : {}) });
}

function compareTokens(before: Token[], after: Token[], options: DiffOptions): { parts: Part[]; simplified: boolean } {
  const same = before.length === after.length && before.every((token, index) => token.key === after[index].key);
  const tooLong = !same && (before.length > options.maxTokens || after.length > options.maxTokens);
  let steps: Step[] | null;
  if (same) steps = before.map((_, index) => ({ type: 'equal', a: index, b: index }));
  else if (options.mode === 'line') steps = null;
  else steps = lineUp(before.map((token) => token.key), after.map((token) => token.key), tooLong ? 0 : options.maxMatrixSize);
  if (!steps) {
    const parts: Part[] = [];
    if (before.length) addPart(parts, 'delete', before);
    if (after.length) addPart(parts, 'insert', after);
    return { parts, simplified: options.mode === 'word' };
  }

  const parts: Part[] = [];
  let deleted: Token[] = [];
  let inserted: Token[] = [];
  const flush = () => {
    if (deleted.length) addPart(parts, 'delete', deleted);
    if (inserted.length) addPart(parts, 'insert', inserted);
    deleted = [];
    inserted = [];
  };
  steps.forEach((step, index) => {
    if (step.type === 'delete') deleted.push(before[step.a]);
    else if (step.type === 'insert') inserted.push(after[step.b]);
    else {
      const old = before[step.a];
      const now = after[step.b];
      const next = steps[index + 1]?.type;
      // "quick brown" to "slow red" reads better as one change than as two around a space.
      if (now.kind === 'space' && deleted.length && inserted.length && next && next !== 'equal') {
        deleted.push(old);
        inserted.push(now);
        return;
      }
      flush();
      // A space between two bold words shows nothing when only it is not bold.
      const notes = now.kind === 'space' ? describeProps(visibleOnSpace(old.props), visibleOnSpace(now.props)) : describeProps(old.props, now.props);
      if (notes.length === 0) addPart(parts, 'equal', [now]);
      else addPart(parts, 'format', [now], notes, [old]);
    }
  });
  flush();
  return { parts: joinFormats(parts), simplified: false };
}

function visibleOnSpace(props: Props): Props {
  const { Bold: _b, Italic: _i, 'Text color': _c, Font: _f, ...rest } = props;
  return rest;
}

/** Joins "bold", " ", "words" made bold together into one change. */
function joinFormats(parts: Part[]): Part[] {
  const joined: Part[] = [];
  for (const part of parts) {
    const gap = joined[joined.length - 1];
    const before = joined[joined.length - 2];
    if (
      part.type === 'format' && gap?.type === 'equal' && gap.tokens.every((token) => token.kind === 'space') &&
      before?.type === 'format' && before.notes!.join('\n') === part.notes!.join('\n')
    ) {
      joined.pop();
      before.tokens.push(...gap.tokens, ...part.tokens);
      before.before!.push(...gap.tokens, ...part.before!);
    } else joined.push(part);
  }
  return joined;
}

function countChanges(parts: Part[]): number {
  let changes = 0;
  parts.forEach((part, index) => {
    if (part.type === 'equal') return;
    if (part.type === 'insert' && parts[index - 1]?.type === 'delete') return; // one replacement
    changes += 1;
  });
  return changes;
}

const wordsIn = (tokens: Token[]) => tokens.filter(isWord).length;

export function compareBlocks(before: Block[], after: Block[], options: DiffOptions): DiffResult {
  const result: DiffResult = { items: [], changes: 0, wordsAdded: 0, wordsRemoved: 0, simplified: false };
  const push = (item: DiffItem) => {
    result.items.push(item);
    result.changes += item.changes;
    item.parts.forEach((part) => {
      if (part.type === 'insert') result.wordsAdded += wordsIn(part.tokens);
      if (part.type === 'delete') result.wordsRemoved += wordsIn(part.tokens);
    });
  };
  const whole = (type: 'added' | 'removed', block: Block) =>
    push({ type, block, parts: block.tokens.length ? [{ type: type === 'added' ? 'insert' : 'delete', tokens: block.tokens }] : [], notes: [], changes: 1 });
  const pair = (old: Block, now: Block) => {
    const { parts, simplified } = compareTokens(old.tokens, now.tokens, options);
    result.simplified ||= simplified;
    const notes = [...(old.kind === now.kind ? [] : [`${old.kind} changed to ${now.kind.toLowerCase()}`]), ...describeProps(old.props, now.props)];
    const changes = countChanges(parts) + (notes.length > 0 ? 1 : 0);
    push({ type: changes > 0 ? 'changed' : 'same', block: now, before: old, parts, notes, changes });
  };

  const steps = lineUp(before.map(textKey), after.map(textKey), options.maxMatrixSize);
  if (!steps) result.simplified = true;
  let removed: Block[] = [];
  let added: Block[] = [];
  const flush = () => {
    const pairs = pairUp(removed, added, options.maxMatrixSize);
    let next = 0;
    removed.forEach((block, index) => {
      const to = pairs.get(index);
      if (to === undefined) return whole('removed', block);
      while (next < to) whole('added', added[next++]);
      pair(block, added[next++]);
    });
    while (next < added.length) whole('added', added[next++]);
    removed = [];
    added = [];
  };
  (steps ?? [...before.map((_, a): Step => ({ type: 'delete', a, b: 0 })), ...after.map((_, b): Step => ({ type: 'insert', a: 0, b }))]).forEach((step) => {
    if (step.type === 'delete') removed.push(before[step.a]);
    else if (step.type === 'insert') added.push(after[step.b]);
    else {
      flush();
      pair(before[step.a], after[step.b]);
    }
  });
  flush();
  return result;
}
