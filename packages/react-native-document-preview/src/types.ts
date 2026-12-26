export type DocumentKind = 'pdf' | 'word' | 'markdown' | 'html' | 'table' | 'code' | 'text' | 'image';

/** What the file is called and what it is, when the address or the bytes do not say. */
interface Named {
  name?: string;
  /** Its MIME type, such as `application/pdf`. */
  type?: string | null;
}
export type DocumentSource =
  /** An address: `https:`, `file:`, `content:` or `data:`. */
  | string
  | ({ uri: string; headers?: Record<string, string> } & Named)
  /** The bytes, or text. */
  | ({ data: Uint8Array | ArrayBuffer | string } & Named)
  | ({ base64: string } & Named);

export type PreviewErrorCode =
  /** The file could not be fetched or read. */
  | 'network'
  /** The server answered with an error: see `status`. */
  | 'http'
  | 'too-large'
  /** No preview for this kind of file. */
  | 'unsupported'
  /** A Word file with a password. PDF files with one ask for it. */
  | 'protected'
  | 'damaged'
  /** The phone's WebView is too old to show PDF files. */
  | 'outdated';
export class PreviewError extends Error {
  readonly code: PreviewErrorCode;
  readonly status?: number;
  readonly cause?: unknown;
  constructor(message: string, code: PreviewErrorCode, more: { status?: number; cause?: unknown } = {}) {
    super(message);
    this.name = 'PreviewError';
    this.code = code;
    if (more.status !== undefined) this.status = more.status;
    if (more.cause !== undefined) this.cause = more.cause;
  }
}
