import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer as createHttpServer, type IncomingMessage, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import WebSocket from 'ws';
import { createCollabServer, fileStorage, memoryStorage, type CollabServer, type CollabServerOptions } from '../node';
import { createToken, type CollabRole } from '../token';
import { postgresStorage } from '../storage';
import { verifyWebhook, signWebhook, type WebhookEvent } from '../webhooks';
import { prepareServerDom } from '../dom';
import { del, edit, fakePostgres, FRAGMENT, html, ins } from './helpers';

const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
// Made up for the tests, long enough to be accepted (and not shaped like any provider's real key).
const KEY = 'document-api-test-value-' + 'x'.repeat(16);

let server: CollabServer;
let base: string;
let ws: string;
const open: WebsocketProvider[] = [];
const cleanups: Array<() => unknown> = [];

async function start(options: Partial<CollabServerOptions> = {}) {
  server = createCollabServer({ secret: SECRET, apiKey: KEY, ...options });
  const port = await server.listen(0, '127.0.0.1');
  base = `http://127.0.0.1:${port}`;
  ws = `ws://127.0.0.1:${port}`;
}

afterEach(async () => {
  open.splice(0).forEach((provider) => provider.destroy());
  await server?.close();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const call = async (method: string, path: string, body?: unknown, key: string | null = KEY) => {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: { ...(key && { authorization: `Bearer ${key}` }), ...(body !== undefined && { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
};

const room = (name: string) => `rooms/${encodeURIComponent(name)}`;

async function join(name: string, role: CollabRole, user: string) {
  const token = await createToken(SECRET, { sub: user.toLowerCase(), name: user, role, room: name }, { expiresIn: 600 });
  const doc = new Y.Doc();
  const provider = new WebsocketProvider(ws, name, doc, {
    WebSocketPolyfill: WebSocket as unknown as typeof globalThis.WebSocket,
    params: { token },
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

async function until(check: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

// Content the editor makes: headings, marks, a nested list, a table, a figure, a link, suggestions, a comment.
const RICH =
  '<h2>Plan</h2>' +
  '<p>Some <strong>bold</strong>, <em>italic</em> and <a href="https://example.com/">a link</a>, with ' +
  '<span class="rte-comment-anchor" data-comment-id="c1" id="rte-comment-c1">a comment</span>.</p>' +
  `<p>Ann suggests ${ins('Ann', 'adding this')} and ${del('Ann', 'removing that')}.</p>` +
  '<ol><li>One</li><li>Two<ul><li>Two and a half</li></ul></li></ol>' +
  '<table><tbody><tr><th>Name</th><th>Score</th></tr><tr><td>Ann</td><td>3</td></tr></tbody></table>' +
  '<figure><img src="https://example.com/a.png" alt="A chart" width="300"><figcaption>A chart</figcaption></figure>';

describe('document API: reading and replacing', () => {
  it('needs the API key, and is off without one', async () => {
    await start();
    expect((await call('GET', room('doc'), undefined, null)).status).toBe(401);
    expect((await call('GET', room('doc'), undefined, 'not-the-key-0123456789abcdef0123456789')).status).toBe(401);
    // A user's token is not an API key.
    const token = await createToken(SECRET, { sub: 'ann', name: 'Ann', role: 'editor', room: 'doc' });
    expect((await call('GET', room('doc'), undefined, token)).status).toBe(401);
    await server.close();
    await start({ apiKey: undefined });
    const response = await fetch(`${base}/api/${room('doc')}`, { headers: { authorization: `Bearer ${KEY}` } });
    expect(response.status).toBe(426);
  });

  it('refuses keys that are short or are a token secret', () => {
    expect(() => createCollabServer({ secret: SECRET, apiKey: 'short' })).toThrow(/32 characters/);
    expect(() => createCollabServer({ secret: SECRET, apiKey: SECRET })).toThrow(/token secrets/);
  });

  it('round-trips real editor content, and reads it as text', async () => {
    await start({ storage: memoryStorage() });
    expect((await call('GET', room('plan'))).status).toBe(404);
    const put = await call('PUT', room('plan'), { html: RICH });
    expect(put.status).toBe(200);
    expect(put.body.changed).toBe(true);
    const got = await call('GET', room('plan'));
    expect(got.status).toBe(200);
    expect(got.body.version).toBe(put.body.version);
    // What an editor renders from the shared document.
    const reference = new Y.Doc();
    await prepareServerDom();
    edit(reference, RICH);
    expect(got.body.html).toBe(html(reference));
    expect(got.body.html).toContain('data-comment-id="c1"');
    expect(got.body.html).toContain('data-track-change="insert"');
    expect(got.body.html).toContain('<figcaption>A chart</figcaption>');
    expect(got.body.text).toBe(
      ['Plan', 'Some bold, italic and a link, with a comment.', 'Ann suggests and removing that.', 'One', 'Two', 'Two and a half', 'Name\tScore', 'Ann\t3', 'A chart'].join('\n')
    );
    // The same content again changes nothing.
    const again = await call('PUT', room('plan'), { html: RICH });
    expect(again.body).toEqual({ changed: false, version: put.body.version });
  });

  it('leaves out what the editor would not run, and wraps loose text in paragraphs', async () => {
    await start();
    await call('PUT', room('x'), {
      html: 'Loose <b>text</b><script>alert(1)</script><p onclick="alert(2)">Para <a href="javascript:alert(3)">bad</a> <img src="x.png" onerror="alert(4)"></p><iframe src="https://evil.example/"></iframe>'
    });
    const { body } = await call('GET', room('x'));
    expect(body.html).toBe('<p>Loose <b>text</b></p><p>Para <a>bad</a> <img src="x.png"></p>');
  });

  it('changes only what differs: a comment on text that stays, stays', async () => {
    await start();
    await call('PUT', room('c'), { html: '<p>Keep <span class="rte-comment-anchor" data-comment-id="c9">this</span> here.</p><p>Old</p>' });
    const viewer = await join('c', 'viewer', 'Vic');
    await viewer.synced;
    const first = viewer.doc.getXmlFragment(FRAGMENT).get(0);
    await call('PUT', room('c'), { html: '<p>Keep <span class="rte-comment-anchor" data-comment-id="c9">this</span> here.</p><p>New</p>' });
    await until(() => html(viewer.doc).includes('New'));
    // The first paragraph is the same shared node: only the second was rewritten.
    expect(viewer.doc.getXmlFragment(FRAGMENT).get(0)).toBe(first);
  });

  it('refuses a change based on an old version', async () => {
    await start();
    const first = await call('PUT', room('v'), { html: '<p>One</p>' });
    const second = await call('PUT', room('v'), { html: '<p>Two</p>', version: first.body.version });
    expect(second.status).toBe(200);
    const stale = await call('PUT', room('v'), { html: '<p>Three</p>', version: first.body.version });
    expect(stale.status).toBe(409);
    expect(stale.body.version).toBe(second.body.version);
    expect((await call('GET', room('v'))).body.text).toBe('Two');
  });

  it('answers bad requests clearly', async () => {
    await start();
    expect((await call('PUT', room('b'), 'not json')).status).toBe(400);
    expect((await call('PUT', room('b'), { html: 5 })).status).toBe(400);
    expect((await call('PUT', room('b'), { html: '<p>x</p>', author: { id: '' } })).status).toBe(400);
    expect((await call('POST', `${room('b')}/suggest`, { html: '<p>x</p>' })).status).toBe(400);
    expect((await call('PATCH', room('b'), {})).status).toBe(405);
    expect((await call('GET', `${room('b')}/other`)).status).toBe(404);
    expect((await call('GET', 'rooms?limit=0')).status).toBe(400);
  });

  it('refuses HTML nested too deep, and keeps the document', async () => {
    await start();
    await call('PUT', room('deep'), { html: '<p>kept</p>' });
    const nested = (levels: number) => '<div>'.repeat(levels) + 'x' + '</div>'.repeat(levels);
    for (const levels of [300, 50_000]) {
      const answer = await call('PUT', room('deep'), { html: nested(levels) });
      expect(answer.status).toBe(400);
      expect(answer.body.error).toMatch(/nested more than 256 levels/);
      expect((await call('POST', `${room('deep')}/suggest`, { html: nested(levels), author: { id: 'r', name: 'R' } })).status).toBe(400);
    }
    expect((await call('GET', room('deep'))).body.html).toContain('kept');
    expect((await call('PUT', room('deep'), { html: nested(50) })).status).toBe(200);
  });

  it('sends an API change to everyone connected, and records it as the author', async () => {
    const storage = memoryStorage();
    await start({ storage });
    const ann = await join('live', 'editor', 'Ann');
    await ann.synced;
    edit(ann.doc, '<p>Typed by Ann</p>');
    await until(() => storage.rooms.size > 0 || server.rooms.get('live')?.doc.getXmlFragment(FRAGMENT).length === 1);
    const put = await call('PUT', room('live'), { html: '<p>Typed by Ann</p><p>Added by the backend</p>', author: { id: 'importer', name: 'Importer' } });
    expect(put.body.changed).toBe(true);
    await until(() => html(ann.doc).includes('Added by the backend'));
    // Ann keeps typing after it: nothing is refused, and both changes are there.
    edit(ann.doc, '<p>Typed by Ann, more</p><p>Added by the backend</p>');
    await until(() => (server.rooms.get('live') ? html(server.rooms.get('live')!.doc).includes('more') : false));
    expect(ann.provider.wsconnected).toBe(true);
  });

  it('works on documents with nobody connected, and saves them at once', async () => {
    const dir = mkdtempSync(pathJoin(tmpdir(), 'collab-api-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    await start({ storage: fileStorage(dir), saveDelay: 60_000 });
    await server.documents.set('quiet', '<p>Saved</p>');
    await server.close();
    await start({ storage: fileStorage(dir) });
    expect((await server.documents.get('quiet'))?.text).toBe('Saved');
  });
});

describe('document API: suggestions', () => {
  it('suggests a change as tracked insertions and deletions, which an editor can accept', async () => {
    await start();
    await call('PUT', room('s'), { html: '<p>The quick fox.</p><ul><li>one</li><li>two</li></ul>' });
    const ann = await join('s', 'editor', 'Ann');
    await ann.synced;
    const before = await call('GET', room('s'));
    const result = await call('POST', `${room('s')}/suggest`, {
      html: '<p>The quick brown fox jumps.</p><ul><li>one</li><li>three</li></ul>',
      author: { id: 'ai', name: 'Writing assistant' },
      version: before.body.version
    });
    expect(result.status).toBe(200);
    expect(result.body.changed).toBe(true);
    await until(() => html(ann.doc).includes('rte-track-insert'));
    const suggested = html(ann.doc);
    expect(suggested).toContain('data-track-author="Writing assistant"');
    expect(suggested).toMatch(/data-track-change="insert"[^>]*>brown /);
    // The text is what the document says until the suggestions are accepted.
    expect((await call('GET', room('s'))).body.text).toBe('The quick fox.\none\ntwo');
    // An editor accepts by unwrapping insertions and removing deletions (what the track-changes plugin does).
    const accepted = suggested
      .replace(/<span class="rte-track-delete"[^>]*>[^<]*<\/span>/g, '')
      .replace(/<span class="rte-track-insert"[^>]*>([^<]*)<\/span>/g, '$1');
    edit(ann.doc, accepted);
    await until(() => (server.rooms.get('s') ? html(server.rooms.get('s')!.doc) === accepted : false));
    expect((await call('GET', room('s'))).body.text).toBe('The quick brown fox jumps.\none\nthree');
  });

  it('keeps suggestions already there, and adds to them', async () => {
    await start();
    await call('PUT', room('k'), { html: `<p>Hello ${ins('Ann', 'there')} world.</p><p>Second line.</p>` });
    const current = await call('GET', room('k'));
    // Start from what GET returned (suggestions included) and change the second paragraph.
    const result = await call('POST', `${room('k')}/suggest`, {
      html: current.body.html.replace('Second line.', 'Second line, edited.'),
      author: { id: 'bob', name: 'Bob' }
    });
    expect(result.status).toBe(200);
    const after = (await call('GET', room('k'))).body.html;
    // Ann's suggestion is as it was; Bob's is new.
    expect(after).toMatch(/data-track-author="Ann"[^>]*>there</);
    expect(after).toMatch(/data-track-author="Bob"[^>]*>, edited</);
  });

  it('refuses a suggestion that drops someone else\'s, as it would refuse the reviewer', async () => {
    await start();
    await call('PUT', room('r'), { html: `<p>Hello ${ins('Ann', 'there')} world.</p>` });
    const result = await call('POST', `${room('r')}/suggest`, { html: '<p>Hello world.</p>', author: { id: 'bob', name: 'Bob' } });
    expect(result.status).toBe(422);
    expect(result.body.error).toMatch(/^refused: /);
    expect((await call('GET', room('r'))).body.html).toMatch(/data-track-author="Ann"[^>]*>there</);
  });

  it('suggests nothing when the content is the same', async () => {
    await start();
    await call('PUT', room('n'), { html: '<p>Same</p>' });
    const result = await call('POST', `${room('n')}/suggest`, { html: '<p>Same</p>', author: { id: 'ai', name: 'AI' } });
    expect(result.body.changed).toBe(false);
  });
});

describe('document API: listing and deleting', () => {
  const storages = {
    memory: () => memoryStorage(),
    file: () => {
      const dir = mkdtempSync(pathJoin(tmpdir(), 'collab-api-'));
      cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
      return fileStorage(dir);
    },
    postgres: () => postgresStorage(fakePostgres())
  };
  for (const [kind, make] of Object.entries(storages)) {
    it(`lists rooms by prefix, a page at a time, and deletes them (${kind})`, async () => {
      await start({ storage: make() });
      for (const name of ['team/b', 'team/a', 'team/c/d', 'other', 'tëam/ü']) await server.documents.set(name, `<p>${name}</p>`);
      const first = await call('GET', 'rooms?prefix=team/&limit=2');
      expect(first.body).toEqual({ rooms: ['team/a', 'team/b'], next: 'team/b' });
      const second = await call('GET', `rooms?prefix=team/&limit=2&after=${encodeURIComponent(first.body.next)}`);
      expect(second.body).toEqual({ rooms: ['team/c/d'] });
      expect((await call('GET', 'rooms')).body.rooms).toEqual(['other', 'team/a', 'team/b', 'team/c/d', 'tëam/ü']);
      expect((await call('DELETE', room('team/a'))).status).toBe(204);
      expect((await call('GET', room('team/a'))).status).toBe(404);
      expect((await call('GET', 'rooms?prefix=team/')).body.rooms).toEqual(['team/b', 'team/c/d']);
    });
  }

  it('closes the connections of a deleted document so they do not upload it again', async () => {
    const storage = memoryStorage();
    await start({ storage });
    await server.documents.set('gone', '<p>Doomed</p>');
    const ann = await join('gone', 'editor', 'Ann');
    await ann.synced;
    expect((await call('DELETE', room('gone'))).status).toBe(204);
    expect(await ann.closed).toEqual({ code: 4403, reason: 'the document was deleted' });
    expect(storage.rooms.has('gone')).toBe(false);
    expect((await call('GET', room('gone'))).status).toBe(404);
  });
});

describe('webhooks', () => {
  async function receiver(answer: (event: WebhookEvent, tries: number) => number = () => 204) {
    const got: Array<{ event: WebhookEvent; body: string; signature: string; headers: IncomingMessage['headers'] }> = [];
    const tries = new Map<string, number>();
    const http: Server = createHttpServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        const event = JSON.parse(body) as WebhookEvent;
        const n = (tries.get(event.id) ?? 0) + 1;
        tries.set(event.id, n);
        const status = answer(event, n);
        if (status < 300) got.push({ event, body, signature: String(request.headers['editora-signature']), headers: request.headers });
        response.writeHead(status).end();
      });
    });
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
    cleanups.push(() => new Promise((resolve) => http.close(resolve)));
    const address = http.address() as { port: number };
    return { url: `http://127.0.0.1:${address.port}/hook`, got, tries };
  }
  const HOOK_SECRET = 'whsec-0123456789abcdef';

  it('signs each delivery, and verifyWebhook checks it', async () => {
    const hook = await receiver();
    await start({ webhooks: [{ url: hook.url, secret: HOOK_SECRET }], webhookOptions: { changedInterval: 50 }, storage: memoryStorage() });
    await server.documents.set('w', '<p>Hi</p>', { author: { id: 'importer', name: 'Importer' } });
    await until(() => hook.got.some((each) => each.event.type === 'document.changed'));
    const delivery = hook.got.find((each) => each.event.type === 'document.changed')!;
    expect(delivery.event).toMatchObject({ type: 'document.changed', room: 'w', users: [{ id: 'importer', name: 'Importer', role: 'editor' }] });
    expect(delivery.headers['editora-event']).toBe('document.changed');
    expect(delivery.headers['editora-delivery']).toBe(delivery.event.id);
    expect(await verifyWebhook(delivery.body, delivery.signature, HOOK_SECRET)).toBe(true);
    expect(await verifyWebhook(delivery.body, delivery.signature, ['old-secret-0123456789', HOOK_SECRET])).toBe(true);
    expect(await verifyWebhook(delivery.body + ' ', delivery.signature, HOOK_SECRET)).toBe(false);
    expect(await verifyWebhook(delivery.body, delivery.signature, 'another-secret-0123456789')).toBe(false);
    expect(await verifyWebhook(delivery.body, null, HOOK_SECRET)).toBe(false);
    // Too old: a replay.
    const old = await signWebhook(delivery.body, HOOK_SECRET, Date.now() - 10 * 60_000);
    expect(await verifyWebhook(delivery.body, old, HOOK_SECRET)).toBe(false);
    await until(() => hook.got.some((each) => each.event.type === 'document.saved'));
  });

  it('sends document.changed at most once per interval, naming everyone', async () => {
    const hook = await receiver();
    await start({ webhooks: [{ url: hook.url, secret: HOOK_SECRET, events: ['document.changed'] }], webhookOptions: { changedInterval: 400 } });
    const ann = await join('busy', 'editor', 'Ann');
    const bob = await join('busy', 'editor', 'Bob');
    await Promise.all([ann.synced, bob.synced]);
    for (let i = 0; i < 10; i++) {
      edit(ann.doc, `<p>Ann ${i}</p>`);
      edit(bob.doc, `<p>Ann ${i}</p><p>Bob ${i}</p>`);
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    await until(() => hook.got.length >= 1);
    await new Promise((resolve) => setTimeout(resolve, 900));
    const changed = hook.got.map((each) => each.event);
    // About 300 ms of typing: one event, perhaps two, never one per keystroke.
    expect(changed.length).toBeLessThanOrEqual(2);
    expect(changed.every((event) => event.type === 'document.changed')).toBe(true);
    const names = new Set(changed.flatMap((event) => event.users!.map((user) => user.name)));
    expect(names).toEqual(new Set(['Ann', 'Bob']));
  });

  it('reports refused changes and rooms that empty', async () => {
    const hook = await receiver();
    await start({ webhooks: [{ url: hook.url, secret: HOOK_SECRET, events: ['change.refused', 'room.empty'] }] });
    await server.documents.set('rv', '<p>Read only</p>');
    const vic = await join('rv', 'viewer', 'Vic');
    await vic.synced;
    edit(vic.doc, '<p>Changed</p>');
    expect((await vic.closed).code).toBe(4409);
    await until(() => hook.got.some((each) => each.event.type === 'change.refused') && hook.got.some((each) => each.event.type === 'room.empty'));
    expect(hook.got.find((each) => each.event.type === 'change.refused')!.event).toMatchObject({
      room: 'rv',
      users: [{ id: 'vic', name: 'Vic', role: 'viewer' }],
      reason: 'viewers cannot edit'
    });
  });

  it('retries a failed delivery with the same id, and gives up on one that will never succeed', async () => {
    const hook = await receiver((event, tries) => (event.type === 'document.saved' ? 404 : tries < 3 ? 503 : 204));
    const failed: string[] = [];
    await start({
      webhooks: [{ url: hook.url, secret: HOOK_SECRET }],
      webhookOptions: { changedInterval: 10, onError: (event) => failed.push(event.type) },
      storage: memoryStorage()
    });
    await server.documents.set('retry', '<p>x</p>');
    // 1 s, then 5 s before the third try.
    await until(() => hook.got.some((each) => each.event.type === 'document.changed'), 12_000);
    const id = hook.got.find((each) => each.event.type === 'document.changed')!.event.id;
    expect(hook.tries.get(id)).toBe(3);
    // A 404 is not tried again.
    await until(() => failed.includes('document.saved'));
    const saved = Array.from(hook.tries.entries()).filter(([key]) => !hook.got.some((each) => each.event.id === key));
    expect(saved.every(([, n]) => n === 1)).toBe(true);
  }, 20_000);

  it('refuses webhook settings that cannot work', () => {
    expect(() => createCollabServer({ secret: SECRET, webhooks: [{ url: 'not a url', secret: HOOK_SECRET }] })).toThrow(/not a URL/);
    expect(() => createCollabServer({ secret: SECRET, webhooks: [{ url: 'ftp://x/', secret: HOOK_SECRET }] })).toThrow(/http/);
    expect(() => createCollabServer({ secret: SECRET, webhooks: [{ url: 'https://x/', secret: 'short' }] })).toThrow(/16 characters/);
    expect(() =>
      createCollabServer({ secret: SECRET, webhooks: [{ url: 'https://x/', secret: HOOK_SECRET, events: ['nope' as never] }] })
    ).toThrow(/unknown webhook event/);
  });
});
