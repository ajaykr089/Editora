import { activeSelection } from '../ui/shadowSelection';
/**
 * The selection as character offsets of an element's text, so it can be put back after the element's content has
 * been replaced (the nodes it pointed into are gone by then).
 */

export interface TextOffsets {
  start: number;
  end: number;
  /**
   * For a caret on an empty line: which of the line breaks (`<br>`) it is at, and how many there are. Characters cannot
   * tell that line from the end of the text before it.
   */
  line?: { index: number; count: number };
}

function textOffset(root: HTMLElement, node: Node, offset: number): number {
  const range = document.createRange();
  range.selectNodeContents(root);
  range.setEnd(node, offset);
  return range.toString().length;
}

function pointAt(root: HTMLElement, offset: number): { node: Node; offset: number } {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, offset);
  let last: Text | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    last = text;
    if (remaining <= text.data.length) return { node: text, offset: remaining };
    remaining -= text.data.length;
  }
  return last ? { node: last, offset: last.data.length } : { node: root, offset: root.childNodes.length };
}

/** The placeholder `<br>` of the empty line a caret is on. */
function emptyLineAt(root: HTMLElement, range: Range): Element | null {
  if (!range.collapsed || range.startContainer.nodeType === Node.TEXT_NODE) return null;
  const { startContainer, startOffset } = range;
  // Before or after it, or in the block that holds it, however deep.
  let node: Node | null = startContainer.childNodes[startOffset] ?? startContainer.lastChild;
  if (node && startContainer === root && node.nodeName !== 'BR') return null;
  while (node?.firstChild) node = node.firstChild;
  if (node?.nodeName !== 'BR') return null;
  const block = node.parentElement?.closest('p, li, h1, h2, h3, h4, h5, h6, pre, blockquote, td, th, div');
  return block && !block.textContent?.replace(/[\u200B\uFEFF]/g, '') ? (node as Element) : null;
}

/** The selection inside `root` as character offsets of its text, or null when the selection is elsewhere. */
export function saveSelectionOffsets(root: HTMLElement): TextOffsets | null {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  try {
    const offsets: TextOffsets = {
      start: textOffset(root, range.startContainer, range.startOffset),
      end: textOffset(root, range.endContainer, range.endOffset),
    };
    const line = emptyLineAt(root, range);
    if (line) {
      const breaks = Array.from(root.querySelectorAll('br'));
      offsets.line = { index: breaks.indexOf(line as HTMLBRElement), count: breaks.length };
    }
    return offsets;
  } catch {
    return null;
  }
}

/** Puts a selection saved by `saveSelectionOffsets` back on the same characters of the (replaced) content. */
export function restoreSelectionOffsets(root: HTMLElement, offsets: TextOffsets | null): void {
  const selection = activeSelection();
  if (!offsets || !selection) return;
  try {
    const start = pointAt(root, offsets.start);
    const end = offsets.end === offsets.start ? start : pointAt(root, offsets.end);
    const range = document.createRange();
    const breaks = offsets.line ? root.querySelectorAll('br') : null;
    if (offsets.line && breaks?.length === offsets.line.count) {
      range.setStartBefore(breaks[offsets.line.index]);
      range.collapse(true);
    } else {
      range.setStart(start.node, start.offset);
      range.setEnd(end.node, end.offset);
    }
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // The text changed too much to find the same place again; leave the browser's caret.
  }
}
