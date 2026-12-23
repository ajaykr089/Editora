// The Cloudflare build's parts that run without the Workers runtime: chunked room storage and the admin API.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import worker, { CollabRoom, durableStorage, type CollabEnv } from '../cloudflare';
import { verifyWebhook } from '../webhooks';
import { createToken } from '../token';

/** Durable Object storage in memory, with the per-call key limit the real one has. */
function fakeStorage() {
  const data = new Map<string, unknown>();
  const storage = {
    data,
    async get(key: string | string[]) {
      if (Array.isArray(key)) {
        if (key.length > 128) throw new Error('too many keys');
        return new Map(key.filter((k) => data.has(k)).map((k) => [k, structuredClone(data.get(k))]));
      }
      return structuredClone(data.get(key));
    },
    async put(entries: Record<string, unknown>) {
      if (Object.keys(entries).length > 128) throw new Error('too many keys');
      for (const [k, v] of Object.entries(entries)) data.set(k, structuredClone(v));
    },
    async delete(keys: string[]) {
      if (keys.length > 128) throw new Error('too many keys');
      keys.forEach((k) => data.delete(k));
    },
    async list({ prefix = '' }: { prefix?: string }) {
      return new Map([...data].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, structuredClone(v)]));
    },
    async deleteAll() {
      data.clear();
    }
  };
  return storage;
}

/** A change typing `text`, by a client of its own. */
const typing = (text: string, client: number) => {
  const doc = new Y.Doc();
  doc.clientID = client;
  doc.getText('t').insert(0, text);
  return { update: Y.encodeStateAsUpdate(doc), owners: [[client, `user-${client}`]] as Array<[number, string]> };
};
const textOf = (update: Uint8Array) => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  return doc.getText('t').toString();
};

const bytes = (n: number, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) % 251);

describe('room storage on Durable Objects', () => {
  it('stores and loads a document of any size, with its owners', async () => {
    const raw = fakeStorage();
    const storage = durableStorage(raw as never);
    expect(await storage.load('r')).toBeNull();
    for (const size of [0, 10, 120 * 1024, 120 * 1024 + 1, 5 * 1024 * 1024]) {
      const update = bytes(size, size);
      await storage.store('r', { update, owners: [[7, 'ann']] });
      const loaded = await storage.load('r');
      expect(loaded?.update.byteLength).toBe(size);
      expect(Buffer.from(loaded!.update).equals(Buffer.from(update))).toBe(true);
      expect(loaded?.owners).toEqual([[7, 'ann']]);
    }
  });

  it('keeps each change until the next save, so an object reset before saving loses none', async () => {
    const raw = fakeStorage();
    const before = durableStorage(raw as never);
    await before.load('r');
    await before.store('r', typing('saved ', 1));
    await before.append!('r', typing('one ', 2));
    // A change bigger than one stored value is kept in chunks.
    const big = 'x'.repeat(300 * 1024);
    await before.append!('r', typing(big, 3));
    // Reset here (a deploy): the next object finds the save and both changes.
    const after = durableStorage(raw as never);
    const loaded = await after.load('r');
    expect(textOf(loaded!.update)).toHaveLength('saved one '.length + big.length);
    expect(loaded!.owners).toEqual(expect.arrayContaining([[2, 'user-2'], [3, 'user-3']]));
    await after.store('r', loaded!);
    expect(Array.from(raw.data.keys()).filter((k) => k.startsWith('c:'))).toEqual([]);
    expect(textOf((await durableStorage(raw as never).load('r'))!.update)).toBe(textOf(loaded!.update));
  });

  it('leaves out a change whose chunks did not all land', async () => {
    const raw = fakeStorage();
    const storage = durableStorage(raw as never);
    await storage.load('r');
    await storage.append!('r', typing('kept', 1));
    const put = raw.put;
    raw.put = async () => {
      throw new Error('evicted');
    };
    await expect(storage.append!('r', typing('y'.repeat(300 * 1024), 2))).rejects.toThrow('evicted');
    raw.put = put;
    // Only the second chunk of a two-chunk change: as if the first was lost.
    await put({ 'c:000000000009:1': new Uint8Array([1, 2, 3]) });
    expect(textOf((await durableStorage(raw as never).load('r'))!.update)).toBe('kept');
  });

  it('removes the previous save once the new one is whole', async () => {
    const raw = fakeStorage();
    const storage = durableStorage(raw as never);
    await storage.store('r', { update: bytes(400 * 1024), owners: [] });
    await storage.store('r', { update: bytes(10), owners: [] });
    expect(Array.from(raw.data.keys()).sort()).toEqual(['g2:0', 'meta']);
  });

  it('keeps the previous save when a save is cut off half-way', async () => {
    const raw = fakeStorage();
    const storage = durableStorage(raw as never);
    const first = bytes(300 * 1024, 3);
    await storage.store('r', { update: first, owners: [] });
    const put = raw.put;
    let calls = 0;
    raw.put = async (entries) => {
      if (++calls === 1) {
        // The first chunk lands, then the object is evicted.
        await put(Object.fromEntries(Object.entries(entries).slice(0, 1)));
        throw new Error('evicted');
      }
      return put(entries);
    };
    await expect(storage.store('r', { update: bytes(300 * 1024, 9), owners: [] })).rejects.toThrow('evicted');
    raw.put = put;
    const loaded = await storage.load('r');
    expect(Buffer.from(loaded!.update).equals(Buffer.from(first))).toBe(true);
  });
});

function fakeEnv(adminToken = 'admin-token-0123456789abcdef0123456789'): CollabEnv {
  const kv = new Map<string, string>();
  return {
    ADMIN_TOKEN: adminToken,
    PROJECTS: {
      async get(key: string, type?: string) {
        const value = kv.get(key);
        return value === undefined ? null : type === 'json' ? JSON.parse(value) : value;
      },
      async put(key: string, value: string) {
        kv.set(key, value);
      },
      async delete(key: string) {
        kv.delete(key);
      },
      // As KV lists: in key order, `limit` at a time, with an opaque cursor.
      async list({ prefix = '', limit = 1000, cursor }: { prefix?: string; limit?: number; cursor?: string }) {
        const keys = Array.from(kv.keys()).filter((key) => key.startsWith(prefix)).sort();
        const start = cursor ? Number(atob(cursor)) : 0;
        const page = keys.slice(start, start + limit);
        const complete = start + limit >= keys.length;
        return { keys: page.map((name) => ({ name })), list_complete: complete, ...(!complete && { cursor: btoa(String(start + limit)) }) };
      }
    } as never,
    ROOMS: {} as never
  };
}

/** A Durable Object namespace that runs real CollabRoom objects, each with storage in memory. */
function roomsOf(env: CollabEnv) {
  const objects = new Map<string, { room: CollabRoom; storage: ReturnType<typeof fakeStorage> }>();
  env.ROOMS = {
    idFromName: (name: string) => name,
    get: (id: string) => ({
      fetch: async (request: Request) => {
        let object = objects.get(id);
        if (!object) {
          const storage = fakeStorage();
          object = { room: new CollabRoom({ storage, blockConcurrencyWhile: (fn: () => Promise<unknown>) => fn() } as never, env), storage };
          objects.set(id, object);
        }
        return object.room.fetch(request);
      }
    })
  } as never;
  return objects;
}

describe('admin API', () => {
  const call = (env: CollabEnv, method: string, path: string, body?: unknown, token = env.ADMIN_TOKEN) =>
    worker.fetch(
      new Request(`https://collab.example.com${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      env
    );

  it('is off without an admin token of 32+ characters, and refuses a wrong one', async () => {
    expect((await call(fakeEnv('short'), 'GET', '/admin/projects/x')).status).toBe(503);
    expect((await call(fakeEnv(), 'GET', '/admin/projects/x', undefined, 'wrong-token-0123456789abcdef0123456789')).status).toBe(401);
  });

  it('creates a project, shows its secret once, and never again', async () => {
    const env = fakeEnv();
    const created = await (await call(env, 'POST', '/admin/projects', { name: 'Acme', limits: { maxConnections: 5, bogus: 1 }, allowedOrigins: ['https://app.acme.com', 'javascript:x'] })).json();
    expect(created.secret).toMatch(/^[0-9a-f]{64}$/);
    expect(created.websocketUrl).toBe(`wss://collab.example.com/v1/${created.id}`);
    expect(created.limits).toEqual({ maxConnections: 5 });
    expect(created.allowedOrigins).toEqual(['https://app.acme.com']);
    const read = await (await call(env, 'GET', `/admin/projects/${created.id}`)).json();
    expect(read.secrets).toBe(1);
    expect(JSON.stringify(read)).not.toContain(created.secret);
  });

  it('rotates a secret, keeps the previous one until it is retired', async () => {
    const env = fakeEnv();
    const { id } = await (await call(env, 'POST', '/admin/projects', { name: 'Acme' })).json();
    expect((await (await call(env, 'POST', `/admin/projects/${id}/secrets`)).json()).valid).toBe(2);
    expect((await (await call(env, 'POST', `/admin/projects/${id}/secrets`)).json()).valid).toBe(2);
    expect((await (await call(env, 'DELETE', `/admin/projects/${id}/secrets/previous`)).json()).valid).toBe(1);
  });

  it('updates and deletes a project', async () => {
    const env = fakeEnv();
    const { id } = await (await call(env, 'POST', '/admin/projects', { name: 'Acme' })).json();
    const patched = await (await call(env, 'PATCH', `/admin/projects/${id}`, { name: 'Acme 2', disabled: true })).json();
    expect(patched).toMatchObject({ name: 'Acme 2', disabled: true });
    expect((await call(env, 'DELETE', `/admin/projects/${id}`)).status).toBe(200);
    expect((await call(env, 'GET', `/admin/projects/${id}`)).status).toBe(404);
  });

  it('takes the token from the handshake header and passes the room the claims, not the token', async () => {
    const env = fakeEnv();
    const forwarded: Request[] = [];
    env.ROOMS = {
      idFromName: (name: string) => name,
      get: () => ({ fetch: async (request: Request) => (forwarded.push(request), new Response('room')) })
    } as never;
    const project = await (await call(env, 'POST', '/admin/projects', { name: 'Acme' })).json();
    const value = await createToken(project.secret, { sub: 'ann', name: 'Ann', role: 'editor', room: 'doc' });
    const response = await worker.fetch(
      new Request(`https://collab.example.com/v1/${project.id}/doc?token=ignored`, {
        headers: { upgrade: 'websocket', 'sec-websocket-protocol': `editora-collab, editora-token.${value}` }
      }),
      env
    );
    expect(await response.text()).toBe('room');
    const [request] = forwarded;
    expect(request.headers.get('sec-websocket-protocol')).toBe('editora-collab');
    expect(new URL(request.url).searchParams.has('token')).toBe(false);
    expect(JSON.parse(request.headers.get('x-editora-claims') ?? '{}')).toMatchObject({ sub: 'ann', role: 'editor' });
  });

  it('answers plain HTTP on the connection path with 426', async () => {
    const env = fakeEnv();
    const response = await worker.fetch(new Request('https://collab.example.com/v1/prj_x/room'), env);
    expect(response.status).toBe(426);
  });
});

describe('document API on the hosted service', () => {
  const adminCall = (env: CollabEnv, method: string, path: string, body?: unknown) =>
    worker.fetch(
      new Request(`https://collab.example.com${path}`, {
        method,
        headers: { authorization: `Bearer ${env.ADMIN_TOKEN}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      env
    );
  const apiCall = async (env: CollabEnv, key: string | null, method: string, path: string, body?: unknown) => {
    const response = await worker.fetch(
      new Request(`https://collab.example.com/api/${path}`, {
        method,
        headers: { ...(key && { authorization: `Bearer ${key}` }), 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      }),
      env
    );
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };
  async function project(env: CollabEnv, extra: Record<string, unknown> = {}) {
    return (await (await adminCall(env, 'POST', '/admin/projects', { name: 'Acme', ...extra })).json()) as {
      id: string;
      apiKey: string;
      apiUrl: string;
      secret: string;
    };
  }

  it('gives a new project an API key, once, and rotates it like a secret', async () => {
    const env = fakeEnv();
    const created = await project(env);
    expect(created.apiKey).toMatch(/^ek_[0-9a-f]{64}$/);
    expect(created.apiUrl).toBe(`https://collab.example.com/api/${created.id}`);
    const read = await (await adminCall(env, 'GET', `/admin/projects/${created.id}`)).json();
    expect(read.apiKeys).toBe(1);
    expect(JSON.stringify(read)).not.toContain(created.apiKey);
    const rotated = await (await adminCall(env, 'POST', `/admin/projects/${created.id}/api-keys`)).json();
    expect(rotated.valid).toBe(2);
    roomsOf(env);
    expect((await apiCall(env, created.apiKey, 'GET', `${created.id}/rooms/doc`)).status).toBe(404); // valid, no document
    expect((await apiCall(env, rotated.apiKey, 'GET', `${created.id}/rooms/doc`)).status).toBe(404);
    await adminCall(env, 'DELETE', `/admin/projects/${created.id}/api-keys/previous`);
    // The project cache in the Worker keeps the old key for up to 30 s; a new isolate does not.
  });

  it('needs the project\'s API key, not its signing secret or another project\'s key', async () => {
    const env = fakeEnv();
    roomsOf(env);
    const acme = await project(env);
    const other = await project(env);
    expect((await apiCall(env, null, 'GET', `${acme.id}/rooms/doc`)).status).toBe(401);
    expect((await apiCall(env, acme.secret, 'GET', `${acme.id}/rooms/doc`)).status).toBe(401);
    expect((await apiCall(env, other.apiKey, 'GET', `${acme.id}/rooms/doc`)).status).toBe(401);
    expect((await apiCall(env, acme.apiKey, 'GET', `prj_none/rooms/doc`)).status).toBe(404);
  });

  it('reads, replaces, suggests, lists and deletes documents through the room objects', async () => {
    const env = fakeEnv();
    const objects = roomsOf(env);
    const { id, apiKey } = await project(env);
    const room = (name: string) => `${id}/rooms/${encodeURIComponent(name)}`;
    const put = await apiCall(env, apiKey, 'PUT', room('team/plan'), { html: '<h1>Plan</h1><p>Ship it.</p>' });
    expect(put).toMatchObject({ status: 200, body: { changed: true } });
    const got = await apiCall(env, apiKey, 'GET', room('team/plan'));
    expect(got.body).toMatchObject({ html: '<h1>Plan</h1><p>Ship it.</p>', text: 'Plan\nShip it.', version: put.body.version });
    // Saved at once in the room's own storage, since nobody is connected.
    expect(Array.from(objects.get(`${id}/team/plan`)!.storage.data.keys())).toContain('meta');
    const suggested = await apiCall(env, apiKey, 'POST', `${room('team/plan')}/suggest`, {
      html: '<h1>Plan</h1><p>Ship it today.</p>',
      author: { id: 'ai', name: 'Assistant' }
    });
    expect(suggested.status).toBe(200);
    expect((await apiCall(env, apiKey, 'GET', room('team/plan'))).body.html).toMatch(/data-track-author="Assistant"[^>]*> today</);
    expect((await apiCall(env, apiKey, 'PUT', room('team/plan'), { html: '<p>x</p>', version: put.body.version })).status).toBe(409);
    await apiCall(env, apiKey, 'PUT', room('team/notes'), { html: '<p>Notes</p>' });
    await apiCall(env, apiKey, 'PUT', room('other'), { html: '<p>Other</p>' });
    const first = await apiCall(env, apiKey, 'GET', `${id}/rooms?prefix=team/&limit=1`);
    expect(first.body.rooms).toEqual(['team/notes']);
    const second = await apiCall(env, apiKey, 'GET', `${id}/rooms?prefix=team/&limit=1&after=${encodeURIComponent(first.body.next)}`);
    expect(second.body).toEqual({ rooms: ['team/plan'] });
    expect((await apiCall(env, apiKey, 'DELETE', room('team/plan'))).status).toBe(204);
    expect((await apiCall(env, apiKey, 'GET', room('team/plan'))).status).toBe(404);
    expect(objects.get(`${id}/team/plan`)!.storage.data.size).toBe(0);
    expect((await apiCall(env, apiKey, 'GET', `${id}/rooms?prefix=team/`)).body.rooms).toEqual(['team/notes']);
  });

  it('refuses a disabled project, bad bodies and webhooks that are not https', async () => {
    const env = fakeEnv();
    roomsOf(env);
    const { id, apiKey } = await project(env);
    expect((await apiCall(env, apiKey, 'PUT', `${id}/rooms/a`, 'oops' as never)).status).toBe(400);
    const bad = await adminCall(env, 'PATCH', `/admin/projects/${id}`, { webhooks: [{ url: 'http://hooks.acme.com/', secret: 'whsec-0123456789abcdef' }] });
    expect(bad.status).toBe(400);
    expect((await adminCall(env, 'PATCH', `/admin/projects/${id}`, { webhooks: [{ url: 'https://x/', secret: 'short' }] })).status).toBe(400);
    await adminCall(env, 'PATCH', `/admin/projects/${id}`, { disabled: true });
    expect((await apiCall(env, apiKey, 'GET', `${id}/rooms/a`)).status).toBe(403);
  });

  it('sends the project\'s webhooks from the room, signed, without showing their secrets again', async () => {
    const env = fakeEnv();
    roomsOf(env);
    const secret = 'whsec-0123456789abcdef';
    const { id, apiKey } = await project(env, { webhooks: [{ url: 'https://hooks.acme.com/editora', secret, events: ['document.saved', 'document.changed'] }] });
    const shown = await (await adminCall(env, 'GET', `/admin/projects/${id}`)).json();
    expect(shown.webhooks).toEqual([{ url: 'https://hooks.acme.com/editora', events: ['document.saved', 'document.changed'] }]);
    expect(JSON.stringify(shown)).not.toContain(secret);
    const sent: Array<{ url: string; body: string; signature: string }> = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith('https://hooks.acme.com/')) return realFetch(input, init);
      const headers = new Headers(init?.headers);
      sent.push({ url, body: String(init?.body), signature: headers.get('editora-signature') ?? '' });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      await apiCall(env, apiKey, 'PUT', `${id}/rooms/hooked`, { html: '<p>Hi</p>' });
      const deadline = Date.now() + 8000;
      while (!(sent.some((each) => each.body.includes('document.saved')) && sent.some((each) => each.body.includes('document.changed')))) {
        if (Date.now() > deadline) throw new Error(`webhooks not sent: ${JSON.stringify(sent)}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } finally {
      globalThis.fetch = realFetch;
    }
    for (const each of sent) expect(await verifyWebhook(each.body, each.signature, secret)).toBe(true);
    expect(JSON.parse(sent.find((each) => each.body.includes('document.changed'))!.body)).toMatchObject({
      room: 'hooked',
      users: [{ id: 'api', name: 'API', role: 'editor' }]
    });
  }, 15_000);
});
