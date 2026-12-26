import type { Awareness } from 'y-protocols/awareness';
import type { CollaborationUser, CursorState } from './types';
import { mountOverlay } from '../../shared/overlayHost';
import { createStyleElement } from '../../shared/injectedStyles';
import { activeSelection } from '../../shared/shadowSelection';
import { isLocalOnly } from './sanitize';
import { offsetInTextBlock, positionInTextBlock, textBlockOf } from './reconcile';

const STYLE_ID = 'editora-collaboration-cursor-styles';

/**
 * The shape this client writes the shared document in, published in awareness. Clients before 0.2.0
 * publish none: they show formatted paragraphs written in this shape as markup-looking text, and
 * their edits to such a paragraph can garble it.
 */
export const DOCUMENT_FORMAT = 2;

function ensureStylesInjected(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = `
    .editora-collab-caret {
      position: fixed;
      width: 2px;
      pointer-events: none;
      z-index: 2147483000;
      transition: top 0.08s ease, left 0.08s ease;
    }
    .editora-collab-caret__label {
      position: absolute;
      top: -1.3em;
      left: -1px;
      white-space: nowrap;
      font-size: 11px;
      line-height: 1.4;
      padding: 1px 5px;
      border-radius: 3px;
      color: #fff;
      font-family: system-ui, sans-serif;
      pointer-events: none;
    }
    .editora-collab-selection {
      position: fixed;
      pointer-events: none;
      z-index: 2147482999;
      opacity: 0.25;
    }
  `;
  document.head.appendChild(style);
}

type RemoteCursor = Omit<CursorState, 'user' | 'clientId'>;

const SAFE_COLOR = /^(?:#[0-9a-f]{3,8}|[a-z]{3,20}|(?:rgb|hsl)a?\([\d\s.,%/-]+\))$/i;
const FALLBACK_COLOR = '#64748b';

/**
 * Awareness state is written by other clients, so none of its shape can be trusted: a peer (or a
 * buggy build of this plugin) can publish a numeric name, a non-array path or an object where a
 * colour belongs, and the render code would throw from inside the awareness 'change' handler.
 */
export function readUser(value: unknown): CollaborationUser | null {
  if (!value || typeof value !== 'object') return null;
  const { name, color } = value as Record<string, unknown>;
  if (typeof name !== 'string' || name.length === 0) return null;
  return {
    name: name.slice(0, 64),
    color: typeof color === 'string' && SAFE_COLOR.test(color.trim()) ? color.trim() : FALLBACK_COLOR
  };
}

function isPath(value: unknown): value is number[] {
  return Array.isArray(value) && value.length <= 256 && value.every((index) => Number.isInteger(index) && index >= 0);
}

function readCursor(value: unknown): RemoteCursor | null {
  if (!value || typeof value !== 'object') return null;
  const cursor = value as Record<string, unknown>;
  if (!isPath(cursor.anchorPath)) return null;
  const offset = (raw: unknown) => (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0);
  return {
    anchorPath: cursor.anchorPath,
    anchorOffset: offset(cursor.anchorOffset),
    focusPath: isPath(cursor.focusPath) ? cursor.focusPath : undefined,
    focusOffset: offset(cursor.focusOffset),
    anchorBlock: isPath(cursor.anchorBlock) ? cursor.anchorBlock : undefined,
    anchorBlockOffset: offset(cursor.anchorBlockOffset),
    focusBlock: isPath(cursor.focusBlock) ? cursor.focusBlock : undefined,
    focusBlockOffset: offset(cursor.focusBlockOffset)
  };
}

/** Counted without what only this client shows: the others do not have it. */
const childrenOf = (node: Node): ChildNode[] => Array.from(node.childNodes).filter((child) => !isLocalOnly(child));

/** Path -> DOM node resolution mirroring YjsDomBinding's path capture format. */
function resolvePath(root: HTMLElement, path: number[]): Node | null {
  let node: Node = root;
  for (const index of path) {
    const child: ChildNode | undefined = childrenOf(node)[index];
    if (!child) return null;
    node = child;
  }
  return node;
}

/**
 * The same position as a character offset in its text block. Peers can hold the same formatted text
 * with marks nested in a different order, so a node path into a paragraph is only reliable up to the
 * paragraph itself.
 */
function blockPositionOf(root: HTMLElement, node: Node, offset: number): { path: number[]; offset: number } | null {
  const block = textBlockOf(node, root);
  if (!block) return null;
  const at = offsetInTextBlock(block, node, offset);
  const path = pathTo(root, block, 0);
  return at === null || !path ? null : { path: path.path, offset: at };
}

/** Resolves a cursor end point, preferring its text-block form. */
function resolvePoint(root: HTMLElement, path: number[], offset: number, block?: number[], blockOffset = 0): { node: Node; offset: number } | null {
  if (block) {
    const blockEl = resolvePath(root, block);
    if (blockEl && blockEl.nodeType === Node.ELEMENT_NODE) {
      return positionInTextBlock(blockEl as Element, blockOffset);
    }
  }
  const node = resolvePath(root, path);
  if (!node) return null;
  const max = node.nodeType === Node.TEXT_NODE ? (node as Text).data.length : node.childNodes.length;
  return { node, offset: Math.min(offset, max) };
}

function pathTo(root: HTMLElement, node: Node, offset: number): { path: number[]; offset: number } | null {
  if (!root.contains(node)) return null;
  const path: number[] = [];
  let current: Node | null = node;
  while (current && current !== root) {
    const parent: Node | null = current.parentNode;
    if (!parent || isLocalOnly(current)) return null;
    path.unshift(childrenOf(parent).indexOf(current as ChildNode));
    current = parent;
  }
  return { path, offset };
}

/** Where a caret is on the screen. On an empty line, or beside a picture, a range has no place of its own: it says 0, 0. */
function caretRect(node: Node, offset: number): { top: number; left: number; height: number } {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const own = range.getBoundingClientRect();
  if (own.height || own.top || own.left) return own;

  const element = node instanceof Element ? node : node.parentElement!;
  const rtl = getComputedStyle(element).direction === 'rtl';
  const shown = (child: Node | undefined) => {
    const rect = child instanceof Element ? child.getBoundingClientRect() : null;
    return rect?.height ? { rect, isBlock: !/^inline/.test(getComputedStyle(child as Element).display) } : null;
  };
  const before = node === element ? shown(node.childNodes[offset - 1]) : null;
  const after = node === element ? shown(node.childNodes[offset]) : null;
  if (before && !before.isBlock) return { top: before.rect.top, left: rtl ? before.rect.left : before.rect.right, height: before.rect.height };
  if (after) return { top: after.rect.top, left: rtl ? after.rect.right : after.rect.left, height: after.isBlock ? 16 : after.rect.height };
  if (before) return { top: before.rect.bottom - 16, left: rtl ? before.rect.left : before.rect.right, height: 16 };

  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  const size = (value: string) => parseFloat(value) || 0;
  return {
    top: box.top + size(style.borderTopWidth) + size(style.paddingTop),
    left: rtl ? box.right - size(style.borderRightWidth) - size(style.paddingRight) : box.left + size(style.borderLeftWidth) + size(style.paddingLeft),
    height: Math.min(size(style.lineHeight) || 16, box.height || 16),
  };
}

export class CollaborationAwareness {
  private readonly caretElements = new Map<number, { caret: HTMLElement; selectionBox: HTMLElement }>();
  private warnedOutdated = false;
  private pendingBroadcast = false;
  private readonly onSelectionChange = () => this.scheduleBroadcast();
  private readonly onAwarenessChange = () => this.renderRemoteCursors();
  private readonly onViewportChange = () => this.renderRemoteCursors();

  constructor(
    private readonly root: HTMLElement,
    private readonly awareness: Awareness,
    private readonly user: CollaborationUser
  ) {
    ensureStylesInjected();
    // Format first: a peer that saw the user without it would take this client for an older version.
    this.awareness.setLocalStateField('documentFormat', DOCUMENT_FORMAT);
    this.awareness.setLocalStateField('user', this.user);
    document.addEventListener('selectionchange', this.onSelectionChange);
    this.awareness.on('change', this.onAwarenessChange);
    window.addEventListener('scroll', this.onViewportChange, true);
    window.addEventListener('resize', this.onViewportChange);
  }

  private scheduleBroadcast(): void {
    if (this.pendingBroadcast) return;
    this.pendingBroadcast = true;
    queueMicrotask(() => {
      this.pendingBroadcast = false;
      this.broadcastCursor();
    });
  }

  private broadcastCursor(): void {
    const sel = activeSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !sel.focusNode) {
      this.awareness.setLocalStateField('cursor', null);
      return;
    }
    if (!this.root.contains(sel.anchorNode) || !this.root.contains(sel.focusNode)) {
      this.awareness.setLocalStateField('cursor', null);
      return;
    }

    const anchor = pathTo(this.root, sel.anchorNode, sel.anchorOffset);
    const focus = pathTo(this.root, sel.focusNode, sel.focusOffset);
    if (!anchor || !focus) return;

    const anchorBlock = blockPositionOf(this.root, sel.anchorNode, sel.anchorOffset);
    const focusBlock = sel.isCollapsed ? null : blockPositionOf(this.root, sel.focusNode, sel.focusOffset);
    const cursor: Omit<CursorState, 'user' | 'clientId'> = {
      anchorPath: anchor.path,
      anchorOffset: anchor.offset,
      focusPath: sel.isCollapsed ? undefined : focus.path,
      focusOffset: sel.isCollapsed ? undefined : focus.offset,
      anchorBlock: anchorBlock?.path,
      anchorBlockOffset: anchorBlock?.offset,
      focusBlock: focusBlock?.path,
      focusBlockOffset: focusBlock?.offset
    };
    this.awareness.setLocalStateField('cursor', cursor);
  }

  private renderRemoteCursors(): void {
    const states = this.awareness.getStates() as Map<number, { user?: unknown; cursor?: unknown } | null>;
    const seen = new Set<number>();

    states.forEach((state, clientId) => {
      if (clientId === this.awareness.clientID) return;
      const user = readUser(state?.user);
      if (user && (state as { documentFormat?: unknown } | null)?.documentFormat !== DOCUMENT_FORMAT) this.warnOutdatedPeer(user.name);
      const cursor = readCursor(state?.cursor);
      if (!user || !cursor) {
        this.removeCursor(clientId);
        return;
      }
      seen.add(clientId);
      this.renderCursor(clientId, user, cursor);
    });

    for (const clientId of Array.from(this.caretElements.keys())) {
      if (!seen.has(clientId)) this.removeCursor(clientId);
    }
  }

  private renderCursor(clientId: number, user: CollaborationUser, cursor: RemoteCursor): void {
    const anchor = resolvePoint(this.root, cursor.anchorPath, cursor.anchorOffset, cursor.anchorBlock, cursor.anchorBlockOffset);
    if (!anchor) {
      this.removeCursor(clientId);
      return;
    }

    let entry = this.caretElements.get(clientId);
    if (!entry) {
      const caret = document.createElement('div');
      caret.className = 'editora-collab-caret';
      const label = document.createElement('div');
      label.className = 'editora-collab-caret__label';
      caret.appendChild(label);
      const selectionBox = document.createElement('div');
      selectionBox.className = 'editora-collab-selection';
      mountOverlay(selectionBox);
      mountOverlay(caret);
      entry = { caret, selectionBox };
      this.caretElements.set(clientId, entry);
    }

    const label = entry.caret.firstElementChild as HTMLElement;
    label.textContent = user.name;
    label.style.backgroundColor = user.color;
    entry.caret.style.backgroundColor = user.color;
    entry.selectionBox.style.backgroundColor = user.color;

    try {
      const rect = caretRect(anchor.node, anchor.offset);
      entry.caret.style.top = `${rect.top}px`;
      entry.caret.style.left = `${rect.left}px`;
      entry.caret.style.height = `${rect.height || 16}px`;

      if (cursor.focusPath) {
        const focus = resolvePoint(this.root, cursor.focusPath, cursor.focusOffset ?? 0, cursor.focusBlock, cursor.focusBlockOffset);
        if (focus) {
          const selRange = document.createRange();
          selRange.setStart(anchor.node, anchor.offset);
          selRange.setEnd(focus.node, focus.offset);
          const selRect = selRange.getBoundingClientRect();
          entry.selectionBox.style.display = 'block';
          entry.selectionBox.style.top = `${selRect.top}px`;
          entry.selectionBox.style.left = `${selRect.left}px`;
          entry.selectionBox.style.width = `${selRect.width}px`;
          entry.selectionBox.style.height = `${selRect.height}px`;
        }
      } else {
        entry.selectionBox.style.display = 'none';
      }
    } catch {
      this.removeCursor(clientId);
    }
  }

  /** Draws the cursors again, after the text they are in has moved. */
  refresh(): void {
    this.renderRemoteCursors();
  }

  private warnOutdatedPeer(name: string): void {
    if (this.warnedOutdated) return;
    this.warnedOutdated = true;
    console.warn(
      `[Editora collaboration] ${name} is editing with an older version of @editora/collaboration (before 0.2.0). ` +
        'It shows formatted text from this version as markup and its edits to formatted paragraphs can garble them: ' +
        'update every client in the room to the same version.'
    );
  }

  private removeCursor(clientId: number): void {
    const entry = this.caretElements.get(clientId);
    if (!entry) return;
    entry.caret.remove();
    entry.selectionBox.remove();
    this.caretElements.delete(clientId);
  }

  destroy(): void {
    document.removeEventListener('selectionchange', this.onSelectionChange);
    this.awareness.off('change', this.onAwarenessChange);
    window.removeEventListener('scroll', this.onViewportChange, true);
    window.removeEventListener('resize', this.onViewportChange);
    this.awareness.setLocalState(null);
    for (const clientId of Array.from(this.caretElements.keys())) this.removeCursor(clientId);
  }
}
