import type { CommentMark, FromPage, ToPage } from '../src/protocol';
import { report, untracked } from './commands';
import { mediaRootOf } from '../../plugins/media-manager/src/model/figure';
import { FILE, kindOf } from './media';
import { MENTION } from './mentions';
import { firstElement } from './state';
import { asTyping } from './typing';

/** The web editor's: text that is commented on. Text in several paragraphs has one in each, with the same comment id. */
export const ANCHOR = '.rte-comment-anchor';
const RESOLVED = 'rte-comment-anchor-resolved';
const INLINE = /^(SPAN|A|B|STRONG|I|EM|U|S|STRIKE|DEL|INS|MARK|FONT|SUB|SUP|SMALL|CODE)$/;
const LINE = 'p, h1, h2, h3, h4, h5, h6, li, pre, blockquote, td, th, figcaption';
const PENDING = 'editora-comment-pending';
const MEDIA = 'img, video, audio, iframe';

type Known = Extract<ToPage, { type: 'comments' }>;

const isBlank = (text: string | null) => !text?.replace(/[\s\u200B\uFEFF]/g, '');
const holdsNothing = (node: Element) => isBlank(node.textContent) && !node.querySelector(MEDIA);
const lineOf = (node: Node) => (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest(LINE) ?? null;

function textsIn(node: Node): Text[] {
  const walker = node.ownerDocument!.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  return texts;
}

/** The text in the range. Where it begins or ends in the middle of a text, that is cut in two when `cut` is set. */
function selectedTexts(range: Range, cut: boolean): Array<{ node: Text; text: string }> {
  const { startContainer, startOffset, endContainer, endOffset } = range;
  const selected: Array<{ node: Text; text: string }> = [];
  for (const text of textsIn(range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode! : range.commonAncestorContainer)) {
    if (!range.intersectsNode(text)) continue;
    const from = text === startContainer ? startOffset : 0;
    const to = text === endContainer ? endOffset : text.length;
    if (from < to) selected.push({ node: text, text: text.data.slice(from, to) });
  }
  if (!cut) return selected;
  return selected.map(({ node, text }) => {
    const whole = node.length;
    let part = node;
    const from = node === startContainer ? startOffset : 0;
    if (from + text.length < whole) node.splitText(from + text.length);
    if (from) part = node.splitText(from);
    return { node: part, text };
  });
}

/** What is selected, as a line of text. */
function quoteOf(range: Range): string {
  let line: Element | null = null;
  let quote = '';
  for (const { node, text } of selectedTexts(range, false)) {
    const own = lineOf(node);
    if (quote && own !== line) quote += ' ';
    line = own;
    quote += text;
  }
  return quote.replace(/[\u200B\uFEFF]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * Puts the text of the range in elements from `make`: one where it can be, more where that would cut a paragraph, a
 * suggestion or a link in two. A mention goes in whole.
 */
export function wrapText(range: Range, make: (index: number) => HTMLElement): HTMLElement[] {
  const root = range.commonAncestorContainer.nodeType === 3 ? range.commonAncestorContainer.parentNode! : range.commonAncestorContainer;
  const top = (root as Element).closest?.(MENTION)?.parentNode ?? root;
  const selected = new Set<Node>(selectedTexts(range, true).map(({ node }) => node));
  const holdsSome = (node: Node) => selected.has(node) || textsIn(node).some((text) => selected.has(text));
  const isWhole = (node: Node): boolean => {
    if (node.nodeType === 3) return selected.has(node) || !(node as Text).length;
    if (!INLINE.test((node as Element).tagName)) return false;
    if ((node as Element).matches(MENTION)) return holdsSome(node);
    return holdsSome(node) && [...node.childNodes].every(isWhole);
  };
  const made: HTMLElement[] = [];
  const visit = (parent: Node) => {
    let run: Node[] = [];
    const flush = () => {
      if (!run.every((node) => isBlank(node.textContent))) {
        const element = make(made.length);
        parent.insertBefore(element, run[0]);
        element.append(...run);
        made.push(element);
      }
      run = [];
    };
    for (const child of [...parent.childNodes]) {
      if (isWhole(child)) run.push(child);
      else {
        flush();
        if (child.nodeType === 1 && holdsSome(child)) visit(child);
      }
    }
    flush();
  };
  visit(top);
  return made;
}

/** Undo of a comment changes no text, and the history then finds no place for the caret: it stays where it was. */
export function keepCaret(content: HTMLElement, change: () => void): void {
  const selection = document.getSelection();
  const caret = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const line = caret && content.contains(caret.startContainer) ? lineOf(caret.startContainer) : null;
  const number = line ? [...content.querySelectorAll(LINE)].indexOf(line) : -1;
  if (number < 0) {
    change();
    return;
  }
  const before = document.createRange();
  before.setStart(line!, 0);
  before.setEnd(caret!.startContainer, caret!.startOffset);
  let offset = before.toString().length;
  const lines = () => [...content.querySelectorAll(LINE)].map((element) => element.tagName + element.textContent).join('\n');
  const text = lines();
  change();
  if (lines() !== text) return;
  const same = content.querySelectorAll(LINE)[number];
  const place = textsIn(same).find((node) => offset <= node.length || ((offset -= node.length), false));
  if (place) selection!.collapse(place, offset);
}

/**
 * The place right behind `element`, in a text where there is one: a letter typed between two nodes of a suggestion is
 * added at the end of that suggestion instead.
 */
function placeAfter(element: HTMLElement): [Node, number] {
  const next = element.nextSibling;
  if (next?.nodeType === 3) return [next, 0];
  // Otherwise the end of the comment itself: what is typed there is taken out of it. Not in a mention, which is one piece.
  const last = textsIn(element).pop();
  if (last && !last.parentElement!.closest(MENTION)) return [last, last.length];
  return [element.parentNode!, [...element.parentNode!.childNodes].indexOf(element) + 1];
}

/** Track changes puts the caret back between two nodes after a report. In the text beside it, for the same reason as above. */
function caretIntoText(content: HTMLElement): void {
  const selection = document.getSelection();
  const node = selection?.isCollapsed ? selection.focusNode : null;
  if (node?.nodeType !== 1 || !content.contains(node)) return;
  const [before, next] = [node.childNodes[selection!.focusOffset - 1], node.childNodes[selection!.focusOffset]];
  if (before?.nodeType === 3) selection!.collapse(before, (before as Text).length);
  else if (next?.nodeType === 3) selection!.collapse(next, 0);
}

/** The comments that are on `element` and nothing else, as one piece with it. */
export function commentAround(element: HTMLElement): HTMLElement {
  let whole = element;
  for (let next = whole.parentElement; next?.matches(ANCHOR) && [...next.childNodes].every((node) => node === whole || isBlank(node.textContent)); next = next.parentElement) whole = next;
  return whole;
}

/** The picture, video, recording or file a comment is on. */
function objectIn(anchor: Element): HTMLElement | null {
  const media = anchor.querySelector<HTMLElement>(MEDIA);
  if (media) return isBlank(anchor.textContent) ? media : null;
  const file = anchor.querySelector<HTMLElement>(FILE);
  return file && file.textContent === anchor.textContent ? file : null;
}

/** What the app shows of it: what it is called, or what its caption says. */
function nameOf(element: HTMLElement): string {
  const label = element.getAttribute('alt') || element.getAttribute('aria-label') || element.getAttribute(element.localName === 'iframe' ? 'title' : 'data-name');
  return (label || element.closest('figure')?.querySelector('figcaption')?.textContent || element.textContent || '').replace(/\s+/g, ' ').trim();
}

const unwrap = (element: Element) => element.replaceWith(...element.childNodes);

/** The comments as the document knows them: where they are, and which are resolved. What they say is with the app. */
export class Comments {
  /** The comments the app has, and the id of the highlight of each. */
  private known = new Map<string, string | undefined>();
  private seq = -1;
  private sent = '';
  /** Which document this is, as the app counts them. */
  private number = 0;
  /** What a comment is being written on. The selection itself goes when the native field has the focus. */
  private pending: Range | HTMLElement | null = null;
  private quote = '';
  /** The native field is about to take the keyboard over. What is typed until then would take the place of the text. */
  private opening: ReturnType<typeof setTimeout> | undefined;
  private active: string | null = null;
  private looks = document.createElement('style');
  /** Comments that end at the caret, and how long they were: what is typed there is not part of them. */
  private ending = new Map<HTMLElement, number>();
  private replacing = false;

  constructor(
    private content: HTMLElement,
    private post: (message: FromPage) => void,
  ) {
    document.head.append(this.looks);
  }

  private get anchors(): HTMLElement[] {
    return [...this.content.querySelectorAll<HTMLElement>(ANCHOR)];
  }

  private idOf(anchor: Element): string | null {
    const id = anchor.getAttribute('data-comment-id');
    if (id && this.known.has(id)) return id;
    if (anchor.id) for (const [comment, anchorId] of this.known) if (anchorId === anchor.id) return comment;
    return null;
  }

  private partsOf(id: string): HTMLElement[] {
    return this.anchors.filter((anchor) => this.idOf(anchor) === id);
  }

  /** The innermost comment around `node`. */
  at(node: Node | null | undefined): string | null {
    let anchor = (node?.nodeType === 1 ? (node as Element) : node?.parentElement)?.closest(ANCHOR);
    for (; anchor && this.content.contains(anchor); anchor = anchor.parentElement?.closest(ANCHOR)) {
      const id = this.idOf(anchor);
      if (id) return id;
    }
    return null;
  }

  /** The comment a caret or selection is in. An iPhone puts the caret beside the word that is tapped: beside a comment counts too. */
  atRange(range: Range | null | undefined): string | null {
    if (!range) return null;
    const inside = this.at(firstElement(range));
    const { startContainer: node, startOffset: offset } = range;
    const line = inside || !range.collapsed ? null : lineOf(node);
    if (!line) return inside;
    const touching = [...line.querySelectorAll(ANCHOR)].find((anchor) => {
      if (!this.idOf(anchor)) return false;
      const between = document.createRange();
      between.selectNode(anchor);
      const side = between.comparePoint(node, offset);
      if (side < 0) between.setEnd(between.startContainer, between.startOffset);
      else between.setStart(between.endContainer, between.endOffset);
      if (side < 0) between.setStart(node, offset);
      else between.setEnd(node, offset);
      return !between.toString().replace(/[\u200B\uFEFF]/g, '');
    });
    return touching ? this.idOf(touching) : null;
  }

  /** What the app has. Those in `set` it has changed: the document has to follow. */
  update({ seq, known, set, record }: Known): void {
    this.seq = seq;
    this.known = new Map(known.map(({ id, anchorId }) => [id, anchorId]));
    const before = this.content.innerHTML;
    let onObject = false;
    set.forEach(({ id, resolved, removed }) => {
      this.partsOf(id).forEach((anchor) => {
        onObject ||= !!objectIn(anchor);
        if (removed) unwrap(anchor);
        else if (anchor.classList.contains(RESOLVED) !== resolved) anchor.classList.toggle(RESOLVED, resolved);
      });
    });
    this.look();
    if (record && this.content.innerHTML !== before) {
      if (onObject) untracked(this.content, () => report(this.content, before));
      else report(this.content, before);
    } else this.tell();
  }

  /** Which comments the document holds, in its order, when that has changed. */
  tell(): void {
    if (this.seq < 0) return;
    const marks = new Map<string, CommentMark>();
    this.anchors.forEach((anchor) => {
      const id = this.idOf(anchor);
      if (!id || marks.has(id)) return;
      const object = objectIn(anchor);
      marks.set(id, { id, resolved: anchor.classList.contains(RESOLVED), ...(object && { object: kindOf(object) }) });
    });
    const message: FromPage = { type: 'comments', document: this.number, seq: this.seq, marks: [...marks.values()] };
    const json = JSON.stringify(message);
    if (json === this.sent) return;
    this.sent = json;
    this.post(message);
  }

  /** What a comment is being written on, for when others change the text around it. */
  get range(): Range | null {
    return this.pending instanceof HTMLElement ? null : this.pending;
  }

  /** Another document: nothing of the one before holds any more. */
  loaded(document: number): void {
    this.number = document;
    this.keep(null);
    this.ending.clear();
  }

  /** Remembers what is selected, for the comment about to be written. */
  start(range: Range | null): void {
    const quote = range && !range.collapsed ? quoteOf(range) : '';
    this.keep(quote ? range!.cloneRange() : null);
    this.quote = quote;
    if (quote) {
      // Where the app opens no field, typing goes on.
      this.opening = setTimeout(this.opened, 1000);
      this.content.addEventListener('blur', this.opened, { once: true });
      this.post({ type: 'commentStarted', quote });
    }
    else this.post({ type: 'commentPressed', id: this.atRange(range) });
  }

  /** The same, for a picture or something else that is selected. One that has a comment opens it. */
  startOn(element: HTMLElement): void {
    const id = this.at(element);
    if (id && !this.partsOf(id)[0].classList.contains(RESOLVED)) {
      this.post({ type: 'commentPressed', id });
      return;
    }
    this.keep(element);
    this.post({ type: 'commentStarted', quote: nameOf(element), object: kindOf(element) });
  }

  cancel(): void {
    this.keep(null);
  }

  private opened = (): void => {
    clearTimeout(this.opening);
    this.opening = undefined;
  };

  /** True from pressing the button to the field being there. */
  get isOpening(): boolean {
    return this.opening !== undefined;
  }

  /** Whether what the comment is being written on is still there as it was. A range moves to other text when its own goes. */
  private checkPending(): void {
    if (this.pending instanceof HTMLElement) {
      if (!this.content.contains(this.pending)) this.keep(null);
    } else if (this.pending && (!this.content.contains(this.pending.commonAncestorContainer) || quoteOf(this.pending) !== this.quote)) this.keep(null);
  }

  /** Puts the comment on what was remembered. Returns where the caret belongs, or null when it stays or the text is gone. */
  add(id: string, anchorId: string): Range | null {
    this.checkPending();
    const { pending } = this;
    this.keep(null);
    const before = this.content.innerHTML;
    const make = (index: number) => {
      const anchor = document.createElement('span');
      // One of them has it, however many there are.
      if (!index) anchor.id = anchorId;
      anchor.className = 'rte-comment-anchor';
      anchor.setAttribute('data-comment-id', id);
      anchor.title = 'Commented text';
      return anchor;
    };
    let parts: HTMLElement[] = [];
    if (pending instanceof HTMLElement) {
      // Inside its figure, around its link: the figure is the picture's place, and stays when the comment goes.
      const whole = pending.matches(FILE) ? pending : mediaRootOf(pending as HTMLImageElement);
      parts = [make(0)];
      whole.replaceWith(parts[0]);
      parts[0].append(whole);
    } else if (pending) parts = wrapText(pending, make);
    if (!parts.length) {
      this.post({ type: 'commentAdded', id, placed: false });
      return null;
    }
    this.known.set(id, anchorId);
    this.look();
    this.post({ type: 'commentAdded', id, placed: true });
    if (pending instanceof HTMLElement) {
      // Track changes takes a video in a comment for a changed one.
      untracked(this.content, () => report(this.content, before));
      return null;
    }
    const after = document.createRange();
    after.setStart(...placeAfter(parts[parts.length - 1]));
    report(this.content, before);
    return after;
  }

  /** Lights up a comment's text and brings it into view, or none. */
  show(id: string | null): void {
    this.active = id;
    this.look();
    this.reveal();
  }

  /** The text being commented on stays in sight when the keyboard or the comments take their room. Returns whether there is one. */
  reveal(): boolean {
    const target = this.active ? this.partsOf(this.active)[0] : this.pending;
    const rect = target?.getBoundingClientRect();
    if (!rect || !rect.height) return !!target;
    const bottom = window.visualViewport?.height ?? window.innerHeight;
    // Of text longer than there is room for, the beginning.
    if (rect.top < 12 || rect.bottom > bottom - 12) window.scrollBy(0, rect.top - Math.max(12, Math.min(80, (bottom - rect.height) / 2)));
    return true;
  }

  /** Before something is typed. While a word is being composed, the selection is that word. */
  typingStarts(composing: boolean): void {
    const selection = document.getSelection();
    if (!selection?.rangeCount) return;
    // What takes the place of a part of the comment is a part of it too.
    if (!selection.isCollapsed && !composing) this.replacing = true;
    if (this.replacing) return;
    const caret = selection.getRangeAt(0).cloneRange();
    caret.collapse(false);
    const line = lineOf(caret.startContainer);
    if (!line || !this.content.contains(line)) return;
    line.querySelectorAll<HTMLElement>(ANCHOR).forEach((anchor) => {
      const rest = document.createRange();
      rest.selectNodeContents(anchor);
      const end = rest.cloneRange();
      end.collapse(false);
      // From the caret to the end of the comment, or the other way round: nothing to see between them.
      if (end.compareBoundaryPoints(Range.START_TO_START, caret) >= 0) rest.setStart(caret.startContainer, caret.startOffset);
      else {
        rest.setStart(end.startContainer, end.startOffset);
        rest.setEnd(caret.startContainer, caret.startOffset);
      }
      // One that is there already is still to be settled: a phone's keyboard begins the next word before that.
      if (!this.ending.has(anchor) && !rest.toString().replace(/[\u200B\uFEFF]/g, '')) this.ending.set(anchor, anchor.textContent!.length);
    });
  }

  /** The typed text is in the document. What Enter or typing behind a comment added to it is taken out again. */
  settle(): void {
    const { content } = this;
    this.replacing = false;
    this.checkPending();
    if (!this.anchors.length) {
      this.ending.clear();
      return;
    }
    const before = content.innerHTML;
    const selection = document.getSelection();
    const caret = selection?.rangeCount ? selection.getRangeAt(0) : null;
    let place: [Node, number] | null = caret?.collapsed ? [caret.startContainer, caret.startOffset] : null;
    let changed = false;
    // The outer one last: what comes out of the inner one is then at its end.
    [...this.ending].reverse().forEach(([anchor, length]) => {
      if (!anchor.isConnected || anchor.textContent!.length <= length) return;
      let at = 0;
      for (const text of textsIn(anchor)) {
        if (at + text.length <= length) {
          at += text.length;
          continue;
        }
        const added = document.createRange();
        if (at < length) {
          const rest = text.splitText(length - at);
          if (place?.[0] === text && place[1] > text.length) place = [rest, place[1] - text.length];
          added.setStartBefore(rest);
        } else {
          let first: Node = text;
          while (first.parentNode !== anchor && !first.previousSibling) first = first.parentNode!;
          added.setStartBefore(first);
        }
        added.setEnd(anchor, anchor.childNodes.length);
        // The nodes themselves where it can be: the caret is in one of them.
        if (added.startContainer === anchor) {
          const nodes = [...anchor.childNodes].slice(added.startOffset);
          if (place?.[0] === anchor) place = [anchor.parentNode!, [...anchor.parentNode!.childNodes].indexOf(anchor) + 1 + nodes.length];
          anchor.after(...nodes);
        } else {
          const nodes = added.extractContents();
          const end = textsIn(nodes).pop();
          place = end ? [end, end.length] : null;
          anchor.after(nodes);
        }
        changed = true;
        break;
      }
    });
    this.ending.clear();
    const ids = new Set<string>();
    this.anchors.forEach((anchor) => {
      if (holdsNothing(anchor)) {
        if (place && anchor.contains(place[0]) && place[0] === anchor) place = [anchor.parentNode!, [...anchor.parentNode!.childNodes].indexOf(anchor) + place[1]];
        unwrap(anchor);
        changed = true;
      } else if (anchor.id && ids.has(anchor.id)) {
        // Enter in the middle of a comment gives both halves the same id.
        anchor.removeAttribute('id');
        changed = true;
      } else if (anchor.id) ids.add(anchor.id);
    });
    if (!changed) return;
    if (place?.[0].isConnected) selection!.collapse(place[0], Math.min(place[1], place[0].nodeType === 3 ? (place[0] as Text).length : place[0].childNodes.length));
    asTyping(() => report(content, before));
    if (place) caretIntoText(content);
  }

  /** Whether copied text still has to bring its comment: not while that is in the document, on the text it was copied from. */
  isMissing(anchor: Element): boolean {
    const id = this.idOf(anchor);
    return !!id && !this.partsOf(id).length;
  }

  private keep(pending: Range | HTMLElement | null): void {
    this.opened();
    this.pending = pending;
    // Of a picture, the frame around it says so.
    const range = pending instanceof HTMLElement ? null : pending;
    // iOS before 17.2 has none of this: there the text is only quoted.
    const { highlights } = CSS as unknown as { highlights?: Map<string, unknown> };
    const Highlight = (window as unknown as { Highlight?: new (range: Range) => unknown }).Highlight;
    if (!highlights || !Highlight) return;
    if (range) highlights.set(PENDING, new Highlight(range));
    else highlights.delete(PENDING);
  }

  /** A rule of the page and not a change of the document: a highlight whose comment the app does not have looks like other text. */
  private look(): void {
    const selector = (id: string) => {
      const anchorId = this.known.get(id);
      return `[data-comment-id="${CSS.escape(id)}"]${anchorId ? `, [id="${CSS.escape(anchorId)}"]` : ''}`;
    };
    const ids = [...this.known.keys()];
    // Not a background color: the browser gives that to what is typed after all of the text was deleted.
    const paint = (color: string) => `background: linear-gradient(${color}, ${color});`;
    const looks = `${paint('rgba(250, 204, 21, 0.34)')} border-bottom: 2px solid rgba(217, 119, 6, 0.75); border-radius: 2px;`;
    this.looks.textContent = ids.length
      ? `.editora-content ${ANCHOR}:is(${ids.map(selector).join(', ')}) { ${looks} }
.editora-content ${ANCHOR}.${RESOLVED}:is(${ids.map(selector).join(', ')}) { background: none; border-bottom: 1px dashed rgba(100, 116, 139, 0.6); }
.editora-content figure ${ANCHOR}:is(${ids.map(selector).join(', ')}):not(figcaption *) { background: none; border: 0; outline: 3px solid rgba(217, 119, 6, 0.75); }
.editora-content figure ${ANCHOR}.${RESOLVED}:is(${ids.map(selector).join(', ')}):not(figcaption *) { outline: 1px dashed rgba(100, 116, 139, 0.6); }
${this.active && this.known.has(this.active) ? `.editora-content ${ANCHOR}${ANCHOR}${ANCHOR}:is(${selector(this.active)}) { outline: 2px solid #2563eb; outline-offset: 1px; ${paint('rgba(250, 204, 21, 0.55)')} }` : ''}`
      : '';
  }
}
