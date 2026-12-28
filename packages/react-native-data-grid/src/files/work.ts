// Long work in short pieces, so that the app keeps drawing and answers to touches.

/** Why a file could not be made or read. The message is for developers; choose your words by `code`. */
export class GridFileError extends Error {
  constructor(
    message: string,
    readonly code: 'not-excel' | 'old-or-locked' | 'damaged' | 'too-large' | 'no-sheet' | 'not-loaded' | 'cancelled',
  ) {
    super(`@editora/react-native-data-grid: ${message}`);
    this.name = 'GridFileError';
  }
}

export interface WorkOptions {
  /** From 0 to 1. */
  onProgress?: (done: number) => void;
  /** Of an `AbortController`. Stopping throws a `GridFileError` with the code `cancelled`. */
  signal?: { readonly aborted: boolean };
}

/** Work that stops for a moment at each `yield`, and says how far it is. */
export type Work<T> = Generator<number, T, void>;

/** Milliseconds until the app gets its turn. Scrolling goes on meanwhile, and a touch waits no longer than this. */
const SLICE = 20;
/** Each time the app hears how far it is, it may draw. */
const TELL = 100;

export async function run<T>(work: Work<T>, { onProgress, signal }: WorkOptions = {}): Promise<T> {
  let told = 0;
  let next = 0;
  for (;;) {
    if (signal?.aborted) throw new GridFileError('stopped by the app.', 'cancelled');
    const until = Date.now() + SLICE;
    let step = work.next();
    while (!step.done && Date.now() < until) step = work.next();
    if (step.done) {
      onProgress?.(1);
      return step.value;
    }
    if (onProgress && step.value > told && Date.now() >= next) {
      onProgress((told = Math.min(0.99, step.value)));
      next = Date.now() + TELL;
    }
    await new Promise<void>((done) => setTimeout(done, 0));
  }
}

/** The same without a pause. */
export function runNow<T>(work: Work<T>): T {
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}
