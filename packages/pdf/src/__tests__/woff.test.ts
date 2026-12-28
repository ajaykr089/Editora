import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { writePdf } from '../index.js';
import { SfntFont } from '../sfnt.js';
import { unpackFont } from '../woff.js';
import { parsePdf } from './parse.js';

// KaTeX ships each of its fonts as TrueType, WOFF and WOFF2: the unpacked ones have to be the TrueType one again.
const folder = join(dirname(createRequire(import.meta.url).resolve('katex')), 'fonts');
const names = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith('.ttf')).map((name) => name.slice(0, -4)) : [];
const read = (name: string) => new Uint8Array(readFileSync(join(folder, name)));

/** Box and points of a glyph that is not made of others. */
function outline(font: SfntFont, glyph: number): unknown {
  const { view } = font;
  const loca = font.tables.get('loca')!.offset;
  const at = (index: number) => (font.indexToLocFormat ? view.getUint32(loca + index * 4) : view.getUint16(loca + index * 2) * 2);
  if (at(glyph) === at(glyph + 1)) return 'empty';
  let pos = font.tables.get('glyf')!.offset + at(glyph);
  const i16 = () => view.getInt16((pos += 2) - 2);
  const count = i16();
  const box = [i16(), i16(), i16(), i16()];
  if (count < 0) return { box, bytes: Array.from(font.bytes.subarray(pos, pos + 8)) };
  const ends = Array.from({ length: count }, i16);
  const instructions = i16();
  pos += instructions;
  const total = (ends[count - 1] ?? -1) + 1;
  const flags: number[] = [];
  while (flags.length < total) {
    const flag = view.getUint8(pos++);
    flags.push(flag);
    if (flag & 8) for (let more = view.getUint8(pos++); more; more -= 1) flags.push(flag);
  }
  const axis = (short: number, same: number) => {
    let value = 0;
    return flags.map((flag) => (value += flag & short ? (flag & same ? 1 : -1) * view.getUint8(pos++) : flag & same ? 0 : i16()));
  };
  const xs = axis(2, 16);
  const ys = axis(4, 32);
  return { box, ends, instructions, on: flags.map((flag) => flag & 1), xs, ys };
}

describe.skipIf(!names.length)('web fonts', () => {
  it.each(names)('%s comes out of WOFF and WOFF2 as it went in', async (name) => {
    const original = new SfntFont(read(`${name}.ttf`));
    for (const extension of ['woff', 'woff2']) {
      const font = new SfntFont(await unpackFont(read(`${name}.${extension}`)));
      expect(font.numGlyphs).toBe(original.numGlyphs);
      expect(font.cmap).toEqual(original.cmap);
      for (let glyph = 0; glyph < original.numGlyphs; glyph += 1) {
        if (font.advance(glyph) !== original.advance(glyph)) expect.fail(`${extension}: width of glyph ${glyph}`);
        const [ours, theirs] = [outline(font, glyph), outline(original, glyph)].map((value) => JSON.stringify(value));
        if (ours !== theirs) expect(ours, `${extension}: glyph ${glyph}`).toBe(theirs);
      }
    }
  });

  it('go into the PDF, as body font and as fallback that was asked for', async () => {
    const doc = { type: 'doc' as const, children: [{ type: 'paragraph' as const, children: [{ type: 'text' as const, text: 'Hello ≨' }] }] };
    const { data, warnings, pdfua } = await writePdf(doc, { title: 'x', compress: false, fonts: { body: { regular: read('KaTeX_Main-Regular.woff2') }, load: () => read('KaTeX_AMS-Regular.woff') } });
    expect(warnings).toEqual([]);
    expect(pdfua).toBe(true);
    expect(parsePdf(data).pages[0].text).toContain('≨');
  });

  it('come out of WOFF2 the same where neither the browser nor Node can unpack it', async () => {
    const process = globalThis.process as { getBuiltinModule?: unknown };
    const own = process.getBuiltinModule;
    const usual = await unpackFont(read('KaTeX_Main-Regular.woff2'));
    vi.stubGlobal('DecompressionStream', class { constructor() { throw new TypeError('Unsupported'); } });
    process.getBuiltinModule = undefined;
    try {
      expect(Buffer.compare(await unpackFont(read('KaTeX_Main-Regular.woff2')), usual)).toBe(0);
      await expect(unpackFont(read('KaTeX_Main-Regular.woff2').slice(0, 9000))).rejects.toThrow('The web font is damaged.');
    } finally {
      process.getBuiltinModule = own;
      vi.unstubAllGlobals();
    }
  });

  it('are refused when damaged, without hanging', async () => {
    const good = [read('KaTeX_Size1-Regular.woff'), read('KaTeX_Size1-Regular.woff2')];
    for (const bytes of good) {
      await expect(unpackFont(bytes.slice(0, 200))).rejects.toThrow('The web font is damaged.');
      for (let at = 8; at < 90; at += 3) {
        const broken = bytes.slice();
        broken[at] ^= 0xff;
        await unpackFont(broken).then((font) => new SfntFont(font)).catch((error) => expect(error.name).toBe('PdfFontError'));
      }
    }
  });
});
