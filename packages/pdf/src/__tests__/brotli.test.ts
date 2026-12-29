import { brotliCompressSync, constants } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { unpackBrotli } from '../brotli.js';

const pack = (data: Uint8Array | string, quality = 11, window = 22, mode = constants.BROTLI_MODE_GENERIC) =>
  new Uint8Array(brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_LGWIN]: window, [constants.BROTLI_PARAM_MODE]: mode } }));
const same = (a: Uint8Array, b: Uint8Array) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

/** Numbers that look random and are the same each run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    return state / 2 ** 32;
  };
}

describe('Brotli', () => {
  it('unpacks files of many kinds, at every quality and window', () => {
    const next = random(7);
    const files = [
      Buffer.alloc(0),
      Buffer.from('a'),
      Buffer.alloc(100_000, 'ab'),
      Buffer.from(Array.from({ length: 70_000 }, () => next() * 256)),
      readFileSync(createRequire(import.meta.url).resolve('katex/dist/katex.min.css')),
      readFileSync(createRequire(import.meta.url).resolve('katex/dist/fonts/KaTeX_Main-Regular.ttf')),
    ];
    for (const file of files) {
      for (const quality of [0, 1, 5, 9, 11]) for (const window of [10, 16, 17, 18, 24]) expect(same(unpackBrotli(pack(file, quality, window), file.length), file)).toBe(true);
      for (const mode of [constants.BROTLI_MODE_TEXT, constants.BROTLI_MODE_FONT]) expect(same(unpackBrotli(pack(file, 11, 22, mode), file.length), file)).toBe(true);
    }
  });

  it('knows the built-in words and what is done to them', () => {
    const words = 'time down life left back code data show only site city open just like free work text year over body love form book play live line help home side more word long them view find page days full head term each area from true mark able upon high date land news even next case both post used made hand here what name Link blog size base held make main user holy ends with the government. International Management, information (university) University\'s "Navigation" русский Российская 中文 العربية'.split(' ');
    const next = random(3);
    for (let round = 0; round < 400; round += 1) {
      const text = Array.from({ length: 1 + next() * 12 }, () => {
        const word = words[Math.floor(next() * words.length)];
        const shape = next();
        return shape < 0.2 ? word.toUpperCase() : shape < 0.4 ? word[0].toUpperCase() + word.slice(1) : shape < 0.5 ? word.slice(1) : shape < 0.6 ? word.slice(0, -1) : word;
      }).join([' ', ', ', '. ', '="', ' the ', '\n'][Math.floor(next() * 6)]);
      expect(Buffer.from(unpackBrotli(pack(text, 11, 22, constants.BROTLI_MODE_TEXT), 100_000)).toString()).toBe(text);
    }
  });

  it('stops at damaged data and at the size limit', () => {
    const packed = pack(readFileSync(createRequire(import.meta.url).resolve('katex/dist/katex.min.css')));
    expect(() => unpackBrotli(packed, 1000)).toThrow('damaged');
    expect(() => unpackBrotli(packed.slice(0, 500), 1e6)).toThrow('damaged');
    const next = random(11);
    for (let round = 0; round < 300; round += 1) {
      const broken = packed.slice();
      broken[Math.floor(next() * broken.length)] ^= 1 << Math.floor(next() * 8);
      try {
        expect(unpackBrotli(broken, 100_000).length).toBeLessThanOrEqual(100_000);
      } catch (error) {
        expect((error as Error).message).toContain('damaged');
      }
    }
  });
});
