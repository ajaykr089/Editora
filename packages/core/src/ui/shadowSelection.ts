// A copy of packages/plugins/shared/shadowSelection.ts: keep the two the same.
// Reading and setting the selection of an editor that may sit inside a shadow root.
//
// window.getSelection() does not see into shadow roots in Chrome and Safari: with the caret in an editor inside a
// web component it reports a spot in <body>. Chrome's shadowRoot.getSelection() and the standard
// getComposedRanges() do see the editor's text.

/** `instanceof ShadowRoot` throws where ShadowRoot is not defined (older jsdom, some test setups). */
const isShadowRoot = (node: unknown): node is ShadowRoot =>
  typeof ShadowRoot !== 'undefined' && node instanceof ShadowRoot;

/** The Selection to read and set for an editor at `node`: its shadow root's where the browser has one. */
export function selectionFor(node: Node | null | undefined): Selection | null {
  if (typeof window === 'undefined') return null;
  const root = node?.getRootNode?.();
  if (isShadowRoot(root) && typeof (root as any).getSelection === 'function') {
    return (root as any).getSelection() as Selection | null;
  }
  return window.getSelection();
}

function composedRangeIn(root: ShadowRoot): Range | null {
  const selection = window.getSelection() as any;
  if (!selection || typeof selection.getComposedRanges !== 'function' || selection.rangeCount === 0) return null;
  let ranges: StaticRange[] | undefined;
  try {
    ranges = selection.getComposedRanges({ shadowRoots: [root] });
  } catch {
    ranges = selection.getComposedRanges(root); // Older Safari takes the roots as arguments.
  }
  const found = ranges?.[0];
  if (!found) return null;
  const range = document.createRange();
  range.setStart(found.startContainer, found.startOffset);
  range.setEnd(found.endContainer, found.endOffset);
  return range;
}

/** A copy of the selection's range when it is inside `editor`, else null. */
export function selectionRangeIn(editor: HTMLElement): Range | null {
  const selection = selectionFor(editor);
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) return range.cloneRange();
  }
  const root = editor.getRootNode?.();
  if (isShadowRoot(root)) {
    const range = composedRangeIn(root);
    if (range && editor.contains(range.commonAncestorContainer)) return range;
  }
  return null;
}

/** What has the focus, inside shadow roots too (document.activeElement stops at the shadow host). */
export function deepActiveElement(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof HTMLElement ? active : null;
}

/** The element an event started on, inside shadow roots too (event.target is the shadow host outside it). */
export function eventOrigin(event: Event): Node | null {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  const first = path[0] ?? event.target;
  return first instanceof Node ? first : null;
}

/**
 * The selection to use in place of window.getSelection(): the shadow root's when the focus is in an editor inside
 * one (Chrome reports only the shadow host to window.getSelection()), else the window's. On a page without shadow
 * roots it is always window.getSelection().
 */
export function activeSelection(): Selection | null {
  if (typeof window === 'undefined') return null;
  const root = deepActiveElement()?.getRootNode?.();
  if (isShadowRoot(root) && typeof (root as any).getSelection === 'function') {
    const inner = (root as any).getSelection() as Selection | null;
    if (inner && inner.rangeCount > 0 && root.contains(inner.getRangeAt(0).startContainer)) return inner;
  }
  return window.getSelection();
}
