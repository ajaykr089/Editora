/**
 * The document API: a backend reads and changes room documents over HTTP with an API key, never a user's token.
 * The routing and checks live here, runtime-free, so the Node server and the Worker answer the same way.
 *
 *   GET    <path>api/rooms?prefix=&after=&limit=     the rooms stored (needs storage that can list)
 *   GET    <path>api/rooms/<room>                    { html, text, version }
 *   PUT    <path>api/rooms/<room>                    { html, author?, version? }: replaces the content
 *   POST   <path>api/rooms/<room>/suggest            { html, author, version? }: the same, as suggestions
 *   DELETE <path>api/rooms/<room>                    removes it (and closes its connections)
 *
 * `<room>` is the room's name with encodeURIComponent, so a name with `/` in it is one path segment.
 */
import { ChangeRefusedError, VersionConflictError, type Room } from './room';
import { ContentError, replaceContent, suggestContent, type SuggestionAuthor } from './documents';
import type { CollabClaims } from './token';

/** Who an API change is recorded as. Default for `PUT`: `{ id: 'api', name: 'API' }`. */
export type ApiAuthor = SuggestionAuthor;

export { VersionConflictError };

export const DEFAULT_API_AUTHOR: ApiAuthor = { id: 'api', name: 'API' };

/** The document as the API returns it. */
export interface StoredDocument {
  html: string;
  text: string;
  /** Changes whenever the document does: pass it back as `version` to change it only if nobody else did meanwhile. */
  version: string;
}

export interface ChangeResult {
  /** Whether the document changed (false when it already held that content). */
  changed: boolean;
  version: string;
}

export interface ChangeOptions {
  /** Change it only if the document is still at this version (from a read), else `VersionConflictError`. */
  version?: string;
}

export interface ListResult {
  rooms: string[];
  /** Pass as `after` for the next page; missing on the last one. */
  next?: string;
}

/** A request the API cannot do: bad input (400), unknown (404), not offered by this storage (501)... */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const MAX_NAME = 128;

/** Checks an `author` given to the API. */
export function readAuthor(value: unknown, fallback: ApiAuthor | null): ApiAuthor {
  if (value === undefined || value === null) {
    if (fallback) return fallback;
    throw new ApiError(400, 'author is required: { id, name }');
  }
  const author = value as Partial<ApiAuthor>;
  if (typeof value !== 'object' || typeof author.id !== 'string' || typeof author.name !== 'string') {
    throw new ApiError(400, 'author must be { id, name }, both strings');
  }
  const id = author.id.trim();
  const name = author.name.trim();
  if (!id || !name || id.length > MAX_NAME || name.length > MAX_NAME || /[\u0000-\u001f]/.test(id + name)) {
    throw new ApiError(400, `author id and name must be 1-${MAX_NAME} characters, no control characters`);
  }
  return { id, name };
}

const claimsFor = (author: ApiAuthor, role: CollabClaims['role'], room: string): CollabClaims => ({
  sub: author.id,
  name: author.name,
  role,
  room,
  exp: Math.floor(Date.now() / 1000) + 60
});

/** Reads `room` (null when there is no such document). */
export async function readRoom(room: Room): Promise<StoredDocument | null> {
  const { exists, html, text, version } = await room.read();
  return exists ? { html, text, version } : null;
}

function checkVersion(wanted: unknown): void {
  if (wanted !== undefined && typeof wanted !== 'string') throw new ApiError(400, 'version must be a string');
}

/** Replaces `room`'s content with `html`, as `author` (an editor). */
export async function setRoom(room: Room, html: string, author: ApiAuthor = DEFAULT_API_AUTHOR, options: ChangeOptions = {}): Promise<ChangeResult> {
  if (typeof html !== 'string') throw new ApiError(400, 'html must be a string');
  checkVersion(options.version);
  const changed = await room.change(claimsFor(author, 'editor', room.name), (doc, fragment) => replaceContent(doc, fragment, html), options);
  return { changed, version: (await room.read()).version };
}

/** Suggests changing `room`'s content to `html`, as `author` (a reviewer: checked like their own suggestion). */
export async function suggestRoom(room: Room, html: string, author: ApiAuthor, options: ChangeOptions = {}): Promise<ChangeResult> {
  if (typeof html !== 'string') throw new ApiError(400, 'html must be a string');
  checkVersion(options.version);
  const changed = await room.change(
    claimsFor(author, 'reviewer', room.name),
    (doc, fragment) => {
      suggestContent(doc, fragment, html, author);
    },
    options
  );
  return { changed, version: (await room.read()).version };
}

/** What an API request asks for, once routed. */
export type ApiRoute =
  | { kind: 'list'; prefix: string; after?: string; limit: number }
  | { kind: 'get' | 'put' | 'suggest' | 'delete'; room: string };

/**
 * Routes `method` on `rest`, the path after `<path>api/` (with its query), or returns null when it is not the API.
 * Throws `ApiError` for a request that is the API but wrong.
 */
export function routeApi(method: string, rest: string, query: URLSearchParams): ApiRoute | null {
  if (rest === 'rooms' || rest === 'rooms/') {
    if (method !== 'GET') throw new ApiError(405, 'use GET to list rooms');
    const limit = query.has('limit') ? Number(query.get('limit')) : 100;
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new ApiError(400, 'limit must be 1-1000');
    const after = query.get('after') ?? undefined;
    return { kind: 'list', prefix: query.get('prefix') ?? '', ...(after !== undefined && { after }), limit };
  }
  if (!rest.startsWith('rooms/')) return null;
  const parts = rest.slice('rooms/'.length).split('/');
  if (parts.length > 2 || (parts.length === 2 && parts[1] !== 'suggest')) throw new ApiError(404, 'no such endpoint');
  let room: string;
  try {
    room = decodeURIComponent(parts[0]);
  } catch {
    throw new ApiError(400, 'bad room name');
  }
  if (!room || room.length > 512 || /[\u0000-\u001f]/.test(room)) throw new ApiError(400, 'bad room name');
  if (parts.length === 2) {
    if (method !== 'POST') throw new ApiError(405, 'use POST to suggest');
    return { kind: 'suggest', room };
  }
  if (method === 'GET' || method === 'HEAD') return { kind: 'get', room };
  if (method === 'PUT') return { kind: 'put', room };
  if (method === 'DELETE') return { kind: 'delete', room };
  throw new ApiError(405, 'use GET, PUT or DELETE');
}

/** Parses a JSON request body into an object. */
export function readBody(text: string): Record<string, unknown> {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError(400, 'the body must be JSON');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'the body must be a JSON object');
  return body as Record<string, unknown>;
}

/** An HTTP answer for an error thrown while handling an API request. */
export function apiErrorAnswer(error: unknown): { status: number; body: Record<string, unknown> } {
  if (error instanceof ApiError) return { status: error.status, body: { error: error.message } };
  if (error instanceof VersionConflictError) return { status: 409, body: { error: error.message, version: error.current } };
  if (error instanceof ContentError) return { status: 400, body: { error: error.message } };
  if (error instanceof ChangeRefusedError) return { status: 422, body: { error: `refused: ${error.reason}` } };
  return { status: 500, body: { error: 'internal error' } };
}

/** Handles a document request on a room that is open (loaded on this server or Durable Object). */
export async function answerRoomRequest(
  room: Room,
  kind: 'get' | 'put' | 'suggest',
  body: Record<string, unknown> | null
): Promise<{ status: number; body: unknown }> {
  if (kind === 'get') {
    const found = await readRoom(room);
    return found ? { status: 200, body: found } : { status: 404, body: { error: 'no such document' } };
  }
  const input = body ?? {};
  const version = input.version as string | undefined;
  if (kind === 'put') {
    const result = await setRoom(room, input.html as string, readAuthor(input.author, DEFAULT_API_AUTHOR), { version });
    return { status: 200, body: result };
  }
  const result = await suggestRoom(room, input.html as string, readAuthor(input.author, null), { version });
  return { status: 200, body: result };
}
