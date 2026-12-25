const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const CODES = Uint8Array.from(LETTERS, (letter) => letter.charCodeAt(0));
const VALUES = new Uint8Array(128).fill(255);
CODES.forEach((code, value) => (VALUES[code] = value));
VALUES['-'.charCodeAt(0)] = 62;
VALUES['_'.charCodeAt(0)] = 63;

/** Bytes as base64, for file libraries and network calls that only take text. */
export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  const size = 6000; // Bytes at a time: a multiple of 3, and few enough letters for one call.
  for (let start = 0; start < bytes.length; start += size) {
    const end = Math.min(bytes.length, start + size);
    const codes = new Uint8Array(Math.ceil((end - start) / 3) * 4).fill(61); // "="
    let length = 0;
    for (let at = start; at < end; at += 3) {
      const three = (bytes[at] << 16) | ((bytes[at + 1] ?? 0) << 8) | (bytes[at + 2] ?? 0);
      codes[length] = CODES[three >> 18];
      codes[length + 1] = CODES[(three >> 12) & 63];
      if (at + 1 < end) codes[length + 2] = CODES[(three >> 6) & 63];
      if (at + 2 < end) codes[length + 3] = CODES[three & 63];
      length += 4;
    }
    parts.push(String.fromCharCode.apply(null, codes as unknown as number[]));
  }
  return parts.join('');
}

/** Base64 as bytes. Anything that is not base64, such as line breaks, is skipped. */
export function fromBase64(text: string): Uint8Array {
  const out = new Uint8Array(Math.ceil((text.length * 3) / 4));
  let length = 0;
  let bits = 0;
  let buffer = 0;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    const value = code < 128 ? VALUES[code] : 255;
    if (value === 255) continue;
    buffer = ((buffer << 6) | value) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[length++] = (buffer >> bits) & 255;
    }
  }
  return out.slice(0, length);
}

export const asBytes = (data: Uint8Array | ArrayBuffer): Uint8Array => (data instanceof Uint8Array ? data : new Uint8Array(data));
