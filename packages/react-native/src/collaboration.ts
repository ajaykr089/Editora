/** Writing together: the connection, the token and who is there. The document itself is in the page. */
import { fromBase64, toBase64 } from './base64';
import type { CommentThread } from './comments';
import type { CollaborationRole, FromPage, ToPage } from './protocol';

export interface CollaborationOptions {
  /** Your `@editora/collab-server`: `wss://…`. */
  url: string;
  /** Which document. Everyone who gives the same name, here or in the web editor, writes in the same one. */
  room: string;
  /** Signed by your backend: it says who the user is, and what they may do. A function is asked again when one has expired. */
  token?: string | (() => string | Promise<string>);
  /** `query` puts the token in the address, for a server of your own that reads it there. */
  tokenTransport?: 'protocol' | 'query';
  /** Whom the others see. Defaults to the name in the token. */
  user?: { name: string; color?: string };
  /** Defaults to that of the token. The server has the last word. */
  role?: CollaborationRole;
  /**
   * Where to keep what could not be sent yet, should the app be closed before there is a connection again. `state` is
   * null when the server has everything. It is all there is of the user's last changes, so delete it only where they are
   * not wanted any more, such as when someone signs out of a shared phone.
   */
  storage?: {
    load(room: string): string | null | undefined | Promise<string | null | undefined>;
    save(room: string, state: string | null): void | Promise<void>;
  };
}

/** Someone else who has the document open. */
export interface Collaborator {
  id: string;
  name: string;
  color: string;
}

/**
 * `token`: there is none, or the server does not accept it. `forbidden`: it is not for this room. `full`: too many people
 * are in it. `tooLarge`: the document, or a change of it. `refused`: the server turns down what this user writes.
 */
export type CollaborationProblem = 'token' | 'forbidden' | 'full' | 'tooLarge' | 'refused';

export interface CollaborationState {
  /**
   * `off` without `collaboration`. `connecting`: the document is not there yet, and cannot be changed. `offline`: it can,
   * and is sent once there is a connection again. `stopped`: not until `editor.collaboration.reconnect()`, see `problem`.
   */
  status: 'off' | 'connecting' | 'connected' | 'offline' | 'stopped';
  role: CollaborationRole;
  people: Collaborator[];
  problem: CollaborationProblem | null;
  /** What the server said about it. */
  reason: string;
}

/** What is kept: also who wrote it, since there may be no token either when the app is opened without a connection. */
interface Kept {
  state: string;
  role: CollaborationRole;
  name: string;
}

function readKept(text: string | null | undefined): Kept | null {
  if (!text) return null;
  const { state, role, name } = JSON.parse(text) as Partial<Kept>;
  if (typeof state !== 'string' || typeof name !== 'string' || !/^(viewer|reviewer|editor)$/.test(role ?? '')) throw new Error('it is not complete.');
  return { state, role: role!, name };
}

const OFF: CollaborationState = { status: 'off', role: 'editor', people: [], problem: null, reason: '' };
const PROBLEMS: Record<number, CollaborationProblem> = { 4401: 'token', 4403: 'forbidden', 4409: 'refused', 4413: 'tooLarge', 4429: 'full' };
const UNAUTHORIZED = 4401;
/** The connection is gone, for no reason of the server's: the page asks for another. */
const LOST = 1006;
const LONGEST_WAIT = 30_000;
/** Dark enough for the name in white. */
const COLORS = ['#b91c1c', '#c2410c', '#a16207', '#15803d', '#0f766e', '#0369a1', '#1d4ed8', '#6d28d9', '#a21caf', '#be185d'];

const colorFor = (name: string) => COLORS[[...name].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) >>> 0, 7) % COLORS.length];

/** What a token says, without checking it: the server does. */
export function claimsOf(token: string | undefined): { name?: string; role?: CollaborationRole } {
  try {
    const bytes = fromBase64(token!.split('.')[1]);
    const { name, role } = JSON.parse(decodeURIComponent([...bytes].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('')));
    return { ...(typeof name === 'string' && name && { name }), ...(/^(viewer|reviewer|editor)$/.test(role) && { role }) };
  } catch {
    return {};
  }
}

/** The address and the subprotocols, the same as the web editor's. */
export function connectionFor({ url, room, tokenTransport }: CollaborationOptions, token?: string): { address: string; protocols: string[] } {
  // A browser writes addresses in this way, and a phone does not.
  const address = `${url.replace(/\/+$/, '')}/${encodeURI(room).replace(/%25/g, '%')}`;
  if (!token) return { address, protocols: [] };
  if (tokenTransport === 'query') return { address: `${address}?token=${encodeURIComponent(token)}`, protocols: [] };
  return { address, protocols: ['editora-collab', `editora-token.${token}`] };
}

interface Hooks {
  /** Not before the page is ready. */
  send: (message: ToPage) => void;
  changed: () => void;
  error: (message: string) => void;
  /** The document is, or is not any more, a shared one. */
  share: (shared: boolean) => void;
  /** Another room: nothing of the one before may get into it. */
  clear: () => void;
  /** The page can only suggest. */
  onlySuggests: () => boolean;
  threads: (message: { first: boolean; set: CommentThread[]; removed: string[] }) => void;
}

/** The shared document of one editor: `editor.collaboration`. */
export class Collaboration {
  private options: CollaborationOptions | undefined;
  private state = OFF;
  private ready = false;
  /** Every entering of a room is one. What comes from an earlier one is out of date. */
  private session = 0;
  private socket: { id: number; close: () => void; send: (data: string) => void } | null = null;
  private token: string | undefined;
  /** The token is a new one, and no connection has worked with it yet. */
  private renewed = false;
  private failures = 0;
  /** What the server may not have yet. */
  private unsent: string | null = null;
  /** Who the page takes the user for, and whether that is from the last time and not from a token. */
  private who: { role: CollaborationRole; name: string; assumed: boolean } | null = null;
  /** One at a time, or an older one could be the last. */
  private saving: Promise<void> = Promise.resolve();
  private toldReviewer = false;

  constructor(private hooks: Hooks) {}

  getState = (): CollaborationState => this.state;

  /** Whether the user can write in the text, and in the comments. */
  get isOpen(): boolean {
    return this.state.status === 'off' || ((this.state.status === 'connected' || this.state.status === 'offline') && this.state.role !== 'viewer');
  }

  /** @internal */
  setOptions(options: CollaborationOptions | undefined): void {
    const before = this.options;
    this.options = options;
    const key = (of?: CollaborationOptions) => JSON.stringify(of && [of.url, of.room, of.role, of.user?.name, of.user?.color, of.tokenTransport]);
    if (typeof options?.token === 'string' && options.token !== before?.token) this.token = options.token;
    if (key(before) === key(options)) return;
    const moves = !!before && !!options && (before.url !== options.url || before.room !== options.room);
    this.leave();
    if (moves) {
      this.unsent = null;
      this.who = null;
      this.hooks.clear();
    }
    if (!before !== !options) this.hooks.share(!!options);
    if (options && typeof options.token !== 'string') this.token = undefined;
    this.renewed = false;
    this.failures = 0;
    if (options) void this.enter();
    else this.update(OFF);
  }

  /** Tries again after `stopped`, for example once the user has signed in. */
  reconnect(): void {
    if (this.state.status !== 'stopped') return;
    if (typeof this.options?.token === 'function') this.token = undefined;
    this.renewed = false;
    this.failures = 0;
    this.leave();
    void this.enter();
  }

  /** @internal The comments the user has changed, for the others. */
  shareThreads(set: CommentThread[], removed: string[], before: CommentThread[] = []): void {
    if (this.isOpen && this.state.status !== 'off' && set.length + removed.length) this.hooks.send({ type: 'threads', set, removed, before });
  }

  /** @internal The page is there, for the first time or again. */
  started(): void {
    this.ready = true;
    if (this.options) void this.enter();
  }

  /** @internal The page is gone. */
  ended(): void {
    this.ready = false;
    if (!this.options) return;
    this.leave();
    this.update({ ...this.state, status: 'connecting', people: [], problem: null, reason: '' });
  }

  private leave(): void {
    this.session += 1;
    this.socket?.close();
    this.socket = null;
  }

  private async enter(): Promise<void> {
    const { options, session } = this;
    if (!options) return;
    this.update({ ...OFF, role: options.role ?? 'viewer', status: 'connecting' });
    if (!this.ready) return;
    const isOver = () => session !== this.session;
    if (this.unsent === null && options.storage) {
      try {
        await this.saving;
        const kept = readKept(await options.storage.load(options.room));
        if (isOver()) return;
        this.unsent = kept?.state ?? null;
        if (kept) this.who = { ...kept, assumed: true };
      } catch (error) {
        this.hooks.error(`What was not sent could not be read: ${messageOf(error)}`);
      }
    }
    // Who the user is, and what they may do, is in the token. What they wrote last is shown without waiting for it.
    while (typeof options.token === 'function' && !this.token && !(this.unsent !== null && this.who) && !(options.role && options.user)) {
      await this.renew(isOver);
      if (isOver()) return;
    }
    if (isOver()) return;
    const assumed = !this.token && typeof options.token === 'function' && !!this.who;
    const { role, name } = assumed ? this.whoIs(options, this.who!) : this.whoIs(options, claimsOf(this.token));
    this.who = { role, name, assumed };
    this.update({ ...this.state, role });
    if (role === 'reviewer' && !this.hooks.onlySuggests() && !this.toldReviewer) {
      this.toldReviewer = true;
      this.hooks.error("This user may only suggest, so the text is read-only. Start the editor with trackChanges: { role: 'reviewer', author }, the author being the name in the token.");
    }
    this.hooks.send({ type: 'collaborate', document: { session, room: options.room, role, user: { name, color: options.user?.color ?? colorFor(name) }, state: this.unsent } });
  }

  private whoIs(options: CollaborationOptions, known: { role?: CollaborationRole; name?: string }): { role: CollaborationRole; name: string } {
    return { role: options.role ?? known.role ?? 'editor', name: options.user?.name || known.name || 'Guest' };
  }

  /** Asks the app for a token. After a failure it waits, longer each time. */
  private async renew(isOver: () => boolean): Promise<void> {
    const source = this.options?.token;
    if (typeof source !== 'function') return;
    try {
      const token = await source();
      if (typeof token !== 'string' || !token) throw new Error('there was none.');
      if (isOver()) return;
      this.token = token;
      this.failures = 0;
    } catch (error) {
      if (isOver()) return;
      if (!this.failures) this.hooks.error(`The token for writing together could not be had: ${messageOf(error)}`);
      this.failures += 1;
      await new Promise<void>((resolve) => {
        setTimeout(resolve, Math.min(LONGEST_WAIT, 1000 * 2 ** (this.failures - 1)));
      });
    }
  }

  /** @internal */
  receive(message: Extract<FromPage, { type: 'socketOpen' | 'socketSend' | 'socketClose' | 'collaboration' | 'documentState' | 'threads' }>): void {
    if (message.type === 'socketSend') {
      if (this.socket?.id === message.id) this.socket.send(message.data);
      return;
    }
    if (message.type === 'socketClose') {
      if (this.socket?.id === message.id) {
        this.socket.close();
        this.socket = null;
      }
      return;
    }
    if (message.session !== this.session) return;
    if (message.type === 'socketOpen') void this.open(message.id);
    else if (message.type === 'documentState') this.keep(message.state);
    else if (message.type === 'threads') this.hooks.threads(message);
    else {
      const { status, people, code, reason } = message;
      if (status === 'connected') this.renewed = false;
      this.update({ role: this.state.role, status, people, problem: status === 'stopped' ? PROBLEMS[code] ?? 'refused' : null, reason });
    }
  }

  private keep(state: string | null): void {
    if (state === this.unsent) return;
    this.unsent = state;
    const { room, storage } = this.options!;
    if (!storage) return;
    const { role, name } = this.who!;
    const kept = state === null ? null : JSON.stringify({ state, role, name } satisfies Kept);
    this.saving = this.saving
      .then(() => storage.save(room, kept))
      .catch((error) => this.hooks.error(`What was not sent could not be kept: ${messageOf(error)}`));
  }

  private async open(id: number): Promise<void> {
    const { session } = this;
    this.socket?.close();
    let socket: WebSocket | null = null;
    let over = false;
    const isOver = () => over || session !== this.session;
    this.socket = {
      id,
      close: () => {
        over = true;
        socket?.close();
      },
      send: (data) => {
        if (socket?.readyState === 1) socket.send(fromBase64(data));
      },
    };
    const lost = (code: number, reason: string) => {
      if (isOver()) return;
      over = true;
      this.socket = null;
      this.hooks.send({ type: 'socket', id, event: 'close', code, reason });
    };
    if (typeof this.options!.token === 'function' && !this.token) {
      await this.renew(isOver);
      if (isOver()) return;
      if (!this.token) return lost(LOST, '');
    }
    if (this.who?.assumed && this.token) {
      const { role, name } = this.whoIs(this.options!, claimsOf(this.token));
      if (role !== this.who.role || name !== this.who.name) {
        // The user may do something else by now, or is someone else.
        this.leave();
        return void this.enter();
      }
      this.who.assumed = false;
    }
    const { address, protocols } = connectionFor(this.options!, this.token);
    try {
      socket = new WebSocket(address, protocols);
    } catch (error) {
      this.hooks.error(`There is no connecting to ${this.options!.url}: ${messageOf(error)}`);
      setTimeout(() => lost(LOST, ''), LONGEST_WAIT);
      return;
    }
    socket.binaryType = 'arraybuffer';
    socket.onopen = () => !isOver() && this.hooks.send({ type: 'socket', id, event: 'open' });
    socket.onmessage = ({ data }) => !isOver() && this.hooks.send({ type: 'socket', id, event: 'message', data: toBase64(new Uint8Array(data as ArrayBuffer)) });
    socket.onerror = () => lost(LOST, '');
    socket.onclose = ({ code, reason }) => {
      if (code === UNAUTHORIZED && typeof this.options?.token === 'function' && !this.renewed) {
        // It has expired. A new one that is not accepted either means that more of them would not help.
        this.renewed = true;
        this.token = undefined;
        lost(LOST, '');
      } else lost(code || LOST, reason || '');
    };
  }

  private update(state: CollaborationState): void {
    if (JSON.stringify(state) === JSON.stringify(this.state)) return;
    this.state = state;
    this.hooks.changed();
  }
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
