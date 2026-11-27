import { binary, toBytes } from './serialize.js';

/**
 * Flate-compress a binary string for a `/FlateDecode` stream. PDF Flate data is
 * zlib-wrapped (RFC 1950), which is CompressionStream's 'deflate' format (not
 * 'deflate-raw'). Returns null where CompressionStream is missing (Safari before
 * 16.4), so the caller writes the stream uncompressed.
 */
export async function deflate(data: string): Promise<string | null> {
  if (typeof CompressionStream === 'undefined') return null;
  const stream = new CompressionStream('deflate');
  const writer = stream.writable.getWriter();
  writer.write(toBytes(data) as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => undefined);
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  for (;;) {
    const result = await reader.read();
    if (result.done) break;
    chunks.push(result.value);
  }
  return chunks.map(binary).join('');
}
