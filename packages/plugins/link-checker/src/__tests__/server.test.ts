// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkLinks, createLinkCheckHandler, isPrivateAddress } from '../server';

let server: Server;
let base: string;
const seen: string[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    seen.push(`${request.method} ${request.url}${request.headers.authorization ? ' with a password' : ''}`);
    const to = (code: number, location?: string) => response.writeHead(code, location ? { location } : {}).end();
    switch (request.url) {
      case '/ok': return to(200);
      case '/gone': return to(404);
      case '/get-only': return to(request.method === 'HEAD' ? 405 : 200);
      case '/moved': return to(301, '/ok');
      case '/login': return to(302, '/ok');
      case '/mixed': return to(301, '/login');
      case '/loop': return to(302, '/loop');
      case '/odd': return to(302, 'file:///etc/passwd');
      case '/busy': return to(503);
      case '/denied': return to(403);
      case '/slow': return undefined;
      case '/endless': response.writeHead(200); response.flushHeaders(); response.write('x'.repeat(100_000)); return undefined;
      case '/hang-up': return void (request.method === 'HEAD' ? request.socket.resetAndDestroy() : to(200));
      default: return to(500);
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const check = async (path: string, options = {}) => {
  const [{ url: _url, ...result }] = await checkLinks([base + path], { allowPrivateNetworks: true, ...options });
  return result;
};

describe('checkLinks', () => {
  it('tells working addresses from broken and moved ones', async () => {
    expect(await check('/ok')).toEqual({ status: 'ok', code: 200 });
    expect(await check('/gone')).toEqual({ status: 'broken', reason: 'not-found', code: 404 });
    expect(await check('/get-only')).toEqual({ status: 'ok', code: 200 });
    expect(await check('/endless')).toEqual({ status: 'ok', code: 200 });
    expect(await check('/hang-up')).toEqual({ status: 'ok', code: 200 });
    expect(await check('/moved')).toEqual({ status: 'moved', code: 200, location: `${base}/ok` });
    // A redirect that is not for good (a login page, a language) does not mean the address should change.
    expect(await check('/login')).toEqual({ status: 'ok', code: 200 });
    expect(await check('/mixed')).toEqual({ status: 'ok', code: 200 });
    expect(await check('/loop')).toEqual({ status: 'broken', reason: 'failed' });
  });

  it('does not call an address broken when it cannot know', async () => {
    expect(await check('/busy')).toEqual({ status: 'unknown', reason: 'site-error', code: 503 });
    expect(await check('/denied')).toEqual({ status: 'unknown', reason: 'denied', code: 403 });
    expect(await check('/slow', { timeout: 100 })).toEqual({ status: 'unknown', reason: 'timeout' });
    expect(await check('/odd')).toEqual({ status: 'unknown', reason: 'failed' });
  });

  it('says when nothing answers', async () => {
    const closed = createServer();
    await new Promise<void>((done) => closed.listen(0, '127.0.0.1', done));
    const { port } = closed.address() as AddressInfo;
    await new Promise((done) => closed.close(done));
    const [result] = await checkLinks([`http://127.0.0.1:${port}/`], { allowPrivateNetworks: true });
    expect(result).toMatchObject({ status: 'broken', reason: 'refused' });
  });

  it('gives one result for each address, in order, and visits each once', async () => {
    seen.length = 0;
    const urls = [`${base}/ok`, `${base}/gone`, `${base}/ok`, 'nonsense'];
    const results = await checkLinks(urls, { allowPrivateNetworks: true, concurrency: 1 });
    expect(results.map(({ url, status }) => [url, status])).toEqual([[urls[0], 'ok'], [urls[1], 'broken'], [urls[2], 'ok'], ['nonsense', 'unknown']]);
    expect(seen).toEqual(['HEAD /ok', 'HEAD /gone', 'GET /gone']);
  });

  it('never sends a name and password along', async () => {
    seen.length = 0;
    await checkLinks([`${base.replace('//', '//me:secret@')}/ok`], { allowPrivateNetworks: true });
    expect(seen).toEqual(['HEAD /ok']);
  });
});

describe('the private network', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', 'fd00::1', 'fe80::1', 'ff02::1', '2002:7f00:1::', '2001:db8::1', 'nonsense'])('%s is private', (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });
  it.each(['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '2a00:1450:4001::1'])('%s is public', (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });

  it('is not visited: by number, by another way to write it, by name, or on another port', async () => {
    seen.length = 0;
    const { port } = server.address() as AddressInfo;
    const urls = ['http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::ffff:127.0.0.1]/', 'http://localhost/', `http://localhost:${port}/ok`, `http://8.8.8.8:${port}/`];
    const results = await checkLinks(urls);
    expect(results.map(({ status, reason }) => `${status} ${reason}`)).toEqual(urls.map(() => 'unknown private'));
    expect(seen).toEqual([]);
  });
});

describe('createLinkCheckHandler', () => {
  const handler = createLinkCheckHandler({ allowPrivateNetworks: true, max: 2 });
  const post = (body: string) => handler(new Request('https://app.example/api', { method: 'POST', body }));

  it('answers with the results', async () => {
    const response = await post(JSON.stringify({ urls: [`${base}/gone`] }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ results: [{ url: `${base}/gone`, status: 'broken', reason: 'not-found', code: 404 }] });
  });

  it('turns other requests away', async () => {
    expect((await handler(new Request('https://app.example/api'))).status).toBe(405);
    expect((await post('nope')).status).toBe(400);
    expect((await post('null')).status).toBe(400);
    expect((await post('{"urls":[1]}')).status).toBe(400);
    expect((await post('{"urls":["a","b","c"]}')).status).toBe(413);
  });
});
