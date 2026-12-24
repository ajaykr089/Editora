/**
 * Where a key that deletes was pressed, or null when it is to delete what is selected.
 *
 * Google's keyboard does not press Backspace at the start of a paragraph: it selects back to the end of the text before,
 * across the boundary, and deletes that. Nothing is in such a selection. It stands for a caret at its near end.
 */
export function caretOfDeletion(content: HTMLElement, event: InputEvent): Range | null {
  const selection = document.getSelection();
  if (!event.inputType.startsWith('delete') || !event.cancelable || !selection?.rangeCount) return null;
  const range = selection.getRangeAt(0).cloneRange();
  if (!content.contains(range.commonAncestorContainer)) return null;
  if (range.collapsed) return range;
  if (range.startContainer === range.endContainer || range.toString().replace(/[\u200B\uFEFF\s]/g, '')) return null;
  if (range.cloneContents().querySelector('img, video, audio, iframe, hr')) return null;
  range.collapse(event.inputType.endsWith('Forward'));
  return range;
}

/**
 * Puts a copy of `block` in its place, and returns what `nodes` in it are in the copy.
 *
 * Android's WebView deletes what Google's keyboard selected even when the event is cancelled: it knows the two ends
 * from before. Nodes that are no longer in the document are left alone.
 */
export function swapped(block: Element, ...nodes: Node[]): Node[] {
  const copy = block.cloneNode(true) as Element;
  const found = nodes.map((node) => {
    const path: number[] = [];
    for (let at = node; at !== block; at = at.parentNode!) path.unshift(Array.prototype.indexOf.call(at.parentNode!.childNodes, at));
    return path.reduce<Node>((at, index) => at.childNodes[index], copy);
  });
  block.replaceWith(copy);
  return found;
}
