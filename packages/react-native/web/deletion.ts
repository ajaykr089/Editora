const elementOf = (node: Node): Element => (node instanceof Element ? node : node.parentElement!);

/** Where a key that deletes was pressed, or null when it is to delete what is selected. */
export function caretOfDeletion(content: HTMLElement, event: InputEvent): Range | null {
  const selection = document.getSelection();
  if (!event.inputType.startsWith('delete') || !event.cancelable || !selection?.rangeCount) return null;
  const range = selection.getRangeAt(0).cloneRange();
  return range.collapsed && content.contains(range.startContainer) ? range : null;
}

const STRUCK_OUT = '[data-track-change="delete"]';
const LINE = 'p, h1, h2, h3, h4, h5, h6, pre';

/**
 * Puts new nodes in the place of the line `place` is in, and of the text in it. Returns what `place` is now.
 * The elements within the line stay, as others may know them.
 */
export function renewed(content: HTMLElement, place: Node): Node {
  return renewedLine(content, place, [place])[0];
}

/** As renewed(). Returns what `known` are now. */
function renewedLine(content: HTMLElement, place: Node, known: Node[]): Node[] {
  const element = place instanceof Element ? place : place.parentElement!;
  const line = element.closest(LINE);
  const around = line && content.contains(line) ? line : element;
  const now = [...known];
  const renew = (node: ChildNode) => {
    const copy = node.cloneNode(false);
    while (node.firstChild) copy.appendChild(node.firstChild);
    node.replaceWith(copy);
    known.forEach((other, i) => {
      if (node === other) now[i] = copy;
    });
  };
  const walker = document.createTreeWalker(around, NodeFilter.SHOW_ALL);
  const leaves: ChildNode[] = [];
  while (walker.nextNode()) if (walker.currentNode instanceof Text || walker.currentNode.nodeName === 'BR') leaves.push(walker.currentNode as ChildNode);
  leaves.forEach(renew);
  if (around === line) renew(line);
  return now;
}

/**
 * Runs `then` once the WebView is done with a deletion that was cancelled: it moves the caret after its own input event.
 * By then track changes is done with the word before, too. Other browsers send no such event for what was cancelled.
 */
export function afterDeletion(then: () => void): void {
  const run = () => {
    clearTimeout(late);
    window.removeEventListener('input', finished, true);
    then();
  };
  const finished = ({ isTrusted }: Event) => {
    if (isTrusted) setTimeout(run, 0);
  };
  const late = setTimeout(run, 40);
  window.addEventListener('input', finished, true);
}

/** Presses the key that deletes, with the caret there. */
export function pressAt(content: HTMLElement, node: Node, offset: number, inputType: string): void {
  document.getSelection()!.collapse(node, offset);
  const event = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType });
  if (content.dispatchEvent(event)) document.execCommand(inputType.endsWith('Forward') ? 'forwardDelete' : 'delete');
}

/** What `known` are once the lines of the two ends are renewed. */
function renewedEnds(content: HTMLElement, ends: Node[], known = ends): Node[] {
  return ends.reduce((now, end) => (content.contains(end) ? renewedLine(content, end, now) : now), known);
}

/**
 * Makes one key press at a caret of what Google's keyboard does instead at the edge of a paragraph.
 *
 * It does not press Backspace there: it selects back to the end of the text before, across the boundary, and deletes
 * that. Nothing is in such a selection. Android's WebView then deletes between the two ends it knows from before, even
 * when the event is cancelled, and moves the caret to the first of them. It leaves nodes alone that are no longer in the
 * document, so the lines of both ends are replaced, and the key is pressed again
 * at the caret afterwards.
 */
export function pressDeletionAtCaret(content: HTMLElement): void {
  window.addEventListener(
    'beforeinput',
    (event) => {
      const selection = document.getSelection();
      if (!/^deleteContent(Backward|Forward)$/.test(event.inputType) || !event.cancelable || !selection?.rangeCount) return;
      const range = selection.getRangeAt(0).cloneRange();
      const { startContainer: start, startOffset, endContainer: end, endOffset } = range;
      if (start === end || start.contains(end) || end.contains(start) || !content.contains(range.commonAncestorContainer)) return;
      if (range.toString().replace(/[\u200B\uFEFF\s]/g, '')) return;
      if (range.cloneContents().querySelector('img, video, audio, iframe, hr')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const forward = event.inputType.endsWith('Forward');
      const [first, last] = renewedEnds(content, [start, end]);
      const near = document.createRange();
      near.setStart(forward ? first : last, forward ? startOffset : endOffset);
      afterDeletion(() => {
        if (content.contains(near.startContainer)) pressAt(content, near.startContainer, near.startOffset, event.inputType);
      });
    },
    true,
  );
}

/**
 * Keeps what was selected when deleting it was cancelled, as track changes does to strike it out. Android's WebView deletes
 * it all the same when Google's keyboard asked: see pressDeletionAtCaret().
 *
 * The keyboard goes on as if the text were gone. In front of what is struck out, that is true of all there is before the
 * caret. Behind it, the next word was typed twice, and Backspace did nothing.
 */
export function keepCancelledDeletion(content: HTMLElement): void {
  if (/Apple/.test(navigator.vendor)) return;
  let ends: Node[] = [];
  let from = 0;
  const selected = () => {
    const selection = document.getSelection();
    return selection?.rangeCount ? selection.getRangeAt(0) : null;
  };
  window.addEventListener(
    'beforeinput',
    (event) => {
      const range = selected();
      const deletes = event.isTrusted && event.cancelable && event.inputType.startsWith('delete');
      ends = deletes && range && !range.collapsed && content.contains(range.commonAncestorContainer) ? [range.startContainer, range.endContainer] : [];
      if (range) from = range.startOffset;
      // It selects the one character that Backspace is to delete, also when that is struck out already.
      if (!ends.length || !ends.every((end) => elementOf(end).closest(STRUCK_OUT))) return;
      range!.collapse(!event.inputType.endsWith('Forward'));
      document.getSelection()!.collapse(range!.startContainer, range!.startOffset);
    },
    true,
  );
  // After everyone who may cancel it.
  window.addEventListener('beforeinput', (event) => {
    const range = selected();
    if (!event.defaultPrevented || !ends.length || !range) return;
    // Still selected: it was not struck out, but may not be changed.
    const known: [Node, number][] = range.collapsed ? [[ends[0], from]] : [[range.startContainer, range.startOffset], [range.endContainer, range.endOffset]];
    const places = renewedEnds(content, ends, known.map(([node]) => node));
    const [start, startOffset, end, endOffset] = [places[0], known[0][1], places[places.length - 1], known[known.length - 1][1]];
    ends = [];
    const select = () => {
      const now = selected();
      if (!content.contains(start) || !content.contains(end)) return;
      if (now?.startContainer === start && now.startOffset === startOffset && now.endContainer === end && now.endOffset === endOffset) return;
      document.getSelection()!.setBaseAndExtent(start, startOffset, end, endOffset);
    };
    select();
    afterDeletion(select);
  });
}
