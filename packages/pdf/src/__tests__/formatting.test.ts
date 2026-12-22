import type { Block, Doc, Inline, TextNode } from '../ast.js';
import { writePdf, type PdfOptions } from '../index.js';
import { parsePdf } from './parse.js';

const doc = (...children: Block[]): Doc => ({ type: 'doc', children });
const t = (text: string, extra: Partial<TextNode> = {}): TextNode => ({ type: 'text', text, ...extra });
const p = (children: Inline[] | string, extra: object = {}): Block => ({ type: 'paragraph', children: typeof children === 'string' ? [t(children)] : children, ...extra });
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const long = 'These words are long enough to need more than one line on a page of this width, so that the first line has to be wrapped and the last one stays short.';

async function write(blocks: Block[], options: PdfOptions = {}) {
  const result = await writePdf(doc(...blocks), { compress: false, ...options });
  const pdf = parsePdf(result.data);
  return { ...result, pdf, content: pdf.pages[0].content };
}

interface Shown { font: string; size: number; x: number; y: number; text: string }
function shown(content: string): Shown[] {
  return Array.from(content.matchAll(/\/(F\d+) ([\d.]+) Tf 1 0 [\d.]+ 1 ([\d.]+) ([\d.]+) Tm <([0-9a-f]*)> Tj/g), ([, font, size, x, y, hex]) => ({
    font, size: Number(size), x: Number(x), y: Number(y), text: Buffer.from(hex, 'hex').toString('latin1'),
  }));
}
const find = (content: string, text: string) => shown(content).find((piece) => piece.text.trim() === text)!;

describe('text formatting', () => {
  it('writes text and background colours', async () => {
    const { content, warnings } = await write([p([t('plain '), t('red', { style: { color: '#ff0000', background: '#00ff00' } })])]);
    expect(content).toMatch(/1 0 0 rg\n[^\n]*<726564> Tj/);
    expect(content).toMatch(/0 1 0 rg [\d. ]+ re f/);
    expect(warnings).toEqual([]);
  });

  it('gives a link its own colour when it has one', async () => {
    const link = { href: 'https://example.com' };
    const { content } = await write([p([t('a', { link, style: { color: '#ff0000' } })])]);
    expect(content).toMatch(/1 0 0 rg\n[^\n]*<61> Tj/);
  });

  it('writes sizes in points and makes room for large text', async () => {
    const { content } = await write([p([t('big', { style: { size: 40 } })]), p('next')]);
    expect(find(content, 'big').size).toBe(40);
    expect(find(content, 'big').y - find(content, 'next').y).toBeGreaterThan(20);
  });

  it('writes named fonts in the closest standard one, and says which were replaced', async () => {
    const { pdf, content, warnings } = await write([
      p([t('one', { style: { font: 'Georgia' } }), t(' two', { style: { font: 'Courier New' } }), t(' three', { style: { font: 'Comic Sans MS' } }), t(' four')]),
    ]);
    expect(pdf.text).toContain('/BaseFont /Times-Roman');
    expect(pdf.text).toContain('/BaseFont /Courier');
    expect(find(content, 'three').font).toBe(find(content, 'four').font);
    expect(warnings).toEqual(['Text in Georgia, Comic Sans MS was written in the closest standard font']);
  });
});

describe('alignment', () => {
  it('centres and right-aligns lines', async () => {
    const { content } = await write([p('left'), p('mid', { align: 'center' }), p('end', { align: 'right' }), { type: 'heading', level: 1, children: [t('Head')], align: 'center' }]);
    expect(find(content, 'left').x).toBe(72);
    expect(find(content, 'mid').x).toBeGreaterThan(290);
    expect(find(content, 'mid').x).toBeLessThan(306);
    expect(find(content, 'end').x).toBeGreaterThan(515);
    expect(find(content, 'Head').x).toBeGreaterThan(200);
  });

  it('justifies every line but the last, and keeps the text readable', async () => {
    const { content, pdf } = await write([p(long, { align: 'justify' })]);
    const pieces = shown(content);
    const rows = Array.from(new Set(pieces.map((piece) => piece.y)));
    expect(rows.length).toBeGreaterThan(1);
    const row = (y: number) => pieces.filter((piece) => piece.y === y);
    // The first line is spread over the page: one piece per word. The last one is written in one go.
    expect(row(rows[0]).length).toBeGreaterThan(5);
    expect(row(rows[rows.length - 1])).toHaveLength(1);
    expect(pdf.pages[0].text.replace(/\s+/g, ' ').trim()).toBe(long);
  });

  it('underlines a justified line without gaps', async () => {
    const { content } = await write([p([t(long, { marks: ['underline'] })], { align: 'justify' })]);
    const top = Math.max(...shown(content).map((piece) => piece.y));
    const lines = Array.from(content.matchAll(/ rg ([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re f/g), (match) => match.slice(1).map(Number)).filter(([, y]) => Math.abs(y - top) < 5);
    lines.slice(1).forEach(([x], index) => expect(x).toBeCloseTo(lines[index][0] + lines[index][2], 1));
    const [x, , width] = lines[lines.length - 1];
    expect(x + width).toBeCloseTo(540, 0);
  });
});

describe('images, tables and places', () => {
  it('draws images at the size and place the document gives them', async () => {
    const { content } = await write([
      { type: 'image', src: PIXEL, alt: 'a', width: 200, height: 100 },
      { type: 'image', src: PIXEL, alt: 'b', width: '50%', height: 40, align: 'right' },
    ]);
    const boxes = Array.from(content.matchAll(/q ([\d.]+) 0 0 ([\d.]+) ([\d.]+) [\d.]+ cm/g), (match) => match.slice(1).map(Number));
    expect(boxes[0]).toEqual([150, 75, 72]);
    expect(boxes[1]).toEqual([234, 30, 306]);
  });

  it('makes a linked image clickable', async () => {
    const link = { href: 'https://example.com/' };
    const { pdf } = await write([{ type: 'image', src: PIXEL, alt: 'a', width: 100, link }, p([t('x '), { type: 'image', src: PIXEL, alt: 'b', width: 20, link }])]);
    expect(pdf.text.match(/\/URI \(https:\/\/example\.com\/\)/g)).toHaveLength(2);
  });

  it('keeps column widths and cell colours', async () => {
    const cell = (text: string, extra = {}) => ({ children: [p(text)], ...extra });
    const { content } = await write([{ type: 'table', widths: [100, 300], rows: [{ cells: [cell('a', { background: '#ff0000' }), cell('b')] }] }]);
    const cells = Array.from(content.matchAll(/([\d.]+) [\d.]+ ([\d.]+) [\d.]+ re S/g), (match) => match.slice(1).map(Number));
    expect(cells).toEqual([[72, 75], [147, 225]]);
    expect(content).toMatch(/1 0 0 rg 72 [\d.]+ 75 [\d.]+ re f/);
  });

  it('never makes a column narrower than its longest word, and never wider than the page', async () => {
    const cell = (text: string) => ({ children: [p(text)] });
    const { content } = await write([{ type: 'table', widths: [5, 2000], rows: [{ cells: [cell('Unbreakable'), cell('b')] }] }]);
    const [first, second] = Array.from(content.matchAll(/([\d.]+) [\d.]+ ([\d.]+) [\d.]+ re S/g), (match) => Number(match[2]));
    expect(first).toBeGreaterThan(60);
    expect(first + second).toBeCloseTo(468);
  });

  it('follows links to a named place', async () => {
    const { pdf, warnings } = await write([p([t('go', { link: { href: '#here' } })]), p('target', { id: 'here' })]);
    expect(pdf.text).toContain('/S /GoTo');
    expect(warnings).toEqual([]);
  });
});

describe('text that cannot be read in the file', () => {
  it('is listed apart from the warnings', async () => {
    expect((await write([p('Plain')])).unreadable).toEqual({ missing: [], unshaped: [], reversed: [] });
    const { unreadable } = await write([p('नमस्ते 日')]);
    expect(unreadable.missing).toContain('日');
    expect(unreadable.missing).toContain('न');
  });
});
