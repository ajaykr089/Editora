/** Where a key that deletes was pressed, or null when it is to delete what is selected. */
export function caretOfDeletion(content: HTMLElement, event: InputEvent): Range | null {
  const selection = document.getSelection();
  if (!event.inputType.startsWith('delete') || !event.cancelable || !selection?.rangeCount) return null;
  const range = selection.getRangeAt(0).cloneRange();
  return range.collapsed && content.contains(range.startContainer) ? range : null;
}

const LINE = 'p, h1, h2, h3, h4, h5, h6, pre';

/**
 * Puts new nodes in the place of the line `place` is in, and of the text in it. Returns what `place` is now.
 * The elements within the line stay, as others may know them.
 */
export function renewed(content: HTMLElement, place: Node): Node {
  const element = place instanceof Element ? place : place.parentElement!;
  const line = element.closest(LINE);
  const around = line && content.contains(line) ? line : element;
  let now = place;
  const renew = (node: ChildNode) => {
    const copy = node.cloneNode(false);
    while (node.firstChild) copy.appendChild(node.firstChild);
    node.replaceWith(copy);
    if (node === place) now = copy;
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
      const [first, last] = [renewed(content, start), renewed(content, end)];
      const near = document.createRange();
      near.setStart(forward ? first : last, forward ? startOffset : endOffset);
      afterDeletion(() => {
        if (content.contains(near.startContainer)) pressAt(content, near.startContainer, near.startOffset, event.inputType);
      });
    },
    true,
  );
}
