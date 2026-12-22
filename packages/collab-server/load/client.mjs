// One load-test worker process: runs the clients the coordinator (run.mjs) gives it and reports what they see.
// Each client is a real y-websocket client with its own Y.Doc, signed in with its own token.
import * as Y from 'yjs';
import WebSocket from 'ws';
import { WebsocketProvider } from 'y-websocket';
import { createToken } from '../dist/index.js';
import { Histogram } from './histogram.mjs';
import { seed, FRAGMENT } from './document.mjs';

const PROBE = 'loadtest-probe';

// Every y-websocket provider adds a process listener; hundreds of clients per process are expected here.
process.setMaxListeners(0);

let config;
const clients = [];
const latency = { editor: new Histogram(), reviewer: new Histogram() };
const counts = { changes: 0, chars: 0, closes: {}, refused: 0, dropped: 0, reconnects: 0, errors: 0 };
let stopping = false;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pick = (items) => items[Math.floor(Math.random() * items.length)];

/** A formatting attribute as the collaboration plugin keys it: `span [["name","value"],...]` (sorted). */
function mark(attrs) {
  const sorted = Object.entries(attrs).sort(([a], [b]) => (a < b ? -1 : 1));
  return [`span ${JSON.stringify(sorted)}`, attrs];
}
const tracked = (kind, author, time) =>
  mark({ class: `rte-track-${kind}`, 'data-track-change': kind, 'data-track-author': author, contenteditable: 'false', 'data-track-time': time });

/** The text blocks of a document. */
const textsOf = (doc) =>
  doc.getXmlFragment(FRAGMENT).toArray().flatMap((block) => (block instanceof Y.XmlElement ? block.toArray().filter((n) => n instanceof Y.XmlText) : []));

/** Characters in the document (every block's text, suggestions included). */
const lengthOf = (doc) => textsOf(doc).reduce((sum, text) => sum + text.length, 0);

/** A place inside text no suggestion covers, where a change touches nobody else's suggestion: [text, from, to]. */
function plainSpot(doc) {
  const texts = textsOf(doc);
  for (let attempt = 0; attempt < 20; attempt++) {
    const text = pick(texts);
    if (!text) return null;
    let offset = 0;
    const runs = [];
    for (const op of text.toDelta()) {
      const length = typeof op.insert === 'string' ? op.insert.length : 1;
      const attrs = op.attributes ?? {};
      const suggestion = Object.keys(attrs).some((key) => key.includes('data-track'));
      if (typeof op.insert === 'string' && !suggestion && length > 4) runs.push([offset, offset + length]);
      offset += length;
    }
    if (!runs.length) continue;
    const [from, to] = pick(runs);
    return [text, from + 1, to - 1];
  }
  return null;
}

/** A hash of what a document says (its blocks and text with formatting), to compare clients' copies. */
function contentHash(doc) {
  let hash = 0x811c9dc5;
  const value = doc.getXmlFragment(FRAGMENT).toString();
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193) >>> 0;
  return `${hash.toString(16)}:${value.length}`;
}

/** The character a client types: its own, from Unicode's private use area, so the end check can count it. */
const charOf = (id) => String.fromCodePoint(0xe000 + (id % 6400));

/** How many of `char` a document holds. */
function countOf(doc, char) {
  let n = 0;
  for (const text of textsOf(doc)) for (const c of text.toString()) if (c === char) n++;
  return n;
}

/** Every client character in a document, counted: { char: count }. */
function charCounts(doc) {
  const out = {};
  for (const text of textsOf(doc)) for (const c of text.toString()) if (c >= '\ue000' && c <= '\uf8ff') out[c] = (out[c] ?? 0) + 1;
  return out;
}

async function startClient(spec) {
  const name = `${spec.role}-${spec.id}`;
  const client = { spec, name, char: charOf(spec.id), doc: null, provider: null, synced: false, typed: 0, online: true, reloading: false, reloaded: false, history: [] };
  clients.push(client);
  await connect(client);
  void act(client);
  return client;
}

/** Joins the room with a new copy of the document (also after the server refused a change, as the editor does). */
async function connect(client) {
  const { spec, name } = client;
  const doc = new Y.Doc();
  const token = await createToken(config.secret, { sub: name, name, role: spec.role, room: spec.room }, { expiresIn: 3600 * 6 });
  const provider = new WebsocketProvider(config.url, spec.room, doc, {
    WebSocketPolyfill: WebSocket,
    protocols: ['editora-collab', `editora-token.${token}`],
    disableBc: true,
    maxBackoffTime: 5000
  });
  if (config.ownPresence) {
    // As the Editora plugin does: pass on only this client's own presence, not everyone else's it hears.
    const forward = provider._awarenessUpdateHandler;
    const own = (changes, origin) => origin !== provider && forward(changes, origin);
    provider.awareness.off('update', forward);
    provider.awareness.on('update', own);
    provider._awarenessUpdateHandler = own;
  }
  client.doc = doc;
  client.provider = provider;
  client.synced = false;
  provider.on('connection-close', (event) => {
    const code = event?.code ?? 0;
    counts.closes[code] = (counts.closes[code] ?? 0) + 1;
    client.history.push(`${Math.round(process.uptime())}s close ${code}`);
    if (code === 4409) {
      counts.refused++;
      if (!stopping) void reload(client);
      return;
    }
    if (!stopping && client.online) counts.reconnects++;
  });
  provider.on('connection-error', () => counts.errors++);
  provider.on('sync', (state) => {
    if (state) client.synced = true;
  });

  // How long other people's changes take to arrive.
  doc.getMap(PROBE).observe((event) => {
    if (event.transaction.local) return;
    const now = Date.now();
    for (const key of event.keysChanged) {
      const value = event.target.get(key);
      if (typeof value === 'string') latency.editor.add(now - Number(value.split('|')[1]));
    }
  });
  doc.getXmlFragment(FRAGMENT).observeDeep((events, transaction) => {
    if (transaction.local) return;
    const now = Date.now();
    for (const event of events) {
      if (!(event.target instanceof Y.XmlText)) continue;
      for (const op of event.delta) {
        const attrs = op.attributes;
        if (!attrs) continue;
        for (const [key, value] of Object.entries(attrs)) {
          if (!key.includes('data-track-time') || !value || typeof value !== 'object') continue;
          const at = Date.parse(value['data-track-time']);
          if (!Number.isNaN(at) && value['data-track-author'] !== name) latency.reviewer.add(now - at);
        }
      }
    }
  });

  while (!client.synced && !stopping) await sleep(50);
  const fragment = doc.getXmlFragment(FRAGMENT);
  if (spec.seeds && fragment.length === 0) seed(doc, config.paragraphs);
  while (fragment.length === 0 && !stopping) await sleep(100);
}

/** The server refused a change: drop this copy, with what it had not yet sent, and load the shared one again. */
async function reload(client) {
  if (client.reloading) return;
  client.reloading = true;
  client.reloaded = true;
  dropCopy(client);
  const before = client.typed;
  await connect(client);
  client.typed = countOf(client.doc, client.char);
  counts.dropped += before - client.typed;
  client.reloading = false;
}

function dropCopy(client) {
  client.provider.shouldConnect = false;
  client.provider.destroy();
  client.doc.destroy();
}

/** What a client does until the run stops: type, suggest, move its cursor, go offline now and then. */
async function act(client) {
  const { role } = client.spec;
  const rate = role === 'editor' ? config.rate : role === 'reviewer' ? config.reviewRate : 0;
  let seq = 0;
  while (!stopping) {
    const interval = rate > 0 ? 1000 / rate : 2000;
    await sleep(interval * (0.5 + Math.random()));
    if (stopping) break;
    if (client.reloading || !client.synced) continue;
    if (config.churn > 0 && client.online && Math.random() < config.churn * (interval / 60_000)) {
      // Offline for a few seconds, still typing, then back.
      client.online = false;
      client.provider.disconnect();
      setTimeout(() => {
        if (stopping) return;
        client.online = true;
        client.provider.connect();
      }, 2000 + Math.random() * 8000);
    }
    if (rate === 0) {
      client.provider.awareness.setLocalStateField('cursor', { at: Math.floor(Math.random() * 1000) });
      continue;
    }
    const spot = plainSpot(client.doc);
    if (!spot) continue;
    const [text, from, to] = spot;
    const at = from + Math.floor(Math.random() * Math.max(1, to - from));
    const now = new Date();
    if (role === 'editor') {
      client.doc.transact(() => {
        text.insert(at, client.char, {});
        client.doc.getMap(PROBE).set(client.name, `${++seq}|${now.getTime()}`);
      });
      client.typed++;
      counts.chars++;
    } else if (Math.random() < 0.8) {
      const [key, value] = tracked('insert', client.name, now.toISOString());
      text.insert(at, client.char, { [key]: value });
      client.typed++;
      counts.chars++;
    } else {
      const [key, value] = tracked('delete', client.name, now.toISOString());
      text.format(at, Math.min(3, Math.max(1, to - at)), { [key]: value });
    }
    counts.changes++;
    client.provider.awareness.setLocalStateField('cursor', { at });
  }
}

// Leave with the coordinator, and say why a worker died instead of leaving it waiting for a reply.
process.on('disconnect', () => process.exit(0));
process.on('uncaughtException', (error) => {
  console.error('load worker failed:', error);
  process.exit(1);
});
process.on('unhandledRejection', (error) => {
  console.error('load worker failed:', error);
  process.exit(1);
});

process.on('message', async (message) => {
  if (message.type === 'start') {
    config = message.config;
    for (const spec of message.clients) {
      void startClient(spec).catch(() => counts.errors++);
      await sleep(message.spacing);
    }
  } else if (message.type === 'report') {
    process.send({
      type: 'report',
      connected: clients.filter((c) => c.provider?.wsconnected).length,
      synced: clients.filter((c) => c.synced).length,
      latency: { editor: latency.editor.drain(), reviewer: latency.reviewer.drain() },
      counts: { ...counts, closes: { ...counts.closes } }
    });
    counts.changes = 0;
    counts.chars = 0;
  } else if (message.type === 'settle') {
    // Stop typing, come back online, and wait until every client is connected and synced again.
    stopping = true;
    for (const client of clients) {
      if (client.provider && !client.provider.shouldConnect) {
        client.online = true;
        client.provider.connect();
      }
    }
    const until = Date.now() + message.settle;
    while (Date.now() < until && !clients.every((c) => c.provider?.wsconnected && c.provider.synced)) await sleep(200);
    process.send({ type: 'settle' });
  } else if (message.type === 'snapshot') {
    process.send({
      type: 'snapshot',
      // A client that reloaded starts again from the server's copy: what it typed is what that copy holds of its own.
      clients: clients.map((c) => ({
        room: c.spec.room,
        name: c.name,
        char: c.char,
        typed: c.reloaded && c.doc ? countOf(c.doc, c.char) : c.typed,
        hash: c.doc ? contentHash(c.doc) : 'never connected',
        sv: c.doc ? Object.fromEntries(Y.decodeStateVector(Y.encodeStateVector(c.doc))) : {},
        clientID: c.doc?.clientID,
        length: c.doc ? lengthOf(c.doc) : 0,
        connected: !!(c.provider?.wsconnected && c.provider.synced),
        state: `${c.provider?.wsconnected ? 'open' : c.provider?.wsconnecting ? 'connecting' : 'closed'}, ${c.provider?.synced ? 'synced' : 'not synced'}, ${c.provider?.shouldConnect ? 'retrying' : 'stopped'}; ${c.history.slice(-4).join(', ') || 'never closed'}`
      }))
    });
  } else if (message.type === 'exit') {
    for (const client of clients) {
      client.provider?.destroy();
      client.doc?.destroy();
    }
    process.exit(0);
  } else if (message.type === 'audit') {
    // A newcomer after the run: what the server says each room holds.
    config = message.config;
    const results = [];
    for (const room of message.rooms) {
      const doc = new Y.Doc();
      const token = await createToken(config.secret, { sub: 'auditor', name: 'auditor', role: 'viewer', room }, { expiresIn: 600 });
      const provider = new WebsocketProvider(config.url, room, doc, { WebSocketPolyfill: WebSocket, protocols: ['editora-collab', `editora-token.${token}`], disableBc: true });
      const joined = await Promise.race([
        new Promise((resolve) => provider.once('sync', () => resolve(true))),
        sleep(30_000).then(() => false)
      ]);
      if (!joined) {
        provider.destroy();
        process.send({ type: 'audit', error: `could not join ${room} within 30 s` });
        return;
      }
      results.push({ room, hash: contentHash(doc), length: lengthOf(doc), chars: charCounts(doc), sv: Object.fromEntries(Y.decodeStateVector(Y.encodeStateVector(doc))), pending: !!(doc.store.pendingStructs || doc.store.pendingDs) });
      provider.destroy();
      doc.destroy();
    }
    process.send({ type: 'audit', results });
  }
});

