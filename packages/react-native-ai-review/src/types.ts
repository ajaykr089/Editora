export interface AIRequest {
  system: string;
  prompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Call it at the end when the service said that the answer is complete. Otherwise an answer that seems to stop short is taken for a lost connection. */
  onComplete?: () => void;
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

/** What a paragraph is. */
export type BlockKind = 'paragraph' | 'heading1' | 'heading2' | 'heading3' | 'heading4' | 'heading5' | 'heading6' | 'bullet' | 'number' | 'quote';

export type Decision = 'pending' | 'accepted' | 'rejected';

export interface ReviewChange {
  id: string;
  /** The paragraph it is in. */
  paragraph: number;
  /**
   * - `text`: words, from `deleted` to `inserted`
   * - `bold`, `italic`: put on `text`, or taken off when `on` is false
   * - `block`: the paragraph becomes a `block`, such as a heading
   * - `add`: a new `block` before or after the paragraph, with `inserted` in it
   * - `split`: the paragraph becomes `blocks`, for example the items of a list
   *
   * Without `formatting`, every change is a `text`.
   */
  type: 'text' | 'bold' | 'italic' | 'block' | 'add' | 'split';
  deleted: string;
  inserted: string;
  text?: string;
  on?: boolean;
  block?: BlockKind;
  blocks?: Array<{ block: BlockKind; text: string }>;
  decision: Decision;
}

/** A piece of a paragraph, in reading order. */
export interface ReviewPart {
  /** `formatted` text stays, and `change` is about how it looks. */
  type: 'same' | 'formatted' | 'deleted' | 'inserted';
  text: string;
  change?: string;
  bold?: boolean;
  italic?: boolean;
}

/** A paragraph that is not there yet. */
export interface AddedParagraph {
  change: string;
  block: BlockKind;
  parts: ReviewPart[];
}

export interface ReviewedParagraph extends Paragraph {
  /** `waiting` for the model, being `writing`, `ready` to review, or `kept` as it was because the work stopped. */
  state: 'waiting' | 'writing' | 'ready' | 'kept';
  parts: ReviewPart[];
  /** What it is in the document. */
  block: BlockKind;
  /** The change that makes it something else. */
  turns?: { change: string; block: BlockKind };
  before?: AddedParagraph[];
  after?: AddedParagraph[];
}

export interface ReviewSnapshot {
  status: 'idle' | 'writing' | 'ready';
  paragraphs: ReviewedParagraph[];
  changes: ReviewChange[];
  /** Changes left out because they would have altered a mention, a formula or a layout that has to stay. */
  skipped: number;
  /** Why the work stopped early. What was finished can still be reviewed, and `retry()` does the rest. */
  error?: AIReviewError;
}
