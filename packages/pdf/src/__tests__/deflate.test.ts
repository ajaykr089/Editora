import { createHash } from 'node:crypto';
import { deflateSync, inflateSync } from 'node:zlib';
import { pack } from '../deflate.js';

/** Numbers that are the same on every run. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state / 0x80000000;
  };
}
const make = (size: number, value: (index: number) => number) => Uint8Array.from({ length: size }, (_, index) => value(index));

/** Packed, and checked with zlib. */
async function check(source: Uint8Array): Promise<Uint8Array> {
  const packed = await pack(source);
  const out = inflateSync(packed);
  expect(out.length).toBe(source.length);
  expect(out.equals(source)).toBe(true);
  return packed;
}

describe('the compressor for stable bytes', () => {
  it('packs nothing, very little, and repeats of every length', async () => {
    expect(inflateSync(await pack(new Uint8Array()))).toHaveLength(0);
    for (let size = 1; size < 20; size += 1) await check(make(size, (index) => index * 7));
    for (const size of [2, 3, 4, 10, 11, 257, 258, 259, 260, 516, 517, 32767, 32768, 32769, 70000]) await check(new Uint8Array(size).fill(65));
    // A match as far back as there is, and one byte further.
    for (const gap of [32765, 32768, 32769]) {
      const next = random(gap);
      const noise = make(gap, () => next() * 256);
      await check(new Uint8Array([...noise, ...noise.subarray(0, 300)]));
    }
  });

  it('gets back what went in, whatever it is', async () => {
    for (let round = 0; round < 150; round += 1) {
      const next = random(round + 1);
      const letters = 1 + Math.floor(next() ** 3 * 256);
      const repeat = next();
      const out: number[] = [];
      const size = Math.floor(next() ** 2 * 60000);
      while (out.length < size) {
        if (out.length && next() < repeat) {
          const from = Math.max(0, out.length - 1 - Math.floor(next() ** 2 * 40000));
          for (let left = Math.floor(next() ** 2 * 400), place = from; left >= 0; left -= 1, place += 1) out.push(out[place]);
        } else out.push(Math.floor(next() * letters));
      }
      await check(Uint8Array.from(out));
    }
  });

  it('keeps codes within the limit when some bytes are very much rarer than others', async () => {
    // Fibonacci numbers make the deepest trees.
    const out: number[] = [];
    for (let symbol = 0, a = 1, b = 1; symbol < 22; symbol += 1, [a, b] = [b, a + b]) for (let index = 0; index < a; index += 1) out.push(symbol);
    const next = random(5);
    for (let index = out.length - 1; index > 0; index -= 1) {
      const other = Math.floor(next() * (index + 1));
      [out[index], out[other]] = [out[other], out[index]];
    }
    await check(Uint8Array.from(out));
  });

  it('is about as small as zlib, and adds next to nothing to what cannot be packed', async () => {
    const next = random(9);
    const words = Array.from({ length: 400 }, () => Array.from({ length: 2 + Math.floor(next() * 8) }, () => String.fromCharCode(97 + Math.floor(next() ** 2 * 26))).join(''));
    const prose = new Uint8Array(Buffer.from(Array.from({ length: 30000 }, () => words[Math.floor(next() ** 2 * 400)]).join(' ')));
    expect((await check(prose)).length).toBeLessThan(deflateSync(prose).length * 1.01);
    const noise = make(200000, () => next() * 256);
    expect((await check(noise)).length).toBeLessThan(noise.length + 60);
  });

  it('gives these bytes, and no others', async () => {
    const next = random(3);
    const source = make(100000, (index) => (index % 1000 < 500 ? (index * index) % 251 : next() * 20));
    expect(createHash('sha256').update(await pack(source)).digest('hex')).toMatchInlineSnapshot(`"b1759edbd0e622022b02a9c88f10943a879f3052950abb4b00e8a778e04cdcf6"`);
  });
});
