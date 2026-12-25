/** Between the page and the app only text can go. Both sides import this file. */
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VALUES = new Uint8Array(128);
[...LETTERS].forEach((letter, value) => (VALUES[letter.charCodeAt(0)] = value));
// The two that differ in the alphabet of tokens.
VALUES['-'.charCodeAt(0)] = 62;
VALUES['_'.charCodeAt(0)] = 63;

export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  let part = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const three = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    part += LETTERS[three >> 18] + LETTERS[(three >> 12) & 63] + (i + 1 < bytes.length ? LETTERS[(three >> 6) & 63] : '=') + (i + 2 < bytes.length ? LETTERS[three & 63] : '=');
    if (part.length > 8000) {
      parts.push(part);
      part = '';
    }
  }
  parts.push(part);
  return parts.join('');
}

export function fromBase64(text: string): Uint8Array {
  const length = text.replace(/=+$/, '').length;
  const bytes = new Uint8Array(Math.floor((length * 3) / 4));
  let at = 0;
  for (let i = 0; i < length; i += 4) {
    const value = (n: number) => (i + n < length ? VALUES[text.charCodeAt(i + n)] : 0);
    const four = (value(0) << 18) | (value(1) << 12) | (value(2) << 6) | value(3);
    bytes[at++] = four >> 16;
    if (at < bytes.length) bytes[at++] = (four >> 8) & 255;
    if (at < bytes.length) bytes[at++] = four & 255;
  }
  return bytes;
}
