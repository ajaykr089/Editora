import { activeSelection } from '../ui/shadowSelection';

/**
 * Chromium and WebKit, joining two blocks (Backspace at the start of one, Delete at the end of one), keep the
 * look of the moved text by writing the styles it inherits onto it (`<span style="…">` around plain text, a
 * `style` on a `<b>` or `<a>`) whenever they look different from the block it moves into. They compare the
 * style as written with the computed one, so a font list with an alias (`BlinkMacSystemFont` computes as
 * `system-ui`) or a style set as `inherit` looks different when it is not, and every join left
 * `style="font-family: …"` in the document, pinning that font on the text.
 *
 * Before such an edit, `rememberInlineStyles` notes the `style` of every element in the blocks it can touch;
 * after it, `removeJoinStyles` takes from each element the edit made or restyled the declarations that compute
 * to the same value as on its parent, and unwraps a span left with no attributes. Nothing changes on screen,
 * and styles the author set are left alone.
 */

/** Edits that can join two blocks. */
export const JOIN_INPUT_TYPE = /^(delete|insertParagraph$|insertLineBreak$|insertText$|insertReplacementText$)/;

/** The `style` attribute of each element in the blocks an edit can change, from before it. */
export type InlineStyles = WeakMap<Element, string | null>;

const BLOCK_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th, div, dd, dt, figcaption';

function blockOf(node: Node | null, root: HTMLElement): HTMLElement | null {
  let element: Element | null =
    node && node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node?.parentElement ?? null;
  while (element && element !== root) {
    if (element.matches(BLOCK_SELECTOR) && root.contains(element)) return element as HTMLElement;
    element = element.parentElement;
  }
  return null;
}

/** The blocks an edit at the current selection can change: the selected ones and their neighbours. */
function blocksAround(root: HTMLElement): HTMLElement[] {
  const selection = activeSelection();
  if (!selection || selection.rangeCount === 0) return [];
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return [];
  const blocks = new Set<HTMLElement>();
  for (const node of [range.startContainer, range.endContainer]) {
    const block = blockOf(node, root);
    if (!block) continue;
    blocks.add(block);
    for (const sibling of [block.previousElementSibling, block.nextElementSibling]) {
      if (sibling instanceof HTMLElement) blocks.add(sibling);
    }
  }
  return Array.from(blocks);
}

/** Notes the inline styles in the blocks the coming edit can change (pass the result to `removeJoinStyles`). */
export function rememberInlineStyles(root: HTMLElement): InlineStyles {
  const styles: InlineStyles = new WeakMap();
  for (const block of blocksAround(root)) {
    styles.set(block, block.getAttribute('style'));
    block.querySelectorAll('*').forEach((element) => styles.set(element, element.getAttribute('style')));
  }
  return styles;
}

/** Drops the declarations that compute to the same value as on the parent. True when it dropped any. */
function dropRedundant(element: HTMLElement): boolean {
  const parent = element.parentElement;
  if (!parent || element.style.length === 0) return false;
  const own = getComputedStyle(element);
  const inherited = getComputedStyle(parent);
  const redundant: string[] = [];
  for (let i = 0; i < element.style.length; i++) {
    const property = element.style.item(i);
    if (own.getPropertyValue(property) === inherited.getPropertyValue(property)) redundant.push(property);
  }
  for (const property of redundant) element.style.removeProperty(property);
  if (element.style.length === 0) element.removeAttribute('style');
  return redundant.length > 0;
}

/**
 * Removes the styles the browser just wrote in the edit (on elements not in `before`, or whose `style` changed)
 * that change nothing. Returns true when it changed the content. The selection stays on the same characters.
 */
export function removeJoinStyles(root: HTMLElement, before: InlineStyles | null): boolean {
  if (!before) return false;
  const touched: HTMLElement[] = [];
  for (const block of blocksAround(root)) {
    block.querySelectorAll('[style]').forEach((element) => {
      if (!(element instanceof HTMLElement)) return;
      if (before.has(element) && before.get(element) === element.getAttribute('style')) return;
      touched.push(element);
    });
  }
  // Outermost first, so an inner element compares against its parent as it will be.
  const changed = touched.filter((element) => dropRedundant(element));
  const bare = changed.filter((element) => element.tagName === 'SPAN' && element.attributes.length === 0);
  if (!bare.length) return changed.length > 0;
  // Moving a node drags any selection end inside it to where the node was, which ends up after the moved text:
  // note both ends first (a text node keeps its identity; an end on a span itself becomes a spot in its parent).
  const selection = activeSelection();
  const ends =
    selection && selection.rangeCount > 0 && selection.anchorNode && selection.focusNode
      ? [
          { node: selection.anchorNode, offset: selection.anchorOffset },
          { node: selection.focusNode, offset: selection.focusOffset },
        ]
      : null;
  for (const span of bare) {
    const parent = span.parentNode;
    if (!parent) continue;
    const index = Array.prototype.indexOf.call(parent.childNodes, span) as number;
    for (const end of ends ?? []) {
      if (end.node === span) {
        end.node = parent;
        end.offset = index + end.offset;
      } else if (end.node === parent && end.offset > index) {
        end.offset += span.childNodes.length - 1;
      }
    }
    while (span.firstChild) parent.insertBefore(span.firstChild, span);
    parent.removeChild(span);
  }
  if (ends && selection) {
    try {
      selection.setBaseAndExtent(ends[0].node, ends[0].offset, ends[1].node, ends[1].offset);
    } catch {
      /* an end that no longer fits: leave the selection where the browser put it */
    }
  }
  return true;
}
