// A room with storage that keeps each change: what is sent on, and when.
import { describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, appendFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';
import * as encoding from 'lib0/encoding';
import * as syncProtocol from 'y-protocols/sync';
import { Room, type Connection, type PersistedRoom, type RoomStorage } from '../room';
import { fileStorage } from '../node';
import { claims } from './helpers';

/** A connection that records what it is sent and how it was closed. */
function connection() {
  const sent: Uint8Array[] = [];
  const closed: number[] = [];
  const it: Connection & { sent: typeof sent; closed: typeof closed } = { sent, closed, send: (data) => void sent.push(data), close: (code) => void closed.push(code) };
  return it;
}

/** A sync update message carrying `update`, as y-websocket sends it. */
function updateMessage(update: Uint8Array): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, 0);
  syncProtocol.writeUpdate(encoder, update);
  return encoding.toUint8Array(encoder);
}

/** An update typing `text` into the text `t`, from a client of its own. */
function typing(text: string, client: number, after?: Y.Doc): Uint8Array {
  const doc = new Y.Doc();
  doc.clientID = client;
  if (after) Y.applyUpdate(doc, Y.encodeStateAsUpdate(after));
  const before = Y.encodeStateVector(doc);
  doc.getText('t').insert(doc.getText('t').length, text);
  return Y.encodeStateAsUpdate(doc, before);
}

/** Storage whose appends resolve when the test says so. */
function slowStorage() {
  const appends: Array<{ change: PersistedRoom; keep: () => void }> = [];
  const storage: RoomStorage = {
    load: async () => null,
    store: async () => {},
    append: (_room, change) => new Promise<void>((resolve) => appends.push({ change, keep: resolve }))
  };
  return { storage, appends };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const isUpdate = (message: Uint8Array) => message[0] === 0 && message[1] === 2;

describe('a room whose document cannot be loaded', () => {
  it('hangs up after a few seconds, not at once, so clients do not come back in a tight loop', async () => {
    vi.useFakeTimers();
    try {
      const room = new Room('doc', { storage: { load: async () => Promise.reject(new Error('connection refused')), store: async () => {} } });
      const ed = connection();
      await expect(room.connect(ed, claims('editor', 'Ed'))).rejects.toThrow('connection refused');
      expect(room.size).toBe(0);
      vi.advanceTimersByTime(1900);
      expect(ed.closed).toEqual([]);
      vi.advanceTimersByTime(3200);
      expect(ed.closed).toEqual([1011]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('a room that keeps each change', () => {
  it('sends a change on only once storage has kept it', async () => {
    const { storage, appends } = slowStorage();
    const room = new Room('doc', { storage });
    const ed = connection();
    const vic = connection();
    await room.connect(ed, claims('editor', 'Ed'));
    await room.connect(vic, claims('viewer', 'Vic'));
    await room.receive(ed, updateMessage(typing('hello', 1)));
    await flush();
    expect(appends).toHaveLength(1);
    expect(vic.sent.filter(isUpdate)).toHaveLength(0);
    appends[0].keep();
    await flush();
    expect(vic.sent.filter(isUpdate)).toHaveLength(1);
    expect(ed.sent.filter(isUpdate)).toHaveLength(0); // never back to its sender
    await room.close();
  });

  it('sends it on after 2 seconds when storage does not answer, and the next ones at once until it does', async () => {
    vi.useFakeTimers();
    try {
      const { storage, appends } = slowStorage();
      const room = new Room('doc', { storage });
      const ed = connection();
      const vic = connection();
      await room.connect(ed, claims('editor', 'Ed'));
      await room.connect(vic, claims('viewer', 'Vic'));
      await room.receive(ed, updateMessage(typing('hello', 1)));
      await vi.advanceTimersByTimeAsync(1900);
      expect(vic.sent.filter(isUpdate)).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(200);
      expect(vic.sent.filter(isUpdate)).toHaveLength(1);
      expect(appends).toHaveLength(1);
      // Storage is slow now: the next change goes on at once, and is still handed to it.
      await room.receive(ed, updateMessage(typing('!', 2)));
      await vi.advanceTimersByTimeAsync(0);
      expect(vic.sent.filter(isUpdate)).toHaveLength(2);
      expect(appends).toHaveLength(2);
      // Once storage keeps a change again, changes wait for it again.
      appends[1].keep();
      await vi.advanceTimersByTimeAsync(0);
      await room.receive(ed, updateMessage(typing('?', 3)));
      await vi.advanceTimersByTimeAsync(0);
      expect(vic.sent.filter(isUpdate)).toHaveLength(2);
      appends[2].keep();
      await vi.advanceTimersByTimeAsync(0);
      expect(vic.sent.filter(isUpdate)).toHaveLength(3);
      appends[0].keep();
      void room.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reads what other servers kept before refusing a change that relays it', async () => {
    // Another server's editor typed "hello"; a reviewer who was there sends it here, with a suggestion on top.
    const elsewhere = new Y.Doc();
    Y.applyUpdate(elsewhere, typing('hello', 1));
    const stored: Array<{ room: string; change: PersistedRoom }> = [];
    let catchUps = 0;
    const room = new Room('doc', {
      storage: { load: async () => null, store: async () => {} },
      catchUp: async () => {
        catchUps++;
        for (const { change } of stored.splice(0)) room.absorb(change);
      }
    });
    const vic = connection();
    await room.connect(vic, claims('viewer', 'Vic'));
    stored.push({ room: 'doc', change: { update: Y.encodeStateAsUpdate(elsewhere), owners: [[1, 'ed']] } });
    // The viewer relays the other server's change: refused only if it adds anything once that is read.
    await room.receive(vic, updateMessage(Y.encodeStateAsUpdate(elsewhere)));
    await flush();
    expect(catchUps).toBe(1);
    expect(vic.closed).toEqual([]);
    expect(room.doc.getText('t').toString()).toBe('hello');
    // A viewer adding something of its own is still refused, after reading again.
    await room.receive(vic, updateMessage(typing(' world', 9, room.doc)));
    await flush();
    expect(catchUps).toBe(2);
    expect(vic.closed).toEqual([4409]);
    await room.close();
  });
});

describe('fileStorage keeping changes', () => {
  it('reads back every change appended since the last save, leaves out one cut short, and drops them once saved', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'collab-changes-'));
    try {
      const before = fileStorage(dir);
      const doc = new Y.Doc();
      for (const [text, client] of [['one ', 1], ['two ', 2]] as const) {
        const update = typing(text, client, doc);
        Y.applyUpdate(doc, update);
        await before.append!('doc', { update, owners: [[client, `user-${client}`]] });
      }
      // The server dies in the middle of writing a third.
      const [file] = readdirSync(dir).filter((name) => name.includes('.changes.'));
      appendFileSync(join(dir, file), Buffer.from([0, 0, 1, 0, 0x45, 0x44]));
      const after = fileStorage(dir);
      const loaded = await after.load('doc');
      const check = new Y.Doc();
      Y.applyUpdate(check, loaded!.update);
      expect(check.getText('t').toString()).toBe('one two ');
      expect(loaded!.owners).toEqual([[1, 'user-1'], [2, 'user-2']]);
      await after.store('doc', loaded!);
      expect(readdirSync(dir).some((name) => name.includes('.changes.'))).toBe(false);
      expect((await fileStorage(dir).load('doc'))!.update).toEqual(loaded!.update);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
