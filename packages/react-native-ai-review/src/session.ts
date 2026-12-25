import { buildRewritePrompt, cleanModelOutput } from '../../ai-review/src/core/prompt';
import { splitBlocks } from '../../ai-review/src/core/review';
import { align, compare, compareUnfinished } from './compare';
import { alignBlocks, buildFormatPrompt, decode, encode, preview, suggest, type Suggestion } from './format';
import { applyPlans, BOLD, ITALIC, readMarks, readSource, touchesFixed, type NewBlock, type Plan, type SourceParagraph } from './html';
import { AIReviewError, type AddedParagraph, type AIProvider, type Decision, type Paragraph, type ReviewChange, type ReviewedParagraph, type ReviewPart, type ReviewSnapshot } from './types';

export interface ReviewOptions {
  /** The document. */
  html: string;
  provider: AIProvider;
  /** What the model should do, for example "Fix spelling and grammar only." */
  instruction: string;
  /** Which paragraphs to work on, by their `index` from `readParagraphs`. Default: all. */
  paragraphs?: readonly number[];
  /**
   * Whether the model may also change bold and italic, turn paragraphs into headings, lists and quotes, and add new ones.
   * Without it, it only changes words. Default: false.
   */
  formatting?: boolean;
  /** Text the model may read but not change, such as the message that is answered. */
  context?: string;
  /** More rules for the model, such as a house style. */
  guidelines?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** How many characters go in one request; a longer document takes several. Default 6000. */
  requestLength?: number;
  /** How many seconds to wait for the model to go on. Default 60. */
  timeout?: number;
}

interface Item {
  paragraph: SourceParagraph;
  index: number;
  state: ReviewedParagraph['state'];
  /** The new version so far, while it is being written. */
  draft?: string;
  suggestion?: Suggestion;
  changes: ReviewChange[];
  /** The drawn paragraph, until something in it changes. */
  view?: ReviewedParagraph;
}

/** The paragraphs of a document that hold words. Code is left out. */
export function readParagraphs(html: string): Paragraph[] {
  return readSource(html ?? '').map(({ text, tag, rtl }, index) => ({ index, text, tag, rtl }));
}

function toError(error: unknown): AIReviewError {
  if (error instanceof AIReviewError) return error;
  const { status, message = 'The request failed.' } = (error ?? {}) as { status?: number; message?: string };
  const code =
    /length limit/.test(message) ? 'too-long'
    : status === 401 || status === 403 ? 'denied'
    : status === 429 || status === 503 || status === 529 ? 'busy'
    : status === 413 ? 'too-long'
    : status === undefined && /could not reach|not running|network|connection|offline/i.test(message) ? 'offline'
    : 'failed';
  return new AIReviewError(message, code, error);
}

/** How often the screen is drawn while the model writes. */
const FRAME = 100;

/**
 * A review: asks the model, compares its answer with the document, and keeps what the person decides. It draws nothing,
 * and works without React.
 */
export class AIReviewSession {
  private readonly items: Item[];
  private readonly listeners = new Set<() => void>();
  private status: ReviewSnapshot['status'] = 'idle';
  private error?: AIReviewError;
  private skipped = 0;
  private current?: AbortController;
  private snapshot?: ReviewSnapshot;

  constructor(private readonly options: ReviewOptions) {
    this.source = readSource(options.html ?? '');
    const wanted = options.paragraphs && new Set(options.paragraphs);
    this.items = this.source.flatMap((paragraph, index) => (!wanted || wanted.has(index) ? [{ paragraph, index, state: 'waiting' as const, changes: [] }] : []));
  }

  private readonly source: SourceParagraph[];

  /** For `useSyncExternalStore`: the same object until something changes. */
  getSnapshot = (): ReviewSnapshot => {
    if (!this.snapshot) {
      const paragraphs = this.items.map((item) => (item.view ??= draw(item)));
      const changes = this.items.flatMap((item) => (item.state === 'ready' ? item.changes : []));
      this.snapshot = { status: this.status, paragraphs, changes, skipped: this.skipped, ...(this.error ? { error: this.error } : {}) };
    }
    return this.snapshot;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Asks the model. Resolves when it is done, was stopped or failed: see `error` in the snapshot. */
  async start(): Promise<void> {
    if (this.status === 'writing') return;
    const open = this.items.filter((item) => item.state !== 'ready');
    const controller = new AbortController();
    this.current = controller;
    this.status = 'writing';
    this.error = undefined;
    for (const item of open) this.set(item, { state: 'waiting' });
    this.emit();
    try {
      for (const batch of this.batches(open)) {
        await this.rewrite(batch, controller);
        if (this.current !== controller) return;
      }
    } catch (error) {
      if (this.current !== controller) return;
      this.error = toError(error);
    }
    this.end();
  }

  /** Does what an error or `stop()` left undone. */
  retry(): Promise<void> {
    return this.start();
  }

  /** Stops the model. Paragraphs it had finished can still be reviewed. */
  stop(): void {
    if (this.status !== 'writing') return;
    const running = this.current;
    this.end();
    running?.abort();
  }

  accept(id: string): void {
    this.decide((change) => change.id === id, 'accepted');
  }
  reject(id: string): void {
    this.decide((change) => change.id === id, 'rejected');
  }
  /** Takes a decision back. */
  reset(id: string): void {
    this.decide((change) => change.id === id, 'pending');
  }
  /** Accepts every change that is not decided. */
  acceptAll(): void {
    this.decide((change) => change.decision === 'pending', 'accepted');
  }
  rejectAll(): void {
    this.decide((change) => change.decision === 'pending', 'rejected');
  }

  /** The document with the accepted changes. Everything else in it is exactly as it was. */
  toHTML(): string {
    const plans = new Map<number, Plan>();
    for (const item of this.items) {
      const plan = item.state === 'ready' ? planOf(item) : undefined;
      if (plan) plans.set(item.index, plan);
    }
    return plans.size ? applyPlans(this.options.html, this.source, plans) : this.options.html ?? '';
  }

  private decide(which: (change: Item['changes'][number]) => boolean, decision: Decision): void {
    let changed = false;
    for (const item of this.items) {
      if (item.state !== 'ready' || !item.changes.some((change) => which(change) && change.decision !== decision)) continue;
      this.set(item, { changes: item.changes.map((change) => (which(change) ? { ...change, decision } : change)) });
      changed = true;
    }
    if (changed) this.emit();
  }

  private batches(items: Item[]): Item[][] {
    const most = Math.max(1, this.options.requestLength ?? 6000);
    const out: Item[][] = [];
    let length = 0;
    for (const item of items) {
      const size = item.paragraph.text.length;
      if (!out.length || length + size > most) {
        out.push([]);
        length = 0;
      }
      out[out.length - 1].push(item);
      length += size;
    }
    return out;
  }

  private async rewrite(batch: Item[], controller: AbortController): Promise<void> {
    const { provider, instruction, context, guidelines, model, temperature = 0.3, maxTokens, timeout = 60, formatting } = this.options;
    const paragraphs = batch.map((item) => item.paragraph);
    const before = paragraphs.map((paragraph) => (formatting ? encode(paragraph) : paragraph.text));
    const original = before.join('\n\n');
    // A request of its own, so that giving up on it is not taken for the person pressing Stop.
    const request = new AbortController();
    const cancel = () => request.abort();
    controller.signal.addEventListener('abort', cancel);

    let raw = '';
    let isWhole = false;
    let drawn = 0;
    const show = () => {
      const now = Date.now();
      if (now - drawn < FRAME) return;
      drawn = now;
      const text = cleanModelOutput(raw, original);
      const written = formatting ? [] : splitBlocks(text);
      const parts = formatting ? preview(paragraphs, decode(text)) : batch.length === 1 ? [written.join('\n\n')] : written;
      batch.forEach((item, index) => {
        const draft = parts[index];
        if (draft !== undefined && draft !== item.draft) this.set(item, { state: 'writing', draft });
      });
      this.emit();
    };

    const answer = provider.stream({ ...(formatting ? buildFormatPrompt : buildRewritePrompt)({ instruction, blocks: before, context, guidelines }), model, temperature, maxTokens, signal: request.signal, onComplete: () => (isWhole = true) })[Symbol.asyncIterator]();
    let failure: unknown;
    try {
      for (;;) {
        const part = await within(answer.next(), timeout, controller.signal);
        if (part.done) break;
        raw += part.value;
        show();
      }
    } catch (error) {
      // What was finished before it broke off is still good.
      if (controller.signal.aborted || !raw) throw error;
      failure = error ?? new Error();
    } finally {
      controller.signal.removeEventListener('abort', cancel);
      request.abort();
      // Not waited for: a provider that hangs would hold up the review.
      Promise.resolve(answer.return?.()).catch(() => undefined);
    }

    const cleaned = cleanModelOutput(raw, original).trim();
    if (!cleaned) throw failure ?? new AIReviewError('The model returned no text.', 'empty');
    const end = failure ? 'broken' : isWhole ? 'whole' : 'unknown';
    const suggestions = formatting
      ? alignBlocks(paragraphs, decode(cleaned), end).map((version, index) => version && suggest(paragraphs[index], version))
      : align(before, splitBlocks(cleaned), end).map((version, index) => version === undefined ? undefined : suggestWords(paragraphs[index], version.trim()));
    batch.forEach((item, index) => {
      const suggestion = suggestions[index];
      if (!suggestion) return;
      this.skipped += suggestion.skipped;
      this.set(item, { state: 'ready', draft: undefined, suggestion, changes: listChanges(item, suggestion) });
    });
    this.emit();
    if (failure) throw failure;
    // A lost connection can look like the end of the answer.
    if (suggestions.includes(undefined)) throw new AIReviewError('The answer broke off.', 'failed');
  }

  private end(): void {
    this.current = undefined;
    this.status = 'ready';
    for (const item of this.items) if (item.state !== 'ready') this.set(item, { state: 'kept', draft: undefined });
    this.emit();
  }

  private set(item: Item, next: Partial<Item>): void {
    Object.assign(item, next, { view: undefined });
  }

  private emit(): void {
    this.snapshot = undefined;
    Array.from(this.listeners).forEach((listener) => listener());
  }
}

/** The next piece, unless the person stops or the model says nothing for too long. */
function within<T>(next: Promise<T>, seconds: number, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stopped);
      settle();
    };
    const stopped = () => finish(() => reject(new Error('Stopped.')));
    const timer = setTimeout(() => finish(() => reject(new AIReviewError(`Nothing came for ${seconds} seconds.`, 'timeout'))), seconds * 1000);
    signal.addEventListener('abort', stopped);
    if (signal.aborted) stopped();
    next.then((value) => finish(() => resolve(value)), (error) => finish(() => reject(error)));
  });
}

function suggestWords(paragraph: SourceParagraph, version: string): Suggestion {
  const all = compare(paragraph.text, version);
  const words = all.filter((change) => !touchesFixed(paragraph, change.start, change.end));
  return { words, looks: [], before: [], after: [], skipped: all.length - words.length };
}

const named = (blocks: NewBlock[]) => blocks.map(({ kind, text }) => ({ block: kind, text }));

/** What the person decides on, in reading order. The number in an id is the place in the suggestion. */
function listChanges({ index, paragraph }: Item, { words, looks, kind, before, after, split }: Suggestion): ReviewChange[] {
  const base = { paragraph: index, deleted: '', inserted: '', decision: 'pending' as const };
  if (split) return [{ ...base, id: `${index}-split`, type: 'split', deleted: paragraph.text, inserted: split.map(({ text }) => text).join('\n'), blocks: named(split) }];
  const added = (side: string, blocks: NewBlock[]) => blocks.map((block, at): ReviewChange => ({ ...base, id: `${index}-${side}${at}`, type: 'add', inserted: block.text, block: block.kind }));
  const inside = [
    ...words.map(({ start, deleted, inserted }, at) => ({ start, change: { ...base, id: `${index}-${at}`, type: 'text', deleted, inserted } as ReviewChange })),
    ...looks.map(({ start, end, mark, on }, at) => ({ start, change: { ...base, id: `${index}-look${at}`, type: mark === BOLD ? 'bold' : 'italic', on, text: paragraph.text.slice(start, end).trim() } as ReviewChange })),
  ].sort((a, b) => a.start - b.start);
  return [
    ...added('before', before),
    ...(kind ? [{ ...base, id: `${index}-block`, type: 'block' as const, text: paragraph.text, block: kind }] : []),
    ...inside.map(({ change }) => change),
    ...added('after', after),
  ];
}

const isDecided = (item: Item, decision: Decision) => {
  const all = new Set(item.changes.filter((change) => change.decision === decision).map((change) => change.id));
  return (name: string) => all.has(`${item.index}-${name}`);
};
/** The formatting of new words that are part of a change of formatting depends on that one. */
const settled = (word: Suggestion['words'][number], looks: Suggestion['looks'], isOn: (look: number) => boolean) =>
  word.marks?.map((marks) => [BOLD, ITALIC].reduce((all, mark) => {
    const look = word.follows?.[mark];
    return look === undefined || isOn(look) === looks[look].on ? (look === undefined ? all : all | mark) : all & ~mark;
  }, marks));

function planOf(item: Item): Plan | undefined {
  const { suggestion } = item;
  if (!suggestion || !item.changes.some((change) => change.decision === 'accepted')) return undefined;
  const { words, looks, kind, before, after, split } = suggestion;
  if (split) return { edits: words, marks: looks, kinds: split.map((block) => block.kind) };
  const has = isDecided(item, 'accepted');
  return {
    edits: words.filter((_, at) => has(String(at))).map((word) => ({ ...word, marks: settled(word, looks, (look) => has(`look${look}`)) })),
    marks: looks.filter((_, at) => has(`look${at}`)),
    ...(kind && has('block') ? { kinds: [kind] } : {}),
    before: before.filter((_, at) => has(`before${at}`)),
    after: after.filter((_, at) => has(`after${at}`)),
  };
}

const part = (type: ReviewPart['type'], text: string, marks: number, change?: string): ReviewPart => ({ type, text, ...(change ? { change } : {}), ...(marks & BOLD ? { bold: true } : {}), ...(marks & ITALIC ? { italic: true } : {}) });
/** New text in pieces that look the same. */
function pieces(text: string, marks: number[] | undefined, change?: string): ReviewPart[] {
  const out: ReviewPart[] = [];
  for (let from = 0; from < text.length; ) {
    let to = from + 1;
    while (to < text.length && (marks?.[to] ?? 0) === (marks?.[from] ?? 0)) to += 1;
    out.push(part('inserted', text.slice(from, to), marks?.[from] ?? 0, change));
    from = to;
  }
  return out;
}

function draw(item: Item): ReviewedParagraph {
  const { text, tag, rtl, kind: block } = item.paragraph;
  const { index, state, suggestion, draft } = item;
  const { split, looks = [], kind } = (draft === undefined && suggestion) || {};
  const rejected = isDecided(item, 'rejected');
  const id = (name: string | number) => (draft === undefined ? `${index}-${name}` : undefined);
  const words: Suggestion['words'] = draft !== undefined ? compareUnfinished(text, draft) : split ? [{ start: 0, end: text.length, deleted: text, inserted: '' }] : suggestion?.words ?? [];
  const runs = readMarks(item.paragraph);
  const parts: ReviewPart[] = [];
  let run = 0;
  /** The text of the document up to `end`, in pieces that look the same. */
  const old = (from: number, end: number, change?: string) => {
    for (let at = from; at < end; ) {
      while (run < runs.length - 1 && runs[run].end <= at) run += 1;
      let marks = runs[run]?.marks ?? 0;
      let to = Math.min(end, run < runs.length - 1 ? runs[run].end : end);
      let look: string | undefined;
      if (!split) looks.forEach(({ start, end: stop, mark, on }, which) => {
        if (start > at) to = Math.min(to, start);
        else if (stop > at) {
          to = Math.min(to, stop);
          look = id(`look${which}`);
          if (!rejected(`look${which}`)) marks = on ? marks | mark : marks & ~mark;
        }
      });
      parts.push(change ? part('deleted', text.slice(at, to), marks, change) : part(look ? 'formatted' : 'same', text.slice(at, to), marks, look));
      at = to;
    }
  };
  let at = 0;
  words.forEach((word, which) => {
    old(at, word.start);
    const change = id(split ? 'split' : which);
    if (word.deleted) change ? old(word.start, word.end, change) : parts.push({ type: 'deleted', text: word.deleted });
    if (word.inserted) parts.push(...pieces(word.inserted, settled(word, looks, (look) => !rejected(`look${look}`)), change));
    at = word.end;
  });
  old(at, text.length);
  const added = (blocks: NewBlock[], name: (at: number) => string) => blocks.map((block, which): AddedParagraph => ({ change: `${index}-${name(which)}`, block: block.kind, parts: pieces(block.text, block.marks, `${index}-${name(which)}`) }));
  const before = draft === undefined && suggestion ? added(suggestion.before, (which) => `before${which}`) : [];
  const after = draft === undefined && suggestion ? (split ? added(split, () => 'split') : added(suggestion.after, (which) => `after${which}`)) : [];
  return {
    index, text, tag, rtl, state, parts, block,
    ...(kind ? { turns: { change: `${index}-block`, block: kind } } : {}),
    ...(before.length ? { before } : {}),
    ...(after.length ? { after } : {}),
  };
}
