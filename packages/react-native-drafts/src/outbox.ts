import { AppState } from 'react-native';
import { isNetworkError } from './errors';
import { Shelf, type KeyValueStorage } from './shelf';

export interface JobContext {
  /** The same at every attempt. Send it along, so that your server takes a job once if its answer got lost. */
  id: string;
  /** 1 at first. */
  attempt: number;
  /** Aborted when the job is removed or takes too long. */
  signal: AbortSignal;
  /** The files given to `add`, where they are now. */
  files: string[];
  /** 0 to 1. */
  onProgress(part: number): void;
  /**
   * Does a part of the job once: when the job is tried again, also after the app was closed, it gives what the part gave
   * before. That must be something JSON can hold. The name tells the parts of a job apart.
   */
  step<R>(name: string, work: () => Promise<R> | R): Promise<R>;
}

export type Handlers = Record<string, (payload: any, context: JobContext) => unknown>;
type PayloadOf<H extends Handlers, K extends keyof H> = Parameters<H[K]>[0];

/** Keeps files where the system does not remove them. The addresses that pickers give are only good for a while. */
export interface FileKeeper {
  /** Copies a file. Gives a name for it, not its address: that changes on iOS when the app is updated. */
  keep(uri: string): Promise<string> | string;
  /** The address of a file by that name. */
  uri(name: string): string;
  remove(name: string): Promise<unknown> | unknown;
}

export interface OutboxOptions<H extends Handlers> {
  storage: KeyValueStorage;
  /** What to do for each type of job. A job is done when its handler resolves. */
  handlers: H;
  /** Keeps this one apart from others in the same storage, such as `outbox-${userId}`. Default `outbox`. */
  name?: string;
  /** Calls back with whether there is a connection, at first too. Without it, jobs are tried again after a while. */
  network?: (listener: (online: boolean) => void) => (() => void) | void;
  files?: FileKeeper;
  /** How many jobs run at the same time. Default 2. */
  concurrency?: number;
  /** After so many a job waits for the user. No connection does not count. Default 8. */
  attempts?: number;
  /** Milliseconds before the next one. Default 2 seconds, and twice as long each time, up to 5 minutes. */
  backoff?: (attempt: number) => number;
  /** Milliseconds without progress before an attempt is given up. Default 2 minutes. */
  timeout?: number;
  onDone?: (job: Job, result: any) => void;
  /** It is not tried again by itself. */
  onFailed?: (job: Job, error: unknown) => void;
  /** The storage is full or does not answer, or a job is damaged. */
  onError?: (error: unknown) => void;
}

export interface Job<P = any> {
  id: string;
  type: string;
  payload: P;
  /** `failed` jobs wait for `retry` or `remove`. */
  state: 'waiting' | 'running' | 'failed';
  /** Those that failed. */
  attempts: number;
  createdAt: number;
  /** While it runs, once it is known. 0 to 1. */
  progress?: number;
  /** Of the last attempt. */
  error?: string;
  /** When it is tried again. */
  nextAt?: number;
  replace?: string;
  group?: string;
  /** The files given to `add`, where they are now. */
  files?: string[];
}

export interface AddOptions {
  /** Takes the place of a job of the same type and name that was not sent yet, such as an older version of a document. */
  replace?: string;
  /** Jobs of a group are done one after the other. One that failed for good does not hold up the rest. */
  group?: string;
  /** Files the job needs, copied by `files` of the outbox. */
  files?: string[];
}

export interface OutboxState {
  /** In the order they were added. */
  jobs: readonly Job[];
  online: boolean;
  paused: boolean;
  /** The storage was not read yet. */
  loading: boolean;
}

export interface Outbox<H extends Handlers = Handlers> {
  /** Resolves with its id once the job is kept: from then on it is not lost. Rejects when it cannot be kept. */
  add<K extends keyof H & string>(type: K, payload: PayloadOf<H, K>, options?: AddOptions): Promise<string>;
  /** Tries a job again now, or every one that failed. */
  retry(id?: string): Promise<void>;
  /** Stops it if it runs, and forgets it. */
  remove(id: string): Promise<void>;
  /** All of them, such as when the user signs out. */
  clear(): Promise<void>;
  /** Until `resume`, such as while nobody is signed in. What runs is finished. */
  pause(): void;
  resume(): void;
  /** Tries everything now. Resolves when nothing runs any more, which makes it fit for a background task. */
  flush(): Promise<void>;
  /** The newest job of a type that was not sent yet, by its `replace`. Its payload is newer than what the server has. */
  find<K extends keyof H & string>(type: K, replace: string): Promise<Job<PayloadOf<H, K>> | undefined>;
  /** Resolves when the jobs of before were read. */
  ready: Promise<void>;
  getState(): OutboxState;
  subscribe(listener: () => void): () => void;
  /** Stops everything. The jobs stay in the storage. */
  close(): void;
}

interface Meta {
  type: string;
  seq: number;
  at: number;
  attempts: number;
  /** Attempts that never ended, as the app was closed or crashed. */
  open?: number;
  failed?: boolean;
  error?: string;
  replace?: string;
  group?: string;
  files?: string[];
  steps?: Record<string, unknown>;
}
interface Entry {
  id: string;
  meta: Meta;
  payload: unknown;
  text: string;
  view: Job;
  nextAt: number;
  /** Waits for a connection, not for its time. */
  offline?: boolean;
  /** Attempts without a connection, one after the other. */
  misses: number;
  /** The app was in the background during this attempt, where the system stops it. */
  away?: boolean;
  /** Asked for by the user: also when there seems to be no connection. */
  forced?: boolean;
  running?: { stop: (reason: Error) => void };
  progress?: number;
}

/** An app that is closed five times during the same job most likely crashes on it. */
const CRASHES = 5;
/** Longer timers run at once instead. */
const LONGEST = 2_147_000_000;
const waitFor = (attempt: number) => Math.min(300_000, 2_000 * 2 ** (attempt - 1)) * (0.75 + Math.random() / 2);
const words = (error: unknown): string => String((error as Error)?.message ?? error).slice(0, 500);
let made = 0;

/** Create it once, outside of components: two of the same name would send everything twice. */
export function createOutbox<H extends Handlers>(options: OutboxOptions<H>): Outbox<H> {
  const { storage, handlers, name = 'outbox', network, files: keeper, concurrency = 2, attempts: most = 8, backoff = waitFor, timeout = 120_000, onDone, onFailed, onError } = options;
  const shelf = new Shelf<Meta>(storage, 'outbox', name);
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let seq = 0;
  let running = 0;
  let closed = false;
  let timer: number | undefined;
  const idle: (() => void)[] = [];
  let state: OutboxState = { jobs: [], online: true, paused: false, loading: true };

  const report = (error: unknown) => onError?.(error);
  const tell = (next: Partial<OutboxState> = {}) => {
    state = { ...state, ...next, jobs: Array.from(entries.values(), ({ view }) => view) };
    listeners.forEach((listener) => listener());
  };
  const placesOf = (files: string[]) => files.map((file) => (keeper ? keeper.uri(file) : file));
  const look = (entry: Entry) => {
    const { id, meta, payload, progress, nextAt } = entry;
    entry.view = {
      id, type: meta.type, payload, state: entry.running ? 'running' : meta.failed ? 'failed' : 'waiting', attempts: meta.attempts, createdAt: meta.at,
      ...(entry.running && progress !== undefined ? { progress } : {}), ...(meta.error !== undefined ? { error: meta.error } : {}),
      ...(!entry.running && !meta.failed && nextAt > Date.now() ? { nextAt } : {}), ...(meta.replace !== undefined ? { replace: meta.replace } : {}), ...(meta.group !== undefined ? { group: meta.group } : {}),
      ...(meta.files ? { files: placesOf(meta.files) } : {}),
    };
    return entry.view;
  };
  const keep = (entry: Entry): Promise<void> => (entries.get(entry.id) === entry ? shelf.write(entry.id, { ...entry.meta }, entry.text) : Promise.resolve());
  const forget = async ({ id, meta }: Entry) => {
    entries.delete(id);
    await shelf.remove(id);
    for (const file of meta.files ?? []) await keeper?.remove(file);
  };
  const lane = ({ meta: { type, group, replace } }: Entry) => (group !== undefined ? `g ${group}` : replace !== undefined ? `r ${type} ${replace}` : undefined);

  function pump() {
    clearTimeout(timer);
    if (closed || state.loading) return;
    let next = Infinity;
    const busy = new Set<string>();
    for (const entry of Array.from(entries.values())) {
      if (entry.meta.failed) continue;
      const own = lane(entry);
      const free = own === undefined || !busy.has(own);
      if (own !== undefined) busy.add(own);
      if (entry.running || !free || state.paused || running >= concurrency) continue;
      if (!entry.forced) {
        if (!state.online) continue;
        if (entry.nextAt > Date.now()) {
          next = Math.min(next, entry.nextAt);
          continue;
        }
      }
      void run(entry);
    }
    if (next < Infinity) timer = setTimeout(pump, Math.min(LONGEST, Math.max(0, next - Date.now())));
    if (!running) {
      entries.forEach((entry) => (entry.forced = false));
      idle.splice(0).forEach((done) => done());
    }
  }

  async function run(entry: Entry) {
    const { id, meta, payload } = entry;
    const control = new AbortController();
    let alive = true;
    let watch: number | undefined;
    let stop!: (reason: Error) => void;
    const stopped = new Promise<never>((_resolve, reject) => {
      stop = (reason) => {
        alive = false;
        clearTimeout(watch);
        reject(reason);
        control.abort();
      };
    });
    stopped.catch(() => undefined);
    const rewind = () => {
      clearTimeout(watch);
      if (alive) watch = setTimeout(() => stop(new Error('It took too long.')), timeout);
    };
    running += 1;
    entry.running = { stop };
    entry.progress = undefined;
    entry.offline = false;
    entry.forced = false;
    entry.away = false;
    look(entry);
    tell();
    const attempt = meta.attempts + 1;
    let result: unknown;
    let problem: { error: unknown } | undefined;
    try {
      const handler = handlers[meta.type];
      if (!handler) throw Object.assign(new Error(`There is no handler for "${meta.type}".`), { permanent: true });
      // Written down before it starts, to notice a job that crashes the app each time.
      meta.open = (meta.open ?? 0) + 1;
      await keep(entry).catch(report);
      if (!alive) await stopped;
      rewind();
      const context: JobContext = {
        id,
        attempt,
        signal: control.signal,
        files: placesOf(meta.files ?? []),
        onProgress(part) {
          if (!alive) return;
          rewind();
          const progress = Math.round(Math.min(1, Math.max(0, part)) * 100) / 100;
          if (!Number.isFinite(progress) || progress === entry.progress) return;
          entry.progress = progress;
          look(entry);
          tell();
        },
        async step(step, work) {
          const steps = (meta.steps ??= {});
          if (Object.prototype.hasOwnProperty.call(steps, step)) return steps[step] as any;
          const made = await work();
          if (!alive) return stopped;
          rewind();
          steps[step] = made === undefined ? null : made;
          await keep(entry).catch(report);
          return made;
        },
      };
      result = await Promise.race([Promise.resolve(handler(payload, context)), stopped]);
    } catch (error) {
      problem = { error };
    }
    alive = false;
    clearTimeout(watch);
    running -= 1;
    entry.running = undefined;
    entry.progress = undefined;
    // Removed meanwhile, or the outbox was closed.
    if (closed || entries.get(id) !== entry) return pump();
    try {
      if (!problem) {
        const done = entry.view;
        entries.delete(id);
        tell();
        pump();
        // Sent is sent, also when it cannot be removed.
        await forget(entry).catch(report);
        onDone?.(done, result);
        return;
      }
      const { error } = problem;
      const { permanent, retryAfter, status } = (error ?? {}) as { permanent?: boolean; retryAfter?: number; status?: number };
      const newer = meta.replace !== undefined && Array.from(entries.values()).some((other) => other !== entry && replaces(other, entry) && other.meta.seq > meta.seq);
      if (newer) {
        entries.delete(id);
        tell();
        pump();
        await forget(entry);
        return;
      }
      meta.open = undefined;
      meta.error = words(error);
      entry.offline = !permanent && (isNetworkError(error) || (!!entry.away && status === undefined));
      if (entry.offline) entry.misses += 1;
      else {
        entry.misses = 0;
        meta.attempts = attempt;
      }
      meta.failed = permanent || meta.attempts >= most || undefined;
      entry.nextAt = Date.now() + (retryAfter ?? backoff(entry.offline ? entry.misses : meta.attempts));
      const view = look(entry);
      tell();
      pump();
      await keep(entry);
      if (meta.failed) onFailed?.(view, error);
    } catch (error) {
      report(error);
    }
  }
  const replaces = (a: Entry, b: Entry) => a.meta.type === b.meta.type && a.meta.replace === b.meta.replace;

  const load = async () => {
    const found: Entry[] = [];
    for (const id of await shelf.ids()) {
      try {
        const kept = await shelf.read(id);
        if (!kept) continue;
        const { meta, text } = kept;
        const entry: Entry = { id, meta, text, payload: text ? JSON.parse(text) : undefined, nextAt: 0, misses: 0, view: undefined as unknown as Job };
        if ((meta.open ?? 0) >= CRASHES && !meta.failed) {
          meta.failed = true;
          meta.error = 'The app was closed each time during this.';
        }
        found.push(entry);
      } catch (error) {
        report(error);
      }
    }
    found.sort((a, b) => a.meta.seq - b.meta.seq);
    const added = Array.from(entries.values());
    entries.clear();
    for (const entry of found) {
      // The app was closed after the newer one was written, and before this one was removed.
      if (entry.meta.replace !== undefined && found.some((other) => replaces(other, entry) && other.meta.seq > entry.meta.seq)) {
        void forget(entry).catch(report);
        continue;
      }
      look(entry);
      entries.set(entry.id, entry);
      seq = Math.max(seq, entry.meta.seq);
    }
    added.forEach((entry) => entries.set(entry.id, entry));
  };
  // A storage that does not answer at first gets a second and a third chance.
  const ready = (async () => {
    for (let time = 0; ; time += 1) {
      try {
        await load();
        break;
      } catch (error) {
        report(error);
        if (closed) return;
        await new Promise<void>((resolve) => void setTimeout(resolve, Math.min(30_000, 500 * 2 ** time)));
      }
    }
    tell({ loading: false });
    pump();
  })();

  /** Those that failed for want of a connection need not wait for their time. */
  const hurry = () => {
    entries.forEach((entry) => {
      if (entry.offline) entry.nextAt = 0;
    });
    pump();
  };
  const offNetwork = network?.((online) => {
    if (online === state.online) return;
    tell({ online });
    if (online) hurry();
  });
  const app = AppState.addEventListener('change', (now) => {
    if (now === 'active') hurry();
    else entries.forEach((entry) => (entry.away = true));
  });

  const remove = async (id: string) => {
    await ready;
    const entry = entries.get(id);
    if (!entry) return;
    entries.delete(id);
    entry.running?.stop(new Error('It was removed.'));
    tell();
    pump();
    await forget(entry);
  };

  return {
    ready,
    async add(type, payload, { replace, group, files = [] } = {}) {
      if (!handlers[type]) throw new Error(`There is no handler for "${type}".`);
      // As it is now, whatever the app does with the object later.
      const text = payload === undefined ? '' : JSON.stringify(payload);
      await ready;
      if (closed) throw new Error('The outbox was closed.');
      const id = `${Date.now().toString(36)}-${(made += 1).toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const meta: Meta = { type, seq: (seq += 1), at: Date.now(), attempts: 0, replace, group };
      const kept: string[] = [];
      try {
        for (const uri of files) kept.push(keeper ? await keeper.keep(uri) : uri);
        if (kept.length) meta.files = kept;
        await shelf.write(id, meta, text);
      } catch (error) {
        for (const file of kept) await Promise.resolve(keeper?.remove(file)).catch(() => undefined);
        await shelf.remove(id).catch(() => undefined);
        throw error;
      }
      const entry: Entry = { id, meta, text, payload: text ? JSON.parse(text) : undefined, nextAt: 0, misses: 0, view: undefined as unknown as Job };
      look(entry);
      const old = replace === undefined ? [] : Array.from(entries.values()).filter((other) => replaces(other, entry) && !other.running && other.meta.seq < meta.seq);
      // A newer one was faster to be written: this one is out of date already.
      const late = replace !== undefined && Array.from(entries.values()).some((other) => replaces(other, entry) && other.meta.seq > meta.seq);
      old.forEach((other) => entries.delete(other.id));
      if (!late) entries.set(id, entry);
      // Copying files takes its time, so that a later one can be ready before.
      const sorted = Array.from(entries.values()).sort((a, b) => a.meta.seq - b.meta.seq);
      entries.clear();
      sorted.forEach((other) => entries.set(other.id, other));
      tell();
      pump();
      for (const other of late ? [entry] : old) await forget(other).catch(report);
      return id;
    },
    async retry(id) {
      await ready;
      const again = Array.from(entries.values()).filter((entry) => (id === undefined ? entry.meta.failed : entry.id === id) && !entry.running);
      for (const entry of again) {
        Object.assign(entry.meta, { failed: undefined, attempts: 0, open: undefined });
        entry.nextAt = 0;
        entry.forced = true;
        look(entry);
      }
      tell();
      pump();
      await Promise.all(again.map((entry) => keep(entry).catch(report)));
    },
    remove,
    async clear() {
      await ready;
      await Promise.all(Array.from(entries.keys(), remove));
    },
    pause: () => tell({ paused: true }),
    resume() {
      tell({ paused: false });
      hurry();
    },
    async flush() {
      await ready;
      if (closed) return;
      entries.forEach((entry) => (entry.forced = true));
      await new Promise<void>((resolve) => {
        idle.push(resolve);
        pump();
      });
    },
    async find(type, replace) {
      await ready;
      return Array.from(entries.values()).reverse().find(({ meta }) => meta.type === type && meta.replace === replace)?.view;
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      app.remove();
      if (typeof offNetwork === 'function') offNetwork();
      entries.forEach((entry) => entry.running?.stop(new Error('The outbox was closed.')));
      idle.splice(0).forEach((done) => done());
    },
  };
}
