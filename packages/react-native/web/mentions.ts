/** Mentions: finding the one being typed, putting the chosen one in, and taking one out as a whole. */
import { withWholeMentions } from '../../plugins/track-changes/src/TrackChangesPlugin.native';
import type { MentionQuery, MentionValue } from '../src/protocol';
import { report } from './commands';
import { asTyping } from './typing';
import { afterDeletion, pressAt, renewed } from './deletion';

export const MENTION = '.rte-mention[data-mention]';

/** `@Priya Sharma` can be typed in full. Past this it is a sentence. */
const LONGEST = 40;
const MOST_WORDS = 3;
const BLOCKS = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, td, th, pre, div, figcaption';

const visible = (text: string) => text.replace(/[\u200B\uFEFF]/g, '');
const elementOf = (node: Node): Element => (node.nodeType === 1 ? (node as Element) : node.parentElement!);

interface Found extends MentionQuery {
  /** From the trigger to the caret. */
  range: Range;
}

/** The nodes before `range` in its line, the nearest first, as far as text goes on without a mention or a line break. */
function* textsBefore(content: HTMLElement, range: Range): Generator<{ node: Text; end: number }> {
  const block = elementOf(range.startContainer).closest(BLOCKS) ?? content;
  const { startContainer: start, startOffset: offset } = range;
  if (start instanceof Text) yield { node: start, end: offset };
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  // From an element, its child before the caret comes first, with all that is in it.
  let node: Node | null = start;
  if (start instanceof Text || start.childNodes[offset]) {
    walker.currentNode = start instanceof Text ? start : start.childNodes[offset];
    node = walker.previousNode();
  } else {
    while (node.lastChild) node = node.lastChild;
    walker.currentNode = node;
  }
  for (; node && node !== block; node = walker.previousNode()) {
    if (node instanceof Text) {
      if (node.parentElement!.closest(MENTION)) return;
      // Struck out: it is not in the line any more.
      if (!node.parentElement!.closest('[data-track-change="delete"]')) yield { node, end: node.length };
    } else if ((node as Element).matches(`br, img, ${BLOCKS}`)) return;
  }
}

/** The mention that is being typed before the caret. */
export function mentionAt(content: HTMLElement, caret: Range | null, triggers: string): Found | null {
  if (!triggers || !caret?.collapsed || !content.contains(caret.startContainer)) return null;
  if (elementOf(caret.startContainer).closest(`pre, code, a[href], [data-track-change="delete"], ${MENTION}`)) return null;
  let query = '';
  let found: { node: Text; at: number } | null = null;
  for (const { node, end } of textsBefore(content, caret)) {
    for (let at = end - 1; at >= 0; at -= 1) {
      const char = node.data[at];
      if (!visible(char)) continue;
      if (found) return /[\s([{"'`\u2018\u201C]/.test(char) ? result(found, query, caret) : null;
      if (triggers.includes(char)) found = { node, at };
      else {
        query = char + query;
        if (query.length > LONGEST) return null;
      }
    }
  }
  return found && result(found, query, caret);
}

function result({ node, at }: { node: Text; at: number }, typed: string, caret: Range): Found | null {
  const query = typed.replace(/\u00A0/g, ' ');
  if (/^\s/.test(query) || /\s{2}/.test(query) || query.split(' ').length > MOST_WORDS) return null;
  const range = document.createRange();
  range.setStart(node, at);
  range.setEnd(caret.startContainer, caret.startOffset);
  return { trigger: node.data[at], query, range };
}

/** As the web editor writes one. */
export function createMention(id: string, text: string): HTMLElement {
  const mention = document.createElement('span');
  mention.className = 'rte-mention';
  mention.setAttribute('data-mention', 'true');
  mention.setAttribute('data-mention-id', id);
  mention.setAttribute('contenteditable', 'false');
  mention.setAttribute('spellcheck', 'false');
  mention.setAttribute('draggable', 'false');
  mention.textContent = text;
  return mention;
}

/** Loaded ones may come without what keeps them whole. */
export function tidyMentions(content: HTMLElement): void {
  content.querySelectorAll(MENTION).forEach((mention) => {
    if (mention.getAttribute('contenteditable') !== 'false') mention.setAttribute('contenteditable', 'false');
  });
}

const caretOf = (content: HTMLElement): Range | null => {
  const selection = document.getSelection();
  if (!selection?.rangeCount) return null;
  const range = selection.getRangeAt(0).cloneRange();
  range.collapse(false);
  return content.contains(range.startContainer) ? range : null;
};

/** Types the trigger at the caret, with a space before it if it needs one. */
export function startMention(content: HTMLElement, trigger: string): void {
  const caret = caretOf(content);
  if (!trigger || !caret || content.contentEditable !== 'true' || mentionAt(content, caret, trigger)?.query === '') return;
  document.getSelection()!.collapse(caret.startContainer, caret.startOffset);
  let before = '';
  for (const { node, end } of textsBefore(content, caret)) {
    before = visible(node.data.slice(0, end)).slice(-1);
    if (before) break;
  }
  const data = `${before && !/[\s([{"']/.test(before) ? ' ' : ''}${trigger}`;
  leaveMention();
  outsideMentions(content, 'insertText', data);
}

/** Puts a mention in the place of what was typed of it, or at the caret, and a space after it to go on from. */
export function insertMention(content: HTMLElement, triggers: string, { id, label, value, trigger }: MentionValue): void {
  const caret = caretOf(content);
  if (!caret || content.contentEditable !== 'true') return;
  const typed = mentionAt(content, caret, triggers);
  const before = content.innerHTML;
  const range = typed?.range ?? caret;
  const inside = elementOf(range.startContainer).closest(MENTION);
  if (inside) range.setStartAfter(inside);
  // Focusing an empty document can leave the caret beside its paragraph instead of in it.
  if (range.startContainer === content && content.lastElementChild) {
    range.selectNodeContents(content.lastElementChild);
    range.collapse(false);
  }
  // After it, the range is outside the suggestion that was typed: the mention is part of that one, not another.
  const { startContainer: start, startOffset: offset } = range;
  range.deleteContents();
  range.setStart(start, offset);
  range.collapse(true);

  const mention = createMention(id, value || `${trigger ?? typed?.trigger ?? triggers[0] ?? '@'}${label}`);
  range.insertNode(mention);
  const line = mention.closest(BLOCKS);
  // An empty paragraph holds a <br>, which would leave a blank line.
  if (mention.nextSibling?.nodeName === 'BR' && !mention.nextSibling.nextSibling && line === mention.parentElement) mention.nextSibling.remove();
  let after = mention.nextSibling;
  while (after instanceof Text && !visible(after.data)) after = after.nextSibling;
  let space = after instanceof Text && /^[\s\u00A0]/.test(after.data) ? after : null;
  if (!space) {
    space = document.createTextNode('\u00A0');
    mention.after(space);
  }
  document.getSelection()!.collapse(space, 1);
  report(content, before);
}

/** The mention right before the caret, or after it, with nothing to see between them. */
function beside(content: HTMLElement, caret: Range, forward: boolean): HTMLElement | null {
  const tracked = content.getAttribute('data-track-changes') === 'true';
  const struck = (element: Element) => tracked && element.closest('[data-track-change="delete"]');
  const { startContainer: start, startOffset: offset } = caret;
  const inside = elementOf(start).closest<HTMLElement>(MENTION);
  if (inside && content.contains(inside) && !struck(inside)) return inside;
  if (start instanceof Text && visible(forward ? start.data.slice(offset) : start.data.slice(0, offset))) return null;
  const step = forward ? 'nextSibling' : 'previousSibling';
  let node: Node | null = start instanceof Text ? start[step] : start.childNodes[forward ? offset : offset - 1] ?? null;
  let parent: Node = start instanceof Text ? start.parentNode! : start;
  for (;;) {
    if (!node) {
      if (parent === content || (parent as Element).matches(BLOCKS)) return null;
      node = parent[step];
      parent = parent.parentNode!;
    } else if (node instanceof Text) {
      if (visible(node.data)) return null;
      node = node[step];
    } else {
      const element = node as HTMLElement;
      // Struck out already: Backspace goes on to what is before it.
      if (struck(element)) {
        node = element[step];
        continue;
      }
      if (element.matches(MENTION)) return element;
      if (element.matches(`br, img, ${BLOCKS}`) || !element.firstChild) return null;
      parent = element;
      node = forward ? element.firstChild : element.lastChild;
    }
  }
}

/**
 * Android's WebView closes the keyboard when the caret touches what cannot be edited. So page.css has it take a mention
 * for text. Then letters typed right beside one land in it, and Backspace takes its last letter. This knows what each
 * mention says, takes the letters out again, and has Backspace take the whole.
 *
 * Nothing is put between the caret and the mention: Google's keyboard keeps its own copy of the text, and types it again
 * when it finds something in it that it did not type.
 */
export class WholeMentions {
  /**
   * What the mentions of each person said before the typing that is going on. By id, as track changes makes their elements
   * anew. Empty otherwise: what was pasted, chosen or undone says what it should.
   */
  private names = new Map<string, Set<string>>();

  constructor(
    private content: HTMLElement,
    /** Ends the word that is being composed. */
    private endWord: () => void,
  ) {}

  /** Before letters are typed or deleted. */
  learn(): void {
    this.names.clear();
    this.content.querySelectorAll<HTMLElement>(MENTION).forEach((mention) => {
      const id = mention.dataset.mentionId ?? '';
      this.names.set(id, (this.names.get(id) ?? new Set()).add(mention.textContent ?? ''));
    });
  }

  forget(): void {
    this.names.clear();
  }

  /** The mentions that do not say what they should, with what that is. */
  private *changed(): Generator<{ mention: HTMLElement; text: string; name: string }> {
    for (const mention of this.content.querySelectorAll<HTMLElement>(MENTION)) {
      const names = [...(this.names.get(mention.dataset.mentionId ?? '') ?? [])];
      const text = mention.textContent ?? '';
      if (!names.length || names.includes(text)) continue;
      const alike = (name: string) => [...name].findIndex((char, index) => char !== text[index]) >>> 0;
      yield { mention, text, name: names.find((name) => text.includes(name)) ?? names.sort((a, b) => alike(b) - alike(a))[0] };
    }
  }

  /** While a word is composed its text must stay as it is, unless the word is a name that is being deleted. */
  composed(): void {
    for (const { text, name } of this.changed()) {
      if (text.length < name.length) {
        this.endWord();
        return;
      }
    }
  }

  /** True while a name has letters in it that are not its own. */
  get mixed(): boolean {
    return !this.changed().next().done;
  }

  /** After a change of the text, with no word being composed. */
  restore = (): void => {
    const mixed = [...this.changed()];
    if (!mixed.length) return;
    const html = this.content.innerHTML;
    for (const { mention, text, name } of mixed) {
      const selection = document.getSelection();
      const caret = selection?.rangeCount ? selection.getRangeAt(0) : null;
      const at = caret && mention.contains(caret.startContainer) ? offsetIn(mention, caret) : null;
      if (text.length < name.length) {
        mention.textContent = name;
        // Once track changes is done with the word.
        setTimeout(() => mention.isConnected && removeMention(this.content, mention, 'deleteContentBackward'), 0);
        continue;
      }
      const before = Math.max(text.indexOf(name), 0);
      const front = cut(mention, 0, before);
      const behind = cut(mention, name.length, text.length - before);
      if (mention.textContent !== name) mention.textContent = name;
      const [first, last] = [front.lastChild, behind.firstChild];
      mention.before(front);
      mention.after(behind);
      keepSpaceAtEnd(last);
      if (at === null) continue;
      if (first && at <= before) collapseIn(selection!, first, at, true);
      else if (last) collapseIn(selection!, last, at - before - name.length, false);
    }
    // Track changes looks at the word itself.
    if (this.content.getAttribute('data-track-changes') !== 'true') asTyping(() => report(this.content, html));
  };

  /** The caret has no place in a name: the keyboard's space bar can move it there, and Undo. An iPhone types nothing in it. */
  caretMoved(): void {
    const selection = document.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount) return;
    const caret = selection.getRangeAt(0);
    const mention = elementOf(caret.startContainer).closest<HTMLElement>(MENTION);
    if (!mention || !this.content.contains(mention)) return;
    const at = offsetIn(mention, caret);
    if ((at > 0 && at < mention.textContent!.length) || /Apple/.test(navigator.vendor)) leaveMention();
  }
}

/** A space that ends the line is not shown, and the next letter typed would take its place. */
function keepSpaceAtEnd(typed: Node | null): void {
  const line = typed && elementOf(typed).closest(BLOCKS);
  if (!(typed instanceof Text) || !line || !typed.data.endsWith(' ')) return;
  const rest = document.createRange();
  rest.selectNodeContents(line);
  rest.setStartAfter(typed);
  if (!visible(rest.toString())) typed.replaceData(typed.length - 1, 1, '\u00A0');
}

function offsetIn(element: HTMLElement, caret: Range): number {
  const before = document.createRange();
  before.selectNodeContents(element);
  before.setEnd(caret.startContainer, caret.startOffset);
  return before.toString().length;
}

/** Takes the characters from one offset to another out of an element, with the elements they are in. */
function cut(element: HTMLElement, from: number, to: number): DocumentFragment {
  const range = document.createRange();
  range.selectNodeContents(element);
  if (from === to) return document.createDocumentFragment();
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let at = 0;
  for (let node = texts.nextNode() as Text | null; node; node = texts.nextNode() as Text | null) {
    if (from > 0 && from >= at && from <= at + node.length) range.setStart(node, from - at);
    if (to > at && to <= at + node.length && to < element.textContent!.length) range.setEnd(node, to - at);
    at += node.length;
  }
  const taken = range.extractContents();
  const left = document.createTreeWalker(taken, NodeFilter.SHOW_TEXT);
  const empty: Text[] = [];
  while (left.nextNode()) if (!(left.currentNode as Text).data) empty.push(left.currentNode as Text);
  empty.forEach((node) => node.remove());
  return taken;
}

function collapseIn(selection: Selection, node: Node, offset: number, atEnd: boolean): void {
  let text: Node = node;
  while (!(text instanceof Text) && text.firstChild) text = (atEnd ? text.lastChild : text.firstChild)!;
  selection.collapse(text, Math.max(0, Math.min(offset, text instanceof Text ? text.length : 0)));
}

/** Puts a caret that is in a mention beside it. */
export function leaveMention(front?: boolean): void {
  const selection = document.getSelection();
  if (!selection?.isCollapsed || !selection.rangeCount) return;
  const caret = selection.getRangeAt(0).cloneRange();
  const mention = elementOf(caret.startContainer).closest<HTMLElement>(MENTION);
  if (!mention) return;
  if (front ?? offsetIn(mention, caret) === 0) caret.setStartBefore(mention);
  else caret.setStartAfter(mention);
  selection.collapse(caret.startContainer, caret.startOffset);
}

/** Presses Enter beside a mention. Android takes the line to be plain text there, and would put a line break in the name. */
export function enterBesideMention(content: HTMLElement, event: InputEvent): boolean {
  const selection = document.getSelection();
  if (event.inputType !== 'insertLineBreak' || !event.isTrusted || !event.cancelable || !selection?.isCollapsed || !selection.rangeCount) return false;
  const caret = selection.getRangeAt(0);
  if (!beside(content, caret, false) && !beside(content, caret, true)) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  leaveMention();
  outsideMentions(content, 'insertParagraph');
  return true;
}

/** Has the browser type something at a caret beside a mention, and not in it. */
function outsideMentions(content: HTMLElement, inputType: 'insertParagraph' | 'insertText', data?: string): void {
  const { classList } = document.documentElement;
  classList.add('closed-mentions');
  try {
    // Track changes goes by this event, which browsers send for keys only.
    if (content.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType, data }))) document.execCommand(inputType, false, data);
  } finally {
    classList.remove('closed-mentions');
  }
}

/** A mention that is selected in part is one that is selected. */
function selectWhole(selection: Selection): void {
  const range = selection.getRangeAt(0);
  if (![range.startContainer, range.endContainer].some((node) => elementOf(node).closest(MENTION))) return;
  const whole = withWholeMentions(range);
  selection.removeAllRanges();
  selection.addRange(whole);
}

/** Backspace beside a mention takes out the whole of it. Left to the browser, or to track changes, it would lose a letter. */
export function guardMentions(content: HTMLElement, caretPlaced: () => void): void {
  const remove = (mention: HTMLElement, inputType: string) => {
    removeMention(content, mention, inputType);
    // Once the keyboard is done with its key: before that, it takes the line for an empty one and turns capitals on.
    setTimeout(caretPlaced, 100);
  };
  content.addEventListener(
    'beforeinput',
    (event) => {
      const selection = document.getSelection();
      if (!event.isTrusted || !event.cancelable || !selection?.rangeCount) return;
      const caret = selection.getRangeAt(0).cloneRange();
      const deletion = /^delete(Content|Word)(Backward|Forward)$/.test(event.inputType);
      const forward = event.inputType.endsWith('Forward');
      // Google's keyboard selects the one character it is about to delete: that is a key press at a caret.
      const within =
        deletion && !caret.collapsed && caret.toString().length === 1 ? elementOf(caret.commonAncestorContainer).closest<HTMLElement>(MENTION) : null;
      if (!caret.collapsed && !within) {
        const partly = elementOf(caret.startContainer).closest(MENTION) ?? elementOf(caret.endContainer).closest(MENTION);
        if (partly && event.inputType === 'insertReplacementText') {
          // A suggestion of the keyboard, which takes a name and the letters beside it for one word.
          event.preventDefault();
          event.stopImmediatePropagation();
        } else selectWhole(selection);
        return;
      }
      if (!deletion) {
        leaveMention();
        return;
      }
      if (within) {
        if (forward) caret.setStartBefore(within);
        else caret.setStartAfter(within);
        caret.collapse(true);
      }
      const mention = beside(content, caret, forward);
      if (!mention && !within) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!within) {
        remove(mention!, event.inputType);
        return;
      }
      // The WebView deletes a character all the same, in what is still in the document: see pressDeletionAtCaret().
      const place = renewed(content, caret.startContainer);
      const at = caret.startOffset;
      afterDeletion(() => {
        if (mention?.isConnected) remove(mention, event.inputType);
        else if (place.isConnected) pressAt(content, place, at, event.inputType);
      });
    },
    true,
  );
}

function removeMention(content: HTMLElement, mention: HTMLElement, inputType: string): void {
  const selection = document.getSelection()!;
  const whole = document.createRange();
  whole.selectNode(mention);
  selection.removeAllRanges();
  selection.addRange(whole);
  // Track changes strikes it out.
  if (!content.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType }))) {
    settleBehindText(content);
    return;
  }
  // Without it: not left to the browser, which takes the paragraph along when the mention is all there is in it.
  const before = content.innerHTML;
  const line = mention.closest(BLOCKS)!;
  const place = document.createRange();
  place.setStartBefore(mention);
  const [last, next] = [mention.previousSibling, mention.nextSibling];
  // As the browsers do: of two spaces that meet, only one would be seen, and the next word typed would lose the other.
  if (next instanceof Text && next.data.startsWith(' ') && (!last || /\s$/.test(last.textContent ?? ''))) next.replaceData(0, 1, '\u00A0');
  mention.remove();
  if (!visible(line.textContent ?? '') && !line.querySelector('br, img')) {
    line.append(document.createElement('br'));
    place.setStart(line, 0);
  }
  selection.collapse(place.startContainer, place.startOffset);
  settleBehindText(content);
  report(content, before);
}

/**
 * Has the caret in the text that the deletion left before it: beside it, an iPhone's keyboard begins a sentence. A space at
 * the end of the line would not be shown, and the next word typed would lose it.
 */
function settleBehindText(content: HTMLElement): void {
  const caret = caretOf(content);
  const line = caret && elementOf(caret.startContainer).closest(BLOCKS);
  if (!caret || !line) return;
  const rest = document.createRange();
  rest.selectNodeContents(line);
  rest.setStart(caret.startContainer, caret.startOffset);
  const last = !visible(rest.toString());
  const between = document.createRange();
  between.setEnd(caret.startContainer, caret.startOffset);
  const { startContainer: start, startOffset: offset } = caret;
  for (const { node, end } of textsBefore(content, caret)) {
    if (!visible(node.data.slice(0, end))) continue;
    between.setStart(node, end);
    // Not into what is struck out, or into a suggestion that this was not a part of.
    const into = !visible(between.toString()) && (content.getAttribute('data-track-changes') === 'true' || !node.parentElement!.closest('[data-track-change]'));
    if (last && node.data[end - 1] === ' ') node.replaceData(end - 1, 1, '\u00A0');
    document.getSelection()!.collapse(into ? node : start, into ? end : offset);
    return;
  }
}
