import type { Plugin } from '@editora/core';
import { insertHtml, looksLikeMarkdown, markdownToHtml, textToHtml } from '@editora/paste-cleaner';
import { recordDomHistory } from '../../shared/historyHelpers';

/**
 * Markdown typing shortcuts: `## ` makes a heading, `- ` a list, `**bold**` bold text, and so on, as you type.
 *
 * Each shortcut is two undo steps: the typed characters, then the formatting. So Undo (or Backspace right after)
 * takes back only the formatting and leaves what you typed, the way Google Docs, Notion and CKEditor behave.
 *
 * Pasting Markdown works the same way: plain text that clearly is Markdown (a chat assistant's Copy button, a README)
 * comes in formatted, and Undo leaves the text as it was pasted.
 */

export type MarkdownShortcutRule =
  | 'heading'
  | 'bulletList'
  | 'orderedList'
  | 'checklist'
  | 'blockquote'
  | 'horizontalRule'
  | 'codeBlock'
  | 'bold'
  | 'italic'
  | 'inlineCode'
  | 'strikethrough'
  | 'paste'
  | 'typography';

export interface MarkdownShortcutsPluginOptions {
  /**
   * Turn single shortcuts off (`{ italic: false }`) or on. All are on except `typography` (`--` to an em dash,
   * `...` to an ellipsis, `(c)` to ©, `->` to an arrow), which changes text people may want as typed. `paste` is
   * pasting Markdown as formatted content.
   */
  rules?: Partial<Record<MarkdownShortcutRule, boolean>>;
  /** Heading levels `#` can make. Default 1 to 6. */
  headingLevels?: number[];
  /** Backspace right after a shortcut puts back what you typed. Default true. */
  undoWithBackspace?: boolean;
}

type ResolvedOptions = {
  rules: Record<MarkdownShortcutRule, boolean>;
  headingLevels: Set<number>;
  undoWithBackspace: boolean;
};

const DEFAULT_RULES: Record<MarkdownShortcutRule, boolean> = {
  heading: true,
  bulletList: true,
  orderedList: true,
  checklist: true,
  blockquote: true,
  horizontalRule: true,
  codeBlock: true,
  bold: true,
  italic: true,
  inlineCode: true,
  strikethrough: true,
  paste: true,
  typography: false,
};

const CONTENT_SELECTOR = '.rte-content, .editora-content';
const BLOCK_TAGS = new Set([
  'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'TD', 'TH', 'FIGCAPTION',
  'UL', 'OL', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'FIGURE',
]);
/** Blocks a block shortcut may turn into something else. */
const CONVERTIBLE = new Set(['P', 'DIV']);
const HEADINGS = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
const INVISIBLE = /[\u200B\u200C\u200D\u2060\uFEFF]/g;

// ---------------------------------------------------------------------------------------------------------------
// Which editors have the plugin. <editora-editor> passes itself to init; React passes nothing,
// so a React editor counts when any plugin instance without an element is alive.

type Instance = {
  /** The `<editora-editor>`s it was given to. */
  hosts: Set<HTMLElement>;
  /** How many editors use it without saying which they are. */
  unnamed: number;
  options: ResolvedOptions;
};

const scopedHosts = new Map<HTMLElement, ResolvedOptions>();
const unscoped = new Set<Instance>();
let listening = false;

function optionsFor(content: HTMLElement): ResolvedOptions | null {
  const host = content.closest('editora-editor') as HTMLElement | null;
  if (host) return scopedHosts.get(host) ?? null;
  let latest: ResolvedOptions | null = null;
  unscoped.forEach((instance) => {
    latest = instance.options;
  });
  return latest;
}

// ---------------------------------------------------------------------------------------------------------------
// Caret helpers

function caretIn(content: HTMLElement): { node: Text; offset: number } | null {
  const selection = content.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return null;
  let node = selection.anchorNode;
  let offset = selection.anchorOffset;
  if (!node || !content.contains(node)) return null;
  // A caret between nodes: use the text node just before it.
  if (node.nodeType === 1) {
    const before = offset > 0 ? node.childNodes[offset - 1] : null;
    if (before && before.nodeType === 3) {
      node = before;
      offset = (before as Text).data.length;
    } else {
      return null;
    }
  }
  if (node.nodeType !== 3) return null;
  return { node: node as Text, offset };
}

/** The caret as a count of characters from the start of `content`. */
function caretOffset(content: HTMLElement): number | null {
  const selection = content.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!content.contains(range.startContainer)) return null;
  const measure = content.ownerDocument.createRange();
  measure.setStart(content, 0);
  measure.setEnd(range.startContainer, range.startOffset);
  return measure.toString().length;
}

function placeCaret(node: Node, offset: number): void {
  const selection = node.ownerDocument?.getSelection();
  if (!selection) return;
  const range = node.ownerDocument!.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function placeCaretAtOffset(content: HTMLElement, target: number): void {
  const walker = content.ownerDocument.createTreeWalker(content, 4 /* SHOW_TEXT */);
  let seen = 0;
  let last: Text | null = null;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    last = node;
    if (seen + node.data.length >= target) {
      placeCaret(node, target - seen);
      return;
    }
    seen += node.data.length;
  }
  if (last) placeCaret(last, last.data.length);
  else placeCaret(content, 0);
}

/** First place to type in `element`: its first text node, or the element itself. */
function placeCaretAtStart(element: Element): void {
  const walker = element.ownerDocument.createTreeWalker(element, 4);
  const text = walker.nextNode();
  if (text) placeCaret(text, 0);
  else placeCaret(element, 0);
}

function blockOf(node: Node, content: HTMLElement): HTMLElement | null {
  let current: Node | null = node.parentNode;
  while (current && current !== content) {
    if (current.nodeType === 1 && BLOCK_TAGS.has((current as Element).tagName)) return current as HTMLElement;
    current = current.parentNode;
  }
  return null;
}

/** Text typed straight into the editor (no paragraph yet): wrap the line around `node` in one. */
function wrapBareLine(node: Node, content: HTMLElement): HTMLElement {
  let top: Node = node;
  while (top.parentNode && top.parentNode !== content) top = top.parentNode;
  const isBoundary = (candidate: Node | null) =>
    !candidate ||
    (candidate.nodeType === 1 && (BLOCK_TAGS.has((candidate as Element).tagName) || (candidate as Element).tagName === 'BR' || (candidate as Element).tagName === 'HR'));
  let first: Node = top;
  while (!isBoundary(first.previousSibling)) first = first.previousSibling!;
  const paragraph = content.ownerDocument.createElement('p');
  content.insertBefore(paragraph, first);
  let current: Node | null = first;
  while (current && !isBoundary(current)) {
    const next: Node | null = current.nextSibling;
    paragraph.appendChild(current);
    current = next;
  }
  if (current && current.nodeType === 1 && (current as Element).tagName === 'BR') current.parentNode?.removeChild(current);
  return paragraph;
}

function textBefore(block: Element, node: Text, offset: number): string {
  const range = block.ownerDocument.createRange();
  range.setStart(block, 0);
  range.setEnd(node, offset);
  return range.toString().replace(/ /g, ' ').replace(INVISIBLE, '');
}

function isInside(node: Node, selector: string, content: HTMLElement): boolean {
  const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
  const found = element?.closest(selector);
  return Boolean(found && content.contains(found));
}

function moveChildren(from: Element, to: Element): void {
  while (from.firstChild) {
    const child = from.firstChild;
    // Text the marker left empty goes, so an empty block is just its placeholder <br>, which typing replaces.
    if (child.nodeType === 3 && (child as Text).data === '') child.remove();
    else to.appendChild(child);
  }
  if (!to.firstChild || (to.textContent === '' && !to.querySelector('img,br,video,audio,iframe'))) {
    to.appendChild(to.ownerDocument.createElement('br'));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Applying a shortcut: the typed character first (one undo step, joined to the typing before it), then the change.

// ---------------------------------------------------------------------------------------------------------------
// The caret guard after inline formatting

const GUARD = '\u200B';
let guard: { node: Text; element: Element } | null = null;
/** True while this plugin dispatches its own input event, which must not release the guard it just set. */
let dispatching = false;

/** Takes the guard character out, keeping the caret on the same character. */
function releaseGuard(): void {
  const current = guard;
  guard = null;
  if (!current || !current.node.isConnected) return;
  const { node } = current;
  const index = node.data.indexOf(GUARD);
  if (index < 0) return;
  const selection = node.ownerDocument.getSelection();
  const inNode = Boolean(selection && selection.rangeCount > 0 && selection.anchorNode === node);
  const caret = inNode ? selection!.anchorOffset : -1;
  if (node.data.length === 1) {
    // Nothing typed yet: keep it while the caret is still there, drop it once the caret has gone.
    if (inNode) guard = current;
    else node.remove();
    return;
  }
  node.deleteData(index, 1);
  if (inNode) placeCaret(node, caret > index ? caret - 1 : caret);
}

function onInput(): void {
  if (guard && !dispatching) releaseGuard();
}

function onSelectionChange(): void {
  if (!guard) return;
  const selection = guard.node.ownerDocument.getSelection();
  if (!selection || selection.anchorNode !== guard.node) releaseGuard();
}

/** Backspace right after the guard: take the guard away first, so the key deletes a visible character. */
function backspaceOverGuard(content: HTMLElement): void {
  const current = guard;
  if (!current || !content.contains(current.node)) return;
  const selection = content.ownerDocument.getSelection();
  if (!selection?.isCollapsed || selection.anchorNode !== current.node) return;
  const index = current.node.data.indexOf(GUARD);
  if (index < 0 || selection.anchorOffset !== index + 1) return;
  guard = null;
  current.node.deleteData(index, 1);
  const walker = content.ownerDocument.createTreeWalker(current.element, 4);
  let last: Text | null = null;
  for (let text = walker.nextNode() as Text | null; text; text = walker.nextNode() as Text | null) last = text;
  if (current.node.data === '') current.node.remove();
  if (last) placeCaret(last, last.data.length);
}

type Applied = { content: HTMLElement; literalHTML: string; literalCaret: number; afterHTML: string; afterCaret: number };
let lastApplied: Applied | null = null;

function apply(content: HTMLElement, typed: string | null, at: { node: Text; offset: number } | null, change: () => void): void {
  const beforeHTML = content.innerHTML;
  if (typed !== null && at) {
    // A space at the end of the text, or next to another, is typed as a non-breaking one, as browsers do: a plain
    // one there would not show, and the space came back missing when Backspace restored what was typed.
    const data = at.node.data;
    const next = data.charAt(at.offset);
    const previous = data.charAt(at.offset - 1);
    const literal = typed === ' ' && (next === '' || next === ' ' || previous === ' ' || at.offset === 0) ? '\u00A0' : typed;
    at.node.insertData(at.offset, literal);
    placeCaret(at.node, at.offset + literal.length);
  }
  const literalHTML = content.innerHTML;
  const literalCaret = caretOffset(content) ?? 0;
  if (typed !== null) {
    recordDomHistoryWith(content, beforeHTML, literalHTML, { inputType: 'insertText', data: typed, selectionCollapsed: true });
  }

  if (guard) releaseGuard();
  change();
  // Let the editor see the change (onChange, its clean-up) before the step is recorded, so the step ends where
  // the editor really is.
  dispatching = true;
  try {
    content.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    dispatching = false;
  }
  const afterHTML = content.innerHTML;
  recordDomHistory(content, literalHTML, afterHTML);
  lastApplied = { content, literalHTML, literalCaret, afterHTML, afterCaret: caretOffset(content) ?? -1 };
}

function recordDomHistoryWith(
  content: HTMLElement,
  beforeHTML: string,
  afterHTML: string,
  options: { inputType: string; data: string | null; selectionCollapsed: boolean },
): void {
  if (beforeHTML === afterHTML || typeof window === 'undefined') return;
  const exec = (window as any).execEditorCommand;
  if (typeof exec === 'function') {
    try {
      exec('recordDomTransaction', content, beforeHTML, afterHTML, options);
      return;
    } catch {
      // fall back below
    }
  }
  recordDomHistory(content, beforeHTML, afterHTML);
}

// ---------------------------------------------------------------------------------------------------------------
// Block shortcuts: a marker at the start of a paragraph, then a space.

type BlockMatch = { run: (block: HTMLElement) => Element | null };

function matchBlockMarker(marker: string, block: HTMLElement, options: ResolvedOptions): BlockMatch | null {
  const { rules } = options;
  const tag = block.tagName;
  const convertible = CONVERTIBLE.has(tag);
  const doc = block.ownerDocument;

  const heading = /^(#{1,6})$/.exec(marker);
  if (heading && rules.heading && (convertible || HEADINGS.has(tag)) && !block.closest('li')) {
    const level = heading[1].length;
    if (!options.headingLevels.has(level)) return null;
    return {
      run: (target) => {
        const element = doc.createElement(`h${level}`);
        moveChildren(target, element);
        target.replaceWith(element);
        return element;
      },
    };
  }

  if (!convertible || block.closest('li, pre, td, th')) return null;

  if (/^[-*+]$/.test(marker) && rules.bulletList) return { run: (target) => toList(target, 'UL', null) };

  const numbered = /^(\d{1,9})[.)]$/.exec(marker);
  if (numbered && rules.orderedList) return { run: (target) => toList(target, 'OL', Number(numbered[1])) };

  const check = /^\[( |x|X)?\]$/.exec(marker);
  if (check && rules.checklist) return { run: (target) => toChecklist(target, check[1] === 'x' || check[1] === 'X') };

  if (marker === '>' && rules.blockquote) {
    return {
      run: (target) => {
        const paragraph = doc.createElement('p');
        moveChildren(target, paragraph);
        const previous = target.previousElementSibling;
        if (previous?.tagName === 'BLOCKQUOTE') {
          previous.appendChild(paragraph);
          target.remove();
        } else {
          const quote = doc.createElement('blockquote');
          quote.appendChild(paragraph);
          target.replaceWith(quote);
        }
        return paragraph;
      },
    };
  }
  return null;
}

function toList(block: HTMLElement, tag: 'UL' | 'OL', start: number | null): Element {
  const doc = block.ownerDocument;
  const item = doc.createElement('li');
  moveChildren(block, item);
  const previous = block.previousElementSibling;
  // Continue the list just above ("1." after a numbered list, "-" after a bulleted one) instead of starting another.
  if (previous && previous.tagName === tag && !previous.hasAttribute('data-type')) {
    previous.appendChild(item);
    block.remove();
    return item;
  }
  const list = doc.createElement(tag);
  if (tag === 'OL' && start !== null && start !== 1) list.setAttribute('start', String(start));
  list.appendChild(item);
  block.replaceWith(list);
  return item;
}

function toChecklist(block: HTMLElement, checked: boolean): Element {
  const doc = block.ownerDocument;
  const item = doc.createElement('li');
  item.setAttribute('data-type', 'checklist-item');
  item.setAttribute('data-checked', String(checked));
  const paragraph = doc.createElement('p');
  moveChildren(block, paragraph);
  item.appendChild(paragraph);
  const previous = block.previousElementSibling;
  if (previous && previous.tagName === 'UL' && previous.getAttribute('data-type') === 'checklist') {
    previous.appendChild(item);
    block.remove();
    return paragraph;
  }
  const list = doc.createElement('ul');
  list.setAttribute('data-type', 'checklist');
  list.appendChild(item);
  block.replaceWith(list);
  return paragraph;
}

/** Removes the marker typed before the caret at the start of `block`. */
function deleteMarker(block: HTMLElement, at: { node: Text; offset: number }): void {
  const range = block.ownerDocument.createRange();
  range.setStart(block, 0);
  range.setEnd(at.node, at.offset);
  range.deleteContents();
  // An inline wrapper the marker was typed into (`<b>##</b>`) may be left empty.
  block.querySelectorAll('b,strong,i,em,u,s,span,code').forEach((element) => {
    if (element.textContent === '' && !element.querySelector('img,br')) element.remove();
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Inline shortcuts: the closing delimiter completes `**bold**`, `*italic*`, `` `code` ``, `~~struck~~`.

type InlineRule = { rule: MarkdownShortcutRule; tag: string; pattern: RegExp };

// The opening delimiter starts the text or follows a space or opening punctuation (so snake_case and 2*3*4 stay as
// typed); the text inside does not start or end with a space or the delimiter itself.
const OPEN = '(?:^|(?<=[\\s([{"\'“‘]))';
const INLINE_RULES: InlineRule[] = [
  { rule: 'bold', tag: 'strong', pattern: new RegExp(`${OPEN}(\\*\\*)(?=[^\\s*])([^]*?[^\\s*])\\*\\*$`) },
  { rule: 'bold', tag: 'strong', pattern: new RegExp(`${OPEN}(__)(?=[^\\s_])([^]*?[^\\s_])__$`) },
  { rule: 'strikethrough', tag: 's', pattern: new RegExp(`${OPEN}(~~)(?=[^\\s~])([^]*?[^\\s~])~~$`) },
  { rule: 'italic', tag: 'em', pattern: new RegExp(`${OPEN}(\\*)(?=[^\\s*])([^*]*?[^\\s*])\\*$`) },
  { rule: 'italic', tag: 'em', pattern: new RegExp(`${OPEN}(_)(?=[^\\s_])([^_]*?[^\\s_])_$`) },
  { rule: 'inlineCode', tag: 'code', pattern: /(`)([^`]+)`$/ },
];
const INLINE_TRIGGERS = new Set(['*', '_', '~', '`']);

function matchInline(text: string, rules: ResolvedOptions['rules']): { tag: string; start: number; inner: string } | null {
  for (const candidate of INLINE_RULES) {
    if (!rules[candidate.rule]) continue;
    const found = candidate.pattern.exec(text);
    if (found) return { tag: candidate.tag, start: found.index, inner: found[2] };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------
// Typography (off by default)

const TYPOGRAPHY: Array<{ ends: RegExp; replace: (found: RegExpExecArray) => string }> = [
  { ends: /\(c\)$/i, replace: () => '©' },
  { ends: /\(r\)$/i, replace: () => '®' },
  { ends: /\(tm\)$/i, replace: () => '™' },
  { ends: /\.\.\.$/, replace: () => '…' },
  { ends: /->$/, replace: () => '→' },
  { ends: /<-$/, replace: () => '←' },
  // "--" becomes an em dash once the word after it starts: "a -- b".
  { ends: /(^|\s)--\s$/, replace: (found) => `${found[1]}— ` },
];

// ---------------------------------------------------------------------------------------------------------------
// Pasting Markdown

/** Cmd/Ctrl+Shift+V was pressed for this paste: the person asked for plain text. */
let plainPasteNext = false;

/** HTML a source puts on the clipboard next to the text that carries no formatting (VS Code, terminals, <textarea>s). */
function isPlainHtml(html: string): boolean {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?(?:html|body|meta|link)\b[^>]*>/gi, '');
  const tags = body.match(/<\s*([a-zA-Z][\w-]*)/g) ?? [];
  return tags.every((tag) => /^<\s*(div|span|br|p|pre|code|font)$/i.test(tag));
}

type Bookmark = { start: number[]; startOffset: number; end: number[]; endOffset: number };

function pathOf(node: Node, root: Node): number[] | null {
  const path: number[] = [];
  let current: Node | null = node;
  while (current && current !== root) {
    const parent: Node | null = current.parentNode;
    if (!parent) return null;
    path.unshift(Array.prototype.indexOf.call(parent.childNodes, current));
    current = parent;
  }
  return current === root ? path : null;
}

/**
 * The position a path pointed to. Re-parsed HTML drops empty text nodes, so where a node is gone the position is
 * where it was in its parent.
 */
function positionAtPath(root: Node, path: number[], offset: number): { node: Node; offset: number } {
  let current: Node = root;
  for (let depth = 0; depth < path.length; depth += 1) {
    const child = current.childNodes[path[depth]];
    if (!child) return { node: current, offset: Math.min(path[depth], current.childNodes.length) };
    current = child;
  }
  const length = current.nodeType === 3 ? (current as Text).data.length : current.childNodes.length;
  return { node: current, offset: Math.min(offset, length) };
}

function bookmarkSelection(content: HTMLElement): Bookmark | null {
  const selection = content.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const start = pathOf(range.startContainer, content);
  const end = pathOf(range.endContainer, content);
  if (!start || !end) return null;
  return { start, startOffset: range.startOffset, end, endOffset: range.endOffset };
}

function restoreBookmark(content: HTMLElement, bookmark: Bookmark): boolean {
  const selection = content.ownerDocument.getSelection();
  if (!selection) return false;
  const start = positionAtPath(content, bookmark.start, bookmark.startOffset);
  const end = positionAtPath(content, bookmark.end, bookmark.endOffset);
  const range = content.ownerDocument.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

function insertQuietly(content: HTMLElement, html: string): void {
  dispatching = true;
  try {
    insertHtml(content, html, 'range');
  } finally {
    dispatching = false;
  }
}

function onPaste(event: Event): void {
  const paste = event as ClipboardEvent;
  const plain = plainPasteNext;
  plainPasteNext = false;
  if (paste.defaultPrevented || !paste.clipboardData) return;
  const target = paste.target as HTMLElement | null;
  const content = target?.closest?.(CONTENT_SELECTOR) as HTMLElement | null;
  if (!content || content.getAttribute('contenteditable') !== 'true') return;
  const options = optionsFor(content);
  if (!options?.rules.paste || plain) return;

  const text = (paste.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n');
  const html = paste.clipboardData.getData('text/html') || '';
  if (!text.trim() || !looksLikeMarkdown(text.replace(/\u00A0/g, ' '))) return;
  // Formatted HTML on the clipboard is what the person copied: the editor's own paste keeps it.
  if (html && !isPlainHtml(html)) return;

  const selection = content.ownerDocument.getSelection();
  const anchor = selection && selection.rangeCount > 0 ? selection.getRangeAt(0).startContainer : null;
  if (!anchor || !content.contains(anchor) || isInside(anchor, 'pre, code, [contenteditable="false"]', content)) return;
  const bookmark = bookmarkSelection(content);
  if (!bookmark) return;

  event.preventDefault();
  event.stopImmediatePropagation();
  if (guard) releaseGuard();
  lastApplied = null;

  // Two undo steps, like a typed shortcut: the text as pasted, then the formatting.
  const beforeHTML = content.innerHTML;
  insertQuietly(content, textToHtml(text, { markdown: false, linkify: false }).html);
  const literalHTML = content.innerHTML;
  recordDomHistoryWith(content, beforeHTML, literalHTML, { inputType: 'insertFromPaste', data: null, selectionCollapsed: true });

  content.innerHTML = beforeHTML;
  if (!restoreBookmark(content, bookmark)) {
    content.innerHTML = literalHTML;
    return;
  }
  insertQuietly(content, markdownToHtml(text, { taskList: 'checklist' }));
  recordDomHistory(content, literalHTML, content.innerHTML);
}

// ---------------------------------------------------------------------------------------------------------------
// The listeners. They run in the capture phase on the document, before the editor's own: a shortcut takes the key
// (the editor never sees it), so the editor does not also record it as typing.

function onBeforeInput(event: Event): void {
  const input = event as InputEvent;
  if (input.isComposing || input.defaultPrevented) return;
  const target = input.target as HTMLElement | null;
  const content = target?.closest?.(CONTENT_SELECTOR) as HTMLElement | null;
  if (!content || content.getAttribute('contenteditable') !== 'true') return;
  const options = optionsFor(content);
  if (!options) return;

  const handled =
    input.inputType === 'insertText' && typeof input.data === 'string' && input.data.length === 1
      ? handleTyped(content, input.data, options)
      : input.inputType === 'insertParagraph'
        ? handleEnter(content, options)
        : input.inputType === 'deleteContentBackward'
          ? handleBackspace(content, options) || (backspaceOverGuard(content), false)
          : false;

  if (handled) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}

/**
 * Backspace straight after a shortcut, from the key itself. WebKit sends no beforeinput for Backspace in an empty
 * block at the start of the editor (it just removes the block), so the restore has to run on keydown as well;
 * beforeinput still covers on-screen keyboards, which report no key.
 */
function onKeyDown(event: KeyboardEvent): void {
  if (event.key.toLowerCase() === 'v' && (event.metaKey || event.ctrlKey)) {
    plainPasteNext = event.shiftKey;
    return;
  }
  if (event.key !== 'Backspace' || event.isComposing || event.defaultPrevented) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target as HTMLElement | null;
  const content = target?.closest?.(CONTENT_SELECTOR) as HTMLElement | null;
  if (!content || content.getAttribute('contenteditable') !== 'true') return;
  const options = optionsFor(content);
  if (!options) return;
  if (handleBackspace(content, options)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  backspaceOverGuard(content);
}

function handleTyped(content: HTMLElement, typed: string, options: ResolvedOptions): boolean {
  const at = caretIn(content);
  if (!at) return false;
  if (isInside(at.node, 'pre, code, [contenteditable="false"]', content)) return false;
  lastApplied = null;

  const typedChar = typed === ' ' ? ' ' : typed;
  const block = blockOf(at.node, content);

  // Block shortcut: the whole text before the caret is a marker, and the key is a space.
  if (typedChar === ' ') {
    const marker = block ? textBefore(block, at.node, at.offset) : at.node.data.slice(0, at.offset).replace(INVISIBLE, '');
    if (/^(#{1,6}|[-*+]|\d{1,9}[.)]|\[[ xX]?\]|>|```[\w-]*)$/.test(marker)) {
      if (marker.startsWith('```')) {
        if (options.rules.codeBlock && openCodeBlockDialog(content, block, at)) return true;
        return false;
      }
      const target = block ?? null;
      const match = target ? matchBlockMarker(marker, target, options) : matchBlockMarker(marker, content.ownerDocument.createElement('p'), options);
      if (match) {
        apply(content, typed, at, () => {
          const blockNow = block ?? wrapBareLine(at.node, content);
          deleteMarker(blockNow, { node: at.node, offset: at.offset + typed.length });
          const result = match.run(blockNow);
          if (result) placeCaretAtStart(result);
        });
        return true;
      }
    }
  }

  // Inline shortcut: the key closes a delimited run in this text node.
  const before = at.node.data.slice(0, at.offset);
  if (INLINE_TRIGGERS.has(typedChar)) {
    const text = (before + typedChar).replace(/ /g, ' ');
    const found = matchInline(text, options.rules);
    if (found && !isInside(at.node, found.tag === 'code' ? 'code' : found.tag === 'strong' ? 'strong, b' : found.tag === 'em' ? 'em, i' : 's, strike, del', content)) {
      apply(content, typed, at, () => {
        const node = at.node;
        const rest = node.data.slice(at.offset + typed.length);
        node.data = before.slice(0, found.start);
        const doc = content.ownerDocument;
        const element = doc.createElement(found.tag);
        element.textContent = found.inner;
        // Chrome moves a caret at the edge of formatted text into it, so what you typed next came out bold. An
        // invisible character after the element holds the caret outside; it goes as soon as you type or move on.
        const after = doc.createTextNode(GUARD + rest);
        node.after(element, after);
        placeCaret(after, 1);
        guard = { node: after, element };
      });
      return true;
    }
  }

  if (options.rules.typography) {
    const text = before + typedChar;
    for (const rule of TYPOGRAPHY) {
      const found = rule.ends.exec(text);
      if (!found) continue;
      apply(content, typed, at, () => {
        const node = at.node;
        const rest = node.data.slice(at.offset + typed.length);
        const head = text.slice(0, found.index) + rule.replace(found);
        node.data = head + rest;
        placeCaret(node, head.length);
      });
      return true;
    }
  }
  return false;
}

/** ``` then space or Enter: the code sample plugin's dialog, when this editor has it. */
function openCodeBlockDialog(content: HTMLElement, block: HTMLElement | null, at: { node: Text; offset: number }): boolean {
  const root = content.closest('[data-editora-editor], editora-editor') ?? content.parentElement;
  if (!root?.querySelector('[data-command="insertCodeBlock"]')) return false;
  apply(content, null, null, () => {
    const target = block ?? wrapBareLine(at.node, content);
    deleteMarker(target, at);
    if (!target.firstChild) target.appendChild(content.ownerDocument.createElement('br'));
    placeCaretAtStart(target);
  });
  const exec = (window as any).execEditorCommand ?? (window as any).executeEditorCommand;
  if (typeof exec === 'function') {
    (window as any).__editoraCommandEditorRoot = root;
    exec('insertCodeBlock');
  }
  return true;
}

function handleEnter(content: HTMLElement, options: ResolvedOptions): boolean {
  const at = caretIn(content);
  if (!at) return false;
  if (isInside(at.node, 'pre, code, li, [contenteditable="false"]', content)) return false;
  lastApplied = null;
  const block = blockOf(at.node, content);
  if (block && !CONVERTIBLE.has(block.tagName)) return false;
  const whole = (block ?? at.node).textContent?.replace(/ /g, ' ').replace(INVISIBLE, '').trim() ?? '';
  const beforeCaret = block ? textBefore(block, at.node, at.offset).trim() : at.node.data.slice(0, at.offset).trim();
  if (whole !== beforeCaret) return false;

  if (/^```[\w-]*$/.test(whole) && options.rules.codeBlock) return openCodeBlockDialog(content, block, at);

  if (/^(-{3,}|\*{3,}|_{3,})$/.test(whole) && options.rules.horizontalRule) {
    apply(content, null, null, () => {
      const target = block ?? wrapBareLine(at.node, content);
      const doc = content.ownerDocument;
      const rule = doc.createElement('hr');
      const next = doc.createElement('p');
      next.appendChild(doc.createElement('br'));
      target.replaceWith(rule, next);
      placeCaret(next, 0);
    });
    return true;
  }
  return false;
}

function handleBackspace(content: HTMLElement, options: ResolvedOptions): boolean {
  const applied = lastApplied;
  lastApplied = null;
  if (!options.undoWithBackspace || !applied || applied.content !== content) return false;
  const selection = content.ownerDocument.getSelection();
  if (!selection?.isCollapsed) return false;
  if (content.innerHTML !== applied.afterHTML || caretOffset(content) !== applied.afterCaret) return false;

  const before = content.innerHTML;
  guard = null;
  content.innerHTML = applied.literalHTML;
  placeCaretAtOffset(content, applied.literalCaret);
  dispatching = true;
  try {
    content.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    dispatching = false;
  }
  recordDomHistory(content, before, content.innerHTML);
  return true;
}

function startListening(): void {
  if (listening || typeof document === 'undefined') return;
  document.addEventListener('beforeinput', onBeforeInput, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('paste', onPaste, true);
  document.addEventListener('input', onInput, true);
  document.addEventListener('selectionchange', onSelectionChange);
  listening = true;
}

function stopListening(): void {
  if (!listening || scopedHosts.size > 0 || unscoped.size > 0) return;
  document.removeEventListener('beforeinput', onBeforeInput, true);
  document.removeEventListener('keydown', onKeyDown, true);
  document.removeEventListener('paste', onPaste, true);
  document.removeEventListener('input', onInput, true);
  document.removeEventListener('selectionchange', onSelectionChange);
  releaseGuard();
  listening = false;
  lastApplied = null;
}

function resolveOptions(options: MarkdownShortcutsPluginOptions): ResolvedOptions {
  return {
    rules: { ...DEFAULT_RULES, ...(options.rules ?? {}) },
    headingLevels: new Set(options.headingLevels ?? [1, 2, 3, 4, 5, 6]),
    undoWithBackspace: options.undoWithBackspace !== false,
  };
}

export const MarkdownShortcutsPlugin = (options: MarkdownShortcutsPluginOptions = {}): Plugin => {
  const instance: Instance = { hosts: new Set(), unnamed: 0, options: resolveOptions(options) };

  return {
    name: 'markdownShortcuts',

    // <editora-editor> calls init with itself (and, before core 1.10, once more without); React calls it without an
    // element.
    init: (context?: unknown) => {
      if (typeof document === 'undefined') return;
      const element = (context as { editorElement?: unknown } | undefined)?.editorElement;
      if (element instanceof HTMLElement && element.tagName === 'EDITORA-EDITOR') {
        instance.hosts.add(element);
        scopedHosts.set(element, instance.options);
      } else if (instance.hosts.size === 0) {
        instance.unnamed += 1;
        unscoped.add(instance);
      }
      startListening();
    },

    destroy: (context?: unknown) => {
      const element = (context as { editorElement?: unknown } | undefined)?.editorElement;
      const named = element instanceof HTMLElement;
      const hosts = named ? [element].filter((host) => instance.hosts.has(host)) : Array.from(instance.hosts);
      hosts.forEach((host) => {
        instance.hosts.delete(host);
        if (scopedHosts.get(host) === instance.options) scopedHosts.delete(host);
      });
      if (!named) instance.unnamed = 0;
      else if (hosts.length === 0) instance.unnamed = Math.max(0, instance.unnamed - 1);
      if (instance.unnamed === 0) unscoped.delete(instance);
      stopListening();
    },
  };
};
