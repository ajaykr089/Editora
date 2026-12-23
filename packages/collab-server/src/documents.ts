/**
 * Reading and changing a room's document from a backend, without joining it as a client. The document is read
 * and written with the collaboration plugin's own code (Yjs to DOM, DOM to Yjs), so what the API returns is what
 * an editor shows, and what it writes arrives in connected editors as an ordinary change. Suggestions are made with
 * the track-changes plugin's own diffing, so they are accepted and rejected like typed ones.
 */
import * as Y from 'yjs';
import { reconcileYFromDom } from '../../plugins/collaboration/src/reconcile';
import { isAllowedAttribute, isBlockedElement } from '../../plugins/collaboration/src/sanitize';
import { trackContentChanges } from '../../plugins/track-changes/src/commandChanges';
import { serverDocument } from './dom';
import { renderFragment } from './review';

/** The document as a backend reads it. */
export interface DocumentContent {
  /** The document as the editor holds it, with suggestions and comment highlights in their markup. */
  html: string;
  /** The text, one line per block, with suggested insertions left out and suggested deletions kept. */
  text: string;
}

/** Elements whose content is laid out as a block of its own in `text`. */
const TEXT_BLOCKS = new Set([
  'p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'blockquote', 'tr', 'dt', 'dd', 'figcaption', 'caption',
  'address', 'section', 'article', 'header', 'footer', 'aside', 'summary', 'details', 'hr', 'table', 'ul', 'ol'
]);

function plainText(root: Element): string {
  const lines: string[] = [];
  let line = '';
  const end = () => {
    const trimmed = line.replace(/[ \u00a0\n\r]+/g, ' ').replace(/^[ ]+|[ ]+$/g, '');
    if (trimmed) lines.push(trimmed);
    line = '';
  };
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      line += node.nodeValue ?? '';
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.tagName.toLowerCase();
    // What the document says until a suggestion is accepted: suggested insertions are not part of it yet.
    if (element.getAttribute('data-track-change') === 'insert') return;
    if (element.hasAttribute('data-collab-blocked') || tag === 'script' || tag === 'style') return;
    if (tag === 'br') {
      end();
      return;
    }
    if (tag === 'td' || tag === 'th') {
      if (line) line += '\t';
    }
    const block = TEXT_BLOCKS.has(tag);
    if (block) end();
    element.childNodes.forEach(walk);
    if (block) end();
  };
  root.childNodes.forEach(walk);
  end();
  return lines.join('\n');
}

/** Reads the document in `fragmentName`. */
export function readDocument(doc: Y.Doc, fragmentName: string): DocumentContent {
  const root = renderFragment(doc.getXmlFragment(fragmentName));
  return { html: root.innerHTML, text: plainText(root) };
}

/** Inline content at the top level is wrapped in paragraphs, as the editor itself would hold it. */
const INLINE_TAGS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'big', 'br', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i', 'img', 'ins',
  'kbd', 'mark', 'q', 's', 'samp', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'time', 'tt', 'u', 'var', 'label'
]);

/** How deep content may nest. Documents stay far below it; thousands of levels only serve to exhaust the server. */
export const MAX_CONTENT_DEPTH = 256;
const TOO_DEEP = `html is nested more than ${MAX_CONTENT_DEPTH} levels deep`;

/** Thrown for HTML the server will not take as content. */
export class ContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentError';
  }
}

/** Tags that never nest in themselves: void ones, and those whose end tag HTML lets you leave out. */
const FLAT_TAGS = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|p|li|dt|dd|tr|td|th|thead|tbody|tfoot|option|optgroup)$/i;

/**
 * Whether `html` opens thousands of elements inside one another. Parsing such input takes seconds, in which the server
 * answers nobody, so it is refused unparsed. Only a rough count: `checkDepth` applies the real limit.
 */
function isHopeless(html: string): boolean {
  let depth = 0;
  for (const [, closing, tag] of html.matchAll(/<(\/?)([a-z][a-z0-9-]*)/gi)) {
    if (FLAT_TAGS.test(tag)) continue;
    if (!closing) depth++;
    else if (depth) depth--;
    if (depth > 5000) return true;
  }
  return false;
}

/** Walks without recursion: too deep a tree is exactly what this has to survive. */
function checkDepth(root: Node): void {
  let node: Node = root;
  let depth = 0;
  for (;;) {
    if (node.firstChild) {
      node = node.firstChild;
      if (++depth > MAX_CONTENT_DEPTH) throw new ContentError(TOO_DEEP);
      continue;
    }
    while (!node.nextSibling) {
      if (node === root || !node.parentNode) return;
      node = node.parentNode;
      depth--;
      if (node === root) return;
    }
    node = node.nextSibling;
  }
}

/** Leaves out what an editor would refuse to render from another client (scripts, event handlers, bad links). */
function sanitize(node: Element): void {
  for (const child of Array.from(node.children)) {
    const attributes: Record<string, string> = {};
    for (const attribute of Array.from(child.attributes)) attributes[attribute.name] = attribute.value;
    if (isBlockedElement(child.tagName, attributes)) {
      child.remove();
      continue;
    }
    for (const [name, value] of Object.entries(attributes)) if (!isAllowedAttribute(name, value)) child.removeAttribute(name);
    sanitize(child);
  }
}

/** Parses `html` as content for the document: sanitised, with inline content at the top level in paragraphs. */
export function parseContent(html: string): HTMLElement {
  if (typeof html !== 'string') throw new TypeError('html must be a string');
  if (isHopeless(html)) throw new ContentError(TOO_DEEP);
  const document = serverDocument();
  const parsed = document.createElement('div');
  try {
    parsed.innerHTML = html;
  } catch (error) {
    // Nested so deep that the parser itself ran out of stack.
    if (error instanceof RangeError) throw new ContentError(TOO_DEEP);
    throw error;
  }
  checkDepth(parsed);
  sanitize(parsed);
  parsed.querySelectorAll('template').forEach((template) => template.remove());
  const root = document.createElement('div');
  let paragraph: HTMLElement | null = null;
  for (const node of Array.from(parsed.childNodes)) {
    if (node.nodeType === 8) continue; // comments
    const inline =
      node.nodeType === 3 ? (node.nodeValue ?? '').trim() !== '' || paragraph !== null : node.nodeType === 1 && INLINE_TAGS.has((node as Element).tagName.toLowerCase());
    if (node.nodeType === 3 && !inline) continue; // whitespace between blocks
    if (inline) {
      paragraph ??= root.appendChild(document.createElement('p'));
      paragraph.appendChild(node);
      continue;
    }
    paragraph = null;
    root.appendChild(node);
  }
  // Whitespace that ended a paragraph's run of inline content.
  root.querySelectorAll('p').forEach((p) => {
    const last = p.lastChild;
    if (last && last.nodeType === 3 && !(last.nodeValue ?? '').trim()) last.remove();
  });
  return root;
}

/**
 * Makes the document hold `html`, as one change: only what differs is rewritten, so text that stays keeps its
 * comments and everyone's cursors stay where they were.
 */
export function replaceContent(doc: Y.Doc, fragmentName: string, html: string): void {
  const next = parseContent(html);
  doc.transact(() => reconcileYFromDom(doc.getXmlFragment(fragmentName), next));
}

/** Who a suggestion is from. `name` is what editors see on it (and what the reviewer's own token names). */
export interface SuggestionAuthor {
  id: string;
  name: string;
}

/**
 * Suggests changing the document to `html`, in `author`'s name: what differs becomes tracked insertions and
 * deletions (and formatting and block changes) that an editor accepts or rejects. Suggestions already in the
 * document are kept. Returns whether anything was suggested.
 */
export function suggestContent(doc: Y.Doc, fragmentName: string, html: string, author: SuggestionAuthor, at = new Date()): boolean {
  const fragment = doc.getXmlFragment(fragmentName);
  const before = renderFragment(fragment).innerHTML;
  const next = parseContent(html);
  const changed = trackContentChanges(next, before, { author: author.name, timestamp: at.toISOString() }, null);
  if (!changed) return false;
  doc.transact(() => reconcileYFromDom(fragment, next));
  return true;
}
