// What happens to the text and the mentions in it. Nothing here needs React.

/** Someone or something named in the text. `text.slice(start, end)` is what the person sees, such as `@Ana`. */
export interface Mention<Data = unknown> {
  id: string;
  label: string;
  /** The character it was found with, such as `@`. */
  trigger: string;
  start: number;
  end: number;
  /** What you gave the suggestion. */
  data?: Data;
}

export interface Content {
  text: string;
  mentions: Mention[];
}

export interface Selection {
  start: number;
  end: number;
}

export const EMPTY: Content = { text: '', mentions: [] };

/** Replaces a part of the text. Mentions behind it move along; one that is cut into becomes ordinary text. */
export function replace({ text, mentions }: Content, start: number, end: number, by: string, added: Mention[] = []): Content {
  const shift = by.length - (end - start);
  const kept: Mention[] = [];
  for (const mention of mentions) {
    if (mention.end <= start) kept.push(mention);
    else if (mention.start >= end) kept.push(shift ? { ...mention, start: mention.start + shift, end: mention.end + shift } : mention);
  }
  return {
    text: text.slice(0, start) + by + text.slice(end),
    mentions: [...kept, ...added.map((mention) => ({ ...mention, start: mention.start + start, end: mention.end + start }))].sort((a, b) => a.start - b.start),
  };
}

/**
 * The phone only says what the text is now. This finds what was typed, and where the caret is after it.
 * With equal characters side by side there are several answers; the caret before the change tells which is right.
 */
export function typed(content: Content, next: string, before: Selection): { content: Content; caret: number } {
  const { text } = content;
  if (next === text) return { content, caret: before.end };
  const short = Math.min(text.length, next.length);
  let prefix = 0;
  while (prefix < short && text[prefix] === next[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < short && text[text.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix += 1;
  const lowest = short - suffix;
  if (lowest < prefix) {
    const removed = before.end > before.start ? 0 : Math.max(0, text.length - next.length);
    prefix = Math.max(lowest, Math.min(prefix, before.start - removed));
  }
  suffix = Math.min(suffix, short - prefix);
  const by = next.slice(prefix, next.length - suffix);
  return { content: replace(content, prefix, text.length - suffix, by), caret: prefix + by.length };
}

/** Without the empty space around it, as it is sent. */
export function trimmed({ text, mentions }: Content): Content {
  const start = text.length - text.trimStart().length;
  const out = text.trim();
  return { text: out, mentions: start ? mentions.map((mention) => ({ ...mention, start: mention.start - start, end: mention.end - start })) : mentions };
}

export interface Query {
  trigger: string;
  text: string;
  start: number;
  end: number;
}

const LONGEST_QUERY = 40;

/** What is being looked for at the caret, such as `an` in `Hi @an|`. */
export function queryAt({ text, mentions }: Content, { start, end }: Selection, triggers: ReadonlyArray<{ trigger: string; onlyAtStart?: boolean }>): Query | undefined {
  if (start !== end || end > text.length) return undefined;
  let at = end;
  while (at > 0 && end - at <= LONGEST_QUERY && !/\s/.test(text[at - 1])) at -= 1;
  const word = text.slice(at, end);
  let found: Query | undefined;
  for (const { trigger, onlyAtStart } of triggers) {
    const from = word.lastIndexOf(trigger);
    if (from < 0 || (found && at + from < found.start)) continue;
    // Not in the middle of a word, as in a mail address.
    if (from > 0 && !/[([{"'«“‘,;:¿¡、。「（]/.test(word[from - 1])) continue;
    const begin = at + from;
    if (onlyAtStart && text.slice(0, begin).trim()) continue;
    if (mentions.some((mention) => mention.start <= begin && begin < mention.end)) continue;
    found = { trigger, text: text.slice(begin + trigger.length, end), start: begin, end };
  }
  return found;
}

export type Format = 'bold' | 'italic' | 'code' | 'list';
const MARKS = { bold: '**', italic: '_', code: '`' } as const;

/** Puts Markdown around what is selected, or takes it away. */
export function format(content: Content, { start, end }: Selection, kind: Format): { content: Content; selection: Selection } {
  const { text } = content;
  if (kind === 'list') {
    const first = text.lastIndexOf('\n', start - 1) + 1;
    const lines: number[] = [first];
    for (let at = text.indexOf('\n', first); at >= 0 && at < end; at = text.indexOf('\n', at + 1)) lines.push(at + 1);
    const listed = lines.every((at) => text.startsWith('- ', at));
    let next = content;
    // From the end, so that the places before stay right.
    for (const at of [...lines].reverse()) {
      if (listed) next = replace(next, at, at + 2, '');
      else if (!text.startsWith('- ', at)) next = replace(next, at, at, '- ');
    }
    const by = next.text.length - text.length;
    const one = listed ? -2 : text.startsWith('- ', first) ? 0 : 2;
    const from = Math.max(first, start + one);
    return { content: next, selection: { start: start === end ? from : Math.min(from, end + by), end: Math.max(from, end + by) } };
  }
  const mark = MARKS[kind];
  const size = mark.length;
  // Spaces at the edges stay outside: `** a**` is not bold.
  while (start < end && /\s/.test(text[start])) start += 1;
  while (end > start && /\s/.test(text[end - 1])) end -= 1;
  if (start >= size && text.slice(start - size, start) === mark && text.slice(end, end + size) === mark) {
    const open = replace(content, end, end + size, '');
    return { content: replace(open, start - size, start, ''), selection: { start: start - size, end: end - size } };
  }
  const closed = replace(content, end, end, mark);
  return { content: replace(closed, start, start, mark), selection: { start: start + size, end: end + size } };
}

/** The text with each mention written the way your server wants it: `writeMentions(message, (m) => `<@${m.id}>`)`. */
export function writeMentions({ text, mentions }: Content, write: (mention: Mention) => string): string {
  let out = '';
  let at = 0;
  for (const mention of mentions) {
    out += text.slice(at, mention.start) + write(mention);
    at = mention.end;
  }
  return out + text.slice(at);
}

const RTL = /[\u0591-\u07ff\u0860-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
const LTR = /[A-Za-z\u00c0-\u02b8\u0370-\u0590\u0904-\u1fff\u2c00-\ufb1c]/;
/** By the first letter that has a direction. */
export function isRtl(text: string): boolean | undefined {
  for (const char of text) {
    if (RTL.test(char)) return true;
    if (LTR.test(char)) return false;
  }
  return undefined;
}
