export interface AIRequest {
  system: string;
  prompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

/** Anything that writes an answer piece by piece. The same as in `@editora/ai-review`, so one provider fits both. */
export interface AIProvider {
  readonly id: string;
  readonly model?: string;
  stream(request: AIRequest): AsyncIterable<string>;
}

/**
 * - `offline`: the service could not be reached, or the connection was lost
 * - `denied`: not signed in, or a wrong key
 * - `busy`: too many requests, or the service is overloaded
 * - `too-long`: the text is too long for the service
 * - `timeout`: nothing came for a while
 * - `empty`: the model wrote nothing
 * - `failed`: anything else
 */
export type AIReviewErrorCode = 'offline' | 'denied' | 'busy' | 'too-long' | 'timeout' | 'empty' | 'failed';

export class AIReviewError extends Error {
  readonly code: AIReviewErrorCode;
  readonly cause?: unknown;

  constructor(message: string, code: AIReviewErrorCode, cause?: unknown) {
    super(message);
    this.name = 'AIReviewError';
    this.code = code;
    this.cause = cause;
  }
}

export interface Paragraph {
  /** Its place among the paragraphs of the document, from 0. */
  index: number;
  text: string;
  /** The element it is in, such as `p`, `h2`, `li` or `td`. */
  tag: string;
  /** Written from right to left, as the document says. */
  rtl: boolean;
}

export type Decision = 'pending' | 'accepted' | 'rejected';

export interface ReviewChange {
  id: string;
  /** The paragraph it is in. */
  paragraph: number;
  deleted: string;
  inserted: string;
  decision: Decision;
}

/** A piece of a paragraph, in reading order. */
export type ReviewPart = { type: 'same'; text: string } | { type: 'deleted' | 'inserted'; text: string; change?: string };

export interface ReviewedParagraph extends Paragraph {
  /** `waiting` for the model, being `writing`, `ready` to review, or `kept` as it was because the work stopped. */
  state: 'waiting' | 'writing' | 'ready' | 'kept';
  parts: ReviewPart[];
}

export interface ReviewSnapshot {
  status: 'idle' | 'writing' | 'ready';
  paragraphs: ReviewedParagraph[];
  changes: ReviewChange[];
  /** Changes left out because they would have altered a mention, a formula or another fixed piece. */
  skipped: number;
  /** Why the work stopped early. What was finished can still be reviewed, and `retry()` does the rest. */
  error?: AIReviewError;
}
