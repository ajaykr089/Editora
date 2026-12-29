import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { readBmp, readGif } from '../bitmap.js';
import { writePdf } from '../index.js';
import { readWebp } from '../webp.js';
import { parsePdf } from './parse.js';

/** Files made with Pillow, and the hash of the pixels libwebp and Pillow read from them. */
const pictures: Record<string, { data: string; width: number; height: number; sha256: string }> = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/pictures.json'), 'utf8'));
const bytes = (name: string) => new Uint8Array(Buffer.from(pictures[name].data, 'base64'));
const read = async (name: string, data = bytes(name), room: (width: number, height: number) => void = () => {}) =>
  name.endsWith('webp') ? readWebp(data, room) : (name.endsWith('gif') ? readGif : readBmp)(data, room);
const doc = (...srcs: string[]) => ({ type: 'doc' as const, children: srcs.map((src) => ({ type: 'paragraph' as const, children: [{ type: 'image' as const, src, alt: src }] })) });

describe('pictures read without a browser', () => {
  it.each(Object.keys(pictures))('%s has the pixels other programs find in it', async (name) => {
    const { width, height, sha256 } = pictures[name];
    const raster = await read(name);
    expect([raster.width, raster.height]).toEqual([width, height]);
    const data = raster.data.slice();
    for (let at = 0; at < data.length; at += 4) if (!data[at + 3]) data.fill(0, at, at + 3);
    expect(createHash('sha256').update(data).digest('hex')).toBe(sha256);
  });

  it('go into the PDF, in Node too, with their opacity', async () => {
    const { data, warnings } = await writePdf(doc(...Object.keys(pictures)), { loadImage: async (src) => bytes(src) });
    expect(warnings).toEqual([]);
    const all = Array.from(parsePdf(data).objects.values()).filter((body) => body.includes('/Subtype /Image'));
    const masks = all.filter((body) => body.includes('/SMask')).length;
    expect(all).toHaveLength(Object.keys(pictures).length + masks);
    expect(masks).toBe(3);
  });

  it('come to the caller first when it converts pictures itself', async () => {
    const asked: string[] = [];
    const result = await writePdf(doc('photo.webp', 'plain.gif'), { loadImage: async (src) => bytes(src), rasterizeImage: async (_, type) => void asked.push(type) });
    expect(asked.sort()).toEqual(['image/gif', 'image/webp']);
    // It had no answer, so they are read here.
    expect(result.warnings).toEqual([]);
  });

  it('never hang or break on damaged files, and say so', async () => {
    let state = 11;
    const random = () => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return state / 0x80000000;
    };
    const names = Object.keys(pictures);
    for (let round = 0; round < 1500; round += 1) {
      const name = names[round % names.length];
      let data = bytes(name);
      if (random() < 0.3) data = data.slice(0, Math.floor(random() * data.length));
      for (let change = Math.floor(random() * 6); change >= 0; change -= 1) data[Math.floor(random() ** 2 * data.length)] = random() * 256;
      await read(name, data, (width, height) => {
        if (width * height > 1e6) throw new Error('large');
      }).catch(() => undefined);
    }
    const cut = await writePdf(doc('photo.webp', 'plain.gif', 'RGB.bmp'), { loadImage: async (src) => bytes(src).slice(0, 24) });
    expect(cut.warnings).toEqual(['Images that could not be read (damaged files) were written as their alt text (3 times)']);
  });

  it('do not take memory for sizes nobody has', async () => {
    const huge = bytes('RGB.bmp');
    new DataView(huge.buffer).setInt32(18, 2 ** 30, true);
    const { warnings } = await writePdf(doc('x'), { loadImage: async () => huge });
    expect(warnings).toEqual(['Images over 50 megapixels were written as their alt text']);
  });
});
