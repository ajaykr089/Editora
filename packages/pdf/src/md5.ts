/**
 * MD5 (RFC 1321) of a binary string, returned as a 16-char binary string. Only
 * used for the file identifier PDF readers use to tell files apart, where MD5
 * is what the PDF standard suggests; it is not used for anything secret. It is
 * written out because Web Crypto has no MD5 and is missing on plain-http pages.
 */

const SHIFTS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
// Everything below stays in 32-bit integers, which engines without a compiler (phones) handle several times faster.
const K = Int32Array.from({ length: 64 }, (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 2 ** 32) | 0);
/** Which word of the block each step reads, and how far it rotates. */
const WORD = Uint8Array.from({ length: 64 }, (_, step) => (step < 16 ? step : step < 32 ? 5 * step + 1 : step < 48 ? 3 * step + 5 : 7 * step) % 16);
const TURN = Uint8Array.from({ length: 64 }, (_, step) => SHIFTS[(step >>> 4) * 4 + (step % 4)]);

export function md5(input: string): string {
  const length = input.length;
  const blocks = ((length + 8) >>> 6) + 1;
  const words = new Int32Array(blocks * 16);
  for (let index = 0; index < length; index += 1) words[index >>> 2] |= (input.charCodeAt(index) & 0xff) << ((index & 3) << 3);
  words[length >>> 2] |= 0x80 << ((length & 3) << 3);
  words[blocks * 16 - 2] = (length * 8) | 0;
  words[blocks * 16 - 1] = Math.floor(length / 0x20000000);

  let a0 = 0x67452301 | 0;
  let b0 = 0xefcdab89 | 0;
  let c0 = 0x98badcfe | 0;
  let d0 = 0x10325476 | 0;
  for (let start = 0; start < words.length; start += 16) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let step = 0; step < 64; step += 1) {
      const f = step < 16 ? (b & c) | (~b & d) : step < 32 ? (d & b) | (~d & c) : step < 48 ? b ^ c ^ d : c ^ (b | ~d);
      const sum = (((a + f) | 0) + ((K[step] + words[start + WORD[step]]) | 0)) | 0;
      const turn = TURN[step];
      a = d;
      d = c;
      c = b;
      b = (b + ((sum << turn) | (sum >>> (32 - turn)))) | 0;
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }
  let out = '';
  for (const word of [a0, b0, c0, d0]) for (let byte = 0; byte < 4; byte += 1) out += String.fromCharCode((word >>> (byte * 8)) & 0xff);
  return out;
}
