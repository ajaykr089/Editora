import { activeSelection } from '../ui/shadowSelection';

/**
 * Chromium and WebKit, joining two blocks (Backspace at the start of one, Delete at the end of one), keep the
 * look of the moved text by writing the styles it inherits onto it (`<span style="…">` around plain text, a
 * `style` on a `<b>` or `<a>`) whenever they look different from the block it moves into. They compare the
 * style as written with the computed one, so a font list with an alias (`BlinkMacSystemFont` computes as
 * `system-ui`) or a style set as `inherit` looks different when it is not, and every join left
 * `style="font-family: …"` in the document, pinning that font on the text.
 *
 * Before such an edit, `rememberInlineStyles` notes the `style` of every element in the blocks it can touch;
 * after it, `removeJoinStyles` takes from each element the edit made or restyled the declarations that compute
 * to the same value as on its parent, and unwraps a span left with no attributes.
 *
 * It also takes the look of the block that went away: a paragraph joined to a heading left small text in the
 * heading, in a color that was wrong in the other color mode. Before an edit that can join, the text behind it is
 * noted with the styles set on it and the look its block gave it; after the edit, a declaration with that look goes
 * unless an element inside the block had set it. Styles the author set on the text are left alone.
 */

/** Edits that can join two blocks. */
export const JOIN_INPUT_TYPE = /^(delete|insertParagraph$|insertLineBreak$|insertText$|insertReplacementText$)/;

/** The `style` attribute of each element in the blocks an edit can change, from before it. */
export type InlineStyles = WeakMap<Element, string | null>;

const BLOCK_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th, div, dd, dt, figcaption';

function blockOf(node: Node | null, root: HTMLElement): HTMLElement | null {
  let element: Element | null =
    node && node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement ?? null;
  while (element && element !== root) {
    if (element.matches(BLOCK_SELECTOR) && root.contains(element)) return element as HTMLElement;
    element = element.parentElement;
  }
  return null;
}

/** The blocks an edit at the current selection can change: the selected ones and their neighbours. */
function blocksAround(root: HTMLElement): HTMLElement[] {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return [];
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return [];
  const blocks = new Set<HTMLElement>();
  for (const node of [range.startContainer, range.endContainer]) {
    const block = blockOf(node, root);
    if (!block) continue;
    blocks.add(block);
    for (const sibling of [block.previousElementSibling, block.nextElementSibling]) {
      if (sibling instanceof HTMLElement) blocks.add(sibling);
    }
  }
  return Array.from(blocks);
}

/** What the browsers write on moved text to keep its look. */
const LOOK_PROPERTIES = [
  'color', 'background-color', 'font-family', 'font-size', 'font-style', 'font-weight', 'font-stretch',
  'font-variant-ligatures', 'font-variant-caps', 'font-variant-numeric', 'font-variant-east-asian',
  'font-variant-alternates', 'font-variant-position', 'font-variant-emoji', 'letter-spacing', 'line-height',
  'text-align', 'text-indent', 'text-transform', 'white-space', 'white-space-collapse', 'text-wrap-mode',
  'word-spacing', 'orphans', 'widows', 'caret-color', '-webkit-text-stroke-width', '-webkit-text-stroke-color',
  '-webkit-text-fill-color', 'text-decoration-line', 'text-decoration-style', 'text-decoration-color',
  'text-decoration-thickness', '-webkit-text-decorations-in-effect',
];

type Look = Map<string, string>;

/** A run of the text behind the edit, as it was before it. */
interface TextRun {
  /** Where it starts and ends in `JoinNote.text`. */
  start: number;
  end: number;
  /** The elements around it inside its block, innermost first. */
  tags: string[];
  /** The properties set in the `style` of those elements. */
  set: Set<string>;
  /** The looks of those elements. */
  looks: Look[];
}

interface JoinNote {
  /** The text from the edit to the end of its block, without white space (a join can change that). */
  text: string;
  runs: TextRun[];
  /** The looks of the block and of everything around it: a background is that of an ancestor. */
  blockLooks: Look[];
}

const joinNotes = new WeakMap<InlineStyles, JoinNote>();
/** The notes of typing at a caret, which joins nothing: a color or size on that text was just chosen for it. */
const typingNotes = new WeakSet<InlineStyles>();

const squeeze = (text: string): string => text.replace(/\s+/g, '');

/** The text nodes from a spot on, in the block of the first one with text, and what each holds from there. */
function textFrom(root: HTMLElement, node: Node, offset: number, only?: HTMLElement): Array<{ node: Text; text: string }> {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setStart(node, offset);
  const found: Array<{ node: Text; text: string }> = [];
  let block = only ?? null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  if (node.nodeType === Node.TEXT_NODE) walker.currentNode = node;
  let current = (node.nodeType === Node.TEXT_NODE ? node : walker.nextNode()) as Text | null;
  for (; current; current = walker.nextNode() as Text | null) {
    if (!range.intersectsNode(current)) continue;
    const text = squeeze(current === node ? current.data.slice(offset) : current.data);
    if (!text && !block) continue;
    const own = blockOf(current, root);
    if (!own || (block && own !== block)) break;
    block = own;
    found.push({ node: current, text });
  }
  return found;
}

/** Whether there is no text between a spot and one end of its block. */
function atEdge(block: HTMLElement, node: Node, offset: number, edge: 'start' | 'end'): boolean {
  const range = document.createRange();
  range.selectNodeContents(block);
  if (edge === 'start') range.setEnd(node, offset);
  else range.setStart(node, offset);
  return !squeeze(range.toString());
}

/** Notes the text behind the coming edit, when that edit can join its block to another. */
function noteJoin(root: HTMLElement, inputType: string | undefined): JoinNote | null {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;
  const { endContainer, endOffset } = range;
  if (range.collapsed) {
    // Typing joins nothing, and neither does a deletion inside a block.
    if (inputType?.startsWith('insert')) return null;
    const block = blockOf(endContainer, root);
    if (block && !atEdge(block, endContainer, endOffset, 'start') && !atEdge(block, endContainer, endOffset, 'end')) return null;
  } else if (blockOf(range.startContainer, root) === blockOf(endContainer, root)) {
    return null;
  }
  const texts = textFrom(root, endContainer, endOffset);
  const block = texts.length ? blockOf(texts[0].node, root) : null;
  if (!block) return null;

  const looks = new Map<Element, Look>();
  const lookOf = (element: Element): Look => {
    let look = looks.get(element);
    if (!look) {
      const computed = getComputedStyle(element);
      look = new Map(LOOK_PROPERTIES.map((property) => [property, computed.getPropertyValue(property)]));
      looks.set(element, look);
    }
    return look;
  };
  const note: JoinNote = { text: '', runs: [], blockLooks: [] };
  for (let element: Element | null = block; element; element = element.parentElement) note.blockLooks.push(lookOf(element));
  for (const { node, text } of texts) {
    const run: TextRun = { start: note.text.length, end: note.text.length + text.length, tags: [], set: new Set(), looks: [] };
    for (let element = node.parentElement; element && element !== block; element = element.parentElement) {
      run.tags.push(element.tagName);
      run.looks.push(lookOf(element));
      for (let i = 0; i < element.style.length; i++) run.set.add(element.style.item(i));
    }
    note.text += text;
    note.runs.push(run);
  }
  return note;
}

/** A value that depends on where it stands: Chromium copies `font-size: 1.5em` from the heading's rule. */
const RELATIVE_VALUE = /(?:em|%|^[\d.]+)$|^(?:inherit|larger|smaller|bolder|lighter)$|var\(/;

/** The noted runs a piece of the moved text comes from. White space alone has no length: it is found by its place. */
function runsAt(note: JoinNote, start: number, end: number): TextRun[] {
  if (end > start) return note.runs.filter((run) => run.start < end && run.end > start);
  const spaces = note.runs.filter((run) => run.start === start && run.end === start);
  return spaces.length ? spaces : note.runs.filter((run) => run.start <= start && run.end >= start);
}

/** Drops the look of the block that went away from the text the edit moved. Returns the elements it changed. */
function dropBlockLook(root: HTMLElement, touched: HTMLElement[], note: JoinNote): Set<HTMLElement> {
  const changed = new Set<HTMLElement>();
  const selection = activeSelection();
  const block = selection?.anchorNode ? blockOf(selection.anchorNode, root) : null;
  if (!selection?.anchorNode || !block) return changed;
  // The text behind the edit is now the text behind the caret; anything before it was typed or stood there.
  const moved = textFrom(root, selection.anchorNode, selection.anchorOffset, block);
  const from = note.text.indexOf(moved.map(({ text }) => text).join(''));
  if (!moved.length || from < 0) return changed;
  const caret = document.createRange();
  caret.setStart(selection.anchorNode, selection.anchorOffset);
  for (const element of touched) {
    // Text of its own before the caret: not only moved text.
    const ahead = document.createRange();
    ahead.selectNodeContents(element);
    if (ahead.comparePoint(caret.startContainer, caret.startOffset) === 0) {
      ahead.setEnd(caret.startContainer, caret.startOffset);
      if (squeeze(ahead.toString())) continue;
    }
    const runs: Array<{ run: TextRun; tags: string[] }> = [];
    let at = from;
    for (const { node, text } of moved) {
      if (element.contains(node)) {
        const tags: string[] = [];
        for (let e = node.parentElement; e && e !== block; e = e.parentElement) tags.push(e.tagName);
        for (const run of runsAt(note, at, at + text.length)) runs.push({ run, tags });
      }
      at += text.length;
    }
    if (!runs.length) continue;
    const computed = getComputedStyle(element);
    const dropped: string[] = [];
    for (let i = 0; i < element.style.length; i++) {
      const property = element.style.item(i);
      if (!LOOK_PROPERTIES.includes(property)) continue;
      const value = computed.getPropertyValue(property);
      const relative = RELATIVE_VALUE.test(element.style.getPropertyValue(property));
      const given = runs.every(({ run, tags }) => {
        if (run.set.has(property)) return false;
        // The look of a <code> or a link comes with its element, when that is still there.
        const looks = run.tags.every((tag) => tags.includes(tag)) ? [...run.looks, ...note.blockLooks] : note.blockLooks;
        return relative || looks.some((look) => look.get(property) === value);
      });
      if (given) dropped.push(property);
    }
    for (const property of dropped) element.style.removeProperty(property);
    if (dropped.length) changed.add(element);
    if (element.style.length === 0) element.removeAttribute('style');
  }
  return changed;
}

/**
 * Notes the inline styles in the blocks the coming edit can change (pass the result to `removeJoinStyles`), and
 * the look of the text it can move to another block. With the `inputType`, typing skips that second part.
 */
export function rememberInlineStyles(root: HTMLElement, inputType?: string): InlineStyles {
  const styles: InlineStyles = new WeakMap();
  for (const block of blocksAround(root)) {
    styles.set(block, block.getAttribute('style'));
    block.querySelectorAll('*').forEach((element) => styles.set(element, element.getAttribute('style')));
  }
  const note = noteJoin(root, inputType);
  if (note) joinNotes.set(styles, note);
  if (inputType?.startsWith('insert') && activeSelection()?.isCollapsed) typingNotes.add(styles);
  return styles;
}

/** Drops the declarations that compute to the same value as on the parent. True when it dropped any. */
function dropRedundant(element: HTMLElement, only?: string): boolean {
  const parent = element.parentElement;
  if (!parent || element.style.length === 0) return false;
  const own = getComputedStyle(element);
  const inherited = getComputedStyle(parent);
  const redundant: string[] = [];
  for (let i = 0; i < element.style.length; i++) {
    const property = element.style.item(i);
    if (only && property !== only) continue;
    if (own.getPropertyValue(property) === inherited.getPropertyValue(property)) redundant.push(property);
  }
  for (const property of redundant) element.style.removeProperty(property);
  if (element.style.length === 0) element.removeAttribute('style');
  return redundant.length > 0;
}

/**
 * Removes the styles the browser just wrote in the edit (on elements not in `before`, or whose `style` changed)
 * that change nothing or that only keep the look of the block the text came from. Returns true when it changed the content. The selection stays on the same characters.
 */
export function removeJoinStyles(root: HTMLElement, before: InlineStyles | null): boolean {
  if (!before) return false;
  const touched: HTMLElement[] = [];
  for (const block of blocksAround(root)) {
    block.querySelectorAll('[style]').forEach((element) => {
      if (!(element instanceof HTMLElement)) return;
      if (before.has(element) && before.get(element) === element.getAttribute('style')) return;
      touched.push(element);
    });
  }
  if (!touched.length) return false;
  const note = joinNotes.get(before);
  const freed = note ? dropBlockLook(root, touched, note) : null;
  // Text typed where a deletion ended gets the font list again; the rest of its look is what the author picked.
  const typing = typingNotes.has(before);
  // Outermost first, so an inner element compares against its parent as it will be.
  const changed = touched.filter((element) => dropRedundant(element, typing ? 'font-family' : undefined) || freed?.has(element));
  const bare = changed.filter((element) => element.tagName === 'SPAN' && element.attributes.length === 0);
  if (!bare.length) return changed.length > 0;
  // Moving a node drags any selection end inside it to where the node was, which ends up after the moved text:
  // note both ends first (a text node keeps its identity; an end on a span itself becomes a spot in its parent).
  const selection = activeSelection();
  const ends =
    selection && selection.rangeCount > 0 && selection.anchorNode && selection.focusNode
      ? [
          { node: selection.anchorNode, offset: selection.anchorOffset },
          { node: selection.focusNode, offset: selection.focusOffset },
        ]
      : null;
  for (const span of bare) {
    const parent = span.parentNode;
    if (!parent) continue;
    const index = Array.prototype.indexOf.call(parent.childNodes, span) as number;
    for (const end of ends ?? []) {
      if (end.node === span) {
        end.node = parent;
        end.offset = index + end.offset;
      } else if (end.node === parent && end.offset > index) {
        end.offset += span.childNodes.length - 1;
      }
    }
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
  }
  if (ends && selection) {
    try {
      selection.setBaseAndExtent(ends[0].node, ends[0].offset, ends[1].node, ends[1].offset);
    } catch {
      /* an end that no longer fits: leave the selection where the browser put it */
    }
  }
  return true;
}
