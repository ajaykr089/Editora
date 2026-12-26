import { fromBase64, toBase64 } from './base64';
import { PreviewError, type DocumentSource } from './types';

/** A file that is on the phone now. Its parts are read when they are needed, as the whole may be large. */
export interface LoadedFile {
  size: number;
  name?: string;
  type?: string;
  /** An address the phone can show a picture from without loading it again. */
  uri?: string;
  /** The bytes from `from` up to `to`, as base64. `from` can be divided by three. */
  read: (from: number, to: number) => Promise<string>;
  bytes: () => Promise<Uint8Array>;
  /** Its first `size` bytes as text, when the phone itself can read them: many times quicker. `null` when it cannot, or they are not UTF-8. */
  text: (size: number) => Promise<string | null>;
  close: () => void;
  /** It is closed, and another one is on its way: what goes wrong with this one is of no interest. */
  isOver?: boolean;
}
export interface LoadOptions {
  maxSize: number;
  /** From 0 to 1, or `null` when the server does not say how large the file is. */
  onProgress?: (part: number | null) => void;
}

const sizeText = (bytes: number) => `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`;
const tooLarge = (limit: number) => new PreviewError(`The file is larger than the ${sizeText(limit)} allowed.`, 'too-large');
const attempt = <T>(run: () => T, otherwise: T): T => {
  try {
    return run();
  } catch {
    return otherwise;
  }
};

function fromBytes(bytes: Uint8Array, maxSize: number, named: { name?: string; type?: string | null }): LoadedFile {
  if (bytes.length > maxSize) throw tooLarge(maxSize);
  return { size: bytes.length, name: named.name, type: named.type ?? undefined, read: async (from, to) => toBase64(bytes.subarray(from, to)), bytes: async () => bytes, text: async () => null, close: () => undefined };
}
/** UTF-8, for text the app already has. Half a letter would stop `encodeURIComponent`. */
function toUtf8(text: string): Uint8Array {
  const escaped = encodeURIComponent(text.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (found) => (found.length > 1 ? found : '\ufffd')));
  const bytes = new Uint8Array(escaped.length);
  let length = 0;
  for (let at = 0; at < escaped.length; at += 1) {
    if (escaped[at] === '%') {
      bytes[length++] = parseInt(escaped.slice(at + 1, at + 3), 16);
      at += 2;
    } else bytes[length++] = escaped.charCodeAt(at);
  }
  return bytes.subarray(0, length);
}

/** The name a server gives the file, else the last part of its address. */
function nameOf(uri: string, disposition: string | null): string | undefined {
  const starred = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(disposition ?? '')?.[1];
  const plain = /filename\s*=\s*(?:"((?:\\.|[^"])*)"|([^;]+))/i.exec(disposition ?? '');
  const given = (starred && attempt(() => decodeURIComponent(starred.trim()), undefined)) || (plain?.[1] ?? plain?.[2])?.trim();
  const last = uri.split(/[?#]/)[0].split('/').slice(3).pop();
  const name = given || (last && attempt(() => decodeURIComponent(last), last));
  // A folder in the name is not part of it.
  return name?.split(/[\\/]/).pop() || undefined;
}

function readBlob(blob: Blob, as: 'readAsDataURL' | 'readAsText'): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new PreviewError('The file could not be read.', 'network', { cause: reader.error }));
    reader[as](blob);
  });
}

/** Gets the file, from wherever it is. `cancel` stops that, and nothing is called afterwards. */
export function loadFile(source: DocumentSource, { maxSize, onProgress }: LoadOptions): { file: Promise<LoadedFile>; cancel: () => void } {
  let cancel = () => {};
  const load = async (): Promise<LoadedFile> => {
    const given = typeof source === 'string' ? { uri: source } : source;
    if ('base64' in given) return fromBytes(fromBase64(given.base64.replace(/^data:[^,]*,|\s+/g, '')), maxSize, given);
    if ('data' in given) return fromBytes(typeof given.data === 'string' ? toUtf8(given.data) : given.data instanceof Uint8Array ? given.data : new Uint8Array(given.data), maxSize, given);
    const { name, type, headers } = given as { name?: string; type?: string; headers?: Record<string, string> };
    let { uri } = given;
    const inline = /^data:([^;,]*)([^,]*),([\s\S]*)$/i.exec(uri);
    if (inline) {
      const bytes = /;base64/i.test(inline[2]) ? fromBase64(inline[3].replace(/\s+/g, '')) : toUtf8(attempt(() => decodeURIComponent(inline[3]), inline[3]));
      return fromBytes(bytes, maxSize, { name, type: type ?? inline[1] });
    }
    // Some file libraries give a path without `file:`.
    if (uri.startsWith('/')) uri = `file://${uri}`;
    const blob = await new Promise<Blob & { name?: string }>((resolve, reject) => {
      const request = new XMLHttpRequest();
      const fail = (error: PreviewError) => {
        reject(error);
        request.abort();
      };
      cancel = () => request.abort();
      request.open('GET', uri);
      for (const [key, value] of Object.entries(headers ?? {})) request.setRequestHeader(key, value);
      request.responseType = 'blob';
      request.onprogress = ({ lengthComputable, loaded, total }) => {
        // Before all of it has come.
        if (loaded > maxSize || (lengthComputable && total > maxSize)) fail(tooLarge(maxSize));
        else onProgress?.(lengthComputable && total > 0 ? Math.min(1, loaded / total) : null);
      };
      const broken = () => reject(new PreviewError(/^https?:/i.test(uri) ? 'The file could not be loaded. Check the connection.' : 'The file could not be read.', 'network'));
      request.onerror = broken;
      request.ontimeout = broken;
      request.onload = () => {
        // A file on the phone has no status.
        if (request.status >= 400) return reject(new PreviewError(`The server answered with an error (${request.status}).`, 'http', { status: request.status }));
        const answer = request.response as (Blob & { name?: string }) | null;
        if (!answer) return broken();
        answer.name = name ?? nameOf(uri, /^https?:/i.test(uri) ? request.getResponseHeader('content-disposition') : null);
        return resolve(answer);
      };
      request.send();
    });
    if (blob.size > maxSize) {
      (blob as { close?: () => void }).close?.();
      throw tooLarge(maxSize);
    }
    const part = async (from: number, to: number, as: Parameters<typeof readBlob>[1]) => {
      const some = blob.slice(from, Math.min(to, blob.size));
      try {
        return await readBlob(some, as);
      } finally {
        (some as { close?: () => void }).close?.();
      }
    };
    const read = async (from: number, to: number) => (await part(from, to, 'readAsDataURL')).replace(/^[^,]*,/, '');
    return {
      size: blob.size, name: blob.name, type: type ?? blob.type ?? undefined, uri: /^(file|content):/i.test(uri) ? uri : undefined, read,
      bytes: async () => {
        const bytes = new Uint8Array(blob.size);
        const PART = 3 * 512 * 1024;
        for (let from = 0; from < blob.size; from += PART) bytes.set(fromBase64(await read(from, from + PART)).subarray(0, blob.size - from), from);
        return bytes;
      },
      text: async (size) => {
        const text = await part(0, size, 'readAsText').catch(() => '');
        return text && !text.includes('\ufffd') ? text : null;
      },
      // The phone keeps the bytes until it is told not to.
      close: () => (blob as { close?: () => void }).close?.(),
    };
  };
  return { file: load(), cancel: () => cancel() };
}
