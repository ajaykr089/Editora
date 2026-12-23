import * as Y from 'yjs';
import { pageOfNames, type ListRoomsOptions, type PersistedRoom, type RoomStorage } from './room';

/** One room from several stored copies or changes: everything in any of them, and each client id's first owner. */
export function mergeRooms(parts: PersistedRoom[]): PersistedRoom {
  const doc = new Y.Doc({ gc: true });
  const owners = new Map<number, string>();
  for (const part of parts) {
    Y.applyUpdate(doc, part.update);
    for (const [client, owner] of part.owners ?? []) if (!owners.has(client)) owners.set(client, owner);
  }
  const update = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return { update, owners: Array.from(owners) };
}

/** Runs each room's tasks one after another (and different rooms' side by side). */
export function serially(): <T>(room: string, task: () => Promise<T>) => Promise<T> {
  const queues = new Map<string, Promise<unknown>>();
  return (room, task) => {
    const run = (queues.get(room) ?? Promise.resolve()).catch(() => {}).then(task);
    queues.set(room, run);
    void run
      .catch(() => {})
      .then(() => {
        if (queues.get(room) === run) queues.delete(room);
      });
    return run;
  };
}

/** A quick fingerprint of bytes, to tell whether a stored value is the one this server wrote. */
function fingerprint(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193);
  return `${bytes.length}:${hash >>> 0}`;
}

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
    },
    async list(options) {
      return pageOfNames(rooms.keys(), options);
    },
    async delete(room) {
      rooms.delete(room);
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
  /** Optional, for the document API's delete. */
  delete?(key: string): Promise<unknown>;
  /** Optional, for the document API's list: every key that starts with `prefix`. */
  list?(prefix: string): Promise<string[]>;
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

/**
 * Keeps each room's document as one value in a key-value store you pass in (see the README for Redis and S3). A save
 * that finds a value another server wrote merges with it rather than writing over it; changes are not kept one by
 * one (a crash loses the last seconds), and two saves at the same moment can still miss each other: for more than
 * one server, use Postgres.
 */
export function keyValueStorage(store: KeyValueStore, options: KeyValueStorageOptions = {}): RoomStorage {
  const prefix = options.prefix ?? 'editora:';
  const base64 = options.encoding === 'base64';
  const inTurn = serially();
  // What this server last read or wrote for each room.
  const known = new Map<string, string>();
  const read = async (room: string): Promise<{ bytes: Uint8Array; state: PersistedRoom } | null> => {
    const value = await store.get(prefix + room);
    if (value === null || value === undefined) return null;
    const bytes = typeof value === 'string' ? fromBase64(value) : value instanceof Uint8Array ? value : new Uint8Array(value);
    return { bytes, state: unpackRoom(bytes) };
  };
  return {
    load: (room) =>
      inTurn(room, async () => {
        const found = await read(room);
        if (!found) return null;
        known.set(room, fingerprint(found.bytes));
        return found.state;
      }),
    store: (room, state) =>
      inTurn(room, async () => {
        let merged: PersistedRoom | undefined;
        const found = await read(room);
        if (found && fingerprint(found.bytes) !== known.get(room)) merged = mergeRooms([state, found.state]);
        const packed = packRoom(merged ?? state);
        await store.set(prefix + room, base64 ? toBase64(packed) : packed);
        known.set(room, fingerprint(packed));
        return merged;
      }),
    ...(store.list && {
      list: async (page: ListRoomsOptions) =>
        pageOfNames(
          (await store.list!(prefix + page.prefix)).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)),
          page
        )
    }),
    ...(store.delete && {
      delete: (room: string) =>
        inTurn(room, async () => {
          await store.delete!(prefix + room);
          known.delete(room);
        })
    })
  };
}

/** What `postgresStorage` needs of a client: `query` as `pg`'s Pool and Client have it (and pg-compatible drivers). */
export interface SqlQueryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

export interface PostgresStorageOptions {
  /**
   * Table to keep rooms in. Default `editora_rooms`. A schema can be named: `collab.rooms`. Changes waiting to be
   * merged into a room are kept in a second table, the same name with `_changes` after it.
   */
  table?: string;
  /** Create the tables on first use if they are missing. Default true; set false to manage them in your migrations. */
  createTable?: boolean;
}

/**
 * Keeps documents in Postgres through a `pg` Pool (or anything with the same `query`), for one server or several.
 * Each change is kept the moment it is accepted, so a server that dies loses nothing; servers read each other's
 * changes, so a room open on two of them stays in step; and saves merge with what another server saved.
 *
 * Tables (see the README for the SQL): `editora_rooms (name text primary key, doc bytea, owners jsonb, version bigint,
 * updated_at timestamptz)` and `editora_rooms_changes (id bigserial primary key, name text, server text, doc bytea,
 * owners jsonb, at timestamptz)`.
 */
export function postgresStorage(db: SqlQueryable, options: PostgresStorageOptions = {}): RoomStorage {
  const table = options.table ?? 'editora_rooms';
  if (!/^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)?$/i.test(table)) throw new Error(`postgresStorage: "${table}" is not a plain table name`);
  const changes = `${table}_changes`;
  const indexName = `${table.split('.').pop()}_changes_at`;
  let ready: Promise<unknown> | null = options.createTable === false ? Promise.resolve() : null;
  const prepare = () =>
    (ready ??= (async () => {
      await db.query(
        `CREATE TABLE IF NOT EXISTS ${table} (name text PRIMARY KEY, doc bytea NOT NULL, owners jsonb NOT NULL DEFAULT '[]', version bigint NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now())`
      );
      // Tables made by version 0.1 have no version column.
      await db.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS version bigint NOT NULL DEFAULT 0`);
      await db.query(
        `CREATE TABLE IF NOT EXISTS ${changes} (id bigserial PRIMARY KEY, name text NOT NULL, server text NOT NULL, doc bytea NOT NULL, owners jsonb NOT NULL DEFAULT '[]', at timestamptz NOT NULL DEFAULT clock_timestamp())`
      );
      await db.query(`CREATE INDEX IF NOT EXISTS ${indexName} ON ${changes} (at)`);
    })().catch((error) => {
      ready = null; // Try again next time (the database may have been briefly down).
      throw error;
    }));
  // pg sends Buffers as bytea; other Uint8Arrays only in recent versions.
  const bytes = (value: Uint8Array): unknown =>
    typeof Buffer !== 'undefined' ? Buffer.from(value.buffer, value.byteOffset, value.byteLength) : value;
  // Drivers that do not parse bytea give its hex form.
  const fromBytea = (doc: Uint8Array | string): Uint8Array =>
    typeof doc === 'string' ? Uint8Array.from(doc.replace(/^\\x/, '').match(/../g) ?? [], (h) => parseInt(h, 16)) : new Uint8Array(doc);
  const ownersOf = (value: unknown): Array<[number, string]> => {
    const owners = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(owners) ? owners : [];
  };
  const rowState = (row: Record<string, unknown>): PersistedRoom => ({
    update: fromBytea(row.doc as Uint8Array | string),
    owners: ownersOf(row.owners)
  });

  // This server's name in the changes table: it skips its own changes when reading the others'.
  const server = Array.from(globalThis.crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  /** The version of each room this server last read or wrote: a save over another version merges first. */
  const versions = new Map<string, number>();
  /** The last change this server appended to each room. */
  const ownLast = new Map<string, number>();
  /** Per room: other servers' changes from before this time are in the room (read when it loaded, or by `poll`). */
  const readUntil = new Map<string, unknown>();
  let polledUntil: unknown = null;
  let lastPoll = 0;
  /** What the previous `poll` read: the server applied it before asking again (it asks one at a time). */
  let appliedUntil: unknown = null;
  /** Changes `poll` has handed over lately, so the look-back does not hand them over twice. */
  const delivered = new Map<number, number>();

  // Changes from every room are written together, one statement at a time.
  const waiting: Array<{
    room: string;
    change: PersistedRoom;
    done: (error?: unknown) => void;
  }> = [];
  let writing = false;
  const writeWaiting = async (): Promise<void> => {
    if (writing || !waiting.length) return;
    writing = true;
    const batch = waiting.splice(0, 200);
    try {
      await prepare();
      const values: unknown[] = [];
      const rows = batch.map((item, i) => {
        values.push(item.room, server, bytes(item.change.update), JSON.stringify(item.change.owners ?? []));
        return `($${i * 4 + 1}, $${i * 4 + 2}, $${i * 4 + 3}, $${i * 4 + 4}::jsonb)`;
      });
      const { rows: ids } = await db.query(
        `INSERT INTO ${changes} (name, server, doc, owners) VALUES ${rows.join(', ')} RETURNING id`,
        values
      );
      batch.forEach((item, i) => {
        const id = Number(ids[i]?.id ?? 0);
        if (id > (ownLast.get(item.room) ?? 0)) ownLast.set(item.room, id);
        item.done();
      });
    } catch (error) {
      batch.forEach((item) => item.done(error ?? new Error('saving a change failed')));
    } finally {
      writing = false;
      void writeWaiting();
    }
  };

  const select = async (room: string): Promise<{ state: PersistedRoom; version: number } | null> => {
    const { rows } = await db.query(`SELECT doc, owners, version FROM ${table} WHERE name = $1`, [room]);
    return rows[0] ? { state: rowState(rows[0]), version: Number(rows[0].version) } : null;
  };

  const storage: RoomStorage = {
    async load(room) {
      await prepare();
      const found = await select(room);
      const { rows } = await db.query(
        `SELECT now() - interval '2 seconds' AS until, c.doc, c.owners FROM (SELECT 1) one LEFT JOIN ${changes} c ON c.name = $1 ORDER BY c.id`,
        [room]
      );
      readUntil.set(room, rows[0]?.until ?? null);
      versions.set(room, found?.version ?? -1);
      const parts = rows.filter((row) => row.doc !== null && row.doc !== undefined).map(rowState);
      if (!parts.length) return found?.state ?? null;
      return mergeRooms(found ? [found.state, ...parts] : parts);
    },

    append(room, change) {
      return new Promise<void>((resolve, reject) => {
        waiting.push({
          room,
          change,
          done: (error) => (error ? reject(error) : resolve())
        });
        void writeWaiting();
      });
    },

    async store(room, state) {
      await prepare();
      // Taken now: what is appended later is not in `state`.
      const ownUpTo = ownLast.get(room) ?? 0;
      const othersBefore = latest(readUntil.get(room), appliedUntil);
      let merged: PersistedRoom | undefined;
      let current = merged ?? state;
      for (let attempt = 0; ; attempt++) {
        const version = versions.get(room);
        const { rows } =
          version === undefined || version < 0
            ? await db.query(
                `INSERT INTO ${table} (name, doc, owners, version, updated_at) VALUES ($1, $2, $3::jsonb, 1, now()) ON CONFLICT (name) DO NOTHING RETURNING version`,
                [room, bytes(current.update), JSON.stringify(current.owners ?? [])]
              )
            : await db.query(
                `UPDATE ${table} SET doc = $2, owners = $3::jsonb, version = version + 1, updated_at = now() WHERE name = $1 AND version = $4 RETURNING version`,
                [room, bytes(current.update), JSON.stringify(current.owners ?? []), version]
              );
        if (rows[0]) {
          versions.set(room, Number(rows[0].version));
          break;
        }
        // Another server saved since this one last read: merge with what it saved, and try again.
        if (attempt >= 20) throw new Error(`saving ${room} kept meeting other servers' saves`);
        const found = await select(room);
        versions.set(room, found?.version ?? -1);
        if (found) current = merged = mergeRooms([current, found.state]);
      }
      // Changes now in the saved room are no longer needed, once other servers have had time to read them.
      await db.query(
        `DELETE FROM ${changes} WHERE name = $1 AND at < now() - make_interval(secs => $5) AND ((server = $2 AND id <= $3) OR (server <> $2 AND $4::timestamptz IS NOT NULL AND at < $4::timestamptz))`,
        [room, server, ownUpTo, othersBefore, KEEP_CHANGES_SECONDS]
      );
      return merged;
    },

    async poll(rooms) {
      await prepare();
      // Not read for so long that changes may have been dropped since: read the open rooms whole instead.
      const behind = polledUntil !== null && Date.now() - lastPoll > (KEEP_CHANGES_SECONDS / 2) * 1000;
      if (behind) polledUntil = null;
      appliedUntil = polledUntil;
      // Look back 2 seconds: a change written just before the last read may have become visible only after it.
      const { rows } = await db.query(
        `SELECT now() - interval '2 seconds' AS until, c.id, c.name, c.doc, c.owners FROM (SELECT 1) one
         LEFT JOIN ${changes} c ON c.server <> $1 AND c.name = ANY($2) AND c.at > COALESCE($3::timestamptz, now() - interval '1 minute')
         ORDER BY c.id`,
        [server, rooms, polledUntil]
      );
      polledUntil = rows[0]?.until ?? polledUntil;
      lastPoll = Date.now();
      const now = Date.now();
      for (const [id, at] of delivered) if (now - at > 60_000) delivered.delete(id);
      const out: Array<{ room: string; change: PersistedRoom }> = [];
      for (const row of rows) {
        if (row.id === null || row.id === undefined) continue;
        const id = Number(row.id);
        if (delivered.has(id)) continue;
        delivered.set(id, now);
        out.push({ room: String(row.name), change: rowState(row) });
      }
      if (behind)
        for (const room of rooms)
          out.push({
            room,
            change: (await storage.load(room)) ?? {
              update: EMPTY_UPDATE,
              owners: []
            }
          });
      return out;
    },

    async list(page) {
      await prepare();
      // Rooms saved, and rooms with changes kept but not saved yet. Compared byte by byte, whatever the collation.
      const { rows } = await db.query(
        `SELECT name FROM (SELECT name FROM ${table} UNION SELECT name FROM ${changes}) names
         WHERE left(name, length($1)) = $1 AND ($2::text IS NULL OR name COLLATE "C" > $2::text COLLATE "C")
         ORDER BY name COLLATE "C" LIMIT $3`,
        [page.prefix, page.after ?? null, page.limit]
      );
      return rows.map((row) => String(row.name));
    },

    async delete(room) {
      await prepare();
      await db.query(`DELETE FROM ${changes} WHERE name = $1`, [room]);
      await db.query(`DELETE FROM ${table} WHERE name = $1`, [room]);
      versions.delete(room);
      ownLast.delete(room);
      readUntil.delete(room);
    }
  };
  return storage;
}

/** How long changes stay after the room holding them is saved, for other servers to read. */
const KEEP_CHANGES_SECONDS = 60;
const EMPTY_UPDATE = new Uint8Array([0, 0]);

/** The later of two database times (either may be missing). */
function latest(a: unknown, b: unknown): unknown {
  if (a === null || a === undefined) return b ?? null;
  if (b === null || b === undefined) return a;
  return new Date(a as string | Date).getTime() >= new Date(b as string | Date).getTime() ? a : b;
}
