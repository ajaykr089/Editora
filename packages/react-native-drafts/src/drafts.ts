import { AppState } from 'react-native';
import { Shelf, type KeyValueStorage } from './shelf';

export interface DraftsOptions<T = unknown> {
  storage: KeyValueStorage;
  /** Keeps these apart from others in the same storage, such as `drafts-${userId}`. Default `drafts`. */
  name?: string;
  /** Milliseconds without a change before it is written. Default 400. */
  delay?: number;
  /** The longest wait while somebody writes without a pause. Default 3000. */
  maxWait?: number;
  /** Older ones are removed. In milliseconds. Without it they stay. */
  maxAge?: number;
  /** How many earlier versions of a draft are kept. Default 0. */
  versions?: number;
  /** The least time between two of those. Default 5 minutes. */
  versionEvery?: number;
  /** Raise it when what you keep changes its shape, and give `migrate`. Default 1. */
  schema?: number;
  migrate?: (value: unknown, from: number) => T;
  /** Kept with a draft for lists of drafts, such as a title. */
  describe?: (value: T, key: string) => unknown;
  /** Not worth a draft: it is removed instead. Default: nothing, and texts without a letter. */
  isEmpty?: (value: T) => boolean;
  /** The storage is full or does not answer, or a draft is damaged. */
  onError?: (error: unknown, key?: string) => void;
}

export interface Draft<T> {
  value: T;
  /** Milliseconds since 1970. */
  savedAt: number;
  /** The version on your server it was started from. */
  revision?: string | number;
}

export interface DraftInfo {
  key: string;
  savedAt: number;
  /** In characters. */
  size: number;
  /** What `describe` returned. */
  about?: any;
}

export interface DraftVersion<T> extends Draft<T> {
  id: string;
}

export interface OpenOptions<T> {
  /** What your server has. A draft that is the same is not a draft. */
  saved?: T;
  /** Of `saved`. With it you are told when the server has a newer version than the draft was made from. */
  revision?: string | number;
}

/** `clean`: there is nothing that is not on the server. `failed`: it could not be written, and is tried again. */
export type DraftStatus = 'loading' | 'clean' | 'unsaved' | 'saving' | 'saved' | 'failed';

export interface DraftState<T> {
  status: DraftStatus;
  /** What was there when it was opened, until `restore`, `dismiss` or `discard`. */
  found: Draft<T> | null;
  /** The server has another version than the one `found` was made from. */
  conflict: boolean;
  savedAt?: number;
  error?: unknown;
}

interface Meta {
  at: number;
  schema: number;
  revision?: string | number;
  about?: unknown;
}

const nothing = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && !value.trim());
const AGAIN = [2_000, 10_000, 30_000];

/** One document that is being written. Get it from `drafts.open(key)`, and `close()` it. */
export class OpenDraft<T> {
  private state: DraftState<T> = { status: 'loading', found: null, conflict: false };
  private listeners = new Set<() => void>();
  private waiting: { value: T } | undefined;
  private since = 0;
  private timer: number | undefined;
  private failures = 0;
  private writing: Promise<void> | undefined;
  /** What is in the storage, as text. */
  private kept: string | undefined;
  private base: string | undefined;
  private revision: string | number | undefined;
  private lastVersion = 0;
  private uses = 0;
  /** What was found is an earlier version by now, as something else was written. */
  private aside: string | undefined;
  private sentBefore = false;
  /** Resolves once the storage was read. Never rejects. */
  readonly ready: Promise<void>;

  /** @internal */
  constructor(readonly key: string, private home: Home<T>, options: OpenOptions<T>) {
    this.rebase(options);
    this.ready = this.load();
  }

  getState = (): DraftState<T> => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  private set(next: Partial<DraftState<T>>): void {
    this.state = { ...this.state, ...next };
    this.listeners.forEach((listener) => listener());
  }

  /** Says what your server has now. */
  rebase({ saved, revision }: OpenOptions<T>): void {
    this.base = saved === undefined ? undefined : JSON.stringify(saved);
    this.revision = revision;
    const { found } = this.state;
    if (found) this.set({ conflict: this.differs(found) });
    // What was written while the last version was sent is made from that one.
    if (this.sentBefore && revision !== undefined && this.kept !== undefined && !this.waiting) {
      this.waiting = { value: JSON.parse(this.kept) as T };
      this.kept = undefined;
      this.plan();
    }
    this.sentBefore = false;
  }
  private differs({ revision }: Draft<T>): boolean {
    return revision !== undefined && this.revision !== undefined && revision !== this.revision;
  }

  private async load(): Promise<void> {
    let found: Draft<T> | null = null;
    try {
      found = await this.home.read(this.key);
    } catch (error) {
      this.home.failed(error, this.key);
    }
    if (found) {
      this.kept = JSON.stringify(found.value);
      if (this.kept === this.base) {
        found = null;
        await this.erase();
      }
    }
    // Something was written while it was read: that goes on.
    this.set({ found, conflict: !!found && this.differs(found), savedAt: found?.savedAt, status: this.waiting ? 'unsaved' : found ? 'saved' : 'clean' });
    if (this.waiting) this.plan();
  }

  /** Call it with every change. It is written after a pause. */
  save(value: T): void {
    this.since ||= Date.now();
    this.waiting = { value };
    this.failures = 0;
    if (this.state.status === 'loading') return;
    if (this.state.status !== 'unsaved') this.set({ status: 'unsaved' });
    this.plan();
  }

  private plan(after = this.home.options.delay ?? 400): void {
    clearTimeout(this.timer);
    const most = this.failures ? after : Math.max(0, this.since + (this.home.options.maxWait ?? 3000) - Date.now());
    this.timer = setTimeout(() => void this.flush(), Math.min(after, most));
  }

  /** Writes now what is still waiting. Resolves to whether everything is kept. Never rejects. */
  async flush(): Promise<boolean> {
    await this.ready;
    clearTimeout(this.timer);
    await this.alone(() => (this.waiting ? this.write() : undefined));
    // Changed again meanwhile: that has its own timer.
    return this.state.status !== 'failed';
  }

  /** One after the other. `work` must not reject. */
  private async alone(work: () => Promise<void> | void): Promise<void> {
    while (this.writing) await this.writing;
    // Always ends later than it starts, or the mark that it is busy would stay.
    this.writing = Promise.resolve()
      .then(work)
      .then(() => void (this.writing = undefined));
    await this.writing;
  }

  private async write(): Promise<void> {
    const { value } = this.waiting!;
    this.waiting = undefined;
    this.since = 0;
    try {
      const { found } = this.state;
      const text = JSON.stringify(value);
      if (text !== undefined && text === this.kept) {
        this.set({ status: 'saved' });
        return;
      }
      const { isEmpty = nothing, versions = 0, versionEvery = 300_000 } = this.home.options;
      const same = text === undefined || text === this.base;
      // The draft that was found, and that nobody has decided about, is not written over. An editor may report the text it
      // was opened with, which is no change at all.
      const undecided = !!found && !this.aside;
      if (undecided && (same || isEmpty(value))) {
        this.set({ status: 'saved' });
        return;
      }
      this.set({ status: 'saving' });
      if (this.kept !== undefined && (undecided || (versions > 0 && Date.now() - this.lastVersion >= versionEvery))) {
        const version = await this.home.addVersion(this.key, Math.max(versions, 1)).catch((error) => {
          if (undecided) throw error;
          this.home.failed(error, this.key);
          return undefined;
        });
        this.lastVersion = Date.now();
        if (undecided) this.aside = version;
      }
      if (same || isEmpty(value)) {
        await this.home.remove(this.key, same && !found);
        this.kept = undefined;
        this.done({ status: 'clean', savedAt: undefined });
      } else {
        const savedAt = Date.now();
        await this.home.write(this.key, value, text, { savedAt, revision: this.revision });
        this.kept = text;
        this.done({ status: 'saved', savedAt });
      }
    } catch (error) {
      this.waiting ??= { value };
      this.set({ status: 'failed', error });
      this.home.failed(error, this.key);
      this.plan(AGAIN[Math.min(this.failures, AGAIN.length - 1)]);
      this.failures += 1;
    }
  }
  private done(next: Partial<DraftState<T>>): void {
    this.failures = 0;
    this.set({ error: undefined, ...next, ...(this.waiting ? { status: 'unsaved' as const } : {}) });
    if (this.uses <= 0 && !this.waiting) this.home.forget(this);
  }

  /** The user goes on with what was found. Gives its value. */
  restore(): T | undefined {
    const { found } = this.state;
    if (found) this.set({ found: null, conflict: false });
    return found?.value;
  }

  /** The user does not want what was found. What was written since stays. */
  async dismiss(): Promise<void> {
    if (!this.state.found) return;
    await this.flush();
    if (!this.aside) return this.discard();
    this.set({ found: null, conflict: false });
    await this.home.removeVersion(this.aside);
  }

  /** Removes the draft and its earlier versions. Rejects when the storage does not let it. */
  async discard(): Promise<void> {
    await this.ready;
    const problems: unknown[] = [];
    await this.alone(() => {
      clearTimeout(this.timer);
      this.waiting = undefined;
      this.since = this.failures = 0;
      return this.erase().catch((error) => void problems.push(error));
    });
    if (problems.length) throw problems[0];
    // Written again while it was removed: that has its own timer.
    this.set({ status: this.waiting ? 'unsaved' : 'clean', found: null, conflict: false, savedAt: undefined, error: undefined });
  }
  private async erase(): Promise<void> {
    await this.home.remove(this.key, true);
    this.kept = undefined;
    this.aside = undefined;
  }

  /**
   * Sends the value, and removes the draft once that worked. If the user has gone on writing meanwhile, the draft stays.
   * Rejects with what `send` rejected with; the draft is still there then.
   */
  async submit<R>(value: T, send: (value: T) => Promise<R> | R): Promise<R> {
    // Whoever opens it again before the answer gets this same draft.
    this.use();
    try {
      return await this.send(value, send);
    } finally {
      await this.close();
    }
  }
  private async send<R>(value: T, send: (value: T) => Promise<R> | R): Promise<R> {
    this.save(value);
    await this.flush();
    const result = await send(value);
    this.base = JSON.stringify(value);
    if ((this.waiting ? JSON.stringify((this.waiting as { value: T }).value) : this.kept ?? this.base) === this.base) {
      // Sent is sent, also when the draft cannot be removed.
      await this.discard().catch((error) => this.home.failed(error, this.key));
    } else this.sentBefore = true;
    return result;
  }

  /** Earlier versions, the newest first. */
  versions(): Promise<DraftVersion<T>[]> {
    return this.home.versions(this.key);
  }

  /** @internal */
  use(): void {
    this.uses += 1;
  }
  /** Writes what is waiting. Resolves when that is done. */
  async close(): Promise<void> {
    this.uses -= 1;
    await this.flush();
    if (this.uses > 0) return;
    // A write that failed is tried again as long as the app runs.
    if (this.state.status !== 'failed') this.home.forget(this);
  }
}

interface Home<T> {
  options: DraftsOptions<T>;
  read(key: string): Promise<Draft<T> | null>;
  write(key: string, value: T, text: string, draft: { savedAt: number; revision?: string | number }): Promise<void>;
  remove(key: string, versionsToo: boolean): Promise<void>;
  addVersion(key: string, most: number): Promise<string | undefined>;
  versions(key: string): Promise<DraftVersion<T>[]>;
  removeVersion(id: string): Promise<void>;
  forget(draft: OpenDraft<T>): void;
  failed(error: unknown, key?: string): void;
}

export interface Drafts<T = unknown> {
  /** Opens the draft of a document. The same key gives the same object until it is closed. */
  open(key: string, options?: OpenOptions<T>): OpenDraft<T>;
  /** Everything that is kept, the newest first. */
  list(): Promise<DraftInfo[]>;
  /** Without opening it. */
  read(key: string): Promise<Draft<T> | null>;
  remove(key: string): Promise<void>;
  /** All of them, such as when the user signs out. */
  clear(): Promise<void>;
  /** Writes what is waiting in every open draft. */
  flush(): Promise<void>;
  /** After a draft was added, changed or removed. */
  subscribe(listener: () => void): () => void;
}

/** Create it once, outside of components. */
export function createDrafts<T = unknown>(options: DraftsOptions<T>): Drafts<T> {
  const { storage, name = 'drafts', maxAge, schema = 1, migrate, describe, onError } = options;
  const shelf = new Shelf<Meta>(storage, 'drafts', name);
  const older = new Shelf<Meta>(storage, 'versions', name);
  const open = new Map<string, OpenDraft<T>>();
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());
  const failed = (error: unknown, key?: string) => onError?.(error, key);

  const parse = (kept: { meta: Meta; text: string } | null): Draft<T> | null => {
    if (!kept) return null;
    const { meta } = kept;
    let value = JSON.parse(kept.text) as T;
    if (meta.schema !== schema) {
      if (!migrate) return null;
      value = migrate(value, meta.schema);
    }
    return { value, savedAt: meta.at, revision: meta.revision };
  };
  const read = async (key: string) => {
    const kept = await shelf.read(key);
    if (kept && maxAge !== undefined && Date.now() - kept.meta.at > maxAge) return null;
    return parse(kept);
  };
  // Ids of versions: when, and of what. Keys may hold any character.
  const versionsOf = async (key: string) => (await older.ids()).filter((id) => id.slice(id.indexOf(' ') + 1) === key).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));

  const home: Home<T> = {
    options,
    read,
    async write(key, value, text, { savedAt, revision }) {
      const meta: Meta = { at: savedAt, schema, revision, about: describe?.(value, key) };
      try {
        await shelf.write(key, meta, text);
      } catch (error) {
        // Full, perhaps. What is written now is worth more than earlier versions.
        const old = await versionsOf(key);
        if (!old.length || open.get(key)?.getState().found) throw error;
        for (const id of old) await older.remove(id);
        await shelf.write(key, meta, text);
      }
      changed();
    },
    async remove(key, versionsToo) {
      await shelf.remove(key);
      if (versionsToo) for (const id of await versionsOf(key)) await older.remove(id);
      changed();
    },
    async addVersion(key, most) {
      const kept = await shelf.read(key);
      if (!kept) return undefined;
      const ids = await versionsOf(key);
      const at = Math.max(kept.meta.at, (parseInt(ids[0] ?? '', 10) || 0) + 1);
      const added = `${at} ${key}`;
      await older.write(added, kept.meta, kept.text);
      for (const id of ids.slice(most - 1)) await older.remove(id);
      return added;
    },
    async versions(key) {
      const all: DraftVersion<T>[] = [];
      for (const id of await versionsOf(key)) {
        try {
          const draft = parse(await older.read(id));
          if (draft) all.push({ ...draft, id });
        } catch (error) {
          failed(error, key);
        }
      }
      return all;
    },
    removeVersion: (id) => older.remove(id),
    forget: (draft) => void (open.get(draft.key) === draft && open.delete(draft.key)),
    failed,
  };

  const flush = async () => void (await Promise.all(Array.from(open.values(), (draft) => draft.flush())));
  // The app may be closed without a word from now on.
  AppState.addEventListener('change', (state) => state !== 'active' && void flush());

  const remove = async (key: string) => {
    const own = open.get(key);
    if (own) await own.discard();
    else await home.remove(key, true);
  };
  const clean = async () => {
    if (maxAge === undefined) return;
    for (const key of await shelf.ids()) {
      if (open.has(key)) continue;
      const meta = await shelf.meta(key);
      if (!meta || Date.now() - meta.at > maxAge) await home.remove(key, true);
    }
    for (const id of await older.ids()) if (Date.now() - parseInt(id, 10) > maxAge) await older.remove(id);
  };
  if (maxAge !== undefined) setTimeout(() => void clean().catch(failed), 5_000);

  return {
    open(key, how = {}) {
      let draft = open.get(key);
      if (!draft) open.set(key, (draft = new OpenDraft<T>(key, home, how)));
      else if (how.saved !== undefined || how.revision !== undefined) draft.rebase(how);
      draft.use();
      return draft;
    },
    async list() {
      const all: DraftInfo[] = [];
      for (const key of await shelf.ids()) {
        try {
          const meta = await shelf.meta(key);
          if (meta && !(maxAge !== undefined && Date.now() - meta.at > maxAge)) all.push({ key, savedAt: meta.at, size: meta.length, about: meta.about });
        } catch (error) {
          failed(error, key);
        }
      }
      return all.sort((a, b) => b.savedAt - a.savedAt);
    },
    read,
    remove,
    async clear() {
      for (const key of new Set([...(await shelf.ids()), ...Array.from(open.keys())])) await remove(key);
      for (const id of await older.ids()) await older.remove(id);
    },
    flush,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
