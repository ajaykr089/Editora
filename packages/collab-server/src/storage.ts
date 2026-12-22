import type { PersistedRoom, RoomStorage } from './room';

/** Keeps documents in memory only (lost on restart): for development and tests. */
export function memoryStorage(): RoomStorage & { rooms: Map<string, PersistedRoom> } {
  const rooms = new Map<string, PersistedRoom>();
  return {
    rooms,
    async load(room) {
      return rooms.get(room) ?? null;
    },
    async store(room, state) {
      rooms.set(room, state);
    }
  };
}

/**
 * A key-value store: Redis, S3, R2, Upstash, a database table, anything that keeps a value under a key. Values go in
 * as bytes; `get` may hand them back as bytes or as the base64 string `set` was given when `encoding` is `base64`.
 */
export interface KeyValueStore {
  get(key: string): Promise<Uint8Array | ArrayBuffer | string | null | undefined>;
  set(key: string, value: Uint8Array | string): Promise<unknown>;
}

export interface KeyValueStorageOptions {
  /** Put before each room's name in its key. Default `editora:`. */
  prefix?: string;
  /** `base64` for stores that keep only strings. Default `binary`. */
  encoding?: 'binary' | 'base64';
}

const MAGIC = [0x45, 0x44, 0x52, 0x31]; // "EDR1"

/** One room as one value, so a store writes it whole or not at all: magic, owners' length, owners, document. */
export function packRoom(state: PersistedRoom): Uint8Array {
  const owners = new TextEncoder().encode(JSON.stringify(state.owners ?? []));
  const out = new Uint8Array(8 + owners.length + state.update.length);
  out.set(MAGIC, 0);
  new DataView(out.buffer).setUint32(4, owners.length);
  out.set(owners, 8);
  out.set(state.update, 8 + owners.length);
  return out;
}

export function unpackRoom(bytes: Uint8Array): PersistedRoom {
  if (bytes.length < 8 || MAGIC.some((value, i) => bytes[i] !== value)) throw new Error('not a stored Editora room');
  const length = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4);
  if (8 + length > bytes.length) throw new Error('stored Editora room is cut short');
  const owners = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length))) as PersistedRoom['owners'];
  return { update: bytes.slice(8 + length), owners: Array.isArray(owners) ? owners : [] };
}

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};
const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** Keeps each room's document as one value in a key-value store you pass in (see the README for Redis and S3). */
export function keyValueStorage(store: KeyValueStore, options: KeyValueStorageOptions = {}): RoomStorage {
  const prefix = options.prefix ?? 'editora:';
  const base64 = options.encoding === 'base64';
  return {
    async load(room) {
      const value = await store.get(prefix + room);
      if (value === null || value === undefined) return null;
      if (typeof value === 'string') return unpackRoom(fromBase64(value));
      return unpackRoom(value instanceof Uint8Array ? value : new Uint8Array(value));
    },
    async store(room, state) {
      const packed = packRoom(state);
      await store.set(prefix + room, base64 ? toBase64(packed) : packed);
    }
  };
}

/** What `postgresStorage` needs of a client: `query` as `pg`'s Pool and Client have it (and pg-compatible drivers). */
export interface SqlQueryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export interface PostgresStorageOptions {
  /** Table to keep rooms in. Default `editora_rooms`. A schema can be named: `collab.rooms`. */
  table?: string;
  /** Create the table on first use if it is missing. Default true; set false to manage it in your migrations. */
  createTable?: boolean;
}

/**
 * Keeps documents in Postgres, one row a room, through a `pg` Pool (or anything with the same `query`). The table:
 * `name text primary key, doc bytea not null, owners jsonb not null, updated_at timestamptz not null`.
 */
export function postgresStorage(db: SqlQueryable, options: PostgresStorageOptions = {}): RoomStorage {
  const table = options.table ?? 'editora_rooms';
  if (!/^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/i.test(table)) throw new Error(`postgresStorage: "${table}" is not a plain table name`);
  let ready: Promise<unknown> | null = options.createTable === false ? Promise.resolve() : null;
  const prepare = () =>
    (ready ??= db
      .query(
        `CREATE TABLE IF NOT EXISTS ${table} (name text PRIMARY KEY, doc bytea NOT NULL, owners jsonb NOT NULL DEFAULT '[]', updated_at timestamptz NOT NULL DEFAULT now())`
      )
      .catch((error) => {
        ready = null; // Try again next time (the database may have been briefly down).
        throw error;
      }));
  // pg sends Buffers as bytea; other Uint8Arrays only in recent versions.
  const bytes = (value: Uint8Array): unknown =>
    typeof Buffer !== 'undefined' ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : value;
  return {
    async load(room) {
      await prepare();
      const { rows } = await db.query(`SELECT doc, owners FROM ${table} WHERE name = $1`, [room]);
      const row = rows[0];
      if (!row) return null;
      const doc = row.doc as Uint8Array | string;
      // Drivers that do not parse bytea give its hex form.
      const update = typeof doc === 'string' ? Uint8Array.from(doc.replace(/^\\x/, '').match(/../g) ?? [], (h) => parseInt(h, 16)) : new Uint8Array(doc);
      const owners = typeof row.owners === 'string' ? JSON.parse(row.owners) : row.owners;
      return { update, owners: Array.isArray(owners) ? owners : [] };
    },
    async store(room, state) {
      await prepare();
      await db.query(
        `INSERT INTO ${table} (name, doc, owners, updated_at) VALUES ($1, $2, $3::jsonb, now())
         ON CONFLICT (name) DO UPDATE SET doc = EXCLUDED.doc, owners = EXCLUDED.owners, updated_at = now()`,
        [room, bytes(state.update), JSON.stringify(state.owners ?? [])]
      );
    }
  };
}
