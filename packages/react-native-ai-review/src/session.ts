import type { TextChange } from '../../ai-review/src/core/diff';
import { buildRewritePrompt, cleanModelOutput } from '../../ai-review/src/core/prompt';
import { splitBlocks } from '../../ai-review/src/core/review';
import { align, compare, compareUnfinished } from './compare';
import { applyEdits, readSource, touchesFixed, type SourceParagraph } from './html';
import { AIReviewError, type AIProvider, type Decision, type Paragraph, type ReviewChange, type ReviewedParagraph, type ReviewPart, type ReviewSnapshot } from './types';

export interface ReviewOptions {
  /** The document. */
  html: string;
  provider: AIProvider;
  /** What the model should do, for example "Fix spelling and grammar only." */
  instruction: string;
  /** Which paragraphs to work on, by their `index` from `readParagraphs`. Default: all. */
  paragraphs?: readonly number[];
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
  changes: Array<TextChange & { id: string; decision: Decision }>;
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
    status === 401 || status === 403 ? 'denied'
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
      const changes = this.items.flatMap((item) =>
        item.state === 'ready' ? item.changes.map(({ id, deleted, inserted, decision }): ReviewChange => ({ id, paragraph: item.index, deleted, inserted, decision })) : []
      );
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
    const edits = this.items.flatMap((item) =>
      item.state === 'ready' ? item.changes.filter((change) => change.decision === 'accepted').map(({ start, end, inserted }) => ({ paragraph: item.index, start, end, inserted })) : []
    );
    return edits.length ? applyEdits(this.options.html, this.source, edits) : this.options.html ?? '';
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
    const { provider, instruction, context, guidelines, model, temperature = 0.3, maxTokens, timeout = 60 } = this.options;
    const before = batch.map((item) => item.paragraph.text);
    const original = before.join('\n\n');
    // A request of its own, so that giving up on it is not taken for the person pressing Stop.
    const request = new AbortController();
    const cancel = () => request.abort();
    controller.signal.addEventListener('abort', cancel);

    let raw = '';
    let drawn = 0;
    const show = () => {
      const now = Date.now();
      if (now - drawn < FRAME) return;
      drawn = now;
      const written = splitBlocks(cleanModelOutput(raw, original));
      const parts = batch.length === 1 ? [written.join('\n\n')] : written;
      batch.forEach((item, index) => {
        const draft = parts[index];
        if (draft !== undefined && draft !== item.draft) this.set(item, { state: 'writing', draft });
      });
      this.emit();
    };

    const answer = provider.stream({ ...buildRewritePrompt({ instruction, blocks: before, context, guidelines }), model, temperature, maxTokens, signal: request.signal })[Symbol.asyncIterator]();
    try {
      for (;;) {
        const part = await within(answer.next(), timeout, controller.signal);
        if (part.done) break;
        raw += part.value;
        show();
      }
    } finally {
      controller.signal.removeEventListener('abort', cancel);
      request.abort();
      // Not waited for: a provider that hangs would hold up the review.
      Promise.resolve(answer.return?.()).catch(() => undefined);
    }

    const cleaned = cleanModelOutput(raw, original).trim();
    if (!cleaned) throw new AIReviewError('The model returned no text.', 'empty');
    const versions = align(before, splitBlocks(cleaned));
    batch.forEach((item, index) => {
      const version = versions[index];
      if (version === undefined) return;
      const all = compare(item.paragraph.text, version.trim());
      const allowed = all.filter((change) => !touchesFixed(item.paragraph, change.start, change.end));
      this.skipped += all.length - allowed.length;
      this.set(item, { state: 'ready', draft: undefined, changes: allowed.map((change, at) => ({ ...change, id: `${item.index}-${at}`, decision: 'pending' })) });
    });
    this.emit();
    // A lost connection can look like the end of the answer.
    if (versions.includes(undefined)) throw new AIReviewError('The answer broke off.', 'failed');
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

function draw(item: Item): ReviewedParagraph {
  const { text, tag, rtl } = item.paragraph;
  const changes: Array<TextChange & { id?: string }> = item.draft === undefined ? item.changes : compareUnfinished(text, item.draft);
  const parts: ReviewPart[] = [];
  let at = 0;
  for (const change of changes) {
    if (change.start > at) parts.push({ type: 'same', text: text.slice(at, change.start) });
    if (change.deleted) parts.push({ type: 'deleted', text: change.deleted, change: change.id });
    if (change.inserted) parts.push({ type: 'inserted', text: change.inserted, change: change.id });
    at = change.end;
  }
  if (at < text.length) parts.push({ type: 'same', text: text.slice(at) });
  return { index: item.index, text, tag, rtl, state: item.state, parts };
}
