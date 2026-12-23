import { recordDomHistory } from './historyHelpers';
import { activeSelection } from './shadowSelection';

/**
 * Gives the selected words one style (their font, size or colour) and nothing around them, as one step of the history.
 * The browsers' own commands for this differ in what they write, and in what they do with words that have the style.
 */

/** Text between table rows or list items is no text. */
const NO_TEXT = /^(UL|OL|DL|TABLE|THEAD|TBODY|TFOOT|TR|COLGROUP)$/;

/** The classes earlier versions put on these spans. */
const OLD_CLASS = /^rte-(font-family|text-color|bg-color)$/;

const styleOnly = (element: Element | null): element is HTMLElement =>
  !!element && element.tagName === 'SPAN' && Array.from(element.attributes).every(({ name, value }) => name === 'style' || (name === 'class' && OLD_CLASS.test(value)));

const onlyText = (element: Element, text: Text): boolean => Array.from(element.childNodes).every((node) => node === text || (node instanceof Text && !node.data));

/** The selected text, cut at the ends of the selection. What cannot be edited (a merge tag, a formula) is left out. */
function selectedText(editor: HTMLElement, range: Range): Text[] {
  const { startContainer, startOffset, endContainer, endOffset } = range;
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const found: { node: Text; start: number; end: number }[] = [];
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const parent = node.parentElement!;
    if (!range.intersectsNode(node) || parent.closest('[contenteditable]')?.getAttribute('contenteditable') === 'false') continue;
    if (!node.data.trim() && (NO_TEXT.test(parent.tagName) || parent === editor)) continue;
    const start = node === startContainer ? startOffset : 0;
    const end = node === endContainer ? endOffset : node.data.length;
    if (start < end) found.push({ node, start, end });
  }
  return found.map(({ node, start, end }) => {
    if (end < node.data.length) node.splitText(end);
    return start > 0 ? node.splitText(start) : node;
  });
}

function giveStyle(editor: HTMLElement, nodes: Text[], sample: HTMLElement, property: string, value: string): void {
  const spans = nodes.map((node) => {
    const parent = node.parentElement!;
    const span = styleOnly(parent) && onlyText(parent, node) ? parent : (sample.cloneNode() as HTMLElement);
    if (span !== parent) {
      node.before(span);
      span.append(node);
    }
    span.removeAttribute('class');
    span.style.setProperty(property, value);
    return span;
  });

  // Older spans around words that all have the new style say nothing any more.
  const chosen = new Set(nodes);
  const own = new Set(spans);
  const older = new Set<HTMLElement>();
  spans.forEach((span) => {
    for (let up = span.parentElement; up && up !== editor; up = up.parentElement) if (up.tagName === 'SPAN' && up.style.getPropertyValue(property)) older.add(up);
  });
  older.forEach((span) => {
    if (own.has(span)) return;
    const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) if ((walker.currentNode as Text).data && !chosen.has(walker.currentNode as Text)) return;
    span.style.removeProperty(property);
    if (span.getAttribute('style')) return;
    span.removeAttribute('style');
    if (styleOnly(span)) span.replaceWith(...Array.from(span.childNodes));
  });

  spans.forEach((span, index) => {
    const previous = spans[index - 1];
    if (!previous || span === previous || span.previousSibling !== previous || !styleOnly(span) || !styleOnly(previous)) return;
    if (span.getAttribute('style') !== previous.getAttribute('style')) return;
    previous.append(...Array.from(span.childNodes));
    span.remove();
    spans[index] = previous;
  });
}

/** Inline elements a style can sit on. A paragraph's own style is the paragraph's, not these words'. */
const INLINE = /^(SPAN|FONT|MARK|A|B|STRONG|I|EM|U|INS|S|STRIKE|DEL|SUB|SUP|SMALL|CODE)$/;

/** Takes `property` off `node` alone: what surrounds it in the elements that carry the style keeps it. */
function clearStyle(editor: HTMLElement, node: Text, property: string): void {
  const carries = (element: HTMLElement) =>
    INLINE.test(element.tagName) &&
    (!!element.style.getPropertyValue(property) ||
      (property === 'background-color' && element.tagName === 'MARK') ||
      (property === 'color' && element.tagName === 'FONT' && element.hasAttribute('color')));
  const cutOff = (element: HTMLElement, side: 'before' | 'after') => {
    const range = document.createRange();
    range.selectNodeContents(element);
    if (side === 'before') range.setEndBefore(node);
    else range.setStartAfter(node);
    const contents = range.cloneContents();
    if (!contents.textContent && !contents.querySelector('img, br, [contenteditable]')) return;
    const rest = element.cloneNode() as HTMLElement;
    rest.removeAttribute('id');
    rest.append(range.extractContents());
    element[side](rest);
  };
  for (let element = node.parentElement; element && element !== editor; ) {
    const parent: HTMLElement | null = element.parentElement;
    if (carries(element)) {
      cutOff(element, 'before');
      cutOff(element, 'after');
      element.style.removeProperty(property);
      if (property === 'color') element.removeAttribute('color');
      if (!element.getAttribute('style')) element.removeAttribute('style');
      if (element.tagName === 'SPAN') element.classList.remove('rte-text-color', 'rte-bg-color');
      if (!element.getAttribute('class')) element.removeAttribute('class');
      if (/^(SPAN|MARK|FONT)$/.test(element.tagName) && !element.attributes.length) {
        element.replaceWith(...Array.from(element.childNodes));
      }
    }
    element = parent;
  }
}

/**
 * `false` when nothing is selected in an editor that can be edited, or the value is not one the style can have.
 * An empty value takes the style off the selected words.
 */
export function applyInlineStyle(property: string, value: string): boolean {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  const common = range.commonAncestorContainer;
  const editor = (common instanceof HTMLElement ? common : common.parentElement)?.closest<HTMLElement>('.rte-content, .editora-content');
  if (!editor || editor.getAttribute('contenteditable') === 'false') return false;
  const sample = document.createElement('span');
  sample.style.setProperty(property, value);
  if (value && !sample.style.getPropertyValue(property)) return false;

  const beforeHTML = editor.innerHTML;
  const nodes = selectedText(editor, range);
  if (nodes.length === 0) return false;

  if (value) giveStyle(editor, nodes, sample, property, value);
  else nodes.forEach((node) => clearStyle(editor, node, property));

  const last = nodes[nodes.length - 1];
  range.setStart(nodes[0], 0);
  range.setEnd(last, last.data.length);
  editor.focus({ preventScroll: true });
  selection.removeAllRanges();
  selection.addRange(range);

  if (editor.innerHTML !== beforeHTML) {
    recordDomHistory(editor, beforeHTML);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }
  return true;
}
