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
  withFormatListener,
  withHeld,
  yElementOf,
  yTextOf,
  type TextSnapshot
} from './reconcile';
import {
  anchorAt,
  applyFormatRepairs,
  applyRepairs,
  deletedIn,
  detectMoves,
  formatRecord,
  isFormatRecord,
  isMoveRecord,
  MoveIndex,
  planFormatRepairs,
  planMoveRepairs,
  planBlockOrder,
  FormatIndex,
  moveBlocks,
  resolveAnchor,
  splitAround,
  type FormatRecord,
  type LogRecord,
  type MoveRecord,
  type PlannedMove,
  type RepairPlan,
  type RecentDeletion
} from './merge-repair';

type DeltaOp = { insert?: unknown; retain?: number; delete?: number; attributes?: Record<string, unknown> };

/**
 * A selection end point. Inside a text holder it is kept as a character offset in that block, since
 * applying a remote change can re-render the block's formatting nodes; elsewhere as a node path.
 */
type SavedPoint = { path: number[]; offset: number; text: Y.XmlText | null; anchor?: ReturnType<typeof anchorAt> };

/** Origin of the transaction that writes a new room's starting content (not undoable, not echoed). */
/** The shape of a Yjs DeleteSet (an undo step's insertions), which Yjs does not export as a type. */
type DeleteRanges = { clients: Map<number, Array<{ clock: number; len: number }>> };

const SEED_ORIGIN = Symbol('editora-collaboration-seed');
/** Origin of the repairs this client makes after a remote change (see merge-repair.ts): not undoable. */
const REPAIR_ORIGIN = Symbol('editora-collaboration-repair');

/** Shared map of the starting contents written to each fragment, by the client id they were written under. */
const SEEDS_NAME = 'editora-collaboration-seeds';
/** Shared log of the moves and formatting changes made to a fragment (see merge-repair.ts). */
const logName = (fragmentName: string): string => `editora-collaboration-log:${fragmentName}`;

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
  private readonly fragmentName: string | null;
  private readonly seeds: Y.Map<number>;
  private readonly log: Y.Array<LogRecord> | null;
  private readonly moves = new MoveIndex();
  /** Formatting changes this client made, for following moves it had not seen. */
  private readonly ownFormats: FormatRecord[] = [];
  /** Every logged formatting change, by character. */
  private readonly formatIndex = new FormatIndex();
  private readonly recentDeletions: RecentDeletion[] = [];
  /** This client's text whose repair waits for a block someone removed to be moved on. */
  private waiting: PlannedMove[] = [];
  /** Formatting this client gave moved text, waiting the same way. */
  private waitingFormats: RepairPlan['formats'] = [];
  /** The selection as last seen while the DOM matched the shared doc, with the characters it sits at. */
  private caret: {
    anchorNode: Node;
    anchorOffset: number;
    focusNode: Node;
    focusOffset: number;
    anchor: ReturnType<typeof anchorAt>;
    focus: ReturnType<typeof anchorAt>;
  } | null = null;

  private readonly onAfterTransaction = (tr: Y.Transaction): void => {
    if (this.destroyed) return;
    const records = this.newLogRecords(tr);
    const moveRecords = records.filter(isMoveRecord);
    for (const record of moveRecords) this.moves.add(record);
    for (const record of records) if (isFormatRecord(record)) this.formatIndex.add(record);
    if (tr.changed.has(this.seeds as Y.AbstractType<any>)) this.resolveSeeds();
    if (tr.local) return;
    // A remote change: redo on top of it what this client changed that it had not seen.
    const formatPlans = this.repairsOthers ? planFormatRepairs(tr, records.filter(isFormatRecord), this.moves, this.formatIndex) : [];
    let plan = moveRecords.length ? planMoveRepairs(tr, moveRecords, this.ownFormats, undefined, false, this.moves) : null;
    const anyMove = plan && (plan.moves.length || plan.deletions.length || plan.formats.length || plan.dropped.length || this.waiting.length || this.waitingFormats.length);
    if (!formatPlans.length && !anyMove) {
      // Nothing else to repair: paragraphs split off at once may still be in the wrong order.
      if (this.repairsOthers && planBlockOrder(this.doc.store, this.moves, this.fragment, this.doc.clientID).length)
        this.doc.transact(() => {
          const records = moveBlocks(this.doc, planBlockOrder(this.doc.store, this.moves, this.fragment, this.doc.clientID), this.moves);
          if (records.length && this.log) this.log.push(records);
        }, REPAIR_ORIGIN);
      return;
    }
    this.doc.transact((repair) => {
      applyFormatRepairs(formatPlans);
      if (!plan) return;
      if (plan.dropped.length) {
        // This client's copies that go may share items with what it typed: split them apart, then plan again.
        splitAround(repair, plan.dropped.map((pair) => pair.mine));
        plan = planMoveRepairs(tr, moveRecords, this.ownFormats, undefined, false, this.moves);
      }
      const waiting = this.waiting;
      const result = applyRepairs(
        this.doc,
        { ...plan, moves: [...plan.moves, ...waiting], formats: [...plan.formats, ...this.waitingFormats] },
        this.moves
      );
      const { made, dropped } = result;
      this.waiting = result.waiting.slice(-100);
      this.waitingFormats = result.waitingFormats.slice(-2000);
      // Text typed into this client's dropped copy goes to the copy that stays.
      const carried = dropped.length ? applyRepairs(this.doc, planMoveRepairs(repair, dropped, [], ((deleted) => (item: Y.Item) => deleted.has(item))(deletedIn(repair)), true, undefined, true), this.moves).made : [];
      const reordered = this.repairsOthers
        ? moveBlocks(this.doc, planBlockOrder(this.doc.store, this.moves, this.fragment, this.doc.clientID), this.moves)
        : [];
      const records = [...made, ...dropped, ...carried, ...reordered];
      if (records.length && this.log) this.log.push(records);
    }, REPAIR_ORIGIN);
  };

  private readonly onSelectionChange = (): void => {
    if (!this.pending && !this.composing) this.rememberCaret();
  };

  private readonly onFragmentChange = (events: Array<Y.YEvent<any>>, transaction: Y.Transaction): void => {
    if (transaction.origin === this || transaction.origin === SEED_ORIGIN) return; // our own write, DOM already matches
    // Moves that came with this change, so the caret can follow text into the block it moved to
    // (the log is read again after the transaction; adding a move twice changes nothing).
    for (const record of this.newLogRecords(transaction)) if (isMoveRecord(record)) this.moves.add(record);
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
    // The next word can begin before the last one was dealt with. What came in for its line still has to be put there.
    if (this.composition?.before && this.composition.block.isConnected) return;
    const sel = this.root.ownerDocument.defaultView?.getSelection();
    const block = sel?.anchorNode ? textBlockOf(sel.anchorNode, this.root) : null;
    const text = block ? yTextOf(block) : null;
    this.composition = block && text ? { block, text, before: null, deltas: [] } : null;
  };

  private readonly onCompositionEnd = (): void => {
    this.composing = false;
    // The browser's last composition mutation lands after this event; finish after it. Track changes marks the word
    // after it too, and has to see the line as the user left it: go after that as well.
    setTimeout(() => setTimeout(() => this.finishComposition(), 0), 0);
  };

  /** Whether this client may write a new room's starting content (editors only, when a server checks roles). */
  private readonly canSeed: boolean;
  /**
   * Whether this client redoes other people's changes after a merge (their formatting on text that moved, the
   * order of paragraphs split at once). Every client that may edit does; a reviewer's or viewer's client leaves it
   * to them, since a server that checks roles would refuse it from someone who may only suggest.
   */
  private readonly repairsOthers: boolean;

  constructor(
    private readonly root: HTMLElement,
    private readonly doc: Y.Doc,
    private readonly fragment: Y.XmlFragment,
    options: { canSeed?: boolean; repairsOthers?: boolean } = {}
  ) {
    this.canSeed = options.canSeed !== false;
    this.repairsOthers = options.repairsOthers !== false;
    this.observer = new MutationObserver(() => this.scheduleLocalSync());
    let name: string | null = null;
    this.doc.share.forEach((type, key) => {
      if ((type as unknown) === this.fragment) name = key;
    });
    this.fragmentName = name;
    this.seeds = this.doc.getMap<number>(SEEDS_NAME);
    this.log = name === null ? null : this.doc.getArray<LogRecord>(logName(name));
    this.log?.forEach((record) => (isMoveRecord(record) ? this.moves.add(record) : isFormatRecord(record) && this.formatIndex.add(record)));

    if (this.fragment.length === 0 && this.root.childNodes.length > 0 && this.canSeed) {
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
    this.root.ownerDocument.addEventListener('selectionchange', this.onSelectionChange);

    this.fragment.observeDeep(this.onFragmentChange);
    this.doc.on('afterTransaction', this.onAfterTransaction);
    this.resolveSeeds();
  }

  /** Records a transaction added to the log. */
  private newLogRecords(tr: Y.Transaction): LogRecord[] {
    if (!this.log || !tr.changed.has(this.log as Y.AbstractType<any>)) return [];
    const records: LogRecord[] = [];
    let item = (this.log as unknown as { _start: Y.Item | null })._start;
    for (; item; item = item.right) {
      if (item.deleted || item.id.clock < (tr.beforeState.get(item.id.client) ?? 0)) continue;
      if (item.content instanceof Y.ContentAny) records.push(...(item.content.arr as LogRecord[]));
    }
    return records;
  }

  /**
   * Two clients that open an empty room at the same moment with different starting content each write
   * theirs. Every client keeps the one written under the lowest client id and removes the others, so
   * the room ends up with one starting content, the same everywhere.
   */
  private resolveSeeds(): void {
    if (this.fragmentName === null || !this.repairsOthers) return;
    const prefix = `${this.fragmentName}\u0000`;
    const ids: number[] = [];
    this.seeds.forEach((_value, key) => {
      if (key.startsWith(prefix)) ids.push(Number(key.slice(prefix.length)));
    });
    if (ids.length < 2) return;
    const winner = Math.min(...ids);
    const losers = new Set(ids.filter((id) => id !== winner));
    const doomed: number[] = [];
    this.fragment.toArray().forEach((child, index) => {
      const item = (child as unknown as { _item: Y.Item | null })._item;
      if (item && losers.has(item.id.client)) doomed.push(index);
    });
    if (!doomed.length) return;
    this.doc.transact(() => {
      for (let i = doomed.length - 1; i >= 0; i--) this.fragment.delete(doomed[i], 1);
    }, SEED_ORIGIN);
    this.applyRemoteToDom();
  }

  /**
   * Runs an undo or redo so that what it moves (undoing Enter joins the paragraphs again) is recorded
   * like any other move. Undo managers file a change on their redo stack only while they are undoing,
   * and the transaction here outlives the call, so the flag is held until it has been filed.
   */
  runHistory(manager: Y.UndoManager, redo: boolean): void {
    this.doc.transact((tr) => {
      const stack = redo ? manager.redoStack : manager.undoStack;
      if (stack.length) this.followMoved(stack[stack.length - 1].insertions as unknown as DeleteRanges);
      if (redo) manager.redo();
      else manager.undo();
      if (redo) manager.redoing = true;
      else manager.undoing = true;
      const records = this.recordMoves(tr);
      if (records.length) {
        // An undo restores only its own text: text others typed in between stays behind. Take it along.
        const deleted = deletedIn(tr);
        const plan = planMoveRepairs(tr, records, [], (item) => deleted.has(item), true);
        const { made } = applyRepairs(this.doc, plan, this.moves);
        if (made.length && this.log) this.log.push(made);
      }
    }, manager);
    manager.undoing = false;
    manager.redoing = false;
  }

  /**
   * Text an undo or redo is about to remove may have been moved since (a repair carried it to the
   * paragraph a collaborator moved it to): remove it where it is now. Without this the undo finds its
   * text already gone, does nothing, and goes on to undo the edit before it.
   */
  private followMoved(insertions: DeleteRanges): void {
    if (!this.log) return;
    const extra = new Map<number, Array<{ clock: number; len: number }>>();
    insertions.clients.forEach((ranges, client) => {
      for (const range of ranges) {
        for (let clock = range.clock; clock < range.clock + range.len; clock++) {
          const found = this.moves.follow(this.doc.store, client, clock);
          if (!found || found.item.deleted) continue;
          const at = found.item.id.clock + found.offset;
          if (found.item.id.client === client && at === clock) continue;
          const list = extra.get(found.item.id.client) ?? [];
          list.push({ clock: at, len: 1 });
          extra.set(found.item.id.client, list);
        }
      }
    });
    extra.forEach((list, client) => {
      const ranges = [...(insertions.clients.get(client) ?? []), ...list] as typeof list;
      ranges.sort((x, y) => x.clock - y.clock);
      insertions.clients.set(client, ranges);
    });
  }

  private recordMoves(tr: Y.Transaction): MoveRecord[] {
    if (!this.log) return [];
    const records = detectMoves(tr, this.recentDeletions, Date.now());
    for (const record of records) this.moves.add(record);
    if (records.length) this.log.push(records);
    return records;
  }

  /**
   * Writes the starting content. It is built under a client id derived from the content itself, so two
   * clients that open an empty room at the same moment with the same content write the very same
   * items, and Yjs keeps one copy instead of two. Different starting content: see resolveSeeds.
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
    seedDoc.transact(() => {
      reconcileYFromDom(seedDoc.getXmlFragment(name!), this.root);
      seedDoc.getMap<number>(SEEDS_NAME).set(`${name}\u0000${seedDoc.clientID}`, 1);
    });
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
    this.doc.transact((tr) => {
      const formats: FormatRecord[] = [];
      withFormatListener(
        (text, index, length, attrs) => {
          const record = formatRecord(text, index, length, attrs);
          if (record) formats.push(record);
        },
        () => withHeld(held, () => reconcileYFromDom(this.fragment, this.root))
      );
      if (formats.length && this.log) {
        this.log.push(formats);
        this.ownFormats.push(...formats);
        if (this.ownFormats.length > 500) this.ownFormats.splice(0, this.ownFormats.length - 500);
      }
      this.recordMoves(tr);
    }, this);
    if (!this.composing) this.rememberCaret();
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
    if (!this.composing) this.rememberCaret();
  }

  /** Notes which characters the selection sits at, while the DOM and the shared doc agree. */
  private rememberCaret(): void {
    const sel = this.root.ownerDocument.defaultView?.getSelection();
    if (!sel || !sel.anchorNode || !sel.focusNode || !this.root.contains(sel.anchorNode) || !this.root.contains(sel.focusNode)) {
      this.caret = null;
      return;
    }
    const at = (node: Node, offset: number) => {
      const block = textBlockOf(node, this.root);
      const text = block ? yTextOf(block) : null;
      const blockOffset = block ? offsetInTextBlock(block, node, offset) : null;
      return text && blockOffset !== null ? anchorAt(text, blockOffset) : null;
    };
    this.caret = {
      anchorNode: sel.anchorNode,
      anchorOffset: sel.anchorOffset,
      focusNode: sel.focusNode,
      focusOffset: sel.focusOffset,
      anchor: at(sel.anchorNode, sel.anchorOffset),
      focus: at(sel.focusNode, sel.focusOffset)
    };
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
    if (point.anchor) {
      const resolved = resolveAnchor(this.doc.store, this.moves, point.anchor);
      const owner = resolved?.text.parent;
      if (resolved && owner instanceof Y.XmlElement) {
        const el = block && block.isConnected && yElementOf(block) === owner ? block : this.elementShowing(owner);
        if (el) return positionInTextBlock(el, resolved.index);
      }
    }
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
    const caret = this.caret;
    if (
      caret &&
      caret.anchorNode === sel.anchorNode &&
      caret.anchorOffset === sel.anchorOffset &&
      caret.focusNode === sel.focusNode &&
      caret.focusOffset === sel.focusOffset
    ) {
      // The characters the selection sits at say where it goes, even into the paragraph they moved to.
      anchor.point.anchor = caret.anchor;
      focus.point.anchor = caret.focus;
    }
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
    this.root.ownerDocument.removeEventListener('selectionchange', this.onSelectionChange);
    this.doc.off('afterTransaction', this.onAfterTransaction);
    // The doc usually outlives the binding (a caller-supplied doc, or a remount with the same
    // room), so the fragment observer has to go too: left in place it would keep writing remote
    // changes into a torn-down editor and re-attach the MutationObserver it just disconnected.
    this.fragment.unobserveDeep(this.onFragmentChange);
  }
}
