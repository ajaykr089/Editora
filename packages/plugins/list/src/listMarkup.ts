/** Blocks that can only hold text, so a list the browser puts in one has to come out. */
const TEXT_ONLY_BLOCK = /^(P|H[1-6]|PRE)$/;
const KEEPS_ITS_BLOCK = /^(H[1-6]|PRE)$/;

/**
 * Some browsers answer `insertUnorderedList` / `insertOrderedList` on a paragraph, a heading or preformatted text
 * with the list *inside* it (`<p><ul>...</ul></p>`, `<h2><ul>...</ul></h2>`). That is not valid HTML: the next
 * time the content is parsed the block closes in front of the list, leaving an empty block before it and another
 * after it (and the heading's look is lost). This lifts every list out of the block it was put in (text that sat
 * beside it keeps a block of its own) and leaves the caret where it was. A heading or `<pre>` goes into each item
 * (`<ul><li><h2>...</h2></li></ul>`), so the items keep its look and switching the list off gives the block back.
 */
export function liftListsOutOfParagraphs(root: HTMLElement): void {
  const lists = Array.from(root.querySelectorAll('ul, ol')).filter(
    (list) => TEXT_ONLY_BLOCK.test(list.parentElement?.tagName ?? '') && root.contains(list.parentElement),
  );
  if (lists.length === 0) return;

  const selection = root.ownerDocument.defaultView?.getSelection() ?? null;
  // Plain values, not a Range: a Range is live and moves with the nodes that are about to be moved.
  const current = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const saved =
    current && root.contains(current.commonAncestorContainer)
      ? {
          startContainer: current.startContainer,
          startOffset: current.startOffset,
          endContainer: current.endContainer,
          endOffset: current.endOffset,
        }
      : null;

  lists.forEach((list) => {
    const paragraph = list.parentElement as HTMLElement | null;
    // An earlier list of the same block may already have replaced it.
    if (!paragraph || !TEXT_ONLY_BLOCK.test(paragraph.tagName) || !paragraph.parentNode) return;
    if (KEEPS_ITS_BLOCK.test(paragraph.tagName)) wrapItemsIn(list, paragraph);

    const parent = paragraph.parentNode;
    const before: Node[] = [];
    const after: Node[] = [];
    let seenList = false;
    Array.from(paragraph.childNodes).forEach((child) => {
      if (child === list) {
        seenList = true;
      } else if (seenList) {
        after.push(child);
      } else {
        before.push(child);
      }
    });

    // Whitespace around the list is not content: do not keep a paragraph for it.
    const hasContent = (nodes: Node[]) =>
      nodes.some((node) => (node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '').trim() !== '' : true));

    const made: HTMLElement[] = [];
    const makeParagraph = (nodes: Node[]) => {
      const copy = paragraph.cloneNode(false) as HTMLElement;
      copy.removeAttribute('id');
      nodes.forEach((node) => copy.appendChild(node));
      made.push(copy);
      return copy;
    };

    if (hasContent(before)) parent.insertBefore(makeParagraph(before), paragraph);
    parent.insertBefore(list, paragraph);
    if (hasContent(after)) parent.insertBefore(makeParagraph(after), paragraph);
    parent.removeChild(paragraph);

    // The block's id (a heading a table of contents links to) stays on the first block that came from it.
    const id = paragraph.getAttribute('id');
    if (id) {
      const first = [made[0], list.querySelector(paragraph.tagName)].filter((node): node is HTMLElement => !!node)
        .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
      first?.setAttribute('id', id);
    }
  });

  // Moving nodes collapses a selection that was inside them; put it back.
  if (saved && selection && root.contains(saved.startContainer) && root.contains(saved.endContainer)) {
    const range = root.ownerDocument.createRange();
    range.setStart(saved.startContainer, saved.startOffset);
    range.setEnd(saved.endContainer, saved.endOffset);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

/** Puts the text of each item of `list` into a copy of `block` (nested lists stay beside it, in the item). */
function wrapItemsIn(list: Element, block: HTMLElement): void {
  Array.from(list.children).forEach((item) => {
    if (item.tagName !== 'LI') return;
    let wrapper: HTMLElement | null = null;
    Array.from(item.childNodes).forEach((child) => {
      const isList = child instanceof HTMLElement && /^(UL|OL)$/.test(child.tagName);
      if (isList) {
        wrapper = null;
        return;
      }
      if (!wrapper) {
        wrapper = block.cloneNode(false) as HTMLElement;
        wrapper.removeAttribute('id'); // an id names one element: the caller gives it to the first copy
        item.insertBefore(wrapper, child);
      }
      wrapper.appendChild(child);
    });
    if (!item.firstChild) item.appendChild(block.cloneNode(false)).appendChild(item.ownerDocument.createElement('br'));
  });
}

/** A paragraph with nothing in it at all: no text, no placeholder `<br>`, no element. */
function isEmptyParagraph(node: Node | null): node is HTMLElement {
  return (
    node instanceof HTMLElement &&
    node.tagName === 'P' &&
    (node.textContent ?? '') === '' &&
    node.querySelector('*') === null
  );
}

/**
 * Making a paragraph a list splits it, and Chromium leaves an empty `<p></p>` where it split: one in front of
 * the list and one behind it. They have no height, so the document looks right, but they are stray blocks that
 * the caret and the next block command trip over. A blank line the user typed has its placeholder `<br>` and is
 * not touched: only a paragraph with nothing in it that sits right beside a list goes.
 */
export function removeEmptyParagraphsAroundLists(root: HTMLElement): void {
  const neighbour = (from: Node, direction: 'previousSibling' | 'nextSibling'): Node | null => {
    let node = from[direction];
    // Whitespace between blocks is not a block.
    while (node && node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() === '') node = node[direction];
    return node;
  };

  root.querySelectorAll('ul, ol').forEach((list) => {
    if (list.parentNode !== root && list.parentElement?.closest('ul, ol')) return;

    for (const direction of ['previousSibling', 'nextSibling'] as const) {
      let next = neighbour(list, direction);
      while (isEmptyParagraph(next)) {
        const empty = next;
        next = neighbour(empty, direction);
        empty.parentNode?.removeChild(empty);
      }
    }
  });
}

const CARET_BLOCKS = /^(P|LI|H[1-6]|BLOCKQUOTE|PRE|DIV|TD|TH)$/;

function caretBlockOf(root: HTMLElement, node: Node | null): HTMLElement | null {
  let current: Node | null = node;
  while (current && current !== root) {
    if (current instanceof HTMLElement && CARET_BLOCKS.test(current.tagName)) return current;
    current = current.parentNode;
  }
  return null;
}

/** How many characters of text lie between the start of the caret's block and the caret; null if not a plain caret. */
export function getCaretOffsetInBlock(root: HTMLElement): number | null {
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return null;

  const range = selection.getRangeAt(0);
  if (!root.contains(range.startContainer)) return null;
  const block = caretBlockOf(root, range.startContainer);
  if (!block) return null;

  const head = root.ownerDocument.createRange();
  head.selectNodeContents(block);
  head.setEnd(range.startContainer, range.startOffset);
  return head.toString().length;
}

/**
 * Puts the caret back at a character offset of the block it is in. Turning a line into a list item leaves the caret
 * at the start of the item (the browser moves it to the element, in front of the text), so a word typed next went
 * in front of the line instead of after it.
 */
export function restoreCaretOffsetInBlock(root: HTMLElement, offset: number): void {
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return;

  const current = selection.getRangeAt(0);
  if (!root.contains(current.startContainer)) return;
  const block = caretBlockOf(root, current.startContainer);
  if (!block) return;

  const walker = root.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, offset);
  let last: Text | null = null;
  let node: Node | null;
  const range = root.ownerDocument.createRange();
  while ((node = walker.nextNode())) {
    const text = node as Text;
    last = text;
    if (remaining <= text.data.length) {
      range.setStart(text, remaining);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    remaining -= text.data.length;
  }

  // A block with no text (a placeholder line break only) keeps its caret where the browser put it.
  if (last) {
    range.setStart(last, last.data.length);
    range.collapse(true);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

/**
 * Makes the line the caret is in a list item, in the list right above or below it when that is of the same kind.
 * False, leaving everything as it is, for anything but a caret in a line of its own.
 */
export function listFromLine(root: HTMLElement, tag: 'UL' | 'OL'): boolean {
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection || selection.rangeCount === 0 || !selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  const block = caretBlockOf(root, range.startContainer);
  if (!block || !/^(P|H[1-6])$/.test(block.tagName) || block.closest('li')) return false;

  const saved = saveBoundaries(root, range);
  const item = root.ownerDocument.createElement('li');
  const joins = (list: Element | null): list is Element => !!list && list.tagName === tag && list.getAttribute('data-type') !== 'checklist';
  const [above, below] = [block.previousElementSibling, block.nextElementSibling];
  if (joins(above)) {
    above.append(item);
    // The line was all that kept them apart.
    if (joins(below)) {
      above.append(...Array.from(below.childNodes));
      below.remove();
    }
  } else if (joins(below)) below.prepend(item);
  else {
    const list = root.ownerDocument.createElement(tag.toLowerCase());
    list.append(item);
    block.before(list);
  }
  // A heading keeps its look inside the item.
  if (block.tagName === 'P') {
    if (block.dir) item.dir = block.dir;
    if (block.style.textAlign) item.style.textAlign = block.style.textAlign;
    item.append(...Array.from(block.childNodes));
    block.remove();
  } else item.append(block);
  if (!item.firstChild) item.append(root.ownerDocument.createElement('br'));
  restoreBoundaries(root, saved, item);
  return true;
}

const INLINE_LIST_BLOCKS = /^(P|DIV|UL|OL|BLOCKQUOTE|H[1-6]|PRE|TABLE|FIGURE|HR)$/;

/** The list items the selection is in: the nearest item of every piece of selected text (and of the caret). */
export function selectedListItems(root: HTMLElement, range: Range): HTMLLIElement[] | null {
  const items = new Set<HTMLLIElement>();
  const add = (node: Node): boolean => {
    const element = node instanceof Element ? node : node.parentElement;
    const item = element?.closest('li');
    if (!item || !root.contains(item)) return false;
    items.add(item as HTMLLIElement);
    return true;
  };

  if (!add(range.startContainer)) return null;
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if ((node.textContent ?? '').trim() === '' || !range.intersectsNode(node)) continue;
    // Selected text outside any list item: this is not a list being switched off.
    if (!add(node)) return null;
  }
  if (!range.collapsed && !add(range.endContainer)) return null;
  return Array.from(items);
}

export function caretOffsets(root: HTMLElement, range: Range): { start: number; end: number } {
  const measure = (node: Node, offset: number) => {
    const head = root.ownerDocument.createRange();
    head.selectNodeContents(root);
    head.setEnd(node, offset);
    return head.toString().length;
  };
  return { start: measure(range.startContainer, range.startOffset), end: measure(range.endContainer, range.endOffset) };
}

export function placeSelection(root: HTMLElement, offsets: { start: number; end: number }): void {
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection) return;
  const pointAt = (offset: number): [Node, number] => {
    const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let remaining = offset;
    let last: Text | null = null;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node as Text;
      last = text;
      if (remaining <= text.data.length) return [text, remaining];
      remaining -= text.data.length;
    }
    return last ? [last, last.data.length] : [root, 0];
  };
  const range = root.ownerDocument.createRange();
  range.setStart(...pointAt(offsets.start));
  range.setEnd(...pointAt(offsets.end));
  selection.removeAllRanges();
  selection.addRange(range);
}

export interface SavedBoundaries {
  startContainer: Node;
  startOffset: number;
  endContainer: Node;
  endOffset: number;
  offsets: { start: number; end: number };
  /** What was right before each end, when it was between two nodes: their parent may be gone afterwards. */
  after: { start: Node | null; end: Node | null };
}

const nodeBefore = (container: Node, offset: number): Node | null =>
  container.nodeType === Node.ELEMENT_NODE && offset > 0 ? container.childNodes[offset - 1] ?? null : null;

/** The selection as its nodes (plain values: a live Range moves with nodes that are about to move) and as offsets. */
export function saveBoundaries(root: HTMLElement, range: Range): SavedBoundaries {
  return {
    startContainer: range.startContainer,
    startOffset: range.startOffset,
    endContainer: range.endContainer,
    endOffset: range.endOffset,
    offsets: caretOffsets(root, range),
    after: { start: nodeBefore(range.startContainer, range.startOffset), end: nodeBefore(range.endContainer, range.endOffset) },
  };
}

/**
 * Puts the selection back after nodes were moved: on the same nodes when they are still in the content (moving
 * keeps text nodes, and a character offset is ambiguous at the start of a block), else at the start of `fallback`,
 * else on the same characters.
 */
export function restoreBoundaries(root: HTMLElement, saved: SavedBoundaries, fallback?: Node | null): void {
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection) return;
  const inside = (node: Node) => node.isConnected && root.contains(node) && node !== root;
  const fits = (node: Node, offset: number) =>
    offset <= (node.nodeType === Node.TEXT_NODE ? (node as Text).data.length : node.childNodes.length);
  const range = root.ownerDocument.createRange();
  if (inside(saved.startContainer) && inside(saved.endContainer) && fits(saved.startContainer, saved.startOffset) && fits(saved.endContainer, saved.endOffset)) {
    range.setStart(saved.startContainer, saved.startOffset);
    range.setEnd(saved.endContainer, saved.endOffset);
  } else if (saved.after.start && saved.after.end && inside(saved.after.start) && inside(saved.after.end)) {
    range.setStartAfter(saved.after.start);
    range.setEndAfter(saved.after.end);
  } else if (fallback && inside(fallback)) {
    range.setStart(fallback, 0);
    range.collapse(true);
  } else {
    placeSelection(root, saved.offsets);
    return;
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

/** What a list item turns into when it stops being one: its text as a paragraph, and any blocks it held as they are. */
function blocksFromItem(item: HTMLLIElement): Node[] {
  const doc = item.ownerDocument;
  const blocks: Node[] = [];
  let paragraph: HTMLParagraphElement | null = null;
  Array.from(item.childNodes).forEach((child) => {
    if (child instanceof HTMLElement && INLINE_LIST_BLOCKS.test(child.tagName)) {
      paragraph = null;
      blocks.push(child);
      return;
    }
    if (!paragraph) {
      paragraph = doc.createElement('p');
      // The item's own settings (direction, alignment) stay with its text.
      ['dir', 'style', 'class'].forEach((name) => {
        const value = item.getAttribute(name);
        if (value) paragraph!.setAttribute(name, value);
      });
      blocks.push(paragraph);
    }
    paragraph.appendChild(child);
  });
  if (blocks.length === 0) {
    const empty = doc.createElement('p');
    empty.appendChild(doc.createElement('br'));
    blocks.push(empty);
  }
  return blocks;
}

/**
 * Switches the selected items of a list off, one paragraph per item. The browsers' own command joins the items into
 * one paragraph with line breaks (`<p>a<br>b</p>`), and Chromium wraps each in a span with the editor's font, so a
 * list could not be turned back into the paragraphs it was made from. Items before and after the selection stay
 * in their list. Returns false, leaving everything as it is, unless the selection is only in items of lists of
 * `tag` (anything else - making a list, or switching its type - is left to the browser). Gives back the blocks it made.
 */
export function unwrapSelectedListItems(root: HTMLElement, tag: 'UL' | 'OL'): Node[] | null {
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const items = selectedListItems(root, range);
  if (!items || items.length === 0) return null;
  const lists = new Set<HTMLElement>();
  for (const item of items) {
    const list = item.parentElement;
    if (!list || list.tagName !== tag || list.getAttribute('data-type') === 'checklist') return null;
    lists.add(list);
  }

  const saved = saveBoundaries(root, range);
  const made: Node[] = [];
  lists.forEach((list) => {
    const children = Array.from(list.children) as HTMLElement[];
    const first = children.findIndex((child) => items.includes(child as HTMLLIElement));
    let last = first;
    children.forEach((child, index) => {
      if (items.includes(child as HTMLLIElement)) last = index;
    });

    const parent = list.parentNode!;
    const anchor = list.nextSibling;
    const after = children.slice(last + 1);
    // The items from the first to the last selected one become blocks, right after what stays of the list.
    const blocks = children.slice(first, last + 1).flatMap((item) => blocksFromItem(item as HTMLLIElement));
    blocks.forEach((block) => parent.insertBefore(block, anchor));
    made.push(...blocks);
    const lastBlock = blocks[blocks.length - 1];
    if (after.length > 0 && lastBlock instanceof HTMLElement && lastBlock.tagName === list.tagName && tag === 'UL') {
      // The item held a list of its own, which now sits right before the rest of this one: one list, not two.
      after.forEach((item) => lastBlock.appendChild(item));
    } else if (after.length > 0) {
      const rest = list.cloneNode(false) as HTMLElement;
      // An ordered list carries on with its own numbers.
      if (tag === 'OL') rest.setAttribute('start', String((parseInt(list.getAttribute('start') || '1', 10) || 1) + last + 1));
      after.forEach((item) => rest.appendChild(item));
      parent.insertBefore(rest, anchor);
    }
    children.slice(first).forEach((child) => child.parentNode === list && list.removeChild(child));
    if (list.children.length === 0) parent.removeChild(list);
  });
  restoreBoundaries(root, saved, made[0]);
  return made;
}

/**
 * Switches the lists the selection is in between bullets and numbers, whole lists at a time. The browsers' own
 * command converts item by item, splitting the list, and Chromium wraps each converted item in a span with the
 * editor's font. Returns false, leaving everything as it is, unless the selection is only in items of lists of the
 * other kind.
 */
export function retagSelectedLists(root: HTMLElement, tag: 'UL' | 'OL'): boolean {
  const selection = root.ownerDocument.defaultView?.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return false;

  const items = selectedListItems(root, range);
  if (!items || items.length === 0) return false;
  const lists = new Set<HTMLElement>();
  for (const item of items) {
    const list = item.parentElement;
    if (!list || list.getAttribute('data-type') === 'checklist') return false;
    if (list.tagName === tag) return false;
    if (list.tagName !== 'UL' && list.tagName !== 'OL') return false;
    lists.add(list);
  }

  const saved = saveBoundaries(root, range);
  lists.forEach((list) => {
    const replacement = root.ownerDocument.createElement(tag.toLowerCase());
    Array.from(list.attributes).forEach((attribute) => {
      // Numbering attributes mean nothing on a bullet list.
      if (tag === 'UL' && (attribute.name === 'start' || attribute.name === 'reversed' || attribute.name === 'type')) return;
      replacement.setAttribute(attribute.name, attribute.value);
    });
    while (list.firstChild) replacement.appendChild(list.firstChild);
    list.parentNode!.replaceChild(replacement, list);
  });
  restoreBoundaries(root, saved);
  return true;
}
