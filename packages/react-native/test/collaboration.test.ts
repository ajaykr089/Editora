import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fromBase64, toBase64 } from '../src/base64';
import { claimsOf, Collaboration, connectionFor, type CollaborationOptions } from '../src/collaboration';

const part = (value: unknown) => toBase64(new TextEncoder().encode(JSON.stringify(value))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const token = (claims: object) => `${part({ alg: 'HS256' })}.${part(claims)}.signature`;
const settled = async () => {
  for (let i = 0; i < 12; i += 1) await Promise.resolve();
};

class Socket {
  static all: Socket[] = [];
  readyState = 1;
  sent: Uint8Array[] = [];
  closed = false;
  onopen?: () => void;
  onmessage?: (event: { data: ArrayBuffer }) => void;
  onerror?: () => void;
  onclose?: (event: { code: number; reason: string }) => void;
  constructor(readonly address: string, readonly protocols: string[]) {
    Socket.all.push(this);
  }
  send(data: Uint8Array) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

function start(options: CollaborationOptions, onlySuggests = false) {
  const hooks = { send: vi.fn(), changed: vi.fn(), error: vi.fn(), share: vi.fn(), clear: vi.fn(), onlySuggests: () => onlySuggests, threads: vi.fn() };
  const shared = new Collaboration(hooks);
  shared.setOptions(options);
  shared.started();
  const sent = (type: string) => hooks.send.mock.calls.map(([message]) => message).filter((message) => message.type === type);
  /** The page, in the room it was last sent to. */
  const page = (message: object) => shared.receive({ session: sent('collaborate').at(-1)?.document.session, ...message } as never);
  const connected = (people: object[] = []) => page({ type: 'collaboration', status: 'connected', people, code: 0, reason: '' });
  return { shared, hooks, sent, page, connected };
}

beforeEach(() => {
  Socket.all = [];
  vi.stubGlobal('WebSocket', Socket);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('base64', () => {
  it('gives back every byte, whatever the length', () => {
    for (let length = 0; length < 9; length += 1) {
      const bytes = Uint8Array.from({ length }, (_, i) => (i * 83 + 250) % 256);
      expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
      expect([...fromBase64(toBase64(bytes))]).toEqual([...bytes]);
    }
    const large = Uint8Array.from({ length: 50_001 }, (_, i) => i % 251);
    expect(toBase64(large)).toBe(Buffer.from(large).toString('base64'));
  });
});

describe('the token', () => {
  it('says who the user is, in any script', () => {
    expect(claimsOf(token({ name: 'José 李', role: 'reviewer' }))).toEqual({ name: 'José 李', role: 'reviewer' });
    expect(claimsOf(token({ name: '', role: 'owner' }))).toEqual({});
    expect(claimsOf('nonsense')).toEqual({});
    expect(claimsOf(undefined)).toEqual({});
  });

  it('goes to the server as the web editor sends it', () => {
    expect(connectionFor({ url: 'wss://a.test//', room: 'team/note 1' }, 'x.y.z')).toEqual({ address: 'wss://a.test/team/note%201', protocols: ['editora-collab', 'editora-token.x.y.z'] });
    expect(connectionFor({ url: 'wss://a.test', room: 'n', tokenTransport: 'query' }, 'x=y')).toEqual({ address: 'wss://a.test/n?token=x%3Dy', protocols: [] });
    expect(connectionFor({ url: 'wss://a.test', room: 'n' }).protocols).toEqual([]);
  });
});

describe('writing together', () => {
  const arun = token({ name: 'Arun', role: 'editor' });

  it('is closed to the user until the document is there', async () => {
    const { shared, sent, connected } = start({ url: 'wss://a.test', room: 'n', token: async () => arun });
    expect([shared.getState().status, shared.isOpen]).toEqual(['connecting', false]);
    await settled();
    expect(sent('collaborate')[0].document).toMatchObject({ room: 'n', role: 'editor', user: { name: 'Arun' }, state: null });
    connected([{ id: '1', name: 'Wanda', color: '#7c3aed' }]);
    expect(shared.getState()).toMatchObject({ status: 'connected', role: 'editor', people: [{ name: 'Wanda' }] });
    expect(shared.isOpen).toBe(true);
  });

  it('stays closed to a viewer, and says when a reviewer cannot suggest', async () => {
    const viewer = start({ url: 'wss://a.test', room: 'n', token: token({ name: 'V', role: 'viewer' }) });
    await settled();
    viewer.connected();
    expect(viewer.shared.isOpen).toBe(false);
    const reviewer = start({ url: 'wss://a.test', room: 'n', token: token({ name: 'R', role: 'reviewer' }) });
    await settled();
    expect(reviewer.hooks.error).toHaveBeenCalledWith(expect.stringContaining("role: 'reviewer'"));
    const ready = start({ url: 'wss://a.test', room: 'n', token: token({ name: 'R', role: 'reviewer' }) }, true);
    await settled();
    expect(ready.hooks.error).not.toHaveBeenCalled();
  });

  it('carries what the page and the server say to each other', async () => {
    const { page, sent } = start({ url: 'wss://a.test', room: 'n', token: arun });
    await settled();
    page({ type: 'socketOpen', id: 5 });
    await settled();
    const [socket] = Socket.all;
    socket.onopen!();
    socket.onmessage!({ data: Uint8Array.from([1, 2, 255]).buffer });
    page({ type: 'socketSend', id: 5, data: 'AQI=' });
    page({ type: 'socketSend', id: 4, data: 'AQI=' });
    expect(sent('socket')).toEqual([{ type: 'socket', id: 5, event: 'open' }, { type: 'socket', id: 5, event: 'message', data: 'AQL/' }]);
    expect(socket.sent.map((data) => [...data])).toEqual([[1, 2]]);
  });

  it('asks for a new token once when it has expired, and stops when that one is refused too', async () => {
    const source = vi.fn(async () => arun);
    const { page, sent, shared } = start({ url: 'wss://a.test', room: 'n', token: source });
    await settled();
    const refuse = async (id: number) => {
      page({ type: 'socketOpen', id });
      await settled();
      Socket.all.at(-1)!.onclose!({ code: 4401, reason: 'expired' });
    };
    await refuse(1);
    expect(sent('socket').at(-1)).toMatchObject({ code: 1006 });
    await refuse(2);
    expect(sent('socket').at(-1)).toMatchObject({ code: 4401, reason: 'expired' });
    expect(source).toHaveBeenCalledTimes(2);
    page({ type: 'collaboration', status: 'stopped', people: [], code: 4401, reason: 'expired' });
    expect(shared.getState()).toMatchObject({ status: 'stopped', problem: 'token', reason: 'expired' });
    shared.reconnect();
    await settled();
    expect(source).toHaveBeenCalledTimes(3);
    expect(shared.getState().status).toBe('connecting');
  });

  it('waits and asks again when the backend gives no token, and says so once', async () => {
    vi.useFakeTimers();
    let fails = 2;
    const { sent, hooks } = start({ url: 'wss://a.test', room: 'n', token: async () => { if (fails-- > 0) throw new Error('no network'); return arun; } });
    await vi.advanceTimersByTimeAsync(900);
    expect(sent('collaborate')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2200);
    expect(sent('collaborate')).toHaveLength(1);
    expect(hooks.error).toHaveBeenCalledTimes(1);
  });

  it('keeps what was not sent, and gives it to the page the next time', async () => {
    const kept = JSON.stringify({ state: 'c3RhdGU=', role: 'editor', name: 'Arun' });
    const storage = { load: vi.fn(async () => kept), save: vi.fn() };
    const { page, sent } = start({ url: 'wss://a.test', room: 'n', token: arun, storage });
    await settled();
    expect(sent('collaborate')[0].document.state).toBe('c3RhdGU=');
    page({ type: 'documentState', state: null });
    page({ type: 'documentState', state: null });
    await settled();
    expect(storage.save.mock.calls).toEqual([['n', null]]);
    page({ type: 'documentState', state: 'bW9yZQ==' });
    await settled();
    expect(JSON.parse(storage.save.mock.calls[1][1])).toMatchObject({ state: 'bW9yZQ==' });
  });

  it('shows what was not sent without waiting for a token, and goes by the token once there is one', async () => {
    const kept = JSON.stringify({ state: 'c3RhdGU=', role: 'editor', name: 'Old name' });
    const { sent } = start({ url: 'wss://a.test', room: 'n', token: () => new Promise(() => undefined), storage: { load: () => kept, save: () => undefined } });
    await settled();
    expect(sent('collaborate')[0].document).toMatchObject({ state: 'c3RhdGU=', role: 'editor', user: { name: 'Old name' } });
  });

  it('starts without what was kept when that is damaged, and says so', async () => {
    const { sent, hooks } = start({ url: 'wss://a.test', room: 'n', token: arun, storage: { load: () => '{"state":"c3Rh', save: () => undefined } });
    await settled();
    expect(sent('collaborate')[0].document.state).toBe(null);
    expect(hooks.error.mock.calls).toEqual([[expect.stringMatching(/^What was not sent could not be read/)]]);
  });

  it('takes nothing of one room into another', async () => {
    const { shared, hooks, sent, page, connected } = start({ url: 'wss://a.test', room: 'one', token: arun });
    await settled();
    page({ type: 'socketOpen', id: 1 });
    await settled();
    page({ type: 'documentState', state: 'b25l' });
    connected();
    const old = sent('collaborate')[0].document.session;
    shared.setOptions({ url: 'wss://a.test', room: 'two', token: arun });
    await settled();
    expect(Socket.all[0].closed).toBe(true);
    expect(hooks.clear).toHaveBeenCalledTimes(1);
    expect(sent('collaborate')[1].document).toMatchObject({ room: 'two', state: null });
    shared.receive({ type: 'collaboration', session: old, status: 'connected', people: [], code: 0, reason: '' } as never);
    expect(shared.getState().status).toBe('connecting');
  });

  it('does not start again when an app writes its options anew at every drawing', async () => {
    const { shared, sent } = start({ url: 'wss://a.test', room: 'n', token: () => arun });
    await settled();
    shared.setOptions({ url: 'wss://a.test', room: 'n', token: () => arun });
    await settled();
    expect(sent('collaborate')).toHaveLength(1);
  });
});
