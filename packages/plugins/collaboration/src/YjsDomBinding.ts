import * as Y from 'yjs';
import {
  applyLocalTextEdit,
  mapOffset,
  offsetInTextBlock,
  positionInTextBlock,
  reconcileDomFromY,
  reconcileYFromDom,
  snapshotText,
  textBlockOf,
  withHeld,
  yElementOf,
  yTextOf,
  type TextSnapshot
} from './reconcile';

type DeltaOp = { insert?: unknown; retain?: number; delete?: number; attributes?: Record<string, unknown> };

/**
 * A selection end point. Inside a text holder it is kept as a character offset in that block, since
 * applying a remote change can re-render the block's formatting nodes; elsewhere as a node path.
 */
type SavedPoint = { path: number[]; offset: number; text: Y.XmlText | null };

/** Origin of the transaction that writes a new room's starting content (not undoable, not echoed). */
const SEED_ORIGIN = Symbol('editora-collaboration-seed');

/** 32-bit FNV-1a, for a client id derived from content. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Keeps a contentEditable DOM subtree and a Y.XmlFragment in sync in both
 * directions. Local DOM mutations are reconciled into the fragment inside a
 * transaction tagged with this instance as the origin; remote-origin
 * updates to the fragment are reconciled back onto the DOM, with the
 * MutationObserver disabled for the duration so applying a remote change
 * doesn't loop back around as a "local" one.
 */
export class YjsDomBinding {
  private readonly observer: MutationObserver;
  private pending = false;
  private destroyed = false;
  /** Text changes from remote transactions not yet applied to the DOM, to move the caret through. */
  private remoteDeltas = new Map<Y.XmlText, DeltaOp[][]>();
  /**
   * An IME composition in progress. Rewriting the text node being composed cancels the composition (and
   * can lose what was typed), so a remote change to that block waits until it ends; the rest of the
   * document keeps syncing.
   */
  private composition: { block: Element; text: Y.XmlText; before: TextSnapshot | null; deltas: DeltaOp[][] } | null = null;
  private composing = false;

  private readonly onFragmentChange = (events: Array<Y.YEvent<any>>, transaction: Y.Transaction): void => {
    if (transaction.origin === this || transaction.origin === SEED_ORIGIN) return; // our own write, DOM already matches
    for (const event of events) {
      if (!(event.target instanceof Y.XmlText) || !(event instanceof Y.YTextEvent)) continue;
      const delta = event.delta as DeltaOp[];
      const list = this.remoteDeltas.get(event.target) ?? [];
      list.push(delta);
      this.remoteDeltas.set(event.target, list);
      const composition = this.composition;
      if (composition && event.target === composition.text) {
        // From here the block's DOM and its Y text go separate ways until the composition ends:
        // remember what the DOM held, and what came in.
        if (!composition.before) composition.before = snapshotText(composition.block);
        composition.deltas.push(delta);
      }
    }
    this.applyRemoteToDom();
  };

  private readonly onCompositionStart = (): void => {
    this.composing = true;
    const sel = this.root.ownerDocument.defaultView?.getSelection();
    const block = sel?.anchorNode ? textBlockOf(sel.anchorNode, this.root) : null;
    const text = block ? yTextOf(block) : null;
    this.composition = block && text ? { block, text, before: null, deltas: [] } : null;
  };

  private readonly onCompositionEnd = (): void => {
    this.composing = false;
    // The browser's last composition mutation lands after this event; finish after it.
    setTimeout(() => this.finishComposition(), 0);
  };

  constructor(
    private readonly root: HTMLElement,
    private readonly doc: Y.Doc,
    private readonly fragment: Y.XmlFragment
  ) {
    this.observer = new MutationObserver(() => this.scheduleLocalSync());

    if (this.fragment.length === 0 && this.root.childNodes.length > 0) {
      // First client to open this room - seed the shared doc from local content.
      this.seed();
    } else {
      // Joining a room that already has content - adopt it, discarding
      // whatever placeholder content the editor mounted with. Goes through
      // applyRemoteToDom (not a direct reconcileDomFromY call) so this also
      // fires the 'input' event the host framework's onChange/controlled
      // value is wired to - otherwise a client that joins an existing room
      // renders the adopted content but the host never learns its initial
      // value changed.
      this.applyRemoteToDom();
    }

    this.observer.observe(this.root, { childList: true, characterData: true, subtree: true, attributes: true });
    this.root.addEventListener('compositionstart', this.onCompositionStart);
    this.root.addEventListener('compositionend', this.onCompositionEnd);

    this.fragment.observeDeep(this.onFragmentChange);
  }

  /**
   * Writes the starting content. It is built under a client id derived from the content itself, so two
   * clients that open an empty room at the same moment with the same content write the very same
   * items, and Yjs keeps one copy instead of two. (Different starting content still merges as both.)
   */
  private seed(): void {
    let name: string | null = null;
    this.doc.share.forEach((type, key) => {
      if ((type as unknown) === this.fragment) name = key;
    });
    if (name === null) {
      this.doc.transact(() => reconcileYFromDom(this.fragment, this.root), SEED_ORIGIN);
      return;
    }
    const seedDoc = new Y.Doc({ gc: this.doc.gc });
    seedDoc.clientID = hash(`${name}\u0000${this.root.innerHTML}`);
    seedDoc.transact(() => reconcileYFromDom(seedDoc.getXmlFragment(name!), this.root));
    Y.applyUpdate(this.doc, Y.encodeStateAsUpdate(seedDoc), SEED_ORIGIN);
    seedDoc.destroy();
    // Point the DOM at the shared doc's nodes (the seed was built against the throwaway doc's).
    reconcileDomFromY(this.root, this.fragment, this.root.ownerDocument);
  }

  private scheduleLocalSync(): void {
    if (this.pending) return;
    this.pending = true;
    queueMicrotask(() => {
      this.pending = false;
      if (this.destroyed) return;
      this.syncLocal();
    });
  }

  private syncLocal(): void {
    const held = this.composition?.before ? this.composition.block : null;
    this.doc.transact(() => withHeld(held, () => reconcileYFromDom(this.fragment, this.root)), this);
  }

  private finishComposition(): void {
    if (this.destroyed || this.composing) return;
    const composition = this.composition;
    this.composition = null;
    if (this.pending) {
      this.pending = false;
      this.syncLocal();
    }
    if (!composition?.before) return;
    // Both sides changed the block: apply what was typed on top of what came in, then show the result.
    if (composition.block.isConnected && composition.text.doc) {
      this.doc.transact(() => applyLocalTextEdit(composition.text, composition.before!, composition.block, composition.deltas), this);
    }
    this.remoteDeltas.delete(composition.text);
    this.applyRemoteToDom();
  }

  private applyRemoteToDom(): void {
    if (this.destroyed) return;
    const selection = this.captureSelection();
    this.remoteDeltas.clear();
    const held = this.composition?.before ? this.composition.block : null;
    this.observer.disconnect();
    // Authorship recorders (@editora/authorship) label the text this change adds as a collaborator's.
    this.root.dispatchEvent(new CustomEvent('provenance:expect', { detail: { kind: 'collaborator', timeoutMs: 1000 }, bubbles: true }));
    try {
      withHeld(held, () => reconcileDomFromY(this.root, this.fragment, this.root.ownerDocument));
      // A DOM mutation made by script (as this one is) never fires a native
      // 'input' event, only real user interaction does - but that's exactly
      // the event @editora/core's own content-change tracking and
      // @editora/react's controlled onChange are wired to. Without this,
      // content that arrives from a remote peer updates the screen but
      // never reaches the host's onChange/autosave/state - it looks synced
      // but any consumer relying on that callback silently falls behind.
      this.root.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    } finally {
      this.observer.observe(this.root, { childList: true, characterData: true, subtree: true, attributes: true });
    }
    // Moving the selection during a composition would end it.
    if (selection && !this.composing) this.restoreSelection(selection);
  }

  /** Child-index path from `root` down to `node`. */
  private pathOf(node: Node): number[] | null {
    if (!this.root.contains(node)) return null;
    const path: number[] = [];
    let current: Node | null = node;
    while (current && current !== this.root) {
      const parent: Node | null = current.parentNode;
      if (!parent) return null;
      path.unshift(Array.prototype.indexOf.call(parent.childNodes, current));
      current = parent;
    }
    return path;
  }

  private resolvePath(path: number[]): Node | null {
    let node: Node = this.root;
    for (const index of path) {
      const child: ChildNode | undefined = node.childNodes[index];
      if (!child) return null;
      node = child;
    }
    return node;
  }

  /** The element in the editor that now shows `yEl`, or null. */
  private elementShowing(yEl: Y.XmlElement | undefined): Element | null {
    if (!yEl || !yEl.doc) return null;
    for (const el of Array.from(this.root.querySelectorAll('*'))) {
      if (yElementOf(el) === yEl) return el;
    }
    return null;
  }

  private savePoint(node: Node, offset: number): { point: SavedPoint; block: Element | null } | null {
    const block = textBlockOf(node, this.root);
    if (block) {
      const path = this.pathOf(block);
      const blockOffset = offsetInTextBlock(block, node, offset);
      if (path && blockOffset !== null) {
        const text = yTextOf(block);
        // The DOM still shows the block as it was before the remote change: carry the offset through it.
        const deltas = text ? this.remoteDeltas.get(text) : undefined;
        return { point: { path, offset: deltas ? mapOffset(blockOffset, deltas) : blockOffset, text }, block };
      }
    }
    const path = this.pathOf(node);
    return path ? { point: { path, offset, text: null }, block: null } : null;
  }

  private restorePoint(point: SavedPoint, block: Element | null): { node: Node; offset: number } | null {
    // The block may have moved (a paragraph added above it): follow the element, not its old path.
    // When it was re-rendered (a list item that moved to another level), follow what it showed.
    const node =
      block && block.isConnected && this.root.contains(block)
        ? block
        : (block && this.elementShowing(yElementOf(block))) || this.resolvePath(point.path);
    if (!node) return null;
    if (point.text && node.nodeType === Node.ELEMENT_NODE) return positionInTextBlock(node as Element, point.offset);
    const max = node.nodeType === Node.TEXT_NODE ? (node as Text).data.length : node.childNodes.length;
    return { node, offset: Math.min(point.offset, max) };
  }

  private captureSelection(): { anchor: { point: SavedPoint; block: Element | null }; focus: { point: SavedPoint; block: Element | null } } | null {
    const sel = this.root.ownerDocument.defaultView?.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !sel.focusNode) return null;
    if (!this.root.contains(sel.anchorNode) || !this.root.contains(sel.focusNode)) return null;
    const anchor = this.savePoint(sel.anchorNode, sel.anchorOffset);
    const focus = this.savePoint(sel.focusNode, sel.focusOffset);
    if (!anchor || !focus) return null;
    return { anchor, focus };
  }

  private restoreSelection(captured: NonNullable<ReturnType<YjsDomBinding['captureSelection']>>): void {
    const sel = this.root.ownerDocument.defaultView?.getSelection();
    if (!sel) return;
    const anchor = this.restorePoint(captured.anchor.point, captured.anchor.block);
    const focus = this.restorePoint(captured.focus.point, captured.focus.block);
    if (!anchor || !focus) return;
    if (sel.anchorNode === anchor.node && sel.anchorOffset === anchor.offset && sel.focusNode === focus.node && sel.focusOffset === focus.offset) return;
    try {
      sel.setBaseAndExtent(anchor.node, anchor.offset, focus.node, focus.offset);
    } catch {
      // Selection endpoints no longer valid (e.g. the exact text was
      // deleted by a remote peer) - leave focus wherever the browser put it.
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.observer.disconnect();
    this.root.removeEventListener('compositionstart', this.onCompositionStart);
    this.root.removeEventListener('compositionend', this.onCompositionEnd);
    // The doc usually outlives the binding (a caller-supplied doc, or a remount with the same
    // room), so the fragment observer has to go too: left in place it would keep writing remote
    // changes into a torn-down editor and re-attach the MutationObserver it just disconnected.
    this.fragment.unobserveDeep(this.onFragmentChange);
  }
}
