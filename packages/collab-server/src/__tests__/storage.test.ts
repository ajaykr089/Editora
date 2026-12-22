// The storage adapters that need no files: a key-value store (Redis, S3, R2...) and Postgres, through fakes that
// behave as those clients do.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { keyValueStorage, packRoom, postgresStorage, unpackRoom, type SqlQueryable } from '../storage';
import { fakePostgres } from './helpers';

const sample = () => {
  const doc = new Y.Doc();
  doc.getText('t').insert(0, 'hello é 🙂');
  return { update: Y.encodeStateAsUpdate(doc), owners: [[123, 'ann'], [456, 'ben']] as Array<[number, string]> };
};
const textOf = (update: Uint8Array) => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  return doc.getText('t').toString();
};

describe('packing a room into one value', () => {
  it('round-trips the document and its owners', () => {
    const room = sample();
    const back = unpackRoom(packRoom(room));
    expect(textOf(back.update)).toBe('hello é 🙂');
    expect(back.owners).toEqual(room.owners);
  });

  it('refuses a value that is not a stored room, or is cut short', () => {
    expect(() => unpackRoom(new TextEncoder().encode('{"some":"json"}'))).toThrow('not a stored Editora room');
    expect(() => unpackRoom(packRoom(sample()).subarray(0, 12))).toThrow('cut short');
  });
});

describe('keyValueStorage', () => {
  it('stores each room under its prefixed key, as bytes', async () => {
    const values = new Map<string, Uint8Array | string>();
    const storage = keyValueStorage({ get: async (k) => values.get(k) as Uint8Array, set: async (k, v) => values.set(k, v) });
    expect(await storage.load('doc/1')).toBeNull();
    await storage.store('doc/1', sample());
    expect([...values.keys()]).toEqual(['editora:doc/1']);
    expect(values.get('editora:doc/1')).toBeInstanceOf(Uint8Array);
    const loaded = await storage.load('doc/1');
    expect(textOf(loaded!.update)).toBe('hello é 🙂');
    expect(loaded!.owners).toEqual(sample().owners);
  });

  it('merges a save with a value another server wrote, instead of writing over it', async () => {
    const values = new Map<string, Uint8Array | string>();
    const store = {
      get: async (k: string) => values.get(k) as Uint8Array,
      set: async (k: string, v: Uint8Array | string) => values.set(k, v)
    };
    const a = keyValueStorage(store);
    const b = keyValueStorage(store);
    await a.load('doc');
    await b.load('doc');
    expect(await a.store('doc', typing('A', 1))).toBeUndefined();
    const merged = await b.store('doc', typing('B', 2));
    expect(textIn(merged as { update: Uint8Array })).toMatch(/^(AB|BA)$/);
    expect(await b.store('doc', merged as { update: Uint8Array })).toBeUndefined(); // its own value: nothing to merge
  });

  it('works with stores that keep only strings, and with stores that give back an ArrayBuffer', async () => {
    const strings = new Map<string, string>();
    const asText = keyValueStorage({ get: async (k) => strings.get(k) ?? null, set: async (k, v) => strings.set(k, v as string) }, { encoding: 'base64', prefix: 'rooms/' });
    await asText.store('a', sample());
    expect(typeof strings.get('rooms/a')).toBe('string');
    expect(textOf((await asText.load('a'))!.update)).toBe('hello é 🙂');

    const buffers = new Map<string, ArrayBuffer>();
    const asBuffer = keyValueStorage({ get: async (k) => buffers.get(k), set: async (k, v) => buffers.set(k, (v as Uint8Array).slice().buffer) });
    await asBuffer.store('a', sample());
    expect(textOf((await asBuffer.load('a'))!.update)).toBe('hello é 🙂');
  });
});

const textIn = (state: { update: Uint8Array } | null) => (state ? textOf(state.update) : null);
/** A change typing `text` at the start, by a client of its own. */
const typing = (text: string, client: number) => {
  const doc = new Y.Doc();
  doc.clientID = client;
  doc.getText('t').insert(0, text);
  return {
    update: Y.encodeStateAsUpdate(doc),
    owners: [[client, `user-${client}`]] as Array<[number, string]>
  };
};

describe('postgresStorage', () => {
  it('creates its tables once, then saves and reads one row a room', async () => {
    const db = fakePostgres();
    const storage = postgresStorage(db);
    expect(await storage.load('doc')).toBeNull();
    await storage.store('doc', sample());
    await storage.store('doc', { ...sample(), owners: [[1, 'cat']] });
    const loaded = await storage.load('doc');
    expect(textOf(loaded!.update)).toBe('hello é 🙂');
    expect(loaded!.owners).toEqual([[1, 'cat']]);
    expect(db.statements.filter((s) => s.startsWith('CREATE TABLE'))).toHaveLength(2);
    expect(db.tables.get('editora_rooms')!.size).toBe(1);
  });

  it('tries creating the tables again after the database was down', async () => {
    const db = fakePostgres();
    const storage = postgresStorage(db, { table: 'collab.rooms' });
    db.setDown(true);
    await expect(storage.load('doc')).rejects.toThrow('connection refused');
    db.setDown(false);
    expect(await storage.load('doc')).toBeNull();
    await storage.store('doc', sample());
    expect(db.tables.get('collab.rooms')!.size).toBe(1);
    expect(db.changes.has('collab.rooms_changes')).toBe(true);
  });

  it('leaves the tables to your migrations with createTable: false, and refuses a table name that is not plain', async () => {
    const db = fakePostgres();
    db.tables.set('editora_rooms', new Map());
    db.changes.set('editora_rooms_changes', []);
    const storage = postgresStorage(db, { createTable: false });
    await storage.load('doc');
    await storage.store('doc', sample());
    expect(db.statements.some((s) => s.startsWith('CREATE') || s.startsWith('ALTER'))).toBe(false);
    expect(() => postgresStorage(db, { table: 'rooms; DROP TABLE users' })).toThrow('not a plain table name');
  });

  it('reads bytea given in its hex form, as drivers that do not parse it give it', async () => {
    const room = sample();
    const hex = `\\x${Buffer.from(room.update).toString('hex')}`;
    const db: SqlQueryable = {
      query: async (text) => ({
        rows: text.startsWith('SELECT doc') ? [{ doc: hex, owners: '[[7,"dee"]]', version: '3' }] : text.startsWith('SELECT') ? [{ until: null, doc: null }] : []
      })
    };
    const loaded = await postgresStorage(db, { createTable: false }).load('doc');
    expect(textOf(loaded!.update)).toBe('hello é 🙂');
    expect(loaded!.owners).toEqual([[7, 'dee']]);
  });

  it('keeps each change until the room is saved, so a server that dies loses none', async () => {
    const db = fakePostgres();
    const before = postgresStorage(db);
    await before.load('doc');
    await before.append!('doc', typing('one ', 1));
    await before.append!('doc', typing('two ', 2));
    // The server dies here, without saving. The next one finds both changes.
    const after = postgresStorage(db);
    const loaded = await after.load('doc');
    expect(textIn(loaded)).toMatch(/^(one two |two one )$/);
    expect(loaded!.owners).toEqual(
      expect.arrayContaining([
        [1, 'user-1'],
        [2, 'user-2']
      ])
    );
    // Saving the room drops the changes it now holds, once other servers have had a minute to read them.
    await before.load('doc');
    await before.store('doc', loaded!);
    expect(db.changes.get('editora_rooms_changes')!.length).toBe(2);
    db.wait(61_000);
    await before.store('doc', loaded!);
    expect(db.changes.get('editora_rooms_changes')!.length).toBe(0);
  });

  it("hands each server the other servers' changes, never its own, once", async () => {
    const db = fakePostgres();
    const a = postgresStorage(db);
    const b = postgresStorage(db);
    await a.load('doc');
    await b.load('doc');
    await b.poll!(['doc']);
    await a.append!('doc', typing('from a', 1));
    await a.append!('other', typing('elsewhere', 3));
    const seen = await b.poll!(['doc']);
    expect(seen.map((item) => [item.room, textIn(item.change)])).toEqual([['doc', 'from a']]);
    expect(await a.poll!(['doc'])).toEqual([]);
    expect(await b.poll!(['doc'])).toEqual([]); // already handed over, though still in the look-back
  });

  it('merges a save with what another server saved meanwhile, and says so', async () => {
    const db = fakePostgres();
    const a = postgresStorage(db);
    const b = postgresStorage(db);
    await a.load('doc');
    await b.load('doc');
    expect(await a.store('doc', typing('A', 1))).toBeUndefined();
    const merged = await b.store('doc', typing('B', 2));
    expect(textIn(merged as { update: Uint8Array })).toMatch(/^(AB|BA)$/);
    expect(textIn(await postgresStorage(db).load('doc'))).toBe(textIn(merged as { update: Uint8Array }));
    // a's next save, from its own copy, merges b's in too.
    const again = await a.store('doc', typing('A', 1));
    expect(textIn(again as { update: Uint8Array })).toBe(textIn(merged as { update: Uint8Array }));
  });
});
