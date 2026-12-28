import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import type { Doc } from '../ast.js';
import { srgbProfile } from '../icc.js';
import { writePdf, type PdfOptions } from '../index.js';
import { parsePdf } from './parse.js';

const font = () => new Uint8Array(readFileSync(join(dirname(createRequire(import.meta.url).resolve('katex')), 'fonts/KaTeX_Main-Regular.ttf')));
const doc = (text: string): Doc => ({ type: 'doc', children: [{ type: 'heading', level: 1, children: [{ type: 'text', text }] }] });
const write = async (text: string, options: PdfOptions = {}) => {
  const result = await writePdf(doc(text), { pdfa: true, compress: false, fonts: { body: { regular: font() } }, ...options });
  return { ...result, text: parsePdf(result.data).text };
};

describe('PDF/A', () => {
  it('is claimed with a colour profile, and explains the PDF/UA claim beside it', async () => {
    const { pdfa, pdfua, warnings, text } = await write('Report');
    expect([pdfa, pdfua, warnings]).toEqual([true, true, []]);
    expect(text).toContain('<pdfaid:part>2</pdfaid:part><pdfaid:conformance>A</pdfaid:conformance>');
    expect(text).toContain('<pdfaSchema:namespaceURI>http://www.aiim.org/pdfua/ns/id/</pdfaSchema:namespaceURI>');
    expect(text).toMatch(/\/OutputIntents \[\d+ 0 R\]/);
    expect(text).toContain('/S /GTS_PDFA1');
    expect(text).toContain('/N 3');
  });

  it('is not claimed when asked for in vain, and says why', async () => {
    const standard = await write('Report', { fonts: undefined });
    expect(standard.pdfa).toBe(false);
    expect(standard.warnings).toEqual(['The file is not PDF/A: fonts have to be in the file (pass fonts.body, and fonts.code for code)']);
    expect(standard.text).not.toContain('pdfaid');
    expect(standard.text).not.toContain('OutputIntent');
    expect((await write('漢')).warnings.join()).toContain('every character needs a font that has it');
  });

  it('is left out when not asked for', async () => {
    const { pdfa, text } = await write('Report', { pdfa: undefined });
    expect(pdfa).toBe(false);
    expect(text).not.toContain('pdfaid');
  });
});

describe('the sRGB profile', () => {
  it('has a size, tags inside it, and white where all colours are full', () => {
    const profile = Buffer.from(srgbProfile(), 'latin1');
    expect(profile.readUInt32BE(0)).toBe(profile.length);
    expect(profile.toString('latin1', 36, 40)).toBe('acsp');
    const tags = new Map(Array.from({ length: profile.readUInt32BE(128) }, (_, index) => [profile.toString('latin1', 132 + index * 12, 136 + index * 12), profile.readUInt32BE(136 + index * 12)]));
    expect([...tags.keys()]).toEqual(['desc', 'cprt', 'wtpt', 'rXYZ', 'gXYZ', 'bXYZ', 'rTRC', 'gTRC', 'bTRC']);
    const xyz = (tag: string) => [8, 12, 16].map((at) => profile.readInt32BE(tags.get(tag)! + at) / 65536);
    const white = xyz('wtpt');
    [0, 1, 2].forEach((axis) => expect(xyz('rXYZ')[axis] + xyz('gXYZ')[axis] + xyz('bXYZ')[axis]).toBeCloseTo(white[axis], 2));
  });
});
