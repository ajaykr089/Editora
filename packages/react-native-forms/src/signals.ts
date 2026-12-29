// Values that know who read them, so that a change only calculates again what depends on it.
type State = 0 | 1 | 2; // fresh, perhaps stale, stale

let reader: Memo<unknown> | null = null;

interface Source { readers: Set<Memo<unknown>>; refresh?(): void }

const read = (source: Source) => {
  if (!reader) return;
  source.readers.add(reader);
  reader.sources.add(source);
};

/** Marks everything behind a source. Without recursion: forms can have long chains. */
function mark(source: Source) {
  const waiting: Array<[Memo<unknown>, State]> = [...source.readers].map((memo) => [memo, 2]);
  while (waiting.length) {
    const [memo, state] = waiting.pop()!;
    if (memo.state >= state) continue;
    const fresh = memo.state === 0;
    memo.state = state;
    if (!fresh) continue;
    if (memo.watched) changed.add(memo);
    for (const next of memo.readers) waiting.push([next, 1]);
  }
}

const changed = new Set<Memo<unknown>>();
let depth = 0;

/** Several changes at once. Listeners hear of them when it is over. */
export function batch<T>(work: () => T): T {
  depth++;
  try {
    return work();
  } finally {
    if (--depth === 0) {
      const told = [...changed];
      changed.clear();
      for (const memo of told) memo.tell();
    }
  }
}

export class Cell<T> implements Source {
  readers = new Set<Memo<unknown>>();
  constructor(private value: T) {}
  get(): T {
    read(this);
    return this.value;
  }
  set(value: T) {
    if (Object.is(value, this.value)) return;
    this.value = value;
    batch(() => mark(this));
  }
}

export class Memo<T> implements Source {
  readers = new Set<Memo<unknown>>();
  sources = new Set<Source>();
  state: State = 2;
  watched?: Set<() => void>;
  private value: T | undefined;
  private told: T | undefined;
  private known = false;
  private running = false;

  constructor(private work: () => T, private same: (a: T, b: T) => boolean = Object.is) {}

  get(): T {
    read(this as Memo<unknown>);
    this.refresh();
    return this.value as T;
  }

  refresh() {
    // A circle is refused when the form is read. If one gets here all the same, it must not hang the app.
    if (this.state === 0 || this.running) return;
    if (this.state === 1) {
      for (const source of this.sources) {
        source.refresh?.();
        if ((this.state as State) === 2) break;
      }
      if (this.state === 1) { this.state = 0; return; }
    }
    for (const source of this.sources) source.readers.delete(this as Memo<unknown>);
    this.sources.clear();
    const before = reader;
    reader = this as Memo<unknown>;
    this.running = true;
    try {
      const value = this.work();
      this.state = 0;
      if (this.known && this.same(this.value as T, value)) return;
      this.known = true;
      this.value = value;
      for (const memo of this.readers) if (memo !== before) memo.state = 2;
    } finally {
      this.running = false;
      reader = before;
    }
  }

  watch(run: () => void): () => void {
    (this.watched ??= new Set()).add(run);
    this.told = this.peek();
    return () => {
      this.watched?.delete(run);
      if (!this.watched?.size) this.watched = undefined;
    };
  }

  tell() {
    const value = this.peek();
    if (value === this.told) return;
    this.told = value;
    this.watched?.forEach((run) => run());
  }

  /** The value, without counting as a reader. */
  peek(): T {
    const before = reader;
    reader = null;
    try {
      return this.get();
    } finally {
      reader = before;
    }
  }

  /** Takes it out, when a row is gone. */
  drop() {
    for (const source of this.sources) source.readers.delete(this as Memo<unknown>);
    this.sources.clear();
    this.state = 2;
    changed.delete(this as Memo<unknown>);
  }
}
