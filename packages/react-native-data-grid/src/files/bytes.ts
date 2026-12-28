// Text and bytes. Not every phone's JavaScript has TextDecoder, so both ways are written out.
import type { Work } from './work';

/** Bytes that grow. */
export class Bytes {
  data: Uint8Array;
  length = 0;

  constructor(size = 1024) {
    this.data = new Uint8Array(size);
  }

  room(more: number) {
    if (this.length + more <= this.data.length) return;
    const next = new Uint8Array(Math.max(this.data.length * 2, this.length + more));
    next.set(this.data.subarray(0, this.length));
    this.data = next;
  }

  add(bytes: Uint8Array) {
    this.room(bytes.length);
    this.data.set(bytes, this.length);
    this.length += bytes.length;
  }

  whole = () => this.data.slice(0, this.length);
}

/** Writes a text as UTF-8 and returns where it ended. Half of a pair of surrogates becomes the replacement sign. */
export function encodeInto(text: string, out: Uint8Array, at: number): number {
  for (let index = 0; index < text.length; index++) {
    let code = text.charCodeAt(index);
    if (code < 0x80) {
      out[at++] = code;
      continue;
    }
    if (code >= 0xd800 && code < 0xe000) {
      const next = code < 0xdc00 ? text.charCodeAt(index + 1) : 0;
      if (next >= 0xdc00 && next < 0xe000) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        index++;
      } else code = 0xfffd;
    }
    if (code < 0x800) out[at++] = 0xc0 | (code >> 6);
    else {
      if (code < 0x10000) out[at++] = 0xe0 | (code >> 12);
      else {
        out[at++] = 0xf0 | (code >> 18);
        out[at++] = 0x80 | ((code >> 12) & 63);
      }
      out[at++] = 0x80 | ((code >> 6) & 63);
    }
    out[at++] = 0x80 | (code & 63);
  }
  return at;
}

export function utf8(text: string): Uint8Array {
  const out = new Uint8Array(text.length * 3);
  return out.slice(0, encodeInto(text, out, 0));
}

const PIECE = 8192;
const textOf = (codes: Uint16Array, length: number) => String.fromCharCode.apply(null, codes.subarray(0, length) as unknown as number[]);

/** UTF-8 as text. `undefined`: these bytes are something else. With `loose` broken places become the replacement sign. */
export function* decode(bytes: Uint8Array, loose = false): Work<string | undefined> {
  const codes = new Uint16Array(PIECE + 2);
  const parts: string[] = [];
  let have = 0;
  let at = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  while (at < bytes.length) {
    const first = bytes[at++];
    if (first < 0x80) codes[have++] = first;
    else {
      const more = first >= 0xc2 && first < 0xe0 ? 1 : first >= 0xe0 && first < 0xf0 ? 2 : first >= 0xf0 && first < 0xf5 ? 3 : 0;
      let code = more ? first & (0x3f >> more) : -1;
      let read = 0;
      for (; read < more; read++) {
        const next = bytes[at + read];
        if (next === undefined || (next & 0xc0) !== 0x80) break;
        code = (code << 6) | (next & 63);
      }
      if (read < more || (more === 2 && (code < 0x800 || (code >= 0xd800 && code < 0xe000))) || (more === 3 && (code < 0x10000 || code > 0x10ffff))) code = -1;
      at += read;
      if (code < 0) {
        if (!loose) return undefined;
        codes[have++] = 0xfffd;
      } else if (code > 0xffff) {
        codes[have++] = 0xd7c0 + (code >> 10);
        codes[have++] = 0xdc00 + (code & 0x3ff);
      } else codes[have++] = code;
    }
    if (have >= PIECE) {
      parts.push(textOf(codes, have));
      have = 0;
      yield at / bytes.length;
    }
  }
  parts.push(textOf(codes, have));
  return parts.join('');
}

/** What older Windows programs write between 128 and 159. */
const WINDOWS = '\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178';

/** Text of a file from any program: UTF-8, UTF-16 with its mark, or else Windows-1252. */
export function* decodeAny(bytes: Uint8Array): Work<string> {
  const little = bytes[0] === 0xff && bytes[1] === 0xfe;
  const wide = little || (bytes[0] === 0xfe && bytes[1] === 0xff);
  if (!wide) {
    const text = yield* decode(bytes);
    if (text !== undefined) return text;
  }
  const codes = new Uint16Array(PIECE);
  const parts: string[] = [];
  const step = wide ? 2 : 1;
  for (let at = wide ? 2 : 0; at < bytes.length; ) {
    let have = 0;
    for (; have < PIECE && at + step <= bytes.length; at += step) {
      const byte = bytes[at];
      codes[have++] = wide ? (little ? byte | (bytes[at + 1] << 8) : (byte << 8) | bytes[at + 1]) : byte >= 128 && byte < 160 ? WINDOWS.charCodeAt(byte - 128) : byte;
    }
    if (!have) break;
    parts.push(textOf(codes, have));
    yield at / bytes.length;
  }
  return parts.join('');
}
