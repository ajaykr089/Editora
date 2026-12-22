import * as Y from 'yjs';
import { reconcileYFromDom } from '../../../plugins/collaboration/src/reconcile';
import { renderFragment } from '../review';
import type { CollabClaims } from '../token';
import type { SqlQueryable } from '../storage';
import { expect } from 'vitest';

export const FRAGMENT = 'editora-content';

export const claims = (role: CollabClaims['role'], name: string, sub = name.toLowerCase()): CollabClaims => ({
  sub,
  name,
  role,
  room: 'doc',
  exp: Math.floor(Date.now() / 1000) + 3600
});

/** A client: its own Yjs doc, synced from `from`. */
export function client(from?: Y.Doc): Y.Doc {
  const doc = new Y.Doc();
  if (from) Y.applyUpdate(doc, Y.encodeStateAsUpdate(from));
  return doc;
}

/** Writes `html` into the client's document the way the editor does, and returns the update it produced. */
export function edit(doc: Y.Doc, html: string): Uint8Array {
  const root = document.createElement('div');
  root.innerHTML = renderFragment(doc.getXmlFragment(FRAGMENT)).innerHTML;
  root.innerHTML = html;
  const updates: Uint8Array[] = [];
  const listen = (update: Uint8Array) => updates.push(update);
  doc.on('update', listen);
  doc.transact(() => reconcileYFromDom(doc.getXmlFragment(FRAGMENT), root));
  doc.off('update', listen);
  return Y.mergeUpdates(updates);
}

export const html = (doc: Y.Doc): string => renderFragment(doc.getXmlFragment(FRAGMENT)).innerHTML;

const attrs = (author: string, time = '2026-12-21T10:00:00.000Z') =>
  `contenteditable="false" data-track-author="${author}" data-track-time="${time}"`;
export const ins = (author: string, text: string, time?: string) =>
  `<span class="rte-track-insert" data-track-change="insert" ${attrs(author, time)}>${text}</span>`;
export const del = (author: string, text: string, time?: string) =>
  `<span class="rte-track-delete" data-track-change="delete" ${attrs(author, time)}>${text}</span>`;

/** Enough of Postgres for the adapter's statements, answering as `pg` does (bytea as a Buffer, jsonb parsed). */
export function fakePostgres() {
  type RoomRow = { doc: Buffer; owners: unknown; version: number };
  type ChangeRow = {
    id: number;
    name: string;
    server: string;
    doc: Buffer;
    owners: unknown;
    at: Date;
  };
  const tables = new Map<string, Map<string, RoomRow>>();
  const changeTables = new Map<string, ChangeRow[]>();
  const statements: string[] = [];
  let down = false;
  let nextId = 1;
  let clock = Date.UTC(2026, 0, 1);
  const now = () => new Date((clock += 10));
  const rooms = (name: string) => {
    const table = tables.get(name);
    if (!table) throw new Error(`relation "${name}" does not exist`);
    return table;
  };
  const changesOf = (name: string) => {
    const list = changeTables.get(name);
    if (!list) throw new Error(`relation "${name}" does not exist`);
    return list;
  };
  const db: SqlQueryable & {
    statements: string[];
    tables: typeof tables;
    changes: typeof changeTables;
    setDown(value: boolean): void;
    /** Moves the clock on, as time passing between statements. */
    wait(ms: number): void;
  } = {
    statements,
    tables,
    changes: changeTables,
    setDown: (value) => (down = value),
    wait: (ms) => void (clock += ms),
    async query(text, values = []) {
      if (down) throw new Error('connection refused');
      const sql = text.replace(/\s+/g, ' ').trim();
      statements.push(sql.split(' ').slice(0, 3).join(' '));
      let m: RegExpExecArray | null;
      if ((m = /^CREATE TABLE IF NOT EXISTS (\S+) \(id bigserial/.exec(sql))) {
        if (!changeTables.has(m[1])) changeTables.set(m[1], []);
        return { rows: [] };
      }
      if ((m = /^CREATE TABLE IF NOT EXISTS (\S+)/.exec(sql))) {
        if (!tables.has(m[1])) tables.set(m[1], new Map());
        return { rows: [] };
      }
      if (/^(ALTER TABLE|CREATE INDEX)/.test(sql)) return { rows: [] };
      if ((m = /^SELECT doc, owners, version FROM (\S+) WHERE name = \$1$/.exec(sql))) {
        const row = rooms(m[1]).get(values[0] as string);
        return { rows: row ? [{ ...row }] : [] };
      }
      if ((m = /^INSERT INTO (\S+) \(name, doc, owners, version, updated_at\)/.exec(sql))) {
        expect(Buffer.isBuffer(values[1])).toBe(true);
        const table = rooms(m[1]);
        if (table.has(values[0] as string)) return { rows: [] };
        table.set(values[0] as string, {
          doc: Buffer.from(values[1] as Buffer),
          owners: JSON.parse(values[2] as string),
          version: 1
        });
        return { rows: [{ version: 1 }] };
      }
      if ((m = /^UPDATE (\S+) SET doc = \$2, owners = \$3::jsonb, version = version \+ 1/.exec(sql))) {
        const table = rooms(m[1]);
        const row = table.get(values[0] as string);
        if (!row || row.version !== values[3]) return { rows: [] };
        table.set(values[0] as string, {
          doc: Buffer.from(values[1] as Buffer),
          owners: JSON.parse(values[2] as string),
          version: row.version + 1
        });
        return { rows: [{ version: row.version + 1 }] };
      }
      if ((m = /^INSERT INTO (\S+) \(name, server, doc, owners\) VALUES/.exec(sql))) {
        const list = changesOf(m[1]);
        const rows = [];
        for (let i = 0; i < values.length; i += 4) {
          const row = {
            id: nextId++,
            name: values[i] as string,
            server: values[i + 1] as string,
            doc: Buffer.from(values[i + 2] as Buffer),
            owners: JSON.parse(values[i + 3] as string),
            at: now()
          };
          list.push(row);
          rows.push({ id: String(row.id) }); // bigserial comes back as a string
        }
        return { rows };
      }
      if ((m = /^DELETE FROM (\S+) WHERE name = \$1$/.exec(sql))) {
        if (changeTables.has(m[1])) {
          const list = changesOf(m[1]);
          list.splice(0, list.length, ...list.filter((row) => row.name !== values[0]));
        } else rooms(m[1]).delete(values[0] as string);
        return { rows: [] };
      }
      if ((m = /^SELECT name FROM \(SELECT name FROM (\S+) UNION SELECT name FROM (\S+)\) names/.exec(sql))) {
        const [prefix, after, limit] = values as [string, string | null, number];
        const names = new Set([...rooms(m[1]).keys(), ...changesOf(m[2]).map((row) => row.name)]);
        const rows = Array.from(names)
          .filter((name) => name.startsWith(prefix) && (after === null || name > after))
          .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
          .slice(0, limit)
          .map((name) => ({ name }));
        return { rows };
      }
      if ((m = /^DELETE FROM (\S+) WHERE name = \$1/.exec(sql))) {
        const [name, server, ownUpTo, before, keepSeconds] = values as [string, string, number, Date | null, number];
        const list = changesOf(m[1]);
        const old = now().getTime() - keepSeconds * 1000;
        const keep = list.filter(
          (row) =>
            !(
              row.name === name &&
              row.at.getTime() < old &&
              ((row.server === server && row.id <= ownUpTo) || (row.server !== server && before !== null && row.at < before))
            )
        );
        list.splice(0, list.length, ...keep);
        return { rows: [] };
      }
      if (
        (m =
          /^SELECT now\(\) - interval '2 seconds' AS until, c\.doc, c\.owners FROM \(SELECT 1\) one LEFT JOIN (\S+) c ON c\.name = \$1/.exec(
            sql
          ))
      ) {
        const until = new Date(now().getTime() - 2000);
        const found = changesOf(m[1]).filter((row) => row.name === values[0]);
        return {
          rows: found.length ? found.map((row) => ({ until, doc: row.doc, owners: row.owners })) : [{ until, doc: null, owners: null }]
        };
      }
      if (
        (m =
          /^SELECT now\(\) - interval '2 seconds' AS until, c\.id, c\.name, c\.doc, c\.owners FROM \(SELECT 1\) one LEFT JOIN (\S+) c/.exec(
            sql
          ))
      ) {
        const [server, names, since] = values as [string, string[], Date | null];
        const at = now();
        const from = since ?? new Date(at.getTime() - 60_000);
        const until = new Date(at.getTime() - 2000);
        const found = changesOf(m[1]).filter((row) => row.server !== server && names.includes(row.name) && row.at > from);
        return {
          rows: found.length
            ? found.map((row) => ({
                until,
                id: String(row.id),
                name: row.name,
                doc: row.doc,
                owners: row.owners
              }))
            : [{ until, id: null }]
        };
      }
      throw new Error(`fake Postgres does not know: ${sql}`);
    }
  };
  return db;
}
