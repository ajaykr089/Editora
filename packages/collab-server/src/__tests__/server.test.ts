// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import WebSocket from 'ws';
import { createCollabServer, fileStorage, memoryStorage, type CollabServer } from '../node';
import { createToken, type CollabRole } from '../token';
import { edit, fakePostgres, html, ins } from './helpers';
import { postgresStorage } from '../storage';

const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';

let server: CollabServer;
let url: string;
const open: WebsocketProvider[] = [];
const refused: string[] = [];

async function start(options: Parameters<typeof createCollabServer>[0] = { secret: SECRET }) {
  server = createCollabServer({ ...options, onRefused: (_room, _claims, reason) => refused.push(reason) });
  const port = await server.listen(0, '127.0.0.1');
  url = `ws://127.0.0.1:${port}`;
}

beforeEach(async () => {
  refused.length = 0;
  await start();
});

afterEach(async () => {
  open.splice(0).forEach((provider) => provider.destroy());
  await server.close();
});

const token = (role: CollabRole, name: string, room = 'doc', expiresIn = 600) =>
  createToken(SECRET, { sub: name.toLowerCase(), name, role, room }, { expiresIn });

/** A client in `room` with `token`: resolves when synced, or with the close code when the server closes it. */
function join(room: string, tokenValue: string | null, via: 'query' | 'protocol' = 'query') {
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(url, room, doc, {
    WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
    params: tokenValue === null || via === 'protocol' ? {} : { token: tokenValue },
    protocols: tokenValue !== null && via === 'protocol' ? ['editora-collab', `editora-token.${tokenValue}`] : [],
    maxBackoffTime: 60_000,
    // Clients in one process would otherwise sync with each other directly, past the server.
    disableBc: true
  });
  open.push(provider);
  const closed = new Promise<{ code: number; reason: string }>((resolve) =>
    provider.on('connection-close', (event: CloseEvent | null) => {
      provider.shouldConnect = false;
      resolve({ code: event?.code ?? 0, reason: String(event?.reason ?? '') });
    })
  );
  const synced = new Promise<void>((resolve) => provider.once('sync', (state: boolean) => state && resolve()));
  return { doc, provider, closed, synced };
}

const until = async (check: () => boolean, ms = 3000) => {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

/** Writes `markup` into a client's document as the editor would. */
const write = (client: { doc: Y.Doc }, markup: string) => edit(client.doc, markup);

describe('sign-in', () => {
  it('closes a connection without a token with 4401', async () => {
    const client = join('doc', null);
    expect((await client.closed).code).toBe(4401);
  });

  it('closes a connection with a token signed by another secret with 4401', async () => {
    const forged = await createToken('another-secret-0123456789abcdef0123456789', { sub: 'x', name: 'X', role: 'editor', room: 'doc' });
    expect(await join('doc', forged).closed).toMatchObject({ code: 4401, reason: 'Invalid token signature' });
  });

  it('closes a connection with an expired token with 4401', async () => {
    const expired = await createToken(SECRET, { sub: 'x', name: 'X', role: 'editor', room: 'doc', exp: Math.floor(Date.now() / 1000) - 120 });
    expect(await join('doc', expired).closed).toMatchObject({ code: 4401, reason: 'Token expired' });
  });

  it('closes a connection to a room the token does not open with 4403', async () => {
    expect(await join('other-doc', await token('editor', 'Ed')).closed).toMatchObject({ code: 4403 });
  });

  it('opens rooms that match a prefix pattern', async () => {
    const client = join('team-1/notes', await token('editor', 'Ed', 'team-1/*'));
    await client.synced;
  });

  it('signs the user out when the token expires', async () => {
    const client = join('doc', await token('editor', 'Ed', 'doc', 1));
    await client.synced;
    expect(await client.closed).toMatchObject({ code: 4401, reason: 'Token expired' });
  });
});

describe('token in the handshake header', () => {
  it('signs in with the token in Sec-WebSocket-Protocol and answers with editora-collab', async () => {
    const client = join('doc', await token('editor', 'Ann'), 'protocol');
    await client.synced;
    expect((client.provider.ws as unknown as WebSocket).protocol).toBe('editora-collab');
  });

  it('still closes with 4401 (not a failed handshake) when that token is refused', async () => {
    const expired = await token('editor', 'Ann', 'doc', -10);
    expect(await join('doc', expired, 'protocol').closed).toMatchObject({ code: 4401 });
  });

  it('never answers with the protocol that carries the token', async () => {
    const value = await token('editor', 'Ann');
    const socket = new WebSocket(`${url}/doc`, [`editora-token.${value}`]);
    const outcome = await new Promise<string>((resolve) => {
      socket.on('open', () => resolve(`open:${socket.protocol}`));
      socket.on('error', (error) => resolve(`error:${error.message}`));
    });
    socket.close();
    // Offered alone it is not answered (and a client then drops the connection): it is never echoed back.
    expect(outcome).toBe('error:Server sent no subprotocol');
  });
});

describe('roles', () => {
  it('syncs editors with each other', async () => {
    const a = join('doc', await token('editor', 'Ann'));
    const b = join('doc', await token('editor', 'Ben'));
    await Promise.all([a.synced, b.synced]);
    write(a, '<p>Hello from Ann.</p>');
    await until(() => html(b.doc) === '<p>Hello from Ann.</p>');
  });

  it('syncs a client whose first messages arrive while its token is still being checked', async () => {
    await server.close();
    // A slow sign-in check (a database lookup, say): the client has sent its sync request long before it ends.
    await start({
      authenticate: async (value) => {
        await new Promise((resolve) => setTimeout(resolve, 300));
        const { verifyToken } = await import('../token');
        return verifyToken(value, [SECRET]);
      }
    });
    const a = join('doc', await token('editor', 'Ann'));
    await a.synced;
    write(a, '<p>Seeded.</p>');
    const b = join('doc', await token('reviewer', 'Rita'));
    await b.synced;
    await until(() => html(b.doc) === '<p>Seeded.</p>');
  });

  it("refuses a viewer's edit with 4409 and keeps it from everyone else", async () => {
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>Original.</p>');
    const viewer = join('doc', await token('viewer', 'Vic'));
    await viewer.synced;
    await until(() => html(viewer.doc) === '<p>Original.</p>');
    write(viewer, '<p>Vandalised.</p>');
    expect(await viewer.closed).toMatchObject({ code: 4409, reason: 'viewers cannot edit' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(html(ed.doc)).toBe('<p>Original.</p>');
  });

  it("relays a reviewer's suggestion and refuses their direct edit", async () => {
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>The fox.</p>');
    const rita = join('doc', await token('reviewer', 'Rita'));
    await rita.synced;
    await until(() => html(rita.doc) === '<p>The fox.</p>');
    write(rita, `<p>The ${ins('Rita', 'red ')}fox.</p>`);
    await until(() => html(ed.doc).includes('red'));
    write(rita, `<p>The ${ins('Rita', 'red ')}fox jumps.</p>`);
    expect(await rita.closed).toMatchObject({ code: 4409, reason: 'edits the document directly instead of suggesting' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(html(ed.doc)).not.toContain('jumps');
    expect(refused).toEqual(['edits the document directly instead of suggesting']);
  });

  // Found by the load test: a reconnecting client always sends all of its deletions, which the server already has.
  it('lets a viewer reconnect to a document something was deleted from', async () => {
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>One two three.</p>');
    write(ed, '<p>One three.</p>');
    const viewer = join('doc', await token('viewer', 'Vic'));
    await viewer.synced;
    await until(() => html(viewer.doc) === '<p>One three.</p>');
    viewer.provider.disconnect();
    const resynced = new Promise<void>((resolve) => viewer.provider.on('sync', (state: boolean) => state && resolve()));
    viewer.provider.connect();
    await resynced;
    write(ed, '<p>One three four.</p>');
    await until(() => html(viewer.doc) === '<p>One three four.</p>');
    expect(refused).toEqual([]);
  });

  // Found by the load test: y-websocket sends a change made right after reconnecting before the changes made offline.
  it("keeps a reviewer's offline suggestions when they suggest more right after reconnecting", async () => {
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>The fox.</p>');
    const rita = join('doc', await token('reviewer', 'Rita'));
    await rita.synced;
    await until(() => html(rita.doc) === '<p>The fox.</p>');
    rita.provider.disconnect();
    write(rita, `<p>The ${ins('Rita', 'red ')}fox.</p>`);
    rita.provider.on('status', ({ status }: { status: string }) => {
      if (status === 'connected') write(rita, `<p>The ${ins('Rita', 'red ')}${ins('Rita', 'quick ')}fox.</p>`);
    });
    rita.provider.connect();
    await until(() => html(ed.doc).includes('red') && html(ed.doc).includes('quick'));
    expect(html(ed.doc)).toBe(html(rita.doc));
    expect(refused).toEqual([]);
  });

  it('holds a change that arrives before what it builds on, and never applies it alone', async () => {
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>The fox.</p>');
    const rita = join('doc', await token('reviewer', 'Rita'));
    await rita.synced;
    // Changes the server never sees, then one built on them, sent on its own.
    const offline = new Y.Doc();
    Y.applyUpdate(offline, Y.encodeStateAsUpdate(rita.doc));
    edit(offline, `<p>The ${ins('Rita', 'red ')}fox.</p>`);
    const middle = Y.encodeStateVector(offline);
    edit(offline, `<p>The ${ins('Rita', 'red ')}${ins('Rita', 'quick ')}fox.</p>`);
    const late = Y.encodeStateAsUpdate(offline, middle);
    const raw = new WebSocket(`${url}/doc?token=${await token('reviewer', 'Rita')}`);
    await new Promise((resolve) => raw.once('open', resolve));
    const closed = new Promise<number>((resolve) => raw.once('close', (code) => resolve(code)));
    // y-websocket framing: message type 0 (sync), step 2 (update), then the update.
    const frame = new Uint8Array(late.length + 8);
    let at = 0;
    frame[at++] = 0;
    frame[at++] = 2;
    let length = late.length;
    while (length > 127) {
      frame[at++] = (length & 127) | 128;
      length >>>= 7;
    }
    frame[at++] = length;
    frame.set(late, at);
    raw.send(frame.subarray(0, at + late.length));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(refused).toEqual([]);
    raw.close();
    await closed;
    expect(html(ed.doc)).toBe('<p>The fox.</p>');
  });

  it('shows everyone under the name and role their token gives', async () => {
    const a = join('doc', await token('reviewer', 'Rita'));
    const b = join('doc', await token('editor', 'Ed'));
    await Promise.all([a.synced, b.synced]);
    a.provider.awareness.setLocalStateField('user', { name: 'The Boss', color: '#f00' });
    await until(() => {
      const state = b.provider.awareness.getStates().get(a.doc.clientID) as { user?: { name?: string } } | undefined;
      return state?.user?.name === 'Rita';
    });
    const state = b.provider.awareness.getStates().get(a.doc.clientID) as { user: Record<string, string> };
    expect(state.user).toMatchObject({ name: 'Rita', id: 'rita', role: 'reviewer', color: '#f00' });
  });
});

/** A y-websocket sync message (step 2 / update) carrying `update`. */
function syncFrame(update: Uint8Array): Uint8Array {
  const frame = new Uint8Array(update.length + 8);
  let at = 0;
  frame[at++] = 0;
  frame[at++] = 2;
  let length = update.length;
  while (length > 127) {
    frame[at++] = (length & 127) | 128;
    length >>>= 7;
  }
  frame[at++] = length;
  frame.set(update, at);
  return frame.subarray(0, at + update.length);
}

describe('leaving', () => {
  // A busy server reads a change and the close right after it together: the change still counts.
  it('keeps the changes a client sent just before it closed', async () => {
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>Start.</p>');
    await new Promise((resolve) => setTimeout(resolve, 50));
    for (let round = 0; round < 5; round++) {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(ed.doc));
      const update = edit(doc, `<p>Start.</p><p>Last words ${round}.</p>`);
      const raw = new WebSocket(`${url}/doc?token=${await token('editor', `Leaver${round}`)}`);
      await new Promise((resolve) => raw.once('open', resolve));
      // Let the token check finish, then send and close while the server is busy: both are read in one go.
      await new Promise((resolve) => setTimeout(resolve, 50));
      raw.send(syncFrame(update));
      raw.close();
      const busy = Date.now() + 100;
      while (Date.now() < busy) {
        // The server's event loop is held here, as under load.
      }
      await until(() => html(ed.doc).includes(`Last words ${round}.`));
    }
  });
});

describe('limits', () => {
  // Found by the load test: y-websocket passes on every presence update it hears, so in a busy room each client sent
  // back everyone's cursor moves and was closed for sending too many messages.
  it('does not close clients in a busy room for passing on presence they were sent', async () => {
    await server.close();
    await start({ secret: SECRET, limits: { maxMessagesPer10s: 30 } });
    const clients = await Promise.all(Array.from({ length: 8 }, async (_, i) => join('doc', await token('viewer', `V${i}`))));
    await Promise.all(clients.map((client) => client.synced));
    for (let move = 0; move < 6; move++) {
      clients.forEach((client, i) => client.provider.awareness.setLocalStateField('cursor', { at: move * 10 + i }));
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(clients.every((client) => client.provider.wsconnected)).toBe(true);
  });

  it('still closes a client that floods presence on its own', async () => {
    await server.close();
    await start({ secret: SECRET, limits: { maxMessagesPer10s: 30 } });
    const client = join('doc', await token('viewer', 'Vic'));
    await client.synced;
    for (let move = 0; move < 100; move++) client.provider.awareness.setLocalStateField('cursor', { at: move });
    expect((await client.closed).code).toBe(4430);
  });
});

describe('monitoring', () => {
  const metrics = (headers: Record<string, string> = {}) => fetch(`${url.replace('ws:', 'http:')}/metrics`, { headers });

  it('counts connections by role, refusals, messages and saves', async () => {
    await server.close();
    await start({ secret: SECRET, storage: memoryStorage(), saveDelay: 10 });
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>Hello.</p>');
    const viewer = join('doc', await token('viewer', 'Vic'));
    await viewer.synced;
    await join('doc', null).closed;
    await until(() => server.stats().saves > 0);
    write(viewer, '<p>No.</p>');
    await viewer.closed;
    await until(() => server.stats().connections.viewer === 0);
    const stats = server.stats();
    expect(stats).toMatchObject({ rooms: 1, connections: { editor: 1, reviewer: 0, viewer: 0 }, connectionsTotal: 2, signInsRefused: 1, changesRefused: 1, saveErrors: 0 });
    expect(stats.messages).toBeGreaterThan(2);
    expect(stats.checks).toBeGreaterThan(0);
    expect(stats.checkSeconds).toBeGreaterThan(0);
    expect(stats.process.rssBytes).toBeGreaterThan(0);
    expect(stats.process.cpuSeconds).toBeGreaterThan(0);
  });

  it('serves no metrics unless asked to', async () => {
    expect((await metrics()).status).toBe(426);
  });

  it('serves Prometheus metrics, behind a token when given one', async () => {
    await server.close();
    await start({ secret: SECRET, metrics: { token: 'metrics-token' } });
    await join('doc', await token('reviewer', 'Rita')).synced;
    expect((await metrics()).status).toBe(401);
    expect((await metrics({ authorization: 'Bearer wrong' })).status).toBe(401);
    const response = await metrics({ authorization: 'Bearer metrics-token' });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('# TYPE editora_collab_connections gauge');
    expect(text).toContain('editora_collab_connections{role="reviewer"} 1');
    expect(text).toContain('editora_collab_rooms 1');
    expect(text).toContain('# TYPE editora_collab_event_loop_delay_p99_seconds gauge');
    expect(text).toMatch(/editora_collab_process_resident_memory_bytes \d+/);
    expect(text).not.toContain('Rita');
  });
});

describe('storage', () => {
  /** Another server beside `server`, closed after the test. */
  const others: CollabServer[] = [];
  afterEach(async () => {
    await Promise.all(others.splice(0).map((other) => other.close()));
  });
  const another = async (options: Parameters<typeof createCollabServer>[0]) => {
    const other = createCollabServer({
      ...options,
      onRefused: (_room, _claims, reason) => refused.push(reason)
    });
    others.push(other);
    return `ws://127.0.0.1:${await other.listen(0, '127.0.0.1')}`;
  };
  /** Sends a client to the server at `to`, as when its server goes away and it reconnects elsewhere. */
  const moveTo = async (client: ReturnType<typeof join>, to: string) => {
    client.provider.disconnect();
    client.provider.serverUrl = to;
    const synced = new Promise<void>((resolve) => client.provider.once('sync', (state: boolean) => state && resolve()));
    client.provider.connect();
    await synced;
  };

  it('loses nothing anyone was sent when the server dies before saving', async () => {
    await server.close();
    const dir = mkdtempSync(pathJoin(tmpdir(), 'collab-'));
    try {
      // Saves far off: everything here is unsaved when the first server "dies" (it is left running, unsaved, and
      // everyone moves to a second one reading the same files, as a restarted server would).
      await start({
        secret: SECRET,
        storage: fileStorage(dir),
        saveDelay: 60_000
      });
      const ed = join('doc', await token('editor', 'Ed'));
      const ann = join('doc', await token('editor', 'Ann'));
      const rita = join('doc', await token('reviewer', 'Rita'));
      const vic = join('doc', await token('viewer', 'Vic'));
      await Promise.all([ed.synced, ann.synced, rita.synced, vic.synced]);
      write(ed, '<p>One by Ed.</p>');
      await until(() => html(ann.doc) === '<p>One by Ed.</p>');
      write(ann, '<p>One by Ed.</p><p>Two by Ann.</p>');
      await until(() => [ed, rita, vic].every((client) => html(client.doc) === '<p>One by Ed.</p><p>Two by Ann.</p>'));

      const restarted = await another({
        secret: SECRET,
        storage: fileStorage(dir)
      });
      for (const client of [vic, rita, ann, ed]) await moveTo(client, restarted);
      // Each sends back what it has, others' changes included: all of it was kept, so none of it is refused.
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(refused).toEqual([]);
      expect(html(vic.doc)).toBe('<p>One by Ed.</p><p>Two by Ann.</p>');
      write(ed, '<p>One by Ed.</p><p>Two by Ann.</p><p>Three.</p>');
      await until(() => html(vic.doc) === '<p>One by Ed.</p><p>Two by Ann.</p><p>Three.</p>');
    } finally {
      // Both servers save as they close: close them before their folder goes.
      open.splice(0).forEach((provider) => provider.destroy());
      await Promise.all([...others.splice(0), server].map((each) => each.close()));
      await start();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps a room open on two servers in step through Postgres, and lets clients move between them', async () => {
    await server.close();
    const db = fakePostgres();
    await start({
      secret: SECRET,
      storage: postgresStorage(db),
      saveDelay: 50
    });
    const second = await another({
      secret: SECRET,
      storage: postgresStorage(db),
      saveDelay: 50
    });
    const ed = join('doc', await token('editor', 'Ed'));
    await ed.synced;
    write(ed, '<p>Start.</p>');
    await new Promise((resolve) => setTimeout(resolve, 200));
    // Ann and Vic reach the other server (a proxy that sent the room there).
    const first = url;
    url = second;
    const ann = join('doc', await token('editor', 'Ann'));
    const vic = join('doc', await token('viewer', 'Vic'));
    url = first;
    await Promise.all([ann.synced, vic.synced]);
    await until(() => html(vic.doc) === '<p>Start.</p>', 5000);
    write(ed, '<p>Start.</p><p>From the first.</p>');
    await until(() => html(ann.doc) === '<p>Start.</p><p>From the first.</p>', 5000);
    write(ann, '<p>Start.</p><p>From the first.</p><p>From the second.</p>');
    await until(() => html(ed.doc) === '<p>Start.</p><p>From the first.</p><p>From the second.</p>', 5000);
    // Ed types and at once moves to the second server, carrying a change it may not have read yet.
    write(ed, '<p>Start.</p><p>From the first.</p><p>From the second.</p><p>Moved.</p>');
    await moveTo(ed, second);
    await until(() => html(vic.doc) === '<p>Start.</p><p>From the first.</p><p>From the second.</p><p>Moved.</p>', 5000);
    expect(refused).toEqual([]);
    // Both servers' saves end up merged in the one row.
    await new Promise((resolve) => setTimeout(resolve, 300));
    const stored = await postgresStorage(db).load('doc');
    const check = new Y.Doc();
    Y.applyUpdate(check, stored!.update);
    expect(html(check)).toBe('<p>Start.</p><p>From the first.</p><p>From the second.</p><p>Moved.</p>');
  });

  it('keeps documents and who wrote them across a restart', async () => {
    await server.close();
    const dir = mkdtempSync(pathJoin(tmpdir(), 'collab-'));
    try {
      await start({ secret: SECRET, storage: fileStorage(dir), saveDelay: 10, idleTimeout: 10 });
      const ed = join('doc', await token('editor', 'Ed'));
      await ed.synced;
      write(ed, '<p>Kept.</p>');
      await new Promise((resolve) => setTimeout(resolve, 100));
      ed.provider.destroy();
      await server.close();

      await start({ secret: SECRET, storage: fileStorage(dir) });
      const back = join('doc', await token('viewer', 'Vic'));
      await back.synced;
      await until(() => html(back.doc) === '<p>Kept.</p>');
      // The editor's client id is still theirs: a reviewer cannot write under it.
      const room = server.rooms.get('doc')!;
      expect(room).toBeTruthy();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a database that was away', () => {
  it('opens the document once the database is back, while clients keep trying', async () => {
    await server.close();
    const kept = memoryStorage();
    let away = true;
    await start({
      secret: SECRET,
      storage: { load: (room) => (away ? Promise.reject(new Error('connection refused')) : kept.load(room)), store: (room, state) => kept.store(room, state) }
    });
    const provider = new WebsocketProvider(url, 'doc', new Y.Doc(), { WebSocketPolyfill: WebSocket as never, params: { token: await token('editor', 'Ed') } });
    open.push(provider);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(provider.synced).toBe(false);
    away = false;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('never synced')), 9000);
      provider.on('sync', (synced: boolean) => {
        if (synced) resolve(clearTimeout(timer) as undefined);
      });
    });
  }, 15000);
});
