/**
 * Decides whether a connection may apply an update to a room's document.
 *
 * - Editors may change anything.
 * - Viewers may change nothing.
 * - Reviewers may suggest and comment (see review.ts for what that means for the text), write the merge log the
 *   collaboration plugin keeps, and nothing else.
 *
 * Every connection also writes only under its own Yjs client ids: an id another user already wrote under is theirs.
 *
 * Each update is tried on a copy of the document first (the shadow), so a refused one is never applied or relayed.
 */
import * as Y from 'yjs';
import { serverDocument } from './dom';
import type { CollabClaims } from './token';
import { compareFragments, readBlock, reviewBlocks, type BlockReading, type FragmentReview } from './review';

export const DEFAULT_FRAGMENT = 'editora-content';
export const DEFAULT_COMMENTS_MAP = 'editora-comments';
const SEEDS_MAP = 'editora-collaboration-seeds';
const LOG_PREFIX = 'editora-collaboration-log:';

export interface GateOptions {
  /** Name of the shared XML fragment the editor writes. Default `editora-content` (the collaboration plugin's). */
  fragmentName?: string;
  /** Name of the shared comments map. Default `editora-comments` (the comments plugin's `shareCommentThreads`). */
  commentsMapName?: string;
  /**
   * Whether a reviewer may change another shared type of yours in the same document (by its top-level name).
   * Default: no.
   */
  allowReviewerType?: (name: string, claims: CollabClaims) => boolean;
}

export type Verdict = { ok: true } | { ok: false; reason: string };

const OK: Verdict = { ok: true };
const refuse = (reason: string): Verdict => ({ ok: false, reason });

/** The client ids an update writes new items under. */
export function clientsIn(update: Uint8Array): Set<number> {
  const { structs } = Y.decodeUpdate(update);
  return new Set(structs.map((struct) => struct.id.client));
}

/** Whether an update adds or deletes anything at all. */
export function isEmptyUpdate(update: Uint8Array): boolean {
  const { structs, ds } = Y.decodeUpdate(update);
  return structs.length === 0 && ds.clients.size === 0;
}

type DeleteRanges = Map<number, Array<{ clock: number; len: number }>>;

/** Whether `ranges` (sorted by clock) delete everything from `clock` for `len`. */
function covers(ranges: Array<{ clock: number; len: number }> | undefined, clock: number, len: number): boolean {
  if (!ranges) return false;
  let at = clock;
  for (const range of ranges) {
    if (range.clock > at) break;
    at = Math.max(at, range.clock + range.len);
    if (at >= clock + len) return true;
  }
  return at >= clock + len;
}

/**
 * Whether applying `update` to `doc` would change nothing: every item in it is already there and every deletion
 * already done. A client that reconnects sends what the server lacks, and always all of its deletions, which the
 * server already has: such a message is not an edit, whoever sends it.
 */
export function addsNothing(update: Uint8Array, doc: Y.Doc): boolean {
  const { structs, ds } = Y.decodeUpdate(update);
  if (!structs.length && !ds.clients.size) return true;
  for (const struct of structs) {
    if (struct instanceof Y.Skip) continue;
    if (struct.id.clock + struct.length > Y.getState(doc.store, struct.id.client)) return false;
  }
  if (!ds.clients.size) return true;
  const done = Y.createDeleteSetFromStructStore(doc.store).clients as DeleteRanges;
  for (const [client, ranges] of ds.clients as DeleteRanges) {
    for (const range of ranges) if (!covers(done.get(client), range.clock, range.len)) return false;
  }
  return true;
}

/**
 * Whether `update` builds on items `doc` does not have yet, so it could not be applied whole. y-websocket sends new
 * changes as soon as it reconnects, before the changes it made while offline (those follow once the server answers
 * its first message): a change like that is not wrong, only early.
 */
export function waitsForMissing(update: Uint8Array, doc: Y.Doc): boolean {
  const { structs, ds } = Y.decodeUpdate(update);
  const known = new Map<number, number>();
  const state = (client: number) => known.get(client) ?? Y.getState(doc.store, client);
  const has = (id: Y.ID | null | undefined) => !id || id.clock < state(id.client);
  let waiting = structs.filter((struct) => !(struct instanceof Y.Skip));
  // Items may depend on items of other clients later in the same update: settle until nothing more can be placed.
  for (let progress = true; waiting.length && progress; ) {
    progress = false;
    const next: typeof waiting = [];
    for (const struct of waiting) {
      const { client, clock } = struct.id;
      const parent = struct instanceof Y.Item && struct.parent && typeof struct.parent === 'object' && 'client' in struct.parent ? (struct.parent as Y.ID) : null;
      const ready = clock <= state(client) && (!(struct instanceof Y.Item) || (has(struct.origin) && has(struct.rightOrigin) && has(parent)));
      if (ready) {
        known.set(client, Math.max(state(client), clock + struct.length));
        progress = true;
      } else next.push(struct);
    }
    waiting = next;
  }
  if (waiting.length) return true;
  for (const [client, ranges] of ds.clients as DeleteRanges) {
    for (const range of ranges) if (range.clock + range.len > state(client)) return true;
  }
  return false;
}

function rootNameOf(type: Y.AbstractType<unknown>, names: Map<Y.AbstractType<unknown>, string>): string | null {
  let current: Y.AbstractType<unknown> = type;
  for (let guard = 0; guard < 10_000; guard++) {
    const name = names.get(current);
    if (name !== undefined) return name;
    const parent = current._item?.parent;
    if (!parent || !(parent instanceof Y.AbstractType)) return null;
    current = parent as Y.AbstractType<unknown>;
  }
  return null;
}

type Author = { id?: unknown; name?: unknown } | undefined;

function sameUser(author: Author, claims: CollabClaims): boolean {
  if (!author || typeof author !== 'object') return false;
  if (typeof author.id === 'string' && author.id) return author.id === claims.sub;
  return typeof author.name === 'string' && author.name === claims.name;
}

function authorOf(value: unknown): Author {
  return value && typeof value === 'object' ? ((value as { author?: Author }).author ?? undefined) : undefined;
}

/** Runs [client, clock, length] in a merge-log record. */
function runClients(runs: unknown): number[] | null {
  if (!Array.isArray(runs) || runs.length % 3 !== 0) return null;
  const clients: number[] = [];
  for (let i = 0; i < runs.length; i += 3) {
    if (typeof runs[i] !== 'number') return null;
    clients.push(runs[i] as number);
  }
  return clients;
}

const isTrackKey = (key: string): boolean => key.includes('"data-track-change"');
const isFormatTrackKey = (key: string): boolean => key.includes('"data-track-change","format"');

/**
 * A merge-log record a reviewer may write: moves only to text they wrote, formatting only as tracked formatting
 * (with the formatting suggestion's marker) and under their own client id.
 */
function logRecordAllowed(record: unknown, own: Set<number>): boolean {
  if (!record || typeof record !== 'object') return false;
  const r = record as Record<string, unknown>;
  if ('s' in r) {
    const targets = runClients(r.t);
    return !!targets && !!runClients(r.s) && targets.every((client) => own.has(client));
  }
  if ('r' in r) {
    const c = r.c;
    if (!Array.isArray(c) || typeof c[0] !== 'number' || !own.has(c[0])) return false;
    if (!runClients(r.r) || !r.a || typeof r.a !== 'object') return false;
    const keys = Object.keys(r.a as object);
    const direct = keys.filter((key) => !isTrackKey(key));
    if (!direct.length) return true;
    return keys.some((key) => isFormatTrackKey(key) && (r.a as Record<string, unknown>)[key] !== null);
  }
  return false;
}

export class UpdateGate {
  private shadow: Y.Doc;
  /** Which user (token `sub`) writes under each Yjs client id. */
  readonly owners = new Map<number, string>();
  private readonly fragmentName: string;
  private readonly commentsMapName: string;
  /** The reading of the document as it now is, for one reviewer, kept until the document changes. */
  private cached: { version: number; me: string; review: FragmentReview } | null = null;
  /** Counts changes to the document, so a cached reading is used only while it is current. */
  private version = 0;
  /** What each top-level node of the shadow's fragment contributes to a review, dropped when it changes. */
  private readings = new WeakMap<object, BlockReading>();

  constructor(private readonly doc: Y.Doc, private readonly options: GateOptions = {}) {
    this.fragmentName = options.fragmentName ?? DEFAULT_FRAGMENT;
    this.commentsMapName = options.commentsMapName ?? DEFAULT_COMMENTS_MAP;
    this.shadow = this.copy();
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      this.version++;
      if (origin !== this) Y.applyUpdate(this.shadow, update, this);
    });
  }

  private copy(): Y.Doc {
    const shadow = new Y.Doc({ gc: this.doc.gc });
    this.readings = new WeakMap();
    shadow.on('afterTransaction', (tr: Y.Transaction) => {
      const fragment = shadow.share.get(this.fragmentName);
      if (!fragment) return;
      tr.changed.forEach((_keys, type) => {
        // The top-level node the change is inside: its reading is out of date.
        let node: Y.AbstractType<unknown> | null = type as Y.AbstractType<unknown>;
        while (node && node._item) {
          const parent = node._item.parent as Y.AbstractType<unknown> | null;
          if (parent === fragment) {
            this.readings.delete(node);
            break;
          }
          node = parent;
        }
      });
    });
    Y.applyUpdate(shadow, Y.encodeStateAsUpdate(this.doc));
    return shadow;
  }

  /** Puts the shadow back in step with the document, after a refused update went into it. */
  private resetShadow(): void {
    this.shadow.destroy();
    this.shadow = this.copy();
    this.cached = null;
  }

  /** Whether the update writes under a client id that belongs to someone else. */
  private foreignClient(update: Uint8Array, claims: CollabClaims): boolean {
    for (const client of clientsIn(update)) {
      const owner = this.owners.get(client);
      if (owner !== undefined && owner !== claims.sub) return true;
    }
    return false;
  }

  private claimClients(update: Uint8Array, claims: CollabClaims): void {
    for (const client of clientsIn(update)) if (!this.owners.has(client)) this.owners.set(client, claims.sub);
  }

  /**
   * Reads the document for a reviewer ahead of their first change, so that change is checked from readings already
   * made instead of reading a long document whole while they type.
   */
  prepareFor(claims: CollabClaims): void {
    if (claims.role !== 'reviewer' || !this.shadow.share.has(this.fragmentName)) return;
    try {
      this.cached = { version: this.version, me: claims.name, review: this.reviewNow(this.shadow, claims.name) };
    } catch {
      // Read again, and refused if need be, when a change comes.
    }
  }

  /**
   * Checks `update` from a user with `claims`. When it is allowed, the caller applies it to the document (and only
   * then: the gate follows the document, not the other way round).
   */
  check(update: Uint8Array, claims: CollabClaims): Verdict {
    if (claims.role === 'viewer') return addsNothing(update, this.shadow) ? OK : refuse('viewers cannot edit');
    if (this.foreignClient(update, claims)) return refuse("writes as another user's client");
    if (claims.role === 'editor') {
      this.claimClients(update, claims);
      return OK;
    }
    // A reviewer's change is read through the DOM: without one this throws, rather than refusing every change.
    serverDocument();
    if (addsNothing(update, this.shadow)) return OK;
    const verdict = this.checkReviewer(update, claims);
    if (verdict.ok) this.claimClients(update, claims);
    return verdict;
  }

  /**
   * A top-level map of the shadow by name, or null when it is something else. A type that only ever arrived in
   * updates has no kind yet; asking for it as a map gives it one.
   */
  private mapOf(name: string): Y.Map<unknown> | null {
    if (!this.shadow.share.has(name)) return null;
    try {
      return this.shadow.getMap(name);
    } catch {
      return null;
    }
  }

  private reviewNow(doc: Y.Doc, me: string): FragmentReview {
    const readings: BlockReading[] = [];
    for (const child of doc.getXmlFragment(this.fragmentName).toArray()) {
      if (!(child instanceof Y.XmlElement) && !(child instanceof Y.XmlText)) continue;
      let reading = this.readings.get(child);
      if (!reading) {
        reading = readBlock(child);
        this.readings.set(child, reading);
      }
      readings.push(reading);
    }
    return reviewBlocks(readings, me);
  }

  private checkReviewer(update: Uint8Array, claims: CollabClaims): Verdict {
    const me = claims.name;
    const own = new Set<number>([...clientsIn(update)].filter((client) => (this.owners.get(client) ?? claims.sub) === claims.sub));
    for (const [client, owner] of this.owners) if (owner === claims.sub) own.add(client);

    let before: FragmentReview | null = this.cached && this.cached.version === this.version && this.cached.me === me ? this.cached.review : null;
    const commentsBefore = new Map<string, unknown>();
    const changed: Array<{ type: Y.AbstractType<unknown>; keys: Set<string | null> }> = [];
    const logAdds: unknown[] = [];
    let logDeleted = false;

    // The fragment as it is now, read before the update goes into the shadow.
    const fragmentType = this.shadow.share.get(this.fragmentName);
    if (!before && fragmentType) {
      try {
        before = this.reviewNow(this.shadow, me);
      } catch {
        before = null;
      }
    }

    const onTransaction = (tr: Y.Transaction) => {
      tr.changed.forEach((keys, type) => changed.push({ type: type as Y.AbstractType<unknown>, keys }));
      // Merge-log entries this update adds or removes.
      for (const [name, type] of this.shadow.share) {
        if (!name.startsWith(LOG_PREFIX) || !tr.changed.has(type)) continue;
        let item = (type as unknown as { _start: Y.Item | null })._start;
        for (; item; item = item.right) {
          const isNew = item.id.clock >= (tr.beforeState.get(item.id.client) ?? 0);
          if (item.deleted && !isNew && Y.isDeleted(tr.deleteSet, item.id)) logDeleted = true;
          if (!item.deleted && isNew && item.content instanceof Y.ContentAny) logAdds.push(...item.content.arr);
        }
      }
    };
    const onBefore = () => {
      const map = this.mapOf(this.commentsMapName);
      map?.forEach((value, key) => commentsBefore.set(key, value));
    };
    this.shadow.on('beforeTransaction', onBefore);
    this.shadow.on('afterTransaction', onTransaction);
    try {
      Y.applyUpdate(this.shadow, update, 'gate-check');
    } catch {
      this.resetShadow();
      return refuse('could not be read');
    } finally {
      this.shadow.off('beforeTransaction', onBefore);
      this.shadow.off('afterTransaction', onTransaction);
    }

    // Parts that wait for something the server has not seen would be applied later, unchecked, when it arrives.
    if (this.shadow.store.pendingStructs || this.shadow.store.pendingDs) {
      this.resetShadow();
      return refuse('arrives out of order');
    }
    const verdict = this.judge(claims, own, before, changed, commentsBefore, logAdds, logDeleted);
    if (!verdict.ok) this.resetShadow();
    return verdict;
  }

  private judge(
    claims: CollabClaims,
    own: Set<number>,
    before: FragmentReview | null,
    changed: Array<{ type: Y.AbstractType<unknown>; keys: Set<string | null> }>,
    commentsBefore: Map<string, unknown>,
    logAdds: unknown[],
    logDeleted: boolean
  ): Verdict {
    const names = new Map<Y.AbstractType<unknown>, string>();
    for (const [name, type] of this.shadow.share) names.set(type as Y.AbstractType<unknown>, name);
    const roots = new Set<string>();
    const commentKeys = new Set<string>();
    for (const { type, keys } of changed) {
      const root = rootNameOf(type, names);
      if (root === null) return refuse('changes an unknown part of the document');
      roots.add(root);
      if (root === this.commentsMapName && type === this.shadow.share.get(root)) {
        keys.forEach((key) => typeof key === 'string' && commentKeys.add(key));
      }
    }

    for (const root of roots) {
      if (root === this.fragmentName || root === this.commentsMapName) continue;
      if (root === SEEDS_MAP) return refuse("only an editor can start a document's content");
      if (root.startsWith(LOG_PREFIX)) {
        if (logDeleted) return refuse('removes merge history');
        if (!logAdds.every((record) => logRecordAllowed(record, own))) return refuse('writes merge history it did not make');
        continue;
      }
      if (this.options.allowReviewerType?.(root, claims)) continue;
      return refuse(`changes "${root}", which reviewers cannot change`);
    }

    let threadOwner: ((anchorId: string) => boolean) | null = null;
    if (roots.has(this.commentsMapName)) {
      const map = this.mapOf(this.commentsMapName);
      if (!map) return refuse('changes comments in an unknown shape');
      for (const key of commentKeys) {
        const previous = commentsBefore.get(key);
        const next = map.get(key);
        if (previous !== undefined && !sameUser(authorOf(previous), claims)) return refuse("changes someone else's comment");
        if (next !== undefined && !sameUser(authorOf(next), claims)) return refuse('writes a comment under another name');
      }
    }

    if (roots.has(this.fragmentName)) {
      try {
        this.shadow.getXmlFragment(this.fragmentName);
      } catch {
        return refuse('changes the document in an unknown shape');
      }
      let after: FragmentReview;
      try {
        after = this.reviewNow(this.shadow, claims.name);
      } catch {
        return refuse('leaves the document unreadable');
      }
      const empty = before ?? { base: '', suggestions: { others: new Map(), anchors: new Map() } };
      threadOwner = (anchorId) => {
        const map = this.mapOf(this.commentsMapName);
        if (!map) return false;
        for (const [key, value] of map) {
          if (key.startsWith('t/') && value && typeof value === 'object' && (value as { anchorId?: unknown }).anchorId === anchorId) {
            return sameUser(authorOf(value), claims);
          }
        }
        return false;
      };
      const reason = compareFragments(empty, after, threadOwner);
      if (reason) return refuse(reason);
      // The document is about to be this: keep the reading for the next check.
      this.cached = { version: this.version + 1, me: claims.name, review: after };
    }
    return OK;
  }
}
