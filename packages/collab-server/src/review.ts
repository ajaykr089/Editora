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
import { reconcileDomFromY } from '../../plugins/collaboration/src/reconcile';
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

/** Every suggestion in `root` is rejected, in place: what the document says without any of them. */
export function rejectAll(root: HTMLElement): void {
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
export function canonicalForm(root: Element): string {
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
    // Line breaks at the end of a block only hold it open.
    let end = children.length;
    while (end > 0) {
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
  root.querySelectorAll(COMMENT_ANCHOR).forEach(unwrap);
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
  const others = new Map<string, string>();
  root.querySelectorAll(ALL_CHANGES).forEach((marker) => {
    const who = author(marker);
    if (who === me) return;
    const key = [kindOf(marker), who, marker.getAttribute('data-track-time') || '', marker.getAttribute('data-track-group') || ''].join('\u0001');
    // Text a collaborator typed inside it at the same moment can split it in two: compare what it covers in all.
    const value = `${(marker.textContent || '').replace(/[\u200B\uFEFF]/g, '')}\u0002${marker.getAttribute('data-track-before') || ''}`;
    others.set(key, (others.get(key) ?? '') + value);
  });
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
