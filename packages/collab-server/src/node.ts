/**
 * The sync server for Node: a WebSocket server (on `ws`) that signs people in with your tokens and keeps each
 * room's document in memory while anyone is connected, saving it to the storage you give it.
 *
 *   import { createCollabServer, fileStorage } from '@editora/collab-server/node';
 *   const server = createCollabServer({ secret: process.env.EDITORA_COLLAB_SECRET, storage: fileStorage('./data') });
 *   await server.listen(1234);
 *
 * Clients connect to `ws(s)://host:port/<room>?token=<token>`, which is what the collaboration plugin's
 * `websocketUrl` + `roomName` + `token` options produce.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { promises as fs } from 'node:fs';
import type { FileHandle } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { CLOSE, pageOfNames, Room, type Connection, type PersistedRoom, type RoomOptions, type RoomStorage } from './room';
import { mergeRooms, packRoom, serially, unpackRoom } from './storage';
import {
  answerRoomRequest,
  ApiError,
  apiErrorAnswer,
  DEFAULT_API_AUTHOR,
  readBody,
  readRoom,
  routeApi,
  setRoom,
  suggestRoom,
  type ApiAuthor,
  type ChangeOptions,
  type ChangeResult,
  type ListResult,
  type StoredDocument
} from './api';
import { WebhookSender, type Webhook, type WebhookOptions } from './webhooks';
import { roomAllowed, TOKEN_PROTOCOL, tokenFromHandshake, TokenError, verifyToken, type CollabClaims, type CollabRole } from './token';

export interface CollabServerOptions extends RoomOptions {
  /**
   * The secret your backend signs tokens with (32+ characters). A list while you rotate: the new secret and the
   * old one. Required unless you pass `authenticate`.
   */
  secret?: string | string[];
  /** Your own sign-in check instead of `secret`: return the user's claims for this token, or throw. */
  authenticate?: (token: string, room: string, request: IncomingMessage) => Promise<CollabClaims> | CollabClaims;
  /** Where documents are kept. Default: memory only (lost on restart). */
  storage?: RoomStorage | null;
  /** Origins allowed to connect (the browser's `Origin` header), e.g. `['https://app.example.com']`. Default: any. */
  allowedOrigins?: string[];
  /** URL path the rooms are under, e.g. `/collab`. Default `/`. */
  path?: string;
  /** An HTTP server to attach to instead of creating one. */
  server?: Server;
  /** How long an empty room stays in memory after its last connection, in ms. Default 30000. */
  idleTimeout?: number;
  /** Writes a line for each connection, refusal and error. Default: none. */
  log?: (message: string) => void;
  /**
   * Serves Prometheus metrics at `GET <path>metrics` (on the server this creates; with `server`, read `stats()`).
   * `true` serves them to anyone who can reach the port; `{ token }` only with `Authorization: Bearer <token>`.
   * Default off.
   */
  metrics?: boolean | { token: string };
  /**
   * Turns on the document API at `<path>api/` (see the README) for requests with `Authorization: Bearer <key>`.
   * A list while you rotate. 32+ characters, and never one of the token secrets. Default: off (the same calls are
   * on `server.documents` in code either way).
   */
  apiKey?: string | string[];
  /** Where to POST events about rooms (signed; see `verifyWebhook`). */
  webhooks?: Webhook[];
  /** How webhooks are sent: how often `document.changed` may repeat, retries, queue size, errors. */
  webhookOptions?: WebhookOptions;
}

/** Reading and changing documents from your backend, without joining as a client. */
export interface CollabDocuments {
  /** The document in `room`, or null when there is none. */
  get(room: string): Promise<StoredDocument | null>;
  /** Replaces the content with `html`, as one change everyone connected sees arrive. */
  set(room: string, html: string, options?: ChangeOptions & { author?: ApiAuthor }): Promise<ChangeResult>;
  /** Suggests changing the content to `html`, as tracked changes in `author`'s name for an editor to accept. */
  suggest(room: string, html: string, author: ApiAuthor, options?: ChangeOptions): Promise<ChangeResult>;
  /** Removes the document: its connections are closed (code 4403) and it is deleted from storage. */
  delete(room: string): Promise<void>;
  /** The rooms stored, by name, a page at a time (needs storage that can list: all the built-in ones). */
  list(options?: { prefix?: string; after?: string; limit?: number }): Promise<ListResult>;
}

/** What the server is doing, for monitoring. Counts are since the server started. */
export interface CollabServerStats {
  uptimeSeconds: number;
  /** Rooms in memory now. */
  rooms: number;
  /** Open connections now, by role. */
  connections: Record<CollabRole, number>;
  /** Connections signed in. */
  connectionsTotal: number;
  /** Connections refused at sign-in (bad, expired or wrong-room token). */
  signInsRefused: number;
  /** Messages received from signed-in connections. */
  messages: number;
  /** Changes refused (a viewer's edit, a reviewer's direct edit...). */
  changesRefused: number;
  /** Documents saved, saves that failed, and the time spent saving. */
  saves: number;
  saveErrors: number;
  saveSeconds: number;
  /** Changes checked against the sender's role, the time spent checking, and the longest check in the last 10 s. */
  checks: number;
  checkSeconds: number;
  checkMaxSeconds: number;
  /** The process: memory, CPU time, and how late the event loop ran in the last 10 s (a busy server answers late). */
  process: { rssBytes: number; heapUsedBytes: number; cpuSeconds: number; eventLoopDelayP99Seconds: number; eventLoopDelayMaxSeconds: number };
}

export interface CollabServer {
  /** The HTTP server (also answers `GET <path>health`). */
  readonly httpServer: Server;
  /** Rooms in memory now, by name. */
  readonly rooms: ReadonlyMap<string, Room>;
  /** Starts listening; resolves with the port. */
  listen(port?: number, host?: string): Promise<number>;
  /** Closes every connection, saves every room and stops listening. */
  close(): Promise<void>;
  /** Counts for monitoring (also served as Prometheus metrics with the `metrics` option). */
  stats(): CollabServerStats;
  /** Reading and changing documents from your backend. */
  readonly documents: CollabDocuments;
  /**
   * Answers the server's HTTP routes (health, metrics, the document API) for a request on your own server (with the
   * `server` option, or from Express and the like): returns false when the request is not one of them.
   */
  handleRequest(request: IncomingMessage, response: ServerResponse): boolean;
}

/** Stats in the Prometheus text format. */
export function prometheusMetrics(stats: CollabServerStats): string {
  const lines: string[] = [];
  const metric = (name: string, type: 'gauge' | 'counter', help: string, values: Array<[string, number]>) => {
    lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`);
    for (const [labels, value] of values) lines.push(`${name}${labels} ${value}`);
  };
  metric('editora_collab_uptime_seconds', 'gauge', 'Seconds since the server started.', [['', Math.round(stats.uptimeSeconds)]]);
  metric('editora_collab_rooms', 'gauge', 'Rooms in memory.', [['', stats.rooms]]);
  metric('editora_collab_connections', 'gauge', 'Open connections, by role.',
    (Object.entries(stats.connections) as Array<[string, number]>).map(([role, count]) => [`{role="${role}"}`, count]));
  metric('editora_collab_connections_total', 'counter', 'Connections signed in.', [['', stats.connectionsTotal]]);
  metric('editora_collab_signins_refused_total', 'counter', 'Connections refused at sign-in.', [['', stats.signInsRefused]]);
  metric('editora_collab_messages_total', 'counter', 'Messages received.', [['', stats.messages]]);
  metric('editora_collab_changes_refused_total', 'counter', 'Changes refused for the sender\'s role.', [['', stats.changesRefused]]);
  metric('editora_collab_saves_total', 'counter', 'Documents saved.', [['', stats.saves]]);
  metric('editora_collab_save_errors_total', 'counter', 'Saves that failed.', [['', stats.saveErrors]]);
  metric('editora_collab_save_seconds_total', 'counter', 'Time spent saving.', [['', Number(stats.saveSeconds.toFixed(3))]]);
  metric('editora_collab_checks_total', 'counter', "Changes checked against the sender's role.", [['', stats.checks]]);
  metric('editora_collab_check_seconds_total', 'counter', 'Time spent checking changes.', [['', Number(stats.checkSeconds.toFixed(3))]]);
  metric('editora_collab_check_max_seconds', 'gauge', 'Longest check in the last 10 seconds.', [['', Number(stats.checkMaxSeconds.toFixed(4))]]);
  metric('editora_collab_process_resident_memory_bytes', 'gauge', 'Resident memory.', [['', stats.process.rssBytes]]);
  metric('editora_collab_process_heap_used_bytes', 'gauge', 'JavaScript heap in use.', [['', stats.process.heapUsedBytes]]);
  metric('editora_collab_process_cpu_seconds_total', 'counter', 'CPU time used.', [['', Number(stats.process.cpuSeconds.toFixed(3))]]);
  metric('editora_collab_event_loop_delay_p99_seconds', 'gauge', 'How late the event loop ran, 99th percentile over the last 10 seconds.', [['', Number(stats.process.eventLoopDelayP99Seconds.toFixed(4))]]);
  metric('editora_collab_event_loop_delay_max_seconds', 'gauge', 'How late the event loop ran at most in the last 10 seconds.', [['', Number(stats.process.eventLoopDelayMaxSeconds.toFixed(4))]]);
  return `${lines.join('\n')}\n`;
}

const MAX_ROOM_NAME = 512;

/** Compares two strings in time that does not depend on where they differ. */
function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Keeps each room in files in `dir`: the document, who wrote under which client id, and the changes made since the
 * document was last written (appended one by one, so a server process that dies loses none of them).
 */
export function fileStorage(dir: string): RoomStorage {
  const base = (room: string) => join(dir, Buffer.from(room, 'utf8').toString('base64url'));
  let made: Promise<unknown> | null = null;
  const ready = () => (made ??= fs.mkdir(dir, { recursive: true }));
  // Changes go to `<room>.changes.<n>`. A save moves the room on to the next n, writes the document, then removes
  // the earlier files: appends never wait for a save, and a save holds every change appended before it began.
  const files = new Map<string, { n: number; handle: Promise<FileHandle> | null }>();
  // One room's appends, and the moment a save moves it on, run in turn.
  const inTurn = serially();
  const changeFiles = async (room: string): Promise<Array<{ path: string; n: number }>> => {
    const prefix = `${basename(base(room))}.changes.`;
    let names: string[];
    try {
      names = await fs.readdir(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    return names
      .filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
      .map((name) => ({ path: join(dir, name), n: Number(name.slice(prefix.length)) }))
      .sort((x, y) => x.n - y.n);
  };
  const readChanges = async (path: string): Promise<PersistedRoom[]> => {
    const bytes = await fs.readFile(path);
    const changes: PersistedRoom[] = [];
    // Each change: its length (4 bytes), then the change packed as a stored room. A change cut short by a crash
    // mid-write was never acknowledged, and is left out.
    for (let at = 0; at + 4 <= bytes.length; ) {
      const length = bytes.readUInt32BE(at);
      if (at + 4 + length > bytes.length) break;
      try {
        changes.push(unpackRoom(new Uint8Array(bytes.buffer, bytes.byteOffset + at + 4, length)));
      } catch {
        break;
      }
      at += 4 + length;
    }
    return changes;
  };
  const closeFile = async (room: string) => {
    const file = files.get(room);
    const handle = file?.handle;
    if (file) file.handle = null;
    if (handle) await (await handle).close().catch(() => {});
  };
  return {
    async load(room) {
      let stored: PersistedRoom | null = null;
      try {
        const update = await fs.readFile(`${base(room)}.ydoc`);
        let owners: PersistedRoom['owners'] = [];
        try {
          owners = JSON.parse(await fs.readFile(`${base(room)}.owners.json`, 'utf8'));
        } catch {
          owners = [];
        }
        stored = { update: new Uint8Array(update), owners };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      const found = await changeFiles(room);
      await closeFile(room);
      files.set(room, { n: (found.at(-1)?.n ?? 0) + 1, handle: null });
      const changes = (await Promise.all(found.map((file) => readChanges(file.path)))).flat();
      if (!changes.length) return stored;
      return mergeRooms(stored ? [stored, ...changes] : changes);
    },
    append: (room, change) =>
      inTurn(room, async () => {
        await ready();
        let file = files.get(room);
        if (!file) files.set(room, (file = { n: ((await changeFiles(room)).at(-1)?.n ?? 0) + 1, handle: null }));
        file.handle ??= fs.open(`${base(room)}.changes.${file.n}`, 'a');
        const packed = packRoom(change);
        const record = Buffer.alloc(4 + packed.length);
        record.writeUInt32BE(packed.length, 0);
        record.set(packed, 4);
        await (await file.handle).write(record);
      }),
    async store(room, state) {
      await ready();
      // Every change appended before now is in `state`: later ones go to a new file, kept.
      const done = await inTurn(room, async () => {
        const file = files.get(room);
        const before = await changeFiles(room);
        await closeFile(room);
        files.set(room, { n: Math.max(file?.n ?? 0, before.at(-1)?.n ?? 0) + 1, handle: null });
        return before;
      });
      // Written beside, then renamed over: a crash mid-write never leaves half a document.
      const write = async (path: string, data: string | Uint8Array) => {
        const temporary = `${path}.${process.pid}.tmp`;
        await fs.writeFile(temporary, data);
        await fs.rename(temporary, path);
      };
      await write(`${base(room)}.owners.json`, JSON.stringify(state.owners ?? []));
      await write(`${base(room)}.ydoc`, state.update);
      await Promise.all(done.map((file) => fs.rm(file.path, { force: true })));
    },
    async list(page) {
      let names: string[];
      try {
        names = await fs.readdir(dir);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
      const rooms: string[] = [];
      for (const name of names) {
        const match = /^([A-Za-z0-9_-]+)\.(?:ydoc|changes\.\d+)$/.exec(name);
        if (match) rooms.push(Buffer.from(match[1], 'base64url').toString('utf8'));
      }
      return pageOfNames(rooms, page);
    },
    delete: (room) =>
      inTurn(room, async () => {
        await closeFile(room);
        files.delete(room);
        const paths = [`${base(room)}.ydoc`, `${base(room)}.owners.json`, ...(await changeFiles(room)).map((file) => file.path)];
        await Promise.all(paths.map((path) => fs.rm(path, { force: true })));
      })
  };
}

function wrap(socket: WebSocket): Connection {
  return {
    send(data) {
      if (socket.readyState === socket.OPEN) socket.send(data);
    },
    close(code, reason) {
      if (socket.readyState === socket.OPEN || socket.readyState === socket.CONNECTING) socket.close(code, reason);
    }
  };
}

export function createCollabServer(options: CollabServerOptions): CollabServer {
  if (!options.authenticate && !options.secret) throw new Error('createCollabServer needs `secret` or `authenticate`');
  const secrets = options.secret ? (Array.isArray(options.secret) ? options.secret : [options.secret]) : [];
  if (secrets.some((secret) => typeof secret !== 'string' || secret.length < 32)) {
    throw new Error('The signing secret must be at least 32 characters');
  }
  const prefix = `/${(options.path ?? '/').replace(/^\/+|\/+$/g, '')}`.replace(/\/$/, '') + '/';
  const log = options.log ?? (() => {});
  const rooms = new Map<string, Room>();
  const idle = new Map<string, ReturnType<typeof setTimeout>>();
  const ownServer = !options.server;
  const started = Date.now();
  const counts = { connectionsTotal: 0, signInsRefused: 0, messages: 0, changesRefused: 0, saves: 0, saveErrors: 0, saveSeconds: 0, checks: 0, checkSeconds: 0 };
  const open: Record<CollabRole, number> = { editor: 0, reviewer: 0, viewer: 0 };
  // Measured in 10-second windows: the last whole window is reported.
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  loopDelay.enable();
  let checkMax = 0;
  let recent = { loopP99: 0, loopMax: 0, checkMax: 0 };
  const windowTimer = setInterval(() => {
    // The figures include the 10 ms sampling interval itself: what is left is how late the loop ran.
    const late = (ns: number) => (Number.isFinite(ns) ? Math.max(0, ns / 1e9 - 0.01) : 0);
    recent = { loopP99: late(loopDelay.percentile(99)), loopMax: late(loopDelay.max), checkMax };
    loopDelay.reset();
    checkMax = 0;
  }, 10_000);
  windowTimer.unref();
  const stats = (): CollabServerStats => {
    const memory = process.memoryUsage();
    const cpu = process.cpuUsage();
    return {
      uptimeSeconds: (Date.now() - started) / 1000,
      rooms: rooms.size,
      connections: { ...open },
      ...counts,
      checkMaxSeconds: recent.checkMax,
      process: {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        cpuSeconds: (cpu.user + cpu.system) / 1e6,
        eventLoopDelayP99Seconds: recent.loopP99,
        eventLoopDelayMaxSeconds: recent.loopMax
      }
    };
  };
  const metricsToken = typeof options.metrics === 'object' ? options.metrics.token : null;
  // Saves are counted and timed on the way through.
  const given = options.storage ?? null;
  const storage: RoomStorage | null = given
    ? {
        load: (room) => given.load(room),
        ...(given.append && { append: (room: string, change: PersistedRoom) => given.append!(room, change) }),
        ...(given.poll && { poll: (names: string[]) => given.poll!(names) }),
        ...(given.list && { list: (page: Parameters<NonNullable<RoomStorage['list']>>[0]) => given.list!(page) }),
        ...(given.delete && { delete: (room: string) => given.delete!(room) }),
        async store(room, state) {
          const begun = performance.now();
          try {
            const merged = await given.store(room, state);
            counts.saves++;
            return merged;
          } catch (error) {
            counts.saveErrors++;
            throw error;
          } finally {
            counts.saveSeconds += (performance.now() - begun) / 1000;
          }
        }
      }
    : null;
  // Rooms open on more than one server stay in step through the storage: read what the others kept, about once a
  // second, and whenever a change seems to relay something this server lacks (see Room's catchUp).
  let polling: Promise<void> | null = null;
  const catchUp = (): Promise<void> =>
    (polling ??= (async () => {
      try {
        for (const { room, change } of await storage!.poll!(Array.from(rooms.keys()))) rooms.get(room)?.absorb(change);
      } catch (error) {
        log(`reading other servers' changes failed: ${String(error)}`);
      } finally {
        polling = null;
      }
    })());
  const pollTimer = storage?.poll ? setInterval(() => void catchUp(), 1000) : null;
  pollTimer?.unref();
  const apiKeys = options.apiKey ? (Array.isArray(options.apiKey) ? options.apiKey : [options.apiKey]) : [];
  if (apiKeys.some((key) => typeof key !== 'string' || key.length < 32)) throw new Error('An API key must be at least 32 characters');
  if (apiKeys.some((key) => secrets.includes(key))) throw new Error('An API key must not be one of the token secrets');
  const webhooks = new WebhookSender(options.webhooks ?? [], {
    ...options.webhookOptions,
    onError: (event, url, error) => {
      log(`webhook ${event.type} for ${event.room} to ${url} failed: ${String(error)}`);
      options.webhookOptions?.onError?.(event, url, error);
    }
  });
  const maxBody = options.limits?.maxMessageBytes ?? 10 * 1024 * 1024;
  const answer = (response: ServerResponse, status: number, body: unknown) => {
    if (status === 204) {
      response.writeHead(204).end();
      return;
    }
    response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(body));
  };
  const readText = (request: IncomingMessage): Promise<string> =>
    new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      request.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBody) {
          reject(new ApiError(413, 'the body is too large'));
          request.destroy();
          return;
        }
        chunks.push(chunk);
      });
      request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      request.on('error', reject);
    });
  const serveApi = async (request: IncomingMessage, response: ServerResponse, rest: string, query: URLSearchParams) => {
    try {
      const given = (request.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (!given || !apiKeys.some((key) => sameText(given, key))) {
        response.setHeader('www-authenticate', 'Bearer');
        throw new ApiError(401, 'a valid API key is needed: Authorization: Bearer <key>');
      }
      const route = routeApi(request.method ?? 'GET', rest, query);
      if (!route) throw new ApiError(404, 'no such endpoint');
      if (route.kind === 'list') return answer(response, 200, await documents.list(route));
      if (route.kind === 'delete') {
        await documents.delete(route.room);
        return answer(response, 204, null);
      }
      const body = route.kind === 'get' ? null : readBody(await readText(request));
      const result = await withRoom(route.room, (room) => answerRoomRequest(room, route.kind as 'get' | 'put' | 'suggest', body));
      answer(response, result.status, request.method === 'HEAD' ? undefined : result.body);
    } catch (error) {
      const failure = apiErrorAnswer(error);
      if (failure.status === 500) log(`document API ${request.method} ${rest} failed: ${String(error)}`);
      answer(response, failure.status, failure.body);
    }
  };
  const handleRequest = (request: IncomingMessage, response: ServerResponse): boolean => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (request.method === 'GET' && url.pathname === `${prefix}health`) {
      response.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
      return true;
    }
    if (request.method === 'GET' && url.pathname === `${prefix}metrics` && options.metrics) {
      const given = (request.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      if (metricsToken && !sameText(given, metricsToken)) {
        response.writeHead(401, { 'content-type': 'text/plain', 'www-authenticate': 'Bearer' }).end('Unauthorized');
        return true;
      }
      response.writeHead(200, { 'content-type': 'text/plain; version=0.0.4' }).end(prometheusMetrics(stats()));
      return true;
    }
    if (apiKeys.length && url.pathname.startsWith(`${prefix}api/`)) {
      void serveApi(request, response, url.pathname.slice(`${prefix}api/`.length), url.searchParams);
      return true;
    }
    return false;
  };
  const httpServer =
    options.server ??
    createServer((request, response) => {
      if (handleRequest(request, response)) return;
      response.writeHead(426, { 'content-type': 'text/plain' }).end('This is a WebSocket endpoint.');
    });
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: options.limits?.maxMessageBytes ?? 10 * 1024 * 1024,
    // A client that sent its token in the handshake is answered with the protocol it asked for (and never with
    // the one carrying the token).
    handleProtocols: (protocols) => (protocols.has(TOKEN_PROTOCOL) ? TOKEN_PROTOCOL : false)
  });

  const roomFor = (name: string): Room => {
    const timer = idle.get(name);
    if (timer) {
      clearTimeout(timer);
      idle.delete(name);
    }
    let room = rooms.get(name);
    if (!room) {
      room = new Room(name, {
        ...options,
        storage,
        catchUp: storage?.poll ? catchUp : undefined,
        onRefused: (roomName, claims, reason) => {
          counts.changesRefused++;
          log(`refused ${claims.role} ${claims.sub} in ${roomName}: ${reason}`);
          webhooks.send('change.refused', roomName, { users: [{ id: claims.sub, name: claims.name, role: claims.role }], reason });
          options.onRefused?.(roomName, claims, reason);
        },
        onChanged: (roomName, claims) => {
          webhooks.changedBy(roomName, { id: claims.sub, name: claims.name, role: claims.role });
          options.onChanged?.(roomName, claims);
        },
        onSaved: (roomName) => {
          webhooks.send('document.saved', roomName);
          options.onSaved?.(roomName);
        },
        onChecked: (roomName, claims, seconds) => {
          counts.checks++;
          counts.checkSeconds += seconds;
          if (seconds > checkMax) checkMax = seconds;
          options.onChecked?.(roomName, claims, seconds);
        },
        onLoadFailed: () => {
          if (rooms.get(name) === room) rooms.delete(name);
        },
        onStoreError: (roomName, error) => {
          log(`saving ${roomName} failed: ${String(error)}`);
          options.onStoreError?.(roomName, error);
        }
      });
      rooms.set(name, room);
    }
    return room;
  };

  /**
   * Runs `task` on the room, loading it if it is not open here. A room nobody is in is saved at once afterwards
   * (and closed after `idleTimeout` as usual).
   */
  const withRoom = async <T>(name: string, task: (room: Room) => Promise<T>): Promise<T> => {
    const room = roomFor(name);
    api.add(room);
    try {
      return await task(room);
    } finally {
      api.delete(room);
      if (room.size === 0 && rooms.get(name) === room) {
        await room.flush();
        releaseIfEmpty(name, room);
      }
    }
  };
  // Rooms an API call is using, so they are not closed under it.
  const api = new Set<Room>();
  const documents: CollabDocuments = {
    get: (room) => withRoom(room, readRoom),
    set: (room, html, change = {}) => withRoom(room, (open) => setRoom(open, html, change.author ?? DEFAULT_API_AUTHOR, change)),
    suggest: (room, html, author, change = {}) => withRoom(room, (open) => suggestRoom(open, html, author, change)),
    async delete(name) {
      if (!storage?.delete && options.storage) throw new ApiError(501, 'this storage cannot delete documents');
      const timer = idle.get(name);
      if (timer) clearTimeout(timer);
      idle.delete(name);
      const room = rooms.get(name);
      rooms.delete(name);
      // Closed without saving what it holds: the document goes.
      if (room) await room.close(CLOSE.FORBIDDEN_ROOM, 'the document was deleted', { save: false });
      await storage?.delete?.(name);
    },
    async list(page = {}) {
      const limit = page.limit ?? 100;
      const prefix = page.prefix ?? '';
      if (!storage) {
        const names = pageOfNames(rooms.keys(), { prefix, after: page.after, limit });
        return { rooms: names, ...(names.length === limit && { next: names[names.length - 1] }) };
      }
      if (!storage.list) throw new ApiError(501, 'this storage cannot list documents');
      const names = await storage.list({ prefix, ...(page.after !== undefined && { after: page.after }), limit });
      return { rooms: names, ...(names.length === limit && { next: names[names.length - 1] }) };
    }
  };

  const releaseIfEmpty = (name: string, room: Room) => {
    if (rooms.get(name) !== room || room.size > 0 || idle.has(name)) return;
    idle.set(
      name,
      setTimeout(() => {
        idle.delete(name);
        if (room.size > 0 || rooms.get(name) !== room) return;
        if (api.has(room)) return releaseIfEmpty(name, room);
        rooms.delete(name);
        void room.close();
      }, options.idleTimeout ?? 30_000)
    );
  };

  const onUpgrade = (request: IncomingMessage, socket: import('node:stream').Duplex, head: Buffer) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(prefix)) return; // Someone else's upgrade on a shared server.
    if (options.allowedOrigins && request.headers.origin && !options.allowedOrigins.includes(request.headers.origin)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => void accept(ws, request, url));
  };

  const accept = async (ws: WebSocket, request: IncomingMessage, url: URL) => {
    const connection = wrap(ws);
    // The client speaks as soon as the socket opens, while the token is still being checked: hold what it says
    // until it has a room, or its first sync request is lost and it never counts as synced.
    let deliver: ((bytes: Uint8Array) => void) | null = null;
    const early: Uint8Array[] = [];
    let gone = false;
    ws.once('close', () => (gone = true));
    ws.on('message', (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
      if (!isBinary) return;
      const buffer = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
      const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
      if (deliver) deliver(bytes);
      else if (early.length < 64) early.push(bytes);
      else connection.close(CLOSE.RATE_LIMITED, 'too many messages before sign-in');
    });
    let name: string;
    try {
      name = decodeURIComponent(url.pathname.slice(prefix.length));
    } catch {
      connection.close(CLOSE.FORBIDDEN_ROOM, 'bad room name');
      return;
    }
    if (!name || name.length > MAX_ROOM_NAME || /[\u0000-\u001f]/.test(name)) {
      connection.close(CLOSE.FORBIDDEN_ROOM, 'bad room name');
      return;
    }
    const { token } = tokenFromHandshake(url, request.headers['sec-websocket-protocol']);
    let claims: CollabClaims;
    try {
      claims = options.authenticate ? await options.authenticate(token, name, request) : await verifyToken(token, secrets);
    } catch (error) {
      counts.signInsRefused++;
      log(`sign-in refused for ${name}: ${error instanceof TokenError ? error.message : String(error)}`);
      connection.close(CLOSE.UNAUTHORIZED, error instanceof TokenError ? error.message : 'not signed in');
      return;
    }
    if (!roomAllowed(claims.room, name)) {
      counts.signInsRefused++;
      connection.close(CLOSE.FORBIDDEN_ROOM, 'token does not open this room');
      return;
    }
    if (gone) return; // left while the token was being checked
    // The token stops working when it expires: the client signs in again with a new one.
    const expiresIn = claims.exp * 1000 - Date.now();
    const expiry = setTimeout(() => connection.close(CLOSE.UNAUTHORIZED, 'Token expired'), Math.max(0, Math.min(expiresIn, 2 ** 31 - 1)));

    const room = roomFor(name);
    let alive = true;
    ws.on('pong', () => (alive = true));
    const ping = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 30_000);
    counts.connectionsTotal++;
    // A role your own `authenticate` made up is counted with nobody's.
    const counted = Object.prototype.hasOwnProperty.call(open, claims.role) ? claims.role : null;
    if (counted) open[counted]++;
    ws.on('close', () => {
      if (counted) open[counted]--;
      clearInterval(ping);
      clearTimeout(expiry);
      room.disconnect(connection);
      if (room.size === 0) webhooks.send('room.empty', name);
      releaseIfEmpty(name, room);
    });
    log(`${claims.role} ${claims.sub} joined ${name}`);
    // Room.receive waits for the room to load, so messages handed over now are handled after the connection's own
    // sync step 1 has gone out, in the order they came.
    const connected = room.connect(connection, claims);
    deliver = (bytes) => {
      counts.messages++;
      void room.receive(connection, bytes).catch((error) => log(String(error)));
    };
    early.splice(0).forEach(deliver);
    try {
      await connected;
    } catch (error) {
      log(`loading ${name} failed: ${String(error)}`);
    }
  };

  httpServer.on('upgrade', onUpgrade);

  return {
    httpServer,
    rooms,
    stats,
    documents,
    handleRequest,
    listen(port = 1234, host) {
      return new Promise((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => {
          httpServer.off('error', reject);
          const address = httpServer.address();
          resolve(typeof address === 'object' && address ? address.port : port);
        });
      });
    },
    async close() {
      clearInterval(windowTimer);
      if (pollTimer) clearInterval(pollTimer);
      loopDelay.disable();
      httpServer.off('upgrade', onUpgrade);
      idle.forEach((timer) => clearTimeout(timer));
      idle.clear();
      await Promise.all(Array.from(rooms.values()).map((room) => room.close()));
      rooms.clear();
      await webhooks.close();
      wss.close();
      if (ownServer) await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  };
}

export { memoryStorage, keyValueStorage, postgresStorage, mergeRooms } from './storage';
export { verifyWebhook, signWebhook } from './webhooks';
export type { Webhook, WebhookEvent, WebhookEventType, WebhookOptions, WebhookUser } from './webhooks';
export type { ApiAuthor, StoredDocument, ChangeResult, ChangeOptions, ListResult } from './api';
export { ChangeRefusedError, VersionConflictError } from './room';
export type { KeyValueStore, KeyValueStorageOptions, SqlQueryable, PostgresStorageOptions } from './storage';
