/**
 * Bidirectional reconciliation between a contentEditable DOM subtree and a Yjs Y.XmlFragment.
 *
 * There is no structured document model in @editora/core to bind a CRDT to (the live edit path is
 * raw contentEditable HTML - see the plugin README), so the shared document follows the DOM:
 *
 * - Blocks are mirrored element-for-element: a DOM element becomes a Y.XmlElement with the same
 *   tag and attributes.
 * - A block whose children are all inline (a paragraph, heading, list item, table cell...) holds
 *   ONE Y.XmlText. Formatting elements inside it (b, i, a, span with attributes, tracked-change
 *   markers...) are stored as formatting attributes on that text, the way y-prosemirror and Quill
 *   deltas store marks. Other inline elements (br, img, mentions, formulas...) are embedded in the
 *   text as Y.XmlElement embeds.
 *
 * Storing formatting as attributes is what lets two people format the same sentence while out of
 * sync: bolding "The" is a format operation on characters that already exist, not a delete of the
 * text node and an insert of three new ones, so the two changes merge instead of both re-inserting
 * the rest of the sentence.
 *
 * Subtrees that are not editable in place (`contenteditable="false"` widgets such as formulas,
 * mentions or page breaks, except tracked-change markers) are mirrored node-for-node instead, so
 * their exact markup survives: flattening would merge adjacent spans with the same attributes.
 *
 * Documents written before this model (every inline element as its own Y.XmlElement) still load:
 * Y -> DOM renders either shape. A block in the old shape keeps it while edits only change its
 * text, and is rewritten in the new shape the first time its formatting or structure changes.
 *
 * Only Element and Text DOM nodes are mirrored - comments and other node types are ignored.
 */
import * as Y from 'yjs';
import { createBlockedPlaceholder, isAllowedAttribute, isBlockedElement, isBlockedPlaceholder } from './sanitize';

type YChild = Y.XmlText | Y.XmlElement;
type YParent = Y.XmlFragment | Y.XmlElement;
type Attrs = Record<string, unknown>;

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

function domChildrenOf(parent: Node): ChildNode[] {
  return Array.from(parent.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE || n.nodeType === Node.ELEMENT_NODE);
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
// Classification
// ---------------------------------------------------------------------------------------------

/** Elements that start a block: never flattened into the text of the block around them. */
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

/** Blocks that hold text even when empty, so the first characters typed into them have a Y.XmlText to go to. */
const TEXT_CONTAINER_TAGS = new Set([
  'address', 'blockquote', 'caption', 'dd', 'div', 'dt', 'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'legend',
  'li', 'p', 'pre', 'summary', 'td', 'th'
]);

const tagOf = (el: Element): string => el.tagName.toLowerCase();

/**
 * Whether the subtree under `el` is mirrored node-for-node (`legacy`), given whether its parent's is.
 * Widgets that are not editable in place keep their exact markup; tracked-change markers are
 * locked too, but they are formatting over text and must merge like any other formatting.
 */
function subtreeIsLiteral(el: Element, parentLiteral: boolean): boolean {
  const editable = el.getAttribute('contenteditable');
  if (editable === 'false') return !el.hasAttribute('data-track-change');
  if (editable !== null) return false; // 'true', '', 'plaintext-only': editable again
  return parentLiteral;
}

function isInline(node: ChildNode): boolean {
  return node.nodeType === Node.TEXT_NODE || (node.nodeType === Node.ELEMENT_NODE && !BLOCK_TAGS.has(tagOf(node as Element)));
}

/** A block whose content is stored as one Y.XmlText (`literal` says the subtree is mirrored node-for-node). */
function isTextBlock(el: Element, literal: boolean): boolean {
  if (literal || isBlockedPlaceholder(el)) return false;
  const children = domChildrenOf(el);
  if (!children.every(isInline)) return false;
  return children.length > 0 || TEXT_CONTAINER_TAGS.has(tagOf(el));
}

/** An inline element inside a text block that is stored as formatting rather than as an embed. */
function isMark(el: Element): boolean {
  if (!MARK_TAGS.has(tagOf(el)) || isBlockedPlaceholder(el)) return false;
  if (subtreeIsLiteral(el, false)) return false;
  // An empty <span class="x"></span> would vanish as formatting over no text: keep it as an embed.
  return Array.from(el.childNodes).some(
    (n) => n.nodeType === Node.ELEMENT_NODE || (n.nodeType === Node.TEXT_NODE && (n as Text).data.length > 0)
  );
}

// ---------------------------------------------------------------------------------------------
// Inline content as a sequence of tokens (one per UTF-16 unit, or one per embed)
// ---------------------------------------------------------------------------------------------

interface Token {
  /** The character, or '\u0000' + embed kind for an embed. */
  tok: string;
  /** Formatting: mark key -> value. */
  attrs: Attrs;
  /** Canonical form of attrs, for comparison. */
  sig: string;
  /** The DOM element (DOM side) or embedded Y value (Y side) of an embed. */
  embed?: Element | unknown;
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
 * The formatting attribute an element is stored as. The key names the tag and its attributes, so
 * two spans with different classes are two marks and can nest; the value carries the attributes
 * for rendering.
 */
function markOf(el: Element): [string, Record<string, string>] {
  const attributes = Array.from(el.attributes).map((attr): [string, string] => [attr.name, attr.value]);
  const sorted = [...attributes].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const key = sorted.length ? `${tagOf(el)} ${JSON.stringify(sorted)}` : tagOf(el);
  // The value keeps the element's attribute order, so the mark renders with the markup it was written with.
  return [key, Object.fromEntries(attributes)];
}

const markTag = (key: string): string => key.split(' ', 1)[0].toLowerCase();

const embedKind = (el: Element): string => (isBlockedPlaceholder(el) ? '\u0000blocked' : `\u0000${tagOf(el)}`);

function yEmbedKind(value: unknown): string {
  if (value instanceof Y.XmlElement && !isBlockedYElement(value)) return `\u0000${value.nodeName.toLowerCase()}`;
  return '\u0000blocked';
}

function flattenDom(el: Element): Token[] {
  const tokens: Token[] = [];
  const walk = (parent: Node, attrs: Attrs, sig: string): void => {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        for (const ch of (child as Text).data) {
          // for..of walks code points; store UTF-16 units so indexes match Yjs.
          for (let i = 0; i < ch.length; i++) tokens.push({ tok: ch[i], attrs, sig });
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const element = child as Element;
        if (isMark(element)) {
          const [key, value] = markOf(element);
          const next = { ...attrs, [key]: value };
          walk(element, next, signature(next));
        } else {
          tokens.push({ tok: embedKind(element), attrs, sig, embed: element });
        }
      }
    }
  };
  walk(el, {}, '');
  return tokens;
}

function readYText(ytext: Y.XmlText): Token[] {
  const tokens: Token[] = [];
  for (const op of ytext.toDelta() as Array<{ insert: unknown; attributes?: Attrs }>) {
    const attrs = op.attributes ?? {};
    const sig = signature(attrs);
    if (typeof op.insert === 'string') {
      for (let i = 0; i < op.insert.length; i++) tokens.push({ tok: op.insert[i], attrs, sig });
    } else {
      tokens.push({ tok: yEmbedKind(op.insert), attrs, sig, embed: op.insert });
    }
  }
  return tokens;
}

/** The text of a Y.XmlText that carries no formatting or embeds, or null. */
function plainText(ytext: Y.XmlText): string | null {
  let text = '';
  for (const op of ytext.toDelta() as Array<{ insert: unknown; attributes?: Attrs }>) {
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

/** Makes a block's Y.XmlText match the block's inline DOM content. */
function reconcileTextFromDom(ytext: Y.XmlText, el: Element): void {
  const dom = flattenDom(el);
  let y = readYText(ytext);

  // 1. Characters and embeds. Formatting is left out of this comparison on purpose: a format change
  //    must stay a format operation, or concurrent formatting re-inserts text.
  let prefix = 0;
  const maxPrefix = Math.min(dom.length, y.length);
  while (prefix < maxPrefix && dom[prefix].tok === y[prefix].tok) prefix++;
  if (prefix < maxPrefix && isHighSurrogate(dom[prefix - 1]?.tok)) prefix--;
  let suffix = 0;
  const maxSuffix = Math.min(dom.length - prefix, y.length - prefix);
  while (suffix < maxSuffix && dom[dom.length - 1 - suffix].tok === y[y.length - 1 - suffix].tok) suffix++;
  if (suffix > 0 && isLowSurrogate(dom[dom.length - suffix]?.tok)) suffix--;

  const deleteCount = y.length - prefix - suffix;
  const inserted = dom.slice(prefix, dom.length - suffix);
  if (deleteCount > 0) ytext.delete(prefix, deleteCount);
  if (inserted.length) insertTokens(ytext, prefix, inserted);
  if (deleteCount > 0 || inserted.length) y = readYText(ytext);
  if (y.length !== dom.length) return; // cannot happen; never format against a misaligned text

  // 2. Embeds kept in place: bring their own content up to date.
  for (let i = 0; i < dom.length; i++) {
    const domEmbed = dom[i].embed as Element | undefined;
    const yEmbed = y[i].embed;
    if (!domEmbed || !(yEmbed instanceof Y.XmlElement) || isBlockedPlaceholder(domEmbed)) continue;
    reconcileElementY(yEmbed, domEmbed, false);
  }

  // 3. Formatting, as format operations over runs that need the same change.
  let runStart = -1;
  let runChange: Attrs | null = null;
  let runSig = '';
  const flush = (end: number) => {
    if (runChange && runStart >= 0) ytext.format(runStart, end - runStart, runChange);
    runStart = -1;
    runChange = null;
    runSig = '';
  };
  for (let i = 0; i < dom.length; i++) {
    let change: Attrs | null = null;
    if (dom[i].sig !== y[i].sig) {
      change = {};
      for (const key of Object.keys(y[i].attrs)) if (!(key in dom[i].attrs)) change[key] = null;
      for (const [key, value] of Object.entries(dom[i].attrs)) {
        if (!(key in y[i].attrs) || stableJson(y[i].attrs[key]) !== stableJson(value)) change[key] = value;
      }
    }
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
    yEl.setAttribute(attr.name, attr.value);
  }
  if (isTextBlock(el, literal)) {
    yEl.insert(0, [buildText(el)]);
  } else {
    const children = domChildrenToY(el.childNodes, literal);
    if (children.length) yEl.insert(0, children);
  }
  return yEl;
}

function domChildrenToY(nodes: NodeListOf<ChildNode> | ChildNode[], literal: boolean): YChild[] {
  const result: YChild[] = [];
  for (const node of Array.from(nodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      result.push(new Y.XmlText(node.textContent ?? ''));
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      result.push(domElementToY(node as Element, subtreeIsLiteral(node as Element, literal)));
    }
  }
  return result;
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
  reconcileAttributes(yEl, domEl);
  const literal = subtreeIsLiteral(domEl, parentLiteral);
  if (!isTextBlock(domEl, literal)) {
    reconcileChildrenY(yEl, domEl, literal);
    return;
  }
  const yChildren = yChildrenOf(yEl);
  if (yChildren.length === 1 && yChildren[0] instanceof Y.XmlText) {
    reconcileTextFromDom(yChildren[0], domEl);
    return;
  }
  // A block stored in the old node-for-node shape. While only its text changes, edit it in that shape
  // (text edits merge there); once its formatting or structure changes, rewrite it as one Y.XmlText.
  if (yChildren.length && sameNodeShape(yEl, domEl)) {
    reconcileChildrenY(yEl, domEl, true);
    return;
  }
  if (yEl.length) yEl.delete(0, yEl.length);
  yEl.insert(0, [buildText(domEl)]);
}

function reconcileChildrenY(yParent: YParent, domParent: Node, literal: boolean): void {
  const domChildren = domChildrenOf(domParent);
  const yChildren = yChildrenOf(yParent);
  const minLen = Math.min(domChildren.length, yChildren.length);

  let i = 0;
  for (; i < minLen; i++) {
    const domNode = domChildren[i];
    const yNode = yChildren[i];

    if (domNode.nodeType === Node.TEXT_NODE) {
      const current = yNode instanceof Y.XmlText ? plainText(yNode) : null;
      if (yNode instanceof Y.XmlText && current !== null) {
        const diff = diffText(current, domNode.textContent ?? '');
        if (diff) {
          if (diff.deleteCount > 0) yNode.delete(diff.start, diff.deleteCount);
          if (diff.insertText) yNode.insert(diff.start, diff.insertText);
        }
        continue;
      }
      break; // type mismatch - rebuild from here
    }

    // domNode is an Element
    if (yNode instanceof Y.XmlElement && isSameTag(domNode as Element, yNode)) {
      // The placeholder stands in for a remote element we refuse to render; leave the original
      // node in the shared doc untouched rather than overwriting it with the placeholder's shape.
      if (isBlockedPlaceholder(domNode)) continue;
      reconcileElementY(yNode, domNode as Element, literal);
      continue;
    }
    break; // tag mismatch - rebuild from here
  }

  // Everything from index i onward differs in shape - drop the stale Y tail
  // and rebuild it fresh from the current DOM children.
  if (i < yChildren.length) {
    yParent.delete(i, yChildren.length - i);
  }
  if (i < domChildren.length) {
    const fresh = domChildrenToY(domChildren.slice(i), literal);
    if (fresh.length) yParent.insert(i, fresh);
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
    if (!domAttrNames.has(name)) yEl.removeAttribute(name);
  }
  for (const attr of Array.from(domEl.attributes)) {
    if (yAttrs[attr.name] !== attr.value) yEl.setAttribute(attr.name, attr.value);
  }
}

// ---------------------------------------------------------------------------------------------
// Y -> DOM
// ---------------------------------------------------------------------------------------------

function isBlockedYElement(yEl: Y.XmlElement): boolean {
  return isBlockedElement(yEl.nodeName, yEl.getAttributes() as Record<string, string>);
}

function isSameTag(domEl: Element, yEl: Y.XmlElement): boolean {
  // A blocked remote element is only ever represented by its placeholder, and vice versa.
  if (isBlockedYElement(yEl)) return isBlockedPlaceholder(domEl);
  return !isBlockedPlaceholder(domEl) && domEl.tagName.toLowerCase() === yEl.nodeName.toLowerCase();
}

function singleText(yEl: Y.XmlElement): Y.XmlText | null {
  const children = yChildrenOf(yEl);
  return children.length === 1 && children[0] instanceof Y.XmlText ? children[0] : null;
}

function yElementToDom(yEl: Y.XmlElement, document: Document): HTMLElement {
  // Remote content is untrusted - see sanitize.ts. A blocked element is rendered as an inert
  // placeholder so child indexes stay aligned with the shared fragment.
  if (isBlockedYElement(yEl)) return createBlockedPlaceholder(document, yEl.nodeName);

  const el = document.createElement(yEl.nodeName);
  for (const [name, value] of Object.entries(yEl.getAttributes())) {
    if (isAllowedAttribute(name, value as string)) el.setAttribute(name, value as string);
  }
  const text = singleText(yEl);
  if (text) {
    renderText(el, text, document);
  } else {
    for (const child of yChildrenOf(yEl)) el.appendChild(yChildToDom(child, document));
  }
  return el;
}

function yChildToDom(child: YChild, document: Document): ChildNode {
  if (child instanceof Y.XmlText) {
    // A text outside a text block is plain in documents this binding writes; drop formatting a peer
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

/** Renders a Y.XmlText's runs into `target`, nesting marks so the longest-running ones sit outermost. */
function renderText(target: Node, ytext: Y.XmlText, document: Document): void {
  type Segment = { text?: string; embed?: unknown; marks: Map<string, { tag: string; attrs: Record<string, string> }> };
  const segments: Segment[] = [];
  for (const op of ytext.toDelta() as Array<{ insert: unknown; attributes?: Attrs }>) {
    const marks = new Map<string, { tag: string; attrs: Record<string, string> }>();
    for (const [key, value] of Object.entries(op.attributes ?? {})) {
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
    stack.length = depth;

    const open = Array.from(segment.marks.keys()).filter((id) => !stack.some((entry) => entry.id === id));
    const reach = new Map<string, number>();
    for (const id of open) {
      let total = 0;
      for (let j = index; j < segments.length && segments[j].marks.has(id); j++) total += lengthOf(segments[j]);
      reach.set(id, total);
    }
    open.sort((a, b) => reach.get(b)! - reach.get(a)! || (a < b ? -1 : a > b ? 1 : 0));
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

/** Turns `target`'s children into `source`'s, reusing nodes that already match so selection and identity survive. */
function morphChildren(target: Node, source: Node): void {
  const current = Array.from(target.childNodes);
  const wanted = Array.from(source.childNodes);
  wanted.forEach((node, i) => {
    const existing = current[i];
    if (existing && existing.nodeType === Node.TEXT_NODE && node.nodeType === Node.TEXT_NODE) {
      if ((existing as Text).data !== (node as Text).data) (existing as Text).data = (node as Text).data;
      return;
    }
    if (
      existing &&
      existing.nodeType === Node.ELEMENT_NODE &&
      node.nodeType === Node.ELEMENT_NODE &&
      (existing as Element).tagName === (node as Element).tagName &&
      isBlockedPlaceholder(existing) === isBlockedPlaceholder(node)
    ) {
      if (isBlockedPlaceholder(existing)) return;
      syncAttributes(existing as Element, node as Element);
      morphChildren(existing, node);
      return;
    }
    if (existing) target.replaceChild(node, existing);
    else target.appendChild(node);
  });
  for (let i = current.length - 1; i >= wanted.length; i--) target.removeChild(current[i]);
}

/** Makes a block's DOM content match its Y.XmlText. */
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

function reconcileElementDom(domEl: Element, yEl: Y.XmlElement, document: Document): void {
  applyAttributesToDom(domEl, yEl);
  const text = singleText(yEl);
  if (text) reconcileDomFromText(domEl, text, document);
  else reconcileDomFromY(domEl, yEl, document);
}

/** Makes `domParent`'s children match `yParent`'s children. */
export function reconcileDomFromY(domParent: Node, yParent: YParent, document: Document): void {
  const yChildren = yChildrenOf(yParent);
  const domChildren = domChildrenOf(domParent);
  const minLen = Math.min(yChildren.length, domChildren.length);

  let i = 0;
  for (; i < minLen; i++) {
    const yNode = yChildren[i];
    const domNode = domChildren[i];

    if (yNode instanceof Y.XmlText) {
      if (domNode.nodeType === Node.TEXT_NODE) {
        const newText = yChildToDom(yNode, document).textContent ?? '';
        if (domNode.textContent !== newText) domNode.textContent = newText;
        continue;
      }
      break;
    }

    if (domNode.nodeType === Node.ELEMENT_NODE && isSameTag(domNode as Element, yNode)) {
      if (isBlockedPlaceholder(domNode)) continue;
      reconcileElementDom(domNode as Element, yNode, document);
      continue;
    }
    break;
  }

  // Remove the stale DOM tail, then append fresh nodes built from Y.
  for (let j = domChildren.length - 1; j >= i; j--) {
    domParent.removeChild(domChildren[j]);
  }
  for (let j = i; j < yChildren.length; j++) {
    domParent.appendChild(yChildToDom(yChildren[j], document));
  }
}

function applyAttributesToDom(domEl: Element, yEl: Y.XmlElement): void {
  const yAttrs = yEl.getAttributes();
  const domAttrNames = new Set(Array.from(domEl.attributes).map((a) => a.name));

  for (const name of domAttrNames) {
    if (!(name in yAttrs)) domEl.removeAttribute(name);
  }
  for (const [name, value] of Object.entries(yAttrs)) {
    if (!isAllowedAttribute(name, value as string)) {
      // Refused remote attribute: make sure a previously applied value does not linger.
      domEl.removeAttribute(name);
      continue;
    }
    if (domEl.getAttribute(name) !== value) domEl.setAttribute(name, value as string);
  }
}

// ---------------------------------------------------------------------------------------------
// Positions inside text blocks (selection and remote cursors survive a re-rendered block)
// ---------------------------------------------------------------------------------------------

function isLiteralAt(el: Element, root: Node): boolean {
  let literal = false;
  const chain: Element[] = [];
  for (let node: Element | null = el; node && node !== root; node = node.parentElement) chain.unshift(node);
  for (const node of chain) literal = subtreeIsLiteral(node, literal);
  return literal;
}

/**
 * The text block (a block stored as one Y.XmlText) that holds `node` as text or through formatting,
 * or null. Positions inside it are best described as a character offset: the nodes inside can be
 * re-rendered with different nesting.
 */
export function textBlockOf(node: Node, root: Node): Element | null {
  let el: Element | null = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
  while (el && el !== root) {
    const parent: Element | null = el.parentElement;
    if (parent && parent !== root && root.contains(parent) && isMark(el) && isTextBlock(parent, false)) {
      el = parent;
      continue;
    }
    break;
  }
  if (!el || el === root || !root.contains(el)) return null;
  return isTextBlock(el, isLiteralAt(el, root)) ? el : null;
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
