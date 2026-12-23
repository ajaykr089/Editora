import { BLOCK_ELEMENTS } from './blockText';

const LEAF = 'br,img,video,audio,iframe,hr,input,svg';

/**
 * What a selection was meant to be. A triple click in Chrome and Safari, and Shift+Down, select up to the start of the
 * next paragraph, with nothing of it: a command must not change that paragraph too.
 */
export function meantRange(range: Range): Range {
  if (range.collapsed) return range;
  const { endContainer } = range;
  const block = (endContainer.nodeType === Node.ELEMENT_NODE ? (endContainer as Element) : endContainer.parentElement)?.closest(BLOCK_ELEMENTS);
  if (!block || block.contains(range.startContainer)) return range;
  const reached = range.cloneRange();
  reached.setStart(block, 0);
  if (reached.toString() || reached.cloneContents().querySelector(LEAF)) return range;

  const walker = document.createTreeWalker(block.ownerDocument, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) => (node.nodeType === Node.TEXT_NODE ? !!(node as Text).data.trim() : (node as Element).matches(LEAF)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
  });
  walker.currentNode = block;
  const last = walker.previousNode();
  const meant = range.cloneRange();
  if (!last || !range.intersectsNode(last)) meant.collapse(true);
  else if (last.nodeType === Node.TEXT_NODE) meant.setEnd(last, (last as Text).length);
  else if (last.nodeName === 'BR') meant.setEndBefore(last);
  else meant.setEndAfter(last);
  return meant;
}
