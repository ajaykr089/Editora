import type { Block, Doc, Inline, ListItemNode, ListNode } from '../ast.js';
import { hyphenator } from '../hyphenate.js';
import { writePdf, type HyphenationPatterns, type PdfOptions } from '../index.js';
import { itemLabel } from '../layout.js';
import { parsePdf } from './parse.js';

const t = (text: string, href?: string): Inline => ({ type: 'text', text, ...(href ? { link: { href } } : {}) });
const p = (...children: Inline[]): Block => ({ type: 'paragraph', children });
const h = (text: string): Block => ({ type: 'heading', level: 1, children: [t(text)] });
const WORDS = 'some plain words that fill a line and wrap at its end ';

async function write(children: Block[], options: PdfOptions = {}) {
  const result = await writePdf({ type: 'doc', children } as Doc, { compress: false, ...options });
  return { ...result, pdf: parsePdf(result.data) };
}
/** Where each piece of text starts. */
const places = (content: string) => Array.from(content.matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm/g), ([, x, y]) => ({ x: Number(x), y: Number(y) }));

describe('indents, first lines and line heights', () => {
  it('moves the lines, the first line and the space between lines', async () => {
    const block = (layout: object): Block => ({ type: 'paragraph', children: [t(WORDS.repeat(6))], ...layout });
    const at = async (layout: object) => places((await write([block(layout)])).pdf.pages[0].content);
    const plain = await at({});
    expect(new Set(plain.map(({ x }) => x))).toEqual(new Set([72]));
    const indented = await at({ indent: 36 });
    expect(new Set(indented.map(({ x }) => x))).toEqual(new Set([108]));
    const first = await at({ firstLine: 20 });
    expect(first[0].x).toBe(92);
    expect(first[1].x).toBe(72);
    const hanging = await at({ indent: 30, firstLine: -30 });
    expect(hanging[0].x).toBe(72);
    expect(hanging[1].x).toBe(102);
    const airy = await at({ lineHeight: 2.7 });
    expect(airy[0].y - airy[1].y).toBeCloseTo((plain[0].y - plain[1].y) * 2, 1);
  });

  it('keeps room for text in a very deep indent', async () => {
    const { pdf } = await write([{ type: 'paragraph', children: [t('word '.repeat(20))], indent: 5000 }]);
    expect(Math.max(...places(pdf.pages[0].content).map(({ x }) => x))).toBeLessThan(540);
  });
});

describe('list labels', () => {
  const list = (numbering?: ListNode['numbering'], start?: number): ListNode => ({ type: 'list', ordered: true, numbering, start, items: [] });
  it('counts in letters and roman numerals', () => {
    expect([1, 26, 27, 52, 703].map((value) => itemLabel(list('lower-alpha', value), 0))).toEqual(['a', 'z', 'aa', 'az', 'aaa']);
    expect([1, 4, 9, 14, 1994, 3999].map((value) => itemLabel(list('upper-roman', value), 0))).toEqual(['I', 'IV', 'IX', 'XIV', 'MCMXCIV', 'MMMCMXCIX']);
    expect([0, -3, 4000].map((value) => itemLabel(list('lower-roman', value), 0))).toEqual(['0', '-3', '4000']);
    expect(itemLabel(list(undefined, 3), 2)).toBe('5');
  });

  it('writes them, and says so in the structure', async () => {
    const { pdf } = await write([{ ...list('upper-alpha'), items: [{ children: [p(t('x'))] }, { children: [p(t('y'))] }] }]);
    expect(pdf.pages[0].text).toBe('A.\nx\nB.\ny');
    expect(pdf.text).toContain('/ListNumbering /UpperAlpha');
  });
});

describe('table of contents', () => {
  const contents: Block = {
    type: 'list',
    ordered: false,
    role: 'contents',
    items: [{ children: [p(t('First', '#first')), { type: 'list', ordered: false, items: [{ children: [p(t('Second', '#second'))] }] }] }, { children: [p(t('Gone', '#gone'))] }],
  };
  const body: Block[] = [contents, { type: 'pageBreak' }, h('First'), { type: 'pageBreak' }, h('Second')];

  it('ends each entry with the page it goes to', async () => {
    const { pdf } = await write(body);
    expect(pdf.pages[0].text).toBe('First\n 2\nSecond\n 3\nGone');
    expect(pdf.pages[0].content).toMatch(/\[0 [\d.]+\] 0 d/);
    expect(pdf.text).toContain('/S /TOCI');
    expect(pdf.text).not.toContain('/S /LI');
  });

  it('leaves the numbers out when asked to', async () => {
    expect((await write(body, { contentsPageNumbers: false })).pdf.pages[0].text).toBe('First\nSecond\nGone');
  });
});

describe('footnotes', () => {
  const item = (id: string, text: string): ListItemNode => ({ children: [{ type: 'paragraph', id, children: [t(text)] }] });
  const notes = (...items: ListItemNode[]): Block => ({ type: 'list', ordered: true, role: 'footnotes', items });
  const number = (index: number): Inline => ({ type: 'text', text: String(index), marks: ['superscript'], link: { href: `#fn${index}` } });

  it('stand on the page of their number, wherever that is', async () => {
    // Paragraphs of every length, so that numbers fall on first, middle and last lines and at the ends of pages.
    const count = 60;
    const blocks = Array.from({ length: count }, (_, index) => p(t(WORDS.repeat(1 + ((index * 7) % 5))), number(index + 1), t(` ${WORDS.repeat(index % 3)}`)));
    const { pdf, pageCount } = await write([...blocks, notes(...Array.from({ length: count }, (_, index) => item(`fn${index + 1}`, `Note${index + 1}. ${WORDS.repeat(index % 4)}`)))]);
    expect(pageCount).toBeGreaterThan(4);
    for (let index = 1; index <= count; index += 1) {
      const where = pdf.pages.findIndex(({ text }) => text.includes(`Note${index}.`));
      const page = pdf.pages[where];
      // Its number is in the text and in front of the note.
      const at = page.content.indexOf(`<${Buffer.from(`Note${index}.`).toString('hex')}`);
      expect(at).toBeGreaterThan(0);
      expect(page.text.split('\n').filter((line) => line === String(index) || new RegExp(`end ?${index}(?: |$)`).test(line)).length).toBeGreaterThanOrEqual(2);
      for (const { y } of places(page.content)) expect(y).toBeGreaterThan(72);
    }
    expect((pdf.text.match(/\/S \/Note\/P/g) ?? []).length).toBe(count);
    expect(pdf.text).toContain('/IDTree');
    expect(new Set(pdf.text.match(/\/ID \(note-\d+\)/g)).size).toBe(count);
  });

  it('come from table cells, and go on on the next page when they are very long', async () => {
    const { pdf, pageCount } = await write([
      { type: 'table', rows: [{ cells: [{ children: [p(t('cell'), number(1))] }] }] },
      notes(item('fn1', Array.from({ length: 1600 }, (_, index) => `w${index}`).join(' '))),
    ]);
    expect(pageCount).toBe(2);
    const words = pdf.pages.map(({ text }) => text).join(' ').match(/\bw\d+/g)!;
    expect(words).toEqual(Array.from({ length: 1600 }, (_, index) => `w${index}`));
  });

  it('stay at the end when nothing links to them, or when asked to', async () => {
    const blocks = [p(t('a'), number(1)), notes(item('fn1', 'One'), item('fn2', 'Two'))];
    const moved = await write(blocks);
    expect(moved.pdf.pages[0].text.split('\n')).toEqual(['a', '1', '2.', 'Two', '1', 'One']);
    expect((await write(blocks, { footnotes: 'end' })).pdf.pages[0].text.split('\n')).toEqual(['a', '1', '1.', 'One', '2.', 'Two']);
  });

  it('are written once for two numbers', async () => {
    const { pdf } = await write([p(t('a'), number(1), t(' b'), number(1)), notes(item('fn1', 'One'))]);
    expect(pdf.pages[0].text.match(/One/g)).toHaveLength(1);
  });
});

describe('hyphenation', () => {
  it('cuts words where the patterns say, and keeps what is around them', () => {
    const patterns: HyphenationPatterns = { leftmin: 2, rightmin: 3, patterns: { 4: 'y3ph', 5: 'hen5a' }, exceptions: 'as-so-ciate' };
    const cut = hyphenator(patterns);
    expect(cut('hyphenation')).toEqual(['hy', 'phen', 'ation']);
    expect(cut('(Hyphenation),')).toEqual(['(Hy', 'phen', 'ation),']);
    expect(cut('associate')).toEqual(['as', 'so', 'ciate']);
    for (const whole of ['hyphen', 'hyphenation2', 'hyphenation.example', 'HYPHENATION', 'x']) expect(cut(whole).join('')).toBe(whole);
    expect(cut('HYPHENATION')).toHaveLength(1);
    expect(() => hyphenator({} as never)).toThrow(TypeError);
  });

  it('breaks words with a soft hyphen, at most two lines in a row, and never past the margin', async () => {
    const pieces = (word: string) => word.match(/.{1,4}/g)!;
    const { pdf } = await write([p(t('abcdefghijklmnop '.repeat(60)))], { hyphenation: pieces, margin: { left: 72, right: 310, top: 72, bottom: 72 } });
    const { content } = pdf.pages[0];
    expect(content).toContain('/ActualText <FEFF00AD>');
    const lines = content.split('\nET').filter((line) => line.includes(' Tj'));
    let row = 0;
    for (const line of lines) {
      row = line.includes('00AD') ? row + 1 : 0;
      expect(row).toBeLessThanOrEqual(2);
    }
    expect(pdf.pages[0].text.replace(/-?\n/g, '').replace(/[- ]/g, '')).toBe('abcdefghijklmnop'.repeat(60));
  });

  it('leaves headings and code whole', async () => {
    const pieces = (word: string) => word.match(/.{1,4}/g)!;
    const { pdf } = await write([h('abcdefghijklmnop '.repeat(8)), p({ type: 'text', text: 'abcdefghijklmnop '.repeat(20), marks: ['code'] })], { hyphenation: pieces });
    expect(pdf.pages[0].content).not.toContain('00AD');
  });
});
