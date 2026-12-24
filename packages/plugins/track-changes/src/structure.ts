// Structure helpers for track changes: blocks, and reading the document as a flat sequence of characters so the
// plugin can tell exactly what a native edit (paste, drop, IME composition) added.

/** The name on a change when the app has not said who is writing. */
export const UNKNOWN_AUTHOR = 'Unknown author';

export const BLOCK_TAGS = new Set([
  'p', 'div', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'td', 'th', 'tr',
  'table', 'tbody', 'thead', 'tfoot', 'section', 'article', 'figure', 'figcaption', 'dd', 'dt', 'dl',
]);

/** Blocks that hold text directly (a paragraph, a heading, a list item): the ones a paragraph break splits. */
export const TEXT_BLOCK_TAGS = new Set(['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'blockquote', 'dd', 'dt', 'figcaption']);

// Elements with no text of their own that count as one character of content.
export const ATOMIC_TAGS = new Set(['br', 'img', 'video', 'audio', 'svg', 'math', 'iframe', 'canvas', 'input', 'hr']);

export function isBlockElement(node: Node | null | undefined): boolean {
  return node instanceof Element && BLOCK_TAGS.has(node.localName);
}

export function isAtomic(node: Node | null | undefined): node is HTMLElement {
  return node instanceof Element && ATOMIC_TAGS.has(node.localName);
}

/** The text block `node` is in (inside `root`), or null. Table cells and list containers are not text blocks. */
export function textBlockOf(root: HTMLElement, node: Node | null): HTMLElement | null {
  for (let current: Node | null = node; current && current !== root; current = current.parentNode) {
    if (current instanceof Element && TEXT_BLOCK_TAGS.has(current.localName)) {
      // A div or li that holds other blocks is a container, not a text block.
      if ((current.localName === 'div' || current.localName === 'li' || current.localName === 'blockquote') &&
        Array.from(current.children).some((child) => TEXT_BLOCK_TAGS.has(child.localName) || child.localName === 'ul' || child.localName === 'ol')) {
        if (current === node) return null;
        continue;
      }
      return current as HTMLElement;
    }
  }
  return null;
}

/** All text blocks in `root`, in document order. */
export function textBlocks(root: HTMLElement): HTMLElement[] {
  const blocks: HTMLElement[] = [];
  root.querySelectorAll(Array.from(TEXT_BLOCK_TAGS).join(',')).forEach((element) => {
    if (textBlockOf(root, element) === element) blocks.push(element as HTMLElement);
  });
  return blocks;
}

/** The text block before `block` in document order, or null. */
export function previousTextBlock(root: HTMLElement, block: HTMLElement): HTMLElement | null {
  const blocks = textBlocks(root);
  const index = blocks.indexOf(block);
  return index > 0 ? blocks[index - 1] : null;
}

/** The text block after `block`, or null. */
export function nextTextBlock(root: HTMLElement, block: HTMLElement): HTMLElement | null {
  const blocks = textBlocks(root);
  const index = blocks.indexOf(block);
  return index >= 0 ? blocks[index + 1] ?? null : null;
}

/**
 * Moves `block`'s content to the end of `into` and removes `block`, then any container (a list, a list item that
 * held only it) left empty. This is what accepting a removed paragraph break does.
 */
export function joinBlocks(into: HTMLElement, block: HTMLElement): void {
  // A trailing <br> is not shown (it holds an empty line open, or ends a line the paragraph end ends anyway);
  // kept, the joined text would start on a new line.
  let last = into.lastChild;
  while (last && last.nodeType === Node.TEXT_NODE && (last as Text).data === '') last = last.previousSibling;
  if (last instanceof Element && last.localName === 'br') last.remove();
  while (block.firstChild) {
    const child = block.firstChild;
    if (child instanceof Element && (child.localName === 'ul' || child.localName === 'ol')) {
      // A nested list goes after the joined block rather than inside the text.
      const host = into.closest('li') || into;
      host.appendChild(child);
      continue;
    }
    if (child instanceof Element && child.localName === 'br' && !child.nextSibling && into.childNodes.length > 0) {
      child.remove();
      continue;
    }
    into.appendChild(child);
  }
  let parent = block.parentElement;
  block.remove();
  while (parent && parent.childElementCount === 0 && !(parent.textContent || '').trim() &&
    ['ul', 'ol', 'li', 'blockquote'].includes(parent.localName)) {
    const next = parent.parentElement;
    parent.remove();
    parent = next;
  }
}

/** One character of the flattened content and where it lives. */
export type FlatPosition =
  | { kind: 'text'; node: Text; offset: number }
  | { kind: 'block'; block: HTMLElement }
  | { kind: 'atomic'; node: HTMLElement };

export interface FlatContent {
  /** One character per text character, '\n' at the start of each text block, '\uFFFC' per atomic element. */
  text: string;
  positions: FlatPosition[];
}

/** A <br> with nothing after it in its block: the browser's placeholder that keeps an empty line open, not content. */
export function isPlaceholderBreak(br: Element): boolean {
  for (let node: Node | null = br; node; node = node.parentNode) {
    for (let next = node.nextSibling; next; next = next.nextSibling) {
      if (next.nodeType === Node.TEXT_NODE && (next as Text).data.replace(/\u200B/g, '').length > 0) return false;
      if (next instanceof Element && (isAtomic(next) || (next.textContent || '').length > 0)) return false;
    }
    const parent = node.parentNode;
    if (!parent || (parent instanceof Element && TEXT_BLOCK_TAGS.has(parent.localName))) break;
  }
  return true;
}

/** Reads `root` as a flat character sequence. `skip` leaves out subtrees (the review card, other UI). */
export function flattenContent(root: HTMLElement, skip?: (element: Element) => boolean): FlatContent {
  let text = '';
  const positions: FlatPosition[] = [];
  const visit = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      const data = (node as Text).data;
      for (let offset = 0; offset < data.length; offset += 1) {
        text += data[offset];
        positions.push({ kind: 'text', node: node as Text, offset });
      }
      return;
    }
    if (!(node instanceof Element)) return;
    if (skip?.(node)) return;
    if (node.localName === 'br' && isPlaceholderBreak(node)) return;
    if (isAtomic(node)) {
      text += '\uFFFC';
      positions.push({ kind: 'atomic', node: node as HTMLElement });
      return;
    }
    if (node !== root && textBlockOf(root, node) === node) {
      text += '\n';
      positions.push({ kind: 'block', block: node as HTMLElement });
    }
    node.childNodes.forEach(visit);
  };
  root.childNodes.forEach(visit);
  return { text, positions };
}

/** The browser turns the no-break space it keeps at the end of a line into a plain one as the next word is typed. */
const plainSpaces = (text: string) => text.replace(/\u00A0/g, ' ');

/**
 * Where `later` differs from `earlier` by an insertion: [start, end) in `later`. `caret` (an index in `later`, the
 * end of what was inserted when the browser leaves the caret there) settles ambiguous cases such as typing "a"
 * next to an "a". Returns null when nothing new is there.
 */
export function insertedSpan(earlier: string, later: string, caret?: number | null): [number, number] | null {
  const before = plainSpaces(earlier);
  const after = plainSpaces(later);
  const delta = after.length - before.length;
  if (delta > 0 && typeof caret === 'number' && caret >= delta && caret <= after.length) {
    const start = caret - delta;
    if (after.slice(0, start) === before.slice(0, start) && after.slice(caret) === before.slice(start)) {
      return [start, caret];
    }
  }
  let prefix = 0;
  while (prefix < before.length && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  // Not a pure insertion (something was also removed): still report what is new, so it is not left unmarked.
  return after.length - suffix > prefix ? [prefix, after.length - suffix] : null;
}

export interface ReplacedSpan {
  /** What was taken out: [start, end) in the earlier text. */
  start: number;
  end: number;
  /** What was put in its place. */
  text: string;
}

/**
 * The smallest replacement that turns `earlier` into `later`. `caret` (an index in `later`, where the new text ends)
 * settles ambiguous cases, as in `insertedSpan`.
 */
export function replacedSpan(earlier: string, later: string, caret?: number | null): ReplacedSpan {
  const before = plainSpaces(earlier);
  const after = plainSpaces(later);
  const shorter = Math.min(before.length, after.length);
  let suffix = 0;
  const limit = typeof caret === 'number' ? Math.min(shorter, after.length - caret) : shorter;
  while (suffix < limit && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix += 1;
  let prefix = 0;
  while (prefix < shorter - suffix && before[prefix] === after[prefix]) prefix += 1;
  // Half of an emoji is not a character.
  if (prefix > 0 && /[\uD800-\uDBFF]/.test(before[prefix - 1])) prefix -= 1;
  return { start: prefix, end: before.length - suffix, text: later.slice(prefix, later.length - suffix) };
}

/** The DOM range of [start, end) in the flattened content; `end` is past `start`. */
export function flatRange(flat: FlatContent, start: number, end: number): Range {
  const range = document.createRange();
  const first = flat.positions[start];
  const last = flat.positions[end - 1];
  if (last.kind === 'text') range.setEnd(last.node, last.offset + 1);
  else if (last.kind === 'atomic') range.setEndAfter(last.node);
  else range.setEnd(last.block, 0);
  if (first.kind === 'text') range.setStart(first.node, first.offset);
  else if (first.kind === 'atomic') range.setStartBefore(first.node);
  else {
    // A paragraph break: it begins where the text before it ends.
    const earlier = flat.positions[start - 1];
    if (earlier?.kind === 'text') range.setStart(earlier.node, earlier.offset + 1);
    else if (earlier?.kind === 'atomic') range.setStartAfter(earlier.node);
    else range.setStart(first.block, 0);
  }
  return range;
}

/** The index in the flattened content of a DOM point (a caret), or null when it is not in `root`. */
export function flatIndexOf(root: HTMLElement, flat: FlatContent, container: Node, offset: number): number | null {
  if (!root.contains(container)) return null;
  const point = document.createRange();
  point.setStart(container, offset);
  point.collapse(true);
  const probe = document.createRange();
  const compareTo = (node: Node, at: number) => {
    probe.setStart(node, at);
    probe.collapse(true);
    return point.compareBoundaryPoints(Range.START_TO_START, probe);
  };

  // The number of flattened characters before the point, comparing once per text node rather than per character.
  const { positions } = flat;
  let index = 0;
  let i = 0;
  while (i < positions.length) {
    const position = positions[i];
    if (position.kind === 'text') {
      let end = i;
      while (end < positions.length) {
        const next = positions[end];
        if (next.kind !== 'text' || next.node !== position.node) break;
        end += 1;
      }
      const run = end - i;
      if (container === position.node) {
        return index + Math.max(0, Math.min(offset - position.offset, run));
      }
      if (compareTo(position.node, position.offset) <= 0) return index;
      index += run;
      i = end;
      continue;
    }
    if (position.kind === 'block') {
      const order = compareTo(position.block, 0);
      // A point exactly at a block's start belongs after its '\n'.
      if (order < 0) return index;
    } else {
      probe.setStartBefore(position.node);
      probe.collapse(true);
      if (point.compareBoundaryPoints(Range.START_TO_START, probe) <= 0) return index;
    }
    index += 1;
    i += 1;
  }
  return index;
}
