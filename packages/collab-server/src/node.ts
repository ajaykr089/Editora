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
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { CLOSE, Room, type Connection, type PersistedRoom, type RoomOptions, type RoomStorage } from './room';
import { roomAllowed, TOKEN_PROTOCOL, tokenFromHandshake, TokenError, verifyToken, type CollabClaims } from './token';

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
}

const MAX_ROOM_NAME = 512;

/** Keeps each room in two files in `dir`: the document and who wrote under which client id. */
export function fileStorage(dir: string): RoomStorage {
  const base = (room: string) => join(dir, Buffer.from(room, 'utf8').toString('base64url'));
  let made: Promise<unknown> | null = null;
  return {
    async load(room) {
      try {
        const update = await fs.readFile(`${base(room)}.ydoc`);
        let owners: PersistedRoom['owners'] = [];
        try {
          owners = JSON.parse(await fs.readFile(`${base(room)}.owners.json`, 'utf8'));
        } catch {
          owners = [];
        }
        return { update: new Uint8Array(update), owners };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
    async store(room, state) {
      made ??= fs.mkdir(dir, { recursive: true });
      await made;
      // Written beside, then renamed over: a crash mid-write never leaves half a document.
      const write = async (path: string, data: string | Uint8Array) => {
        const temporary = `${path}.${process.pid}.tmp`;
        await fs.writeFile(temporary, data);
        await fs.rename(temporary, path);
      };
      await write(`${base(room)}.owners.json`, JSON.stringify(state.owners ?? []));
      await write(`${base(room)}.ydoc`, state.update);
    }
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
  const httpServer =
    options.server ??
    createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      if (request.method === 'GET' && url.pathname === `${prefix}health`) {
        response.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
        return;
      }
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
        onRefused: (roomName, claims, reason) => {
          log(`refused ${claims.role} ${claims.sub} in ${roomName}: ${reason}`);
          options.onRefused?.(roomName, claims, reason);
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

  const releaseIfEmpty = (name: string, room: Room) => {
    if (room.size > 0 || idle.has(name)) return;
    idle.set(
      name,
      setTimeout(() => {
        idle.delete(name);
        if (room.size > 0 || rooms.get(name) !== room) return;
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
      log(`sign-in refused for ${name}: ${error instanceof TokenError ? error.message : String(error)}`);
      connection.close(CLOSE.UNAUTHORIZED, error instanceof TokenError ? error.message : 'not signed in');
      return;
    }
    if (!roomAllowed(claims.room, name)) {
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
    ws.on('close', () => {
      clearInterval(ping);
      clearTimeout(expiry);
      room.disconnect(connection);
      releaseIfEmpty(name, room);
    });
    log(`${claims.role} ${claims.sub} joined ${name}`);
    // Room.receive waits for the room to load, so messages handed over now are handled after the connection's own
    // sync step 1 has gone out, in the order they came.
    const connected = room.connect(connection, claims);
    deliver = (bytes) => void room.receive(connection, bytes).catch((error) => log(String(error)));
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
      httpServer.off('upgrade', onUpgrade);
      idle.forEach((timer) => clearTimeout(timer));
      idle.clear();
      await Promise.all(Array.from(rooms.values()).map((room) => room.close()));
      rooms.clear();
      wss.close();
      if (ownServer) await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
  };
}

export { memoryStorage, keyValueStorage, postgresStorage } from './storage';
export type { KeyValueStore, KeyValueStorageOptions, SqlQueryable, PostgresStorageOptions } from './storage';
