import { eventOrigin, selectionFor, selectionRangeIn } from '../../shared/shadowSelection';

// Where a comment's highlight begins and ends in the document: putting it on a selection, and keeping it on the text
// it was put on while people type around it.

const ANCHOR = '.rte-comment-anchor';
const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|DL|DT|DD|TABLE|CAPTION|COLGROUP|COL|THEAD|TBODY|TFOOT|TR|TD|TH|BLOCKQUOTE|PRE|FIGURE|FIGCAPTION|HR|SECTION|ARTICLE|ASIDE|HEADER|FOOTER|MAIN|NAV|DETAILS|SUMMARY|FORM|FIELDSET|LEGEND|ADDRESS|IFRAME|VIDEO|AUDIO)$/;
const LINE = 'p, h1, h2, h3, h4, h5, h6, li, pre, blockquote, td, th, dt, dd, figcaption, div';
/** A mention, a formula: one piece, commented on as a whole. Suggestions of track changes are uneditable too, but are text. */
const PIECE = '[contenteditable="false"]:not([data-track-change])';

const withoutMarks = (text: string | null) => (text ?? '').replace(/[\u200B\uFEFF]/g, '');
const isBlank = (text: string | null) => !withoutMarks(text).trim();
const isElement = (node: Node | null | undefined): node is Element => node?.nodeType === 1;
const isText = (node: Node | null | undefined): node is Text => node?.nodeType === 3;
/** Track changes marks a new paragraph with an empty element at its start, which has to stay there. */
const isBlock = (element: Element) => BLOCK.test(element.tagName) || element.matches('.rte-track-para');
const holdsBlock = (element: Element) => isBlock(element) || Array.from(element.querySelectorAll('*')).some(isBlock);

function textsIn(node: Node): Text[] {
  const walker = node.ownerDocument!.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  return texts;
}

function lineOf(node: Node, content: Element): Element {
  const line = (isElement(node) ? node : node.parentElement)?.closest(LINE);
  return line && content.contains(line) ? line : content;
}

interface Selected {
  /** The innermost element that holds all of it. */
  top: Node;
  texts: Array<{ node: Text; from: number; to: number }>;
  /** Images, line breaks and uneditable pieces. */
  pieces: Set<Node>;
}

function selectedIn(range: Range, content: Element): Selected {
  let top: Node = range.commonAncestorContainer;
  if (!isElement(top)) top = top.parentNode!;
  for (let piece = (top as Element).closest(PIECE); piece && piece !== content && content.contains(piece); piece = piece.parentElement!.closest(PIECE)) {
    top = piece.parentNode!;
  }
  const found: Selected = { top, texts: [], pieces: new Set() };
  const visit = (node: Node, editable: boolean) => {
    if (!range.intersectsNode(node)) return;
    if (isText(node)) {
      const from = node === range.startContainer ? range.startOffset : 0;
      const to = node === range.endContainer ? range.endOffset : node.length;
      if (editable && from < to) found.texts.push({ node, from, to });
      return;
    }
    if (!isElement(node)) return;
    const uneditable = node !== top && node.matches(PIECE);
    if (!node.firstChild || (uneditable && !holdsBlock(node))) {
      found.pieces.add(node);
      return;
    }
    // Inside an uneditable block only what is editable again, such as a caption, is text.
    const inside = uneditable ? false : node.getAttribute('contenteditable') === 'true' || editable;
    node.childNodes.forEach((child) => visit(child, inside));
  };
  visit(top, true);
  return found;
}

/** What is selected, as text. Paragraphs are a space apart: the text itself has nothing between them. */
export function quoteOf(range: Range, content: Element): string {
  const { texts, pieces } = selectedIn(range, content);
  let quote = '';
  let line: Element | null = null;
  const all: Array<{ node: Node; text: string }> = texts.map(({ node, from, to }) => ({ node, text: node.data.slice(from, to) }));
  pieces.forEach((node) => node.textContent && all.push({ node, text: node.textContent }));
  all.sort((a, b) => (a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  all.forEach(({ node, text }) => {
    const own = lineOf(node, content);
    if (line && own !== line && !/\s$/.test(quote)) quote += ' ';
    line = own;
    quote += text;
  });
  return withoutMarks(quote).trim();
}

/**
 * Puts the text of `range` in elements from `make`: one where that is possible, and more where one would hold a
 * paragraph, or cut a link or a suggestion in two. Returns them in document order.
 */
export function wrapText(range: Range, content: Element, make: (index: number) => HTMLElement): HTMLElement[] {
  const { top, texts, pieces } = selectedIn(range, content);
  const whole = new Set<Node>(
    texts.map(({ node, from, to }) => {
      if (to < node.length) node.splitText(to);
      return from ? node.splitText(from) : node;
    }),
  );
  const holdsSome = (node: Node): boolean => whole.has(node) || pieces.has(node) || Array.from(node.childNodes).some(holdsSome);
  const isWhole = (node: Node): boolean => {
    if (isText(node)) return whole.has(node) || !node.length;
    if (!isElement(node)) return true;
    if (isBlock(node)) return false;
    if (pieces.has(node)) return true;
    return holdsSome(node) && Array.from(node.childNodes).every(isWhole);
  };

  const made: HTMLElement[] = [];
  const wrap = (run: Node[]) => {
    const isBreak = (node: Node) => node.nodeName === 'BR';
    while (run.length && isBreak(run[0])) run.shift();
    while (run.length && isBreak(run[run.length - 1])) run.pop();
    if (run.every((node) => isBlank(node.textContent) && !(isElement(node) && (node.matches('img') || node.querySelector('img'))))) return;
    const element = make(made.length);
    run[0].parentNode!.insertBefore(element, run[0]);
    element.append(...run);
    made.push(element);
  };
  const visit = (parent: Node) => {
    let run: Node[] = [];
    Array.from(parent.childNodes).forEach((child) => {
      if (isWhole(child)) {
        run.push(child);
        return;
      }
      wrap(run);
      run = [];
      if (isElement(child) && holdsSome(child)) visit(child);
    });
    wrap(run);
  };
  visit(top);
  return made;
}

/* ---- Typing at the end of a comment ---- */

type Place = [Node, number];

const indexOf = (node: Node) => Array.prototype.indexOf.call(node.parentNode!.childNodes, node) as number;

/** The comments that end at `caret`, on either side of it: a browser types on into the element before the caret. */
function endingAt(caret: Range, content: HTMLElement): HTMLElement[] {
  const line = lineOf(caret.endContainer, content);
  const around = (isElement(caret.endContainer) ? caret.endContainer : caret.endContainer.parentElement)?.closest<HTMLElement>(ANCHOR);
  const anchors = new Set(Array.from(line.querySelectorAll<HTMLElement>(ANCHOR)));
  // A comment from an older document can hold whole paragraphs.
  for (let anchor = around; anchor && content.contains(anchor); anchor = anchor.parentElement?.closest<HTMLElement>(ANCHOR)) anchors.add(anchor);
  return Array.from(anchors).filter((anchor) => {
    const between = document.createRange();
    between.selectNodeContents(anchor);
    between.collapse(false);
    const end = caret.cloneRange();
    end.collapse(false);
    if (between.compareBoundaryPoints(Range.START_TO_START, end) >= 0) between.setStart(end.startContainer, end.startOffset);
    else between.setEnd(end.startContainer, end.startOffset);
    return !withoutMarks(between.toString());
  });
}

interface Typing {
  /** The comments that end where this keystroke or composition types, and how long they were. Null when nothing is being typed. */
  ends: Map<HTMLElement, number> | null;
  /** The comments this edit takes text out of, or goes on typing in the place of such text. */
  cut: HTMLElement[];
  composing: boolean;
  /**
   * Text that takes the place of a comment's text is part of the comment, for as long as it is typed on. By number,
   * and the caret's place counted in text, because a host may build the content anew after a keystroke (React does).
   */
  replacing: { anchors: number[]; at: number } | null;
}

const anchorsIn = (content: HTMLElement) => Array.from(content.querySelectorAll<HTMLElement>(ANCHOR));

function textBefore(caret: Range, content: HTMLElement): number {
  const before = document.createRange();
  before.setStart(content, 0);
  before.setEnd(caret.startContainer, caret.startOffset);
  return before.toString().length;
}

const typingIn = new WeakMap<HTMLElement, Typing>();
const isTracked = (content: HTMLElement) => content.getAttribute('data-track-changes') === 'true';

function typingStarts(content: HTMLElement, inputType: string): void {
  const typing: Typing = typingIn.get(content) ?? { ends: null, cut: [], composing: false, replacing: null };
  typingIn.set(content, typing);
  if (typing.composing) return;
  typing.ends = null;
  typing.cut = [];
  const caret = selectionRangeIn(content);
  if (!caret || /^history/.test(inputType) || !content.querySelector(ANCHOR)) {
    typing.replacing = null;
    return;
  }

  if (!caret.collapsed) {
    typing.ends = new Map();
    typing.cut = anchorsIn(content).filter((anchor) => {
      if (!caret.intersectsNode(anchor)) return false;
      const part = caret.cloneRange();
      if (!anchor.contains(part.startContainer)) part.setStart(anchor, 0);
      if (!anchor.contains(part.endContainer)) part.setEnd(anchor, anchor.childNodes.length);
      return !!part.toString();
    });
    return;
  }

  const ending = endingAt(caret, content);
  if (inputType.startsWith('delete')) {
    typing.ends = new Map();
    if (!/Forward/.test(inputType)) typing.cut = ending;
    return;
  }
  if (typing.replacing && typing.replacing.at !== textBefore(caret, content)) typing.replacing = null;
  const all = anchorsIn(content);
  typing.cut = typing.replacing?.anchors.map((index) => all[index]) ?? [];
  const others = ending.filter((anchor) => !typing.cut.includes(anchor));
  typing.ends = new Map(others.map((anchor) => [anchor, anchor.textContent!.length]));

  // Track changes puts the text in itself, where the caret is: the caret goes behind the comment before it does.
  if (!isTracked(content) || inputType === 'insertParagraph' || inputType === 'insertLineBreak' || inputType === 'composition') return;
  const outermost = others.find((anchor) => anchor.contains(caret.startContainer));
  if (outermost) selectionFor(content)!.collapse(outermost.parentNode!, indexOf(outermost) + 1);
}

/** Moves what was added to the end of `anchor` since it was `length` long to behind it. Returns the caret's new place. */
function moveOut(anchor: HTMLElement, length: number, place: Place | null): Place | null {
  let at = 0;
  for (const text of textsIn(anchor)) {
    if (at + text.length <= length) {
      at += text.length;
      continue;
    }
    let first: Node = text;
    if (at < length) {
      const end = length - at;
      first = text.splitText(end);
      if (place?.[0] === text && place[1] > end) place = [first, place[1] - end];
    }
    const added = document.createRange();
    while (first.parentNode !== anchor && !first.previousSibling) first = first.parentNode!;
    added.setStartBefore(first);
    added.setEnd(anchor, anchor.childNodes.length);
    if (added.startContainer === anchor) {
      // The nodes themselves, since the caret is in one of them.
      const nodes = Array.from(anchor.childNodes).slice(added.startOffset);
      if (place?.[0] === anchor) place = [anchor.parentNode!, indexOf(anchor) + 1 + Math.max(0, place[1] - added.startOffset)];
      anchor.after(...nodes);
      return place;
    }
    // In bold text inside the comment: it stays bold.
    const nodes = added.extractContents();
    const last = textsIn(nodes).pop();
    anchor.after(nodes);
    return last ? [last, last.length] : place;
  }
  return place;
}

/**
 * The text is in the document, and the host has not looked at it yet, so what this changes is part of the same step
 * of the history. Returns whether it changed anything.
 */
function settle(content: HTMLElement): boolean {
  const typing = typingIn.get(content);
  if (!typing?.ends) return false;
  const { ends, cut } = typing;
  typing.ends = null;
  typing.cut = [];
  const caret = selectionRangeIn(content);
  let place: Place | null = caret?.collapsed ? [caret.startContainer, caret.startOffset] : null;
  let changed = false;

  // The innermost first: what comes out of it is then at the end of the one around it.
  Array.from(ends).reverse().forEach(([anchor, length]) => {
    if (!anchor.isConnected || anchor.textContent!.length <= length) return;
    place = moveOut(anchor, length, place);
    changed = true;
  });

  if (!isTracked(content)) {
    const ids = new Set<string>();
    anchorsIn(content).forEach((anchor) => {
      if (!withoutMarks(anchor.textContent) && !anchor.querySelector(`img, ${PIECE}`)) {
        // Enter at the end of a comment starts the new paragraph with an empty copy of its highlight.
        if (place?.[0] === anchor) place = [anchor.parentNode!, indexOf(anchor) + place[1]];
        anchor.replaceWith(...Array.from(anchor.childNodes));
        changed = true;
      } else if (anchor.id && ids.has(anchor.id)) {
        // Firefox gives both halves the id when Enter splits a comment.
        anchor.removeAttribute('id');
        changed = true;
      } else if (anchor.id) ids.add(anchor.id);
    });
  }
  if (changed && place?.[0].isConnected) selectionFor(content)!.collapse(place[0], place[1]);

  typing.replacing = null;
  const now = cut.length ? selectionRangeIn(content) : null;
  if (now?.collapsed) {
    const all = anchorsIn(content);
    const anchors = endingAt(now, content).filter((anchor) => cut.includes(anchor) && anchor.contains(now.startContainer));
    if (anchors.length) typing.replacing = { anchors: anchors.map((anchor) => all.indexOf(anchor)), at: textBefore(now, content) };
  }
  return changed;
}

/** A composition ends without an `input` event, so what is taken out of the comment is reported here. */
function settleComposition(content: HTMLElement): void {
  const typing = typingIn.get(content);
  if (!typing?.composing) return;
  typing.composing = false;
  if (!content.isConnected) return;
  const before = content.innerHTML;
  // Track changes marks and records a composition itself, right after this.
  if (!settle(content) || isTracked(content) || before === content.innerHTML) return;
  // As the last step of the composition, so that Undo takes both back at once.
  window.execEditorCommand?.('recordDomTransaction', content, before, content.innerHTML, { inputType: 'insertCompositionText', selectionCollapsed: false });
  const event = new InputEvent('input', { bubbles: true, inputType: 'insertText' });
  (event as InputEvent & { editoraRecorded?: boolean }).editoraRecorded = true;
  content.dispatchEvent(event);
}

/**
 * Keeps text that is typed or pasted right behind a comment out of it. The listeners are on the document and capture,
 * so they run before the editor's own: before track changes makes the edit, and before the editor records it.
 */
export function watchTyping(contentAt: (node: Node | null) => HTMLElement | null): void {
  const on = (type: string, run: (content: HTMLElement, event: Event) => void) =>
    document.addEventListener(
      type,
      (event) => {
        const origin = eventOrigin(event);
        const content = contentAt(origin);
        if (content?.contains(origin)) run(content, event);
      },
      true,
    );
  on('beforeinput', (content, event) => typingStarts(content, (event as InputEvent).inputType ?? ''));
  on('paste', (content) => typingStarts(content, 'insertFromPaste'));
  on('input', (content) => {
    if (!typingIn.get(content)?.composing) settle(content);
  });
  on('compositionstart', (content) => {
    typingStarts(content, 'composition');
    typingIn.get(content)!.composing = true;
  });
  // Safari puts the final text in right after this event.
  on('compositionend', (content) => window.setTimeout(() => settleComposition(content), 0));
}
