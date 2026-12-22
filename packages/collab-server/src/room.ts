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
import { UpdateGate, waitsForMissing, type GateOptions } from './gate';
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
  load(room: string): Promise<PersistedRoom | null>;
  store(room: string, state: PersistedRoom): Promise<void>;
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
  /** Saving failed (it is retried with the next change). */
  onStoreError?(room: string, error: unknown): void;
  /** A change was checked against the sender's role, taking `seconds` (for monitoring). */
  onChecked?(room: string, claims: CollabClaims, seconds: number): void;
}

export interface RoomOptions extends GateOptions, RoomEvents {
  storage?: RoomStorage | null;
  limits?: RoomLimits;
  /** How long to wait after a change before saving, in ms. Default 2000; it saves at least every 10 s while busy. */
  saveDelay?: number;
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

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);
      for (const connection of this.peers.keys()) if (connection !== origin) this.send(connection, message);
      if (origin !== 'load') this.scheduleSave();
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
    Y.applyUpdate(this.doc, stored.update, 'load');
    for (const [client, owner] of stored.owners ?? []) this.gate.owners.set(client, owner);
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
    this.peers.set(connection, { claims, awarenessIds: new Set(), window: newWindow(), early: null });
    try {
      await this.ready;
    } catch (error) {
      this.peers.delete(connection);
      connection.close(1011, 'could not load the document');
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
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MESSAGE_SYNC);
      syncProtocol.writeSyncStep2(encoder, this.doc, decoding.readVarUint8Array(decoder));
      this.send(connection, encoding.toUint8Array(encoder));
      return;
    }
    if (step !== syncProtocol.messageYjsSyncStep2 && step !== syncProtocol.messageYjsUpdate) throw new Error('unknown sync step');
    let update = decoding.readVarUint8Array(decoder);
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
    if (!verdict.ok) return this.refuse(connection, peer, verdict.reason);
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
      .catch((error) => {
        this.dirty = true;
        this.options.onStoreError?.(this.name, error);
      })
      .finally(() => {
        this.saving = null;
      });
    await this.saving;
  }

  /** Closes every connection and saves. */
  async close(code: number = CLOSE.GOING_AWAY, reason = 'server shutting down'): Promise<void> {
    for (const connection of Array.from(this.peers.keys())) this.drop(connection, code, reason);
    await this.flush();
    this.closed = true;
    this.awareness.destroy();
    this.doc.destroy();
  }
}
