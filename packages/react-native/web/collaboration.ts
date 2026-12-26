import { WebsocketProvider } from 'y-websocket';
import * as Y from 'yjs';
import { CollaborationAwareness, readUser } from '../../plugins/collaboration/src/awareness';
import { CLOSE_FORBIDDEN_ROOM, CLOSE_REFUSED, CLOSE_ROOM_FULL, CLOSE_TOO_LARGE, CLOSE_UNAUTHORIZED, forwardOwnPresenceOnly, FRAGMENT_NAME } from '../../plugins/collaboration/src/CollaborationPlugin.native';
import { offsetInTextBlock, positionInTextBlock, textBlockOf, yTextOf } from '../../plugins/collaboration/src/reconcile';
import { YjsDomBinding } from '../../plugins/collaboration/src/YjsDomBinding';
import { COMMENTS_MAP, deleteThread, readThread, sharedThreadIds, threadIdOfKey, writeThread, type SharedCommentsMap } from '../../plugins/comments/src/threadMap';
import { fromBase64, toBase64 } from '../src/base64';
import type { CommentThread } from '../src/comments';
import type { FromPage, SharedDocument } from '../src/protocol';

type SocketEvent = { event: 'open' } | { event: 'message'; data: string } | { event: 'close'; code: number; reason: string };

const sockets = new Map<number, { receive(event: SocketEvent): void }>();
let nextSocket = 1;

/** What the app's connection brings. */
export function socketEvent(id: number, event: SocketEvent): void {
  sockets.get(id)?.receive(event);
}

/**
 * The page may not talk to any server. What it would send goes to the app, which has the connection and the token. This
 * is the part of a WebSocket that the provider uses.
 */
const socketFor = (post: (message: FromPage) => void, session: number) =>
  class {
    readonly OPEN = 1;
    readyState = 0;
    binaryType = 'arraybuffer';
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: ArrayBuffer }) => void) | null = null;
    onclose: ((event: { code: number; reason: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    private id = nextSocket++;

    constructor() {
      sockets.set(this.id, this);
      post({ type: 'socketOpen', id: this.id, session });
    }

    send(data: Uint8Array): void {
      if (this.readyState === 1) post({ type: 'socketSend', id: this.id, data: toBase64(data) });
    }

    close(): void {
      if (!sockets.delete(this.id)) return;
      this.readyState = 3;
      post({ type: 'socketClose', id: this.id });
    }

    receive(event: SocketEvent): void {
      if (event.event === 'open') {
        this.readyState = 1;
        this.onopen?.();
      } else if (event.event === 'message') this.onmessage?.({ data: fromBase64(event.data).buffer as ArrayBuffer });
      else {
        sockets.delete(this.id);
        this.readyState = 3;
        this.onclose?.({ code: event.code, reason: event.reason });
      }
    }
  };

/** A document that is not sent: the comments, which have a map of their own next to the text. */
const THREADS = Symbol('threads');
/** How long the server has had to take in what was sent as the connection came back. */
const SETTLED = 1000;

interface Hooks {
  post: (message: FromPage) => void;
  /** The text is that of the room now, and can be written in. Or not any more. */
  changed: () => void;
  /** The server refused a change. The room has to be entered again, to see what there is. */
  refused: (reason: string) => void;
  /** Places in the text to keep where they are while others write. */
  ranges: () => Range[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** `theirs` with what the user made of `base`. null when it is not there any more: it was deleted. */
function mergeThread(theirs: CommentThread | null, base: CommentThread, mine: CommentThread): CommentThread | null {
  if (!theirs) return null;
  const merged = { ...theirs } as Record<string, unknown>;
  const [was, is] = [base, mine] as unknown as Array<Record<string, unknown>>;
  new Set([...Object.keys(was), ...Object.keys(is)]).forEach((key) => {
    if (key === 'replies' || same(was[key], is[key])) return;
    if (is[key] === undefined) delete merged[key];
    else merged[key] = is[key];
  });
  const find = ({ replies }: CommentThread, id: string) => replies.find((reply) => reply.id === id);
  const replies = theirs.replies.flatMap((reply) => {
    const [old, own] = [find(base, reply.id), find(mine, reply.id)];
    if (old && !own) return [];
    return [own && !same(own, old) ? own : reply];
  });
  mine.replies.forEach((reply) => {
    if (!find(base, reply.id) && !find(theirs, reply.id)) replies.push(reply);
  });
  return { ...(merged as unknown as CommentThread), replies };
}

/** One document that several people write in, in the web editor or this one. */
export class Collaboration {
  private readonly doc = new Y.Doc();
  private readonly provider: WebsocketProvider;
  private readonly threads: SharedCommentsMap;
  private binding: YjsDomBinding | null = null;
  private cursors: CollaborationAwareness | null = null;
  private history: Y.UndoManager | null = null;
  private stopped: { code: number; reason: string } | null = null;
  private told = '';
  private saving: ReturnType<typeof setTimeout> | undefined;
  /** A change of someone else's is being put in the text. */
  isApplying = false;
  private keep: Array<() => void> = [];
  private still: { element: Element; top: number } | null = null;

  constructor(
    private content: HTMLElement,
    private config: SharedDocument,
    private hooks: Hooks,
  ) {
    const { doc } = this;
    this.threads = doc.getMap(COMMENTS_MAP) as unknown as SharedCommentsMap;
    // What was written without a connection, before the page was started again.
    if (config.state) Y.applyUpdate(doc, fromBase64(config.state));
    // The address is the app's business.
    this.provider = new WebsocketProvider('ws://app', config.room, doc, {
      WebSocketPolyfill: socketFor(hooks.post, config.session) as unknown as typeof WebSocket,
      disableBc: true,
    });
    forwardOwnPresenceOnly(this.provider);
    content.addEventListener('provenance:expect', this.beforeOthers);
    window.addEventListener('input', this.afterOthers);
    window.addEventListener('keydown', this.keyDown, true);
    document.documentElement.classList.add('shared');
    // Not before every one: the binding begins some itself, when the text it shows is not yet that of the document.
    doc.on('beforeAllTransactions', this.remember);
    doc.on('afterAllTransactions', this.forget);
    doc.on('update', this.saveSoon);
    this.provider.on('connection-close', this.onClose);
    this.provider.on('status', this.tell);
    this.provider.on('sync', this.onSync);
    this.provider.awareness.on('change', this.tell);
    if (doc.getXmlFragment(FRAGMENT_NAME).length) this.bind();
    this.tell();
  }

  private get isOpen(): boolean {
    return !!this.binding && !this.stopped && this.config.role !== 'viewer';
  }

  /** Whether the user can change the text now. The server refuses what a reviewer changes without it being a suggestion. */
  canWrite(onlySuggests: boolean): boolean {
    return this.isOpen && (onlySuggests || this.config.role === 'editor');
  }

  get isBound(): boolean {
    return !!this.binding;
  }

  /** Undo of what this user did, and not of what others did since. */
  step(redo: boolean): void {
    if (this.isOpen) this.binding!.runHistory(this.history!, redo);
  }

  /** What is done next is a step of its own for Undo. */
  newStep(): void {
    this.history?.stopCapturing();
  }

  /** While a finger drags, all of it is one step for Undo, however long it takes or rests. */
  dragging(on: boolean): void {
    const { history } = this;
    if (!history) return;
    history.stopCapturing();
    history.captureTimeout = on ? Infinity : 500;
  }

  /** The app's side has changed these comments. Someone else may have too, and the app not know yet: it is told what came of it. */
  share(set: CommentThread[], removed: string[], before: CommentThread[]): void {
    if (!this.isOpen) return;
    const results = set.map((mine) => {
      const base = before.find(({ id }) => id === mine.id);
      return { mine, result: base ? mergeThread(readThread(this.threads, mine.id), base, mine) : mine };
    });
    this.doc.transact(() => {
      results.forEach(({ result }) => result && writeThread(this.threads, result));
      removed.forEach((id) => deleteThread(this.threads, id));
    }, THREADS);
    const other = results.filter(({ mine, result }) => !same(result, mine));
    if (!other.length) return;
    this.hooks.post({
      type: 'threads',
      session: this.config.session,
      first: false,
      set: other.flatMap(({ result }) => result ?? []),
      removed: other.filter(({ result }) => !result).map(({ mine }) => mine.id),
    });
  }

  /** The carets of the others move along with the text. */
  draw(): void {
    this.cursors?.refresh();
  }

  destroy(): void {
    clearTimeout(this.saving);
    this.content.removeEventListener('provenance:expect', this.beforeOthers);
    window.removeEventListener('input', this.afterOthers);
    window.removeEventListener('keydown', this.keyDown, true);
    document.documentElement.classList.remove('shared');
    this.provider.off('connection-close', this.onClose);
    this.provider.off('status', this.tell);
    this.provider.off('sync', this.onSync);
    this.provider.awareness.off('change', this.tell);
    this.doc.off('beforeAllTransactions', this.remember);
    this.doc.off('afterAllTransactions', this.forget);
    this.doc.off('update', this.saveSoon);
    this.cursors?.destroy();
    this.binding?.destroy();
    this.history?.destroy();
    this.provider.destroy();
    this.doc.destroy();
  }

  private bind(): void {
    const { content, doc, config } = this;
    const fragment = doc.getXmlFragment(FRAGMENT_NAME);
    const canEdit = config.role === 'editor';
    this.binding = new YjsDomBinding(content, doc, fragment, { canSeed: canEdit, repairsOthers: canEdit });
    this.cursors = new CollaborationAwareness(content, this.provider.awareness, config.user);
    this.history = new Y.UndoManager(fragment, { trackedOrigins: new Set([this.binding]) });
    this.hooks.post({ type: 'threads', session: config.session, first: true, set: this.read(sharedThreadIds(this.threads)), removed: [] });
    this.threads.observe(({ keysChanged, transaction }) => {
      if (transaction.origin === THREADS) return;
      const ids = new Set([...keysChanged].map(threadIdOfKey).filter((id): id is string => !!id));
      const set = this.read(ids);
      const removed = [...ids].filter((id) => !set.some((thread) => thread.id === id));
      if (ids.size) this.hooks.post({ type: 'threads', session: config.session, first: false, set, removed });
    });
    this.hooks.changed();
  }

  private read(ids: Iterable<string>): CommentThread[] {
    return [...ids].map((id) => readThread(this.threads, id)).filter((thread): thread is CommentThread => !!thread);
  }

  private onSync = (synced: boolean): void => {
    // Only now is it known whether the room is new, and this text its first.
    if (synced && !this.binding) this.bind();
    this.saveSoon();
    this.tell();
  };

  private onClose = (event: { code: number; reason: string } | null): void => {
    const { code = 0, reason = '' } = event ?? {};
    if (code === CLOSE_REFUSED) {
      this.provider.shouldConnect = false;
      // Not from within the provider's own handling of it.
      setTimeout(() => this.hooks.refused(reason), 0);
    } else if ([CLOSE_UNAUTHORIZED, CLOSE_FORBIDDEN_ROOM, CLOSE_TOO_LARGE, CLOSE_ROOM_FULL].includes(code)) this.stop(code, reason);
  };

  /** Trying again would not help. What is written from here on would be lost, so nothing can be. */
  stop(code: number, reason: string): void {
    this.provider.shouldConnect = false;
    this.stopped = { code, reason };
    this.tell();
    this.hooks.changed();
  }

  /** The system can end the page at any time. What the server does not have yet is kept by the app. */
  private saveSoon = (): void => {
    if (!this.binding) return;
    clearTimeout(this.saving);
    const { synced } = this.provider;
    this.saving = setTimeout(
      () => {
        if (this.provider.synced !== synced) return;
        this.hooks.post({ type: 'documentState', session: this.config.session, state: synced ? null : toBase64(Y.encodeStateAsUpdate(this.doc)) });
      },
      synced ? SETTLED : 200,
    );
  };

  private tell = (): void => {
    const { stopped, provider } = this;
    const people: Array<{ id: string; name: string; color: string }> = [];
    provider.awareness.getStates().forEach((state, id) => {
      const user = id === provider.awareness.clientID ? null : readUser((state as { user?: unknown } | null)?.user);
      if (user) people.push({ id: String(id), ...user });
    });
    const status = stopped ? 'stopped' : provider.synced ? 'connected' : this.binding ? 'offline' : 'connecting';
    const message: FromPage = { type: 'collaboration', session: this.config.session, status, people, code: stopped?.code ?? 0, reason: stopped?.reason ?? '' };
    const json = JSON.stringify(message);
    if (json === this.told) return;
    this.told = json;
    this.hooks.post(message);
  };

  private keyDown = (event: KeyboardEvent): void => {
    const key = event.key.toLowerCase();
    if (!(event.metaKey || event.ctrlKey) || event.altKey || !(key === 'z' || (key === 'y' && !event.shiftKey)) || document.activeElement !== this.content) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.step(key === 'y' || event.shiftKey);
  };

  private forget = (): void => {
    this.keep = [];
  };

  /** Before a change: which letters the places to keep are at. */
  private remember = (): void => {
    if (!this.binding) return;
    const { content, doc } = this;
    const placeOf = (node: Node, offset: number, side: number) => {
      const block = textBlockOf(node, content);
      const text = block && yTextOf(block);
      const at = block && text ? offsetInTextBlock(block, node, offset) : null;
      return text && at !== null ? { block, position: Y.createRelativePositionFromTypeIndex(text, at, side) } : null;
    };
    const find = ({ block, position }: NonNullable<ReturnType<typeof placeOf>>) => {
      const found = Y.createAbsolutePositionFromRelativePosition(position, doc);
      if (!found) return null;
      const shows = (element: Element) => (yTextOf(element) as unknown) === found.type;
      const element = block.isConnected && shows(block) ? block : [...content.querySelectorAll('*')].find(shows);
      return element ? positionInTextBlock(element, found.index) : null;
    };
    this.keep = this.hooks.ranges().flatMap((range) => {
      if (!content.contains(range.commonAncestorContainer)) return [];
      const start = placeOf(range.startContainer, range.startOffset, 0);
      const end = range.collapsed ? start : placeOf(range.endContainer, range.endOffset, -1);
      if (!start || !end) return [];
      return () => {
        const [first, last] = [find(start), find(end)];
        if (!first || !last) return;
        range.setStart(first.node, first.offset);
        range.setEnd(last.node, last.offset);
      };
    });
  };

  private beforeOthers = (): void => {
    this.isApplying = true;
    this.still = this.inSight();
  };

  private afterOthers = (): void => {
    if (!this.isApplying) return;
    this.isApplying = false;
    this.keep.forEach((restore) => restore());
    const { still } = this;
    this.still = null;
    if (still?.element.isConnected) window.scrollBy(0, still.element.getBoundingClientRect().top - still.top);
    this.draw();
  };

  /** What must not move on the screen when others write above it: the line with the caret, or the first one there is. */
  private inSight(): { element: Element; top: number } | null {
    const { content } = this;
    const writing = document.activeElement === content;
    if (!window.scrollY && !writing) return null;
    const node = writing ? document.getSelection()?.focusNode : null;
    const line = node && content.contains(node) ? textBlockOf(node, content) : null;
    const seen = (element: Element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight;
    };
    const element = line && seen(line) ? line : [...content.children].find((child) => child.getBoundingClientRect().bottom > 0);
    return element ? { element, top: element.getBoundingClientRect().top } : null;
  }
}
