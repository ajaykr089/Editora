/**
 * Bidirectional reconciliation between a contentEditable DOM subtree and a Yjs Y.XmlFragment.
 *
 * There is no structured document model in @editora/core to bind a CRDT to (the live edit path is
 * raw contentEditable HTML - see the plugin README), so the shared document follows the DOM:
 *
 * - Elements are mirrored as Y.XmlElements with the same tag and attributes.
 * - An element that holds text (a paragraph, heading, list item, table cell...) holds ONE
 *   Y.XmlText. Formatting elements inside it (b, i, a, span with attributes, tracked-change
 *   markers...) are formatting attributes on that text, the way y-prosemirror and Quill deltas
 *   store marks. Every other element inside it (br, img, mentions, a nested list in a list item)
 *   is a Y.XmlElement embedded in the text.
 * - Containers of blocks only (ul, table, a div around paragraphs) keep their children as a list.
 *
 * Storing formatting as attributes is what lets two people format the same sentence while out of
 * sync: bolding "The" is a format operation on characters that already exist, not a delete of the
 * text node and an insert of three new ones.
 *
 * Child lists and embeds are matched by content, not by position, before anything is changed: a
 * paragraph added above another is an insert, and the paragraphs below it keep their identity, so a
 * collaborator's concurrent edit to one of them stays in that paragraph.
 *
 * Subtrees that are not editable in place (`contenteditable="false"` widgets such as formulas,
 * mentions or page breaks, except tracked-change markers) are mirrored node for node, so their
 * exact markup survives; an editable part inside one (`contenteditable="true"`, a figure caption)
 * is a text holder again.
 *
 * Documents written before this model (every inline element as its own Y.XmlElement) still load:
 * Y -> DOM renders either shape. A block in the old shape keeps it while edits only change its
 * text, and is rewritten in the new shape the first time its formatting or structure changes.
 *
 * Only Element and Text DOM nodes are mirrored - comments and other node types are ignored.
 */
import * as Y from 'yjs';
import { createBlockedPlaceholder, isAllowedAttribute, isBlockedElement, isBlockedPlaceholder, isLocalOnly } from './sanitize';

type YChild = Y.XmlText | Y.XmlElement;
type YParent = Y.XmlFragment | Y.XmlElement;
type Attrs = Record<string, unknown>;
type DeltaOp = { insert?: unknown; retain?: number; delete?: number; attributes?: Attrs };

// Y.XmlFragment/Y.XmlElement.toArray() is typed to also allow Y.XmlHook (an
// escape hatch for embedding arbitrary non-XML values) - our converters
// never produce one, so narrow it away rather than threading it through
// every signature below.
function isYChild(node: Y.XmlText | Y.XmlElement | Y.XmlHook): node is YChild {
  return node instanceof Y.XmlText || node instanceof Y.XmlElement;
}

function yChildrenOf(parent: YParent): YChild[] {
  return parent.toArray().filter(isYChild);
}

/** The child nodes the shared document knows of: all but what only this client shows. */
function sharedNodesOf(parent: Node): ChildNode[] {
  return Array.from(parent.childNodes).filter((n) => !isLocalOnly(n));
}

function domChildrenOf(parent: Node): ChildNode[] {
  return sharedNodesOf(parent).filter((n) => n.nodeType === Node.TEXT_NODE || n.nodeType === Node.ELEMENT_NODE);
}

export function diffText(oldStr: string, newStr: string): { start: number; deleteCount: number; insertText: string } | null {
  if (oldStr === newStr) return null;

  let prefix = 0;
  const maxPrefix = Math.min(oldStr.length, newStr.length);
  while (prefix < maxPrefix && oldStr[prefix] === newStr[prefix]) prefix++;

  let suffix = 0;
  const maxSuffix = Math.min(oldStr.length - prefix, newStr.length - prefix);
  while (suffix < maxSuffix && oldStr[oldStr.length - 1 - suffix] === newStr[newStr.length - 1 - suffix]) suffix++;

  return {
    start: prefix,
    deleteCount: oldStr.length - prefix - suffix,
    insertText: newStr.slice(prefix, newStr.length - suffix)
  };
}

// ---------------------------------------------------------------------------------------------
// DOM element <-> Y element, as last reconciled (selection mapping and IME composition use it)
// ---------------------------------------------------------------------------------------------

const yElementByDom = new WeakMap<Element, Y.XmlElement>();

/** The Y element a DOM element was last reconciled with. */
export function yElementOf(el: Element): Y.XmlElement | undefined {
  return yElementByDom.get(el);
}

/** The Y.XmlText a text holder stores its content in, or null. */
export function yTextOf(el: Element): Y.XmlText | null {
  const yEl = yElementByDom.get(el);
  return yEl ? singleText(yEl) : null;
}

type FormatListener = (text: Y.XmlText, index: number, length: number, attrs: Record<string, unknown>) => void;
let formatListener: FormatListener | null = null;

/** Runs `fn` telling `listener` about every formatting change it makes, before it is made. */
export function withFormatListener<T>(listener: FormatListener, fn: () => T): T {
  const previous = formatListener;
  formatListener = listener;
  try {
    return fn();
  } finally {
    formatListener = previous;
  }
}

/** An element whose DOM is left alone in both directions for now (the block an IME is composing in). */
let held: Element | null = null;

export function withHeld<T>(el: Element | null, fn: () => T): T {
  const previous = held;
  held = el;
  try {
    return fn();
  } finally {
    held = previous;
  }
}

// ---------------------------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------------------------

/** Elements that start a block: never formatting around text. */
const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'caption', 'col', 'colgroup', 'dd', 'details', 'dialog', 'div',
  'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header',
  'hgroup', 'hr', 'html', 'legend', 'li', 'main', 'menu', 'nav', 'ol', 'optgroup', 'option', 'p', 'pre', 'section',
  'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul'
]);

/** Inline elements that are formatting around text, stored as formatting attributes. */
const MARK_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'big', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'kbd', 'mark',
  'q', 's', 'samp', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'time', 'tt', 'u', 'var'
]);

/**
 * Marks that can wrap each other with different attributes and both apply (a highlight span around a
 * coloured span). Every other mark is one per character: a link inside a link is not valid HTML, and
 * bold inside bold is just bold, so two people linking the same word end up with one link.
 */
const STACKING_MARKS = new Set(['span', 'font']);

/** Blocks that hold text even when they hold no text yet, or only a nested block (a list item with a sublist). */
const TEXT_HOLDER_TAGS = new Set([
  'address', 'blockquote', 'caption', 'dd', 'dt', 'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'legend', 'li', 'p',
  'pre', 'summary', 'td', 'th'
]);

const tagOf = (el: Element): string => el.tagName.toLowerCase();

/**
 * Text blocks that can turn into each other (a paragraph into a heading or a quote). The Y element
 * keeps its tag and records the new one in RETAG_ATTRIBUTE: a Y element's tag cannot change, and
 * replacing the element would drop what a collaborator types into it at the same time.
 */
const RETAG_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'blockquote', 'address']);
const RETAG_ATTRIBUTE = 'data-collab-tag';

const LIST_TAGS = new Set(['ul', 'ol']);
/**
 * A list stored flat: its items, nested ones included, are one sequence of li elements, each with
 * its depth and the attributes of the list it sits in. Indenting an item, or pressing Enter in an
 * item that has a sublist, then changes an attribute instead of moving the item into another list,
 * and a collaborator's edit inside the item survives (Yjs has no move: a moved node is a copy).
 */
const LIST_MODEL_ATTRIBUTE = 'data-collab-list-model';
const DEPTH_ATTRIBUTE = 'data-collab-depth';
const PARENT_LIST_ATTRIBUTE = 'data-collab-list';

/** Attributes the shared document uses for itself: never read from or written to the DOM. */
const RESERVED_ATTRIBUTES = new Set([RETAG_ATTRIBUTE, LIST_MODEL_ATTRIBUTE, DEPTH_ATTRIBUTE, PARENT_LIST_ATTRIBUTE]);

/**
 * Whether the subtree under `el` is mirrored node-for-node (`literal`), given whether its parent's is.
 * Widgets that are not editable in place keep their exact markup; tracked-change markers are locked
 * too, but they are formatting over text and must merge like any other formatting.
 */
function subtreeIsLiteral(el: Element, parentLiteral: boolean): boolean {
  const editable = el.getAttribute('contenteditable');
  if (editable === 'false') return !el.hasAttribute('data-track-change');
  if (editable !== null) return false; // 'true', '', 'plaintext-only': editable again
  return parentLiteral;
}

function isInlineContent(node: ChildNode): boolean {
  if (node.nodeType === Node.TEXT_NODE) return /\S/.test((node as Text).data);
  return node.nodeType === Node.ELEMENT_NODE && !BLOCK_TAGS.has(tagOf(node as Element));
}

/** Whether a new Y element for `el` stores its content as one Y.XmlText. */
function holdsText(el: Element): boolean {
  if (isBlockedPlaceholder(el)) return false;
  if (TEXT_HOLDER_TAGS.has(tagOf(el))) return true;
  const children = domChildrenOf(el);
  if (children.length === 0) return tagOf(el) === 'div';
  return children.some(isInlineContent);
}

/** An inline element inside a text holder that is stored as formatting rather than as an embed. */
function isMark(el: Element): boolean {
  if (!MARK_TAGS.has(tagOf(el)) || isBlockedPlaceholder(el)) return false;
  if (subtreeIsLiteral(el, false)) return false;
  // An empty <span class="x"></span> would vanish as formatting over no text: keep it as an embed.
  return sharedNodesOf(el).some(
    (n) => n.nodeType === Node.ELEMENT_NODE || (n.nodeType === Node.TEXT_NODE && (n as Text).data.length > 0)
  );
}

function isBlockedYElement(yEl: Y.XmlElement): boolean {
  return isBlockedElement(yEl.nodeName, yEl.getAttributes() as Record<string, string>);
}

/** The tag a Y element renders as: its own, or the one it was turned into (see RETAG_TAGS). */
function effectiveTag(yEl: Y.XmlElement): string {
  const own = yEl.nodeName.toLowerCase();
  const retag = yEl.getAttribute(RETAG_ATTRIBUTE);
  return typeof retag === 'string' && RETAG_TAGS.has(own) && RETAG_TAGS.has(retag) ? retag : own;
}

function yIsLiteral(yEl: Y.XmlElement, parentLiteral: boolean): boolean {
  const editable = yEl.getAttribute('contenteditable');
  if (editable === 'false') return yEl.getAttribute('data-track-change') === undefined;
  if (editable !== undefined && editable !== null) return false;
  return parentLiteral;
}

const isFlatList = (yEl: Y.XmlElement): boolean => yEl.getAttribute(LIST_MODEL_ATTRIBUTE) === 'flat';

function isSameTag(domEl: Element, yEl: Y.XmlElement): boolean {
  // A blocked remote element is only ever represented by its placeholder, and vice versa.
  if (isBlockedYElement(yEl)) return isBlockedPlaceholder(domEl);
  return !isBlockedPlaceholder(domEl) && tagOf(domEl) === effectiveTag(yEl);
}

function singleText(yEl: Y.XmlElement): Y.XmlText | null {
  const children = yChildrenOf(yEl);
  return children.length === 1 && children[0] instanceof Y.XmlText ? children[0] : null;
}

// ---------------------------------------------------------------------------------------------
// Text content, for matching nodes by content
// ---------------------------------------------------------------------------------------------

function yPlainContent(node: unknown): string {
  if (node instanceof Y.XmlText) {
    return (node.toDelta() as DeltaOp[]).map((op) => (typeof op.insert === 'string' ? op.insert : yPlainContent(op.insert))).join('');
  }
  if (node instanceof Y.XmlElement) return isBlockedYElement(node) ? '' : yChildrenOf(node).map(yPlainContent).join('');
  return '';
}

/** What a node is for matching: text blocks that can turn into each other are one kind. */
function domKind(node: Node, literal = false): string {
  if (node.nodeType === Node.TEXT_NODE) return '#text';
  if (isBlockedPlaceholder(node)) return '#blocked';
  const el = node as Element;
  const tag = tagOf(el);
  if (!literal && RETAG_TAGS.has(tag) && !subtreeIsLiteral(el, false)) return '#text-block';
  return tag;
}

function yKind(node: unknown, literal = false): string {
  if (node instanceof Y.XmlText) return plainText(node) === null ? '#formatted-text' : '#text';
  if (!(node instanceof Y.XmlElement) || isBlockedYElement(node)) return '#blocked';
  const tag = effectiveTag(node);
  if (!literal && RETAG_TAGS.has(tag) && !yIsLiteral(node, false)) return '#text-block';
  return tag;
}

/** Text of a node without the text of blocks nested in it (a list item's own words, not its sublist's). */
function domOwnText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node as Text).data;
  let text = '';
  for (const child of sharedNodesOf(node)) {
    if (child.nodeType === Node.TEXT_NODE) text += (child as Text).data;
    else if (child.nodeType === Node.ELEMENT_NODE && !BLOCK_TAGS.has(tagOf(child as Element))) text += domOwnText(child);
  }
  return text;
}

function yOwnText(node: unknown): string {
  if (node instanceof Y.XmlText) {
    return (node.toDelta() as DeltaOp[]).map((op) => (typeof op.insert === 'string' ? op.insert : isBlockEmbed(op.insert) ? '' : yOwnText(op.insert))).join('');
  }
  if (node instanceof Y.XmlElement) {
    if (isBlockedYElement(node)) return '';
    return yChildrenOf(node).map((child) => (isBlockEmbed(child) ? '' : yOwnText(child))).join('');
  }
  return '';
}

interface AlignItem {
  kind: string;
  /** All the text inside. */
  text: string;
  /** The node's own text, without nested blocks: what identifies a paragraph or list item best. */
  own: string;
}

const domItem = (literal: boolean) => (node: Node): AlignItem => ({ kind: domKind(node, literal), text: node.textContent ?? '', own: domOwnText(node) });
const yItem = (literal: boolean) => (node: unknown): AlignItem => ({ kind: yKind(node, literal), text: yPlainContent(node), own: yOwnText(node) });

/**
 * How alike two texts are, from their shared start and end. With `start` any shared start beats any
 * shared end: in the shared document a split block keeps its first part and a joined block stays the
 * earlier one, as Enter and Backspace do in an editor. So new blocks always go after the one they
 * came from (two people splitting neighbouring paragraphs get them in order), and two people joining
 * the same blocks keep the same one. On screen the node holding most of the content stays, with the
 * caret in it.
 */
function similarity(a: string, b: string, start = false): number {
  if (a === b) return 1;
  const max = Math.max(a.length, b.length);
  const min = Math.min(a.length, b.length);
  let prefix = 0;
  while (prefix < min && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < min - prefix && a[a.length - 1 - suffix] === b[b.length - 1 - suffix]) suffix++;
  if (!start) return (prefix + suffix) / max;
  return prefix > 0 ? 0.5 + (0.5 * prefix) / max : (0.5 * suffix) / max;
}

/**
 * Pairs the items of two sequences that are the same node, in order, by kind and content: an
 * unchanged run at either end pairs as is, and the middle pairs the most similar nodes of the same
 * kind. Unpaired items on one side are inserts, on the other deletes.
 */
function align(a: AlignItem[], b: AlignItem[], preferStart = false): Array<[number, number]> {
  const same = (i: number, j: number) => a[i].kind === b[j].kind && a[i].text === b[j].text;
  const head: Array<[number, number]> = [];
  let start = 0;
  while (start < a.length && start < b.length && same(start, start)) {
    head.push([start, start]);
    start++;
  }
  const tail: Array<[number, number]> = [];
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && same(endA - 1, endB - 1)) {
    endA--;
    endB--;
    tail.unshift([endA, endB]);
  }

  const n = endA - start;
  const m = endB - start;
  const middle: Array<[number, number]> = [];
  if (n > 0 && m > 0) {
    if (n * m > 4096) {
      // A very large change (a long paste): pair in order by kind rather than compare every pair.
      for (let k = 0; k < Math.min(n, m); k++) if (a[start + k].kind === b[start + k].kind) middle.push([start + k, start + k]);
    } else {
      // Best pairing that keeps order: pairing beats leaving both unpaired, closer content beats less close.
      const score = (i: number, j: number) => {
        const x = a[start + i];
        const y = b[start + j];
        if (x.kind !== y.kind) return -1;
        return 0.5 + 0.7 * similarity(x.own, y.own, preferStart) + 0.3 * similarity(x.text, y.text, preferStart);
      };
      const width = m + 1;
      const best = new Float64Array((n + 1) * width);
      for (let i = 1; i <= n; i++) {
        for (let j = 1; j <= m; j++) {
          const s = score(i - 1, j - 1);
          best[i * width + j] = Math.max(best[(i - 1) * width + j], best[i * width + j - 1], s >= 0 ? best[(i - 1) * width + j - 1] + s : -Infinity);
        }
      }
      for (let i = n, j = m; i > 0 && j > 0; ) {
        const s = score(i - 1, j - 1);
        if (s >= 0 && best[i * width + j] === best[(i - 1) * width + j - 1] + s) {
          middle.unshift([start + i - 1, start + j - 1]);
          i--;
          j--;
        } else if (best[i * width + j] === best[(i - 1) * width + j]) {
          i--;
        } else {
          j--;
        }
      }
    }
  }
  return [...head, ...middle, ...tail];
}

// ---------------------------------------------------------------------------------------------
// Text holders as a sequence of tokens (one per UTF-16 unit, or one per embed)
// ---------------------------------------------------------------------------------------------

interface Token {
  /** The character, or '\u0000' + kind for an embed. */
  tok: string;
  /** Formatting: mark key -> value. */
  attrs: Attrs;
  /** Canonical form of attrs, for comparison. */
  sig: string;
  /** The DOM element (DOM side) or embedded Y value (Y side) of an embed. */
  embed?: unknown;
  /** Text content of an embed, computed when first needed. */
  content?: string;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'undefined';
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(',')}}`;
}

function signature(attrs: Attrs): string {
  return Object.keys(attrs)
    .sort()
    .map((key) => `${key}=${stableJson(attrs[key])}`)
    .join('\u0001');
}

/**
 * The formatting attribute an element is stored as. A stacking mark's key names its attributes, so
 * two spans with different classes are two marks and nest; any other mark's key is its tag. The
 * value carries the attributes for rendering, in the element's own order.
 */
function markOf(el: Element): [string, Record<string, string>] {
  const attributes = Array.from(el.attributes).map((attr): [string, string] => [attr.name, attr.value]);
  const tag = tagOf(el);
  if (!STACKING_MARKS.has(tag) || attributes.length === 0) return [tag, Object.fromEntries(attributes)];
  const sorted = [...attributes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return [`${tag} ${JSON.stringify(sorted)}`, Object.fromEntries(attributes)];
}

const markTag = (key: string): string => key.split(' ', 1)[0].toLowerCase();

/** `listItem`: a flat list's item, whose sublists are items of the list, not part of its text. */
function flattenDom(el: Element, listItem = false): Token[] {
  const tokens: Token[] = [];
  const walk = (parent: Node, attrs: Attrs, sig: string): void => {
    for (const child of sharedNodesOf(parent)) {
      if (listItem && parent === el && child.nodeType === Node.ELEMENT_NODE && LIST_TAGS.has(tagOf(child as Element))) continue;
      if (child.nodeType === Node.TEXT_NODE) {
        const data = (child as Text).data;
        for (let i = 0; i < data.length; i++) tokens.push({ tok: data[i], attrs, sig });
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const element = child as Element;
        if (isMark(element)) {
          const [key, value] = markOf(element);
          const next = { ...attrs, [key]: value };
          walk(element, next, signature(next));
        } else if (BLOCK_TAGS.has(tagOf(element))) {
          // Formatting never wraps a block (a nested list): see readYText.
          tokens.push({ tok: `\u0000${domKind(element)}`, attrs: {}, sig: '', embed: element });
        } else {
          tokens.push({ tok: `\u0000${domKind(element)}`, attrs, sig, embed: element });
        }
      }
    }
  };
  walk(el, {}, '');
  return tokens;
}

function readYText(ytext: Y.XmlText): Token[] {
  const tokens: Token[] = [];
  for (const op of ytext.toDelta() as DeltaOp[]) {
    const attrs = op.attributes ?? {};
    const sig = signature(attrs);
    if (typeof op.insert === 'string') {
      for (let i = 0; i < op.insert.length; i++) tokens.push({ tok: op.insert[i], attrs, sig });
    } else if (isBlockEmbed(op.insert)) {
      // A block embedded next to formatted text can pick that formatting up when two people edit at
      // once (it is inserted exactly where the formatting ends). Formatting does not apply to blocks.
      tokens.push({ tok: `\u0000${yKind(op.insert)}`, attrs: {}, sig: '', embed: op.insert });
    } else {
      tokens.push({ tok: `\u0000${yKind(op.insert)}`, attrs, sig, embed: op.insert });
    }
  }
  return tokens;
}

const isBlockEmbed = (value: unknown): boolean => value instanceof Y.XmlElement && BLOCK_TAGS.has(value.nodeName.toLowerCase());

function embedContent(token: Token): string {
  if (token.content === undefined) {
    token.content = token.embed instanceof Element ? (token.embed.textContent ?? '') : yPlainContent(token.embed);
  }
  return token.content;
}

/** Same character, or an embed of the same kind and text. */
function sameToken(a: Token, b: Token): boolean {
  if (a.tok !== b.tok) return false;
  return a.embed === undefined || embedContent(a) === embedContent(b);
}

/** The text of a Y.XmlText that carries no formatting or embeds, or null. */
function plainText(ytext: Y.XmlText): string | null {
  let text = '';
  for (const op of ytext.toDelta() as DeltaOp[]) {
    if (typeof op.insert !== 'string' || (op.attributes && Object.keys(op.attributes).length)) return null;
    text += op.insert;
  }
  return text;
}

const isHighSurrogate = (tok: string | undefined) => !!tok && tok.length === 1 && tok.charCodeAt(0) >= 0xd800 && tok.charCodeAt(0) <= 0xdbff;
const isLowSurrogate = (tok: string | undefined) => !!tok && tok.length === 1 && tok.charCodeAt(0) >= 0xdc00 && tok.charCodeAt(0) <= 0xdfff;

// ---------------------------------------------------------------------------------------------
// DOM -> Y
// ---------------------------------------------------------------------------------------------

function buildText(el: Element): Y.XmlText {
  const ytext = new Y.XmlText();
  insertTokens(ytext, 0, flattenDom(el));
  return ytext;
}

function insertTokens(ytext: Y.XmlText, at: number, tokens: Token[]): void {
  let pos = at;
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];
    if (token.embed !== undefined) {
      const el = token.embed as Element;
      ytext.insertEmbed(pos, domElementToY(el, subtreeIsLiteral(el, false)), { ...token.attrs });
      pos += 1;
      i += 1;
      continue;
    }
    let text = '';
    let j = i;
    while (j < tokens.length && tokens[j].embed === undefined && tokens[j].sig === token.sig) text += tokens[j++].tok;
    // Explicit attributes ({} included) make Yjs apply exactly these, not inherit the left neighbour's.
    ytext.insert(pos, text, { ...token.attrs });
    pos += text.length;
    i = j;
  }
}

/** Replaces Y tokens [yStart, yEnd) with DOM tokens [dStart, dEnd), keeping what they share at either end. */
function spliceTokens(ytext: Y.XmlText, y: Token[], dom: Token[], yStart: number, yEnd: number, dStart: number, dEnd: number): void {
  let prefix = 0;
  const maxPrefix = Math.min(yEnd - yStart, dEnd - dStart);
  while (prefix < maxPrefix && sameToken(y[yStart + prefix], dom[dStart + prefix])) prefix++;
  if (prefix > 0 && prefix < maxPrefix && isHighSurrogate(dom[dStart + prefix - 1].tok)) prefix--;
  let suffix = 0;
  const maxSuffix = maxPrefix - prefix;
  while (suffix < maxSuffix && sameToken(y[yEnd - 1 - suffix], dom[dEnd - 1 - suffix])) suffix++;
  if (suffix > 0 && isLowSurrogate(dom[dEnd - suffix].tok)) suffix--;

  // Text both still share in the middle (two places changed in one go: autocorrect, replace all, a
  // script) stays as is, so a collaborator's concurrent edit inside it is not deleted with it.
  const kept = sharedRuns(y, dom, yStart + prefix, yEnd - suffix, dStart + prefix, dEnd - suffix);
  const bounds: Array<[number, number, number]> = [[yStart + prefix, dStart + prefix, 0], ...kept, [yEnd - suffix, dEnd - suffix, 0]];
  for (let k = bounds.length - 1; k > 0; k--) {
    const [yFrom, dFrom, length] = bounds[k - 1];
    const [yTo, dTo] = bounds[k];
    const deleteCount = yTo - (yFrom + length);
    if (deleteCount > 0) ytext.delete(yFrom + length, deleteCount);
    const inserted = dom.slice(dFrom + length, dTo);
    if (inserted.length) insertTokens(ytext, yFrom + length, inserted);
  }
}

/** Shortest run of shared characters worth keeping: shorter ones are coincidence, not the same text. */
const MIN_SHARED_RUN = 3;
/** Above this many character pairs the middle is replaced as a whole (a paste or a rewrite, not an edit). */
const MAX_SHARED_RUN_CELLS = 250_000;

/**
 * Runs of tokens that Y [ys, ye) and DOM [ds, de) share in the same order, as [y index, dom index,
 * length], from the longest common subsequence. Embeds and surrogate halves never count as shared.
 * When one side only added or only removed text (several bits typed before one sync), every kept
 * character is the same text, however short its run: retyping it would cut a collaborator's
 * concurrent typing loose from it.
 */
function sharedRuns(y: Token[], dom: Token[], ys: number, ye: number, ds: number, de: number): Array<[number, number, number]> {
  const n = ye - ys;
  const m = de - ds;
  if (n === 0 || m === 0 || n * m > MAX_SHARED_RUN_CELLS) return [];
  const equal = (i: number, j: number): boolean => {
    const a = y[ys + i];
    const b = dom[ds + j];
    return a.embed === undefined && b.embed === undefined && a.tok === b.tok && !isHighSurrogate(a.tok) && !isLowSurrogate(a.tok);
  };
  // lengths[i][j]: longest common subsequence of y[i..] and dom[j..].
  const width = m + 1;
  const lengths = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lengths[i * width + j] = equal(i, j)
        ? lengths[(i + 1) * width + j + 1] + 1
        : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
    }
  }
  const runs: Array<[number, number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (equal(i, j) && lengths[i * width + j] === lengths[(i + 1) * width + j + 1] + 1) {
      const last = runs[runs.length - 1];
      if (last && last[0] + last[2] === ys + i && last[1] + last[2] === ds + j) last[2]++;
      else runs.push([ys + i, ds + j, 1]);
      i++;
      j++;
    } else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) {
      i++;
    } else {
      j++;
    }
  }
  if (lengths[0] === Math.min(n, m)) return runs;
  return runs.filter((run) => run[2] >= MIN_SHARED_RUN);
}

/** What to change in the formatting of `from` to get that of `to`, or null. */
function formatChange(from: Token, to: Token): Attrs | null {
  if (from.sig === to.sig) return null;
  const change: Attrs = {};
  for (const key of Object.keys(from.attrs)) if (!(key in to.attrs)) change[key] = null;
  for (const [key, value] of Object.entries(to.attrs)) {
    if (!(key in from.attrs) || stableJson(from.attrs[key]) !== stableJson(value)) change[key] = value;
  }
  return change;
}

/** Makes a text holder's Y.XmlText match the element's DOM content. */
function reconcileTextFromDom(ytext: Y.XmlText, el: Element, listItem = false): void {
  const dom = flattenDom(el, listItem);
  let y = readYText(ytext);

  // 1. Characters and embeds. Formatting is left out of this comparison on purpose: a format change
  //    must stay a format operation, or concurrent formatting re-inserts text. Embeds in the changed
  //    stretch are matched by content first, so an embed that did not change (a nested list, an
  //    image) is kept rather than deleted and re-created.
  let prefix = 0;
  const maxPrefix = Math.min(dom.length, y.length);
  while (prefix < maxPrefix && sameToken(dom[prefix], y[prefix])) prefix++;
  let suffix = 0;
  const maxSuffix = Math.min(dom.length - prefix, y.length - prefix);
  while (suffix < maxSuffix && sameToken(dom[dom.length - 1 - suffix], y[y.length - 1 - suffix])) suffix++;

  if (prefix < dom.length - suffix || prefix < y.length - suffix) {
    const domEmbeds: number[] = [];
    const yEmbeds: number[] = [];
    for (let i = prefix; i < dom.length - suffix; i++) if (dom[i].embed !== undefined) domEmbeds.push(i);
    for (let i = prefix; i < y.length - suffix; i++) if (y[i].embed !== undefined) yEmbeds.push(i);
    const pairs = domEmbeds.length && yEmbeds.length
      ? align(
          domEmbeds.map((i) => ({ kind: dom[i].tok, text: embedContent(dom[i]), own: domOwnText(dom[i].embed as Element) })),
          yEmbeds.map((i) => ({ kind: y[i].tok, text: embedContent(y[i]), own: yOwnText(y[i].embed) }))
        ).map(([d, t]): [number, number] => [domEmbeds[d], yEmbeds[t]])
      : [];
    // Gaps between paired embeds, last first so earlier Y indexes stay valid.
    const bounds: Array<[number, number]> = [[prefix - 1, prefix - 1], ...pairs, [dom.length - suffix, y.length - suffix]];
    for (let k = bounds.length - 1; k > 0; k--) {
      const [dPrev, yPrev] = bounds[k - 1];
      const [dNext, yNext] = bounds[k];
      spliceTokens(ytext, y, dom, yPrev + 1, yNext, dPrev + 1, dNext);
    }
    y = readYText(ytext);
  }
  if (y.length !== dom.length) return; // cannot happen; never format against a misaligned text

  // 2. Embeds: bring their own content up to date.
  for (let i = 0; i < dom.length; i++) {
    const domEmbed = dom[i].embed as Element | undefined;
    const yEmbed = y[i].embed;
    if (!domEmbed || !(yEmbed instanceof Y.XmlElement) || isBlockedPlaceholder(domEmbed)) continue;
    if (dom[i].tok !== y[i].tok) continue;
    reconcileElementY(yEmbed, domEmbed, false);
  }

  // 3. Formatting, as format operations over runs that need the same change.
  let runStart = -1;
  let runChange: Attrs | null = null;
  let runSig = '';
  const flush = (end: number) => {
    if (runChange && runStart >= 0) {
      formatListener?.(ytext, runStart, end - runStart, runChange);
      ytext.format(runStart, end - runStart, runChange);
    }
    runStart = -1;
    runChange = null;
    runSig = '';
  };
  for (let i = 0; i < dom.length; i++) {
    const change = formatChange(y[i], dom[i]);
    const sig = change ? signature(change) : '';
    if (sig !== runSig || !change) flush(i);
    if (change && runStart < 0) {
      runStart = i;
      runChange = change;
      runSig = sig;
    }
  }
  flush(dom.length);
}

function domElementToY(el: Element, literal: boolean): Y.XmlElement {
  const yEl = new Y.XmlElement(tagOf(el));
  for (const attr of Array.from(el.attributes)) {
    if (!RESERVED_ATTRIBUTES.has(attr.name)) yEl.setAttribute(attr.name, attr.value);
  }
  const items = !literal && LIST_TAGS.has(tagOf(el)) ? flattenList(el) : null;
  if (items) {
    yEl.setAttribute(LIST_MODEL_ATTRIBUTE, 'flat');
    if (items.length) yEl.insert(0, items.map(flatItemToY));
  } else if (!literal && holdsText(el)) {
    yEl.insert(0, [buildText(el)]);
  } else {
    const children = domChildrenToY(domChildrenOf(el), literal);
    if (children.length) yEl.insert(0, children);
  }
  yElementByDom.set(el, yEl);
  return yEl;
}

function domChildrenToY(nodes: ChildNode[], literal: boolean): YChild[] {
  const result: YChild[] = [];
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      result.push(new Y.XmlText(node.textContent ?? ''));
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      result.push(domElementToY(node as Element, subtreeIsLiteral(node as Element, literal)));
    }
  }
  return result;
}

// ---------------------------------------------------------------------------------------------
// Flat lists (see LIST_MODEL_ATTRIBUTE)
// ---------------------------------------------------------------------------------------------

interface FlatItem {
  li: Element;
  depth: number;
  /** The list element the item sits in directly. */
  list: Element;
}

const isMeaningful = (node: ChildNode): boolean =>
  node.nodeType === Node.ELEMENT_NODE || (node.nodeType === Node.TEXT_NODE && /\S/.test((node as Text).data));

/**
 * The items of a list and of the lists nested in it, in reading order, or null when the list does not
 * fit the flat model: something other than items in a list, a locked item, or an item with content
 * after its sublist.
 */
function flattenList(list: Element): FlatItem[] | null {
  const items: FlatItem[] = [];
  const walk = (listEl: Element, depth: number): boolean => {
    for (const child of sharedNodesOf(listEl)) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (/\S/.test((child as Text).data)) return false;
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const li = child as Element;
      if (tagOf(li) !== 'li' || isBlockedPlaceholder(li) || subtreeIsLiteral(li, false)) return false;
      items.push({ li, depth, list: listEl });
      let sublist = false;
      for (const part of sharedNodesOf(li)) {
        if (part.nodeType === Node.ELEMENT_NODE && LIST_TAGS.has(tagOf(part as Element))) {
          if (subtreeIsLiteral(part as Element, false) || isBlockedPlaceholder(part)) return false;
          sublist = true;
          if (!walk(part as Element, depth + 1)) return false;
        } else if (sublist && isMeaningful(part)) {
          return false;
        }
      }
    }
    return true;
  };
  return walk(list, 0) ? items : null;
}

function listInfo(list: Element): string {
  return JSON.stringify([tagOf(list), Array.from(list.attributes).map((attr) => [attr.name, attr.value])]);
}

function flatItemToY(item: FlatItem): Y.XmlElement {
  const yLi = new Y.XmlElement('li');
  for (const attr of Array.from(item.li.attributes)) {
    if (!RESERVED_ATTRIBUTES.has(attr.name)) yLi.setAttribute(attr.name, attr.value);
  }
  if (item.depth > 0) {
    yLi.setAttribute(DEPTH_ATTRIBUTE, String(item.depth));
    yLi.setAttribute(PARENT_LIST_ATTRIBUTE, listInfo(item.list));
  }
  const ytext = new Y.XmlText();
  insertTokens(ytext, 0, flattenDom(item.li, true));
  yLi.insert(0, [ytext]);
  yElementByDom.set(item.li, yLi);
  return yLi;
}

function reconcileFlatList(yList: Y.XmlElement, items: FlatItem[]): void {
  const yItems = yChildrenOf(yList);
  const pairs = align(
    items.map((item) => {
      const own = domOwnText(item.li);
      return { kind: 'li', text: own, own };
    }),
    yItems.map((yNode) => {
      const own = yNode instanceof Y.XmlElement && yNode.nodeName.toLowerCase() === 'li' ? yPlainContent(yNode) : '';
      return { kind: yNode instanceof Y.XmlElement ? yNode.nodeName.toLowerCase() : '#text', text: own, own };
    }),
    true
  );

  const bounds: Array<[number, number]> = [[-1, -1], ...pairs, [items.length, yItems.length]];
  for (let k = bounds.length - 1; k > 0; k--) {
    const [dPrev, yPrev] = bounds[k - 1];
    const [dNext, yNext] = bounds[k];
    if (yNext - yPrev - 1 > 0) yList.delete(yPrev + 1, yNext - yPrev - 1);
    if (dNext - dPrev - 1 > 0) yList.insert(yPrev + 1, items.slice(dPrev + 1, dNext).map(flatItemToY));
  }

  for (const [d, t] of pairs) {
    const item = items[d];
    const yLi = yItems[t] as Y.XmlElement;
    if (item.li === held) continue;
    yElementByDom.set(item.li, yLi);
    reconcileAttributes(yLi, item.li);
    setOrRemove(yLi, DEPTH_ATTRIBUTE, item.depth > 0 ? String(item.depth) : null);
    setOrRemove(yLi, PARENT_LIST_ATTRIBUTE, item.depth > 0 ? listInfo(item.list) : null);
    const text = singleText(yLi);
    if (text) {
      reconcileTextFromDom(text, item.li, true);
    } else {
      yLi.delete(0, yLi.length);
      const ytext = new Y.XmlText();
      insertTokens(ytext, 0, flattenDom(item.li, true));
      yLi.insert(0, [ytext]);
    }
  }
}

function createListElement(info: unknown, document: Document): Element {
  let tag = 'ul';
  let attributes: unknown[] = [];
  if (typeof info === 'string') {
    try {
      const parsed = JSON.parse(info);
      if (Array.isArray(parsed)) {
        if (parsed[0] === 'ol') tag = 'ol';
        if (Array.isArray(parsed[1])) attributes = parsed[1];
      }
    } catch {
      // Not ours, or damaged: a plain list.
    }
  }
  const el = document.createElement(tag);
  for (const entry of attributes) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') continue;
    if (RESERVED_ATTRIBUTES.has(entry[0]) || !isAllowedAttribute(entry[0], entry[1])) continue;
    try {
      el.setAttribute(entry[0], entry[1]);
    } catch {
      // An attribute name the DOM refuses: leave it off.
    }
  }
  return el;
}

/**
 * Renders a flat list's items as nested lists. An item is nested in the item before it when its depth
 * is greater; a depth more than one deeper than the previous item (two people outdenting and indenting
 * at once) is drawn one level deeper, so every item always has a place.
 */
function renderFlatList(target: Node, yList: Y.XmlElement, document: Document): void {
  const stack: Array<{ list: Node; info: unknown }> = [{ list: target, info: null }];
  const lastItem: Element[] = [];
  for (const child of yChildrenOf(yList)) {
    if (!(child instanceof Y.XmlElement) || child.nodeName.toLowerCase() !== 'li' || isBlockedYElement(child)) continue;
    const declared = Number.parseInt(String(child.getAttribute(DEPTH_ATTRIBUTE) ?? '0'), 10);
    const depth = Math.max(0, Math.min(Number.isFinite(declared) ? declared : 0, lastItem.length));
    const info = depth > 0 ? (child.getAttribute(PARENT_LIST_ATTRIBUTE) ?? null) : null;
    stack.length = Math.min(stack.length, depth + 1);
    if (depth > 0 && stack.length === depth + 1 && stack[depth].info !== info) stack.length = depth;
    if (stack.length < depth + 1) {
      const list = createListElement(info, document);
      lastItem[depth - 1].appendChild(list);
      stack.push({ list, info });
    }

    const li = document.createElement('li');
    for (const [name, value] of Object.entries(child.getAttributes())) {
      if (!RESERVED_ATTRIBUTES.has(name) && isAllowedAttribute(name, value as string)) li.setAttribute(name, value as string);
    }
    const text = singleText(child);
    if (text) renderText(li, text, document);
    else for (const part of yChildrenOf(child)) li.appendChild(yChildToDom(part, document));
    yElementByDom.set(li, child);
    stack[stack.length - 1].list.appendChild(li);
    lastItem.length = depth;
    lastItem.push(li);
  }
}

/** True when the Y children mirror the DOM children node-for-node (the pre-text-attribute shape), text aside. */
function sameNodeShape(yParent: YParent, domParent: Node): boolean {
  const yChildren = yChildrenOf(yParent);
  const domChildren = domChildrenOf(domParent);
  if (yChildren.length !== domChildren.length) return false;
  return yChildren.every((yNode, i) => {
    const domNode = domChildren[i];
    if (yNode instanceof Y.XmlText) return domNode.nodeType === Node.TEXT_NODE && plainText(yNode) !== null;
    if (domNode.nodeType !== Node.ELEMENT_NODE || !isSameTag(domNode as Element, yNode)) return false;
    return isBlockedPlaceholder(domNode) || sameNodeShape(yNode, domNode);
  });
}

function reconcileElementY(yEl: Y.XmlElement, domEl: Element, parentLiteral: boolean): void {
  if (domEl === held) return;
  yElementByDom.set(domEl, yEl);
  reconcileAttributes(yEl, domEl);
  reconcileTag(yEl, domEl);
  const literal = subtreeIsLiteral(domEl, parentLiteral);
  const yChildren = yChildrenOf(yEl);

  if (literal) {
    reconcileChildrenY(yEl, domEl, true);
    return;
  }
  if (LIST_TAGS.has(tagOf(domEl))) {
    const items = flattenList(domEl);
    if (items && (isFlatList(yEl) || yChildren.length === 0)) {
      setOrRemove(yEl, LIST_MODEL_ATTRIBUTE, 'flat');
      reconcileFlatList(yEl, items);
      return;
    }
    if (isFlatList(yEl) || (items && !sameNodeShape(yEl, domEl))) {
      // The list changed shape between the flat and the nested model (an item got content after its
      // sublist, or an old-shape list changed structure): store it afresh.
      yEl.delete(0, yEl.length);
      setOrRemove(yEl, LIST_MODEL_ATTRIBUTE, items ? 'flat' : null);
      if (items) yEl.insert(0, items.map(flatItemToY));
      else {
        const fresh = domChildrenToY(domChildrenOf(domEl), false);
        if (fresh.length) yEl.insert(0, fresh);
      }
      return;
    }
  }
  // Once an element stores its content as text it keeps doing so, whatever the DOM holds: switching
  // shape is a delete and re-insert of everything inside, which concurrent edits would not survive.
  if (yChildren.length === 1 && yChildren[0] instanceof Y.XmlText) {
    reconcileTextFromDom(yChildren[0], domEl);
    return;
  }
  if (yChildren.length === 0) {
    if (holdsText(domEl)) yEl.insert(0, [buildText(domEl)]);
    else reconcileChildrenY(yEl, domEl, false);
    return;
  }
  if (holdsText(domEl)) {
    // A block stored in the old node-for-node shape. While only its text changes it is edited in that
    // shape (text edits merge there).
    if (sameNodeShape(yEl, domEl)) {
      reconcileChildrenY(yEl, domEl, true);
      return;
    }
    // Its formatting or structure changed: rewrite it as one text. A container of blocks that only
    // gained some stray text stays a list.
    const hasBlocks = yChildren.some((child) => child instanceof Y.XmlElement && BLOCK_TAGS.has(child.nodeName.toLowerCase()));
    if (!hasBlocks || TEXT_HOLDER_TAGS.has(tagOf(domEl))) {
      yEl.delete(0, yEl.length);
      yEl.insert(0, [buildText(domEl)]);
      return;
    }
  }
  reconcileChildrenY(yEl, domEl, false);
}

function reconcileChildrenY(yParent: YParent, domParent: Node, literal: boolean): void {
  const domChildren = domChildrenOf(domParent);
  const yChildren = yChildrenOf(yParent);
  const pairs = align(domChildren.map(domItem(literal)), yChildren.map(yItem(literal)), true);

  // Inserts and deletes between paired children, last gap first so earlier Y indexes stay valid.
  const bounds: Array<[number, number]> = [[-1, -1], ...pairs, [domChildren.length, yChildren.length]];
  for (let k = bounds.length - 1; k > 0; k--) {
    const [dPrev, yPrev] = bounds[k - 1];
    const [dNext, yNext] = bounds[k];
    if (yNext - yPrev - 1 > 0) yParent.delete(yPrev + 1, yNext - yPrev - 1);
    if (dNext - dPrev - 1 > 0) {
      const fresh = domChildrenToY(domChildren.slice(dPrev + 1, dNext), literal);
      if (fresh.length) yParent.insert(yPrev + 1, fresh);
    }
  }

  for (const [d, t] of pairs) {
    const domNode = domChildren[d];
    const yNode = yChildren[t];
    if (yNode instanceof Y.XmlText) {
      const current = plainText(yNode);
      const diff = current === null ? null : diffText(current, domNode.textContent ?? '');
      if (diff) {
        if (diff.deleteCount > 0) yNode.delete(diff.start, diff.deleteCount);
        if (diff.insertText) yNode.insert(diff.start, diff.insertText);
      }
      continue;
    }
    // The placeholder stands in for a remote element we refuse to render; leave the original
    // node in the shared doc untouched rather than overwriting it with the placeholder's shape.
    if (isBlockedPlaceholder(domNode)) continue;
    reconcileElementY(yNode, domNode as Element, literal);
  }
}

/** Makes `yParent`'s children match `domParent`'s children. Call inside a Y.Doc transaction. */
export function reconcileYFromDom(yParent: YParent, domParent: Node): void {
  if (yParent instanceof Y.XmlElement && domParent.nodeType === Node.ELEMENT_NODE) {
    reconcileElementY(yParent, domParent as Element, false);
    return;
  }
  reconcileChildrenY(yParent, domParent, false);
}

function reconcileAttributes(yEl: Y.XmlElement, domEl: Element): void {
  const yAttrs = yEl.getAttributes();
  const domAttrNames = new Set(Array.from(domEl.attributes).map((a) => a.name));

  for (const name of Object.keys(yAttrs)) {
    if (!domAttrNames.has(name) && !RESERVED_ATTRIBUTES.has(name)) yEl.removeAttribute(name);
  }
  for (const attr of Array.from(domEl.attributes)) {
    if (RESERVED_ATTRIBUTES.has(attr.name)) continue;
    if (yAttrs[attr.name] !== attr.value) yEl.setAttribute(attr.name, attr.value);
  }
}

/** Records the DOM element's tag when it differs from the Y element's own (a paragraph turned into a heading). */
function reconcileTag(yEl: Y.XmlElement, domEl: Element): void {
  const own = yEl.nodeName.toLowerCase();
  const want = tagOf(domEl);
  const current = yEl.getAttribute(RETAG_ATTRIBUTE);
  if (want === own) {
    if (current !== undefined) yEl.removeAttribute(RETAG_ATTRIBUTE);
  } else if (RETAG_TAGS.has(own) && RETAG_TAGS.has(want) && current !== want) {
    yEl.setAttribute(RETAG_ATTRIBUTE, want);
  }
}

function setOrRemove(yEl: Y.XmlElement, name: string, value: string | null): void {
  const current = yEl.getAttribute(name);
  if (value === null) {
    if (current !== undefined) yEl.removeAttribute(name);
  } else if (current !== value) {
    yEl.setAttribute(name, value);
  }
}

// ---------------------------------------------------------------------------------------------
// Y -> DOM
// ---------------------------------------------------------------------------------------------

function yElementToDom(yEl: Y.XmlElement, document: Document): HTMLElement {
  // Remote content is untrusted - see sanitize.ts. A blocked element is rendered as an inert
  // placeholder so child indexes stay aligned with the shared fragment.
  if (isBlockedYElement(yEl)) return createBlockedPlaceholder(document, yEl.nodeName);

  const el = document.createElement(effectiveTag(yEl));
  for (const [name, value] of Object.entries(yEl.getAttributes())) {
    if (!RESERVED_ATTRIBUTES.has(name) && isAllowedAttribute(name, value as string)) el.setAttribute(name, value as string);
  }
  const text = singleText(yEl);
  if (isFlatList(yEl)) {
    renderFlatList(el, yEl, document);
  } else if (text) {
    renderText(el, text, document);
  } else {
    for (const child of yChildrenOf(yEl)) el.appendChild(yChildToDom(child, document));
  }
  yElementByDom.set(el, yEl);
  return el;
}

/** One top-level node of a shared document, rendered on its own (the same as it renders among its siblings). */
export function renderYChild(child: Y.XmlElement | Y.XmlText, document: Document): ChildNode {
  return yChildToDom(child, document);
}

function yChildToDom(child: YChild, document: Document): ChildNode {
  if (child instanceof Y.XmlText) {
    // A text outside a text holder is plain in documents this binding writes; drop formatting a peer
    // may have put there rather than rendering it as markup-looking text.
    return document.createTextNode(readYText(child).filter((t) => t.embed === undefined).map((t) => t.tok).join(''));
  }
  return yElementToDom(child, document);
}

/** The mark a formatting attribute renders as, or null when it must not be rendered (sanitize.ts). */
function renderableMark(key: string, value: unknown): { tag: string; attrs: Record<string, string> } | null {
  const tag = markTag(key);
  const attrs: Record<string, string> = {};
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [name, attrValue] of Object.entries(value as Record<string, unknown>)) {
      if (typeof attrValue === 'string') attrs[name] = attrValue;
    }
  }
  if (isBlockedElement(tag, attrs)) return null;
  return { tag, attrs };
}

/** Whether a mark (as renderText keys it) is a tracked formatting change (@editora/track-changes). */
const isFormatSuggestion = (id: string): boolean => id.startsWith('span ') && id.includes('["data-track-change","format"]');

/** Renders a Y.XmlText's runs into `target`, nesting marks so the longest-running ones sit outermost. */
function renderText(target: Node, ytext: Y.XmlText, document: Document): void {
  type Segment = { text?: string; embed?: unknown; marks: Map<string, { tag: string; attrs: Record<string, string> }> };
  const segments: Segment[] = [];
  for (const op of ytext.toDelta() as DeltaOp[]) {
    const marks = new Map<string, { tag: string; attrs: Record<string, string> }>();
    for (const [key, value] of Object.entries(isBlockEmbed(op.insert) ? {} : (op.attributes ?? {}))) {
      const mark = renderableMark(key, value);
      if (mark) marks.set(`${key}=${stableJson(value)}`, mark);
    }
    if (typeof op.insert === 'string') segments.push({ text: op.insert, marks });
    else segments.push({ embed: op.insert, marks });
  }

  const lengthOf = (segment: Segment) => (segment.text !== undefined ? segment.text.length : 1);
  const stack: Array<{ id: string; el: Element }> = [];
  segments.forEach((segment, index) => {
    let depth = 0;
    while (depth < stack.length && segment.marks.has(stack[depth].id)) depth++;
    // A formatting suggestion wraps the formatting it changed: rejecting it puts back its earlier markup in place
    // of everything inside it. So it never opens inside other formatting; that formatting is closed and reopened
    // inside it instead.
    const opensSuggestion = Array.from(segment.marks.keys()).some(
      (id) => isFormatSuggestion(id) && !stack.slice(0, depth).some((entry) => entry.id === id)
    );
    if (opensSuggestion) {
      let kept = 0;
      while (kept < depth && isFormatSuggestion(stack[kept].id)) kept++;
      depth = kept;
    }
    stack.length = depth;

    const open = Array.from(segment.marks.keys()).filter((id) => !stack.some((entry) => entry.id === id));
    const reach = new Map<string, number>();
    for (const id of open) {
      let total = 0;
      for (let j = index; j < segments.length && segments[j].marks.has(id); j++) total += lengthOf(segments[j]);
      reach.set(id, total);
    }
    open.sort(
      (a, b) =>
        Number(isFormatSuggestion(b)) - Number(isFormatSuggestion(a)) || reach.get(b)! - reach.get(a)! || (a < b ? -1 : a > b ? 1 : 0)
    );
    for (const id of open) {
      const { tag, attrs } = segment.marks.get(id)!;
      const el = document.createElement(tag);
      for (const [name, value] of Object.entries(attrs)) {
        if (!isAllowedAttribute(name, value)) continue;
        try {
          el.setAttribute(name, value);
        } catch {
          // An attribute name the DOM refuses: leave it off.
        }
      }
      (stack.length ? stack[stack.length - 1].el : target).appendChild(el);
      stack.push({ id, el });
    }

    const parent = stack.length ? stack[stack.length - 1].el : target;
    if (segment.text !== undefined) {
      parent.appendChild(document.createTextNode(segment.text));
    } else if (segment.embed instanceof Y.XmlElement) {
      parent.appendChild(yElementToDom(segment.embed, document));
    } else {
      parent.appendChild(createBlockedPlaceholder(document, 'embed'));
    }
  });
}

function syncAttributes(target: Element, source: Element): void {
  for (const attr of Array.from(target.attributes)) {
    if (!source.hasAttribute(attr.name)) target.removeAttribute(attr.name);
  }
  for (const attr of Array.from(source.attributes)) {
    if (target.getAttribute(attr.name) !== attr.value) target.setAttribute(attr.name, attr.value);
  }
}

/** Puts `nodes` into `parent` in this order, moving only the ones out of place. */
function placeInOrder(parent: Node, nodes: ChildNode[]): void {
  let expected: ChildNode | null = parent.firstChild;
  for (const node of nodes) {
    while (expected && expected !== node && (isLocalOnly(expected) || (expected.nodeType !== Node.TEXT_NODE && expected.nodeType !== Node.ELEMENT_NODE))) {
      expected = expected.nextSibling; // comments, and what only this client shows, stay where they are
    }
    if (node !== expected) parent.insertBefore(node, expected);
    expected = node.nextSibling;
  }
}

/**
 * Turns `target`'s children into `source`'s, reusing the nodes that match by kind and content (so
 * text nodes the caret sits in, and paragraphs that did not change, stay the same nodes).
 */
function morphChildren(target: Node, source: Node): void {
  const current = domChildrenOf(target);
  const wanted = domChildrenOf(source);
  const pairs = align(current.map(domItem(false)), wanted.map(domItem(false)));
  const kept = new Map<number, ChildNode>();
  for (const [c, w] of pairs) kept.set(w, current[c]);
  const keptSet = new Set(kept.values());
  for (const node of current) if (!keptSet.has(node) && node !== held) target.removeChild(node);

  const order = wanted.map((node, w) => {
    const existing = kept.get(w);
    if (!existing) return node;
    if (existing.nodeType === Node.TEXT_NODE) {
      if ((existing as Text).data !== (node as Text).data) (existing as Text).data = (node as Text).data;
    } else if (existing !== held && !isBlockedPlaceholder(existing)) {
      const el = retagged(existing as Element, tagOf(node as Element));
      const yEl = yElementByDom.get(node as Element);
      if (yEl) yElementByDom.set(el, yEl);
      syncAttributes(el, node as Element);
      morphChildren(el, node);
      return el;
    }
    return existing;
  });
  placeInOrder(target, order);
}

/** `el` with tag `tag`: itself, or a new element that took over its children and its place. */
function retagged(el: Element, tag: string): Element {
  if (tagOf(el) === tag) return el;
  const next = el.ownerDocument.createElement(tag);
  while (el.firstChild) next.appendChild(el.firstChild);
  el.parentNode?.replaceChild(next, el);
  const yEl = yElementByDom.get(el);
  if (yEl) yElementByDom.set(next, yEl);
  return next;
}

/** Makes a text holder's DOM content match its Y.XmlText. */
function reconcileDomFromText(domEl: Element, ytext: Y.XmlText, document: Document): void {
  const y = readYText(ytext);
  const dom = flattenDom(domEl);
  const same = y.length === dom.length && y.every((token, i) => token.tok === dom[i].tok && token.sig === dom[i].sig);
  if (same) {
    // Same text and formatting (nesting order may differ, which is fine): leave the DOM alone and
    // only bring embeds up to date.
    y.forEach((token, i) => {
      const domEmbed = dom[i].embed as Element | undefined;
      if (domEmbed && token.embed instanceof Y.XmlElement && !isBlockedPlaceholder(domEmbed)) {
        reconcileElementDom(domEmbed, token.embed, document);
      }
    });
    return;
  }
  const fresh = document.createDocumentFragment();
  renderText(fresh, ytext, document);
  morphChildren(domEl, fresh);
}

function reconcileElementDom(existing: Element, yEl: Y.XmlElement, document: Document, parentLiteral = false): Element {
  if (existing === held) return existing;
  const domEl = retagged(existing, effectiveTag(yEl));
  yElementByDom.set(domEl, yEl);
  applyAttributesToDom(domEl, yEl);
  const text = singleText(yEl);
  if (isFlatList(yEl)) {
    const fresh = document.createDocumentFragment();
    renderFlatList(fresh, yEl, document);
    morphChildren(domEl, fresh);
  } else if (text) {
    reconcileDomFromText(domEl, text, document);
  } else {
    reconcileDomFromY(domEl, yEl, document, yIsLiteral(yEl, parentLiteral));
  }
  return domEl;
}

/** Makes `domParent`'s children match `yParent`'s children. */
export function reconcileDomFromY(domParent: Node, yParent: YParent, document: Document, literal = false): void {
  const yChildren = yChildrenOf(yParent);
  const domChildren = domChildrenOf(domParent);
  const pairs = align(yChildren.map(yItem(literal)), domChildren.map(domItem(literal)));
  const kept = new Map<number, ChildNode>();
  for (const [t, d] of pairs) kept.set(t, domChildren[d]);
  const keptSet = new Set(kept.values());
  for (const node of domChildren) if (!keptSet.has(node) && node !== held) domParent.removeChild(node);

  const order = yChildren.map((yNode, t) => {
    const existing = kept.get(t);
    if (!existing) return yChildToDom(yNode, document);
    if (yNode instanceof Y.XmlText) {
      const newText = yChildToDom(yNode, document).textContent ?? '';
      if (existing.textContent !== newText) existing.textContent = newText;
    } else if (!isBlockedPlaceholder(existing)) {
      return reconcileElementDom(existing as Element, yNode, document, literal);
    }
    return existing;
  });
  placeInOrder(domParent, order);
}

function applyAttributesToDom(domEl: Element, yEl: Y.XmlElement): void {
  const yAttrs = yEl.getAttributes();
  const domAttrNames = new Set(Array.from(domEl.attributes).map((a) => a.name));

  for (const name of domAttrNames) {
    if (!(name in yAttrs) || RESERVED_ATTRIBUTES.has(name)) domEl.removeAttribute(name);
  }
  for (const [name, value] of Object.entries(yAttrs)) {
    if (RESERVED_ATTRIBUTES.has(name)) continue;
    if (!isAllowedAttribute(name, value as string)) {
      // Refused remote attribute: make sure a previously applied value does not linger.
      domEl.removeAttribute(name);
      continue;
    }
    if (domEl.getAttribute(name) !== value) domEl.setAttribute(name, value as string);
  }
}

// ---------------------------------------------------------------------------------------------
// Positions inside text holders (selection and remote cursors survive a re-rendered block)
// ---------------------------------------------------------------------------------------------

function isLiteralAt(el: Element, root: Node): boolean {
  let literal = false;
  const chain: Element[] = [];
  for (let node: Element | null = el; node && node !== root; node = node.parentElement) chain.unshift(node);
  for (const node of chain) literal = subtreeIsLiteral(node, literal);
  return literal;
}

function isTextHolder(el: Element, root: Node): boolean {
  const yEl = yElementByDom.get(el);
  if (yEl && yEl.doc) return singleText(yEl) !== null;
  return holdsText(el) && !isLiteralAt(el, root);
}

/**
 * The text holder (an element stored as one Y.XmlText) that holds `node` as text or through
 * formatting, or null. Positions inside it are best described as a character offset: the nodes
 * inside can be re-rendered with different nesting.
 */
export function textBlockOf(node: Node, root: Node): Element | null {
  let el: Element | null = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  while (el && el !== root) {
    const parent: Element | null = el.parentElement;
    if (parent && parent !== root && root.contains(parent) && isMark(el) && isTextHolder(parent, root)) {
      el = parent;
      continue;
    }
    break;
  }
  if (!el || el === root || !root.contains(el)) return null;
  return isTextHolder(el, root) ? el : null;
}

/** The character offset in `block` (embeds count one) of the DOM position (node, offset), or null. */
export function offsetInTextBlock(block: Element, node: Node, offset: number): number | null {
  let count = 0;
  let found: number | null = null;
  const walk = (parent: Node): boolean => {
    const children = Array.from(parent.childNodes);
    for (let i = 0; i < children.length; i++) {
      if (parent === node && i === offset) {
        found = count;
        return true;
      }
      const child = children[i];
      if (isLocalOnly(child)) continue;
      if (child.nodeType === Node.TEXT_NODE) {
        const length = (child as Text).data.length;
        if (child === node) {
          found = count + Math.min(offset, length);
          return true;
        }
        count += length;
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (isMark(child as Element)) {
          if (walk(child)) return true;
        } else {
          if (child === node || child.contains(node)) {
            found = count;
            return true;
          }
          count += 1;
        }
      }
    }
    if (parent === node) {
      found = count;
      return true;
    }
    return false;
  };
  walk(block);
  return found;
}

/** The DOM position of character offset `target` in `block` (the inverse of offsetInTextBlock). */
export function positionInTextBlock(block: Element, target: number): { node: Node; offset: number } {
  let count = 0;
  let last: { node: Node; offset: number } = { node: block, offset: 0 };
  let result: { node: Node; offset: number } | null = null;
  const walk = (parent: Node): boolean => {
    const children = Array.from(parent.childNodes);
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (isLocalOnly(child)) continue;
      if (child.nodeType === Node.TEXT_NODE) {
        const length = (child as Text).data.length;
        if (target <= count + length) {
          result = { node: child, offset: target - count };
          return true;
        }
        count += length;
        last = { node: child, offset: length };
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        if (isMark(child as Element)) {
          if (walk(child)) return true;
        } else {
          if (target <= count) {
            result = { node: parent, offset: i };
            return true;
          }
          count += 1;
          last = { node: parent, offset: i + 1 };
        }
      }
    }
    return false;
  };
  walk(block);
  return result ?? last;
}

/**
 * Moves a character offset through text changes (Y.YTextEvent deltas, oldest first): text inserted
 * before it pushes it on, text deleted before it pulls it back. `stickRight` decides which side of
 * text inserted exactly at the offset it ends up on.
 */
export function mapOffset(offset: number, deltas: DeltaOp[][], stickRight = false): number {
  let result = offset;
  for (const delta of deltas) {
    let pos = 0;
    for (const op of delta) {
      if (op.retain !== undefined) {
        pos += op.retain;
      } else if (op.insert !== undefined) {
        const length = typeof op.insert === 'string' ? op.insert.length : 1;
        if (pos < result || (stickRight && pos === result)) result += length;
        pos += length;
      } else if (op.delete !== undefined) {
        if (pos < result) result -= Math.min(op.delete, result - pos);
      }
    }
  }
  return result;
}

/** What a text holder looked like, to work out later what the user changed in it. */
export interface TextSnapshot {
  tokens: Token[];
}

const isFlatListItem = (el: Element): boolean => {
  const parent = yElementByDom.get(el)?.parent;
  return parent instanceof Y.XmlElement && isFlatList(parent);
};

export function snapshotText(el: Element): TextSnapshot {
  return { tokens: flattenDom(el, isFlatListItem(el)) };
}

/**
 * Applies what the user changed in `el` since `before` to `ytext`, which has meanwhile taken the
 * remote changes in `deltas`. Used after an IME composition, during which the element was held.
 */
export function applyLocalTextEdit(ytext: Y.XmlText, before: TextSnapshot, el: Element, deltas: DeltaOp[][]): void {
  const base = before.tokens;
  const now = flattenDom(el, isFlatListItem(el));
  let prefix = 0;
  const maxPrefix = Math.min(base.length, now.length);
  while (prefix < maxPrefix && base[prefix].tok === now[prefix].tok) prefix++;
  let suffix = 0;
  const maxSuffix = maxPrefix - prefix;
  while (suffix < maxSuffix && base[base.length - 1 - suffix].tok === now[now.length - 1 - suffix].tok) suffix++;

  // Formatting first, which moves nothing: track changes marks the letters of the word when it is finished.
  let run: { start: number; end: number; change: Attrs; sig: string } | null = null;
  const flush = () => {
    if (run) ytext.format(run.start, run.end - run.start, run.change);
    run = null;
  };
  for (let i = 0; i < base.length; i++) {
    const behind = i - base.length + now.length;
    const token = i < prefix ? now[i] : i >= base.length - suffix ? now[behind] : null;
    const change = token && formatChange(base[i], token);
    const at = mapOffset(i, deltas, true);
    // Someone else has deleted it.
    if (!change || mapOffset(i + 1, deltas) !== at + 1) continue;
    const sig = signature(change);
    if (run && run.end === at && run.sig === sig) run.end = at + 1;
    else {
      flush();
      run = { start: at, end: at + 1, change, sig };
    }
  }
  flush();

  const start = mapOffset(prefix, deltas, true);
  const end = Math.max(start, mapOffset(base.length - suffix, deltas, false));
  if (end > start) ytext.delete(start, end - start);
  const inserted = now.slice(prefix, now.length - suffix);
  if (inserted.length) insertTokens(ytext, start, inserted);
}
