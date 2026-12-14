/**
 * Text search and replace over an editor's DOM.
 *
 * The content is read as runs of text, one per block (paragraph, list item, table cell, ...), so a match can cross
 * formatting (`he<b>llo</b>` matches "hello") but never runs from one paragraph into the next. Elements that are not
 * editable (`contenteditable="false"`: mentions, math, embeds, merge tags) are skipped and end the run, so a
 * replacement never writes into them. The one exception is text a tracked change inserted: it is part of the
 * document as it will read, so it is searched; text a tracked change deleted is not.
 *
 * While the track-changes plugin is tracking (`data-track-changes="true"` on the content), a replacement is recorded
 * as a tracked deletion of the match and a tracked insertion of the new text, so it can be accepted or rejected.
 */

import { TRACK_INSERT_SELECTOR, createTrackDeleteMarker, createTrackInsertMarker, trackedChangeMeta } from '../../shared/trackChangesMarkup';
import type { TrackChangeMeta } from '../../shared/trackChangesMarkup';

export interface FindOptions {
  /** Match upper and lower case exactly. Default false. */
  matchCase?: boolean;
  /** Only match whole words: "cat" does not match inside "concatenate". Default false. */
  wholeWord?: boolean;
  /** Read the query as a JavaScript regular expression; the replacement can use `$1`, `$<name>` and `$&`. */
  regex?: boolean;
  /**
   * Give the replacement the case of the text it replaces: "cat" -> "dog" turns "Cat" into "Dog" and "CAT" into
   * "DOG". Default false.
   */
  preserveCase?: boolean;
  /** Stop after this many matches. Default 5000. */
  maxMatches?: number;
}

export interface TextMatch {
  /** A live range over the matched text. */
  range: Range;
  /** The matched text, as the reader sees it (non-breaking spaces read as spaces). */
  text: string;
  /** @internal The run the match is in and where. */
  run: TextRun;
  /** @internal */
  start: number;
  /** @internal */
  end: number;
}

export interface FindResult {
  matches: TextMatch[];
  /** True when the search stopped at `maxMatches`. */
  truncated: boolean;
  /** Set when the query is not a valid regular expression. */
  error?: string;
}

interface Segment {
  node: Text;
  /** Offset in the text node. */
  nodeStart: number;
  /** Offset in the run's text. */
  textStart: number;
  length: number;
}

export interface TextRun {
  text: string;
  segments: Segment[];
}

const DEFAULT_MAX_MATCHES = 5000;

const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'CAPTION', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET',
  'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN',
  'NAV', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL',
]);

const SKIPPED_TAGS = new Set([
  'SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'BUTTON', 'IFRAME', 'OBJECT', 'SVG',
  'MATH', 'CANVAS', 'VIDEO', 'AUDIO', 'IMG',
]);

/** Characters editors put in the text for the caret's sake; they are invisible, so a search reads past them. */
const INVISIBLE = /[​‌‍⁠﻿­]/;

/** Reads `root` as runs of text, one per block. */
export function collectTextRuns(root: Element): TextRun[] {
  const runs: TextRun[] = [];
  let text = '';
  let segments: Segment[] = [];

  const flush = () => {
    if (segments.length > 0 && text.length > 0) runs.push({ text, segments });
    text = '';
    segments = [];
  };

  const addText = (node: Text) => {
    const data = node.data;
    let pieceStart = -1;
    for (let i = 0; i <= data.length; i += 1) {
      const invisible = i < data.length && INVISIBLE.test(data[i]);
      const atEnd = i === data.length;
      if (!invisible && !atEnd) {
        if (pieceStart < 0) pieceStart = i;
        continue;
      }
      if (pieceStart >= 0) {
        const piece = data.slice(pieceStart, i).replace(/ /g, ' ');
        segments.push({ node, nodeStart: pieceStart, textStart: text.length, length: piece.length });
        text += piece;
        pieceStart = -1;
      }
    }
  };

  const walk = (parent: Node) => {
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      if (child.nodeType === 3) {
        addText(child as Text);
        continue;
      }
      if (child.nodeType !== 1) continue;
      const element = child as Element;
      const tag = element.tagName.toUpperCase();
      const trackedInsert = element.matches(TRACK_INSERT_SELECTOR);
      if (
        tag === 'BR' ||
        SKIPPED_TAGS.has(tag) ||
        (element.getAttribute('contenteditable') === 'false' && !trackedInsert) ||
        element.hasAttribute('data-find-replace-skip')
      ) {
        flush();
        continue;
      }
      const block = BLOCK_TAGS.has(tag);
      if (block) flush();
      walk(element);
      if (block) flush();
    }
  };

  walk(root);
  flush();
  return runs;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds the regular expression for a query, or returns the reason it is not valid. */
export function buildSearchRegExp(query: string, options: FindOptions = {}): RegExp | { error: string } {
  const source = options.regex ? query : escapeRegExp(query);
  const flags = `g${options.matchCase ? '' : 'i'}`;
  const wrap = (body: string, unicode: boolean) => {
    if (!options.wholeWord) return body;
    const word = unicode ? '[\\p{L}\\p{N}\\p{M}_]' : '\\w';
    return `(?<!${word})(?:${body})(?!${word})`;
  };
  try {
    return new RegExp(wrap(source, true), `${flags}u`);
  } catch (unicodeError) {
    // A pattern written without the `u` flag in mind (`\-`, `\a`) is still a valid expression without it.
    if (options.regex) {
      try {
        return new RegExp(wrap(source, false), flags);
      } catch {
        // fall through to the first error
      }
    }
    return { error: unicodeError instanceof Error ? unicodeError.message : String(unicodeError) };
  }
}

/** Maps an offset in a run to a position in the DOM. `end` picks the end of the previous segment at a boundary. */
function positionAt(run: TextRun, offset: number, end: boolean): { node: Text; offset: number } {
  const { segments } = run;
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    const segmentEnd = segment.textStart + segment.length;
    const inside = end
      ? offset > segment.textStart && offset <= segmentEnd
      : offset >= segment.textStart && offset < segmentEnd;
    if (inside) return { node: segment.node, offset: segment.nodeStart + (offset - segment.textStart) };
  }
  const last = segments[segments.length - 1];
  return { node: last.node, offset: last.nodeStart + last.length };
}

/** Finds every match of `query` in `root`. */
export function findInElement(root: Element, query: string, options: FindOptions = {}): FindResult {
  if (!query) return { matches: [], truncated: false };
  const regExp = buildSearchRegExp(query, options);
  if (!(regExp instanceof RegExp)) return { matches: [], truncated: false, error: regExp.error };

  const max = options.maxMatches ?? DEFAULT_MAX_MATCHES;
  const doc = root.ownerDocument;
  const matches: TextMatch[] = [];

  for (const run of collectTextRuns(root)) {
    regExp.lastIndex = 0;
    let found: RegExpExecArray | null;
    while ((found = regExp.exec(run.text))) {
      const start = found.index;
      const end = start + found[0].length;
      if (end === start) {
        // An empty match (`a*`, `^`) selects nothing and would loop forever.
        regExp.lastIndex = start + 1;
        continue;
      }
      if (matches.length >= max) return { matches, truncated: true };
      const from = positionAt(run, start, false);
      const to = positionAt(run, end, true);
      const range = doc.createRange();
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
      matches.push({ range, text: found[0], run, start, end });
    }
  }
  return { matches, truncated: false };
}

/**
 * The text that replaces `match`. A plain search inserts `replacement` as written; a regular expression search
 * expands `$1`, `$<name>`, `$&` and `$$` the way `String.prototype.replace` does, with the match's own context (so
 * lookbehinds and `^` see the text around it).
 */
export function expandReplacement(match: TextMatch, replacement: string, query: string, options: FindOptions = {}): string {
  const expanded = expandPattern(match, replacement, query, options);
  return options.preserveCase ? withCaseOf(match.text, expanded) : expanded;
}

/**
 * `replacement` in the case of `matched`: all capitals, all small letters, or a capital first letter. Anything else
 * (`camelCase`, `McDonald`) leaves the replacement as written.
 */
export function withCaseOf(matched: string, replacement: string): string {
  const letters = matched.replace(/[^\p{L}]/gu, '');
  if (!letters || !replacement) return replacement;
  const upper = letters.toLocaleUpperCase();
  const lower = letters.toLocaleLowerCase();
  if (upper === lower) return replacement; // scripts without case
  if (letters === upper && letters.length > 1) return replacement.toLocaleUpperCase();
  if (letters === lower) return replacement.toLocaleLowerCase();
  const first = letters[0];
  if (first === first.toLocaleUpperCase() && letters.slice(1) === letters.slice(1).toLocaleLowerCase()) {
    const [head, ...rest] = Array.from(replacement);
    return head.toLocaleUpperCase() + rest.join('');
  }
  return replacement;
}

function expandPattern(match: TextMatch, replacement: string, query: string, options: FindOptions): string {
  if (!options.regex) return replacement;
  const regExp = buildSearchRegExp(query, options);
  if (!(regExp instanceof RegExp)) return replacement;
  const sticky = new RegExp(regExp.source, regExp.flags.replace('g', '') + 'y');
  const { text } = match.run;
  sticky.lastIndex = match.start;
  const found = sticky.exec(text);
  if (!found || found[0].length !== match.end - match.start) return replacement;
  // A sticky, non-global expression replaces only the match at lastIndex.
  sticky.lastIndex = match.start;
  const replaced = text.replace(sticky, replacement);
  const tailLength = text.length - match.end;
  return replaced.slice(match.start, replaced.length - tailLength);
}

const INLINE_CLEANUP_STOP = new Set([...BLOCK_TAGS, 'BODY', 'HTML']);

/** Removes inline wrappers (`<b>`, `<span>`) left with nothing in them. */
function removeEmptyInlineAncestors(node: Node | null, root: Element): void {
  let current = node;
  while (current && current !== root && current.nodeType === 1) {
    const element = current as Element;
    if (INLINE_CLEANUP_STOP.has(element.tagName.toUpperCase())) return;
    if (element.getAttribute('contenteditable') === 'false') return;
    if ((element.textContent ?? '') !== '' || element.querySelector('img,br,video,audio,iframe,svg,hr,input,[contenteditable="false"]')) return;
    const parent = element.parentNode;
    element.remove();
    current = parent;
  }
}

/**
 * Replaces one match in the DOM. The replacement takes the formatting of the match's first character; the rest of
 * the match is deleted, with any inline wrapper (`<b>`, `<span>`) it leaves empty. Returns a collapsed range right
 * after the inserted text, or null when the match no longer reads the same (the content changed since the search).
 */
export function replaceMatch(root: Element, match: TextMatch, replacementText: string): Range | null {
  // The match must still be in the element (an element built in code, or on a server, is not on a page: being
  // "connected" is the wrong test, and replaced nothing there).
  if (!root.contains(match.range.startContainer)) return null;
  const current = match.range.toString().replace(/\u00A0/g, ' ').replace(new RegExp(INVISIBLE.source, 'g'), '');
  if (current !== match.text) return null;

  const meta = trackedChangeMeta(root);
  if (meta && !insideOnePendingInsertion(match.range, root)) return replaceTracked(root, match.range, replacementText, meta);

  const { run, start, end } = match;
  const touched = run.segments.filter(
    (segment) => segment.textStart < end && segment.textStart + segment.length > start,
  );
  if (touched.length === 0) return null;

  // Work from the last piece back, so the offsets of earlier pieces in the same text node still hold.
  const caret = root.ownerDocument.createRange();
  for (let i = touched.length - 1; i >= 0; i -= 1) {
    const segment = touched[i];
    const from = Math.max(start, segment.textStart) - segment.textStart + segment.nodeStart;
    const to = Math.min(end, segment.textStart + segment.length) - segment.textStart + segment.nodeStart;
    if (i === 0) {
      segment.node.replaceData(from, to - from, replacementText);
      caret.setStart(segment.node, from + replacementText.length);
      caret.collapse(true);
    } else {
      segment.node.deleteData(from, to - from);
    }
  }

  // A live range follows the removals, so the caret ends up where the text was.
  for (const node of new Set(touched.map((segment) => segment.node))) {
    if (root.contains(node) && node.data === '') {
      const parent = node.parentNode;
      node.remove();
      removeEmptyInlineAncestors(parent, root);
    }
  }
  return caret;
}

/** True when the range lies in a single tracked insertion: that text was never accepted, so it is edited in place. */
function insideOnePendingInsertion(range: Range, root: Element): boolean {
  const elementOf = (node: Node) => (node.nodeType === 1 ? (node as Element) : node.parentElement);
  const startMarker = elementOf(range.startContainer)?.closest(TRACK_INSERT_SELECTOR);
  return !!startMarker && root.contains(startMarker) && startMarker === elementOf(range.endContainer)?.closest(TRACK_INSERT_SELECTOR);
}

/**
 * Records a replacement as tracked changes: the matched content goes into a deletion marker (keeping its formatting,
 * on show until the change is accepted), the new text into an insertion marker right after it. Parts of the match
 * that were themselves pending insertions are simply removed, as deleting them by typing would.
 */
function replaceTracked(root: Element, matchRange: Range, replacementText: string, meta: TrackChangeMeta): Range {
  const doc = root.ownerDocument;
  const range = matchRange.cloneRange();
  // Extracting a match that ends inside formatting (`he<b>llo</b>`) leaves that wrapper empty behind it.
  const endParent = range.endContainer.nodeType === 3 ? range.endContainer.parentNode : range.endContainer;
  const removed = range.extractContents();
  removed.querySelectorAll(TRACK_INSERT_SELECTOR).forEach((element) => element.remove());

  const placed: Node[] = [];
  if ((removed.textContent ?? '') !== '' || removed.querySelector('img,br,video,audio,iframe,svg,hr')) {
    placed.push(createTrackDeleteMarker(doc, removed, meta));
  }
  if (replacementText) placed.push(createTrackInsertMarker(doc, replacementText, meta));

  // Insert in reverse at the same point, so they end up in order.
  for (let i = placed.length - 1; i >= 0; i -= 1) range.insertNode(placed[i]);
  const caret = doc.createRange();
  const last = placed[placed.length - 1];
  if (last) caret.setStartAfter(last);
  else caret.setStart(range.startContainer, range.startOffset);
  caret.collapse(true);
  if (endParent && root.contains(endParent)) removeEmptyInlineAncestors(endParent, root);
  return caret;
}

/**
 * Replaces every match of `query` in `root`. Returns how many were replaced. The DOM is changed in place; record the
 * change in the editor's history yourself (the plugin's commands do).
 */
export function replaceAllInElement(
  root: Element,
  query: string,
  replacement: string,
  options: FindOptions = {},
): number {
  const { matches, error } = findInElement(root, query, { ...options, maxMatches: options.maxMatches ?? Infinity });
  if (error) return 0;
  // Expand every replacement before any text changes, then write from the end back.
  const texts = matches.map((match) => expandReplacement(match, replacement, query, options));
  let count = 0;
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    if (replaceMatch(root, matches[i], texts[i])) count += 1;
  }
  return count;
}
