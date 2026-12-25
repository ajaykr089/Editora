/**
 * How comment threads are kept in a shared `Y.Map`: see `sharedThreads.ts` for the layout and the reasons for it. Apart
 * from it, as the React Native editor keeps its threads outside the page and shares them in the same map.
 */

import type { CommentReplyData, CommentThread } from './types';

/** Name of the map in the document. */
export const COMMENTS_MAP = 'editora-comments';

/** The part of a `Y.Map` this uses. */
export interface SharedCommentsMap {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
  delete(key: string): void;
  keys(): IterableIterator<string>;
  observe(handler: (event: { keysChanged: Set<string>; transaction: { origin: unknown } }) => void): void;
  unobserve(handler: (event: { keysChanged: Set<string>; transaction: { origin: unknown } }) => void): void;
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
export function threadIdOfKey(key: string): string | null {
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

export function readThread(map: SharedCommentsMap, id: string): CommentThread | null {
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

export function sharedThreadIds(map: SharedCommentsMap): Set<string> {
  const ids = new Set<string>();
  for (const key of map.keys()) if (key.startsWith(THREAD)) ids.add(key.slice(THREAD.length));
  return ids;
}

/** Writes one thread into the map: only the keys whose value changed, and drops replies it no longer has. */
export function writeThread(map: SharedCommentsMap, thread: CommentThread): void {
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

export function deleteThread(map: SharedCommentsMap, id: string): void {
  for (const key of Array.from(map.keys())) {
    if (key === threadKey(id) || key.startsWith(replyPrefix(id))) map.delete(key);
  }
}
