import { binary, toBytes } from './serialize.js';

/** Compresses bytes, or a binary string, for a `/FlateDecode` stream; null when there is no compressor. */
export type Deflate = (data: string | Uint8Array) => Promise<string | null>;

const bytesOf = (data: string | Uint8Array) => (typeof data === 'string' ? toBytes(data) : data);

/** The compressor for the `compress` option; undefined for none. */
export async function compressor(option: boolean | 'stable' = true, pause?: () => void | Promise<void>): Promise<Deflate | undefined> {
  if (!option) return undefined;
  if (option !== 'stable') return deflate;
  const { pack } = await import('./deflate.js');
  return async (data) => binary(await pack(bytesOf(data), pause));
}

/**
 * Flate-compress a binary string for a `/FlateDecode` stream. PDF Flate data is
 * zlib-wrapped (RFC 1950), which is CompressionStream's 'deflate' format (not
 * 'deflate-raw'). Returns null where CompressionStream is missing (Safari before
 * 16.4), so the caller writes the stream uncompressed.
 */
export async function deflate(data: string | Uint8Array): Promise<string | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  writer.write(bytesOf(data) as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => undefined);
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    chunks.push(result.value);
  }
  return chunks.map(binary).join('');
}
