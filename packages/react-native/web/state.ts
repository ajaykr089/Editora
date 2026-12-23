import type { BlockType, EditorState, TrackedChange } from '../src/protocol';

export const TRACK_CHANGE_SELECTOR = '[data-track-change]';

const BLOCKS: Record<string, BlockType> = {
  H1: 'heading1', H2: 'heading2', H3: 'heading3', H4: 'heading4', H5: 'heading5', H6: 'heading6', PRE: 'code',
};

const elementOf = (node: Node): Element | null => (node.nodeType === 1 ? (node as Element) : node.parentElement);

/** The element a range starts in. A selected word can start, for the browser, at the end of the text before it. */
function firstElement(range: Range): Element | null {
  const { startContainer: node, startOffset: offset } = range;
  if (!range.collapsed && node.nodeType === 3 && offset === (node as Text).length) {
    const texts = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
    texts.currentNode = node;
    const next = texts.nextNode();
    if (next && range.intersectsNode(next)) return elementOf(next);
  }
  return elementOf(node);
}

function commandState(command: string): boolean {
  try {
    return document.queryCommandState(command);
  } catch {
    return false;
  }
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

/** The marker the selection is in or right next to. */
export function changeAt(content: HTMLElement, range: Range | null): HTMLElement | null {
  if (!range || !content.contains(range.commonAncestorContainer)) return null;
  const { startContainer: node, startOffset: offset } = range;
  const inside = elementOf(node)?.closest<HTMLElement>(TRACK_CHANGE_SELECTOR);
  if (inside && content.contains(inside)) return inside;
  const near =
    node.nodeType === 3
      ? [offset === (node as Text).length ? node.nextSibling : null, offset === 0 ? node.previousSibling : null]
      : [node.childNodes[offset], node.childNodes[offset - 1]];
  return (near.find((item) => item?.nodeType === 1 && (item as Element).matches(TRACK_CHANGE_SELECTOR)) as HTMLElement) ?? null;
}

function describe(marker: HTMLElement): TrackedChange {
  return {
    kind: marker.getAttribute('data-track-change') as TrackedChange['kind'],
    author: marker.getAttribute('data-track-author')?.trim() || 'Unknown author',
    time: marker.getAttribute('data-track-time') || null,
    text: (marker.textContent ?? '').trim().slice(0, 200),
  };
}

export function readState(
  editor: { value: string },
  content: HTMLElement,
  range: Range | null,
  tapped: HTMLElement | null,
): EditorState {
  const start = range && content.contains(range.startContainer) ? firstElement(range) : null;
  const within = (selector: string) => {
    const found = start?.closest(selector);
    return found && content.contains(found) && found !== content ? found : null;
  };
  const list = within('ul, ol');
  const block = within('h1, h2, h3, h4, h5, h6, pre');
  const suggestion = changeAt(content, range);
  const change = tapped ?? suggestion;
  return {
    focused: document.activeElement === content,
    empty: editor.value === '',
    // These also know what the next typed letter will be, which the document does not show yet.
    bold: commandState('bold') && !(block && block.tagName !== 'PRE' && !within('strong, b')),
    italic: commandState('italic'),
    // Links and suggestions are drawn underlined or struck through; that is not the text's formatting.
    underline: commandState('underline') && !((within('a') || suggestion?.matches('.rte-track-insert')) && !within('u')),
    strikethrough: commandState('strikeThrough') && !(suggestion?.matches('.rte-track-delete') && !within('s, strike, del')),
    block: (block && BLOCKS[block.tagName]) || 'paragraph',
    bulletList: list?.tagName === 'UL',
    orderedList: list?.tagName === 'OL',
    blockquote: Boolean(within('blockquote')),
    link: within('a[href]')?.getAttribute('href') ?? null,
    trackChanges: content.getAttribute('data-track-changes') === 'true',
    changeCount: countChanges(content),
    change: change ? describe(change) : null,
  };
}
