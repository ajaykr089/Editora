import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Block, Doc, Inline } from '../ast.js';
import { FontSet, type FontFace } from '../fonts.js';
import { fontCovers, PdfFontError, writePdf } from '../index.js';
import { SfntFont } from '../sfnt.js';
import { parsePdf } from './parse.js';

// Fonts other packages install (KaTeX: MIT/OFL; Source Code Pro: OFL). Read from node_modules, not committed.
const modules = fileURLToPath(new URL('../../../../node_modules/', import.meta.url));
const katex = (name: string) => readFileSync(`${modules}katex/dist/fonts/KaTeX_${name}.ttf`);
const sourceCodePro = (kind: 'OTF' | 'TTF') => readFileSync(`${modules}polished/docs/assets/fonts/${kind}/SourceCodePro-Regular.${kind.toLowerCase()}`);

const doc = (...children: Block[]): Doc => ({ type: 'doc', children });
const p = (...children: Inline[]): Block => ({ type: 'paragraph', children });
const t = (text: string, marks?: Array<'bold' | 'italic' | 'code'>): Inline => ({ type: 'text', text, ...(marks ? { marks } : {}) });

/** The embedded font program of the font whose name ends with `name`. */
function embedded(data: Uint8Array, name: string): { font: SfntFont; descriptor: string; cid: string; type0: string } {
  const pdf = parsePdf(data);
  const objects = Array.from(pdf.objects.values());
  const type0 = objects.find((body) => body.includes('/Subtype /Type0') && new RegExp(`/BaseFont /(?:[A-Z]{6}\\+)?${name}/`).test(body))!;
  const cid = pdf.objects.get(Number(/\/DescendantFonts \[(\d+) 0 R\]/.exec(type0)![1]))!;
  const descriptor = pdf.objects.get(Number(/\/FontDescriptor (\d+) 0 R/.exec(cid)![1]))!;
  const program = pdf.streams.get(Number(/\/FontFile[23] (\d+) 0 R/.exec(descriptor)![1]))!;
  return { font: new SfntFont(Buffer.from(program, 'latin1')), descriptor, cid, type0 };
}

/** A .ttc holding the given fonts. */
function collection(...fonts: Uint8Array[]): Uint8Array {
  const header = 12 + fonts.length * 4;
  const out = Buffer.alloc(header + fonts.reduce((total, font) => total + font.length, 0));
  out.write('ttcf', 0, 'latin1');
  out.writeUInt32BE(0x00010000, 4);
  out.writeUInt32BE(fonts.length, 8);
  let offset = header;
  fonts.forEach((font, index) => {
    out.writeUInt32BE(offset, 12 + index * 4);
    const copy = Buffer.from(font);
    for (let entry = 0; entry < copy.readUInt16BE(4); entry += 1) copy.writeUInt32BE(copy.readUInt32BE(12 + entry * 16 + 8) + offset, 12 + entry * 16 + 8);
    copy.copy(out, offset);
    offset += copy.length;
  });
  return out;
}

describe('fonts.load', () => {
  it('is asked for what the other fonts lack, and its font is used', async () => {
    const asked: unknown[] = [];
    const load = (missing: unknown) => {
      asked.push(missing);
      return katex('Main-Regular');
    };
    const { data, warnings } = await writePdf(doc(p(t('Hello Δ and Γ'))), { fonts: { load } });
    expect(asked).toEqual([{ scripts: ['Greek'], text: 'ΔΓ' }]);
    expect(warnings).toEqual([]);
    expect(parsePdf(data).pages[0].text).toContain('Δ');
  });

  it('is not asked when nothing is missing', async () => {
    const load = vi.fn();
    await writePdf(doc(p(t('Plain “text” – café'))), { fonts: { load } });
    expect(load).not.toHaveBeenCalled();
  });

  it('may have nothing to give: the characters are listed as before', async () => {
    const { unreadable } = await writePdf(doc(p(t('漢字'))), { fonts: { load: async () => undefined } });
    expect(unreadable.missing).toEqual(['漢', '字']);
  });

  it('is asked about table cells, code and page headers too', async () => {
    let text = '';
    await writePdf(
      doc({ type: 'table', rows: [{ cells: [{ children: [p(t('Δ'))] }] }] } as Block, p(t('Γ', ['code']))),
      { header: 'Ω', fonts: { load: (missing) => void (text = missing.text) } },
    );
    expect(Array.from(text).sort()).toEqual(['Γ', 'Δ', 'Ω']);
  });
});

describe('fontCovers', () => {
  it('gives the characters the font has, and none for a file that is not a font', () => {
    expect(fontCovers(katex('Main-Regular'), 'aΔ漢')).toBe('aΔ');
    expect(fontCovers(new Uint8Array(64), 'a')).toBe('');
  });
});

describe('embedded TrueType fonts', () => {
  it('embeds a subset with only the glyphs used, as a Type0 font with a ToUnicode map', async () => {
    const { data, warnings } = await writePdf(doc(p(t('Hello Δ world'))), { fonts: { body: { regular: katex('Main-Regular') } } });
    expect(warnings).toEqual([]);
    const pdf = parsePdf(data);
    expect(pdf.pages[0].text).toBe('Hello Δ world');
    const { font, descriptor, cid, type0 } = embedded(data, 'KaTeX_Main-Regular');
    expect(type0).toMatch(/\/BaseFont \/[A-Z]{6}\+KaTeX_Main-Regular\/Encoding \/Identity-H/);
    expect(cid).toContain('/Subtype /CIDFontType2');
    expect(cid).toContain('/CIDToGIDMap /Identity');
    expect(cid).toContain('/CIDSystemInfo <</Registry (Adobe)/Ordering (Identity)/Supplement 0>>');
    expect(descriptor).toContain('/FontFile2');
    // .notdef plus H, e, l, o, space, Δ, w, r, d.
    expect(font.numGlyphs).toBe(10);
    expect(Array.from('Hello Δwrd').every((char) => font.cmap.has(char.codePointAt(0)!))).toBe(true);
    // Subset glyphs have the widths of the original.
    const original = new SfntFont(katex('Main-Regular'));
    expect(font.advance(font.cmap.get(0x394)!)).toBe(original.advance(original.cmap.get(0x394)!));
    // The whole file sums to the magic number head.checkSumAdjustment is set for.
    const bytes = new Uint8Array(Buffer.from(pdf.streams.get(Number(/\/FontFile2 (\d+) 0 R/.exec(descriptor)![1]))!, 'latin1'));
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let sum = 0;
    for (let at = 0; at < bytes.length; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
    expect(sum).toBe(0xb1b0afba);
  });

  it('keeps the glyphs composite glyphs are built from, renumbered', async () => {
    const { data } = await writePdf(doc(p(t('Àé'))), { fonts: { body: { regular: sourceCodePro('TTF') } } });
    const { font } = embedded(data, 'SourceCodePro-Regular');
    let composites = 0;
    for (const char of 'Àé') {
      const outline = font.glyph(font.cmap.get(char.codePointAt(0)!)!);
      for (const component of font.components(outline)) {
        composites += 1;
        expect(component.glyph).toBeLessThan(font.numGlyphs);
        expect(font.glyph(component.glyph).length).toBeGreaterThan(0);
      }
    }
    expect(composites).toBeGreaterThan(0);
    expect(parsePdf(data).pages[0].text).toBe('Àé');
  });

  it('uses the bold and italic files given, and fakes styles that have none', async () => {
    const input = doc(p(t('r '), t('b', ['bold']), t(' '), t('i', ['italic']), t(' '), t('bi', ['bold', 'italic'])));
    const both = await writePdf(input, { fonts: { body: { regular: katex('Main-Regular'), bold: katex('Main-Bold'), italic: katex('Main-Italic'), boldItalic: katex('Main-BoldItalic') } } });
    const content = parsePdf(both.data, ).pages[0].content;
    expect(content).not.toContain('2 Tr');
    expect(content).not.toMatch(/1 0 0\.2 1 /);
    expect(parsePdf(both.data).text.match(/\/Subtype \/Type0/g)).toHaveLength(4);

    const regularOnly = await writePdf(input, { fonts: { body: { regular: katex('Main-Regular') } } });
    const pdf = parsePdf(regularOnly.data);
    expect(pdf.pages[0].text).toBe('r b i bi');
    // One font is written, and drawn three ways.
    expect(pdf.text.match(/\/Subtype \/Type0/g)).toHaveLength(1);
    expect(pdf.pages[0].content.match(/ 2 Tr/g)).toHaveLength(2);
    expect(pdf.pages[0].content.match(/1 0 0\.2 1 /g)).toHaveLength(2);
  });

  it('reads one font out of a collection', async () => {
    const ttc = collection(katex('Main-Regular'), katex('Main-Bold'));
    const { data } = await writePdf(doc(p(t('x'))), { fonts: { body: { regular: { data: ttc, index: 1 } } } });
    expect(parsePdf(data).text).toMatch(/\+KaTeX_Main-Bold\//);
    await expect(writePdf(doc(p(t('x'))), { fonts: { body: { regular: { data: ttc, index: 2 } } } })).rejects.toThrow('The font collection has 2 fonts; index 2 does not exist.');
  });

  it('gives the same bytes each time', async () => {
    const options = { fonts: { body: { regular: katex('Main-Regular') } } };
    const a = await writePdf(doc(p(t('Same Δ'))), options);
    const b = await writePdf(doc(p(t('Same Δ'))), options);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
  });
});

describe('OpenType (CFF) fonts', () => {
  it('embeds them whole as CIDFontType0 with an OpenType font file', async () => {
    const { data, warnings } = await writePdf(doc({ type: 'code', text: 'let x = 1;' }), { fonts: { code: { regular: sourceCodePro('OTF') } } });
    expect(warnings).toEqual([]);
    const { cid, descriptor, type0 } = embedded(data, 'SourceCodePro-Regular');
    expect(type0).toContain('/BaseFont /SourceCodePro-Regular/');
    expect(cid).toContain('/Subtype /CIDFontType0');
    expect(cid).not.toContain('CIDToGIDMap');
    expect(descriptor).toMatch(/\/Flags 5\//);
    const fontFile = Array.from(parsePdf(data).objects.values()).find((body) => body.includes('/Subtype /OpenType'));
    expect(fontFile).toBeDefined();
    expect(parsePdf(data).pages[0].text).toBe('let x = 1;');
  });
});

describe('fallback fonts', () => {
  it('fills in characters the body font lacks, in the order given, and keeps the standard fonts for the rest', async () => {
    const { data, warnings } = await writePdf(doc(p(t('Café Δ ₹'))), { fonts: { fallback: [katex('Main-Regular')] } });
    expect(warnings).toEqual(['Characters the fonts cannot show were replaced by "?" (pass a font that has them in fonts.fallback, or fonts.load): ₹']);
    const pdf = parsePdf(data);
    expect(pdf.text).toContain('/BaseFont /Helvetica');
    expect(pdf.pages[0].text).toBe('Café Δ ?');
  });

  it('falls back to the standard fonts for characters an embedded body font lacks', async () => {
    const { data, warnings } = await writePdf(doc(p(t('a€'))), { fonts: { body: { regular: katex('Main-Regular') } } });
    expect(warnings).toEqual([]);
    const pdf = parsePdf(data);
    expect(pdf.text).toContain('/BaseFont /Helvetica/');
    expect(pdf.pages[0].text).toBe('a€');
  });
});

describe('scripts that need shaping', () => {
  const stub = (chars: string): FontFace => ({
    baseName: 'Stub', ascent: 800, descent: -200,
    has: (char) => chars.includes(char),
    width: (text) => text.length * 500,
    encode: (text) => text,
    write: () => Promise.reject(new Error('not written')),
  });

  it('records each script once, and Hebrew only for its vowel points', () => {
    const fonts = new FontSet();
    (fonts as unknown as { fallbacks: Array<() => FontFace> }).fallbacks = [() => stub('नमस्तेمرحباשלום')];
    fonts.shape('नमस्ते', {});
    fonts.shape('मरहबा مرحبا', {});
    fonts.shape('שלום', {}, true);
    expect(Array.from(fonts.needsShaping)).toEqual(['Devanagari', 'Arabic']);
    expect(fonts.missing.size).toBe(4); // र ह ब ा: Devanagari letters the stub font lacks
    (fonts as unknown as { fallbacks: Array<() => FontFace> }).fallbacks = [() => stub('ש\u05c1\u05b8')];
    fonts.shape('ש\u05c1\u05b8', {}, true);
    expect(Array.from(fonts.needsShaping)).toEqual(['Devanagari', 'Arabic', 'Hebrew']);
  });
});

describe('font errors', () => {
  const write = (regular: Uint8Array | ArrayBuffer) => writePdf(doc(p(t('Hello'))), { fonts: { body: { regular } } });

  it('rejects files that are not fonts with a message that says so', async () => {
    await expect(write(new Uint8Array(4))).rejects.toThrow('The font file is empty or cut short.');
    await expect(write(Buffer.from('wOFF00000000000000000000'))).rejects.toThrow('WOFF and WOFF2 fonts cannot be embedded; pass the .ttf or .otf file.');
    await expect(write(Buffer.from('%PDF-1.7 not a font at all'))).rejects.toThrow('This is not a TrueType or OpenType font file.');
    await expect(write(new ArrayBuffer(100))).rejects.toBeInstanceOf(PdfFontError);
  });

  it('respects fonts whose licence forbids embedding', async () => {
    const font = Buffer.from(katex('Main-Regular'));
    const os2 = new SfntFont(font).tables.get('OS/2')!.offset;
    font.writeUInt16BE(0x0002, os2 + 8);
    await expect(write(font)).rejects.toThrow('The licence of the font KaTeX_Main-Regular does not allow embedding it in documents.');
  });

  it('throws only PdfFontError for damaged fonts', async () => {
    const original = katex('Main-Regular');
    let seed = 7;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let round = 0; round < 150; round += 1) {
      const damaged = Buffer.from(original);
      const cut = round % 5 === 0 ? Math.floor(random() * damaged.length) : damaged.length;
      for (let hit = 0; hit < 20; hit += 1) damaged[Math.floor(random() * 2000)] = Math.floor(random() * 256);
      try {
        await write(damaged.subarray(0, cut));
      } catch (error) {
        expect(error).toBeInstanceOf(PdfFontError);
      }
    }
  });
});
