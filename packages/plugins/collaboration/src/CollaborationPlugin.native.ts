import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import type { Plugin } from '@editora/core';
import { findEditorPlugins } from '../../shared/editorPlugins';
import { YjsDomBinding } from './YjsDomBinding';
import { CollaborationAwareness, readUser } from './awareness';
import type { CollaborationPluginOptions, CollaborationRole, CollaborationUser, EditorCollaborationState } from './types';
import { createStyleElement } from '../../shared/injectedStyles';

export const FRAGMENT_NAME = 'editora-content';
// Opt-in only (`allowPublicDemoServer`): a public server shared by everyone, never a default.
const PUBLIC_DEMO_WEBSOCKET_URL = 'wss://demos.yjs.dev';
const PUBLIC_DEMO_HOSTNAME = 'demos.yjs.dev';
const DEFAULT_ROOM_NAME = 'editora-default-room';
const PRESENCE_COLORS = ['#f97316', '#0ea5e9', '#22c55e', '#a855f7', '#ec4899', '#eab308', '#14b8a6', '#ef4444'];

const stateByContent = new WeakMap<HTMLElement, EditorCollaborationState>();
const trackedContentElements = new Set<HTMLElement>();
// Content elements whose provider hasn't finished its initial sync yet, and
// the teardown to run if destroy() is called during that window.
const pendingContentElements = new Set<HTMLElement>();
const pendingCleanup = new Map<HTMLElement, () => void>();

let warnedAboutPublicServer = false;
let warnedAboutMissingServer = false;

// The public Yjs demo server relays every room to anyone who asks for it by name, so a document
// synced there can be read and edited by anyone who knows (or guesses) the room name. Fine for a
// demo, a data leak in production - so it is opt-in, and it says so once when it is used.
function warnAboutPublicServer(room: string, url: string): void {
  if (warnedAboutPublicServer) return;
  warnedAboutPublicServer = true;
  // eslint-disable-next-line no-console
  console.warn(
    `[@editora/collaboration] Room "${room}" is syncing through the public demo server (${url}); ` +
      `anyone who knows the room name can read and edit this document. ` +
      `Use it for demos only: pass your own y-websocket server via the websocketUrl option (or a provider) for real use.`
  );
}

function isPublicDemoServer(url: string): boolean {
  try {
    return new URL(url).hostname === PUBLIC_DEMO_HOSTNAME;
  } catch {
    return false;
  }
}

// Config can arrive from an HTML attribute or JSON, so the URL is not necessarily a string, and an
// empty or blank one is "not configured", not a server called "".
function configuredServerUrl(options: CollaborationPluginOptions): string | undefined {
  const url = typeof options.websocketUrl === 'string' ? options.websocketUrl.trim() : '';
  return url || undefined;
}

// Collaboration sends the document to a server, so it only starts once it has been told which one.
// Naming the plugin is not enough: that is not a choice of where the document goes.
function hasConfiguredTransport(options: CollaborationPluginOptions): boolean {
  if (options.provider) return true;
  if (configuredServerUrl(options)) return true;
  // "false" is truthy, so only a real `true` counts.
  return options.allowPublicDemoServer === true;
}

function warnAboutMissingServer(): void {
  if (warnedAboutMissingServer) return;
  warnedAboutMissingServer = true;
  // eslint-disable-next-line no-console
  console.warn(
    `[@editora/collaboration] Not connecting: no websocketUrl or provider was configured. This plugin used to fall back to the ` +
      `public Yjs demo server (${PUBLIC_DEMO_WEBSOCKET_URL}), where anyone who knows the room name can read and edit the document, ` +
      `so it now stays off until you pass your own y-websocket server via the websocketUrl option (or a provider). ` +
      `For a throwaway demo only, set allowPublicDemoServer: true.`
  );
}

function randomUser(): CollaborationUser {
  const id = Math.floor(Math.random() * 10000);
  return {
    name: `Guest ${id}`,
    color: PRESENCE_COLORS[id % PRESENCE_COLORS.length]
  };
}

// @editora/core's web component calls a plugin's init() hook with a real
// { editorElement }. @editora/react's RichTextEditor does not take that
// path at all - its PluginManager.register(p) calls plugin.init(pluginConfig)
// with no element, only whatever config object was attached (undefined
// here) - so an implementation that bootstraps from init()'s argument
// silently never activates in React. Fixing that per-framework would mean
// two divergent code paths that can drift out of sync, so instead every
// CollaborationPlugin(options) call enqueues itself as a "claim" the
// instant it's constructed (matching track-changes' precedent of doing
// setup work before returning the plugin object), and a single
// document-wide scanner - shared across every collaboration plugin
// instance on the page - matches each unclaimed editor root
// (.rte-content/.editora-content, the same selector every other native
// plugin here uses to find "the" contentEditable) to the oldest unclaimed
// construction-order entry in that queue via a MutationObserver, which
// reliably fires once the element mounts regardless of which framework (or
// timing) put it there. init()'s argument is therefore never read - it's
// only used as a signal that this instance exists and should enqueue.
interface PendingClaim {
  id: number;
  plugin: Plugin;
  options: CollaborationPluginOptions;
  claimed: boolean;
  // The content element this claim was matched to, once it has been.
  element?: HTMLElement;
}

let nextClaimId = 1;
const pendingClaims: PendingClaim[] = [];
const EDITOR_CONTENT_SELECTOR = '.rte-content, .editora-content, [contenteditable]';
let scannerObserver: MutationObserver | null = null;

function isEditorContentElement(node: Element): boolean {
  return node.matches(EDITOR_CONTENT_SELECTOR);
}

function findUnboundEditorRoots(root: ParentNode): HTMLElement[] {
  const found: HTMLElement[] = [];
  if (root instanceof HTMLElement && isEditorContentElement(root) && !stateByContent.has(root) && !pendingContentElements.has(root)) {
    found.push(root);
  }
  root.querySelectorAll(EDITOR_CONTENT_SELECTOR).forEach((el) => {
    if (el instanceof HTMLElement && !stateByContent.has(el) && !pendingContentElements.has(el)) {
      found.push(el);
    }
  });
  return found;
}

/** False when the editor around `content` lists its plugins and this claim's is not one of them. */
function mayClaim(claim: PendingClaim, content: HTMLElement): boolean {
  const plugins = findEditorPlugins(content);
  return !plugins || plugins.includes(claim.plugin);
}

function processClaimQueue(): void {
  if (pendingClaims.length === 0 || typeof document === 'undefined') return;
  const roots = findUnboundEditorRoots(document.body);
  for (const root of roots) {
    const index = pendingClaims.findIndex((candidate) => mayClaim(candidate, root));
    if (index === -1) continue;
    const [claim] = pendingClaims.splice(index, 1);
    claim.claimed = true;
    claim.element = root;
    setupCollaboration(root, claim.options);
  }
}

// A page can take an editor's text element away without calling this plugin's destroy() (its own code
// emptied the editor, or its @editora/core is older than 1.10). The binding would otherwise keep its
// provider - and its WebSocket - open forever, and an editor built again gets a second connection to
// the same room.
function releaseDetachedEditors(): void {
  const bound = new Set([...trackedContentElements, ...pendingContentElements]);
  bound.forEach((el) => {
    if (!el.isConnected) teardownCollaboration(el);
  });
}

function ensureScanner(): void {
  if (scannerObserver || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  scannerObserver = new MutationObserver(() => {
    releaseDetachedEditors();
    processClaimQueue();
  });
  scannerObserver.observe(document.body, { childList: true, subtree: true });
}

function enqueueClaim(plugin: Plugin, options: CollaborationPluginOptions): PendingClaim {
  const claim: PendingClaim = { id: nextClaimId++, plugin, options, claimed: false };
  pendingClaims.push(claim);
  ensureScanner();
  // The editor may already be in the DOM by the time this plugin instance
  // is constructed (e.g. React already rendered it before this effect ran).
  processClaimQueue();
  return claim;
}

function ensurePresenceStyles(): void {
  const id = 'editora-collaboration-presence-styles';
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const style = createStyleElement();
  style.id = id;
  style.textContent = `
    .editora-collab-presence {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: system-ui, sans-serif;
      font-size: 12px;
      padding: 4px 8px;
    }
    .editora-collab-presence__dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #94a3b8;
      flex-shrink: 0;
    }
    .editora-collab-presence__dot[data-status="connected"] { background: #22c55e; }
    .editora-collab-presence__dot[data-status="connecting"] { background: #eab308; }
    .editora-collab-presence__dot[data-status="disconnected"] { background: #ef4444; }
    .editora-collab-presence__avatars {
      display: inline-flex;
    }
    .editora-collab-presence__avatar {
      width: 18px;
      height: 18px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #fff;
      font-size: 10px;
      font-weight: 600;
      margin-left: -6px;
      border: 1.5px solid var(--rte-color-bg-primary, #ffffff);
    }
  `;
  document.head.appendChild(style);
}

function createPresenceIndicator(): HTMLElement {
  ensurePresenceStyles();
  const bar = document.createElement('div');
  bar.className = 'editora-collab-presence';
  const dot = document.createElement('span');
  dot.className = 'editora-collab-presence__dot';
  dot.dataset.status = 'connecting';
  const avatars = document.createElement('span');
  avatars.className = 'editora-collab-presence__avatars';
  bar.appendChild(dot);
  bar.appendChild(avatars);
  return bar;
}

/**
 * y-websocket sends the server every presence update it hears, other people's included, though the server already
 * sent those to everyone. In a room of 50 that is 50 copies of each cursor move. Only the user's own go out (a
 * provider the app passes in is left as it is).
 */
export function forwardOwnPresenceOnly(provider: WebsocketProvider): void {
  type Handler = (changes: unknown, origin: unknown) => void;
  const internals = provider as unknown as { _awarenessUpdateHandler?: Handler };
  const forward = internals._awarenessUpdateHandler;
  if (typeof forward !== 'function') return;
  const own: Handler = (changes, origin) => {
    // Updates from the server (or another tab) arrive with the provider as their origin.
    if (origin !== provider) forward(changes, origin);
  };
  provider.awareness.off('update', forward);
  provider.awareness.on('update', own);
  // The provider removes this handler when it is destroyed.
  internals._awarenessUpdateHandler = own;
}

function updatePresenceIndicator(bar: HTMLElement, status: string, awareness: WebsocketProvider['awareness']): void {
  const dot = bar.querySelector<HTMLElement>('.editora-collab-presence__dot');
  if (dot) dot.dataset.status = status;

  const avatars = bar.querySelector<HTMLElement>('.editora-collab-presence__avatars');
  if (!avatars) return;
  avatars.innerHTML = '';
  const states = awareness.getStates() as Map<number, { user?: unknown } | null>;
  states.forEach((state, clientId) => {
    if (clientId === awareness.clientID) return;
    // Peer-supplied: a malformed name/colour must not throw out of the awareness handler.
    const user = readUser(state?.user);
    if (!user) return;
    const avatar = document.createElement('span');
    avatar.className = 'editora-collab-presence__avatar';
    avatar.style.backgroundColor = user.color;
    avatar.title = user.name;
    avatar.textContent = Array.from(user.name)[0].toUpperCase();
    avatars.appendChild(avatar);
  });
}

/** Close codes of `@editora/collab-server` (see its README). */
export const CLOSE_UNAUTHORIZED = 4401;
export const CLOSE_FORBIDDEN_ROOM = 4403;
export const CLOSE_REFUSED = 4409;
export const CLOSE_TOO_LARGE = 4413;
export const CLOSE_ROOM_FULL = 4429;

/** The subprotocol a server that reads the token from the handshake answers with. */
export const TOKEN_PROTOCOL = 'editora-collab';
/** Prefix of the offered subprotocol that carries the token (a JWT is made of characters a subprotocol may hold). */
export const TOKEN_PROTOCOL_PREFIX = 'editora-token.';

/** The URL parameters and subprotocols that carry `token`, added to the ones a connection already has. */
export function tokenOptions(
  token: string,
  transport: 'protocol' | 'query' = 'protocol',
  params: Record<string, string> = {},
  protocols: string[] = []
): { params: Record<string, string>; protocols: string[] } {
  const keep = protocols.filter((p) => p !== TOKEN_PROTOCOL && !p.startsWith(TOKEN_PROTOCOL_PREFIX));
  const rest: Record<string, string> = { ...params };
  delete rest.token;
  return transport === 'query'
    ? { params: { ...rest, token }, protocols: keep }
    : { params: rest, protocols: [...keep, TOKEN_PROTOCOL, `${TOKEN_PROTOCOL_PREFIX}${token}`] };
}

/** Has the provider's next connection carry `token`, in the handshake header or the URL. */
function sendToken(provider: WebsocketProvider, token: string, transport?: 'protocol' | 'query'): void {
  const ws = provider as WebsocketProvider & { protocols?: string[] };
  const next = tokenOptions(token, transport, provider.params ?? {}, ws.protocols ?? []);
  provider.params = next.params;
  ws.protocols = next.protocols;
}

/** The role a token gives, read without checking it (the server checks it): only to shape this client. */
function roleFromToken(token: string | undefined): CollaborationRole | undefined {
  if (!token) return undefined;
  try {
    const part = token.split('.')[1] ?? '';
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((part.length + 3) % 4));
    const role = (JSON.parse(json) as { role?: unknown }).role;
    return role === 'viewer' || role === 'reviewer' || role === 'editor' ? role : undefined;
  } catch {
    return undefined;
  }
}

async function resolveToken(options: CollaborationPluginOptions): Promise<string | undefined> {
  const source = options.token;
  if (source === undefined || source === null) return undefined;
  const token = typeof source === 'function' ? await source() : source;
  if (typeof token !== 'string' || !token) throw new Error('the token option gave no token');
  return token;
}

function emit(contentElement: HTMLElement, name: string, detail: object): void {
  contentElement.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));
}

/** Recent refusals per editor, so a client that keeps getting refused stops instead of reloading for ever. */
const refusals = new WeakMap<HTMLElement, number[]>();
const lockedContent = new WeakMap<HTMLElement, string | null>();
let warnedAboutReviewer = false;

function setupCollaboration(contentElement: HTMLElement, options: CollaborationPluginOptions): void {
  if (stateByContent.has(contentElement) || pendingContentElements.has(contentElement)) return;
  if (options.token === undefined || options.token === null) {
    startCollaboration(contentElement, options, undefined);
    return;
  }
  // Getting the token can take a request to your backend: hold the editor's place until it comes back.
  pendingContentElements.add(contentElement);
  let cancelled = false;
  pendingCleanup.set(contentElement, () => {
    cancelled = true;
  });
  resolveToken(options).then(
    (token) => {
      if (cancelled) return;
      pendingContentElements.delete(contentElement);
      pendingCleanup.delete(contentElement);
      startCollaboration(contentElement, options, token);
    },
    (error: unknown) => {
      if (cancelled) return;
      pendingContentElements.delete(contentElement);
      pendingCleanup.delete(contentElement);
      emit(contentElement, 'editora:collaboration-error', { code: CLOSE_UNAUTHORIZED, reason: `could not get a token: ${String(error)}` });
    }
  );
}

function startCollaboration(contentElement: HTMLElement, options: CollaborationPluginOptions, token: string | undefined): void {
  if (stateByContent.has(contentElement) || pendingContentElements.has(contentElement)) return;
  pendingContentElements.add(contentElement);
  const role: CollaborationRole = options.role ?? roleFromToken(token) ?? 'editor';

  // A supplied provider already owns a doc; binding a fresh, unrelated one would never sync.
  const doc = options.doc ?? options.provider?.doc ?? new Y.Doc();
  const ownsDoc = !options.doc && !options.provider;
  // `||`, not `??`: an element without an id has id === '' (never null/undefined), which would
  // otherwise become an empty room name shared by every id-less editor on the server.
  const room = typeof options.roomName === 'function'
    ? options.roomName(contentElement)
    : options.roomName || contentElement.id || DEFAULT_ROOM_NAME;

  const ownsProvider = !options.provider;
  // Only reachable through hasConfiguredTransport(), so the demo server is here by explicit choice.
  const serverUrl = configuredServerUrl(options) ?? PUBLIC_DEMO_WEBSOCKET_URL;
  if (ownsProvider && isPublicDemoServer(serverUrl)) warnAboutPublicServer(room, serverUrl);
  // The provider connects as it is made, so the token goes in with it.
  const provider = options.provider ?? new WebsocketProvider(serverUrl, room, doc, {
      ...(token ? tokenOptions(token, options.tokenTransport, {}, []) : {}),
      // Tabs of one browser sync with each other directly unless told not to. A server that checks roles has to
      // see every change, so with a token everything goes through it.
      disableBc: !!token
    });
  if (options.provider && token) sendToken(provider, token, options.tokenTransport);
  if (!options.provider) forwardOwnPresenceOnly(provider);

  // The server's answers that this connection should not simply try again.
  let refreshing = false;
  // Set when a new token is fetched, cleared once a connection with it has synced: a new token the server refuses
  // as well means more of them will not help (a retired secret, say), so the plugin stops instead of looping.
  let refreshed = false;
  const onClose = (event: CloseEvent | null) => {
    const code = event?.code ?? 0;
    const reason = event?.reason ?? '';
    // y-websocket reports the close before it clears `synced`: it still says whether this connection synced.
    if (provider.synced) refreshed = false;
    if (code === CLOSE_UNAUTHORIZED && typeof options.token === 'function' && !refreshing && !refreshed) {
      // Expired (or revoked): sign in again with a new token.
      refreshing = true;
      refreshed = true;
      provider.shouldConnect = false;
      resolveToken(options).then(
        (fresh) => {
          refreshing = false;
          if (!fresh || !stateOrPending(contentElement, provider)) return;
          sendToken(provider, fresh, options.tokenTransport);
          provider.connect();
        },
        (error: unknown) => {
          refreshing = false;
          emit(contentElement, 'editora:collaboration-error', { code, reason: `could not get a new token: ${String(error)}` });
        }
      );
      return;
    }
    if (code === CLOSE_REFUSED) {
      emit(contentElement, 'editora:collaboration-refused', { reason });
      const now = Date.now();
      const recent = (refusals.get(contentElement) ?? []).filter((at) => now - at < 60_000);
      recent.push(now);
      refusals.set(contentElement, recent);
      provider.shouldConnect = false;
      if (ownsProvider && ownsDoc && recent.length <= 3) {
        // Start again from the server's copy: what it refused (and anything sent after it) is dropped.
        queueMicrotask(() => {
          teardownCollaboration(contentElement);
          setupCollaboration(contentElement, options);
        });
      } else {
        emit(contentElement, 'editora:collaboration-error', { code, reason });
      }
      return;
    }
    if (code === CLOSE_UNAUTHORIZED || code === CLOSE_FORBIDDEN_ROOM || code === CLOSE_TOO_LARGE || code === CLOSE_ROOM_FULL) {
      provider.shouldConnect = false;
      emit(contentElement, 'editora:collaboration-error', { code, reason });
    }
  };
  provider.on('connection-close', onClose);

  const user: CollaborationUser = {
    name: options.userName ?? randomUser().name,
    color: options.userColor ?? randomUser().color
  };

  const presenceBar = createPresenceIndicator();
  contentElement.insertAdjacentElement('beforebegin', presenceBar);
  updatePresenceIndicator(presenceBar, 'connecting', provider.awareness);

  const onStatus = ({ status }: { status: string }) => updatePresenceIndicator(presenceBar, status, provider.awareness);
  const onAwarenessChange = () => updatePresenceIndicator(presenceBar, provider.wsconnected ? 'connected' : 'connecting', provider.awareness);
  provider.on('status', onStatus);
  provider.awareness.on('change', onAwarenessChange);

  // The very first thing a binding does is decide, from the fragment's
  // current length, whether this client is seeding a brand-new room or
  // adopting an existing one - a decision that's only meaningful once the
  // provider has actually finished exchanging state with the server.
  // Deciding from a Y.Doc that's still empty because sync hasn't landed
  // yet caused duplicate content: two clients, both mid-connect, would
  // each conclude "I'm first" and seed their own copy.
  const onceSynced = (isSynced: boolean) => {
    if (!isSynced) return;
    provider.off('sync', onceSynced);
    pendingCleanup.delete(contentElement);
    completeCollaborationSetup(contentElement, doc, provider, ownsProvider, ownsDoc, user, presenceBar, onStatus, onAwarenessChange, role, onClose);
  };
  pendingCleanup.set(contentElement, () => {
    provider.off('sync', onceSynced);
    provider.off('connection-close', onClose);
    provider.off('status', onStatus);
    provider.awareness.off('change', onAwarenessChange);
    presenceBar.remove();
    if (ownsProvider) provider.destroy();
    if (ownsDoc) doc.destroy();
  });
  if (provider.synced) {
    onceSynced(true);
  } else {
    provider.on('sync', onceSynced);
  }
}

function completeCollaborationSetup(
  contentElement: HTMLElement,
  doc: Y.Doc,
  provider: WebsocketProvider,
  ownsProvider: boolean,
  ownsDoc: boolean,
  user: CollaborationUser,
  presenceBar: HTMLElement,
  onStatus: (e: { status: string }) => void,
  onAwarenessChange: () => void,
  role: CollaborationRole,
  onClose: (event: CloseEvent | null) => void
): void {
  pendingContentElements.delete(contentElement);
  if (stateByContent.has(contentElement)) return; // torn down while we were waiting to sync

  const fragment = doc.getXmlFragment(FRAGMENT_NAME);
  if (role === 'viewer' && !lockedContent.has(contentElement)) {
    // A viewer reads: the server refuses their edits, so the editor does not take them.
    lockedContent.set(contentElement, contentElement.getAttribute('contenteditable'));
    contentElement.setAttribute('contenteditable', 'false');
  }
  // Checked when the reviewer first edits, not now: track changes may switch itself on after this plugin.
  const onReviewerInput = () => {
    contentElement.removeEventListener('beforeinput', onReviewerInput, true);
    if (contentElement.getAttribute('data-track-changes') === 'true' || warnedAboutReviewer) return;
    warnedAboutReviewer = true;
    // eslint-disable-next-line no-console
    console.warn(
      '[@editora/collaboration] This user is a reviewer, but track changes is off in this editor, so the server will refuse ' +
        "their edits. Add the track-changes plugin with { role: 'reviewer', author: <the token's name> }."
    );
  };
  if (role === 'reviewer') contentElement.addEventListener('beforeinput', onReviewerInput, true);
  // Only an editor starts a new room's content or redoes other people's changes after a merge.
  const binding = new YjsDomBinding(contentElement, doc, fragment, { canSeed: role === 'editor', repairsOthers: role === 'editor' });
  const cursors = new CollaborationAwareness(contentElement, provider.awareness, user);
  const undoManager = new Y.UndoManager(fragment, { trackedOrigins: new Set([binding]) });
  updatePresenceIndicator(presenceBar, provider.wsconnected ? 'connected' : 'connecting', provider.awareness);

  const onKeydown = (event: KeyboardEvent) => {
    const isMod = event.metaKey || event.ctrlKey;
    if (!isMod) return;
    if (event.key.toLowerCase() === 'z' && !event.shiftKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      binding.runHistory(undoManager, false);
    } else if ((event.key.toLowerCase() === 'z' && event.shiftKey) || event.key.toLowerCase() === 'y') {
      event.preventDefault();
      event.stopImmediatePropagation();
      binding.runHistory(undoManager, true);
    }
  };
  contentElement.addEventListener('keydown', onKeydown, { capture: true });

  const cursorCleanup = () => {
    contentElement.removeEventListener('keydown', onKeydown, { capture: true });
    contentElement.removeEventListener('beforeinput', onReviewerInput, true);
    provider.off('connection-close', onClose);
    if (lockedContent.has(contentElement)) {
      const previous = lockedContent.get(contentElement);
      lockedContent.delete(contentElement);
      if (previous === null || previous === undefined) contentElement.removeAttribute('contenteditable');
      else contentElement.setAttribute('contenteditable', previous);
    }
    provider.off('status', onStatus);
    provider.awareness.off('change', onAwarenessChange);
    presenceBar.remove();
    cursors.destroy();
  };

  stateByContent.set(contentElement, { doc, provider, ownsProvider, ownsDoc, binding, undoManager, cursorCleanup, connectionIndicator: presenceBar });
  trackedContentElements.add(contentElement);
}

/** Whether `provider` still serves `contentElement` (it was not torn down meanwhile). */
function stateOrPending(contentElement: HTMLElement, provider: WebsocketProvider): boolean {
  return stateByContent.get(contentElement)?.provider === provider || pendingContentElements.has(contentElement);
}

function teardownCollaboration(contentElement: HTMLElement): void {
  const pendingTeardown = pendingCleanup.get(contentElement);
  if (pendingTeardown) {
    pendingTeardown();
    pendingCleanup.delete(contentElement);
    pendingContentElements.delete(contentElement);
  }

  const state = stateByContent.get(contentElement);
  if (!state) return;
  state.cursorCleanup();
  state.binding.destroy();
  // Detach from the fragment: with a caller-supplied doc it outlives this editor.
  state.undoManager.destroy();
  if (state.ownsProvider) state.provider.destroy();
  // A doc the caller handed in is theirs: destroying it would break whatever else uses it.
  if (state.ownsDoc) state.doc.destroy();
  stateByContent.delete(contentElement);
  trackedContentElements.delete(contentElement);
}

export const CollaborationPlugin = (options: CollaborationPluginOptions = {}): Plugin => {
  // PluginLoader.load() (the web component's declarative plugins: ['collaboration']
  // path) always calls this factory with zero arguments, then stashes any
  // pluginConfig.collaboration config onto the returned instance as
  // __pluginConfig rather than re-invoking the factory with it - read that
  // here (merged over the direct-construction `options`, since it reflects
  // the consumer's actual declarative config) before enqueueing the claim.
  //
  // @editora/core before 1.10 calls a plugin's init() hook twice for a single
  // web-component mount - guard so this instance only ever enqueues
  // one claim per editor, or a stray second claim would sit in the queue and
  // incorrectly grab a later, unrelated editor's slot.
  //
  // The web component also keeps this instance across a rebuild of the same
  // editor (its loader caches instances by name) and runs init() again on it
  // once the old content element is gone. That init() must claim the new
  // content element, after closing the old one's connection.
  let claim: PendingClaim | null = null;
  let warnedNoTransport = false;
  /** How many editors use this instance now. */
  let uses = 0;
  const plugin: Plugin & { __pluginConfig?: CollaborationPluginOptions } = {
    name: 'collaboration',

    init: () => {
      uses += 1;
      if (claim) {
        // Still waiting for its editor to mount: this is the same mount's second init().
        if (!claim.claimed) return;
        const el = claim.element;
        // Still bound to a live editor: nothing to do.
        if (el && el.isConnected && (stateByContent.has(el) || pendingContentElements.has(el))) return;
        // Its editor was rebuilt or removed; the scanner may not have run yet.
        if (el) teardownCollaboration(el);
        claim = null;
      }
      if (warnedNoTransport) return;
      const resolved = { ...options, ...(plugin.__pluginConfig ?? {}) };
      // Without a server there is nothing to connect to: no claim on an editor, no presence bar.
      if (!hasConfiguredTransport(resolved)) {
        warnedNoTransport = true;
        warnAboutMissingServer();
        return;
      }
      claim = enqueueClaim(plugin, resolved);
    },

    commands: {},

    // Only this instance's own connection: other editors on the page keep theirs. An instance has one, so when
    // several editors share it, the end of one that it is not connected in changes nothing.
    destroy: (context?: { editorElement?: HTMLElement }) => {
      uses = Math.max(0, uses - 1);
      if (!claim) return;
      const el = claim.element;
      if (!el && uses > 0 && context?.editorElement) return;
      if (el?.isConnected && context?.editorElement && !context.editorElement.contains(el)) return;
      if (el) teardownCollaboration(el);
      const waiting = pendingClaims.indexOf(claim);
      if (waiting !== -1) pendingClaims.splice(waiting, 1);
      claim = null;
    }
  };
  return plugin;
};
