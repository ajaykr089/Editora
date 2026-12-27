import { fromBase64 } from './base64';
import type { Size } from './zoom';

/** Read at once, so that a file is not asked for every few bytes. */
const CHUNK = 6144;

/**
 * How large a picture is, from the first bytes of its file, and turned the way it is shown. React Native
 * cannot tell on Android for a picture that is not on a server. `null` when this file does not say.
 */
export async function pictureSize({ size, read }: { size: number; read: (from: number, to: number) => Promise<string> }): Promise<Size | null> {
  let start = 0;
  let bytes: Uint8Array = new Uint8Array(0);
  /** `count` bytes from `at`. Those behind the end are 0. */
  const take = async (at: number, count: number) => {
    if (at < start || at + count > start + bytes.length) {
      start = at - (at % 3);
      bytes = at < size ? fromBase64(await read(start, Math.min(size, start + Math.max(CHUNK, count + 3)))) : new Uint8Array(0);
    }
    const found = new Uint8Array(count);
    found.set(bytes.subarray(at - start, at - start + count));
    return new DataView(found.buffer);
  };
  const word = (view: DataView, at: number, length: number) => String.fromCharCode(...new Uint8Array(view.buffer, at, length));
  const sized = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null);

  const head = await take(0, 32);
  if (word(head, 1, 3) === 'PNG') return sized(head.getUint32(16), head.getUint32(20));
  if (word(head, 0, 3) === 'GIF') return sized(head.getUint16(6, true), head.getUint16(8, true));
  if (word(head, 0, 2) === 'BM') return head.getUint32(14, true) >= 40 ? sized(head.getInt32(18, true), Math.abs(head.getInt32(22, true))) : sized(head.getUint16(18, true), head.getUint16(20, true));
  if (word(head, 0, 4) === 'RIFF' && word(head, 8, 4) === 'WEBP') {
    const kind = word(head, 12, 4);
    if (kind === 'VP8 ') return sized(head.getUint16(26, true) & 0x3fff, head.getUint16(28, true) & 0x3fff);
    if (kind === 'VP8L') return sized((head.getUint32(21, true) & 0x3fff) + 1, ((head.getUint32(21, true) >>> 14) & 0x3fff) + 1);
    if (kind === 'VP8X') return sized((head.getUint32(24, true) & 0xffffff) + 1, (head.getUint32(26, true) >>> 8) + 1);
    return null;
  }
  if (head.getUint16(0) !== 0xffd8) return null;
  // A JPEG is a list of parts. The camera says in one of the first how the phone was held, a later one has the size.
  let isTurned = false;
  for (let at = 2, parts = 0; at + 4 < size && parts < 500; parts += 1) {
    const part = await take(at, 10);
    if (part.getUint8(0) !== 0xff) return null;
    const kind = part.getUint8(1);
    // Empty bytes in between, and marks that have nothing in them.
    if (kind === 0xff) { at += 1; continue; }
    if (kind === 0x01 || (kind >= 0xd0 && kind <= 0xd8)) { at += 2; continue; }
    if (kind === 0xda || kind === 0xd9) return null;
    const length = part.getUint16(2);
    if (length < 2) return null;
    if (kind >= 0xc0 && kind <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(kind)) {
      const [height, width] = [part.getUint16(5), part.getUint16(7)];
      return isTurned ? sized(height, width) : sized(width, height);
    }
    if (kind === 0xe1 && length > 20 && word(part, 4, 4) === 'Exif') isTurned = turned(await take(at + 10, Math.min(length - 8, 4096))) ?? isTurned;
    at += 2 + length;
  }
  return null;
}

/** Whether a picture is on its side, from what the camera wrote. */
function turned(exif: DataView): boolean | undefined {
  const isLittle = exif.getUint16(0) === 0x4949;
  const list = exif.getUint32(4, isLittle);
  if (list + 2 > exif.byteLength) return undefined;
  const count = exif.getUint16(list, isLittle);
  for (let entry = list + 2, n = 0; n < count && entry + 12 <= exif.byteLength; entry += 12, n += 1) {
    if (exif.getUint16(entry, isLittle) === 0x0112) return exif.getUint16(entry + 8, isLittle) >= 5;
  }
  return undefined;
}
