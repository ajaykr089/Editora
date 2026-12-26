// Changes made by editor commands (bold, a link, a heading, a list, a table row, an inserted image, case changes...)
// rather than by typing. The commands change the document themselves and report it to the history plugin; with
// tracking on, the plugin compares the document before and after and turns what changed into suggestions:
//
// - Formatting of a run of text: `span.rte-track-format`, holding the run's earlier markup in `data-track-before`.
//   Accepting unwraps it; rejecting puts the earlier markup back.
// - Changed text: deletion and insertion markers, like typing.
// - Blocks added, changed (a paragraph made a heading, a list, a new table row) or removed: the blocks themselves are
//   marked (`.rte-track-block`, `data-track-change="block"` or `"block-delete"`), the first one of each run holding
//   the earlier markup. A removed block stays on show, struck through, until the change is decided.
//
// All the markers one command made share `data-track-group`: they are one change, decided together.

import {
  TRACK_DELETE_SELECTOR,
  TRACK_INSERT_SELECTOR,
  createTrackDeleteMarker,
  createTrackInsertMarker,
  type TrackChangeMeta,
} from '../../shared/trackChangesMarkup';
import { BLOCK_TAGS, isAtomic, isPlaceholderBreak, UNKNOWN_AUTHOR } from './structure';

export const FORMAT_SELECTOR = '.rte-track-format[data-track-change="format"]';
export const BLOCK_CHANGE_SELECTOR =
  '.rte-track-block[data-track-change="block"], .rte-track-block[data-track-change="block-delete"]';
const PARA_SELECTOR = '.rte-track-para';
const BOOKMARK_CLASS = 'rte-track-bookmark';
const WRAP_CLASS = 'rte-track-block-wrap';
const UI_SELECTOR = '.rte-track-card';
// Wrappers that say nothing about how the text reads: they are left out when formatting is compared.
const NEUTRAL_SELECTOR = `${FORMAT_SELECTOR}, .${WRAP_CLASS}, .rte-comment-anchor, [data-editora-annotation]`;

const BLOCK_ITEM_TAGS = new Set([
  ...BLOCK_TAGS, 'hr', 'iframe', 'video', 'audio', 'canvas', 'details', 'summary', 'aside', 'nav', 'header',
  'footer', 'main', 'address', 'fieldset', 'caption', 'colgroup', 'col',
]);

// ---- Reading content as characters with their formatting -----------------------------------------------------------

interface Atom {
  ch: string;
  sig: string;
  node: Node;
  /** Offset in a text node; -1 for an element that counts as one character (an image). */
  offset: number;
}

const IGNORED_ATTRIBUTE = /^(id|contenteditable|spellcheck|tabindex|draggable|translate|role|aria-.*|data-.*)$/;
const IGNORED_CLASS = /^(rte-track|rte-comment)|selected|active|focus|hover|resiz|drag|editing/i;

/** An element's tag and the attributes that change how its content reads (not ids, state or data). */
export function shallowSignature(element: Element): string {
  const parts: string[] = [];
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase();
    let value = attribute.value;
    // What makes a list a checklist counts; whether an item is ticked does not.
    if (IGNORED_ATTRIBUTE.test(name) && !(name === 'data-type' && value.startsWith('checklist'))) continue;
    if (name === 'class') {
      value = value.split(/\s+/).filter((token) => token && !IGNORED_CLASS.test(token)).sort().join(' ');
    } else if (name === 'style') {
      value = value.split(';').map((rule) => rule.trim().replace(/\s*:\s*/, ':')).filter(Boolean).sort().join(';');
    }
    if (!value && (name === 'class' || name === 'style')) continue;
    parts.push(`${name}=${value}`);
  }
  parts.sort();
  return element.localName + (parts.length ? `[${parts.join(',')}]` : '');
}

function isElement(node: Node | null | undefined): node is Element {
  return Boolean(node) && (node as Node).nodeType === 1;
}

function isBookmark(node: Node): boolean {
  return isElement(node) && node.classList.contains(BOOKMARK_CLASS);
}

/**
 * The characters of `nodes` as the document had them before any pending suggestion: suggested insertions are left
 * out, suggested deletions are in. Each character carries the formatting around it.
 */
function collectAtoms(nodes: Iterable<Node>): Atom[] {
  const atoms: Atom[] = [];
  const visit = (node: Node, chain: string): void => {
    if (node.nodeType === 3) {
      const data = (node as Text).data;
      for (let offset = 0; offset < data.length; offset += 1) {
        const ch = data[offset];
        if (ch === '\u200B' || ch === '\uFEFF') continue;
        atoms.push({ ch, sig: chain, node, offset });
      }
      return;
    }
    if (!isElement(node)) return;
    if (isBookmark(node) || node.matches(UI_SELECTOR) || node.matches(TRACK_INSERT_SELECTOR) || node.matches(PARA_SELECTOR)) return;
    if (node.localName === 'br' && isPlaceholderBreak(node)) return;
    if (isAtomic(node)) {
      atoms.push({ ch: '\uFFFC', sig: `${chain}|${shallowSignature(node)}`, node, offset: -1 });
      return;
    }
    // A suggested deletion is still text of the document as it was: it is not formatting.
    const next = node.matches(NEUTRAL_SELECTOR) || node.matches(TRACK_DELETE_SELECTOR) ? chain : `${chain}>${shallowSignature(node)}`;
    node.childNodes.forEach((child) => visit(child, next));
  };
  for (const node of nodes) visit(node, '');
  return atoms;
}

const sameAtom = (a: Atom, b: Atom) => a.ch === b.ch && a.sig === b.sig;

function atomsEqual(a: Atom[], b: Atom[]): boolean {
  return a.length === b.length && a.every((atom, index) => sameAtom(atom, b[index]));
}

const charsOf = (atoms: Atom[]) => atoms.map((atom) => atom.ch).join('');

interface Point {
  container: Node;
  offset: number;
}

function pointBefore(atom: Atom): Point {
  if (atom.offset >= 0) return { container: atom.node, offset: atom.offset };
  const parent = atom.node.parentNode!;
  return { container: parent, offset: Array.prototype.indexOf.call(parent.childNodes, atom.node) };
}

function pointAfter(atom: Atom): Point {
  if (atom.offset >= 0) return { container: atom.node, offset: atom.offset + 1 };
  const parent = atom.node.parentNode!;
  return { container: parent, offset: Array.prototype.indexOf.call(parent.childNodes, atom.node) + 1 };
}

/**
 * Whether the nodes from `from` up to (not including) `to` are all empty text or selection bookmarks: nothing to
 * split off. (A bookmark split off alone would leave an empty copy of its element, `<b></b>`, behind.)
 */
function onlyEmptyText(from: Node | null, to: Node | null): boolean {
  for (let node = from; node && node !== to; node = node.nextSibling) {
    if (isElement(node) ? !isBookmark(node) : node.nodeType !== 3 || (node as Text).length > 0) return false;
  }
  return true;
}

/**
 * Splits the inline elements between `point` and `parent` so the point falls between two children of `parent`, and
 * returns the child after it (null at the end). Elements keep their identity on the left of the split.
 */
function splitTo(parent: Node, point: Point): Node | null {
  let current: Node;
  let ref: Node | null;
  if (point.container.nodeType === 3) {
    const text = point.container as Text;
    current = text.parentNode!;
    if (point.offset <= 0) ref = text;
    else if (point.offset >= text.length) ref = text.nextSibling;
    else ref = text.splitText(point.offset);
  } else {
    current = point.container;
    ref = current.childNodes[point.offset] ?? null;
  }
  while (current !== parent && current.parentNode) {
    const element = current as Element;
    const up = element.parentNode!;
    if (onlyEmptyText(element.firstChild, ref)) {
      ref = element;
    } else if (onlyEmptyText(ref, null)) {
      ref = element.nextSibling;
    } else {
      const clone = element.cloneNode(false) as Element;
      clone.removeAttribute('id');
      let move: Node | null = ref;
      while (move) {
        const following: Node | null = move.nextSibling;
        clone.appendChild(move);
        move = following;
      }
      up.insertBefore(clone, element.nextSibling);
      ref = clone;
    }
    current = up;
  }
  return ref;
}

/** Makes [from, to) of `atoms` (in `nodes`, children of `parent`) whole children of `parent`, and returns them. */
function isolate(parent: Node, atoms: Atom[], from: number, to: number, after: Node | null): { nodes: Node[]; ref: Node | null } {
  const n = atoms.length;
  const endPoint = to < n ? pointBefore(atoms[to]) : n > 0 ? pointAfter(atoms[n - 1]) : null;
  let endRef = endPoint ? splitTo(parent, endPoint) : after;
  if (from >= to) return { nodes: [], ref: endRef };
  const startRef = splitTo(parent, pointBefore(atoms[from]));
  const nodes: Node[] = [];
  for (let node = startRef; node && node !== endRef; node = node.nextSibling) nodes.push(node);
  if (endRef === null && nodes.length === 0 && startRef) nodes.push(startRef);
  return { nodes, ref: endRef };
}

/** [from, to) of `nodes` copied with the inline elements around it, as children of a new container in `doc`. */
function sliceCopy(nodes: Node[], from: number, to: number, doc: Document): HTMLElement {
  const container = doc.createElement('div');
  nodes.forEach((node) => container.appendChild(doc.importNode(node, true)));
  const atoms = collectAtoms(Array.from(container.childNodes));
  const { nodes: kept } = isolate(container, atoms, from, to, null);
  const keep = new Set(kept);
  Array.from(container.childNodes).forEach((child) => {
    if (!keep.has(child)) child.remove();
  });
  return container;
}

// ---- Markup kept in attributes ------------------------------------------------------------------------------------

function serialize(nodes: Iterable<Node>): string {
  const template = document.createElement('template');
  for (const node of nodes) template.content.appendChild(node.cloneNode(true));
  return template.innerHTML;
}

const DROP_TAGS = new Set([
  'script', 'style', 'object', 'embed', 'base', 'meta', 'link', 'form', 'input', 'button', 'textarea', 'select',
  'option', 'frame', 'frameset', 'template', 'noscript', 'animate', 'set', 'animatetransform', 'animatemotion',
  'foreignobject', 'handler', 'listener',
]);
const URL_ATTRIBUTES = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background', 'cite', 'data', 'codebase']);

/**
 * Parses earlier markup kept in a marker, without running anything (a document in the DOM parser has no browsing
 * context), drops what can run script, and returns it as nodes of this document. The attribute travels with the
 * document, so it is not trusted.
 */
export function parseKeptMarkup(html: string): DocumentFragment {
  // Inside a template any fragment parses as written (a table row, a list item), and nothing in it loads or runs.
  const template = new DOMParser().parseFromString('<template></template>', 'text/html').querySelector('template')!;
  template.innerHTML = html;
  const body = template.content;
  Array.from(body.querySelectorAll('*')).forEach((element) => {
    if (DROP_TAGS.has(element.localName.toLowerCase())) {
      element.remove();
      return;
    }
    Array.from(element.attributes).forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.replace(/[\u0000-\u0020\u007f-\u009f]/g, '').toLowerCase();
      const unsafe =
        name.startsWith('on') ||
        name === 'srcdoc' ||
        (name === 'style' && /expression\(|javascript:|behavior:/.test(value)) ||
        (URL_ATTRIBUTES.has(name) && /^(javascript|vbscript|data):/.test(value) &&
          !(name === 'src' && element.localName === 'img' && value.startsWith('data:image/')));
      if (unsafe) element.removeAttribute(attribute.name);
    });
  });
  const fragment = document.createDocumentFragment();
  Array.from(body.childNodes).forEach((node) => fragment.appendChild(document.importNode(node, true)));
  return fragment;
}

// ---- Turning a command's change into suggestions ------------------------------------------------------------------

interface Context {
  meta: TrackChangeMeta;
  group: string;
  changed: boolean;
}

function newGroupId(): string {
  return `tc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function stamp(element: Element, ctx: Context): void {
  element.setAttribute('data-track-group', ctx.group);
  element.setAttribute('data-track-author', ctx.meta.author);
  if (ctx.meta.timestamp) element.setAttribute('data-track-time', ctx.meta.timestamp);
  else element.removeAttribute('data-track-time');
}

type Item = { kind: 'block'; node: Element } | { kind: 'run'; nodes: Node[] };

function isBlockItem(node: Node): node is Element {
  return isElement(node) && BLOCK_ITEM_TAGS.has(node.localName);
}

function hasBlockChildren(element: Element): boolean {
  return Array.from(element.children).some((child) => isBlockItem(child));
}

function itemsOf(parent: Node): Item[] {
  const items: Item[] = [];
  let run: Node[] = [];
  const flush = () => {
    const meaningful = run.some((node) =>
      node.nodeType === 3 ? ((node as Text).data.trim().length > 0) : isElement(node) && !isBookmark(node));
    if (meaningful) items.push({ kind: 'run', nodes: run });
    run = [];
  };
  parent.childNodes.forEach((child) => {
    if (isElement(child) && child.matches(UI_SELECTOR)) return;
    if (isBlockItem(child)) {
      flush();
      items.push({ kind: 'block', node: child });
    } else {
      run.push(child);
    }
  });
  flush();
  return items;
}

function itemNodes(item: Item): Node[] {
  return item.kind === 'block' ? [item.node] : item.nodes;
}

function markupOf(nodes: Node[]): string {
  const html = nodes.map((node) => (isElement(node) ? node.outerHTML : node.nodeType === 3 ? (node as Text).data : '')).join('');
  if (!html.includes(BOOKMARK_CLASS)) return html;
  const container = document.createElement('div');
  nodes.forEach((node) => container.appendChild(node.cloneNode(true)));
  container.querySelectorAll(`.${BOOKMARK_CLASS}`).forEach((bookmark) => bookmark.remove());
  return container.innerHTML;
}

function sameItem(before: Item, after: Item): boolean {
  if (before.kind !== after.kind) return false;
  const b = markupOf(itemNodes(before));
  const now = markupOf(itemNodes(after));
  return b === now || withoutUpkeep(b) === withoutUpkeep(now);
}

/**
 * Markup without what the table of contents plugin keeps up by itself: the ids it links headings by, and the entries
 * of its list. A heading that got an id reads as before, and a list that followed a heading is no edit of its own.
 */
function withoutUpkeep(html: string): string {
  if (/^<div [^>]*data-type="toc"/.test(html)) return html.slice(0, html.indexOf('>') + 1).replace(/ (aria-label|data-toc-empty)="[^"]*"/g, '');
  return html.replace(/(<h[1-6]\b[^>]*?) id="[^"]*"/g, '$1');
}

function pairable(before: Item, after: Item): boolean {
  if (before.kind !== after.kind) return false;
  if (before.kind === 'run') return true;
  return shallowSignature(before.node) === shallowSignature((after as { node: Element }).node);
}

/** Whether a pending change covers `item` and more: replaced alone, it would leave the others with no earlier markup. */
function isPartOfRegion(item: Item): boolean {
  return item.kind === 'block' && item.node.matches('[data-track-change="block"]') &&
    (!item.node.hasAttribute('data-track-before') || regionMembers(item.node).length > 1);
}

function diffContainer(before: Node, after: Node, ctx: Context): void {
  const b = itemsOf(before);
  const a = itemsOf(after);
  let start = 0;
  while (start < b.length && start < a.length && sameItem(b[start], a[start])) start += 1;
  let tail = 0;
  while (tail < b.length - start && tail < a.length - start && sameItem(b[b.length - 1 - tail], a[a.length - 1 - tail])) tail += 1;
  const bm = b.slice(start, b.length - tail);
  const am = a.slice(start, a.length - tail);
  if (bm.length === 0 && am.length === 0) return;

  if (bm.length === am.length && !bm.some((item, index) => !pairable(item, am[index]) && isPartOfRegion(item))) {
    bm.forEach((item, index) => {
      const other = am[index];
      if (pairable(item, other)) diffPair(item, other, ctx);
      else markRegion(after, [item], [other], ctx);
    });
    return;
  }

  // A block change already pending on the edge of this one is taken into it, rather than cut in two.
  const groups = new Set<string>();
  [...bm, ...am].forEach((item) => {
    if (item.kind === 'block' && item.node.hasAttribute('data-track-group')) groups.add(item.node.getAttribute('data-track-group')!);
  });
  const inGroup = (item: Item | undefined) =>
    Boolean(item && item.kind === 'block' && groups.has(item.node.getAttribute('data-track-group') || '') &&
      item.node.matches(BLOCK_CHANGE_SELECTOR));
  while (start > 0 && inGroup(a[start - 1])) start -= 1;
  while (tail > 0 && inGroup(a[a.length - tail])) tail -= 1;
  markRegion(after, b.slice(start, b.length - tail), a.slice(start, a.length - tail), ctx, a[a.length - tail]);
}

function diffPair(before: Item, after: Item, ctx: Context): void {
  if (before.kind === 'run' && after.kind === 'run') {
    const parent = after.nodes[0].parentNode;
    if (parent) diffRun(before.nodes, after.nodes, parent, ctx);
    return;
  }
  const b = (before as { node: Element }).node;
  const a = (after as { node: Element }).node;
  if (hasBlockChildren(b) || hasBlockChildren(a)) diffContainer(b, a, ctx);
  else diffRun(Array.from(b.childNodes), Array.from(a.childNodes), a, ctx);
}

/** Format spans in `nodes`, each with the atoms it holds: [first, last]. */
function formatSpanExtents(atoms: Atom[], stop: Node): Array<[number, number]> {
  const extents = new Map<Element, [number, number]>();
  atoms.forEach((atom, index) => {
    let element: Element | null = isElement(atom.node) ? atom.node.parentElement : atom.node.parentElement;
    while (element && element !== stop) {
      if (element.matches(FORMAT_SELECTOR)) {
        const extent = extents.get(element);
        if (extent) extent[1] = index;
        else extents.set(element, [index, index]);
      }
      element = element.parentElement;
    }
  });
  return Array.from(extents.values());
}

/** Puts the earlier markup of each format span in `root` back, innermost first: what the text was before them. */
function revertFormatSpans(root: Element): void {
  Array.from(root.querySelectorAll(FORMAT_SELECTOR)).reverse().forEach((span) => {
    span.replaceWith(parseKeptMarkup(span.getAttribute('data-track-before') || ''));
  });
}

function unwrap(element: Element): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) parent.insertBefore(element.firstChild, element);
  element.remove();
}

function diffRun(beforeNodes: Node[], afterNodes: Node[], parent: Node, ctx: Context): void {
  const b = collectAtoms(beforeNodes);
  const a = collectAtoms(afterNodes);
  let start = 0;
  while (start < b.length && start < a.length && sameAtom(b[start], a[start])) start += 1;
  let tail = 0;
  while (tail < b.length - start && tail < a.length - start && sameAtom(b[b.length - 1 - tail], a[a.length - 1 - tail])) tail += 1;
  if (start === b.length - tail && start === a.length - tail) return;

  // A pending formatting change this one overlaps is taken into it whole.
  const beforeParent = beforeNodes[0]?.parentNode ?? null;
  for (let pass = 0; pass < 8; pass += 1) {
    const was = [start, tail];
    for (const [atoms, stop] of [[b, beforeParent], [a, parent]] as Array<[Atom[], Node | null]>) {
      const end = atoms.length - tail;
      formatSpanExtents(atoms, stop as Node).forEach(([first, last]) => {
        if (first < end && last >= start) {
          start = Math.min(start, first);
          tail = Math.min(tail, atoms.length - 1 - last);
        }
      });
    }
    if (was[0] === start && was[1] === tail) break;
  }

  const original = sliceCopy(beforeNodes, start, b.length - tail, document);
  revertFormatSpans(original);

  const lastAfter = afterNodes[afterNodes.length - 1];
  const { nodes: middle, ref } = isolate(parent, a, start, a.length - tail, lastAfter ? lastAfter.nextSibling : null);
  middle.forEach((node) => {
    if (isElement(node) && node.matches(FORMAT_SELECTOR)) unwrapLater.push(node);
    if (isElement(node)) node.querySelectorAll(FORMAT_SELECTOR).forEach((span) => unwrapLater.push(span));
  });
  // Unwrapping changes the list of middle nodes: collect them again from the edges.
  const first = middle[0] ?? null;
  const beforeFirst = first ? first.previousSibling : ref ? ref.previousSibling : parent.lastChild;
  unwrapLater.splice(0).forEach(unwrap);
  const nodes: Node[] = [];
  for (let node = beforeFirst ? beforeFirst.nextSibling : parent.firstChild; node && node !== ref; node = node.nextSibling) nodes.push(node);

  const originalAtoms = collectAtoms(Array.from(original.childNodes));
  const nowAtoms = collectAtoms(nodes);
  ctx.changed = true;
  if (atomsEqual(originalAtoms, nowAtoms)) return; // Formatting put back as it was: nothing to suggest.

  if (charsOf(originalAtoms) === charsOf(nowAtoms)) {
    const span = document.createElement('span');
    span.className = 'rte-track-format';
    span.setAttribute('data-track-change', 'format');
    stamp(span, ctx);
    span.setAttribute('data-track-before', original.innerHTML);
    parent.insertBefore(span, nodes[0]);
    nodes.forEach((node) => span.appendChild(node));
    return;
  }

  // The text changed (a case change, a replaced word, an inserted symbol): the earlier text is deleted, the new one inserted.
  const own = (marker: Element) => (marker.getAttribute('data-track-author') || UNKNOWN_AUTHOR) === ctx.meta.author;
  original.querySelectorAll(TRACK_INSERT_SELECTOR).forEach((marker) => {
    if (own(marker)) marker.remove();
  });
  original.querySelectorAll(TRACK_DELETE_SELECTOR).forEach(unwrap);
  const anchor = nodes[0] ?? ref;
  if (collectAtoms(Array.from(original.childNodes)).length > 0 || original.querySelector(TRACK_INSERT_SELECTOR)) {
    const fragment = document.createDocumentFragment();
    while (original.firstChild) fragment.appendChild(original.firstChild);
    parent.insertBefore(createTrackDeleteMarker(document, fragment, ctx.meta), anchor);
  }
  nodes.forEach((node) => {
    if (!isElement(node)) return;
    if (node.matches(TRACK_DELETE_SELECTOR)) {
      node.remove();
      return;
    }
    node.querySelectorAll(TRACK_DELETE_SELECTOR).forEach((marker) => marker.remove());
  });
  const remaining = nodes.filter((node) => node.parentNode === parent);
  remaining.forEach((node) => {
    if (isElement(node) && node.matches(TRACK_INSERT_SELECTOR)) unwrapLater.push(node);
    if (isElement(node)) node.querySelectorAll(TRACK_INSERT_SELECTOR).forEach((marker) => unwrapLater.push(marker));
  });
  const firstRemaining = remaining[0] ?? null;
  const lastRemaining = remaining[remaining.length - 1] ?? null;
  const stopAt = lastRemaining ? lastRemaining.nextSibling : null;
  const startAt = firstRemaining ? firstRemaining.previousSibling : null;
  unwrapLater.splice(0).forEach(unwrap);
  if (!firstRemaining) return;
  const inserted: Node[] = [];
  for (let node = startAt ? startAt.nextSibling : parent.firstChild; node && node !== stopAt; node = node.nextSibling) {
    if (isElement(node) && node.matches(TRACK_DELETE_SELECTOR)) continue;
    inserted.push(node);
  }
  if (collectAtoms(inserted).length === 0) return;
  const marker = createTrackInsertMarker(document, '', ctx.meta);
  marker.textContent = '';
  parent.insertBefore(marker, inserted[0]);
  inserted.forEach((node) => marker.appendChild(node));
}

const unwrapLater: Element[] = [];

/** Before-markup of a run of items, with the block changes on its edge that this one takes in put back first. */
function originalMarkup(items: Item[]): string {
  const container = document.createElement('div');
  items.forEach((item) => itemNodes(item).forEach((node) => container.appendChild(document.importNode(node, true))));
  revertBlockChanges(container, true);
  return container.innerHTML;
}

/** Puts back the block changes among `root`'s children (and, with `deep`, below), so `root` reads as before them. */
function revertBlockChanges(root: Element, topOnly: boolean): void {
  const heads = Array.from(root.querySelectorAll('[data-track-change="block"][data-track-before]'))
    .filter((head) => !topOnly || head.parentNode === root)
    .reverse();
  heads.forEach((head) => {
    const members = regionMembers(head);
    const restored = parseKeptMarkup(head.getAttribute('data-track-before') || '');
    head.parentNode!.insertBefore(restored, head);
    members.forEach((member) => member.remove());
  });
  Array.from(root.querySelectorAll('[data-track-change="block-delete"]'))
    .filter((member) => !topOnly || member.parentNode === root)
    .forEach((member) => clearBlockMarks(member));
}

function wrapRun(nodes: Node[]): Element {
  const span = document.createElement('span');
  span.className = WRAP_CLASS;
  nodes[0].parentNode!.insertBefore(span, nodes[0]);
  nodes.forEach((node) => span.appendChild(node));
  return span;
}

function markRegion(parent: Node, before: Item[], after: Item[], ctx: Context, next?: Item): void {
  const beforeMarkup = originalMarkup(before);
  // Block changes this one takes in: their marks go, their earlier markup is in this one's.
  after.forEach((item) => {
    if (item.kind === 'block') {
      if (item.node.matches(BLOCK_CHANGE_SELECTOR)) clearBlockMarks(item.node);
      return;
    }
    item.nodes = item.nodes.flatMap((node) => {
      if (!isElement(node) || !node.classList.contains(WRAP_CLASS)) return [node];
      const children = Array.from(node.childNodes);
      unwrap(node);
      return children;
    });
  });
  const afterMarkup = markupOf(after.flatMap(itemNodes));
  ctx.changed = true;
  if (after.length > 0 && normalizedMarkup(beforeMarkup) === normalizedMarkup(afterMarkup)) return; // Put back as it was.

  if (after.length === 0) {
    // Removed blocks stay on show until the removal is decided.
    const reference = next ? itemNodes(next)[0] : null;
    const container = document.createElement('div');
    container.appendChild(parseKeptMarkup(beforeMarkup));
    itemsOf(container).forEach((item) => {
      const member = item.kind === 'block' ? item.node : wrapRun(item.nodes);
      member.classList.add('rte-track-block', 'rte-track-block--delete');
      member.setAttribute('data-track-change', 'block-delete');
      member.setAttribute('contenteditable', 'false');
      stamp(member, ctx);
    });
    while (container.firstChild) parent.insertBefore(container.firstChild, reference && reference.parentNode === parent ? reference : null);
    return;
  }

  const inserted = before.length === 0;
  after.forEach((item, index) => {
    const member = item.kind === 'block' ? item.node : wrapRun(item.nodes);
    member.classList.add('rte-track-block', inserted ? 'rte-track-block--insert' : 'rte-track-block--change');
    member.setAttribute('data-track-change', 'block');
    stamp(member, ctx);
    if (index === 0) member.setAttribute('data-track-before', beforeMarkup);
    else member.removeAttribute('data-track-before');
  });
}

function normalizedMarkup(html: string): string {
  const template = document.createElement('template');
  template.innerHTML = html;
  template.content.querySelectorAll(`.${BOOKMARK_CLASS}`).forEach((bookmark) => bookmark.remove());
  template.content.normalize();
  return template.innerHTML;
}

// ---- Selection across the rewrite -----------------------------------------------------------------------------------

function insertBookmarks(editor: HTMLElement, selection: Selection | null): HTMLElement[] {
  if (!selection || selection.rangeCount === 0) return [];
  const range = selection.getRangeAt(0);
  if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return [];
  const make = () => {
    const span = document.createElement('span');
    span.className = BOOKMARK_CLASS;
    return span;
  };
  const end = make();
  const endRange = range.cloneRange();
  endRange.collapse(false);
  endRange.insertNode(end);
  if (range.collapsed) return [end];
  const start = make();
  const startRange = range.cloneRange();
  startRange.collapse(true);
  startRange.insertNode(start);
  return [start, end];
}

function restoreBookmarks(bookmarks: HTMLElement[], selection: Selection | null): void {
  const live = bookmarks.filter((bookmark) => bookmark.isConnected);
  if (selection && live.length > 0) {
    const range = document.createRange();
    range.setStartAfter(live[0]);
    range.setEndBefore(live[live.length - 1]);
    if (live.length === 1) range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
  // The selection's range follows the removal.
  bookmarks.forEach((bookmark) => bookmark.remove());
}

/**
 * Turns what changed in `editor` since `beforeHTML`, and was not a suggestion already, into suggestions. Returns
 * whether anything was changed.
 */
export function trackContentChanges(
  editor: HTMLElement,
  beforeHTML: string,
  meta: TrackChangeMeta,
  selection: Selection | null,
): boolean {
  // A whole document: server-side DOMs (linkedom) leave the body empty when given only `<body>`.
  const before = new DOMParser().parseFromString(`<!doctype html><html><head></head><body>${beforeHTML}</body></html>`, 'text/html').body;
  const bookmarks = insertBookmarks(editor, selection);
  const ctx: Context = { meta, group: newGroupId(), changed: false };
  try {
    diffContainer(before, editor, ctx);
    // A command can move all the text out of a pending formatting change (Chromium's Bold, run again, takes the text
    // out of the marker): an empty one is gone.
    editor.querySelectorAll(FORMAT_SELECTOR).forEach((marker) => {
      if (!marker.isConnected || collectAtoms([marker]).length > 0) return;
      unwrap(marker);
      ctx.changed = true;
    });
  } finally {
    unwrapLater.length = 0;
    restoreBookmarks(bookmarks, selection);
  }
  return ctx.changed;
}

// ---- Deciding them ------------------------------------------------------------------------------------------------

export type CommandChangeKind = 'format' | 'block' | 'block-delete';

export function commandChangeKind(marker: Element): CommandChangeKind | null {
  if (marker.matches(FORMAT_SELECTOR)) return 'format';
  if (marker.matches(BLOCK_CHANGE_SELECTOR)) return marker.getAttribute('data-track-change') as CommandChangeKind;
  return null;
}

export function groupMembers(root: Element, marker: Element): Element[] {
  const group = marker.getAttribute('data-track-group') || '';
  if (!/^[\w-]+$/.test(group)) return [marker];
  return Array.from(root.querySelectorAll(`[data-track-group="${group}"]`)).filter((member) => commandChangeKind(member));
}

/** Whether `marker` is the first of its change: the one that stands for it in navigation. */
export function isGroupLead(root: Element, marker: Element): boolean {
  return groupMembers(root, marker)[0] === marker;
}

/**
 * A region: the member holding the earlier markup and the members after it in the same change. What was suggested
 * between them since (a second picture, another paragraph) is not part of it, but does not end it either: the members
 * behind it would be left when the region is restored, and their text would be there twice.
 */
function regionMembers(head: Element): Element[] {
  const members = [head];
  const group = head.getAttribute('data-track-group');
  for (let next = head.nextSibling; next; next = next.nextSibling) {
    if (next.nodeType === 3 && !(next as Text).data.trim()) continue;
    if (!isElement(next)) break;
    if (next.getAttribute('data-track-group') === group && next.getAttribute('data-track-change') === 'block') {
      if (next.hasAttribute('data-track-before')) break;
      members.push(next);
    } else if (!next.matches(BLOCK_CHANGE_SELECTOR) && !Array.from(next.children).some((child) => child.matches(PARA_SELECTOR))) {
      break; // Untouched.
    }
  }
  return members;
}

function clearBlockMarks(element: Element): void {
  const deleted = element.getAttribute('data-track-change') === 'block-delete';
  ['data-track-change', 'data-track-group', 'data-track-author', 'data-track-time', 'data-track-before'].forEach((name) =>
    element.removeAttribute(name));
  if (deleted) element.removeAttribute('contenteditable');
  element.classList.remove('rte-track-block', 'rte-track-block--insert', 'rte-track-block--change', 'rte-track-block--delete');
  if (element.getAttribute('class') === '') element.removeAttribute('class');
  if (element.classList.contains(WRAP_CLASS)) unwrap(element);
}

/**
 * Lays the suggestions made inside `current` since (insertions, deletions) over `restored`, the earlier markup of the
 * same text, so rejecting the formatting keeps them. Returns false when the text differs and they cannot be placed.
 */
function carrySuggestions(restored: Element, current: Node[]): boolean {
  const plain = restored;
  plain.querySelectorAll(TRACK_INSERT_SELECTOR).forEach((marker) => marker.remove());
  plain.querySelectorAll(TRACK_DELETE_SELECTOR).forEach(unwrap);
  plain.normalize();
  const target = collectAtoms(Array.from(plain.childNodes));
  const source = collectAtoms(current);
  if (charsOf(target) !== charsOf(source)) return false;

  // Where each suggestion sits, in characters of the text before suggestions.
  const inserts: Array<{ marker: Element; at: number }> = [];
  const deletes: Array<{ marker: Element; from: number; to: number }> = [];
  let index = 0;
  const visit = (node: Node, inDelete: boolean): void => {
    if (node.nodeType === 3) {
      index += (node as Text).data.replace(/[\u200B\uFEFF]/g, '').length;
      return;
    }
    if (!isElement(node) || isBookmark(node) || node.matches(PARA_SELECTOR)) return;
    if (node.matches(TRACK_INSERT_SELECTOR)) {
      inserts.push({ marker: node, at: index });
      return;
    }
    if (node.localName === 'br' && isPlaceholderBreak(node)) return;
    if (isAtomic(node)) {
      index += 1;
      return;
    }
    if (node.matches(TRACK_DELETE_SELECTOR) && !inDelete) {
      const from = index;
      node.childNodes.forEach((child) => visit(child, true));
      deletes.push({ marker: node, from, to: index });
      return;
    }
    node.childNodes.forEach((child) => visit(child, inDelete));
  };
  current.forEach((node) => visit(node, false));

  // From the end, so earlier positions stay where they are.
  type Step = { at: number; apply: () => void };
  const steps: Step[] = [];
  deletes.forEach(({ marker, from, to }) => steps.push({
    at: to + 0.5,
    apply: () => {
      const atoms = collectAtoms(Array.from(plain.childNodes));
      const { nodes } = isolate(plain, atoms, from, to, null);
      if (nodes.length === 0) return;
      const wrapper = marker.cloneNode(false) as Element;
      plain.insertBefore(wrapper, nodes[0]);
      nodes.forEach((node) => wrapper.appendChild(node));
    },
  }));
  inserts.forEach(({ marker, at }) => steps.push({
    at,
    apply: () => {
      const atoms = collectAtoms(Array.from(plain.childNodes));
      const point = at < atoms.length ? pointBefore(atoms[at]) : atoms.length ? pointAfter(atoms[atoms.length - 1]) : null;
      if (!point) {
        plain.appendChild(marker);
        return;
      }
      const ref = splitTo(plain, point);
      plain.insertBefore(marker, ref);
    },
  }));
  steps.sort((x, y) => y.at - x.at).forEach((step) => step.apply());
  return true;
}

/** Text runs in `nodes`, in order: each block's own inline content, and inline content between blocks. */
function runsOf(nodes: Node[], parent: Node): Array<{ parent: Node; nodes: Node[] }> {
  const runs: Array<{ parent: Node; nodes: Node[] }> = [];
  let run: Node[] = [];
  const flush = () => {
    if (run.length) runs.push({ parent, nodes: run });
    run = [];
  };
  nodes.forEach((node) => {
    if (isBlockItem(node)) {
      flush();
      if (hasBlockChildren(node)) runs.push(...runsOf(Array.from(node.childNodes), node));
      else runs.push({ parent: node, nodes: Array.from(node.childNodes) });
    } else if (!(node.nodeType === 3 && !(node as Text).data.trim() && run.length === 0)) {
      run.push(node);
    }
  });
  flush();
  return runs;
}

/** The earlier markup of a block change, with the suggestions made in its text since kept where the text matches. */
function restoreRegion(members: Element[], beforeMarkup: string): void {
  const first = members[0];
  const last = members[members.length - 1];
  const parent = first?.parentNode;
  if (!parent) return;
  const startAfter = first.previousSibling;
  // Suggestions made between the members are still to be decided: they go after what is restored.
  const others: Node[] = [];
  for (let node = first.nextSibling; node && node !== last; node = node.nextSibling) {
    if (isElement(node) && !members.includes(node)) others.push(node);
  }
  const after = last.nextSibling;
  if (first !== last) others.forEach((node) => parent.insertBefore(node, after));
  const endBefore = last.nextSibling;
  members.forEach((member) => {
    if (member.classList.contains(WRAP_CLASS)) unwrap(member);
  });
  const currentNodes: Node[] = [];
  for (let node = startAfter ? startAfter.nextSibling : parent.firstChild; node && node !== endBefore; node = node.nextSibling) {
    currentNodes.push(node);
  }

  const container = document.createElement('div');
  container.appendChild(parseKeptMarkup(beforeMarkup));
  const restoredRuns = runsOf(Array.from(container.childNodes), container);
  const currentRuns = runsOf(currentNodes, parent);
  if (restoredRuns.length === currentRuns.length) {
    restoredRuns.forEach((restoredRun, index) => {
      const currentRun = currentRuns[index];
      const place = (nodes: Node[]) => {
        const anchor = restoredRun.nodes[0] ?? null;
        nodes.forEach((node) => restoredRun.parent.insertBefore(node, anchor && anchor.parentNode === restoredRun.parent ? anchor : null));
        restoredRun.nodes.forEach((node) => node.parentNode?.removeChild(node));
      };
      if (atomsEqual(collectAtoms(restoredRun.nodes), collectAtoms(currentRun.nodes))) {
        // The text reads as it did: keep it as it is now, with whatever was suggested in it since. A trailing <br>
        // the browser added to hold the line open (WebKit, in list items) goes unless the earlier markup had one.
        const nodes = currentRun.nodes.slice();
        const endsInBreak = (list: Node[]) => {
          const last = list.filter((node) => !(node.nodeType === 3 && !(node as Text).data.trim())).pop();
          return isElement(last) && last.localName === 'br';
        };
        if (endsInBreak(nodes) && !endsInBreak(restoredRun.nodes) && collectAtoms(nodes).length > 0) {
          const index = nodes.map((node) => isElement(node) && node.localName === 'br').lastIndexOf(true);
          (nodes.splice(index, 1)[0] as Element).remove();
        }
        place(nodes);
        return;
      }
      const holder = document.createElement('div');
      restoredRun.nodes.forEach((node) => holder.appendChild(node.cloneNode(true)));
      if (carrySuggestions(holder, currentRun.nodes)) place(Array.from(holder.childNodes));
    });
  }
  const reference = endBefore && endBefore.parentNode === parent ? endBefore : null;
  currentNodes.forEach((node) => {
    if (node.parentNode === parent) parent.removeChild(node);
  });
  while (container.firstChild) parent.insertBefore(container.firstChild, reference);
}

/** Accepts or rejects the whole change `marker` belongs to. */
export function resolveCommandChange(root: Element, marker: Element, mode: 'accept' | 'reject'): boolean {
  const members = groupMembers(root, marker);
  if (members.length === 0) return false;
  // Regions first (their heads hold the earlier markup), then formatting, from the end.
  members.slice().reverse().forEach((member) => {
    if (!member.isConnected) return;
    const kind = commandChangeKind(member);
    if (kind === 'format') {
      if (mode === 'accept') {
        unwrap(member);
        return;
      }
      const holder = document.createElement('div');
      holder.appendChild(parseKeptMarkup(member.getAttribute('data-track-before') || ''));
      const current = Array.from(member.childNodes);
      if (!carrySuggestions(holder, current)) {
        holder.innerHTML = '';
        holder.appendChild(parseKeptMarkup(member.getAttribute('data-track-before') || ''));
      }
      while (holder.firstChild) member.parentNode!.insertBefore(holder.firstChild, member);
      member.remove();
      return;
    }
    if (kind === 'block-delete') {
      if (mode === 'accept') member.remove();
      else {
        clearBlockMarks(member);
        member.removeAttribute('contenteditable');
      }
      return;
    }
    if (kind === 'block') {
      if (mode === 'accept') {
        clearBlockMarks(member);
        return;
      }
      if (!member.hasAttribute('data-track-before')) return; // Part of a region its head restores.
      const region = regionMembers(member);
      restoreRegion(region, member.getAttribute('data-track-before') || '');
    }
  });
  return true;
}

// ---- Describing them ----------------------------------------------------------------------------------------------

const FORMAT_NAMES: Array<[RegExp, string]> = [
  [/^(strong|b)\b|font-weight:(bold|[6-9]00)/, 'bold'],
  [/^(em|i)\b|font-style:italic/, 'italic'],
  [/^u\b|text-decoration[^;]*underline/, 'underline'],
  [/^(s|strike|del)\b|line-through/, 'strikethrough'],
  [/^a\b/, 'link'],
  [/^code\b/, 'code'],
  [/^sub\b/, 'subscript'],
  [/^sup\b/, 'superscript'],
  [/^mark\b|background(-color)?:/, 'highlight'],
  [/(^|[,;[=])color:/, 'text color'],
  [/font-size:/, 'font size'],
  [/font-family:/, 'font'],
];

function formatsIn(nodes: Node[]): Set<string> {
  const found = new Set<string>();
  collectAtoms(nodes).forEach((atom) => {
    atom.sig.split('>').forEach((part) => {
      FORMAT_NAMES.forEach(([pattern, name]) => {
        if (pattern.test(part)) found.add(name);
      });
    });
  });
  return found;
}

const BLOCK_NAMES: Record<string, string> = {
  p: 'paragraph', h1: 'heading 1', h2: 'heading 2', h3: 'heading 3', h4: 'heading 4', h5: 'heading 5', h6: 'heading 6',
  ul: 'bulleted list', ol: 'numbered list', li: 'list item', blockquote: 'quote', pre: 'code block', table: 'table',
  tr: 'table row', td: 'table cell', th: 'table cell', hr: 'horizontal line', figure: 'figure', img: 'image',
  iframe: 'embed', video: 'video', audio: 'audio',
};

function blockName(element: Element | undefined): string {
  if (!element) return 'content';
  const name = BLOCK_NAMES[element.localName];
  if (name) return name;
  const media = element.querySelector('img, video, audio, iframe, table');
  return media ? BLOCK_NAMES[media.localName] : 'content';
}

/** A line for the review card: what the change did. */
export function describeCommandChange(root: Element, marker: Element): string {
  const kind = commandChangeKind(marker);
  const members = groupMembers(root, marker);
  if (kind === 'format') {
    const before = new Set<string>();
    const after = new Set<string>();
    members.forEach((member) => {
      formatsIn(Array.from(parseKeptMarkup(member.getAttribute('data-track-before') || '').childNodes)).forEach((name) => before.add(name));
      formatsIn(Array.from(member.childNodes)).forEach((name) => after.add(name));
    });
    const added = [...after].filter((name) => !before.has(name));
    const removed = [...before].filter((name) => !after.has(name));
    const parts: string[] = [];
    if (added.length) parts.push(`added ${added.join(', ')}`);
    if (removed.length) parts.push(`removed ${removed.join(', ')}`);
    return parts.length ? `Formatting: ${parts.join('; ')}` : 'Formatting changed';
  }
  const lead = members[0] as Element | undefined;
  if (kind === 'block-delete') return `Deleted ${blockName(lead)}`;
  const beforeMarkup = lead?.getAttribute('data-track-before') || '';
  if (!beforeMarkup) return `Inserted ${blockName(lead)}`;
  const earlier = document.createElement('div');
  earlier.appendChild(parseKeptMarkup(beforeMarkup));
  const was = earlier.firstElementChild || undefined;
  const now = lead;
  const sameText = charsOf(collectAtoms(Array.from(earlier.childNodes))) === charsOf(collectAtoms(members));
  if (was && now && was.localName !== now.localName) return `Changed ${blockName(was)} to ${blockName(now)}`;
  return sameText ? `Formatting of the ${blockName(now)} changed` : `Changed ${blockName(now)}`;
}

/** The earlier text of a block or formatting change, for the card. */
export function earlierText(marker: Element): string {
  const earlier = document.createElement('div');
  earlier.appendChild(parseKeptMarkup(marker.getAttribute('data-track-before') || ''));
  return (earlier.textContent || '').replace(/\u200B/g, '').trim();
}
