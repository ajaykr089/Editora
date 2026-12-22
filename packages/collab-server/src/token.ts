/**
 * Who is connecting, and what they may do: a short-lived token your own backend signs (HS256 JWT) with a secret
 * it shares with the sync server. The server keeps no user list; it trusts what a valid token says.
 *
 * Uses Web Crypto only, so the same code runs in Node 18+, Cloudflare Workers, Deno and Bun.
 */

/** What a user may do in a room. */
export type CollabRole = 'viewer' | 'reviewer' | 'editor';

export const ROLES: readonly CollabRole[] = ['viewer', 'reviewer', 'editor'];

export interface CollabClaims {
  /** Your id for the user. */
  sub: string;
  /**
   * The name shown to others. A reviewer's suggestions must carry this name as their author (the track-changes
   * plugin's `author` option), and their comments this name or id.
   */
  name: string;
  /**
   * The room (document) the token opens. A trailing `*` matches every room that starts with what comes before it
   * (`"team-42/*"`), and `"*"` alone matches every room.
   */
  room: string;
  role: CollabRole;
  /** Expiry, in seconds since 1970 (required). */
  exp: number;
  /** Issue time, in seconds since 1970. */
  iat?: number;
  /** Not valid before, in seconds since 1970. */
  nbf?: number;
}

export class TokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TokenError';
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new TokenError('Malformed token');
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

let subtleCrypto: Promise<SubtleCrypto> | null = null;

/** Web Crypto: a global in browsers, Workers and Node 19+; Node 16 to 18 keep it in `node:crypto`. */
function subtle(): Promise<SubtleCrypto> {
  if (!subtleCrypto) {
    const global = (globalThis as { crypto?: Crypto }).crypto;
    // The name is built at run time so bundlers for other runtimes leave it alone; only old Node gets here.
    const nodeCrypto = ['node', 'crypto'].join(':');
    subtleCrypto = global?.subtle
      ? Promise.resolve(global.subtle)
      : (import(/* @vite-ignore */ nodeCrypto) as Promise<{ webcrypto: Crypto }>).then((module) => module.webcrypto.subtle);
  }
  return subtleCrypto;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function hmacKey(secret: string): Promise<CryptoKey> {
  let key = keyCache.get(secret);
  if (!key) {
    if (keyCache.size > 100) keyCache.clear();
    key = subtle().then((api) => api.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']));
    keyCache.set(secret, key);
  }
  return key;
}

function checkSecret(secret: string): void {
  // 32 bytes of randomness, hex or base64: anything shorter can be guessed offline from one token.
  if (typeof secret !== 'string' || secret.length < 32) throw new TokenError('The signing secret must be at least 32 characters');
}

function isRole(value: unknown): value is CollabRole {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export interface CreateTokenOptions {
  /** Lifetime in seconds. Default 3600 (an hour). */
  expiresIn?: number;
}

/**
 * Signs a token for one user. Call it on your server, never in the browser: whoever holds the secret can sign any
 * role for any room.
 */
export async function createToken(
  secret: string,
  claims: Omit<CollabClaims, 'exp' | 'iat'> & { exp?: number },
  options: CreateTokenOptions = {}
): Promise<string> {
  checkSecret(secret);
  if (!claims || typeof claims.sub !== 'string' || !claims.sub) throw new TokenError('`sub` (the user id) is required');
  if (typeof claims.name !== 'string' || !claims.name.trim()) throw new TokenError('`name` is required');
  if (typeof claims.room !== 'string' || !claims.room) throw new TokenError('`room` is required');
  if (!isRole(claims.role)) throw new TokenError('`role` must be viewer, reviewer or editor');
  const now = Math.floor(Date.now() / 1000);
  const payload: CollabClaims = { ...claims, iat: now, exp: claims.exp ?? now + (options.expiresIn ?? 3600) };
  const head = base64url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = base64url(encoder.encode(JSON.stringify(payload)));
  const signature = await (await subtle()).sign('HMAC', await hmacKey(secret), encoder.encode(`${head}.${body}`));
  return `${head}.${body}.${base64url(new Uint8Array(signature))}`;
}

/** Reads a token's claims WITHOUT checking its signature: for showing who you are in the browser, never for access. */
export function decodeToken(token: string): CollabClaims {
  const parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 3) throw new TokenError('Malformed token');
  try {
    return JSON.parse(decoder.decode(fromBase64url(parts[1])));
  } catch {
    throw new TokenError('Malformed token');
  }
}

export interface VerifyTokenOptions {
  /** Allowed clock difference with your backend, in seconds. Default 30. */
  clockTolerance?: number;
  /** The time to check against, in milliseconds (tests). Default now. */
  now?: number;
}

/**
 * Checks a token's signature, expiry and claims, against one secret or several (while you rotate secrets, list the
 * new one and the old one). Throws TokenError when it is not valid.
 */
export async function verifyToken(token: string, secrets: string | string[], options: VerifyTokenOptions = {}): Promise<CollabClaims> {
  const list = (Array.isArray(secrets) ? secrets : [secrets]).filter(Boolean);
  if (!list.length) throw new TokenError('No signing secret configured');
  list.forEach(checkSecret);
  if (typeof token !== 'string' || token.length > 8192) throw new TokenError('Malformed token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new TokenError('Malformed token');
  let header: { alg?: unknown };
  try {
    header = JSON.parse(decoder.decode(fromBase64url(parts[0])));
  } catch {
    throw new TokenError('Malformed token');
  }
  // Only HS256: never let the token pick its own algorithm ("none", or a public-key one).
  if (!header || header.alg !== 'HS256') throw new TokenError('Unsupported token algorithm');
  const signature = fromBase64url(parts[2]);
  const data = encoder.encode(`${parts[0]}.${parts[1]}`);
  let valid = false;
  for (const secret of list) {
    if (await (await subtle()).verify('HMAC', await hmacKey(secret), signature, data)) {
      valid = true;
      break;
    }
  }
  if (!valid) throw new TokenError('Invalid token signature');

  const claims = decodeToken(token);
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  const tolerance = options.clockTolerance ?? 30;
  if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) throw new TokenError('Token has no expiry');
  if (claims.exp + tolerance < now) throw new TokenError('Token expired');
  if (typeof claims.nbf === 'number' && claims.nbf - tolerance > now) throw new TokenError('Token not valid yet');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new TokenError('Token has no user id');
  if (typeof claims.name !== 'string' || !claims.name.trim()) throw new TokenError('Token has no name');
  if (typeof claims.room !== 'string' || !claims.room) throw new TokenError('Token has no room');
  if (!isRole(claims.role)) throw new TokenError('Token has no valid role');
  return claims;
}

/** The WebSocket subprotocol the server answers with when the client sent its token in the handshake. */
export const TOKEN_PROTOCOL = 'editora-collab';
/** The offered subprotocol that carries the token: this prefix, then the token. */
export const TOKEN_PROTOCOL_PREFIX = 'editora-token.';

/**
 * Where a connection's token is: the `Sec-WebSocket-Protocol` header (as the collaboration plugin sends it, so it
 * stays out of URLs that proxies and access logs record), else the `token` query parameter. `protocol` is what to
 * answer in the handshake: a browser that offered subprotocols drops a connection whose answer names none.
 */
export function tokenFromHandshake(url: URL, protocolHeader: string | null | undefined): { token: string; protocol: string | null } {
  const offered = (protocolHeader ?? '').split(',').map((part) => part.trim()).filter(Boolean);
  const carried = offered.find((part) => part.startsWith(TOKEN_PROTOCOL_PREFIX));
  const protocol = offered.includes(TOKEN_PROTOCOL) ? TOKEN_PROTOCOL : null;
  if (carried) return { token: carried.slice(TOKEN_PROTOCOL_PREFIX.length), protocol };
  return { token: url.searchParams.get('token') ?? '', protocol };
}

/** Whether a token's `room` claim covers `room`. */
export function roomAllowed(pattern: string, room: string): boolean {
  if (pattern === '*') return true;
  if (pattern.endsWith('*')) return room.startsWith(pattern.slice(0, -1));
  return pattern === room;
}
