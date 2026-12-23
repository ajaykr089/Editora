import { meantRange } from './meantRange';

/** Where new blocks go: next to the block the caret is in, never inside a paragraph or between list items. */
export function getInsertionBlock(node: Node, editor: HTMLElement): HTMLElement | null {
  let current: Node | null = node;
  while (current && current !== editor) {
    const parent: Node | null = current.parentNode;
    if (current.nodeType === Node.ELEMENT_NODE && (parent === editor || /^(TD|TH|BLOCKQUOTE|SECTION|ARTICLE|DIV)$/.test(parent?.nodeName || ''))) return current as HTMLElement;
    current = parent;
  }
  return null;
}

/** A line with nothing on it: a new block takes its place. */
export const isEmptyParagraph = (element: HTMLElement): boolean =>
  /^(P|DIV)$/.test(element.tagName) && !element.textContent?.trim() && !element.querySelector('img, video, audio, iframe, table, hr, input, svg');

/**
 * The blocks a selection runs over that carry its text: the paragraphs in a quote and not the quote as well, a list
 * item and not the items nested in it.
 */
export function selectedTextBlocks(editor: HTMLElement, selected: Range, tags: string): HTMLElement[] {
  const range = meantRange(selected);
  const own = (element: Element | null | undefined): element is HTMLElement => !!element && element !== editor && editor.contains(element);
  if (range.collapsed) {
    const { startContainer } = range;
    const block = (startContainer.nodeType === Node.ELEMENT_NODE ? (startContainer as Element) : startContainer.parentElement)?.closest(tags);
    return own(block) ? [block] : [];
  }
  const blocks = Array.from(editor.querySelectorAll<HTMLElement>(tags)).filter((element) => range.intersectsNode(element));
  const text = blocks.filter((element) => !Array.from(element.children).some((child) => child.matches(tags)));
  return text.filter((element) => !text.some((other) => other !== element && other.contains(element)));
}
