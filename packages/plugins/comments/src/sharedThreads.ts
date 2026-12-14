/**
 * Comment threads shared through a Yjs document, so everyone editing together sees the same discussions.
 *
 * The collaboration plugin already shares the document, and with it the highlights comments put in the text. This
 * shares what the highlights point at: the threads, their replies and whether they are resolved. It needs no import
 * of Yjs: pass the `Y.Doc` you give the collaboration plugin (its `doc` option), or any object with the same
 * `getMap` and `transact`.
 *
 * Layout: one `Y.Map` (default name `editora-comments`) with a key per thread (`t/<id>`) and one per reply
 * (`r/<threadId>/<replyId>`; ids cannot contain '/'). Yjs settles two changes to the same key by keeping one of them, so with a key per
 * reply two people replying to the same thread at once both keep their reply.
 *
 * A thread leaves the shared map only when someone deletes it. Deleting the text it is on does not: the plugin hides
 * a thread whose highlight is gone and shows it again when the highlight comes back (an Undo), and that has to work
 * for everyone, not only for the person who deleted the text.
 */

import { getCommentThreads, removeCommentThread, upsertCommentThread } from './CommentsPlugin.native';
import type { CommentReplyData, CommentThread, CommentsChange } from './types';

/** The part of a `Y.Map` this uses. */
export interface SharedCommentsMap {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
  delete(key: string): void;
  keys(): IterableIterator<string>;
  observe(handler: (event: { keysChanged: Set<string>; transaction: { origin: unknown } }) => void): void;
  unobserve(handler: (event: { keysChanged: Set<string>; transaction: { origin: unknown } }) => void): void;
}

/** The part of a `Y.Doc` this uses. */
export interface SharedCommentsDoc {
  getMap(name?: string): SharedCommentsMap | any;
  transact(change: () => void, origin?: unknown): void;
}

export interface ShareCommentThreadsOptions {
  /** Name of the `Y.Map` in the document. Default `editora-comments`; give editors that share one `Y.Doc` a name each. */
  mapName?: string;
}

const THREAD = 't/';
const REPLY = 'r/';

type ThreadRecord = Omit<CommentThread, 'replies'>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const threadKey = (id: string) => `${THREAD}${id}`;
const replyPrefix = (threadId: string) => `${REPLY}${threadId}/`;
const replyKey = (threadId: string, replyId: string) => `${replyPrefix(threadId)}${replyId}`;

/** The thread a key of the map belongs to. */
function threadIdOfKey(key: string): string | null {
  if (key.startsWith(THREAD)) return key.slice(THREAD.length) || null;
  if (!key.startsWith(REPLY)) return null;
  const cut = key.indexOf('/', REPLY.length);
  return cut > REPLY.length ? key.slice(REPLY.length, cut) : null;
}

function splitThread(thread: CommentThread): { record: ThreadRecord; replies: CommentReplyData[] } {
  const { replies, ...record } = thread;
  return { record, replies };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function readThread(map: SharedCommentsMap, id: string): CommentThread | null {
  const record = map.get(threadKey(id));
  if (!isRecord(record)) return null;
  const replies: CommentReplyData[] = [];
  const prefix = replyPrefix(id);
  for (const key of map.keys()) {
    if (!key.startsWith(prefix)) continue;
    const reply = map.get(key);
    if (isRecord(reply)) replies.push(reply as unknown as CommentReplyData);
  }
  replies.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)) || String(a.id).localeCompare(String(b.id)));
  return { ...(record as unknown as ThreadRecord), id, replies };
}

function sharedThreadIds(map: SharedCommentsMap): Set<string> {
  const ids = new Set<string>();
  for (const key of map.keys()) if (key.startsWith(THREAD)) ids.add(key.slice(THREAD.length));
  return ids;
}

/** Writes one thread into the map: only the keys whose value changed, and drops replies it no longer has. */
function writeThread(map: SharedCommentsMap, thread: CommentThread): void {
  const { record, replies } = splitThread(thread);
  if (!same(map.get(threadKey(thread.id)), record)) map.set(threadKey(thread.id), record);
  const kept = new Set<string>();
  replies.forEach((reply) => {
    const key = replyKey(thread.id, reply.id);
    kept.add(key);
    if (!same(map.get(key), reply)) map.set(key, reply);
  });
  for (const key of Array.from(map.keys())) {
    if (key.startsWith(replyPrefix(thread.id)) && !kept.has(key)) map.delete(key);
  }
}

function deleteThread(map: SharedCommentsMap, id: string): void {
  for (const key of Array.from(map.keys())) {
    if (key === threadKey(id) || key.startsWith(replyPrefix(id))) map.delete(key);
  }
}

/**
 * Shares the comment threads of `editor` (the editor element or anything in it) through `doc`, both ways, until the
 * returned function is called. Threads already in the document win over local ones with the same id; local threads
 * the document does not have yet are added to it.
 *
 * ```ts
 * import * as Y from 'yjs';
 * const doc = new Y.Doc();
 * const plugins = [CollaborationPlugin({ doc, websocketUrl, roomName }), CommentsPlugin({ currentUser })];
 * // once the editor is on the page:
 * const stop = shareCommentThreads(editorElement, doc);
 * ```
 */
export function shareCommentThreads(editor: Element, doc: SharedCommentsDoc, options: ShareCommentThreadsOptions = {}): () => void {
  const map = doc.getMap(options.mapName ?? 'editora-comments') as SharedCommentsMap;
  // Changes this binding makes are marked with it, so it does not apply them back to the editor.
  const origin = { editoraComments: true };
  let applying = false;

  const local = () => new Map(getCommentThreads(editor).map((thread) => [thread.id, thread]));

  const applyFromMap = (ids: Iterable<string>) => {
    applying = true;
    try {
      for (const id of ids) {
        const thread = readThread(map, id);
        if (thread) upsertCommentThread(editor, thread);
        else removeCommentThread(editor, id);
      }
    } finally {
      applying = false;
    }
  };

  // Start: what the document has wins, then whatever only this editor has goes into the document.
  const shared = sharedThreadIds(map);
  applyFromMap(shared);
  const mine = Array.from(local().values()).filter((thread) => !shared.has(thread.id));
  if (mine.length) doc.transact(() => mine.forEach((thread) => writeThread(map, thread)), origin);

  const onMapChange = (event: { keysChanged: Set<string>; transaction: { origin: unknown } }) => {
    if (event.transaction.origin === origin) return;
    const ids = new Set<string>();
    event.keysChanged.forEach((key) => {
      const id = threadIdOfKey(key);
      if (id) ids.add(id);
    });
    applyFromMap(ids);
  };

  const onLocalChange = (event: Event) => {
    if (applying) return;
    const detail = (event as CustomEvent<{ threads: CommentThread[] } & CommentsChange>).detail;
    if (!detail || !Array.isArray(detail.threads)) return;
    const threads = new Map(detail.threads.map((thread) => [thread.id, thread]));
    doc.transact(() => {
      if (detail.threadId && !threads.has(detail.threadId)) {
        // Only a thread someone deleted leaves the document. One hidden because its text was deleted stays, so
        // that it comes back for everyone when the text does.
        if (detail.reason === 'delete') deleteThread(map, detail.threadId);
        return;
      }
      const changed = detail.threadId ? [threads.get(detail.threadId)!] : Array.from(threads.values());
      changed.forEach((thread) => writeThread(map, thread));
    }, origin);
  };

  map.observe(onMapChange);
  const root = editor.closest('[data-editora-editor], .rte-editor, .editora-editor, editora-editor') ?? editor;
  root.addEventListener('editora:comments-change', onLocalChange);

  return () => {
    map.unobserve(onMapChange);
    root.removeEventListener('editora:comments-change', onLocalChange);
  };
}
