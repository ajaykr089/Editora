import * as Y from 'yjs';

/**
 * Repairs for the places where a plain CRDT merge does not do what the people editing meant.
 *
 * 1. Text moved to another block. Yjs has no "move": pressing Enter in a paragraph deletes the text
 *    after the caret and inserts a copy of it in a new paragraph, and joining two paragraphs does the
 *    reverse. A collaborator who types, deletes or formats inside that text at the same time changes
 *    the deleted original, so their words stay behind at the old place (or vanish with a deleted
 *    paragraph), and what they deleted or formatted is back unchanged in the copy. Every local change
 *    that deletes text and inserts the same text elsewhere is logged as a move: which characters went
 *    where, and what the mover had seen. When a move arrives, a client that changed the moved text
 *    without having seen the move does the same to the copy: moves its words there, deletes there what
 *    it deleted, formats there what it formatted. Only the client that made the change repairs it, so
 *    a repair happens once.
 *
 * 2. Formatting someone adds or removes while someone else types at its edge. Bolding "fox" while
 *    someone types right before or after it put the bold's start or end next to the new text, and
 *    whether the text came out bold depended on which client id was lower. Every local formatting
 *    change is logged with the characters it covered and what its author had seen. Text typed at the
 *    same time keeps the formatting it was typed with, unless it was typed strictly inside the
 *    formatted stretch (between two of its characters), where it takes the new formatting. The typist
 *    applies this to their own text.
 */

type Store = Y.Doc['store'];
type IdPair = [number, number];

/** A move: characters deleted in one place and inserted again in another. */
export interface MoveRecord {
  /** Moved characters, as [client, clock, length] runs, in reading order. */
  s: number[];
  /** Where each moved character went, the same way. */
  t: number[];
  /** What the mover had seen of each client with text where the move came from: [client, clock] pairs. */
  k: number[];
  /**
   * 1 when a repair made the move: it moved only the repairer's own text, so others' text attached
   * after it follows too, even text the repairer had seen.
   */
  p?: 1;
  /**
   * 1 when the mover had deleted the text in an earlier change: cut and then pasted, or undone and then done again. That
   * the source is gone then says nothing about what anyone else wanted.
   */
  e?: 1;
  /**
   * On a repair that drops the repairer's copy: characters of the copy that stays that the repairer had
   * deleted in its own copy. Whoever carries that text on later deletes them again: the copy may sit in
   * a removed block, where the deletion could not be made.
   */
  x?: number[];
  /**
   * The character just before the moved text where it was taken from, as [client, clock]. A paragraph
   * made by Enter belongs right after the paragraph that holds this character.
   */
  b?: number[];
}

/** A formatting change. */
export interface FormatRecord {
  /** The characters it covered, as [client, clock, length] runs. */
  r: number[];
  /** The formatting it set (null removes). */
  a: Record<string, unknown>;
  /** What its author had seen of each client with text in the paragraph: [client, clock] pairs. */
  k: number[];
  /** The author's client id and clock when it was made. */
  c: [number, number];
}

export type LogRecord = MoveRecord | FormatRecord;
export const isMoveRecord = (record: LogRecord): record is MoveRecord => 's' in record;
export const isFormatRecord = (record: LogRecord): record is FormatRecord => 'r' in record && !('s' in record);

const idKey = (client: number, clock: number): string => `${client}:${clock}`;

export function itemsOf(type: Y.AbstractType<any>): Y.Item[] {
  const items: Y.Item[] = [];
  let item = (type as unknown as { _start: Y.Item | null })._start;
  while (item) {
    items.push(item);
    item = item.right;
  }
  return items;
}

function isNew(item: Y.Item, tr: Y.Transaction): boolean {
  return item.id.clock >= (tr.beforeState.get(item.id.client) ?? 0);
}

/** Tells whether an item was deleted by the transaction. Inside an open transaction pass the set. */
type DeletedNow = (item: Y.Item) => boolean;
const deletedBy =
  (tr: Y.Transaction): DeletedNow =>
  (item) =>
    Y.isDeleted(tr.deleteSet, item.id);

/** Whether the item was there, undeleted, before the transaction. */
function liveBefore(item: Y.Item, tr: Y.Transaction, deletedNow: DeletedNow): boolean {
  return !isNew(item, tr) && (!item.deleted || deletedNow(item));
}

const liveNow = (item: Y.Item): boolean => !item.deleted;

function itemAt(store: Store, client: number, clock: number): Y.Item | null {
  if (!store.clients.has(client) || Y.getState(store, client) <= clock) return null;
  const struct = Y.getItem(store, Y.createID(client, clock));
  return struct instanceof Y.Item ? struct : null;
}

function contains(item: Y.Item, id: Y.ID | null): boolean {
  return id !== null && item.id.client === id.client && item.id.clock <= id.clock && id.clock < item.id.clock + item.length;
}

/** What a run of characters stands for: text, or one character per inline element. */
function charsOf(item: Y.Item): string | null {
  if (item.content instanceof Y.ContentString) return item.content.str;
  if (item.content instanceof Y.ContentType || item.content instanceof Y.ContentEmbed) return '\uFFFC'.repeat(item.length);
  return null;
}

function formatsBefore(items: Y.Item[], index: number, live: (item: Y.Item) => boolean): Record<string, unknown> {
  const attrs: Record<string, unknown> = {};
  for (let i = 0; i < index; i++) {
    const item = items[i];
    if (!(item.content instanceof Y.ContentFormat) || !live(item)) continue;
    const { key, value } = item.content;
    if (value === null) delete attrs[key];
    else attrs[key] = value;
  }
  return attrs;
}

function valueBefore(items: Y.Item[], index: number, key: string, live: (item: Y.Item) => boolean): unknown {
  for (let i = index - 1; i >= 0; i--) {
    const item = items[i];
    if (item.content instanceof Y.ContentFormat && item.content.key === key && live(item)) return item.content.value;
  }
  return null;
}

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Characters before `item` in the text as it is now. */
function indexOf(items: Y.Item[], item: Y.Item): number {
  let index = 0;
  for (const other of items) {
    if (other === item) return index;
    if (other.countable && !other.deleted) index += other.length;
  }
  return index;
}

function compress(ids: IdPair[]): number[] {
  const out: number[] = [];
  for (const [client, clock] of ids) {
    const n = out.length;
    if (n && out[n - 3] === client && out[n - 2] + out[n - 1] === clock) out[n - 1]++;
    else out.push(client, clock, 1);
  }
  return out;
}

function expand(runs: number[]): IdPair[] {
  const ids: IdPair[] = [];
  for (let i = 0; i + 2 < runs.length; i += 3) {
    for (let j = 0; j < runs[i + 2]; j++) ids.push([runs[i], runs[i + 1] + j]);
  }
  return ids;
}

/** What the doc has seen of every client with an item in `texts`, as [client, clock] pairs. */
function knowledge(store: Store, texts: Iterable<Y.AbstractType<any>>): number[] {
  const clients = new Set<number>();
  for (const text of texts) for (const item of itemsOf(text)) clients.add(item.id.client);
  const known: number[] = [];
  for (const client of clients) known.push(client, Y.getState(store, client));
  return known;
}

function knownMap(pairs: number[]): Map<number, number> {
  const known = new Map<number, number>();
  for (let i = 0; i + 1 < pairs.length; i += 2) known.set(pairs[i], pairs[i + 1]);
  return known;
}

// ---------------------------------------------------------------------------------------------
// Recording
// ---------------------------------------------------------------------------------------------

/** Logs a formatting change about to be made to `text` over [index, index + length). */
export function formatRecord(text: Y.XmlText, index: number, length: number, attrs: Record<string, unknown>): FormatRecord | null {
  const doc = text.doc;
  if (!doc) return null;
  const ids: IdPair[] = [];
  let count = 0;
  for (const item of itemsOf(text)) {
    if (!item.countable || item.deleted) continue;
    for (let i = 0; i < item.length; i++, count++) if (count >= index && count < index + length) ids.push([item.id.client, item.id.clock + i]);
  }
  if (!ids.length) return null;
  return {
    r: compress(ids),
    a: { ...attrs },
    k: knowledge(doc.store, [text]),
    c: [doc.clientID, Y.getState(doc.store, doc.clientID)]
  };
}

interface CharRun {
  text: Y.AbstractType<any>;
  chars: string;
  ids: IdPair[];
}

/** Runs of characters that the transaction deleted (or, with `inserted`, inserted), per text. */
function changedRuns(tr: Y.Transaction, texts: Set<Y.AbstractType<any>>, inserted: boolean, deletedNow: Set<Y.Item>): CharRun[] {
  const runs: CharRun[] = [];
  for (const text of texts) {
    let run: CharRun | null = null;
    for (const item of itemsOf(text)) {
      if (!item.countable) continue;
      const changed = inserted ? isNew(item, tr) && !item.deleted : deletedNow.has(item) && !isNew(item, tr);
      const chars = changed ? charsOf(item) : null;
      if (chars === null) {
        // Deleted text is not there in the version the run belongs to: it does not break a run.
        if (!item.deleted) run = null;
        continue;
      }
      if (!run) {
        run = { text, chars: '', ids: [] };
        runs.push(run);
      }
      run.chars += chars;
      for (let i = 0; i < item.length; i++) run.ids.push([item.id.client, item.id.clock + i]);
    }
  }
  return runs;
}

/** Longest stretch `a` and `b` share, as [start in a, start in b, length]. Characters taken already are skipped. */
function longestShared(a: string, aTaken: boolean[], b: string, bTaken: boolean[]): [number, number, number] {
  if (a.length * b.length > 4_000_000) {
    // A big paste or cut: look for the shorter one inside the longer one, nothing finer.
    if (aTaken.some(Boolean) || bTaken.some(Boolean)) return [0, 0, 0];
    if (a.length <= b.length) {
      const at = b.indexOf(a);
      return at < 0 ? [0, 0, 0] : [0, at, a.length];
    }
    const at = a.indexOf(b);
    return at < 0 ? [0, 0, 0] : [at, 0, b.length];
  }
  let best: [number, number, number] = [0, 0, 0];
  let previous = new Uint32Array(b.length + 1);
  let current = new Uint32Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1] && !aTaken[i - 1] && !bTaken[j - 1]) {
        current[j] = previous[j - 1] + 1;
        if (current[j] > best[2]) best = [i - current[j], j - current[j], current[j]];
      } else {
        current[j] = 0;
      }
    }
    [previous, current] = [current, previous];
    current.fill(0);
  }
  return best;
}

export interface RecentDeletion extends CharRun {
  at: number;
}

/** How long a deletion can wait for its text to be pasted back as a move (cut, then paste). */
const RECENT_DELETION_MS = 60_000;
const RECENT_DELETION_LIMIT = 20;

/** The element holding the block that holds `text`, if any. */
function blockParent(text: Y.AbstractType<any>): Array<Y.AbstractType<any>> {
  const block = text.parent;
  const parent = block instanceof Y.XmlElement ? block.parent : null;
  return parent instanceof Y.XmlFragment || parent instanceof Y.XmlElement ? [parent] : [];
}

/** The character before [client, clock] in its text, of those `visible` accepts. */
function charBefore(store: Store, id: IdPair, visible: (item: Y.Item) => boolean): IdPair | null {
  const item = itemAt(store, id[0], id[1]);
  if (!item || !(item.parent instanceof Y.XmlText)) return null;
  if (id[1] > item.id.clock && visible(item)) return [id[0], id[1] - 1];
  for (let other = item.left; other; other = other.left) {
    if (other.countable && visible(other)) return [other.id.client, other.id.clock + other.length - 1];
  }
  return null;
}

/** What an open transaction deleted. Its delete set is not sorted until it closes. */
export function deletedIn(tr: Y.Transaction): Set<Y.Item> {
  const deleted = new Set<Y.Item>();
  Y.iterateDeletedStructs(tr, tr.deleteSet, (struct) => {
    if (struct instanceof Y.Item) deleted.add(struct);
  });
  return deleted;
}

/**
 * The moves an open local transaction made: text it deleted and inserted again elsewhere (Enter,
 * joining paragraphs, drag and drop), or text a recent transaction deleted that this one pasted (cut,
 * then paste). Updates `recent` with this transaction's deletions.
 */
export function detectMoves(tr: Y.Transaction, recent: RecentDeletion[], now: number): MoveRecord[] {
  const store = tr.doc.store;
  const deletedNow = deletedIn(tr);
  const deletedTexts = new Set<Y.AbstractType<any>>();
  for (const item of deletedNow) if (item.countable && item.parent instanceof Y.XmlText) deletedTexts.add(item.parent);
  const insertedTexts = new Set<Y.AbstractType<any>>();
  const me = tr.doc.clientID;
  const structs = store.clients.get(me) ?? [];
  const before = tr.beforeState.get(me) ?? 0;
  for (let i = before > 0 ? Y.findIndexSS(structs, before - 1) : 0; i < structs.length; i++) {
    const struct = structs[i];
    if (struct instanceof Y.Item && struct.id.clock + struct.length > before && !struct.deleted && struct.countable && struct.parent instanceof Y.XmlText) {
      insertedTexts.add(struct.parent);
    }
  }

  const deleted = changedRuns(tr, deletedTexts, false, deletedNow);
  const inserted = changedRuns(tr, insertedTexts, true, deletedNow);
  for (let i = recent.length - 1; i >= 0; i--) if (now - recent[i].at > RECENT_DELETION_MS) recent.splice(i, 1);

  const records: MoveRecord[] = [];
  if (inserted.length) {
    const sources: Array<{ run: CharRun; taken: boolean[]; earlier: boolean }> = [
      ...deleted.map((run) => ({
        run,
        taken: new Array(run.chars.length).fill(false),
        earlier: false
      })),
      ...recent.map((run) => ({
        run,
        taken: new Array(run.chars.length).fill(false),
        earlier: true
      }))
    ];
    // This transaction's own deletions first: a recent one is only a cut waiting for its paste.
    const targetTaken = new Map(inserted.map((target) => [target, new Array(target.chars.length).fill(false)]));
    for (const pass of [false, true])
      for (const target of inserted) {
        const taken = targetTaken.get(target)!;
        for (;;) {
          let best: {
            source: (typeof sources)[number];
            match: [number, number, number];
          } | null = null;
          for (const source of sources) {
            if (source.earlier !== pass) continue;
            const match = longestShared(source.run.chars, source.taken, target.chars, taken);
            if (!best || match[2] > best.match[2]) best = { source, match };
          }
          if (!best) break;
          const [from, to, length] = best.match;
          const whole = length === best.source.run.chars.length && length === target.chars.length;
          const enough = best.source.earlier ? length >= 3 : length >= 2 || (length === 1 && whole);
          if (!enough) break;
          for (let i = 0; i < length; i++) {
            best.source.taken[from + i] = true;
            taken[to + i] = true;
          }
          const record: MoveRecord = {
            s: compress(best.source.run.ids.slice(from, from + length)),
            t: compress(target.ids.slice(to, to + length)),
            // With the blocks around the text's block: whether a paragraph made here had seen the ones beside it.
            k: knowledge(store, [best.source.run.text, ...blockParent(best.source.run.text)])
          };
          const left = best.source.earlier ? null : charBefore(store, best.source.run.ids[from], (item) => !item.deleted || (deletedNow.has(item) && !isNew(item, tr)));
          if (left) record.b = left;
          if (best.source.earlier) record.e = 1;
          records.push(record);
        }
      }
  }

  for (const run of deleted) recent.push({ ...run, at: now });
  if (recent.length > RECENT_DELETION_LIMIT) recent.splice(0, recent.length - RECENT_DELETION_LIMIT);
  return records;
}

// ---------------------------------------------------------------------------------------------
// Following moves
// ---------------------------------------------------------------------------------------------

/** Every logged move, character by character: where a moved character's copy is. */
export class MoveIndex {
  /**
   * Where each moved character went. Two people moving the same text at once both made a copy. The one
   * where the character sits nearer the start of its move stays: of two paragraphs split off one
   * paragraph at once, each keeps its own part. Equally near (the same text moved twice): lower client id.
   */
  private readonly targets = new Map<string, IdPair>();
  private readonly allTargets = new Map<string, IdPair[]>();
  /** Where each copy came from. */
  private readonly sources = new Map<string, IdPair>();
  /** How far into its move each copy is. */
  private readonly placeInMove = new Map<string, number>();
  /** For the first character of a move's copy: the character that was before the text it took. */
  private readonly lefts = new Map<string, IdPair>();
  /** For the first character of a move's copy: what the move's author had seen. */
  private readonly firstKnown = new Map<string, Map<number, number>>();

  private readonly knownBy = new Map<string, Map<number, number>>();
  /** Every character some move made. */
  private readonly copiesMade = new Set<string>();
  /** For text a repair here put after a character: that character (by the text's first character). */
  readonly placedAfter = new Map<string, IdPair>();
  /**
   * Text (by its first character before any move) a repair here carried on by where an earlier repair
   * had put it: done once only. Two pieces each put after the other would carry each other on for ever.
   */
  readonly placeFollowed = new Set<string>();

  /** The character a chain of copies started from. */
  root(client: number, clock: number): IdPair {
    let id: IdPair = [client, clock];
    for (let hops = 0; hops < 64; hops++) {
      const source = this.sources.get(idKey(...id));
      if (!source) return id;
      id = source;
    }
    return id;
  }
  /** Characters a repair here deleted (a collaborator's deletion mirrored onto a copy). */
  readonly repairDeleted = new Set<string>();

  /** Whether the character is a copy a move made (it may have moved on, and been cleared away, since). */
  isCopy(client: number, clock: number): boolean {
    return this.copiesMade.has(idKey(client, clock));
  }

  add(record: MoveRecord): void {
    const sources = expand(record.s);
    const targets = expand(record.t);
    const known = knownMap(record.k);
    if (record.b && targets.length) this.lefts.set(idKey(...targets[0]), [record.b[0], record.b[1]]);
    // Only the move that made the copy: a drop names the copy that stays as its target too.
    if (targets.length && !this.firstKnown.has(idKey(...targets[0]))) this.firstKnown.set(idKey(...targets[0]), known);
    // A copy made by someone who had seen the other copy replaces it; two made at once: see `targets`.
    const knows = (by: Map<number, number> | undefined, id: IdPair) => (by?.get(id[0]) ?? 0) > id[1];
    for (let i = 0; i < Math.min(sources.length, targets.length); i++) {
      const key = idKey(...sources[i]);
      const existing = this.targets.get(key);
      const existingPlace = existing ? (this.placeInMove.get(idKey(...existing)) ?? 0) : 0;
      const before = existing && (i < existingPlace || (i === existingPlace && targets[i][0] < existing[0]));
      const replaces = !existing || knows(known, existing) || (!knows(this.knownBy.get(idKey(...existing)), targets[i]) && before);
      this.placeInMove.set(idKey(...targets[i]), i);
      if (replaces) {
        this.targets.set(key, targets[i]);
        this.knownBy.set(idKey(...targets[i]), known);
      }
      this.copiesMade.add(idKey(...targets[i]));
      this.sources.set(idKey(...targets[i]), sources[i]);
      const all = this.allTargets.get(key) ?? [];
      if (!all.some((id) => id[0] === targets[i][0] && id[1] === targets[i][1])) all.push(targets[i]);
      this.allTargets.set(key, all);
    }
  }

  /** Where the moves of [client, clock] end, whether or not that character is still in the doc. */
  end(client: number, clock: number): IdPair {
    let id: IdPair = [client, clock];
    for (let hops = 0; hops < 64; hops++) {
      const next = this.targets.get(idKey(...id));
      if (!next) return id;
      id = next;
    }
    return id;
  }

  /**
   * The character that was before the text a move took, for the first character of the move's copy
   * (or of the copy it was made from, and so on).
   */
  leftOf(client: number, clock: number): IdPair | undefined {
    let id: IdPair = [client, clock];
    for (let hops = 0; hops < 16; hops++) {
      const left = this.lefts.get(idKey(...id));
      if (left) return left;
      const source = this.sources.get(idKey(...id));
      if (!source) return undefined;
      id = source;
    }
    return undefined;
  }

  /** Whether the move that made the copy starting at [client, clock] was made knowing the item `id`. */
  madeKnowing(client: number, clock: number, id: Y.ID): boolean {
    return (this.firstKnown.get(idKey(client, clock))?.get(id.client) ?? 0) > id.clock;
  }

  /** The character a copy was made from. */
  source(client: number, clock: number): IdPair | undefined {
    return this.sources.get(idKey(client, clock));
  }

  /** Whether two characters are copies made by the same move. */
  sameCopy(a: IdPair, b: IdPair): boolean {
    const known = this.knownBy.get(idKey(...a));
    return !!known && known === this.knownBy.get(idKey(...b));
  }

  /** Whether the copy `kept` was made by someone who had seen the copy `other`. */
  knew(kept: IdPair, other: IdPair): boolean {
    return (this.knownBy.get(idKey(...kept))?.get(other[0]) ?? 0) > other[1];
  }

  /** The copy of a moved character that stays, and every copy made of it. */
  copies(client: number, clock: number): { kept: IdPair | undefined; all: IdPair[] } {
    const key = idKey(client, clock);
    return { kept: this.targets.get(key), all: this.allTargets.get(key) ?? [] };
  }

  /**
   * Where the character [client, clock] is now: itself, or, when it was deleted by a move, its copy
   * (following moves of the copy too).
   */
  follow(store: Store, client: number, clock: number): { item: Y.Item; offset: number } | null {
    let id: IdPair = [client, clock];
    for (let hops = 0; hops < 64; hops++) {
      const item = itemAt(store, id[0], id[1]);
      const next = this.targets.get(idKey(id[0], id[1]));
      // A copy that was itself moved on and cleared away (a paragraph made and joined away again) is
      // gone from the doc, but its move still says where the text went.
      if (!item) {
        if (!next) return null;
        id = next;
        continue;
      }
      if (!item.deleted || !next) return { item, offset: id[1] - item.id.clock };
      id = next;
    }
    return null;
  }
}

/**
 * For an anchor character that was deleted in a block that is gone: no repair will ever carry it on, so
 * the position next to the nearest character beside it that was carried somewhere live.
 */
function nearestCarried(store: Store, moves: MoveIndex, anchor: Anchor): Anchor | null {
  const found = moves.follow(store, anchor.id[0], anchor.id[1]);
  // Still there, or deleted in a block that stays (text can go next to a deleted character): as is.
  if (found && (!found.item.deleted || (found.item.parent instanceof Y.XmlText && isLive(found.item.parent)))) return null;
  const carried = (id: IdPair) => {
    const near = moves.follow(store, id[0], id[1]);
    return !!near && !near.item.deleted && near.item.parent instanceof Y.XmlText && isLive(near.item.parent);
  };
  const steps = anchor.after ? [-1, 1] : [1, -1];
  if (found && found.item.parent instanceof Y.XmlText) {
    const items = itemsOf(found.item.parent);
    const at = indexOf(items, found.item);
    for (const step of steps) {
      // Character by character: one item can hold both carried and deleted characters.
      for (let i = at; i >= 0 && i < items.length; i += step) {
        const item = items[i];
        if (!item.countable) continue;
        const from = i === at ? found.offset + step : step === -1 ? item.length - 1 : 0;
        for (let offset = from; offset >= 0 && offset < item.length; offset += step) {
          const id: IdPair = [item.id.client, item.id.clock + offset];
          if (carried(id)) return { id, after: step === -1 };
        }
      }
    }
    return null;
  }
  // Cleared away with its block: the characters of the same copy are its neighbours, clock by clock.
  const end = moves.end(anchor.id[0], anchor.id[1]);
  for (const step of steps) {
    for (let k = 1; k <= 4096; k++) {
      const id: IdPair = [end[0], end[1] + step * k];
      if (!moves.sameCopy(id, end)) break;
      if (carried(id)) return { id, after: step === -1 };
    }
  }
  return null;
}

/** A text position given as a character: just after it, or just before it. */
export interface Anchor {
  id: IdPair;
  after: boolean;
}

/** The text and index a position anchored at a character has now, following moves. */
export function resolveAnchor(store: Store, moves: MoveIndex, anchor: Anchor): { text: Y.XmlText; index: number } | null {
  const found = moves.follow(store, anchor.id[0], anchor.id[1]);
  if (!found || !(found.item.parent instanceof Y.XmlText)) return null;
  const items = itemsOf(found.item.parent);
  let index = indexOf(items, found.item);
  if (!found.item.deleted) index += found.offset + (anchor.after ? 1 : 0);
  return { text: found.item.parent, index };
}

/** Anchors for a caret at `index` in `text`: the character before it (or after it, at the start). */
export function anchorAt(text: Y.XmlText, index: number): Anchor | null {
  let count = 0;
  let next: Anchor | null = null;
  for (const item of itemsOf(text)) {
    if (!item.countable || item.deleted) continue;
    if (index > count && index <= count + item.length)
      return {
        id: [item.id.client, item.id.clock + (index - count - 1)],
        after: true
      };
    if (index === count && !next) next = { id: [item.id.client, item.id.clock], after: false };
    count += item.length;
  }
  return next;
}

export interface PlannedMove {
  /** The characters to take out. */
  items: Y.Item[];
  /** What to put in their place: text with its formatting, or an inline element to copy. */
  pieces: Array<{
    insert: string | Y.XmlElement;
    attrs: Record<string, unknown>;
  }>;
  anchor: Anchor;
  /** The characters' ids, kept when the move has to wait (its item objects may be split or merged by then). */
  ids?: IdPair[];
  /** Planned by where a repair here had put the text (see `MoveIndex.placedAfter`). */
  viaPlace?: boolean;
}

const idsOf = (items: Y.Item[]): IdPair[] => items.flatMap((item) => Array.from({ length: item.length }, (_, i): IdPair => [item.id.client, item.id.clock + i]));

export interface RepairPlan {
  moves: PlannedMove[];
  /** Copies of characters this client deleted while they were being moved. */
  deletions: IdPair[];
  /** Copies of characters this client formatted while they were being moved, with that formatting. */
  formats: Array<{ id: IdPair; attrs: Record<string, unknown> }>;
  /** This client's copies of text someone else moved at the same time, and the copy that stays instead. */
  dropped: Array<{ mine: IdPair; kept: IdPair }>;
  /** Of `deletions`: the ones mirrored from this client's dropped copy (sent along with the drop). */
  droppedDeleted?: IdPair[];
  /** Characters to delete wherever they are once the moves are made (deleted by a collaborator's drop). */
  afterMoves?: IdPair[];
  /** Whether a character was there before the change being repaired (it may have gone with its block since). */
  wasLive?: (item: Y.Item) => boolean;
}

/**
 * What this client changed in text that a transaction's moves took elsewhere, and what to do about it
 * in the copies. Read before the transaction's deleted content is cleared. With `own` (an undo or redo
 * this client just made) any text the move left behind between moved characters goes along.
 */
export function planMoveRepairs(
  tr: Y.Transaction,
  records: MoveRecord[],
  ownFormats: FormatRecord[],
  deletedNow: DeletedNow = deletedBy(tr),
  own = false,
  moves?: MoveIndex,
  /** Leave out text this same change made (a repair carrying on after moving text already). */
  skipNew = false
): RepairPlan {
  const store = tr.doc.store;
  const me = tr.doc.clientID;
  const plan: RepairPlan = { moves: [], deletions: [], formats: [], dropped: [], wasLive: (item) => !item.deleted || liveBefore(item, tr, deletedNow) };
  if (!records.length) return plan;
  // The transaction's moves together: text left between two of them (one moved "wo", another "rld")
  // sits between moved characters.
  const targetOf = new Map<string, IdPair>();
  /** Where these records put each character, whether or not that copy stays. */
  const copyOf = new Map<string, IdPair>();
  const sources: IdPair[] = [];
  /** Sources a repair moved: its author's own text, which may never have been live here. */
  const repaired = new Set<string>();
  /** Sources their mover had deleted before. */
  const cut = new Set<string>();
  // Characters a collaborator deleted in a copy of theirs that gave way: deleted again once carried.
  if (!own) for (const record of records) if (record.x) (plan.afterMoves ??= []).push(...expand(record.x));
  let seenOfMe = Infinity;
  /** For each target, how much of this client's text the record that made it had seen. */
  const seenAt = new Map<string, number>();
  for (const record of records) {
    const from = expand(record.s);
    const to = expand(record.t);
    const seenBy = knownMap(record.k).get(me) ?? 0;
    to.forEach((id) => seenAt.set(idKey(...id), Math.min(seenAt.get(idKey(...id)) ?? Infinity, seenBy)));
    from.forEach((id, i) => {
      if (!to[i]) return;
      if (!copyOf.has(idKey(...id))) copyOf.set(idKey(...id), to[i]);
      // Another copy of these characters stays (this client's own, or a third one): this record did not move them.
      const kept = !own && moves ? moves.copies(id[0], id[1]).kept : undefined;
      if (kept && (kept[0] !== to[i][0] || kept[1] !== to[i][1])) return;
      targetOf.set(idKey(...id), to[i]);
      sources.push(id);
      if (record.p === 1) repaired.add(idKey(...id));
      if (record.e === 1) cut.add(idKey(...id));
    });
    seenOfMe = Math.min(seenOfMe, knownMap(record.k).get(me) ?? 0);
  }
  const isMoved = (id: Y.ID | null): boolean => id !== null && targetOf.has(idKey(id.client, id.clock));
  // A character this client moved away itself: text it put next to the old copy afterwards (a join
  // appending after a paragraph's deleted text) was not typed next to it.
  const movedByMe = (id: Y.ID): boolean => !own && !!moves && moves.copies(id.client, id.clock).all.some((copy) => copy[0] === me);
  const byRepair = records.some((record) => record.p === 1);

  // Text this client moved too, at the same time: a second copy. The lower client id's copy stays.
  const droppedKeys = new Set<string>();
  if (!own && moves) {
    for (const [client, clock] of sources) {
      const { kept, all } = moves.copies(client, clock);
      const mine = all.find((id) => id[0] === me);
      if (!kept || !mine || kept[0] === me) continue;
      // Made knowing this client's copy (a collaborator carried its typing through it): nothing to drop.
      if (moves.knew(kept, mine)) continue;
      // This client may have moved its copy on since (split it again): drop where it is now.
      const now = moves.follow(store, mine[0], mine[1]);
      const at: IdPair = now && now.item.id.client === me ? [me, now.item.id.clock + now.offset] : mine;
      plan.dropped.push({ mine: at, kept });
      droppedKeys.add(idKey(...at));
      // Deleted in this client's copy before the copy that stays arrived: delete it there too.
      const item = itemAt(store, at[0], at[1]);
      if (!item || (item.deleted && !deletedNow(item))) {
        plan.deletions.push(kept);
        (plan.droppedDeleted ??= []).push(kept);
      }
    }
  }
  const isDropped = (item: Y.Item) => droppedKeys.has(idKey(item.id.client, item.id.clock));
  // Formatting this client gave its copy that goes: the copy that stays gets it.
  if (plan.dropped.length) {
    const keptOf = new Map(plan.dropped.map((pair) => [idKey(...pair.mine), pair.kept]));
    for (const format of ownFormats) {
      for (const id of expand(format.r)) {
        // (This client may have moved its copy on since it formatted it: where it is now.)
        const now = moves?.follow(store, id[0], id[1]);
        const kept = keptOf.get(idKey(...id)) ?? (now ? keptOf.get(idKey(now.item.id.client, now.item.id.clock + now.offset)) : undefined);
        if (kept) plan.formats.push({ id: kept, attrs: format.a });
      }
    }
  }

  const texts = new Set<Y.AbstractType<any>>();
  for (const [client, clock] of sources) {
    const item = itemAt(store, client, clock);
    // Deleted before the move arrived, without the mover knowing: delete the copy too. (Cleared away
    // already, with the block it was in: deleted before this change too, since clearing waits for the
    // end of a change.) A character moved elsewhere by someone else as well was not deleted: its
    // copies settle that.
    const target = targetOf.get(idKey(client, clock))!;
    const movedToo = moves ? moves.copies(client, clock).all.some((id) => id[0] !== target[0] || id[1] !== target[1]) : false;
    const wasCut = cut.has(idKey(client, clock));
    if (!item) {
      if (wasCut) continue;
      const intermediate = repaired.has(idKey(client, clock)) || !!moves?.isCopy(client, clock);
      const hereBefore = clock < (tr.beforeState.get(client) ?? 0);
      // Deleted on purpose here before it was cleared away with its block: that still counts.
      const deletedHere = !!moves?.repairDeleted.has(idKey(client, clock));
      if (!own && !movedToo && hereBefore && (!intermediate || deletedHere)) plan.deletions.push(target);
      continue;
    }
    if (item.parent instanceof Y.XmlText) texts.add(item.parent);
    if (!own && !wasCut && item.deleted && !deletedNow(item) && !movedToo) plan.deletions.push(target);
  }

  // A paragraph the move removed, though every character in it stays in another copy: what this
  // client typed there needs a place too.
  if (!own) {
    for (const key of copyOf.keys()) {
      if (targetOf.has(key)) continue;
      const [client, clock] = key.split(':').map(Number);
      const item = itemAt(store, client, clock);
      const block = item?.parent instanceof Y.XmlText ? item.parent.parent : null;
      if (item && block instanceof Y.XmlElement && block._item && deletedNow(block._item)) texts.add(item.parent as Y.XmlText);
    }
  }

  // Formatting this client gave moved characters without having seen the move.
  if (!own) {
    for (const format of ownFormats) {
      if (format.c[1] < seenOfMe) continue;
      for (const id of expand(format.r)) {
        const target = targetOf.get(idKey(...id));
        if (target) plan.formats.push({ id: target, attrs: format.a });
      }
    }
  }

  for (const text of texts) {
    const items = itemsOf(text);
    const position = new Map(items.map((item, i) => [item, i]));
    const movedAt = (index: number): boolean => {
      const item = items[index];
      return isMoved(item.id) || (item.length > 1 && isMoved(Y.createID(item.id.client, item.id.clock + item.length - 1)));
    };
    const candidate = (item: Y.Item): boolean => {
      if (!item.countable || charsOf(item) === null || isMoved(item.id) || isDropped(item)) return false;
      // (Not text this same change put there: a repair that just moved it put it where it belongs.)
      if (own) return !item.deleted && !(skipNew && isNew(item, tr));
      if (item.id.client !== me) return false;
      if (item.id.clock >= seenOfMe && liveBefore(item, tr, deletedNow)) return true;
      return !item.deleted; // left behind between moved characters (an undo restores only its own text)
    };
    let group: Y.Item[] = [];
    const flush = () => {
      if (group.length) planGroup(group, items, position, isMoved, movedAt, tr, deletedNow, own || (group[0].id.clock < seenOfMe && !byRepair), plan, movedByMe, group[0].id.clock < seenOfMe, (id) => copyOf.get(idKey(id.client, id.clock)), (id) => moves?.placedAfter.get(idKey(id.client, id.clock)), skipNew, (id) => !!moves?.placeFollowed.has(idKey(...moves.root(id.client, id.clock))));
      group = [];
    };
    for (const item of items) {
      if (!item.countable) continue;
      if (candidate(item)) group.push(item);
      else if (liveBefore(item, tr, deletedNow) || isNew(item, tr)) flush();
    }
    flush();
  }

  // Where the moved text landed: this client's words typed at that very spot, unseen by the mover,
  // stay next to the character they were typed after (or, at the start, before), with the moved text
  // on the other side. Otherwise the client ids decide which comes first.
  if (!own) {
    const targetKeys = new Set(Array.from(targetOf.values(), (id) => idKey(...id)));
    const isTarget = (item: Y.Item) => targetKeys.has(idKey(item.id.client, item.id.clock));
    const planned = new Set(plan.moves.flatMap((move) => move.items));
    // Per text: what the records that landed there had seen of this client's text.
    const targetTexts = new Map<Y.AbstractType<any>, number>();
    for (const id of targetOf.values()) {
      const item = itemAt(store, id[0], id[1]);
      if (!item || !(item.parent instanceof Y.XmlText)) continue;
      const seenBy = seenAt.get(idKey(...id)) ?? seenOfMe;
      targetTexts.set(item.parent, Math.min(targetTexts.get(item.parent) ?? Infinity, seenBy));
    }
    for (const [text, seenHere] of targetTexts) {
      const items = itemsOf(text);
      const unseen = (item: Y.Item) =>
        item.countable &&
        !item.deleted &&
        item.id.client === me &&
        item.id.clock >= seenHere &&
        !isTarget(item) &&
        !planned.has(item) &&
        !isDropped(item) &&
        charsOf(item) !== null;
      const targetBetween = (from: number, to: number) => {
        for (let i = from + 1; i < to; i++) if (items[i].countable && !items[i].deleted && isTarget(items[i])) return true;
        return false;
      };
      for (let i = 0; i < items.length; i++) {
        if (!unseen(items[i])) continue;
        const start = i;
        while (i + 1 < items.length && (unseen(items[i + 1]) || !items[i + 1].countable || items[i + 1].deleted)) i++;
        const group = items.slice(start, i + 1).filter(unseen);
        const first = group[0];
        const last = group[group.length - 1];
        const origin = first.origin ? items.findIndex((item) => contains(item, first.origin)) : -1;
        const right = last.rightOrigin ? items.findIndex((item) => contains(item, last.rightOrigin)) : -1;
        let anchor: Anchor | null = null;
        if (origin >= 0 && !items[origin].deleted) {
          if (targetBetween(origin, start)) anchor = { id: [first.origin!.client, first.origin!.clock], after: true };
        } else if (!first.origin && right >= 0 && !items[right].deleted) {
          if (targetBetween(items.indexOf(last), right)) anchor = { id: [last.rightOrigin!.client, last.rightOrigin!.clock], after: false };
        }
        if (!anchor) continue;
        const pieces: PlannedMove['pieces'] = [];
        for (const item of group) {
          const attrs = formatsBefore(items, items.indexOf(item), liveNow);
          if (item.content instanceof Y.ContentString) pieces.push({ insert: item.content.str, attrs });
          else if (item.content instanceof Y.ContentType && item.content.type instanceof Y.XmlElement)
            pieces.push({ insert: item.content.type.clone(), attrs });
        }
        plan.moves.push({ items: group, pieces, anchor });
      }
    }
  }
  // Text that goes next to a character deleted in a block that is going away: next to the nearest
  // character beside it that is carried on, found now, before the block's content is cleared.
  if (moves) {
    for (const move of plan.moves) {
      const near = nearestCarried(store, moves, move.anchor);
      if (near) move.anchor = near;
    }
  }
  return plan;
}

function planGroup(
  group: Y.Item[],
  items: Y.Item[],
  position: Map<Y.Item, number>,
  isMoved: (id: Y.ID | null) => boolean,
  movedAt: (index: number) => boolean,
  tr: Y.Transaction,
  deletedNow: DeletedNow,
  onlyBetween: boolean,
  plan: RepairPlan,
  movedByMe: (id: Y.ID) => boolean = () => false,
  seen = false,
  copyOf: (id: Y.ID) => IdPair | undefined = () => undefined,
  placedAfter: (id: Y.ID) => IdPair | undefined = () => undefined,
  skipNew = false,
  placeFollowed: (id: Y.ID) => boolean = () => false
): void {
  const first = group[0];
  const last = group[group.length - 1];
  const store = (first.parent as Y.AbstractType<any>).doc!.store;
  // Typed after formatting ended (or before it starts): the character next to it is what counts.
  const live = (id: Y.ID | null) => (id && !movedByMe(id) ? id : null);
  // Typed after text this repair carries already (someone typed between the two): it goes along.
  const carried = (id: Y.ID) => {
    const item = items.find((other) => contains(other, id));
    return !!item && plan.moves.some((move) => move.items.includes(item));
  };
  // Text a repair here put after a character: that character, even when Yjs gave the text a formatting
  // marker as its origin (whose own origin is where the marker was first made, maybe moved since).
  const originItem = first.origin ? itemAt(store, first.origin.client, first.origin.clock) : null;
  const placed = originItem && !originItem.countable && !placeFollowed(first.id) ? placedAfter(first.id) : undefined;
  const byOrigin = live(charOrigin(store, first.origin, false));
  const byPlace = placed ? live(Y.createID(placed[0], placed[1])) : null;
  const viaPlace = !(byOrigin && (isMoved(byOrigin) || carried(byOrigin))) && !!byPlace && isMoved(byPlace);
  const origin = viaPlace ? byPlace : byOrigin;
  const rightOrigin = live(charOrigin(store, last.rightOrigin, true));
  // The nearest characters on either side that are neither this group nor text deleted earlier.
  let left = -1;
  for (let i = position.get(first)! - 1; i >= 0; i--) {
    if (items[i].countable && (liveBefore(items[i], tr, deletedNow) || (isNew(items[i], tr) && !skipNew))) {
      left = i;
      break;
    }
  }
  let right = -1;
  for (let i = position.get(last)! + 1; i < items.length; i++) {
    if (items[i].countable && (liveBefore(items[i], tr, deletedNow) || (isNew(items[i], tr) && !skipNew))) {
      right = i;
      break;
    }
  }
  const between = left >= 0 && right >= 0 && movedAt(left) && movedAt(right);
  let anchor: Anchor | null = null;
  if (between) {
    const item = items[left];
    anchor = {
      id: [item.id.client, item.id.clock + item.length - 1],
      after: true
    };
  } else if (onlyBetween) {
    return;
  } else if (origin && (isMoved(origin) || carried(origin))) {
    anchor = { id: [origin.client, origin.clock], after: true };
  } else if (!seen && rightOrigin && isMoved(rightOrigin) && (left < 0 || !origin || !originIsLive(origin, items))) {
    // (Text the repairer had seen follows only what it was typed after: two pieces of text each put
    // next to the other would otherwise carry each other along without end.)
    anchor = {
      id: [rightOrigin.client, rightOrigin.clock],
      after: false
    };
  } else if (origin && !isMoved(origin) && items.find((item) => contains(item, origin))?.deleted) {
    // Typed after text someone deleted: what it follows is the nearest character before it that is
    // still there, or was moved.
    // Character by character: one item can hold both moved and deleted characters.
    scan: for (let i = position.get(first)! - 1; i >= 0; i--) {
      const item = items[i];
      if (!item.countable) continue;
      for (let offset = item.length - 1; offset >= 0; offset--) {
        const id = Y.createID(item.id.client, item.id.clock + offset);
        if (isMoved(id)) anchor = { id: [id.client, id.clock], after: true };
        if (isMoved(id) || !item.deleted) break scan;
      }
    }
    // Nothing before it survives: the nearest character after it, if that one moved.
    if (!anchor && !items.slice(0, position.get(first)!).some((item) => item.countable && !item.deleted)) {
      scanRight: for (let i = position.get(last)! + 1; i < items.length; i++) {
        const item = items[i];
        if (!item.countable || group.includes(item)) continue;
        for (let offset = 0; offset < item.length; offset++) {
          const id = Y.createID(item.id.client, item.id.clock + offset);
          if (isMoved(id)) anchor = { id: [id.client, id.clock], after: false };
          if (isMoved(id) || !item.deleted) break scanRight;
        }
      }
    }
  } else if (group.some((item) => item.deleted)) {
    // The paragraph it was typed in went away with the move: keep the words next to the nearest moved
    // character rather than lose them.
    if (left >= 0 && movedAt(left))
      anchor = {
        id: [items[left].id.client, items[left].id.clock + items[left].length - 1],
        after: true
      };
    else if (right >= 0 && movedAt(right))
      anchor = {
        id: [items[right].id.client, items[right].id.clock],
        after: false
      };
  }
  if (!anchor && !onlyBetween && group.some((item) => item.deleted && deletedNow(item))) {
    // Its paragraph went with the move, and everything around it had moved elsewhere already (this
    // client split it off, say). It goes where the move put the text next to it, even when that copy
    // gave way to another: the place stays, as deleted text.
    const near = (from: number, step: number, after: boolean): Anchor | null => {
      for (let i = from; i >= 0 && i < items.length; i += step) {
        const item = items[i];
        if (!item.countable || group.includes(item)) continue;
        for (let k = 0; k < item.length; k++) {
          const offset = step > 0 ? k : item.length - 1 - k;
          const copy = copyOf(Y.createID(item.id.client, item.id.clock + offset));
          if (copy) return { id: copy, after };
        }
      }
      return null;
    };
    anchor = near(position.get(last)! + 1, 1, false) ?? near(position.get(first)! - 1, -1, true);
  }
  if (!anchor) return; // typed where the text was split: it stays where it was typed
  const pieces: PlannedMove['pieces'] = [];
  for (const item of group) {
    const attrs = formatsBefore(items, position.get(item)!, (other) => liveBefore(other, tr, deletedNow) || (isNew(other, tr) && !other.deleted));
    if (item.content instanceof Y.ContentString) pieces.push({ insert: item.content.str, attrs });
    else if (item.content instanceof Y.ContentType && item.content.type instanceof Y.XmlElement) pieces.push({ insert: item.content.type.clone(), attrs });
  }
  plan.moves.push({ items: group, pieces, anchor, viaPlace: viaPlace && anchor.id[0] === origin?.client && anchor.id[1] === origin?.clock });
}

/** The character an origin stands for, past any formatting markers in between. */
function charOrigin(store: Store, id: Y.ID | null, right: boolean): Y.ID | null {
  for (let hops = 0; id && hops < 32; hops++) {
    const item = itemAt(store, id.client, id.clock);
    if (!item || item.countable) return id;
    id = right ? item.rightOrigin : item.origin;
  }
  return id;
}

function originIsLive(origin: Y.ID, items: Y.Item[]): boolean {
  const item = items.find((other) => contains(other, origin));
  return !!item && !item.deleted;
}

/** Carries out a repair plan; returns the moves it made, to log like any other. */
/**
 * Splits items so that each run of `ids` starts and ends on an item edge: a dropped copy that shares
 * an item with text this client typed can then be told apart from it. Call inside a transaction.
 */
export function splitAround(tr: Y.Transaction, ids: IdPair[]): void {
  const store = tr.doc.store;
  for (const [client, clock] of ids) {
    for (const at of [clock, clock + 1]) {
      const item = itemAt(store, client, at);
      if (item && item.id.clock !== at) Y.getItemCleanStart(tr, Y.createID(client, at));
    }
  }
}

/** Whether a type is still in the document (none of the elements holding it was removed). */
export function isLive(type: Y.AbstractType<any>): boolean {
  for (let item = type._item; item; item = (item.parent as Y.AbstractType<any>)._item) if (item.deleted) return false;
  return true;
}

/**
 * Text around this client's copy that goes (someone else moved the same text at the same time, and
 * their copy stays), so it keeps its place next to that text:
 * - In a block this client made by moving text into it, when none of its own move's text stays there, all
 *   that is left (anyone's words) goes with the copy that stays, and the block, now empty, goes. Two
 *   people splitting one paragraph at once keep both splits ("nov|ember" and "novem|ber" give "nov",
 *   "em", "ber"): the later split's copy of the shared text stays, and "em" is the earlier one's own.
 * - Elsewhere, this client's text after the copy, up to the end of its block, follows the copy that
 *   stays. Someone joining paragraphs while someone else splits one of them keeps every word in order.
 */
function planLeftovers(
  texts: Set<Y.AbstractType<any>>,
  keptOf: Map<string, IdPair>,
  me: number,
  wasLive: (item: Y.Item) => boolean,
  keptNow: Set<string> = new Set(),
  index?: MoveIndex,
  store?: Store,
  keptTexts: Set<Y.AbstractType<any>> = new Set()
): { moves: PlannedMove[]; blocks: Y.XmlElement[] } {
  // Whether the text the item was moved from is where the copy that stays is now (its mover put it
  // back, say by joining the paragraphs again): then the item belongs back there too.
  const fromWhereKept = (item: Y.Item): boolean => {
    const source = index?.source(item.id.client, item.id.clock);
    const found = source && store ? itemAt(store, source[0], source[1]) : null;
    return !!found && keptTexts.has(found.parent as Y.AbstractType<any>);
  };
  // Text of a move that stays where that move put it.
  const isKeptCopy = (item: Y.Item): boolean => {
    const source = index?.source(item.id.client, item.id.clock);
    const kept = source && index!.copies(source[0], source[1]).kept;
    return !!kept && kept[0] === item.id.client && kept[1] === item.id.clock;
  };
  const moves: PlannedMove[] = [];
  const blocks: Y.XmlElement[] = [];
  // Called after the dropped characters were deleted, which split them from the rest.
  const isDropped = (item: Y.Item) => keptOf.has(idKey(item.id.client, item.id.clock));
  for (const text of texts) {
    const block = text.parent;
    if (!(text instanceof Y.XmlText) || !(block instanceof Y.XmlElement)) continue;
    // The copy that stays is not a leftover, even when it sits in this block.
    const isKept = (item: Y.Item) =>
      keptNow.has(idKey(item.id.client, item.id.clock)) || keptNow.has(idKey(item.id.client, item.id.clock + item.length - 1));
    const items = itemsOf(text).filter((item) => item.countable && !isKept(item) && (wasLive(item) || isDropped(item)));
    const rest = items.filter((item) => !isDropped(item));
    const piecesOf = (group: Y.Item[]): PlannedMove['pieces'] =>
      group.map((item) => ({
        insert: item.content instanceof Y.ContentString ? item.content.str : ((item.content as Y.ContentType).type.clone() as Y.XmlElement),
        attrs: formatsBefore(itemsOf(text), itemsOf(text).indexOf(item), (other) => !other.deleted)
      }));
    const mineOnly = (group: Y.Item[]) => group.every((item) => item.id.client === me && charsOf(item) !== null);
    const madeHere = !!block._item && block._item.id.client === me && block.length === 1;
    if (!rest.length) {
      if (madeHere) blocks.push(block);
      continue;
    }
    // A block this client made: all of it goes, including words others put into it since (a repair
    // carrying them along); left behind, they would keep the block and its split alive.
    const textOnly = (group: Y.Item[]) => group.every((item) => charsOf(item) !== null);
    const ownSplit = rest.find(isKeptCopy);
    if (!madeHere || !textOnly(rest) || (ownSplit && !fromWhereKept(ownSplit))) {
      let last = -1;
      items.forEach((item, i) => isDropped(item) && (last = i));
      const after = items.slice(last + 1);
      // This client's text, and words a move carried in with it (a collaborator's typing a repair brought along).
      const carriedIn = after.every((item) => charsOf(item) !== null && (item.id.client === me || !!index?.isCopy(item.id.client, item.id.clock)));
      if (last < 0 || !after.length || !(mineOnly(after) || (after.some((item) => item.id.client === me) && carriedIn))) continue;
      const end = items[last];
      const kept = keptOf.get(idKey(end.id.client, end.id.clock + end.length - 1));
      if (kept) moves.push({ items: after, pieces: piecesOf(after), anchor: { id: kept, after: true } });
      continue;
    }
    let group: Y.Item[] = [];
    const flush = (index: number) => {
      if (!group.length) return;
      // Next to the nearest dropped character: before the one after it, else after the one before.
      let anchor: Anchor | null = null;
      for (let i = index; i < items.length && !anchor; i++) {
        if (!isDropped(items[i])) continue;
        const kept = keptOf.get(idKey(items[i].id.client, items[i].id.clock));
        if (kept) anchor = { id: kept, after: false };
      }
      for (let i = index - group.length - 1; i >= 0 && !anchor; i--) {
        if (!isDropped(items[i])) continue;
        const item = items[i];
        const kept = keptOf.get(idKey(item.id.client, item.id.clock + item.length - 1));
        if (kept) anchor = { id: kept, after: true };
      }
      if (anchor) moves.push({ items: group, pieces: piecesOf(group), anchor });
      group = [];
    };
    items.forEach((item, i) => {
      if (isDropped(item)) flush(i);
      else group.push(item);
    });
    flush(items.length);
    blocks.push(block);
  }
  return { moves, blocks };
}

export function applyRepairs(
  doc: Y.Doc,
  plan: RepairPlan,
  moves: MoveIndex
): { made: MoveRecord[]; dropped: MoveRecord[]; waiting: PlannedMove[]; waitingFormats: RepairPlan['formats'] } {
  const store = doc.store;
  const me = doc.clientID;
  let emptied: Y.XmlElement[] = [];
  // This client's second copies go; what was typed into them follows to the copy that stays.
  const dropped: MoveRecord[] = [];
  if (plan.dropped.length) {
    const mine: IdPair[] = [];
    const kept: IdPair[] = [];
    const texts = new Set<Y.AbstractType<any>>();
    for (const pair of plan.dropped) {
      const item = itemAt(store, pair.mine[0], pair.mine[1]);
      if (!item) continue;
      if (item.parent instanceof Y.XmlText) texts.add(item.parent);
      mine.push(pair.mine);
      kept.push(pair.kept);
    }
    const record: MoveRecord = { s: compress(mine), t: compress(kept), k: knowledge(store, texts), p: 1 };
    if (plan.droppedDeleted?.length) record.x = compress(plan.droppedDeleted);
    const keptOf = new Map(plan.dropped.map((pair) => [idKey(...pair.mine), pair.kept]));
    for (const id of mine) {
      const item = itemAt(store, id[0], id[1]);
      if (!item || item.deleted || !(item.parent instanceof Y.XmlText)) continue;
      item.parent.delete(indexOf(itemsOf(item.parent), item) + (id[1] - item.id.clock), 1);
    }
    // Where the copies that stay are now (a repair may have carried one into this client's block).
    const keptNow = new Set<string>();
    const keptTexts = new Set<Y.AbstractType<any>>();
    for (const pair of plan.dropped) {
      const found = moves.follow(store, pair.kept[0], pair.kept[1]);
      if (found) keptNow.add(idKey(found.item.id.client, found.item.id.clock + found.offset));
      if (found && !found.item.deleted) keptTexts.add(found.item.parent as Y.AbstractType<any>);
    }
    const leftovers = planLeftovers(texts, keptOf, me, plan.wasLive ?? ((item) => !item.deleted), keptNow, moves, store, keptTexts);
    moves.add(record);
    dropped.push(record);
    plan = { ...plan, moves: [...leftovers.moves, ...plan.moves] };
    emptied = leftovers.blocks;
  }
  // Deletions that could not be made: the copy sits in a block this client removed already, where
  // deleting changes nothing. Whoever carries that text on deletes them again.
  const stranded: IdPair[] = [];
  for (const [client, clock] of plan.deletions) {
    // Remembered even when it already went with its block: a move of it that arrives later still drops it.
    moves.repairDeleted.add(idKey(client, clock));
    const found = moves.follow(store, client, clock);
    if (found && found.item.parent instanceof Y.XmlText && !isLive(found.item.parent)) {
      stranded.push([found.item.id.client, found.item.id.clock + found.offset]);
      continue;
    }
    if (!found) {
      // Cleared away on arrival (made inside a block removed here): the move log still names it.
      const end = moves.end(client, clock);
      if (end[0] !== client || end[1] !== clock) stranded.push(end);
      continue;
    }
    if (!found || found.item.deleted || !(found.item.parent instanceof Y.XmlText)) continue;
    moves.repairDeleted.add(idKey(found.item.id.client, found.item.id.clock + found.offset));
    found.item.parent.delete(indexOf(itemsOf(found.item.parent), found.item) + found.offset, 1);
  }
  const waitingFormats: RepairPlan['formats'] = [];
  for (const format of plan.formats) {
    const { id, attrs } = format;
    const found = moves.follow(store, id[0], id[1]);
    // In a block someone removed while moving its text on: the formatting follows that move later.
    if (!found || !(found.item.parent instanceof Y.XmlText) || !isLive(found.item.parent)) {
      waitingFormats.push(format);
      continue;
    }
    if (found.item.deleted) continue;
    found.item.parent.format(indexOf(itemsOf(found.item.parent), found.item) + found.offset, 1, attrs);
  }
  const records: MoveRecord[] = [];
  const waiting: PlannedMove[] = [];
  // Characters a move of this repair already carries: two rules may plan the same text, and moving it
  // twice would show it twice.
  const carried = new Set<string>();
  for (const move of plan.moves) {
    const ids = move.ids ?? idsOf(move.items);
    if (ids.some((id) => carried.has(idKey(...id)))) continue;
    if (move.viaPlace && ids.length) moves.placeFollowed.add(idKey(...moves.root(...ids[0])));
    ids.forEach((id) => carried.add(idKey(...id)));
    let target = resolveAnchor(store, moves, move.anchor);
    if (!target || (target.text.doc && !isLive(target.text))) {
      const near = nearestCarried(store, moves, move.anchor);
      if (near) target = resolveAnchor(store, moves, near);
    }
    // The text it goes after was moved into a block someone removed at the same time (and may be
    // cleared away already): that move's own repair moves it on, and this one follows then.
    if (!target || !target.text.doc || !isLive(target.text)) {
      waiting.push({ ...move, ids });
      continue;
    }
    const clockBefore = Y.getState(store, me);
    let index = target.index;
    let before: IdPair | null = null;
    {
      let count = 0;
      for (const item of itemsOf(target.text)) {
        if (!item.countable || item.deleted) continue;
        if (count + item.length >= index) {
          if (index > count) before = [item.id.client, item.id.clock + (index - count - 1)];
          break;
        }
        count += item.length;
      }
    }
    for (const piece of move.pieces) {
      if (typeof piece.insert === 'string') {
        target.text.insert(index, piece.insert, { ...piece.attrs });
        index += piece.insert.length;
      } else {
        target.text.insertEmbed(index, piece.insert, { ...piece.attrs });
        index += 1;
      }
    }
    const copied: IdPair[] = [];
    for (const item of itemsOf(target.text)) {
      if (item.id.client === me && item.id.clock >= clockBefore && item.countable && !item.deleted) {
        for (let i = 0; i < item.length; i++) copied.push([me, item.id.clock + i]);
      }
    }
    // By id, not by the planned item objects: Yjs splits and merges items between transactions.
    const originals = move.ids ?? idsOf(move.items);
    for (let i = originals.length - 1; i >= 0; i--) {
      const [client, clock] = originals[i];
      const current = itemAt(store, client, clock);
      if (!current || current.deleted || !(current.parent instanceof Y.XmlText)) continue;
      current.parent.delete(indexOf(itemsOf(current.parent), current) + (clock - current.id.clock), 1);
    }
    // Only when it went right after (a copy of) the character it was meant to follow.
    const meant = move.anchor.after ? moves.root(...move.anchor.id) : null;
    const landed = before ? moves.root(...before) : null;
    if (before && copied.length && meant && landed && meant[0] === landed[0] && meant[1] === landed[1]) moves.placedAfter.set(idKey(...copied[0]), before);
    if (copied.length === originals.length) {
      const sourceTexts = move.items.map((item) => item.parent).filter((parent): parent is Y.XmlText => parent instanceof Y.XmlText);
      const record: MoveRecord = {
        p: 1,
        s: compress(originals),
        t: compress(copied),
        k: knowledge(store, [target.text, ...sourceTexts])
      };
      moves.add(record);
      records.push(record);
    }
  }
  for (const [client, clock] of plan.afterMoves ?? []) {
    moves.repairDeleted.add(idKey(client, clock));
    const found = moves.follow(store, client, clock);
    if (!found || found.item.deleted || !(found.item.parent instanceof Y.XmlText)) continue;
    moves.repairDeleted.add(idKey(found.item.id.client, found.item.id.clock + found.offset));
    found.item.parent.delete(indexOf(itemsOf(found.item.parent), found.item) + found.offset, 1);
  }
  for (const block of emptied) {
    const parent = block.parent;
    const text = block.firstChild;
    if (!block._item || block._item.deleted || !(text instanceof Y.XmlText) || text.length > 0) continue;
    if (parent instanceof Y.XmlElement || parent instanceof Y.XmlFragment) parent.delete(parent.toArray().indexOf(block), 1);
  }
  if (stranded.length) records.push({ s: [], t: [], k: [], x: compress(stranded) });
  return { made: records, dropped, waiting, waitingFormats };
}

// ---------------------------------------------------------------------------------------------
// Formatting at the edges of someone else's
// ---------------------------------------------------------------------------------------------

export interface PlannedFormat {
  text: Y.XmlText;
  item: Y.Item;
  key: string;
  value: unknown;
  /** Part of the item only: from this character, this many. */
  offset?: number;
  length?: number;
}

/**
 * This client's text whose formatting a remote formatting change altered without its author having
 * seen the text, and the value it should have: the new one when the text was typed strictly inside the
 * formatted stretch, the one it was typed with otherwise.
 */
/** The formatting each logged formatting change last set on each character. */
export class FormatIndex {
  private readonly set = new Map<string, unknown>();

  add(record: FormatRecord): void {
    for (const id of expand(record.r)) {
      for (const [key, value] of Object.entries(record.a)) {
        const at = `${idKey(...id)}/${key}`;
        this.set.delete(at); // keeps the map in order of change, for trimming
        this.set.set(at, value);
      }
    }
    for (const at of this.set.keys()) {
      if (this.set.size <= 200_000) break;
      this.set.delete(at);
    }
  }

  /** The value a logged change last gave `key` on the character, or on the one it was copied from. */
  valueOf(moves: MoveIndex | undefined, id: IdPair, key: string): { value: unknown } | null {
    let at: IdPair | undefined = id;
    for (let hops = 0; at && hops < 16; hops++) {
      const key2 = `${idKey(...at)}/${key}`;
      if (this.set.has(key2)) return { value: this.set.get(key2) };
      at = moves?.source(at[0], at[1]);
    }
    return null;
  }
}

export function planFormatRepairs(tr: Y.Transaction, records: FormatRecord[], moves?: MoveIndex, formats?: FormatIndex): PlannedFormat[] {
  const store = tr.doc.store;
  const me = tr.doc.clientID;
  const deletedNow = deletedBy(tr);
  const plans: PlannedFormat[] = [];
  const planned = new Set<string>();
  for (const record of records) {
    if (record.c[0] === me) continue;
    const ids = expand(record.r);
    const covered = new Set(ids.map(([client, clock]) => idKey(client, clock)));
    const seenOfMe = knownMap(record.k).get(me) ?? 0;
    const firstItem = ids.length ? itemAt(store, ids[0][0], ids[0][1]) : null;
    const text = firstItem?.parent;
    if (!(text instanceof Y.XmlText) || text._item?.deleted) continue;
    const items = itemsOf(text);
    const byId = (id: Y.ID | null) => (id ? (items.find((item) => contains(item, id)) ?? null) : null);
    const unseen = (item: Y.Item | null): item is Y.Item => !!item && item.id.client === me && item.id.clock >= seenOfMe;
    // The first character on each side that the formatter had seen (this client's unseen text skipped).
    const seenNeighbour = (item: Y.Item, side: 'origin' | 'rightOrigin'): Y.ID | null => {
      let id = item[side];
      for (let hops = 0; hops < 1000; hops++) {
        const next = byId(id);
        if (!unseen(next)) return id;
        id = next[side];
      }
      return null;
    };
    const isCovered = (id: Y.ID | null) => id !== null && covered.has(idKey(id.client, id.clock));
    // Whether the formatting `key` the item shows can come from this record. The marker that sets it
    // must not be a later change by the record's author (a repair carrying formatting to a copy): the
    // record takes its clock just before formatting, and makes at most a start and an end marker per
    // attribute. Any other marker (an older one a removal left in place) must sit against the
    // formatted characters, this client's unseen text aside.
    const isUnseen = (item: Y.Item): boolean => unseen(item);
    const markers = 2 * Object.keys(record.a).length;
    const fromRecord = (index: number, key: string): boolean => {
      let marker = index - 1;
      while (marker >= 0 && !(items[marker].content instanceof Y.ContentFormat && (items[marker].content as Y.ContentFormat).key === key)) marker--;
      if (marker < 0) return false;
      const { client, clock } = items[marker].id;
      if (client === record.c[0]) return clock < record.c[1] + markers;
      for (const step of [1, -1]) {
        for (let i = marker + step; i >= 0 && i < items.length; i += step) {
          const other = items[i];
          if (!other.countable || other.deleted || isUnseen(other)) continue;
          const at = step === 1 ? other.id.clock : other.id.clock + other.length - 1;
          if (covered.has(idKey(other.id.client, at))) return true;
          break;
        }
      }
      return false;
    };

    // A copy this client made of formatted characters (moving them before the formatting arrived) is
    // formatted text, wherever it sits.
    const copyOfCovered = (client: number, clock: number): boolean => {
      let id: IdPair | undefined = [client, clock];
      for (let hops = 0; id && hops < 16; hops++) {
        id = moves?.source(id[0], id[1]);
        if (id && covered.has(idKey(...id))) return true;
      }
      return false;
    };

    // What a logged formatting change last set on a character (or on the one it was copied from): Yjs
    // may have cleared that marker as redundant once the remote formatting covered it too.
    const ownValue = (id: IdPair, key: string): { value: unknown } | null => formats?.valueOf(moves, id, key) ?? null;

    items.forEach((item, index) => {
      if (!unseen(item) || !item.countable || item.deleted || isNew(item, tr)) return;
      const left = isCovered(seenNeighbour(item, 'origin'));
      const right = isCovered(seenNeighbour(item, 'rightOrigin'));
      const copies = Array.from({ length: item.length }, (_, i) => copyOfCovered(item.id.client, item.id.clock + i));
      // Nowhere near what was formatted, and no copy of it (another repair may have formatted it).
      if (!left && !right && !copies.some(Boolean)) return;
      const inside = left && right;
      for (const [key, value] of Object.entries(record.a)) {
        const now = valueBefore(items, index, key, liveNow);
        const near = (left || right) && (inside || fromRecord(index, key));
        const typedWith = inside ? value : valueBefore(items, index, key, (other) => liveBefore(other, tr, deletedNow));
        // Character by character: an item can hold both copies of formatted text and text next to it.
        const wants = Array.from({ length: item.length }, (_, i) => {
          if (copies[i]) return { value };
          const own = ownValue([item.id.client, item.id.clock + i], key);
          return own ?? { value: typedWith };
        });
        for (let start = 0; start < item.length; ) {
          let end = start + 1;
          while (end < item.length && copies[end] === copies[start] && sameValue(wants[end].value, wants[start].value)) end++;
          const want = wants[start].value;
          const id = `${idKey(item.id.client, item.id.clock + start)}/${key}`;
          if ((copies[start] || near) && !sameValue(now, want) && !planned.has(id)) {
            planned.add(id);
            plans.push({ text, item, key, value: want, offset: start, length: end - start });
          }
          start = end;
        }
      }
    });
  }
  return plans;
}

export function applyFormatRepairs(plans: PlannedFormat[]): void {
  for (const plan of plans) {
    if (plan.item.deleted || !plan.text.doc) continue;
    plan.text.format(indexOf(itemsOf(plan.text), plan.item) + (plan.offset ?? 0), plan.length ?? plan.item.length, {
      [plan.key]: plan.value ?? null
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Order of paragraphs split off at once
// ---------------------------------------------------------------------------------------------

/** The text of a block that holds only text (a paragraph, a heading), or null. */
function textOf(block: Y.XmlElement): Y.XmlText | null {
  return block.length === 1 && block.get(0) instanceof Y.XmlText ? (block.get(0) as Y.XmlText) : null;
}

/** Where a character sits in `text`, counting deleted characters too (they keep their place). */
function positionIn(text: Y.XmlText, item: Y.Item, offset: number): number | null {
  let position = 0;
  for (const other of itemsOf(text)) {
    if (other === item) return position + offset;
    position += other.length;
  }
  return null;
}

export interface PlannedBlockMove {
  block: Y.XmlElement;
  /** The block to put it in front of. */
  before: Y.XmlElement;
  /** The character before its text where it was split off. */
  left: IdPair;
}

/** For a block Enter made: the block now holding the character before where it was split off, and that character's place in it. */
function splitFrom(store: Store, moves: MoveIndex, block: Y.XmlElement): { left: IdPair; from: Y.XmlElement; at: number; first: Y.ID } | null {
  const text = textOf(block);
  if (!text) return null;
  // The first character the split moved there (words may have been typed in front of it since).
  let first: Y.ID | null = null;
  let left: IdPair | undefined;
  for (const item of itemsOf(text)) {
    if (!item.countable) continue;
    for (let offset = 0; offset < item.length && !left; offset++) {
      left = moves.leftOf(item.id.client, item.id.clock + offset);
      if (left) first = Y.createID(item.id.client, item.id.clock + offset);
    }
    if (left) break;
    if (moves.isCopy(item.id.client, item.id.clock)) return null; // moved there some other way
  }
  if (!first) return null;
  const found = left && moves.follow(store, left[0], left[1]);
  const from = found && found.item.parent instanceof Y.XmlText ? found.item.parent.parent : null;
  if (!found || !(from instanceof Y.XmlElement) || from === block || !isLive(from)) return null;
  const at = positionIn(found.item.parent as Y.XmlText, found.item, found.offset);
  return at === null ? null : { left: left!, from, at, first };
}

/**
 * Two people who split the same paragraph at once both add a paragraph after it, and Yjs puts the two
 * in client-id order, not in the order of the places they were split at; a join made at the same time
 * can put them after different paragraphs. A paragraph Enter made belongs right after the paragraph
 * now holding the character before where it was split off (after any others split off that one
 * earlier in it). Its author moves it there, once that paragraph is above it: of two paragraphs in each
 * other's place, only one moves.
 */
export function planBlockOrder(store: Store, moves: MoveIndex, root: Y.XmlFragment | Y.XmlElement, me: number): PlannedBlockMove[] {
  const plans: PlannedBlockMove[] = [];
  const blocks: Y.XmlElement[] = [];
  for (const child of root.toArray()) {
    if (!(child instanceof Y.XmlElement)) continue;
    if (textOf(child)) blocks.push(child);
    else plans.push(...planBlockOrder(store, moves, child, me));
  }
  const origins = new Map(blocks.map((block) => [block, splitFrom(store, moves, block)]));
  const order = (a: Y.XmlElement, b: Y.XmlElement): number => {
    const x = origins.get(a)!;
    const y = origins.get(b)!;
    return x.at - y.at || a._item!.id.client - b._item!.id.client || a._item!.id.clock - b._item!.id.clock;
  };
  for (const block of blocks) {
    const origin = origins.get(block);
    if (!origin || block._item?.id.client !== me) continue;
    const fromAt = blocks.indexOf(origin.from);
    const at = blocks.indexOf(block);
    if (fromAt < 0 || fromAt > at) continue;
    // Past the blocks split off the same one before this one, and those split off them.
    const passed = new Set<Y.XmlElement>([origin.from]);
    let i = fromAt + 1;
    let wrong = false;
    for (; i < blocks.length && blocks[i] !== block; i++) {
      const other = origins.get(blocks[i]);
      // Made by Enter, or moved, by someone who had seen this one: put there on purpose.
      if (other && moves.madeKnowing(other.first.client, other.first.clock, block._item!.id)) continue;
      // Nothing says where it belongs (typed as a new paragraph): leave the order as it is.
      if (!other) break;
      if (!passed.has(other.from) || (other.from === origin.from && order(blocks[i], block) > 0)) {
        wrong = true;
        break;
      }
      passed.add(blocks[i]);
    }
    if (wrong) plans.push({ block, before: blocks[i], left: origin.left });
  }
  return plans;
}

/** Moves each planned paragraph, logging it as a move so that text typed into it on the way follows. */
export function moveBlocks(doc: Y.Doc, plans: PlannedBlockMove[], moves: MoveIndex): MoveRecord[] {
  const records: MoveRecord[] = [];
  for (const { block, before, left } of plans) {
    const parent = block.parent;
    const text = textOf(block);
    if (!text || !(parent instanceof Y.XmlFragment || parent instanceof Y.XmlElement) || before.parent !== parent) continue;
    const children = parent.toArray();
    if (!children.includes(block) || !children.includes(before)) continue;
    const source = idsOf(itemsOf(text).filter((item) => item.countable && !item.deleted));
    const k = knowledge(doc.store, [text, parent]);
    const delta = (text.toDelta() as Array<{ insert: unknown; attributes?: Record<string, unknown> }>).map((op) => ({
      ...op,
      insert: typeof op.insert === 'string' ? op.insert : (op.insert as Y.XmlElement).clone()
    }));
    const copy = new Y.XmlElement(block.nodeName);
    parent.insert(children.indexOf(before), [copy]);
    for (const [key, value] of Object.entries(block.getAttributes())) copy.setAttribute(key, value as string);
    const copyText = new Y.XmlText();
    copy.insert(0, [copyText]);
    copyText.applyDelta(delta);
    const target = idsOf(itemsOf(copyText).filter((item) => item.countable && !item.deleted));
    parent.delete(parent.toArray().indexOf(block), 1);
    if (!source.length || source.length !== target.length) continue;
    const record: MoveRecord = { s: compress(source), t: compress(target), k, b: left };
    moves.add(record);
    records.push(record);
  }
  return records;
}
