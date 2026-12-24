/** Mentions: finding the one being typed, putting the chosen one in, and taking one out as a whole. */
import type { MentionQuery, MentionValue } from '../src/protocol';
import { report } from './commands';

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
  // Track changes goes by this event, which browsers send for keys only.
  if (content.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data }))) document.execCommand('insertText', false, data);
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
  const inside = elementOf(caret.startContainer).closest<HTMLElement>(MENTION);
  if (inside && content.contains(inside)) return inside;
  const { startContainer: start, startOffset: offset } = caret;
  if (start instanceof Text && visible(forward ? start.data.slice(offset) : start.data.slice(0, offset))) return null;
  const tracked = content.getAttribute('data-track-changes') === 'true';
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
      if (tracked && element.matches('[data-track-change="delete"]')) {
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

/** Backspace beside a mention takes out the whole of it. Left to the browser, or to track changes, it would lose a letter. */
export function guardMentions(content: HTMLElement): void {
  content.addEventListener(
    'beforeinput',
    (event) => {
      const selection = document.getSelection();
      if (!event.isTrusted || !/^delete(Content|Word)(Backward|Forward)$/.test(event.inputType) || !event.cancelable || !selection?.isCollapsed || !selection.rangeCount) return;
      const mention = beside(content, selection.getRangeAt(0), event.inputType.endsWith('Forward'));
      if (!mention) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      removeMention(content, mention, event.inputType);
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
  if (!content.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType }))) return;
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
  report(content, before);
}
