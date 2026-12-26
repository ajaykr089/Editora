import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as harfbuzz from 'harfbuzzjs';
import type { Block, Doc, Inline, TextNode } from '../ast.js';
import { firstDirection, levels, reversed, visualOrder } from '../bidi.js';
import { loadFont } from '../embedded.js';
import { writePdf, type PdfOptions } from '../index.js';
import { parsePdf } from './parse.js';

const t = (text: string, extra: Partial<TextNode> = {}): TextNode => ({ type: 'text', text, ...extra });
const p = (...children: Inline[]): Block => ({ type: 'paragraph', children });

async function write(blocks: Block[], options: PdfOptions = {}) {
  const result = await writePdf({ type: 'doc', children: blocks } as Doc, { compress: false, ...options });
  return { ...result, content: parsePdf(result.data).pages[0].content };
}

/** Where each piece of text starts, in the order it is written. */
const pieces = (content: string) =>
  Array.from(content.matchAll(/Tf 1 0 [\d.]+ 1 ([\d.]+) ([\d.]+) Tm (?:\/Span <<.*?>> BDC )?<([0-9a-f]*)> Tj/g), ([, x, , hex]) => ({ x: Number(x), text: Buffer.from(hex, 'hex').toString('latin1') }));
const xOf = (content: string, text: string) => pieces(content).find((piece) => piece.text.trim() === text)!.x;

const shown = (text: string, rtl: boolean) => {
  const chars = Array.from(text);
  return visualOrder(levels(chars, rtl)).map((index) => chars[index]).join('');
};

describe('the order of right-to-left text', () => {
  // Expected values are what Chrome shows. Hebrew letters written here in reading order.
  it.each([
    ['אבג', false, 'גבא'],
    ['אב 12 גד', true, 'דג 12 בא'],
    ['one אב גד two', false, 'one דג בא two'],
    ['אב one two גד', true, 'דג one two בא'],
    ['אב 1,234.50 גד', true, 'דג 1,234.50 בא'],
    ['a (אב) b', false, 'a (בא) b'],
    ['אב.', true, '.בא'],
    ['אב.', false, 'בא.'],
    ['50% אב', true, 'בא 50%'],
  ])('%s', (text, rtl, expected) => {
    expect(shown(text, rtl)).toBe(expected);
  });

  it('writes digits after Arabic letters as Arabic numbers, which a dash keeps apart', () => {
    expect(shown('אב 1-2', true)).toBe('1-2 בא');
    expect(shown('سد 1-2', true)).toBe('2-1 دس');
  });

  it('takes the direction of a paragraph from its first letter', () => {
    expect(firstDirection('1. (אב) one')).toBe('rtl');
    expect(firstDirection('"one אב')).toBe('ltr');
    expect(firstDirection('12 + 3')).toBeUndefined();
  });

  it('turns brackets around and keeps marks behind their letter', () => {
    expect(reversed('(אב\u05b8)')).toBe('(ב\u05b8א)');
  });
});

describe('right-to-left layout', () => {
  const page = { page: { width: 300, height: 400 }, margin: 50, dir: 'rtl' as const };

  it('starts paragraphs from the right', async () => {
    const { content } = await write([p(t('abc'))], page);
    expect(xOf(content, 'abc')).toBeGreaterThan(200);
    expect(xOf((await write([p(t('abc'))], { ...page, dir: 'auto' })).content, 'abc')).toBe(50);
  });

  it('goes by the first letter, or the language of the document when there is none', async () => {
    const { content } = await write([p(t('א 7'))], { ...page, dir: 'auto' });
    // The letter has no font here and is written as "?", in the place it belongs.
    expect(xOf(content, '?')).toBeGreaterThan(xOf(content, '7'));
    expect(xOf((await write([p(t('77'))], { ...page, dir: 'auto', lang: 'ar-EG' })).content, '77')).toBeGreaterThan(200);
    expect(xOf((await write([p(t('77'))], { ...page, dir: 'auto', lang: 'en' })).content, '77')).toBe(50);
  });

  it('puts list numbers on the right, table columns from right to left, and keeps the reading order', async () => {
    const cell = (text: string) => ({ children: [p(t(text))] });
    const { content } = await write(
      [
        { type: 'list', ordered: true, items: [{ children: [p(t('item'))] }] },
        { type: 'table', rows: [{ cells: [cell('one'), cell('two')] }, { cells: [{ colspan: 2, children: [p(t('wide'))] }] }] },
      ],
      page,
    );
    expect(xOf(content, '1')).toBeGreaterThan(xOf(content, 'item'));
    expect(xOf(content, 'one')).toBeGreaterThan(150);
    expect(xOf(content, 'two')).toBeLessThan(150);
    expect(xOf(content, 'wide')).toBeGreaterThan(200);
    const order = pieces(content).map((piece) => piece.text.trim()).filter((text) => /[a-z]/.test(text));
    expect(order).toEqual(['item', 'one', 'two', 'wide']);
  });

  it('draws a bracket facing the other way, and says which one the text has', async () => {
    const { content } = await write([p(t('א(א'))], { ...page, dir: 'auto' });
    expect(content).toContain('/Span <</ActualText (\\()>> BDC <29> Tj EMC');
  });
});

describe('shaped text', () => {
  const katex = readFileSync(`${fileURLToPath(new URL('../../../../node_modules/', import.meta.url))}katex/dist/fonts/KaTeX_Main-Regular.ttf`);
  const face = () => loadFont(katex);
  const glyph = (id: number, advance: number, dx = 0, dy = 0) => ({ id, advance, dx, dy });

  it('writes glyphs where the font places them, with their text when they do not spell it', () => {
    const font = face();
    const [a, b] = ['a', 'b'].map((char) => font.font.cmap.get(char.codePointAt(0)!)!);
    const width = Math.round((font.font.advance(a) * 1000) / font.font.unitsPerEm);
    expect(font.show([{ text: 'a', glyphs: [glyph(a, width)] }], 10)).toBe('[<0001>] TJ');
    // Two letters in one glyph that already stands for another text.
    expect(font.show([{ text: 'xy', glyphs: [glyph(a, width)] }], 10)).toBe('/Span <</ActualText <FEFF00780079>>> BDC [<0001>] TJ EMC');
    // A mark above its letter: moved back over it, and raised.
    expect(font.show([{ text: 'ab', glyphs: [glyph(a, width), glyph(b, 0, -100, 200)] }], 10)).toBe('/Span <</ActualText <FEFF00610062>>> BDC [<0001>] TJ 2 Ts [100<0002>] TJ EMC 0 Ts');
  });

  it('asks for the shaper only when the text needs it', async () => {
    const shaper = vi.fn(async () => harfbuzz);
    await write([p(t('Plain text, 日本'))], { fonts: { shaper } });
    expect(shaper).not.toHaveBeenCalled();
    await write([p(t('שלום'))], { fonts: { shaper } });
    expect(shaper).toHaveBeenCalledTimes(1);
  });

  it('breaks Thai lines between words', async () => {
    const text = 'ภาษาไทยเขียนโดยไม่มีช่องว่าง';
    const { content } = await write([p(t(text))], { page: { width: 120, height: 400 }, margin: 20 });
    // Every line ends where a word does. Each letter is one "?", as no font here has them.
    const words = Array.from(new (Intl as any).Segmenter('th', { granularity: 'word' }).segment(text) as Iterable<{ index: number; segment: string }>, (word) => word.index + word.segment.length);
    let at = 0;
    const ends = pieces(content).map((piece) => (at += piece.text.length));
    expect(ends.length).toBeGreaterThan(2);
    expect(ends.filter((end) => !words.includes(end))).toEqual([]);
  });

  // Fonts with Arabic and Hindi are not in this repository; these run where macOS has them.
  const system = '/System/Library/Fonts/';
  it.skipIf(!existsSync(`${system}Supplemental/Arial.ttf`))('joins Arabic letters, also across a change of style', async () => {
    const regular = readFileSync(`${system}Supplemental/Arial.ttf`);
    const write1 = (...children: Inline[]) => write([p(...children)], { fonts: { body: { regular }, shaper: harfbuzz } });
    const { unreadable, warnings, content } = await write1(t('محمد لا'));
    expect(warnings).toEqual([]);
    expect(unreadable).toEqual({ missing: [], unshaped: [], reversed: [] });
    // Four letters in joined forms; lam and alef become one glyph.
    expect(Array.from(content.matchAll(/\[(.*?)\] TJ/g), ([, run]) => run.match(/<\w{4}>/g)!.length)).toEqual([4, 1]);
    const styled = await write1(t('مح'), t('م', { style: { color: '#ff0000' } }), t('د لا'));
    const glyphs = (text: string) => Array.from(text.matchAll(/<(\w{4})>/g)).length;
    expect(glyphs(styled.content)).toBe(glyphs(content));
    // The same joined letters were embedded, so the fonts are the same.
    const fontOf = (data: Uint8Array) => /\/BaseFont \/([A-Z]{6})\+/.exec(Buffer.from(data).toString('latin1'))![1];
    expect(parsePdf(styled.data).objects.size).toBe(parsePdf((await write1(t('محمد لا'))).data).objects.size);
    expect(fontOf(styled.data)).toBeTruthy();
  });

  it.skipIf(!existsSync(`${system}Kohinoor.ttc`))('combines Hindi letters, and warns when the font has no rules for them', async () => {
    const hindi = [p(t('क्षत्रिय'))];
    const good = await write(hindi, { fonts: { fallback: [readFileSync(`${system}Kohinoor.ttc`)], shaper: harfbuzz } });
    expect(good.warnings).toEqual([]);
    expect(good.content).toContain('/ActualText <FEFF');
    const without = await write(hindi, { fonts: { fallback: [readFileSync(`${system}Kohinoor.ttc`)] } });
    expect(without.unreadable.unshaped).toEqual(['Devanagari']);
    expect(without.warnings).toEqual(['Text in Devanagari needs shaping: its letters may not join or combine correctly. Pass the harfbuzzjs package as fonts.shaper']);
  });
});
