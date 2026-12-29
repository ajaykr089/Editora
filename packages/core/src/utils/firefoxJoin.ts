// packages/plugins/shared/firefoxJoin.ts is a copy of this file, for smart paste: keep the two the same.
import { activeSelection } from '../ui/shadowSelection';

/**
 * Firefox, joining two blocks of different kinds (a paragraph into the heading above it, a paragraph into a list
 * item), moves only the first piece of the line and deletes the rest with the old block: Backspace at the start of
 * `<p>The <b>bold</b> end</p>` below `<h2>Service</h2>` left `<h2>ServiceThe </h2>`. It happens in any
 * contenteditable (seen in Firefox 146 and 162), with Backspace, Delete, and everything that replaces a selection
 * over both blocks. Blocks of the same kind are joined correctly, and so is a line of plain text.
 *
 * Here the editor makes those joins itself, the way Chromium and WebKit do. All others are left to the browser.
 */

const BLOCKS =
  'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, div, dd, dt, address, section, article, aside, header, footer, main, ' +
  'td, th, caption, figcaption, summary';
const NOT_INLINE = `${BLOCKS}, ul, ol, dl, table, figure, details, hr`;
/** What a join does not cross. */
const BOUNDARY = 'td, th, caption, figcaption, summary, figure, details, table, [contenteditable="false"]';
/** Elements that are content although they hold no text. */
const CONTENT = 'img, video, audio, iframe, svg, canvas, input, button, object, embed, math, hr, table, [contenteditable="false"]';

const isElement = (node: Node | null): node is Element => node?.nodeType === Node.ELEMENT_NODE;

function isFirefox(): boolean {
  return typeof navigator !== 'undefined' && /\bGecko\/\d/.test(navigator.userAgent);
}

function closestIn(node: Node, selector: string, root: HTMLElement): Element | null {
  const found = (isElement(node) ? node : node.parentElement)?.closest(selector) ?? null;
  return found && found !== root && root.contains(found) ? found : null;
}

const isBlank = (node: Node): boolean =>
  !node.textContent && !(isElement(node) && (node.matches(`${CONTENT}, br`) || node.querySelector(`${CONTENT}, br`)));

const indexOf = (node: Node): number => Array.prototype.indexOf.call(node.parentNode!.childNodes, node);

const hasContent = (element: Element): boolean =>
  !!element.textContent?.trim() || element.matches(CONTENT) || !!element.querySelector(`${CONTENT}, br, li`);

/** The rest of the line that starts at a spot in `block`, and the `<br>` or block that ends it, if one does. */
function lineFrom(block: Element, node: Node, offset: number, root: HTMLElement): { line: Range; end: Element | null } {
  const line = document.createRange();
  line.setStart(node, offset);
  const end =
    Array.from(block.querySelectorAll(`br, ${NOT_INLINE}`)).find(
      (element) =>
        !closestIn(element, '[contenteditable="false"]', root) &&
        line.comparePoint(element.parentNode!, indexOf(element)) >= 0
    ) ?? null;
  if (end) line.setEndBefore(end);
  else line.setEnd(block, block.childNodes.length);
  return { line, end };
}

/**
 * Deletes what is selected and joins the line it ends in to the block it starts in, with the caret at the join. Returns false,
 * having changed nothing, for a range Firefox handles correctly.
 */
export function joinBlocks(root: HTMLElement, selected: Range): boolean {
  if (selected.collapsed || !root.contains(selected.commonAncestorContainer)) return false;
  // Not a clone: Firefox deletes up to the old end of a selection's range when the clone's end was moved.
  const range = document.createRange();
  range.setStart(selected.startContainer, selected.startOffset);
  range.setEnd(selected.endContainer, selected.endOffset);
  // A mention or a formula is one piece: selected in part, it stays, as in other browsers.
  const [first, last] = [range.startContainer, range.endContainer].map((node) => closestIn(node, '[contenteditable]', root));
  if (first?.getAttribute('contenteditable') === 'false') range.setStartAfter(first);
  if (last?.getAttribute('contenteditable') === 'false') range.setEndBefore(last);
  if (range.collapsed) return false;
  const into = closestIn(range.startContainer, BLOCKS, root);
  const from = closestIn(range.endContainer, BLOCKS, root);
  if (!into || !from || into.tagName === from.tagName || from.contains(into)) return false;
  if (closestIn(into, BOUNDARY, root) !== closestIn(from, BOUNDARY, root)) return false;

  // Only a line with more than plain text loses anything.
  const rest = lineFrom(from, range.endContainer, range.endOffset, root).line;
  if (!rest.cloneContents().firstElementChild) return false;

  const work = range.cloneRange();
  work.deleteContents();

  // Where the text goes: behind the inline element the range started in, not inside it.
  let caretNode = range.startContainer;
  let caretOffset = range.startOffset;
  const target = document.createRange();
  target.setStart(caretNode, caretOffset);
  while (target.startContainer !== into) {
    const inline = target.startContainer;
    target.setStartAfter(inline);
    if (isBlank(inline)) {
      target.setStartBefore(inline);
      inline.parentNode!.removeChild(inline);
      caretNode = target.startContainer;
      caretOffset = target.startOffset;
    }
  }
  target.collapse(true);

  // Everything in front of the end of the range is gone: what is left of the line starts the block.
  while (from.firstChild && isBlank(from.firstChild)) from.firstChild.remove();
  const { line, end } = lineFrom(from, from, 0, root);
  const moved = line.extractContents();
  if (end?.tagName === 'BR') end.remove();
  const start = moved.firstChild;
  target.insertNode(moved);

  // The block the line came from goes when nothing is left in it, with a list or quote that only held it.
  let empty: Element | null = from;
  while (empty && empty !== root && empty !== into && !empty.contains(into) && !hasContent(empty)) {
    const parent: Element | null = empty.parentElement;
    empty.remove();
    empty = parent;
  }

  if (!caretNode.isConnected || (caretNode === into && start?.nodeType === Node.TEXT_NODE)) {
    caretNode = start!;
    caretOffset = 0;
  }
  activeSelection()?.collapse(caretNode, caretOffset);
  return true;
}

/** Joins the blocks a selection covers before `execCommand` replaces it (a paste as text). Only does so in Firefox. */
export function joinSelectedBlocks(root: HTMLElement): void {
  if (!isFirefox()) return;
  const selection = activeSelection();
  if (selection && selection.rangeCount > 0) joinBlocks(root, selection.getRangeAt(0));
}

/** The range a `beforeinput` event is about to delete, when that can join two blocks. */
function deletedRange(event: InputEvent): Range | null {
  const type = event.inputType || '';
  if (!/^(delete|insert(Text|Paragraph|LineBreak|ReplacementText|CompositionText)$)/.test(type)) return null;
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const selected = selection.getRangeAt(0);
  // Word and line deletion at the edge of a block does not join it.
  if (selected.collapsed && type !== 'deleteContentBackward' && type !== 'deleteContentForward') return null;
  const target = event.getTargetRanges?.()[0];
  if (!target || type === 'insertCompositionText') return selected.cloneRange();
  const range = document.createRange();
  range.setStart(target.startContainer, target.startOffset);
  range.setEnd(target.endContainer, target.endOffset);
  return range;
}

/**
 * Call on `beforeinput`, once the content before the edit is noted for the history. In Firefox, makes a join that
 * would lose text itself: a deletion is then complete (the event is cancelled and an `input` event follows), and what
 * the browser inserts goes in at the join. It waits until every other listener has seen the event, as a plugin may
 * cancel it to make the edit its own way (track changes).
 */
export function keepTextInFirefoxJoin(root: HTMLElement, event: InputEvent): void {
  if (!isFirefox()) return;
  // Read here: further up, an editor in a shadow root is out of sight.
  const range = deletedRange(event);
  if (!range || range.collapsed) return;
  const run = (last: Event) => {
    if (last !== event) return;
    window.removeEventListener('beforeinput', run);
    if (event.defaultPrevented) return;
    if (!joinBlocks(root, range)) return;
    if (!event.inputType.startsWith('delete')) return;
    event.preventDefault();
    root.dispatchEvent(new InputEvent('input', { inputType: event.inputType, bubbles: true, composed: true }));
  };
  window.addEventListener('beforeinput', run);
  // Someone may stop the event on its way up.
  setTimeout(() => window.removeEventListener('beforeinput', run), 0);
}
