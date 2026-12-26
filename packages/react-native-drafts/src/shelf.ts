type Maybe<T> = Promise<T> | T;

/**
 * Where everything is kept. AsyncStorage and `expo-sqlite/kv-store` fit as they are. `setItem` must write all of a value
 * or nothing, as those two do.
 */
export interface KeyValueStorage {
  getItem(key: string): Maybe<string | null | undefined>;
  setItem(key: string, value: string): Maybe<unknown>;
  removeItem(key: string): Maybe<unknown>;
  /** Used to find everything again if the list of what is kept was damaged. */
  getAllKeys?(): Maybe<readonly string[]>;
}

/** Keeps everything in memory only, for tests and previews. */
export function createMemoryStorage(): KeyValueStorage {
  const all = new Map<string, string>();
  return { getItem: (key) => all.get(key) ?? null, setItem: (key, value) => void all.set(key, value), removeItem: (key) => void all.delete(key), getAllKeys: () => Array.from(all.keys()) };
}

type Slot = 'a' | 'b';
interface Head<Meta> {
  /** Of the text. */
  length: number;
  /** Where the parts of a long text are. A short one follows the head. */
  slot?: Slot;
  parts?: number;
  meta: Meta;
}
export interface Kept<Meta> {
  meta: Meta;
  text: string;
}

/** Android cannot read a row of more than 2 MB from AsyncStorage, and a character takes up to 3 bytes. */
const PART = 200_000;

/** In pieces, without cutting a character such as an emoji in two: half of one cannot be stored. */
export function pieces(text: string, size = PART): string[] {
  const all: string[] = [];
  for (let at = 0; at < text.length; ) {
    let end = Math.min(text.length, at + size);
    const last = text.charCodeAt(end - 1);
    if (end < text.length && last >= 0xd800 && last <= 0xdbff) end -= 1;
    all.push(text.slice(at, end));
    at = end;
  }
  return all;
}

/**
 * Texts by id. A text is there as it was before or as it is now, whenever the app is closed: the parts of a long one are
 * written beside the old ones, and only then the head that points to them.
 */
export class Shelf<Meta> {
  private last = new Map<string, Promise<unknown>>();
  private list: Promise<Set<string>> | undefined;

  private prefix: string;
  constructor(private storage: KeyValueStorage, kind: string, name: string) {
    this.prefix = `editora:${kind}:${encodeURIComponent(name)}:`;
  }

  /** Work on one key is done in the order it was asked for. */
  private after<T>(id: string, work: () => Promise<T>): Promise<T> {
    const next = (this.last.get(id) ?? Promise.resolve()).then(work, work);
    const quiet = next.then(
      () => undefined,
      () => undefined
    );
    this.last.set(id, quiet);
    void quiet.then(() => this.last.get(id) === quiet && this.last.delete(id));
    return next;
  }

  private key(id: string): string {
    return this.prefix + encodeURIComponent(id);
  }

  private async head(id: string): Promise<{ head: Head<Meta>; rest: string } | null> {
    const raw = await this.storage.getItem(this.key(id));
    if (typeof raw !== 'string') return null;
    const cut = raw.indexOf('\n');
    try {
      const head = JSON.parse(raw.slice(0, cut)) as Head<Meta>;
      if (cut > 0 && typeof head?.length === 'number') return { head, rest: raw.slice(cut + 1) };
    } catch {
      // Told below.
    }
    throw new Error(`What was kept for "${id}" is damaged.`);
  }

  read(id: string): Promise<Kept<Meta> | null> {
    return this.after(this.key(id), async () => {
      const found = await this.head(id);
      if (!found) return null;
      const { head, rest } = found;
      let text = rest;
      for (let part = 0; part < (head.parts ?? 0); part += 1) text += (await this.storage.getItem(`${this.key(id)}#${head.slot}.${part}`)) ?? '';
      if (text.length !== head.length) throw new Error(`What was kept for "${id}" is damaged.`);
      return { meta: head.meta, text };
    });
  }

  /** What was written with it, without the whole of a long text. */
  meta(id: string): Promise<(Meta & { length: number }) | null> {
    return this.after(this.key(id), async () => {
      const found = await this.head(id);
      return found && { ...found.head.meta, length: found.head.length };
    });
  }

  write(id: string, meta: Meta, text: string): Promise<void> {
    return this.after(this.key(id), async () => {
      // Listed first: something listed that is not there does no harm, the other way round it is never found.
      await this.enlist(id, true);
      const old = await this.head(id).catch(() => null);
      const before = old?.head.slot;
      const head: Head<Meta> = { length: text.length, meta };
      if (text.length <= PART) {
        await this.storage.setItem(this.key(id), `${JSON.stringify(head)}\n${text}`);
      } else {
        const parts = pieces(text);
        head.slot = before === 'a' ? 'b' : 'a';
        head.parts = parts.length;
        try {
          for (let part = 0; part < parts.length; part += 1) await this.storage.setItem(`${this.key(id)}#${head.slot}.${part}`, parts[part]);
          await this.storage.setItem(this.key(id), `${JSON.stringify(head)}\n`);
        } catch (error) {
          // Half of it in a full storage would leave no room for anything else.
          await this.clear(id, head.slot).catch(() => undefined);
          throw error;
        }
      }
      // It is safe by now. What is left over is only a waste of space.
      try {
        if (head.slot) await this.clear(id, head.slot, head.parts);
        if (before) await this.clear(id, before);
      } catch {
        // The next one that is written tries again.
      }
    });
  }

  remove(id: string): Promise<void> {
    return this.after(this.key(id), async () => {
      await this.storage.removeItem(this.key(id));
      await this.clear(id, 'a');
      await this.clear(id, 'b');
      await this.enlist(id, false);
    });
  }

  /** From the last part back, so that none is left behind a gap if the app is closed halfway. */
  private async clear(id: string, slot: Slot, from = 0): Promise<void> {
    const at = (part: number) => `${this.key(id)}#${slot}.${part}`;
    let end = from;
    while (typeof (await this.storage.getItem(at(end))) === 'string') end += 1;
    while (end > from) await this.storage.removeItem(at((end -= 1)));
  }

  private get listKey(): string {
    return `${this.prefix}#list`;
  }

  private all(): Promise<Set<string>> {
    this.list ??= (async () => {
      try {
        const known = JSON.parse((await this.storage.getItem(this.listKey)) ?? '') as unknown;
        if (Array.isArray(known)) return new Set(known.filter((id): id is string => typeof id === 'string'));
      } catch (error) {
        // Not there yet, or damaged. A storage that does not answer is another matter.
        if (!(error instanceof SyntaxError)) throw error;
      }
      const keys = (await this.storage.getAllKeys?.()) ?? [];
      return new Set(keys.filter((key) => key.startsWith(this.prefix) && !key.slice(this.prefix.length).includes('#')).map((key) => decodeURIComponent(key.slice(this.prefix.length))));
    })().catch((error) => {
      this.list = undefined;
      throw error;
    });
    return this.list;
  }

  /** Every id that may be there. */
  async ids(): Promise<string[]> {
    return Array.from(await this.all());
  }

  private enlist(id: string, there: boolean): Promise<void> {
    // Its key cannot be that of a text, as `#` in an id is encoded.
    return this.after(this.listKey, async () => {
      const all = await this.all();
      if (all.has(id) === there) return;
      const next = new Set(all);
      if (there) next.add(id);
      else next.delete(id);
      await this.storage.setItem(this.listKey, JSON.stringify(Array.from(next)));
      this.list = Promise.resolve(next);
    });
  }
}
