/**
 * MD5 (RFC 1321) of a binary string, returned as a 16-char binary string. Only
 * used for the file identifier PDF readers use to tell files apart, where MD5
 * is what the PDF standard suggests; it is not used for anything secret. It is
 * written out because Web Crypto has no MD5 and is missing on plain-http pages.
 */

const SHIFTS = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 2 ** 32) >>> 0);

export function md5(input: string): string {
  const length = input.length;
  const blocks = ((length + 8) >>> 6) + 1;
  const words = new Uint32Array(blocks * 16);
  for (let index = 0; index < length; index += 1) words[index >>> 2] |= (input.charCodeAt(index) & 0xff) << ((index % 4) * 8);
  words[length >>> 2] |= 0x80 << ((length % 4) * 8);
  words[blocks * 16 - 2] = (length * 8) >>> 0;
  words[blocks * 16 - 1] = Math.floor(length / 0x20000000);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  for (let block = 0; block < blocks; block += 1) {
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let step = 0; step < 64; step += 1) {
      let f: number;
      let g: number;
      if (step < 16) {
        f = (b & c) | (~b & d);
        g = step;
      } else if (step < 32) {
        f = (d & b) | (~d & c);
        g = (5 * step + 1) % 16;
      } else if (step < 48) {
        f = b ^ c ^ d;
        g = (3 * step + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * step) % 16;
      }
      const shift = SHIFTS[(step >>> 4) * 4 + (step % 4)];
      const sum = (a + f + K[step] + words[block * 16 + g]) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }
  let out = '';
  for (const word of [a0, b0, c0, d0]) for (let byte = 0; byte < 4; byte += 1) out += String.fromCharCode((word >>> (byte * 8)) & 0xff);
  return out;
}
