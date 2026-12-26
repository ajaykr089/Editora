import type { HtmlElement, HtmlNode } from './html';

const isElement = (node: HtmlNode): node is HtmlElement => typeof node !== 'string';
const TEXT_BLOCKS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'div', 'li']);
const HOLDS_BLOCKS = new Set([...TEXT_BLOCKS, 'ul', 'ol', 'table', 'blockquote', 'figure', 'hr']);
const isTextBlock = (node: HtmlElement) =>
  TEXT_BLOCKS.has(node.tag) && !node.children.some((child) => isElement(child) && HOLDS_BLOCKS.has(child.tag));

/**
 * The document with every suggestion accepted: what was added stays, what was deleted goes, and a paragraph break that
 * was removed joins its two paragraphs, as the editor's own "Accept all" does.
 */
export function acceptChanges(root: HtmlElement): HtmlElement {
  // A table cell keeps its text to itself: `scope` starts anew in each.
  let last: HtmlElement | undefined;

  const visit = (node: HtmlElement): HtmlElement | undefined => {
    if (node.attrs['data-track-change'] === 'delete' || node.attrs['data-track-change'] === 'block-delete') return undefined;
    const isCell = node.tag === 'td' || node.tag === 'th';
    const outside = last;
    if (isCell || node.tag === 'table') last = undefined;

    const copy: HtmlElement = { tag: node.tag, attrs: node.attrs, children: [] };
    const joins = isTextBlock(node) && node.children.some((child) => isElement(child) && child.attrs['data-track-change'] === 'join');
    for (const child of node.children) {
      if (!isElement(child)) copy.children.push(child);
      else if (child.attrs['data-track-change'] !== 'join' && child.attrs['data-track-change'] !== 'split') {
        const kept = visit(child);
        if (kept) copy.children.push(kept);
      }
    }
    if (isCell || node.tag === 'table') {
      last = node.tag === 'table' ? undefined : outside;
    } else if (joins && last) {
      last.children = last.children.filter((child, index, all) => !(index === all.length - 1 && isElement(child) && child.tag === 'br'));
      last.children.push(...copy.children);
      return undefined;
    } else if (isTextBlock(node)) {
      last = copy;
    } else if ((node.tag === 'ul' || node.tag === 'ol' || node.tag === 'li') && node.children.length && !copy.children.some((child) => isElement(child) || child.trim())) {
      return undefined; // Its text went to the paragraph before it.
    } else if (node.tag === 'figure' || node.tag === 'hr') {
      last = undefined;
    }
    return copy;
  };
  return visit(root)!;
}
