/**
 * One document and the people connected to it, speaking y-websocket's protocol (so `y-websocket`'s client, which
 * the collaboration plugin uses, connects unchanged). Runtime-agnostic: the Node server and the Cloudflare Durable
 * Object both hand it connections and messages.
 */
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { prepareServerDom } from './dom';
import { DEFAULT_FRAGMENT, isEmptyUpdate, UpdateGate, waitsForMissing, type GateOptions } from './gate';
import { readDocument, type DocumentContent } from './documents';
import type { CollabClaims } from './token';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;
const MESSAGE_QUERY_AWARENESS = 3;

/** WebSocket close codes the server uses (4000-4999 are free for applications). */
export const CLOSE = {
  /** No token, or one that is not valid (expired, wrong signature). The client should get a new token. */
  UNAUTHORIZED: 4401,
  /** The token does not open this room. */
  FORBIDDEN_ROOM: 4403,
  /** An edit this user may not make. The client should drop its unsent changes and load the document again. */
  REFUSED: 4409,
  /** A message or the document is over the server's size limit. */
  TOO_LARGE: 4413,
  /** The room has as many connections as the server allows. */
  ROOM_FULL: 4429,
  /** Too many messages too fast. */
  RATE_LIMITED: 4430,
  /** The server is shutting down. */
  GOING_AWAY: 1001
} as const;

export interface Connection {
  send(data: Uint8Array): void;
  close(code: number, reason: string): void;
}

export interface PersistedRoom {
  /** The document, as a Yjs update. */
  update: Uint8Array;
  /** Which user wrote under each Yjs client id, so they keep it across restarts: [clientId, userId] pairs. */
  owners?: Array<[number, string]>;
}

export interface RoomStorage {
  /** The stored room, with every change `append` kept since it was last stored. */
  load(room: string): Promise<PersistedRoom | null>;
  /**
   * Saves the whole room. Every change appended before the call is in `state`, so those may be dropped once it is
   * saved. A storage several servers share merges `state` with what another server stored meanwhile instead of
   * writing over it, and returns the merged room.
   */
  store(room: string, state: PersistedRoom): Promise<PersistedRoom | void>;
  /**
   * Optional. Keeps one change as soon as it is accepted; the room sends it on to everyone else only once this
   * resolves (or after 2 s), so a crash loses nothing anyone else saw. `owners` holds only the client ids it claims.
   */
  append?(room: string, change: PersistedRoom): Promise<void>;
  /**
   * Optional, for a storage several servers share: the changes other servers appended to the rooms named since the
   * last call. The server asks about once a second, so a room open on two servers stays in step.
   */
  poll?(rooms: string[]): Promise<Array<{ room: string; change: PersistedRoom }>>;
  /**
   * Optional, for the document API's list: the names of stored rooms that start with `prefix`, in code-point order,
   * after `after` when given, at most `limit` of them.
   */
  list?(options: ListRoomsOptions): Promise<string[]>;
  /** Optional, for the document API's delete: removes the room and the changes kept for it. */
  delete?(room: string): Promise<void>;
}

export interface ListRoomsOptions {
  prefix: string;
  after?: string;
  limit: number;
}

/** Picks the page `options` asks for out of every name (for storage that can only list them all). */
export function pageOfNames(names: Iterable<string>, options: ListRoomsOptions): string[] {
  const after = options.after;
  return Array.from(new Set(names))
    .filter((name) => name.startsWith(options.prefix) && (after === undefined || name > after))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(0, options.limit);
}

export interface RoomLimits {
  /** Largest message accepted, in bytes. Default 10 MB. */
  maxMessageBytes?: number;
  /** Largest document, in bytes (as a Yjs update). Default 50 MB. */
  maxDocumentBytes?: number;
  /** Most connections at once. Default 200. */
  maxConnections?: number;
  /**
   * Most messages per connection in 10 seconds. Default 600 (a fast typist sends about 150). Presence messages are
   * allowed this many more than the connection was sent, since y-websocket passes on every one it hears.
   */
  maxMessagesPer10s?: number;
}

export interface RoomEvents {
  /** A change was refused: who, why. */
  onRefused?(room: string, claims: CollabClaims, reason: string): void;
  /** The document could not be loaded. The room is of no use: let go of it, so the next connection loads it again. */
  onLoadFailed?(): void;
  /** Saving failed (it is retried with the next change). */
  onStoreError?(room: string, error: unknown): void;
  /** A change was checked against the sender's role, taking `seconds` (for monitoring). */
  onChecked?(room: string, claims: CollabClaims, seconds: number): void;
  /** A change from `claims` (a connection, or the document API) was applied. */
  onChanged?(room: string, claims: CollabClaims): void;
  /** The room was saved. */
  onSaved?(room: string): void;
}

/** A change made through `Room.change` that the user it was made as may not make. */
export class ChangeRefusedError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'ChangeRefusedError';
  }
}

/** The document changed since the version a change was based on. */
export class VersionConflictError extends Error {
  constructor(readonly current: string) {
    super('the document changed since that version');
    this.name = 'VersionConflictError';
  }
}

/** A short name for the document's state: it changes whenever the document does. */
export function versionOf(doc: Y.Doc): string {
  let hash = 0x811c9dc5;
  for (const byte of Y.encodeStateVector(doc)) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(36);
}

/** Changes from storage (another server's, or merged in a save) are applied with this origin. */
const FROM_STORAGE = 'storage';
/** Changes made through `change` (the document API) are applied with this origin. */
const API_ORIGIN = 'api';
/** How long a change waits for `append` before it is sent on anyway (storage slow or down). */
const APPEND_WAIT_MS = 2000;

export interface RoomOptions extends GateOptions, RoomEvents {
  storage?: RoomStorage | null;
  limits?: RoomLimits;
  /** How long to wait after a change before saving, in ms. Default 2000; it saves at least every 10 s while busy. */
  saveDelay?: number;
  /**
   * Reads what other servers stored (the server's `poll`), so a change that seems to build on or relay items this
   * room lacks is checked again before it is refused.
   */
  catchUp?: () => Promise<void>;
}

interface Peer {
  claims: CollabClaims;
  /** Awareness client ids this connection speaks for. */
  awarenessIds: Set<number>;
  /**
   * Messages in the current 10 s: `count` everything but presence, `presence` presence messages, `presenceSent` the
   * presence messages this connection was sent, and `presenceSentBefore` in the window before (a busy server reads
   * the echoes late). y-websocket passes on every presence update it hears, see `receive`.
   */
  window: { start: number; count: number; presence: number; presenceSent: number; presenceSentBefore: number };
  /** A change that arrived before the items it builds on, waiting for them (see `receiveSync`). */
  early: { update: Uint8Array; timer: ReturnType<typeof setTimeout> } | null;
  /** Messages that arrived while the room was catching up before deciding on this connection's change. */
  paused: Uint8Array[] | null;
}

/** How long a change may wait for the items it builds on, and how large it may grow meanwhile. */
const EARLY_WAIT_MS = 30_000;
const EARLY_MAX_BYTES = 4 * 1024 * 1024;

const newWindow = (before = 0): Peer['window'] => ({ start: Date.now(), count: 0, presence: 0, presenceSent: 0, presenceSentBefore: before });

/** The window `peer` counts in now, started again every 10 s. */
function windowOf(peer: Peer): Peer['window'] {
  if (Date.now() - peer.window.start > 10_000) peer.window = newWindow(peer.window.presenceSent);
  return peer.window;
}

function readUser(state: unknown): Record<string, unknown> | null {
  return state && typeof state === 'object' ? (state as Record<string, unknown>) : null;
}

export class Room {
  readonly doc: Y.Doc;
  readonly awareness: awarenessProtocol.Awareness;
  private readonly gate: UpdateGate;
  private readonly peers = new Map<Connection, Peer>();
  /** Which user (token `sub`) each presence (awareness) id belongs to. */
  private readonly presenceOwners = new Map<number, string>();
  private readonly ready: Promise<void>;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private firstUnsaved = 0;
  private dirty = false;
  private saving: Promise<void> | null = null;
  private closed = false;
  private updatesSinceSizeCheck = 0;
  private readonly limits: Required<RoomLimits>;
  /** Accepted changes waiting for `append`, in order, each sent on once it is kept. */
  private outgoing: Array<{
    update: Uint8Array;
    origin: unknown;
    owners: Array<[number, string]>;
  }> = [];
  private appending: Promise<void> | null = null;
  /** Settles once every change handed to `append` so far is written (or failed). */
  private allAppended: Promise<void> = Promise.resolve();
  /** Storage missed the wait once: changes go on at once (still handed to it) until it keeps one again. */
  private storageSlow = false;
  private afterAppend: Array<() => void> = [];
  /** How many of the gate's owners are stored (owners only grow, in order). */
  private ownersKept = 0;
  /** Whether storage had the room when it loaded. */
  private stored = false;

  constructor(readonly name: string, private readonly options: RoomOptions = {}) {
    this.doc = new Y.Doc({ gc: true });
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.awareness.setLocalState(null);
    this.gate = new UpdateGate(this.doc, options);
    this.limits = {
      maxMessageBytes: options.limits?.maxMessageBytes ?? 10 * 1024 * 1024,
      maxDocumentBytes: options.limits?.maxDocumentBytes ?? 50 * 1024 * 1024,
      maxConnections: options.limits?.maxConnections ?? 200,
      maxMessagesPer10s: options.limits?.maxMessagesPer10s ?? 600
    };
    this.ready = this.load();
    this.ready.catch(() => options.onLoadFailed?.());

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'load') return;
      const fromStorage = origin === FROM_STORAGE;
      if (this.options.storage?.append && !fromStorage) {
        // Kept first, then sent on: whatever anyone was sent is in storage if the server dies.
        const owners = Array.from(this.gate.owners).slice(this.ownersKept);
        this.ownersKept = this.gate.owners.size;
        this.outgoing.push({ update, origin, owners });
        this.append();
      } else this.broadcast(update, origin);
      if (!fromStorage) this.scheduleSave();
    });

    this.awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const changed = added.concat(updated, removed);
      const peer = this.peers.get(origin as Connection);
      if (peer) {
        added.forEach((id) => peer.awarenessIds.add(id));
        removed.forEach((id) => peer.awarenessIds.delete(id));
      }
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed));
      const message = encoding.toUint8Array(encoder);
      for (const [connection, each] of this.peers) {
        // Its own update goes back to the sender too (alone in a room, that is all y-websocket hears, and it
        // reconnects after 30 s of silence), but is not something it passes on.
        if (connection !== origin) windowOf(each).presenceSent++;
        this.send(connection, message);
      }
    });
  }

  private async load(): Promise<void> {
    await prepareServerDom();
    const stored = await this.options.storage?.load(this.name);
    if (!stored) return;
    this.stored = true;
    Y.applyUpdate(this.doc, stored.update, 'load');
    for (const [client, owner] of stored.owners ?? []) this.gate.owners.set(client, owner);
    this.ownersKept = this.gate.owners.size;
  }

  private broadcast(update: Uint8Array, origin: unknown): void {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeUpdate(encoder, update);
    const message = encoding.toUint8Array(encoder);
    for (const connection of this.peers.keys()) if (connection !== origin) this.send(connection, message);
  }

  /** Hands the changes waiting in `outgoing` to storage, as one, and sends them on once kept. */
  private append(): void {
    if (this.appending || !this.outgoing.length) return;
    const batch = this.outgoing.splice(0);
    const change: PersistedRoom = {
      update: batch.length === 1 ? batch[0].update : Y.mergeUpdates(batch.map((item) => item.update)),
      owners: batch.flatMap((item) => item.owners)
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const written = this.options.storage!.append!(this.name, change);
    this.allAppended = Promise.all([this.allAppended, written.catch(() => {})]).then(() => {});
    const kept = written.then(
      () => {
        this.storageSlow = false;
      },
      (error) => {
        // Saved with the room instead (the save was scheduled with the change).
        this.options.onStoreError?.(this.name, error);
      }
    );
    const sendOn = () => {
      for (const item of batch) this.broadcast(item.update, item.origin);
      this.afterAppend.splice(0).forEach((run) => run());
    };
    if (this.storageSlow) {
      sendOn();
      return;
    }
    const waited = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        this.storageSlow = true;
        resolve();
      }, APPEND_WAIT_MS);
      (timer as { unref?: () => void }).unref?.();
    });
    this.appending = Promise.race([kept, waited]).then(() => {
      clearTimeout(timer);
      this.appending = null;
      if (this.closed) return;
      sendOn();
      this.append();
    });
  }

  /** Runs `run` once the changes accepted so far are kept (at once without `append`). */
  private whenKept(run: () => void): void {
    if (this.appending || this.outgoing.length) this.afterAppend.push(run);
    else run();
  }

  /**
   * Applies a change that is already stored: another server's, or what a save merged in. It is not checked (a
   * server checked it before storing it) and goes to everyone here.
   */
  absorb(change: PersistedRoom): void {
    if (this.closed) return;
    for (const [client, owner] of change.owners ?? []) if (!this.gate.owners.has(client)) this.gate.owners.set(client, owner);
    this.ownersKept = this.gate.owners.size;
    Y.applyUpdate(this.doc, change.update, FROM_STORAGE);
    // Changes held for items they build on may be complete now.
    for (const [connection, peer] of Array.from(this.peers)) {
      if (!peer.early || peer.paused) continue;
      const { update, timer } = peer.early;
      clearTimeout(timer);
      peer.early = null;
      this.accept(connection, peer, update);
    }
  }

  /** Number of open connections. */
  get size(): number {
    return this.peers.size;
  }

  /** Adds a connection whose token has been checked, and starts syncing it. */
  async connect(connection: Connection, claims: CollabClaims): Promise<void> {
    if (this.peers.size >= this.limits.maxConnections) {
      connection.close(CLOSE.ROOM_FULL, 'room is full');
      return;
    }
    this.peers.set(connection, { claims, awarenessIds: new Set(), window: newWindow(), early: null, paused: null });
    try {
      await this.ready;
    } catch (error) {
      this.peers.delete(connection);
      // Not at once: a client takes a connection that opened as a success and tries again without waiting, so while the
      // database is down everyone would come back several times a second.
      const timer: unknown = setTimeout(() => connection.close(1011, 'could not load the document'), 2000 + Math.random() * 3000);
      (timer as { unref?: () => void }).unref?.();
      throw error;
    }
    if (!this.peers.has(connection)) return;
    this.gate.prepareFor(claims);
    // Sync step 1: what the server has, so the client sends what it lacks.
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(encoder, this.doc);
    this.send(connection, encoding.toUint8Array(encoder));
    const states = this.awareness.getStates();
    if (states.size > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(awarenessEncoder, awarenessProtocol.encodeAwarenessUpdate(this.awareness, Array.from(states.keys())));
      this.send(connection, encoding.toUint8Array(awarenessEncoder));
    }
  }

  /** Handles one binary message from a connection. */
  async receive(connection: Connection, data: Uint8Array): Promise<void> {
    const peer = this.peers.get(connection);
    if (!peer) return;
    await this.ready;
    if (!this.peers.has(connection)) return;
    if (peer.paused) {
      if (peer.paused.length >= 1000) return this.drop(connection, CLOSE.RATE_LIMITED, 'too many messages');
      peer.paused.push(data);
      return;
    }
    if (data.byteLength > this.limits.maxMessageBytes) return this.drop(connection, CLOSE.TOO_LARGE, 'message too large');
    let decoder: decoding.Decoder;
    let type: number;
    try {
      decoder = decoding.createDecoder(data);
      type = decoding.readVarUint(decoder);
    } catch {
      return this.drop(connection, 1007, 'malformed message');
    }
    // y-websocket passes on every presence update it hears, not only its own: in a busy room each client sends back
    // all the cursor moves it is sent. Those count against what it was sent, so a big room does not trip the limit,
    // and only the rest against the limit itself.
    const window = windowOf(peer);
    if (type === MESSAGE_AWARENESS) {
      if (++window.presence > this.limits.maxMessagesPer10s + window.presenceSent + window.presenceSentBefore) return this.drop(connection, CLOSE.RATE_LIMITED, 'too many messages');
    } else if (++window.count > this.limits.maxMessagesPer10s) return this.drop(connection, CLOSE.RATE_LIMITED, 'too many messages');

    try {
      if (type === MESSAGE_SYNC) this.receiveSync(connection, peer, decoder);
      else if (type === MESSAGE_AWARENESS) this.receiveAwareness(connection, peer, decoding.readVarUint8Array(decoder));
      else if (type === MESSAGE_QUERY_AWARENESS) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(encoder, awarenessProtocol.encodeAwarenessUpdate(this.awareness, Array.from(this.awareness.getStates().keys())));
        this.send(connection, encoding.toUint8Array(encoder));
      }
      // Other message types (y-websocket's auth message) are ignored, as y-websocket's own server does.
    } catch {
      this.drop(connection, 1007, 'malformed message');
    }
  }

  private receiveSync(connection: Connection, peer: Peer, decoder: decoding.Decoder): void {
    const step = decoding.readVarUint(decoder);
    if (step === syncProtocol.messageYjsSyncStep1) {
      const stateVector = decoding.readVarUint8Array(decoder);
      // Only what is kept: a client must never hold a change that a crash could take from the server.
      this.whenKept(() => {
        if (!this.peers.has(connection)) return;
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MESSAGE_SYNC);
        syncProtocol.writeSyncStep2(encoder, this.doc, stateVector);
        this.send(connection, encoding.toUint8Array(encoder));
      });
      return;
    }
    if (step !== syncProtocol.messageYjsSyncStep2 && step !== syncProtocol.messageYjsUpdate) throw new Error('unknown sync step');
    this.accept(connection, peer, decoding.readVarUint8Array(decoder));
  }

  private accept(connection: Connection, peer: Peer, incoming: Uint8Array, caughtUp = false): void {
    let update = incoming;
    // After a reconnect, y-websocket sends new changes at once and what it changed while offline only once the server
    // answers: a change can arrive before the items it builds on. Hold it, with whatever this connection sends next,
    // until they are here, and check it whole (part of a change cannot be checked, and Yjs would apply the rest later
    // unchecked).
    if (peer.early) {
      clearTimeout(peer.early.timer);
      update = Y.mergeUpdates([peer.early.update, update]);
      peer.early = null;
    }
    if (waitsForMissing(update, this.doc)) {
      if (update.byteLength > EARLY_MAX_BYTES) return this.refuse(connection, peer, 'arrives out of order');
      const timer = setTimeout(() => {
        if (this.peers.get(connection)?.early?.timer === timer) this.refuse(connection, peer, 'arrives out of order');
      }, EARLY_WAIT_MS);
      (timer as { unref?: () => void }).unref?.();
      peer.early = { update, timer };
      return;
    }
    const started = performance.now();
    const verdict = this.gate.check(update, peer.claims);
    this.options.onChecked?.(this.name, peer.claims, (performance.now() - started) / 1000);
    if (verdict.ok) this.options.onChanged?.(this.name, peer.claims);
    if (!verdict.ok) {
      // The change may relay or build on what another server stored and this one has not read yet (a room open on
      // two servers, or a client that moved here): read that first, and check again.
      if (this.options.catchUp && !caughtUp) return this.catchUpThen(connection, peer, update);
      return this.refuse(connection, peer, verdict.reason);
    }
    Y.applyUpdate(this.doc, update, connection);
    if (++this.updatesSinceSizeCheck >= 100 || update.byteLength > 64 * 1024) {
      this.updatesSinceSizeCheck = 0;
      if (Y.encodeStateAsUpdate(this.doc).byteLength > this.limits.maxDocumentBytes) {
        this.drop(connection, CLOSE.TOO_LARGE, 'document is over the size limit');
      }
    }
  }

  /**
   * Presence updates. A connection speaks only for its own presence, and is shown under the name and id its token
   * gives, whatever it sends. y-websocket clients also pass on the presence of everyone else they hear about; those
   * entries are skipped, so nobody can speak for someone else.
   */
  private receiveAwareness(connection: Connection, peer: Peer, update: Uint8Array): void {
    const decoder = decoding.createDecoder(update);
    const count = decoding.readVarUint(decoder);
    const entries: Array<[number, number, string]> = [];
    for (let i = 0; i < count; i++) {
      const clientId = decoding.readVarUint(decoder);
      const clock = decoding.readVarUint(decoder);
      const raw = decoding.readVarString(decoder);
      // Presence ids stay with the user who first spoke for them, even after they leave (a late echo of someone
      // who just left must not reappear under another name).
      const owner = this.presenceOwners.get(clientId);
      if (owner !== undefined && owner !== peer.claims.sub) continue;
      if (owner === undefined) {
        if (this.presenceOwners.size >= 10_000) this.presenceOwners.delete(this.presenceOwners.keys().next().value!);
        this.presenceOwners.set(clientId, peer.claims.sub);
      }
      let state = JSON.parse(raw) as unknown;
      const object = readUser(state);
      if (object) {
        const user = readUser(object.user) ?? {};
        state = { ...object, user: { ...user, name: peer.claims.name, id: peer.claims.sub, role: peer.claims.role } };
      }
      entries.push([clientId, clock, JSON.stringify(state)]);
      peer.awarenessIds.add(clientId);
    }
    if (!entries.length) return;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, entries.length);
    for (const [clientId, clock, state] of entries) {
      encoding.writeVarUint(encoder, clientId);
      encoding.writeVarUint(encoder, clock);
      encoding.writeVarString(encoder, state);
    }
    awarenessProtocol.applyAwarenessUpdate(this.awareness, encoding.toUint8Array(encoder), connection);
  }

  private send(connection: Connection, message: Uint8Array): void {
    try {
      connection.send(message);
    } catch {
      this.disconnect(connection);
    }
  }

  private catchUpThen(connection: Connection, peer: Peer, update: Uint8Array): void {
    peer.paused = [];
    void this.options.catchUp!()
      .catch(() => {})
      .then(() => {
        const queued = peer.paused ?? [];
        peer.paused = null;
        if (!this.peers.has(connection) || this.closed) return;
        this.accept(connection, peer, update, true);
        for (const data of queued) void this.receive(connection, data);
      });
  }

  private refuse(connection: Connection, peer: Peer, reason: string): void {
    this.options.onRefused?.(this.name, peer.claims, reason);
    this.drop(connection, CLOSE.REFUSED, reason);
  }

  private drop(connection: Connection, code: number, reason: string): void {
    this.disconnect(connection);
    try {
      connection.close(code, reason.slice(0, 120));
    } catch {
      // Already closed.
    }
  }

  /** Removes a connection (call it when its socket closes). */
  disconnect(connection: Connection): void {
    const peer = this.peers.get(connection);
    if (!peer) return;
    this.peers.delete(connection);
    if (peer.early) clearTimeout(peer.early.timer);
    if (peer.awarenessIds.size) awarenessProtocol.removeAwarenessStates(this.awareness, Array.from(peer.awarenessIds), null);
    if (this.peers.size === 0) void this.flush();
  }

  private scheduleSave(): void {
    if (!this.options.storage || this.closed) return;
    this.dirty = true;
    const now = Date.now();
    if (!this.firstUnsaved) this.firstUnsaved = now;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    const delay = Math.max(0, Math.min(this.options.saveDelay ?? 2000, this.firstUnsaved + 10_000 - now));
    this.saveTimer = setTimeout(() => void this.flush(), delay);
  }

  /** Saves now, if anything changed since the last save. */
  async flush(): Promise<void> {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (!this.options.storage) return;
    if (this.saving) await this.saving;
    if (!this.dirty) return;
    this.dirty = false;
    this.firstUnsaved = 0;
    const state: PersistedRoom = { update: Y.encodeStateAsUpdate(this.doc), owners: Array.from(this.gate.owners) };
    this.saving = this.options.storage
      .store(this.name, state)
      .then((merged) => {
        // Another server's changes the save merged in.
        if (merged) this.absorb(merged);
        this.options.onSaved?.(this.name);
      })
      .catch((error) => {
        this.dirty = true;
        this.options.onStoreError?.(this.name, error);
      })
      .finally(() => {
        this.saving = null;
      });
    await this.saving;
  }

  /** The document as a backend reads it, once loaded. */
  async read(): Promise<DocumentContent & { version: string; exists: boolean }> {
    await this.ready;
    return {
      ...readDocument(this.doc, this.options.fragmentName ?? DEFAULT_FRAGMENT),
      version: versionOf(this.doc),
      // Stored, or written since it opened.
      exists: this.stored || this.doc.store.clients.size > 0
    };
  }

  /**
   * Changes the document from the server's side as the user `claims` names: `make` edits a copy of the document,
   * and what it changed is checked like that user's own change (an editor may change anything, a reviewer only
   * suggest), then applied, kept, and sent to everyone connected. Resolves with whether anything changed, once the
   * change is kept; rejects with `ChangeRefusedError` when the user may not make it, and with `VersionConflictError`
   * when `version` is given and the document is no longer at it.
   */
  async change(claims: CollabClaims, make: (doc: Y.Doc, fragmentName: string) => void, options: { version?: string } = {}): Promise<boolean> {
    await this.ready;
    if (this.closed) throw new Error('the room is closed');
    if (options.version !== undefined && options.version !== versionOf(this.doc)) throw new VersionConflictError(versionOf(this.doc));
    const copy = new Y.Doc({ gc: true });
    // A client id of the change's own, so it is recorded as this user's.
    while (this.gate.owners.has(copy.clientID) || this.doc.store.clients.has(copy.clientID)) copy.clientID = Math.floor(Math.random() * 2 ** 31);
    try {
      Y.applyUpdate(copy, Y.encodeStateAsUpdate(this.doc));
      const made: Uint8Array[] = [];
      copy.on('update', (part: Uint8Array) => made.push(part));
      make(copy, this.options.fragmentName ?? DEFAULT_FRAGMENT);
      const update = made.length === 1 ? made[0] : Y.mergeUpdates(made);
      if (!made.length || isEmptyUpdate(update)) return false;
      const verdict = this.gate.check(update, claims);
      if (!verdict.ok) {
        this.options.onRefused?.(this.name, claims, verdict.reason);
        throw new ChangeRefusedError(verdict.reason);
      }
      if (Y.encodeStateAsUpdate(this.doc).byteLength + update.byteLength > this.limits.maxDocumentBytes) {
        throw new ChangeRefusedError('document is over the size limit');
      }
      Y.applyUpdate(this.doc, update, API_ORIGIN);
      this.options.onChanged?.(this.name, claims);
      await new Promise<void>((resolve) => this.whenKept(resolve));
      return true;
    } finally {
      copy.destroy();
    }
  }

  /** Closes every connection and saves (unless `save` is false: the document is being deleted). */
  async close(code: number = CLOSE.GOING_AWAY, reason = 'server shutting down', options: { save?: boolean } = {}): Promise<void> {
    for (const connection of Array.from(this.peers.keys())) this.drop(connection, code, reason);
    if (options.save === false) {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = null;
      this.dirty = false;
      // Changes not handed to storage yet are dropped with the document; those being written are waited for, so
      // they cannot bring it back after it is deleted.
      this.outgoing = [];
      await Promise.all([this.saving, this.allAppended]);
    } else await this.flush();
    this.closed = true;
    this.awareness.destroy();
    this.doc.destroy();
  }
}
