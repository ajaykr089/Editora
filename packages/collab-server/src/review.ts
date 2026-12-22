/**
 * What a reviewer's change is allowed to do to the document.
 *
 * A reviewer suggests: every edit they make is a tracked insertion, deletion, paragraph break, formatting or block
 * change, which an editor later accepts or rejects. So the server checks the document a change leaves behind, not
 * the operations in it (the same text can be produced by many different Yjs operations):
 *
 * 1. The document with every suggestion rejected reads exactly as it did before. Whatever the reviewer typed,
 *    deleted or reformatted is still only a suggestion.
 * 2. Other people's suggestions are unchanged: a reviewer can withdraw their own, not accept or reject anyone else's.
 * 3. Comment highlights other people made are still there.
 *
 * Both sides are read with the editor's own code (the collaboration plugin's renderer and the track-changes
 * plugin's reject), so the server and the browser agree on what a suggestion is.
 */
import * as Y from 'yjs';
import { reconcileDomFromY, renderYChild } from '../../plugins/collaboration/src/reconcile';
import { BLOCK_CHANGE_SELECTOR, FORMAT_SELECTOR, resolveCommandChange } from '../../plugins/track-changes/src/commandChanges';
import { TRACK_DELETE_SELECTOR, TRACK_INSERT_SELECTOR } from '../../plugins/shared/trackChangesMarkup';
import { serverDocument } from './dom';

const SPLIT_SELECTOR = '.rte-track-para[data-track-change="split"]';
const JOIN_SELECTOR = '.rte-track-para[data-track-change="join"]';
const COMMAND_SELECTOR = `${FORMAT_SELECTOR}, ${BLOCK_CHANGE_SELECTOR}`;
const ALL_CHANGES = `${TRACK_INSERT_SELECTOR}, ${TRACK_DELETE_SELECTOR}, ${SPLIT_SELECTOR}, ${JOIN_SELECTOR}, ${COMMAND_SELECTOR}`;
const COMMENT_ANCHOR = '.rte-comment-anchor';

/** Elements that hold other blocks, where whitespace between children means nothing. */
const CONTAINERS = new Set(['div', 'ul', 'ol', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'blockquote', 'section', 'article', 'figure', 'dl', 'colgroup']);
const BLOCKS = new Set([
  ...CONTAINERS, 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'td', 'th', 'pre', 'caption', 'figcaption', 'dt', 'dd',
  'address', 'hr', 'aside', 'header', 'footer', 'nav', 'main', 'details', 'summary', 'col', 'iframe', 'video', 'audio'
]);
/** Inline elements that are formatting around text rather than content of their own. */
const MARKS = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'big', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'kbd', 'mark',
  'q', 's', 'samp', 'small', 'span', 'strike', 'strong', 'sub', 'sup', 'time', 'tt', 'u', 'var'
]);

/** A rendering of the shared document, as an editor showing it would hold it. */
export function renderFragment(fragment: Y.XmlFragment): HTMLElement {
  const document = serverDocument();
  const root = document.createElement('div');
  reconcileDomFromY(root, fragment, document);
  return root;
}

const author = (marker: Element): string => marker.getAttribute('data-track-author')?.trim() || 'system';

/** A tracked insertion (checked by hand: the server DOM compiles a selector on every `matches`). */
const isInsertion = (element: Element): boolean =>
  element.getAttribute('data-track-change') === 'insert' && (element.getAttribute('class') || '').split(/\s+/).includes('rte-track-insert');

/**
 * The text a suggestion covers, without what someone else inserted inside it. Two people suggesting on the same
 * words at once can land one's insertion inside the other's suggestion (after the server put them in order): that
 * splits the suggestion but changes nothing it says.
 */
function coveredText(marker: Element, root: Element): string {
  const own = author(marker);
  for (let up = marker.parentElement; up && up !== root; up = up.parentElement) {
    if (isInsertion(up) && author(up) !== own) return '';
  }
  let text = '';
  const walk = (node: Node) => {
    for (let child = node.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) text += (child as Text).data;
      else if (child.nodeType === 1 && !(isInsertion(child as Element) && author(child as Element) !== own)) walk(child);
    }
  };
  walk(marker);
  return text.replace(/[\u200B\uFEFF]/g, '');
}

/** One piece of a suggestion: who made it, which suggestion it belongs to, what it covers and the markup it replaced. */
type SuggestionPiece = [author: string, key: string, text: string, before: string];

/**
 * Other people's suggestions, each as all the text its pieces cover and the markup they replaced. A suggestion split
 * in two by someone else's insertion reads the same as before: its text joined, the same earlier markup once.
 */
function collectOthers(pieces: Iterable<SuggestionPiece>, me: string): Map<string, string> {
  const texts = new Map<string, string>();
  const befores = new Map<string, string[]>();
  for (const [who, key, text, before] of pieces) {
    if (who === me) continue;
    texts.set(key, (texts.get(key) ?? '') + text);
    const list = befores.get(key) ?? [];
    if (list[list.length - 1] !== before) list.push(before);
    befores.set(key, list);
  }
  const others = new Map<string, string>();
  for (const [key, text] of texts) others.set(key, `${text}\u0002${(befores.get(key) ?? []).join('\u0003')}`);
  return others;
}

function kindOf(marker: Element): string {
  const change = marker.getAttribute('data-track-change') || '';
  return change === 'block' && marker.hasAttribute('data-track-before') ? 'block-head' : change;
}

function unwrap(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  parent.removeChild(element);
}

/**
 * Whether anything under `root` may be a suggestion or comment marker (every one has a class starting with `rte-`).
 * Most blocks have none: they skip the selector queries, which the server DOM compiles again on every call.
 */
function hasReviewMarkup(root: Element): boolean {
  const stack: Element[] = [root];
  while (stack.length) {
    const element = stack.pop() as Element;
    if ((element.getAttribute('class') || '').includes('rte-')) return true;
    for (let child = element.firstElementChild; child; child = child.nextElementSibling) stack.push(child);
  }
  return false;
}

/** Every suggestion in `root` is rejected, in place: what the document says without any of them. */
export function rejectAll(root: HTMLElement): void {
  if (!hasReviewMarkup(root)) return;
  // The track-changes code skips markers that are not in a document.
  const host = root.isConnected ? null : root.ownerDocument.body;
  host?.appendChild(root);
  try {
    rejectChanges(root);
  } finally {
    if (host) host.removeChild(root);
  }
}

function rejectChanges(root: HTMLElement): void {
  // Formatting and block changes first: their earlier markup is what they restore, suggestions inside included.
  for (let guard = 0; guard < 100_000; guard++) {
    const marker = root.querySelector(COMMAND_SELECTOR);
    if (!marker) break;
    try {
      resolveCommandChange(root, marker, 'reject');
    } catch {
      // Damaged markup: drop the marker below, so the loop moves on.
    }
    if (marker.isConnected && root.contains(marker) && marker.matches(COMMAND_SELECTOR)) {
      // A region member whose head is gone: nothing to restore, so it reads as it is.
      ['data-track-change', 'data-track-before', 'data-track-group'].forEach((name) => marker.removeAttribute(name));
    }
  }
  root.querySelectorAll(TRACK_INSERT_SELECTOR).forEach((marker) => marker.parentNode?.removeChild(marker));
  root.querySelectorAll(TRACK_DELETE_SELECTOR).forEach(unwrap);
  root.querySelectorAll(JOIN_SELECTOR).forEach((marker) => marker.parentNode?.removeChild(marker));
  root.querySelectorAll(SPLIT_SELECTOR).forEach((marker) => {
    const block = marker.parentElement;
    marker.parentNode?.removeChild(marker);
    // An added paragraph break, rejected: the paragraph runs on from the one before it.
    const previous = block?.previousElementSibling;
    if (!block || !previous || block === root) return;
    while (block.firstChild) previous.appendChild(block.firstChild);
    block.parentNode?.removeChild(block);
  });
}

const IGNORED_ATTRIBUTE = /^(contenteditable|spellcheck|data-track-.*|data-collab-.*)$/;
const IGNORED_CLASS = /^(rte-track|rte-comment)/;

function attributesOf(element: Element): string {
  const parts: string[] = [];
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase();
    if (IGNORED_ATTRIBUTE.test(name)) continue;
    let value = attribute.value;
    if (name === 'class') value = value.split(/\s+/).filter((token) => token && !IGNORED_CLASS.test(token)).sort().join(' ');
    else if (name === 'style') value = value.split(';').map((rule) => rule.trim().replace(/\s*:\s*/, ':')).filter(Boolean).sort().join(';');
    if (!value && (name === 'class' || name === 'style')) continue;
    parts.push(`${name}=${JSON.stringify(value)}`);
  }
  return parts.sort().join(' ');
}

/**
 * A reading of `root` that two renderings of the same content share: text with the set of formatting on each
 * character (not how the formatting elements happen to nest), blocks with their attributes, and none of the
 * placeholder line breaks browsers add to hold an empty line open.
 */
export function canonicalForm(root: Element, endsDocument = true): string {
  // Rejecting a suggestion unwraps its marker and leaves the text beside it as separate nodes. Merge them first: what
  // is trimmed at the end of a block must not depend on where a suggestion used to start, or a reviewer marking the
  // last word before a trailing space as deleted reads as editing the space away.
  root.normalize();
  const out: string[] = [];
  let run: { marks: string; text: string } | null = null;
  const flush = () => {
    if (run && run.text) out.push(`${run.marks}${JSON.stringify(run.text)}`);
    run = null;
  };
  const text = (value: string, marks: string[]) => {
    const clean = value.replace(/[\u200B\uFEFF]/g, '');
    if (!clean) return;
    const key = marks.length ? `{${[...marks].sort().join('|')}}` : '';
    if (!run || run.marks !== key) {
      flush();
      run = { marks: key, text: '' };
    }
    run.text += clean;
  };
  const walk = (node: Node, marks: string[], container: boolean) => {
    const children = Array.from(node.childNodes);
    // Line breaks at the end of a block only hold it open (at the top level, only at the end of the document).
    let end = children.length;
    while (end > 0 && (node !== root || endsDocument)) {
      const last = children[end - 1];
      if (last.nodeType === 3 && !(last as Text).data.replace(/[\u200B\uFEFF]/g, '').trim()) end--;
      else if (last.nodeType === 1 && (last as Element).localName === 'br') end--;
      else break;
    }
    for (const child of children.slice(0, end)) {
      if (child.nodeType === 3) {
        if (container && !(child as Text).data.trim()) continue;
        text((child as Text).data, marks);
        continue;
      }
      if (child.nodeType !== 1) continue;
      const element = child as Element;
      const tag = element.localName;
      if (MARKS.has(tag) && !BLOCKS.has(tag)) {
        const attrs = attributesOf(element);
        // A span or font with nothing left after ignoring editor state says nothing about the text.
        const mark = (tag === 'span' || tag === 'font') && !attrs ? null : `${tag}${attrs ? ` ${attrs}` : ''}`;
        walk(element, mark ? [...marks, mark] : marks, false);
        continue;
      }
      flush();
      const attrs = attributesOf(element);
      out.push(`<${tag}${attrs ? ` ${attrs}` : ''}>`);
      walk(element, BLOCKS.has(tag) ? [] : marks, CONTAINERS.has(tag));
      flush();
      out.push(`</${tag}>`);
    }
  };
  walk(root, [], true);
  flush();
  return out.join('');
}

/** The document as it reads with every suggestion rejected and comment highlights left out. */
export function baseForm(fragment: Y.XmlFragment): string {
  const root = renderFragment(fragment);
  rejectAll(root);
  if (hasReviewMarkup(root)) root.querySelectorAll(COMMENT_ANCHOR).forEach(unwrap);
  return canonicalForm(root);
}

export interface Suggestions {
  /** Each suggestion not made by `me`: kind, author, time and group, with the text and earlier markup it holds. */
  others: Map<string, string>;
  /** Comment highlights, by id, with how many times each appears. */
  anchors: Map<string, number>;
}

/** The suggestions and comment highlights in the document that a reviewer called `me` may not change. */
export function suggestionsOf(fragment: Y.XmlFragment, me: string): Suggestions {
  const root = renderFragment(fragment);
  const pieces: SuggestionPiece[] = [];
  root.querySelectorAll(ALL_CHANGES).forEach((marker) => {
    const who = author(marker);
    const key = [kindOf(marker), who, marker.getAttribute('data-track-time') || '', marker.getAttribute('data-track-group') || ''].join('\u0001');
    pieces.push([who, key, coveredText(marker, root), marker.getAttribute('data-track-before') || '']);
  });
  const others = collectOthers(pieces, me);
  const anchors = new Map<string, number>();
  root.querySelectorAll(COMMENT_ANCHOR).forEach((anchor) => {
    const id = anchor.getAttribute('id') || '';
    if (id) anchors.set(id, (anchors.get(id) ?? 0) + 1);
  });
  return { others, anchors };
}

export interface FragmentReview {
  base: string;
  suggestions: Suggestions;
}

export function reviewFragment(fragment: Y.XmlFragment, me: string): FragmentReview {
  return { base: baseForm(fragment), suggestions: suggestionsOf(fragment, me) };
}

/**
 * Why a reviewer's change to the document is refused, or null when it only suggests. `ownThreads` says whether a
 * comment thread is the reviewer's (they may remove the highlights of their own comments).
 */
export function compareFragments(before: FragmentReview, after: FragmentReview, ownThread: (id: string) => boolean): string | null {
  if (before.base !== after.base) return 'edits the document directly instead of suggesting';
  const a = before.suggestions.others;
  const b = after.suggestions.others;
  if (a.size !== b.size) return "changes someone else's suggestion";
  for (const [key, value] of a) if (b.get(key) !== value) return "changes someone else's suggestion";
  for (const [id, count] of before.suggestions.anchors) {
    if ((after.suggestions.anchors.get(id) ?? 0) < count && !ownThread(id)) return "removes someone else's comment";
  }
  return null;
}

/**
 * What one top-level node of the document contributes to a review, read once and kept until something inside it
 * changes. A long document is then re-read only where a change lands, not whole on every keystroke.
 */
export interface BlockReading {
  /** The node it reads. */
  child: Y.XmlElement | Y.XmlText;
  /** A block element: the document's reading can be cut before and after it. */
  block: boolean;
  /** Starts with an added paragraph break: rejected, it runs on from the node before it. */
  splitsFromPrevious: boolean;
  /** Groups of formatting or block changes it holds part of (a group can span several nodes). */
  groups: string[];
  /** Holds a block change: rejecting one can restore or remove the blocks around it, so it is read with both neighbours. */
  blockChange: boolean;
  /** Every suggestion, in document order: author, key and what it covers (as `Suggestions.others` keys them). */
  entries: SuggestionPiece[];
  /** Comment highlight ids, in document order. */
  anchors: string[];
  /** Its base form, read on its own. */
  base: string;
}

/** Reads one top-level node. Only strings are kept, not the rendering. */
export function readBlock(child: Y.XmlElement | Y.XmlText): BlockReading {
  const document = serverDocument();
  const holder = document.createElement('div');
  holder.appendChild(renderYChild(child, document));
  const node = holder.firstChild as ChildNode;
  const block = node.nodeType === 1 && BLOCKS.has((node as Element).localName);
  if (!hasReviewMarkup(holder)) {
    return { child, block, splitsFromPrevious: false, groups: [], blockChange: false, entries: [], anchors: [], base: canonicalForm(holder) };
  }
  let splitsFromPrevious = false;
  let blockChange = false;
  const groups = new Set<string>();
  const entries: BlockReading['entries'] = [];
  holder.querySelectorAll(ALL_CHANGES).forEach((marker) => {
    const who = author(marker);
    const group = marker.getAttribute('data-track-group') || '';
    if (group && marker.matches(COMMAND_SELECTOR)) groups.add(group);
    if (marker.matches(SPLIT_SELECTOR) && marker.parentElement === node) splitsFromPrevious = true;
    if (marker.matches(BLOCK_CHANGE_SELECTOR)) blockChange = true;
    const key = [kindOf(marker), who, marker.getAttribute('data-track-time') || '', group].join('\u0001');
    entries.push([who, key, coveredText(marker, holder), marker.getAttribute('data-track-before') || '']);
  });
  const anchors: string[] = [];
  holder.querySelectorAll(COMMENT_ANCHOR).forEach((anchor) => {
    const id = anchor.getAttribute('id') || '';
    if (id) anchors.push(id);
  });
  rejectAll(holder);
  holder.querySelectorAll(COMMENT_ANCHOR).forEach(unwrap);
  return { child, block, splitsFromPrevious, groups: [...groups], blockChange, entries, anchors, base: canonicalForm(holder) };
}

/** The base form of a run of nodes read together (see `reviewBlocks`). */
function baseOfRun(readings: BlockReading[], endsDocument: boolean): string {
  // A lone block keeps its own reading: nothing at the top level comes after a block element to trim.
  if (readings.length === 1 && readings[0].block) return readings[0].base;
  const document = serverDocument();
  const root = document.createElement('div');
  for (const reading of readings) root.appendChild(renderYChild(reading.child, document));
  rejectAll(root);
  if (hasReviewMarkup(root)) root.querySelectorAll(COMMENT_ANCHOR).forEach(unwrap);
  return canonicalForm(root, endsDocument);
}

/**
 * The same review as `reviewFragment`, put together from per-node readings. The document's reading is cut only
 * between two block elements that nothing links: an added paragraph break joins a node to the one before it, a
 * group of formatting or block changes joins every node from its first to its last, and inline content joins its
 * neighbours. Rejecting suggestions never reaches across a cut, so the pieces read the same as the whole.
 */
export function reviewBlocks(readings: BlockReading[], me: string): FragmentReview {
  const linked: boolean[] = readings.map((reading, i) => i > 0 && (!reading.block || !readings[i - 1].block || reading.splitsFromPrevious));
  readings.forEach((reading, i) => {
    if (!reading.blockChange) return;
    linked[i] = i > 0;
    if (i + 1 < readings.length) linked[i + 1] = true;
  });
  const spans = new Map<string, [number, number]>();
  readings.forEach((reading, i) => {
    for (const group of reading.groups) {
      const span = spans.get(group);
      if (span) span[1] = i;
      else spans.set(group, [i, i]);
    }
  });
  for (const [first, last] of spans.values()) for (let i = first + 1; i <= last; i++) linked[i] = true;

  const bases: string[] = [];
  let start = 0;
  for (let i = 1; i <= readings.length; i++) {
    if (i < readings.length && linked[i]) continue;
    if (i > start) bases.push(baseOfRun(readings.slice(start, i), i === readings.length));
    start = i;
  }

  const others = collectOthers(
    readings.flatMap((reading) => reading.entries),
    me
  );
  const anchors = new Map<string, number>();
  for (const reading of readings) for (const id of reading.anchors) anchors.set(id, (anchors.get(id) ?? 0) + 1);
  return { base: bases.join(''), suggestions: { others, anchors } };
}
