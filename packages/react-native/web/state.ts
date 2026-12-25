import { isStructurallyEmpty } from '../../core/src/utils/emptyContent';
import type { BlockType, EditorState, TrackedChange } from '../src/protocol';
import { isChecked, itemAt } from './checklists';
import { mentionAt } from './mentions';
import { alignmentAt, styleAt } from './styles';
import { tableState } from './tables';
import { hasFormat } from './typing';

export const TRACK_CHANGE_SELECTOR = '[data-track-change]';

const BLOCKS: Record<string, BlockType> = {
  H1: 'heading1', H2: 'heading2', H3: 'heading3', H4: 'heading4', H5: 'heading5', H6: 'heading6', PRE: 'code',
};

const elementOf = (node: Node): Element | null => (node.nodeType === 1 ? (node as Element) : node.parentElement);

/** The element a range starts in. A selected word can start, for the browser, at the end of the text before it. */
export function firstElement(range: Range): Element | null {
  const { startContainer: node, startOffset: offset } = range;
  if (!range.collapsed && node.nodeType === 3 && offset === (node as Text).length) {
    const texts = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    texts.currentNode = node;
    const next = texts.nextNode();
    if (next && range.intersectsNode(next)) return elementOf(next);
  }
  return elementOf(node);
}

/** One entry per change: a command can mark several blocks, which are decided together. */
function countChanges(content: HTMLElement): number {
  const groups = new Set<string>();
  let single = 0;
  content.querySelectorAll(TRACK_CHANGE_SELECTOR).forEach((marker) => {
    const group = marker.getAttribute('data-track-group');
    if (group) groups.add(group);
    else single += 1;
  });
  return single + groups.size;
}

const isBlank = (text: string) => !text.replace(/\u200B/g, '');

/** Edits leave text nodes with nothing to see in them, which a caret can be behind. */
function pastBlankText(node: Node | null | undefined, step: 'nextSibling' | 'previousSibling'): Node | null | undefined {
  let current = node;
  while (current?.nodeType === 3 && isBlank((current as Text).data)) current = current[step];
  return current;
}

/** The marker the selection is in or right next to. */
export function changeAt(content: HTMLElement, range: Range | null): HTMLElement | null {
  if (!range || !content.contains(range.commonAncestorContainer)) return null;
  const { startContainer: node, startOffset: offset } = range;
  const inside = elementOf(node)?.closest<HTMLElement>(TRACK_CHANGE_SELECTOR);
  if (inside && content.contains(inside)) return inside;
  const text = node.nodeType === 3 ? (node as Text).data : null;
  const next = text === null ? node.childNodes[offset] : isBlank(text.slice(offset)) ? node.nextSibling : null;
  const previous = text === null ? node.childNodes[offset - 1] : isBlank(text.slice(0, offset)) ? node.previousSibling : null;
  const near = [pastBlankText(next, 'nextSibling'), pastBlankText(previous, 'previousSibling')];
  return (near.find((item) => item?.nodeType === 1 && (item as Element).matches(TRACK_CHANGE_SELECTOR)) as HTMLElement) ?? null;
}

function objectOf(marker: HTMLElement): TrackedChange['object'] {
  if (marker.matches('table, .rte-table-wrapper')) return 'table';
  // Of a cell that is only changed (merged, made a header), 'column' would say too much.
  if (/--(insert|delete)/.test(marker.className)) {
    if (marker.matches('tr, thead, tbody')) return 'row';
    if (marker.matches('td, th')) return 'column';
  }
  if (marker.querySelector('audio')) return 'audio';
  if (marker.matches('figure') || marker.querySelector('img, video, iframe')) return marker.querySelector('video, iframe') ? 'video' : 'picture';
  return marker.matches('a.rte-file') || marker.querySelector('a.rte-file') ? 'file' : null;
}

/** The cells of a table one after another, not as one word. */
function textOf(marker: HTMLElement): string {
  const cells = marker.matches('td, th') ? [] : [...marker.querySelectorAll('td, th')];
  const parts = cells.length ? cells : [marker];
  return parts.map((part) => part.textContent?.replace(/\u200B/g, '').trim()).filter(Boolean).join(', ');
}

function describe(marker: HTMLElement): TrackedChange {
  const kind = marker.getAttribute('data-track-change') as TrackedChange['kind'];
  return {
    // A whole new block, such as a picture, is something added.
    kind: kind === 'block' && marker.classList.contains('rte-track-block--insert') ? 'insert' : kind,
    object: objectOf(marker),
    author: marker.getAttribute('data-track-author')?.trim() || 'Unknown author',
    time: marker.getAttribute('data-track-time') || null,
    text: textOf(marker).slice(0, 200),
  };
}

export function readState(
  content: HTMLElement,
  range: Range | null,
  tapped: HTMLElement | null,
  triggers = '',
): Omit<EditorState, 'image' | 'media' | 'playing' | 'crop' | 'uploading' | 'comment'> {
  const start = range && content.contains(range.startContainer) ? firstElement(range) : null;
  const within = (selector: string) => {
    const found = start?.closest(selector);
    return found && content.contains(found) && found !== content ? found : null;
  };
  const list = within('ul, ol');
  const item = itemAt(content, range);
  const block = within('h1, h2, h3, h4, h5, h6, pre');
  const change = tapped ?? changeAt(content, range);
  const typed = document.activeElement === content && content.contentEditable === 'true' ? mentionAt(content, range, triggers) : null;
  return {
    editable: content.contentEditable === 'true',
    focused: document.activeElement === content,
    empty: isStructurallyEmpty(content),
    // These also know what the next typed letter will be, which the document does not show yet.
    bold: hasFormat('bold') && !(((block && block.tagName !== 'PRE') || within('th')) && !within('strong, b')),
    // A quote is drawn so.
    italic: hasFormat('italic') && !(within('blockquote') && !within('em, i, [style*=\"italic\"]')),
    underline: hasFormat('underline'),
    strikethrough: hasFormat('strikethrough'),
    block: (block && BLOCKS[block.tagName]) || 'paragraph',
    bulletList: list?.tagName === 'UL' && !item,
    orderedList: list?.tagName === 'OL',
    checklist: !!item,
    checked: !!item && isChecked(item),
    blockquote: Boolean(within('blockquote')),
    color: styleAt(content, start, 'color'),
    highlight: styleAt(content, start, 'highlight'),
    align: alignmentAt(content, start),
    link: within('a[href]')?.getAttribute('href') ?? null,
    table: tableState(content, range),
    mention: typed && { trigger: typed.trigger, query: typed.query },
    trackChanges: content.getAttribute('data-track-changes') === 'true',
    changeCount: countChanges(content),
    change: change ? describe(change) : null,
  };
}
