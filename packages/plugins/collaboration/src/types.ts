import type * as Y from 'yjs';
import type { WebsocketProvider } from 'y-websocket';

export interface CollaborationUser {
  name: string;
  color: string;
}

export interface CursorState {
  user: CollaborationUser;
  /** Child-index path from the bound root down to the anchor text node. */
  anchorPath: number[];
  anchorOffset: number;
  /** Same shape as anchorPath; omitted when the selection is collapsed. */
  focusPath?: number[];
  focusOffset?: number;
  /**
   * The anchor as a character offset in its text block (a paragraph, heading, list item...): the path to
   * the block and the offset in it. Preferred over anchorPath when present, since peers can nest the
   * formatting inside a block differently. Absent from cursors sent by older versions.
   */
  anchorBlock?: number[];
  anchorBlockOffset?: number;
  /** Same shape as anchorBlock, for the focus. */
  focusBlock?: number[];
  focusBlockOffset?: number;
  clientId: number;
}

/** What a user may do in a shared document: read, suggest and comment, or edit. */
export type CollaborationRole = 'viewer' | 'reviewer' | 'editor';

export interface CollaborationPluginOptions {
  /**
   * y-websocket server URL, e.g. "wss://collab.example.com". There is no default: without this,
   * a `provider` or `allowPublicDemoServer` the plugin does not connect to anything.
   */
  websocketUrl?: string;
  /**
   * Set to `true` to sync through the public Yjs demo server (wss://demos.yjs.dev) when no
   * `websocketUrl` or `provider` is given. Anyone who knows the room name can read and edit the
   * document there, so use it for demos only. Ignored when `websocketUrl` or `provider` is set.
   */
  allowPublicDemoServer?: boolean;
  /**
   * Room name shared by every client editing the same document. Accepts a
   * static string or a function of the editor's DOM id, so a single plugin
   * instance can serve multiple editors on one page with distinct rooms.
   */
  roomName?: string | ((editorElement: HTMLElement) => string);
  userName?: string;
  userColor?: string;
  /**
   * Sign-in for a server that checks who may do what (`@editora/collab-server`, or the hosted service): a token
   * your backend signs, or a function that fetches one (called again when it expires). Sent as described under
   * `tokenTransport`.
   */
  token?: string | (() => string | Promise<string>);
  /**
   * How the token reaches the server. `protocol` (the default) sends it in the WebSocket handshake's
   * `Sec-WebSocket-Protocol` header (offered as `editora-collab` plus `editora-token.<token>`), which proxies and
   * access logs do not record the way they record URLs; the server must answer with `editora-collab`, as
   * `@editora/collab-server` does. `query` sends it as the `token` query parameter, for a server of your own that
   * reads it there.
   */
  tokenTransport?: 'protocol' | 'query';
  /**
   * What this user may do. Defaults to the token's `role`, else `editor`. It shapes this client only (a viewer's
   * editor is read-only; reviewers and viewers never start a room's content); the server enforces the real rule.
   */
  role?: CollaborationRole;
  /** Supply an existing Y.Doc instead of letting the plugin create one. */
  doc?: Y.Doc;
  /** Supply an existing provider instead of letting the plugin create one. */
  provider?: WebsocketProvider;
}

export interface EditorCollaborationState {
  doc: Y.Doc;
  provider: WebsocketProvider;
  ownsProvider: boolean;
  ownsDoc: boolean;
  binding: import('./YjsDomBinding').YjsDomBinding;
  undoManager: Y.UndoManager;
  cursorCleanup: () => void;
  connectionIndicator: HTMLElement;
}
