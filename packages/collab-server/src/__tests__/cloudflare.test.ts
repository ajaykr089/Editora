// The Cloudflare build's parts that run without the Workers runtime: chunked room storage and the admin API.
import { describe, expect, it } from 'vitest';
import worker, { durableStorage, type CollabEnv } from '../cloudflare';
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
    }
  };
  return storage;
}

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
      }
    } as never,
    ROOMS: {} as never
  };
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
