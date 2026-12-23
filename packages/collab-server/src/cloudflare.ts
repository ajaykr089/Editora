/**
 * The sync server on Cloudflare Workers: one Durable Object per room runs the same Room as the Node server, and a
 * Worker in front signs people in. Several projects (apps) share one deployment; each has its own signing secrets
 * and limits, kept in a KV namespace and managed through a small admin API.
 *
 *   // worker.ts
 *   export { default, CollabRoom } from '@editora/collab-server/cloudflare';
 *
 * Bindings (wrangler.toml): `ROOMS` (Durable Object namespace, class CollabRoom), `PROJECTS` (KV namespace) and the
 * secret `ADMIN_TOKEN`. Clients connect to `wss://<host>/v1/<projectId>/<room>?token=<token>`.
 *
 * Admin API (send `Authorization: Bearer <ADMIN_TOKEN>`):
 * - `POST /admin/projects` `{ "name": "...", "limits"?: {...}, "allowedOrigins"?: [...] }` creates a project and
 *   returns its id and signing secret (shown once).
 * - `GET /admin/projects/<id>`: the project, without its secrets.
 * - `PATCH /admin/projects/<id>` `{ "name"?, "limits"?, "allowedOrigins"?, "disabled"? }`.
 * - `POST /admin/projects/<id>/secrets` adds a new secret (returned once) and keeps the previous one valid, so
 *   tokens signed with it keep working while you switch; `DELETE /admin/projects/<id>/secrets/previous` ends that.
 * - `DELETE /admin/projects/<id>` deletes the project: its rooms can no longer be opened.
 * - `GET /admin/projects/<id>/rooms/<room>`: connections and size of a room that is open now.
 * - `POST /admin/projects/<id>/api-keys` adds a document API key (returned once), keeping the previous one valid;
 *   `DELETE /admin/projects/<id>/api-keys/previous` ends that. A new project gets its first key with it.
 * - `PATCH /admin/projects/<id>` `{ "webhooks": [{ "url", "secret", "events"? }] }` sets where events are sent.
 *
 * Document API (send `Authorization: Bearer <project API key>`), as on the Node server:
 * `GET /api/<projectId>/rooms?prefix=&after=&limit=`, `GET|PUT|DELETE /api/<projectId>/rooms/<room>`,
 * `POST /api/<projectId>/rooms/<room>/suggest`.
 */
import { CLOSE, Room, type Connection, type PersistedRoom, type RoomLimits, type RoomStorage } from './room';
import { answerRoomRequest, ApiError, apiErrorAnswer, readBody, routeApi } from './api';
import { checkWebhooks, WebhookSender, type Webhook } from './webhooks';
import { mergeRooms, packRoom, unpackRoom } from './storage';
import { roomAllowed, TOKEN_PROTOCOL, tokenFromHandshake, TokenError, verifyToken, type CollabClaims } from './token';

// Only what this module uses of the Workers runtime types, so the package needs no @cloudflare/workers-types.
interface KVNamespace {
  get(key: string, type: 'json'): Promise<unknown>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options: { prefix?: string; limit?: number; cursor?: string }): Promise<{ keys: Array<{ name: string }>; list_complete: boolean; cursor?: string }>;
}
interface DurableObjectStub {
  fetch(request: Request): Promise<Response>;
}
interface DurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStub;
}
interface DurableObjectStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  get<T = unknown>(keys: string[]): Promise<Map<string, T>>;
  put(entries: Record<string, unknown>): Promise<void>;
  delete(keys: string[]): Promise<number>;
  list<T = unknown>(options: { prefix?: string }): Promise<Map<string, T>>;
  deleteAll(): Promise<void>;
}
interface DurableObjectState {
  storage: DurableObjectStorage;
  waitUntil?(promise: Promise<unknown>): void;
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
}
interface CfWebSocket {
  accept(): void;
  send(data: ArrayBuffer | ArrayBufferView | string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'message', handler: (event: { data: ArrayBuffer | ArrayBufferView | Blob | string }) => void): void;
  addEventListener(type: 'close' | 'error', handler: () => void): void;
  readyState: number;
  binaryType?: string;
}
declare const WebSocketPair: { new (): { 0: CfWebSocket; 1: CfWebSocket } };

export interface CollabEnv {
  ROOMS: DurableObjectNamespace;
  PROJECTS: KVNamespace;
  /** Secret for the admin API. Without it the admin API is off. */
  ADMIN_TOKEN?: string;
}

export interface ProjectLimits extends RoomLimits {}

export interface Project {
  id: string;
  name: string;
  /** Signing secrets, newest first. */
  secrets: string[];
  createdAt: string;
  disabled?: boolean;
  limits?: ProjectLimits;
  /** Browser origins allowed to connect. Default: any. */
  allowedOrigins?: string[];
  /** Keys for the document API, newest first. */
  apiKeys?: string[];
  /** Where events about the project's rooms are POSTed. */
  webhooks?: Webhook[];
}

const PROJECT_KEY = (id: string) => `project:${id}`;
/** A room that has been saved, for the document API's list: `room:<projectId>:<room>`. */
const ROOM_INDEX = (projectId: string, room: string) => `room:${projectId}:${room}`;
const HOOKS_HEADER = 'x-editora-webhooks';
const API_HEADER = 'x-editora-api';
const MAX_WEBHOOKS = 10;
const CLAIMS_HEADER = 'x-editora-claims';
const ROOM_HEADER = 'x-editora-room';
const LIMITS_HEADER = 'x-editora-limits';
const CHUNK_BYTES = 120 * 1024;
const MAX_ROOM_NAME = 512;

function randomHex(bytes: number): string {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('');
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), { status, headers: { 'content-type': 'application/json' } });

/** Compares two strings in time that does not depend on where they differ. */
function sameSecret(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

/** Accepts a WebSocket only to close it with a code the client can read (an HTTP error tells it nothing). */
function closedSocket(code: number, reason: string, protocol: string | null = null): Response {
  const pair = new WebSocketPair();
  pair[1].accept();
  pair[1].close(code, reason);
  return new Response(null, { status: 101, webSocket: pair[0], headers: protocolHeaders(protocol) } as ResponseInit);
}

/** The handshake answer naming the subprotocol the client offered (see `tokenFromHandshake`). */
function protocolHeaders(protocol: string | null): HeadersInit {
  return protocol ? { 'Sec-WebSocket-Protocol': protocol } : {};
}

const publicProject = (project: Project) => {
  const { secrets, apiKeys, webhooks, ...rest } = project;
  return {
    ...rest,
    secrets: secrets.length,
    apiKeys: apiKeys?.length ?? 0,
    // Their secrets are not shown again.
    webhooks: (webhooks ?? []).map(({ url, events }) => ({ url, ...(events && { events }) }))
  };
};

function cleanWebhooks(value: unknown): Webhook[] {
  if (!Array.isArray(value)) throw new ApiError(400, 'webhooks must be a list of { url, secret, events? }');
  if (value.length > MAX_WEBHOOKS) throw new ApiError(400, `at most ${MAX_WEBHOOKS} webhooks`);
  const hooks = value.map((each) => {
    const hook = (each ?? {}) as Partial<Webhook>;
    return { url: String(hook.url ?? ''), secret: String(hook.secret ?? ''), ...(Array.isArray(hook.events) && { events: hook.events }) };
  });
  try {
    checkWebhooks(hooks);
  } catch (error) {
    throw new ApiError(400, (error as Error).message);
  }
  if (hooks.some((hook) => !hook.url.startsWith('https://'))) throw new ApiError(400, 'webhook urls must be https');
  return hooks;
}

function cleanLimits(value: unknown): ProjectLimits | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const limits: ProjectLimits = {};
  for (const key of ['maxMessageBytes', 'maxDocumentBytes', 'maxConnections', 'maxMessagesPer10s'] as const) {
    const n = (value as Record<string, unknown>)[key];
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) limits[key] = Math.floor(n);
  }
  return limits;
}

function cleanOrigins(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((origin): origin is string => typeof origin === 'string' && /^https?:\/\//.test(origin)) : undefined;
}

const projectCache = new Map<string, { project: Project | null; at: number }>();

async function loadProject(env: CollabEnv, id: string): Promise<Project | null> {
  const cached = projectCache.get(id);
  // A short cache: a disabled project or a retired secret takes effect within this long.
  if (cached && Date.now() - cached.at < 30_000) return cached.project;
  const project = ((await env.PROJECTS.get(PROJECT_KEY(id), 'json')) as Project | null) ?? null;
  projectCache.set(id, { project, at: Date.now() });
  return project;
}

async function saveProject(env: CollabEnv, project: Project): Promise<void> {
  await env.PROJECTS.put(PROJECT_KEY(project.id), JSON.stringify(project));
  projectCache.delete(project.id);
}

async function admin(request: Request, env: CollabEnv, parts: string[]): Promise<Response> {
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 32) return json({ error: 'The admin API is off: set an ADMIN_TOKEN secret of 32+ characters.' }, 503);
  const auth = request.headers.get('authorization') ?? '';
  if (!auth.startsWith('Bearer ') || !sameSecret(auth.slice(7), env.ADMIN_TOKEN)) return json({ error: 'unauthorized' }, 401);
  const body = async (): Promise<Record<string, unknown>> => {
    try {
      const value = await request.json();
      return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };

  if (parts.length === 1 && parts[0] === 'projects' && request.method === 'POST') {
    const input = await body();
    const name = typeof input.name === 'string' && input.name.trim() ? input.name.trim().slice(0, 200) : 'Untitled project';
    const project: Project = {
      id: `prj_${randomHex(10)}`,
      name,
      secrets: [randomHex(32)],
      createdAt: new Date().toISOString(),
      limits: cleanLimits(input.limits),
      allowedOrigins: cleanOrigins(input.allowedOrigins),
      apiKeys: [`ek_${randomHex(32)}`]
    };
    if ('webhooks' in input) {
      try {
        project.webhooks = cleanWebhooks(input.webhooks);
      } catch (error) {
        return json(apiErrorAnswer(error).body, 400);
      }
    }
    await saveProject(env, project);
    const { host, protocol } = new URL(request.url);
    const scheme = protocol === 'http:' ? 'ws' : 'wss';
    return json(
      {
        ...publicProject(project),
        secret: project.secrets[0],
        apiKey: project.apiKeys![0],
        websocketUrl: `${scheme}://${host}/v1/${project.id}`,
        apiUrl: `${protocol}//${host}/api/${project.id}`
      },
      201
    );
  }

  const id = parts[1];
  if (parts[0] !== 'projects' || !id) return json({ error: 'not found' }, 404);
  const project = await loadProject(env, id);
  projectCache.delete(id);
  if (!project) return json({ error: 'no such project' }, 404);

  if (parts.length === 2 && request.method === 'GET') return json(publicProject(project));
  if (parts.length === 2 && request.method === 'PATCH') {
    const input = await body();
    if (typeof input.name === 'string' && input.name.trim()) project.name = input.name.trim().slice(0, 200);
    if ('limits' in input) project.limits = cleanLimits(input.limits);
    if ('allowedOrigins' in input) project.allowedOrigins = cleanOrigins(input.allowedOrigins);
    if (typeof input.disabled === 'boolean') project.disabled = input.disabled;
    if ('webhooks' in input) {
      try {
        project.webhooks = cleanWebhooks(input.webhooks);
      } catch (error) {
        return json(apiErrorAnswer(error).body, 400);
      }
    }
    await saveProject(env, project);
    return json(publicProject(project));
  }
  if (parts.length === 2 && request.method === 'DELETE') {
    await env.PROJECTS.delete(PROJECT_KEY(id));
    projectCache.delete(id);
    return json({ deleted: id });
  }
  if (parts.length === 3 && parts[2] === 'secrets' && request.method === 'POST') {
    const secret = randomHex(32);
    project.secrets = [secret, project.secrets[0]].filter(Boolean);
    await saveProject(env, project);
    return json({ secret, valid: project.secrets.length });
  }
  if (parts.length === 4 && parts[2] === 'secrets' && parts[3] === 'previous' && request.method === 'DELETE') {
    project.secrets = project.secrets.slice(0, 1);
    await saveProject(env, project);
    return json({ valid: project.secrets.length });
  }
  if (parts.length === 3 && parts[2] === 'api-keys' && request.method === 'POST') {
    const key = `ek_${randomHex(32)}`;
    project.apiKeys = [key, project.apiKeys?.[0]].filter((each): each is string => !!each);
    await saveProject(env, project);
    return json({ apiKey: key, valid: project.apiKeys.length });
  }
  if (parts.length === 4 && parts[2] === 'api-keys' && parts[3] === 'previous' && request.method === 'DELETE') {
    project.apiKeys = (project.apiKeys ?? []).slice(0, 1);
    await saveProject(env, project);
    return json({ valid: project.apiKeys.length });
  }
  if (parts.length >= 4 && parts[2] === 'rooms' && request.method === 'GET') {
    const room = parts.slice(3).join('/');
    const stub = env.ROOMS.get(env.ROOMS.idFromName(`${id}/${room}`));
    return stub.fetch(new Request('https://room/_stats', { headers: { [ROOM_HEADER]: encodeURIComponent(room) } }));
  }
  return json({ error: 'not found' }, 404);
}

async function connect(request: Request, env: CollabEnv, projectId: string, room: string): Promise<Response> {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('This is a WebSocket endpoint.', { status: 426 });
  }
  const { token, protocol } = tokenFromHandshake(new URL(request.url), request.headers.get('sec-websocket-protocol'));
  if (!room || room.length > MAX_ROOM_NAME || /[\u0000-\u001f]/.test(room)) return closedSocket(CLOSE.FORBIDDEN_ROOM, 'bad room name', protocol);
  const project = await loadProject(env, projectId);
  if (!project) return closedSocket(CLOSE.FORBIDDEN_ROOM, 'no such project', protocol);
  if (project.disabled) return closedSocket(CLOSE.FORBIDDEN_ROOM, 'project is disabled', protocol);
  const origin = request.headers.get('origin');
  if (project.allowedOrigins?.length && origin && !project.allowedOrigins.includes(origin)) {
    return new Response('Origin not allowed', { status: 403 });
  }
  let claims: CollabClaims;
  try {
    claims = await verifyToken(token, project.secrets);
  } catch (error) {
    return closedSocket(CLOSE.UNAUTHORIZED, error instanceof TokenError ? error.message : 'not signed in', protocol);
  }
  if (!roomAllowed(claims.room, room)) return closedSocket(CLOSE.FORBIDDEN_ROOM, 'token does not open this room', protocol);

  const stub = env.ROOMS.get(env.ROOMS.idFromName(`${projectId}/${room}`));
  const headers = new Headers(request.headers);
  // Set here, after the token was checked; the Durable Object is reachable only through this Worker.
  headers.set(CLAIMS_HEADER, JSON.stringify(claims));
  headers.set(ROOM_HEADER, encodeURIComponent(room));
  headers.set(LIMITS_HEADER, JSON.stringify(project.limits ?? {}));
  headers.set(HOOKS_HEADER, JSON.stringify(project.webhooks ?? []));
  // The room needs the claims, not the token: it goes no further than this Worker.
  if (protocol) headers.set('sec-websocket-protocol', protocol);
  else headers.delete('sec-websocket-protocol');
  const url = new URL(request.url);
  url.searchParams.delete('token');
  return stub.fetch(new Request(url.toString(), { method: 'GET', headers }));
}

/** The document API: `/api/<projectId>/rooms...`, with one of the project's API keys. */
async function documentApi(request: Request, env: CollabEnv, projectId: string, rest: string, query: URLSearchParams): Promise<Response> {
  try {
    const project = await loadProject(env, projectId);
    if (!project) throw new ApiError(404, 'no such project');
    const auth = request.headers.get('authorization') ?? '';
    const given = auth.replace(/^Bearer\s+/i, '');
    if (!given || !(project.apiKeys ?? []).some((key) => sameSecret(given, key))) {
      return new Response(JSON.stringify({ error: 'a valid API key is needed: Authorization: Bearer <key>' }), {
        status: 401,
        headers: { 'content-type': 'application/json', 'www-authenticate': 'Bearer' }
      });
    }
    if (project.disabled) throw new ApiError(403, 'project is disabled');
    const route = routeApi(request.method, rest, query);
    if (!route) throw new ApiError(404, 'no such endpoint');
    if (route.kind === 'list') {
      // Rooms are listed from the index each room writes when it is first saved (KV: may lag by up to a minute).
      const prefix = ROOM_INDEX(projectId, route.prefix);
      const page = await env.PROJECTS.list({ prefix, limit: route.limit, ...(route.after && { cursor: route.after }) });
      const rooms = page.keys.map((key) => key.name.slice(ROOM_INDEX(projectId, '').length));
      return json({ rooms, ...(!page.list_complete && page.cursor && { next: page.cursor }) });
    }
    const limit = project.limits?.maxMessageBytes ?? 10 * 1024 * 1024;
    const body = route.kind === 'put' || route.kind === 'suggest' ? await request.text() : '';
    if (body.length > limit) throw new ApiError(413, 'the body is too large');
    if (body) readBody(body); // fails here, before the room is woken, when it is not JSON
    const stub = env.ROOMS.get(env.ROOMS.idFromName(`${projectId}/${route.room}`));
    const response = await stub.fetch(
      new Request('https://room/_api', {
        method: 'POST',
        headers: {
          [API_HEADER]: route.kind,
          [ROOM_HEADER]: encodeURIComponent(route.room),
          [LIMITS_HEADER]: JSON.stringify(project.limits ?? {}),
          [HOOKS_HEADER]: JSON.stringify(project.webhooks ?? []),
          'x-editora-project': projectId
        },
        body: body || '{}'
      })
    );
    if (request.method === 'HEAD') return new Response(null, { status: response.status, headers: response.headers });
    return response;
  } catch (error) {
    const failure = apiErrorAnswer(error);
    return json(failure.body, failure.status);
  }
}

const worker = {
  async fetch(request: Request, env: CollabEnv): Promise<Response> {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    if (url.pathname === '/health') return new Response('ok');
    if (parts[0] === 'admin') return admin(request, env, parts.slice(1).map(decodeURIComponent));
    if (parts[0] === 'api' && parts.length >= 3) {
      // The rest of the path as sent: a room name's encoded slashes stay encoded.
      const rest = url.pathname.split('/').slice(3).join('/');
      return documentApi(request, env, parts[1], rest, url.searchParams);
    }
    if (parts[0] === 'v1' && parts.length >= 3) {
      let room: string;
      try {
        room = parts.slice(2).map(decodeURIComponent).join('/');
      } catch {
        return new Response('Bad room name', { status: 400 });
      }
      return connect(request, env, parts[1], room);
    }
    return new Response('Not found', { status: 404 });
  }
};

export default worker;

/**
 * A room's document in Durable Object storage, in chunks (a stored value is limited in size). Each save writes a
 * new generation of chunks and then the record pointing at it, so a save cut off half-way leaves the previous one
 * whole; the old generation is removed after. Each change is also kept on its own as it is accepted (`c:` keys),
 * until the next save holds it, so an object that is reset (a deploy, an eviction) loses none.
 */
export function durableStorage(storage: DurableObjectStorage): RoomStorage {
  type Meta = { generation: number; chunks: number; owners?: PersistedRoom['owners'] };
  const key = (generation: number, index: number) => `g${generation}:${index}`;
  const changeKey = (seq: number, index: number) => `c:${String(seq).padStart(12, '0')}:${index}`;
  /** Changes kept: their number, and how many chunks each has. */
  const kept = new Map<number, number>();
  let lastChange = 0;
  const readChanges = async (): Promise<PersistedRoom[]> => {
    const chunks = await storage.list<Uint8Array>({ prefix: 'c:' });
    const bySeq = new Map<number, Uint8Array[]>();
    for (const [name, value] of chunks) {
      const [, seq, index] = name.split(':');
      const list = bySeq.get(Number(seq)) ?? [];
      list[Number(index)] = new Uint8Array(value);
      bySeq.set(Number(seq), list);
    }
    const out: PersistedRoom[] = [];
    for (const [seq, parts] of [...bySeq].sort((a, b) => a[0] - b[0])) {
      kept.set(seq, parts.length);
      lastChange = Math.max(lastChange, seq);
      // A change whose chunks did not all land was never acknowledged.
      if (parts.some((part) => !part)) continue;
      try {
        out.push(unpackRoom(join(parts)));
      } catch {
        // Likewise cut short.
      }
    }
    return out;
  };
  return {
    async load() {
      const changes = await readChanges();
      const stored = await loadStored();
      if (!changes.length) return stored;
      return mergeRooms(stored ? [stored, ...changes] : changes);
    },
    async append(_room, change) {
      const seq = ++lastChange;
      const packed = packRoom(change);
      const entries: Record<string, Uint8Array> = {};
      let count = 0;
      for (let offset = 0; offset < packed.byteLength || count === 0; offset += CHUNK_BYTES)
        entries[changeKey(seq, count++)] = packed.slice(offset, offset + CHUNK_BYTES);
      kept.set(seq, count);
      const names = Object.keys(entries);
      for (let i = 0; i < names.length; i += 128)
        await storage.put(Object.fromEntries(names.slice(i, i + 128).map((name) => [name, entries[name]])));
    },
    async store(_room, state) {
      // Changes appended so far are in `state`: drop them once it is saved.
      const upTo = lastChange;
      await storeWhole(state);
      const done: string[] = [];
      for (const [seq, count] of kept) {
        if (seq > upTo) continue;
        for (let i = 0; i < count; i++) done.push(changeKey(seq, i));
        kept.delete(seq);
      }
      for (let i = 0; i < done.length; i += 128) await storage.delete(done.slice(i, i + 128));
    }
  };

  async function loadStored(): Promise<PersistedRoom | null> {
    const meta = await storage.get<Meta>('meta');
    if (!meta) return null;
    const keys = Array.from({ length: meta.chunks }, (_, i) => key(meta.generation, i));
    const parts: Uint8Array[] = [];
    for (let i = 0; i < keys.length; i += 128) {
      const found = await storage.get<Uint8Array>(keys.slice(i, i + 128));
      for (const name of keys.slice(i, i + 128)) {
        const part = found.get(name);
        if (!part) throw new Error(`room storage is missing ${name}`);
        parts.push(new Uint8Array(part));
      }
    }
    const update = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
    let offset = 0;
    for (const part of parts) {
      update.set(part, offset);
      offset += part.byteLength;
    }
    return { update, owners: meta.owners ?? [] };
  }

  async function storeWhole(state: PersistedRoom): Promise<void> {
    const previous = await storage.get<Meta>('meta');
    const generation = (previous?.generation ?? 0) + 1;
    const entries: Array<[string, Uint8Array]> = [];
    for (let offset = 0, i = 0; offset < state.update.byteLength || i === 0; offset += CHUNK_BYTES, i++) {
      entries.push([key(generation, i), state.update.slice(offset, offset + CHUNK_BYTES)]);
    }
    for (let i = 0; i < entries.length; i += 128) await storage.put(Object.fromEntries(entries.slice(i, i + 128)));
    await storage.put({
      meta: {
        generation,
        chunks: entries.length,
        owners: state.owners ?? []
      } satisfies Meta
    });
    if (previous) {
      const old = Array.from({ length: previous.chunks }, (_, i) => key(previous.generation, i));
      for (let i = 0; i < old.length; i += 128) await storage.delete(old.slice(i, i + 128));
    }
  }
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

/** One room. Durable Object class: bind it as `ROOMS` with class name `CollabRoom`. */
export class CollabRoom {
  private room: Room | null = null;
  private hooks: WebhookSender | null = null;
  private hooksConfig = '[]';
  /** Whether this object has put its room in the list index since it woke. */
  private indexed = false;

  constructor(private readonly state: DurableObjectState, private readonly env: CollabEnv) {}

  /** Takes the project's webhooks from the Worker's request (they change rarely; each request carries them). */
  private useHooks(request: Request): void {
    const config = request.headers.get(HOOKS_HEADER) ?? '[]';
    if (config === this.hooksConfig) return;
    let hooks: Webhook[] = [];
    try {
      hooks = JSON.parse(config) as Webhook[];
      checkWebhooks(hooks);
    } catch {
      hooks = [];
    }
    this.hooksConfig = config;
    void this.hooks?.close(0);
    this.hooks = hooks.length ? new WebhookSender(hooks, {}, (promise) => this.state.waitUntil?.(promise)) : null;
  }

  private open(name: string, limits: ProjectLimits, projectId: string | null): Room {
    if (!this.room) {
      const stored = durableStorage(this.state.storage);
      // The room goes in the list index once something of it is kept. Best effort: a name too long for a KV key is
      // left out of the list, and the room is kept all the same.
      const index = async (room: string) => {
        if (this.indexed || !projectId || !this.env.PROJECTS) return;
        this.indexed = true;
        await this.env.PROJECTS.put(ROOM_INDEX(projectId, room), '1').catch(() => (this.indexed = false));
      };
      const storage: RoomStorage = {
        ...stored,
        append: async (room, change) => {
          await stored.append!(room, change);
          await index(room);
        },
        store: async (room, state) => {
          const merged = await stored.store(room, state);
          await index(room);
          return merged;
        }
      };
      const user = (claims: CollabClaims) => ({ id: claims.sub, name: claims.name, role: claims.role });
      const room: Room = new Room(name, {
        storage,
        limits,
        onLoadFailed: () => {
          if (this.room === room) this.room = null;
        },
        onChanged: (room, claims) => this.hooks?.changedBy(room, user(claims)),
        onSaved: (room) => this.hooks?.send('document.saved', room),
        onRefused: (room, claims, reason) => this.hooks?.send('change.refused', room, { users: [user(claims)], reason })
      });
      this.room = room;
    }
    return this.room;
  }

  private async api(request: Request, name: string): Promise<Response> {
    const kind = request.headers.get(API_HEADER);
    const projectId = request.headers.get('x-editora-project');
    let limits: ProjectLimits = {};
    try {
      limits = JSON.parse(request.headers.get(LIMITS_HEADER) ?? '{}');
    } catch {
      limits = {};
    }
    try {
      if (kind === 'delete') {
        const room = this.room;
        this.room = null;
        if (room) await room.close(CLOSE.FORBIDDEN_ROOM, 'the document was deleted', { save: false });
        await this.state.storage.deleteAll();
        if (projectId) await this.env.PROJECTS.delete(ROOM_INDEX(projectId, name));
        this.indexed = false;
        return new Response(null, { status: 204 });
      }
      if (kind !== 'get' && kind !== 'put' && kind !== 'suggest') throw new ApiError(404, 'no such endpoint');
      const body = kind === 'get' ? null : readBody(await request.text());
      const room = this.open(name, limits, projectId);
      const result = await answerRoomRequest(room, kind, body);
      // A room nobody is in is saved at once.
      if (kind !== 'get' && room.size === 0) await room.flush();
      return json(result.body, result.status);
    } catch (error) {
      const failure = apiErrorAnswer(error);
      return json(failure.body, failure.status);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const name = decodeURIComponent(request.headers.get(ROOM_HEADER) ?? '');
    if (url.pathname === '/_stats') {
      return json({ room: name, open: !!this.room, connections: this.room?.size ?? 0 });
    }
    this.useHooks(request);
    if (url.pathname === '/_api') return this.api(request, name);
    const rawClaims = request.headers.get(CLAIMS_HEADER);
    if (!rawClaims || request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Forbidden', { status: 403 });
    const claims = JSON.parse(rawClaims) as CollabClaims;
    let limits: ProjectLimits = {};
    try {
      limits = JSON.parse(request.headers.get(LIMITS_HEADER) ?? '{}');
    } catch {
      limits = {};
    }
    const room = this.open(name, limits, url.pathname.split('/').filter(Boolean)[1] ?? null);

    const pair = new WebSocketPair();
    const socket = pair[1];
    socket.accept();
    const connection: Connection = {
      send(data) {
        if (socket.readyState === 1) socket.send(data);
      },
      close(code, reason) {
        try {
          socket.close(code, reason);
        } catch {
          // Already closed.
        }
      }
    };
    const expiry = setTimeout(() => connection.close(CLOSE.UNAUTHORIZED, 'Token expired'), Math.max(0, Math.min(claims.exp * 1000 - Date.now(), 2 ** 31 - 1)));
    // Newer runtimes hand binary messages over as Blobs unless asked for ArrayBuffers; both are read here, one
    // message after another so they reach the room in the order they came.
    socket.binaryType = 'arraybuffer';
    let inbox: Promise<unknown> = Promise.resolve();
    socket.addEventListener('message', (event) => {
      const data = event.data;
      if (typeof data === 'string') return;
      // Copied now: the room reads the message later (after the document has loaded).
      const bytes: Promise<Uint8Array> =
        data instanceof ArrayBuffer
          ? Promise.resolve(new Uint8Array(data.slice(0)))
          : ArrayBuffer.isView(data)
            ? Promise.resolve(new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)))
            : data.arrayBuffer().then((buffer) => new Uint8Array(buffer));
      inbox = inbox
        .then(() => bytes)
        .then((message) => room.receive(connection, message))
        .catch(() => connection.close(1011, 'server error'));
    });
    const gone = () => {
      clearTimeout(expiry);
      const was = room.size;
      room.disconnect(connection);
      if (was > 0 && room.size === 0) {
        this.hooks?.flushChanged(name);
        this.hooks?.send('room.empty', name);
      }
    };
    socket.addEventListener('close', gone);
    socket.addEventListener('error', gone);
    // The room closes the connection itself when the document cannot be loaded.
    void room.connect(connection, claims).catch((error) => console.error(`${name}: ${String(error)}`));
    return new Response(null, { status: 101, webSocket: pair[0], headers: protocolHeaders(request.headers.get('sec-websocket-protocol') === TOKEN_PROTOCOL ? TOKEN_PROTOCOL : null) } as ResponseInit);
  }
}
