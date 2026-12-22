/**
 * Webhooks: the server tells your backend what happened in a room (a document changed or was saved, a change was
 * refused, a room emptied) with a signed POST. Delivery never holds up a room: events queue, are sent in the
 * background and retried with backoff. Runs on Node 18+ and Workers (fetch and Web Crypto only).
 */

export type WebhookEventType = 'document.changed' | 'document.saved' | 'change.refused' | 'room.empty';

export const WEBHOOK_EVENTS: readonly WebhookEventType[] = ['document.changed', 'document.saved', 'change.refused', 'room.empty'];

/** Someone who changed a document, or whose change was refused. */
export interface WebhookUser {
  id: string;
  name: string;
  role: string;
}

export interface WebhookEvent {
  /** Unique per event: the same id on every retry, so you can drop repeats. */
  id: string;
  type: WebhookEventType;
  room: string;
  /** When it happened, as an ISO time. */
  at: string;
  /** `document.changed`: who changed it since the last event for the room. `change.refused`: whose change. */
  users?: WebhookUser[];
  /** `change.refused`: why. */
  reason?: string;
}

export interface Webhook {
  /** Where events are POSTed (https in production). */
  url: string;
  /** Signs each delivery (`Editora-Signature`); check it with `verifyWebhook`. 16+ characters. */
  secret: string;
  /** Which events to send. Default: all. */
  events?: WebhookEventType[];
}

export interface WebhookOptions {
  /** `document.changed` is sent at most once per room in this many ms, naming everyone who changed it. Default 5000. */
  changedInterval?: number;
  /** Tries per delivery before it is dropped. Default 6 (over about 6 minutes). */
  attempts?: number;
  /** Most deliveries waiting at once; past it the oldest are dropped (and reported to `onError`). Default 1000. */
  maxQueued?: number;
  /** A delivery failed for good, or was dropped. */
  onError?: (event: WebhookEvent, url: string, error: unknown) => void;
  /** How long one attempt may take, in ms. Default 10000. */
  timeout?: number;
}

const encoder = new TextEncoder();

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

/** The `Editora-Signature` header for `body`: `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<body>">`. */
export async function signWebhook(body: string, secret: string, now = Date.now()): Promise<string> {
  const t = Math.floor(now / 1000);
  return `t=${t},v1=${await hmac(secret, `${t}.${body}`)}`;
}

/** Compares in time that does not depend on where the strings differ. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface VerifyWebhookOptions {
  /** How old a delivery may be, in seconds (against replays). Default 300. */
  tolerance?: number;
  now?: number;
}

/**
 * Whether `body` (the raw request body, as text) was signed with one of `secret` by the server, recently. Pass the
 * `Editora-Signature` header as `header`. Several secrets while you rotate.
 */
export async function verifyWebhook(body: string, header: string | null | undefined, secret: string | string[], options: VerifyWebhookOptions = {}): Promise<boolean> {
  if (!header || typeof body !== 'string') return false;
  const parts = new Map<string, string[]>();
  for (const part of header.split(',')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    const key = part.slice(0, at).trim();
    parts.set(key, [...(parts.get(key) ?? []), part.slice(at + 1).trim()]);
  }
  const t = Number(parts.get('t')?.[0]);
  const signatures = parts.get('v1') ?? [];
  if (!Number.isInteger(t) || !signatures.length) return false;
  const now = Math.floor((options.now ?? Date.now()) / 1000);
  if (Math.abs(now - t) > (options.tolerance ?? 300)) return false;
  for (const each of Array.isArray(secret) ? secret : [secret]) {
    const expected = await hmac(each, `${t}.${body}`);
    if (signatures.some((signature) => same(signature, expected))) return true;
  }
  return false;
}

/** Checks webhook settings, so a typo fails at start-up rather than silently. */
export function checkWebhooks(webhooks: Webhook[]): void {
  for (const hook of webhooks) {
    let url: URL;
    try {
      url = new URL(hook.url);
    } catch {
      throw new Error(`webhook url is not a URL: ${String(hook.url)}`);
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`webhook url must be http(s): ${hook.url}`);
    if (typeof hook.secret !== 'string' || hook.secret.length < 16) throw new Error('webhook secret must be at least 16 characters');
    for (const type of hook.events ?? []) if (!WEBHOOK_EVENTS.includes(type)) throw new Error(`unknown webhook event: ${type}`);
  }
}

/** Delay after try `n` (1-based) of a delivery failed: 1 s, 5 s, 25 s, about 2 min, then 3 min. */
const backoff = (n: number) => Math.min(180_000, 1000 * 5 ** (n - 1)) * (0.8 + Math.random() * 0.4);

let sequence = 0;
const newId = () => `evt_${Date.now().toString(36)}${(sequence++ % 1296).toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 8)}`;

interface Delivery {
  hook: Webhook;
  event: WebhookEvent;
  body: string;
  tries: number;
}

/**
 * Sends events to webhooks. `send` queues one; `room changed` calls are gathered per room. `schedule` runs a
 * delivery later (setTimeout on Node; a Worker passes its own) and `track` is given each delivery's promise (a
 * Worker's `waitUntil`).
 */
export class WebhookSender {
  private readonly queue: Delivery[] = [];
  private active = 0;
  private readonly changed = new Map<string, { users: Map<string, WebhookUser>; timer: ReturnType<typeof setTimeout> | null; last: number }>();
  private closed = false;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private readonly hooks: Webhook[],
    private readonly options: WebhookOptions = {},
    private readonly track: (promise: Promise<unknown>) => void = () => {}
  ) {
    checkWebhooks(hooks);
  }

  get enabled(): boolean {
    return this.hooks.length > 0;
  }

  /** Sends `event` to every webhook that wants it. */
  send(type: WebhookEventType, room: string, fields: Partial<Pick<WebhookEvent, 'users' | 'reason'>> = {}): void {
    if (this.closed || !this.hooks.length) return;
    const event: WebhookEvent = { id: newId(), type, room, at: new Date().toISOString(), ...fields };
    const body = JSON.stringify(event);
    for (const hook of this.hooks) {
      if (hook.events && !hook.events.includes(type)) continue;
      this.enqueue({ hook, event, body, tries: 0 });
    }
  }

  /** `user` changed `room`: one `document.changed` per interval, naming everyone since the last. */
  changedBy(room: string, user: WebhookUser): void {
    if (this.closed || !this.hooks.some((hook) => !hook.events || hook.events.includes('document.changed'))) return;
    let entry = this.changed.get(room);
    if (!entry) this.changed.set(room, (entry = { users: new Map(), timer: null, last: 0 }));
    entry.users.set(user.id, user);
    if (entry.timer) return;
    const interval = this.options.changedInterval ?? 5000;
    const wait = Math.max(0, entry.last + interval - Date.now());
    entry.timer = this.later(() => {
      const current = this.changed.get(room);
      if (!current) return;
      current.timer = null;
      current.last = Date.now();
      const users = Array.from(current.users.values());
      current.users.clear();
      this.send('document.changed', room, { users });
      // Forget rooms that went quiet.
      this.later(() => {
        const again = this.changed.get(room);
        if (again && !again.timer && !again.users.size) this.changed.delete(room);
      }, interval);
    }, wait);
  }

  /** Sends what is gathered now (a room closing, the server stopping). */
  flushChanged(room?: string): void {
    for (const [name, entry] of this.changed) {
      if (room !== undefined && name !== room) continue;
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = null;
      if (entry.users.size) this.send('document.changed', name, { users: Array.from(entry.users.values()) });
      this.changed.delete(name);
    }
  }

  /** Stops sending: what is in flight finishes, nothing more is tried. Resolves once in-flight deliveries end. */
  async close(waitMs = 5000): Promise<void> {
    this.flushChanged();
    const deadline = Date.now() + waitMs;
    // Deliveries not yet tried get one go.
    while ((this.queue.length || this.active) && Date.now() < deadline) {
      this.pump();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    this.closed = true;
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
  }

  private later(run: () => void, ms: number): ReturnType<typeof setTimeout> {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    (timer as { unref?: () => void }).unref?.();
    this.timers.add(timer);
    return timer;
  }

  private enqueue(delivery: Delivery): void {
    const max = this.options.maxQueued ?? 1000;
    while (this.queue.length >= max) {
      const dropped = this.queue.shift()!;
      this.options.onError?.(dropped.event, dropped.hook.url, new Error('too many webhook deliveries waiting'));
    }
    this.queue.push(delivery);
    this.pump();
  }

  private pump(): void {
    while (this.active < 8 && this.queue.length) {
      const delivery = this.queue.shift()!;
      this.active++;
      const sent = this.deliver(delivery).finally(() => {
        this.active--;
        this.pump();
      });
      this.track(sent);
    }
  }

  private async deliver(delivery: Delivery): Promise<void> {
    delivery.tries++;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.options.timeout ?? 10_000);
      let response: Response;
      try {
        response = await fetch(delivery.hook.url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'user-agent': 'editora-collab-server',
            'editora-event': delivery.event.type,
            'editora-delivery': delivery.event.id,
            'editora-signature': await signWebhook(delivery.body, delivery.hook.secret)
          },
          body: delivery.body,
          signal: controller.signal,
          redirect: 'manual'
        });
      } finally {
        clearTimeout(timer);
      }
      // Read the body so the connection is reused.
      await response.arrayBuffer().catch(() => undefined);
      if (response.status >= 200 && response.status < 300) return;
      // A 4xx other than 408/409/429 will not succeed later.
      const lasting = response.status >= 400 && response.status < 500 && ![408, 409, 425, 429].includes(response.status);
      throw Object.assign(new Error(`webhook answered ${response.status}`), { lasting });
    } catch (error) {
      const lasting = (error as { lasting?: boolean }).lasting === true;
      if (!lasting && !this.closed && delivery.tries < (this.options.attempts ?? 6)) {
        this.later(() => this.enqueue(delivery), backoff(delivery.tries));
        return;
      }
      this.options.onError?.(delivery.event, delivery.hook.url, error);
    }
  }
}
