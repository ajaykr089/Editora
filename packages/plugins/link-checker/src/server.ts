import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import { request as httpRequest, type IncomingMessage } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { LinkCheckResult } from './types';

export type { LinkCheckResult, LinkReason, LinkStatus } from './types';

/**
 * Visits web addresses for the link checker, on a Node server.
 *
 * The addresses come from people, so they are not trusted: only http and https on their usual ports, never an address
 * inside a private network. That is checked on the address the connection is made to, after the name is looked up and
 * again for every redirect, so a name that points inwards does not get through either.
 */

export interface CheckLinksOptions {
  /** Milliseconds to wait for one site. Default 8000. */
  timeout?: number;
  /** Addresses visited at the same time. Default 8. */
  concurrency?: number;
  /** The most addresses to visit in one call; the rest are `unknown`. Default 100. */
  max?: number;
  /** Also visit private networks and any port: for an intranet, where everybody who can call this may see all of it. */
  allowPrivateNetworks?: boolean;
  /** How the checker introduces itself to sites. */
  userAgent?: string;
}

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) PRIVATE.addSubnet(net, bits, 'ipv4');
// Only 2000::/3 is the public internet. Of that, the ranges that carry an IPv4 address or are for documentation go too.
const PUBLIC6 = new BlockList();
PUBLIC6.addSubnet('2000::', 3, 'ipv6');
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) PRIVATE.addSubnet(net, bits, 'ipv6');

/** Whether an IP address is outside the public internet. */
export function isPrivateAddress(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return PRIVATE.check(address, 'ipv4');
  return kind !== 6 || !PUBLIC6.check(address, 'ipv6') || PRIVATE.check(address, 'ipv6');
}

class PrivateAddressError extends Error {
  code = 'EPRIVATE';
}

type LookupCallback = (error: Error | null, address?: string | LookupAddress[], family?: number) => void;

function publicLookup(host: string, options: LookupOptions, done: LookupCallback): void {
  dnsLookup(host, { ...options, all: true }, (error, addresses) => {
    if (error) return done(error);
    if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) return done(new PrivateAddressError(host));
    if (options.all) done(null, addresses);
    else done(null, addresses[0].address, addresses[0].family);
  });
}

type Settings = Required<CheckLinksOptions>;

function ask(url: URL, method: 'HEAD' | 'GET', settings: Settings, deadline: number): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (!settings.allowPrivateNetworks && (url.port !== '' || (isIP(host) && isPrivateAddress(host)))) {
      reject(new PrivateAddressError(host));
      return;
    }
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      method,
      agent: false,
      // Nobody's name and password are sent along.
      auth: undefined,
      headers: { 'user-agent': settings.userAgent, accept: '*/*' },
      ...(settings.allowPrivateNetworks ? {} : { lookup: publicLookup as never }),
    });
    const timer = setTimeout(() => request.destroy(Object.assign(new Error('Timed out'), { code: 'ETIMEDOUT' })), Math.max(1, deadline - Date.now()));
    request.on('close', () => clearTimeout(timer));
    request.on('error', reject);
    request.on('response', (response) => {
      clearTimeout(timer);
      // Only the answer's first lines are wanted, whatever the size of the page.
      response.on('error', () => {});
      response.destroy();
      resolve(response);
    });
    request.end();
  });
}

function reasonOf(error: unknown): Pick<LinkCheckResult, 'status' | 'reason'> {
  const code = String((error as { code?: unknown })?.code ?? '');
  if (code === 'EPRIVATE') return { status: 'unknown', reason: 'private' };
  if (code === 'ENOTFOUND') return { status: 'broken', reason: 'no-site' };
  if (code === 'ECONNREFUSED') return { status: 'broken', reason: 'refused' };
  if (code === 'ETIMEDOUT') return { status: 'unknown', reason: 'timeout' };
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ISSUER/.test(code)) {
    // Browsers fetch a missing link of the chain themselves, so only the clear cases count as broken.
    return /EXPIRED|ALTNAME|SELF_SIGNED/.test(code) ? { status: 'broken', reason: 'certificate' } : { status: 'unknown', reason: 'certificate' };
  }
  return { status: 'unknown', reason: 'failed' };
}

async function checkOne(address: string, settings: Settings): Promise<LinkCheckResult> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { url: address, status: 'unknown', reason: 'failed' };
  }
  const deadline = Date.now() + settings.timeout;
  let forGood = true;
  try {
    for (let hops = 0; hops <= 8; hops += 1) {
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return { url: address, status: 'unknown', reason: 'failed' };
      // Some sites answer HEAD with an error or hang up on it, and answer the same address with a page.
      let response = await ask(url, 'HEAD', settings, deadline).catch((error) => {
        if (error?.code !== 'ECONNRESET') throw error;
        return null;
      });
      if (!response || response.statusCode! >= 400) response = await ask(url, 'GET', settings, deadline);
      const code = response.statusCode!;
      const { location } = response.headers;
      if (code >= 300 && code < 400 && location) {
        forGood &&= code === 301 || code === 308;
        const next = new URL(location, url);
        next.hash = '';
        url = next;
        continue;
      }
      if (code < 400) {
        const moved = hops > 0 && forGood;
        return moved ? { url: address, status: 'moved', code, location: url.href } : { url: address, status: 'ok', code };
      }
      if (code === 404 || code === 410) return { url: address, status: 'broken', reason: 'not-found', code };
      return { url: address, status: 'unknown', reason: code >= 500 ? 'site-error' : 'denied', code };
    }
    return { url: address, status: 'broken', reason: 'failed' };
  } catch (error) {
    return { url: address, ...reasonOf(error) };
  }
}

/** Visits every address and says which work. Gives one result for each, in order. */
export async function checkLinks(urls: readonly string[], options: CheckLinksOptions = {}): Promise<LinkCheckResult[]> {
  const settings: Settings = {
    timeout: options.timeout ?? 8000,
    concurrency: Math.max(1, options.concurrency ?? 8),
    max: options.max ?? 100,
    allowPrivateNetworks: options.allowPrivateNetworks ?? false,
    userAgent: options.userAgent ?? 'Mozilla/5.0 (compatible; EditoraLinkChecker/1.0)',
  };
  const addresses = [...new Set(urls)];
  const results = new Map<string, LinkCheckResult>();
  addresses.slice(settings.max).forEach((url) => results.set(url, { url, status: 'unknown', reason: 'failed' }));
  const queue = addresses.slice(0, settings.max);
  const work = async () => {
    for (let url = queue.shift(); url !== undefined; url = queue.shift()) results.set(url, await checkOne(url, settings));
  };
  await Promise.all(Array.from({ length: Math.min(settings.concurrency, queue.length) }, work));
  return urls.map((url) => results.get(url)!);
}

/**
 * The server's side of the plugin's `check: '/api/check-links'`, for servers that work with `Request` and `Response`
 * (Next.js, Hono, Remix). Ask for a signed-in user before calling it: it visits addresses for whoever may use it.
 */
export function createLinkCheckHandler(options: CheckLinksOptions = {}): (request: Request) => Promise<Response> {
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  return async (request) => {
    if (request.method !== 'POST') return answer({ error: 'Send a POST request.' }, 405);
    let urls: unknown;
    try {
      ({ urls } = (await request.json()) as { urls?: unknown });
    } catch {
      return answer({ error: 'Send JSON.' }, 400);
    }
    if (!Array.isArray(urls) || !urls.every((url) => typeof url === 'string' && url.length <= 4096)) return answer({ error: 'Send { "urls": ["https://..."] }.' }, 400);
    if (urls.length > (options.max ?? 100)) return answer({ error: 'Too many addresses at once.' }, 413);
    return answer({ results: await checkLinks(urls, options) });
  };
}
