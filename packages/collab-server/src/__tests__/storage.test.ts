// The storage adapters that need no files: a key-value store (Redis, S3, R2...) and Postgres, through fakes that
// behave as those clients do.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { keyValueStorage, packRoom, postgresStorage, unpackRoom, type SqlQueryable } from '../storage';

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

/** Enough of Postgres for the adapter's three statements, answering as `pg` does (bytea as a Buffer, jsonb parsed). */
function fakePostgres() {
  const tables = new Map<string, Map<string, { doc: Buffer; owners: unknown }>>();
  const statements: string[] = [];
  let down = false;
  const db: SqlQueryable & { statements: string[]; tables: typeof tables; setDown(value: boolean): void } = {
    statements,
    tables,
    setDown: (value) => (down = value),
    async query(text, values = []) {
      if (down) throw new Error('connection refused');
      statements.push(text.split(/\s+/).slice(0, 3).join(' '));
      const create = /^CREATE TABLE IF NOT EXISTS (\S+)/.exec(text);
      if (create) {
        if (!tables.has(create[1])) tables.set(create[1], new Map());
        return { rows: [] };
      }
      const select = /FROM (\S+) WHERE/.exec(text);
      const insert = /^INSERT INTO (\S+)/.exec(text);
      const table = tables.get((select ?? insert)![1]);
      if (!table) throw new Error('relation does not exist');
      if (select) {
        const row = table.get(values[0] as string);
        return { rows: row ? [row] : [] };
      }
      expect(Buffer.isBuffer(values[1])).toBe(true);
      table.set(values[0] as string, { doc: Buffer.from(values[1] as Buffer), owners: JSON.parse(values[2] as string) });
      return { rows: [] };
    }
  };
  return db;
}

describe('postgresStorage', () => {
  it('creates its table once, then upserts and reads one row a room', async () => {
    const db = fakePostgres();
    const storage = postgresStorage(db);
    expect(await storage.load('doc')).toBeNull();
    await storage.store('doc', sample());
    await storage.store('doc', { ...sample(), owners: [[1, 'cat']] });
    const loaded = await storage.load('doc');
    expect(textOf(loaded!.update)).toBe('hello é 🙂');
    expect(loaded!.owners).toEqual([[1, 'cat']]);
    expect(db.statements.filter((s) => s.startsWith('CREATE'))).toHaveLength(1);
    expect(db.tables.get('editora_rooms')!.size).toBe(1);
  });

  it('tries creating the table again after the database was down', async () => {
    const db = fakePostgres();
    const storage = postgresStorage(db, { table: 'collab.rooms' });
    db.setDown(true);
    await expect(storage.load('doc')).rejects.toThrow('connection refused');
    db.setDown(false);
    await storage.store('doc', sample());
    expect(db.tables.get('collab.rooms')!.size).toBe(1);
  });

  it('leaves the table to your migrations with createTable: false, and refuses a table name that is not plain', async () => {
    const db = fakePostgres();
    db.tables.set('editora_rooms', new Map());
    await postgresStorage(db, { createTable: false }).store('doc', sample());
    expect(db.statements.some((s) => s.startsWith('CREATE'))).toBe(false);
    expect(() => postgresStorage(db, { table: 'rooms; DROP TABLE users' })).toThrow('not a plain table name');
  });

  it('reads bytea given in its hex form, as drivers that do not parse it give it', async () => {
    const room = sample();
    const hex = `\\x${Buffer.from(room.update).toString('hex')}`;
    const db: SqlQueryable = { query: async (text) => ({ rows: text.startsWith('SELECT') ? [{ doc: hex, owners: '[[7,"dee"]]' }] : [] }) };
    const loaded = await postgresStorage(db).load('doc');
    expect(textOf(loaded!.update)).toBe('hello é 🙂');
    expect(loaded!.owners).toEqual([[7, 'dee']]);
  });
});
