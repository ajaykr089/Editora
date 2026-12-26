import { BLOCK_ELEMENTS } from './blockText';
import { activeSelection } from './shadowSelection';

interface Point {
  node: Node;
  offset: number;
  /** Characters of text before it. */
  text: number;
}

function textBefore(editor: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.setEnd(node, offset);
  return range.toString().length;
}

function pointAt(editor: HTMLElement, text: number, end: boolean): [Node, number] | null {
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let left = text;
  let last: Text | null = null;
  while (walker.nextNode()) {
    last = walker.currentNode as Text;
    // At the border of two texts a selection starts in the second and ends in the first.
    if (left < last.length || (end && left === last.length)) return [last, left];
    left -= last.length;
  }
  return last && [last, last.length];
}

/**
 * Runs a change that moves blocks or formatting around the same text, and leaves the same words selected (or the
 * caret where it was) after it.
 */
export function keepSelection<T>(editor: HTMLElement | null, change: () => T): T {
  const selection = activeSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!editor || !range || !editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return change();
  const collapsed = range.collapsed;
  const block = (range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer.parentElement : (range.startContainer as Element))?.closest(BLOCK_ELEMENTS);
  // An empty line has no words to find it by: the change itself knows where the caret goes.
  if (collapsed && !block?.textContent) return change();
  const save = (node: Node, offset: number): Point => ({ node, offset, text: textBefore(editor, node, offset) });
  // The start of a line has as many letters before it as the end of the line above.
  const atLineStart = collapsed && !!block && editor.contains(block) && textBefore(block as HTMLElement, range.startContainer, range.startOffset) === 0;
  const start = save(range.startContainer, range.startOffset);
  const end = save(range.endContainer, range.endOffset);

  const result = change();

  /** Beside a paragraph, where there is no line to write in: the text that was here has been put in one. */
  const isBetweenBlocks = (node: Node, offset: number) =>
    [node.childNodes[offset - 1], node.childNodes[offset]].some((child) => child instanceof Element && child.matches(BLOCK_ELEMENTS));

  const find = (point: Point, atEnd: boolean): [Node, number] | null => {
    const { node, offset, text } = point;
    const kept = node !== editor && editor.contains(node) && offset <= (node.nodeType === Node.TEXT_NODE ? (node as Text).length : node.childNodes.length) && !isBetweenBlocks(node, offset);
    return kept && textBefore(editor, node, offset) === text ? [node, offset] : pointAt(editor, text, atEnd);
  };
  const from = find(start, collapsed && !atLineStart);
  const to = collapsed ? from : find(end, true);
  if (from && to) {
    const next = document.createRange();
    next.setStart(...from);
    next.setEnd(...to);
    const current = activeSelection();
    current?.removeAllRanges();
    current?.addRange(next);
  }
  return result;
}
