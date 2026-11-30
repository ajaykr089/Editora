import type { Block, Doc, TableCellNode, TableNode } from '../ast.js';
import { writePdf, type PdfOptions } from '../index.js';
import { parsePdf } from './parse.js';

const doc = (...children: Block[]): Doc => ({ type: 'doc', children });
const p = (text: string): Block => ({ type: 'paragraph', children: [{ type: 'text', text }] });
const cell = (text: string | Block[], extra: Partial<TableCellNode> = {}): TableCellNode => ({ children: typeof text === 'string' ? [p(text)] : text, ...extra });
const th = (text: string, extra: Partial<TableCellNode> = {}) => cell(text, { header: true, ...extra });
const table = (...rows: TableCellNode[][]): TableNode => ({ type: 'table', rows: rows.map((cells) => ({ cells })) });

async function write(blocks: Block[], options: PdfOptions = {}) {
  const result = await writePdf(doc(...blocks), { compress: false, ...options });
  return { ...result, pdf: parsePdf(result.data) };
}

/** Cell borders drawn on a page, as [left, top, width, height] from the top of a 792pt page. */
function borders(content: string): number[][] {
  return Array.from(content.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re S/g), (match) => {
    const [x, y, w, h] = match.slice(1).map(Number);
    return [x, 792 - y - h, w, h];
  });
}

/** x of the text object showing `text`. */
function xOf(content: string, text: string): number {
  const hex = Buffer.from(text, 'latin1').toString('hex');
  return Number(new RegExp(`1 0 0 1 ([\\d.]+) [\\d.]+ Tm <${hex}> Tj`).exec(content)![1]);
}

describe('tables', () => {
  it('fills the width, giving columns room by their content', async () => {
    const long = 'A description long enough that it has to wrap onto more than one line in its column';
    const { pdf, warnings } = await write([table([th('#'), th('Description'), th('Amount')], [cell('1'), cell(long), cell('12.50')])]);
    expect(warnings).toEqual([]);
    const cells = borders(pdf.pages[0].content);
    expect(cells).toHaveLength(6);
    const widths = cells.slice(0, 3).map((box) => box[2]);
    expect(widths.reduce((total, width) => total + width, 0)).toBeCloseTo(468);
    expect(widths[1]).toBeGreaterThan(widths[0] * 4);
    expect(widths[1]).toBeGreaterThan(widths[2] * 2);
    // Text starts inside its cell's padding.
    expect(xOf(pdf.pages[0].content, '#')).toBeCloseTo(77);
    // Header cells are bold, on a shaded background.
    expect(pdf.text).toContain('/BaseFont /Helvetica-Bold');
    expect(pdf.pages[0].content).toMatch(/0\.95 0\.95 0\.96 rg [\d. ]+ re f/);
  });

  it('places cells that span rows and columns', async () => {
    const { pdf } = await write([
      table([th('Region', { rowspan: 2 }), th('Sales', { colspan: 2 })], [th('Q1'), th('Q2')], [cell('North'), cell('10'), cell('12')]),
    ]);
    const [region, sales, q1, q2, north] = borders(pdf.pages[0].content);
    // Region covers two rows; Sales covers Q1 and Q2.
    expect(region[3]).toBeCloseTo(sales[3] + q1[3]);
    expect(sales[0]).toBeCloseTo(q1[0]);
    expect(sales[2]).toBeCloseTo(q1[2] + q2[2]);
    expect(q1[1]).toBeCloseTo(sales[1] + sales[3]);
    expect(north[1]).toBeCloseTo(region[1] + region[3]);
    expect(pdf.pages[0].text.split('\n')).toEqual(['Region', 'Sales', 'Q1', 'Q2', 'North', '10', '12']);
  });

  it('makes a row tall enough for a cell spanning it and the row before', async () => {
    const tall = Array.from({ length: 6 }, (_, index) => p(`line ${index}`));
    const { pdf } = await write([table([cell(tall, { rowspan: 2 }), cell('a')], [cell('b')])]);
    const [span, a, b] = borders(pdf.pages[0].content);
    expect(a[3] + b[3]).toBeCloseTo(span[3]);
    expect(span[3]).toBeGreaterThan(6 * 11 * 1.35);
  });

  it('repeats header rows on each page, as artifacts', async () => {
    const rows = Array.from({ length: 80 }, (_, index) => [cell(`row ${index}`), cell('value')]);
    const { pdf } = await write([table([th('Name'), th('Value')], ...rows)]);
    expect(pdf.pages.length).toBeGreaterThan(1);
    pdf.pages.forEach((page, index) => {
      expect(page.text.split('\n').slice(0, 2)).toEqual(['Name', 'Value']);
      // Tagged on the first page only: later copies are inside /Artifact, with no MCID.
      const before = page.content.slice(0, page.content.indexOf(`<${Buffer.from('Name').toString('hex')}> Tj`));
      const opener = before.match(/\/\w+ (<<[^>]*>> BDC|BMC)/g)!.pop();
      expect(opener).toBe(index === 0 ? '/P <</MCID 0>> BDC' : '/Artifact BMC');
    });
    const all = pdf.pages.flatMap((page) => page.text.split('\n')).filter((line) => line.startsWith('row '));
    expect(all).toEqual(rows.map((_, index) => `row ${index}`));
  });

  it('keeps the header with the first row, and a heading with the table, wherever the page ends', async () => {
    for (let count = 36; count <= 48; count += 1) {
      const filler = Array.from({ length: count }, (_, index) => p(`filler ${index}`));
      const { pdf } = await write([...filler, { type: 'heading', level: 2, children: [{ type: 'text', text: 'Table' }] }, table([th('H')], [cell('first')])]);
      const page = pdf.pages.find((candidate) => candidate.text.split('\n').includes('Table'))!.text.split('\n');
      expect(page.slice(page.indexOf('Table'))).toEqual(['Table', 'H', 'first']);
    }
  });

  it('splits a row taller than a page between lines, losing nothing', async () => {
    const lines = Array.from({ length: 90 }, (_, index) => p(`para ${index}`));
    const { pdf } = await write([table([th('Key'), th('Value')], [cell('notes'), cell(lines)])]);
    expect(pdf.pages.length).toBeGreaterThan(1);
    const seen = pdf.pages.flatMap((page) => page.text.split('\n')).filter((line) => line.startsWith('para '));
    expect(seen).toEqual(lines.map((_, index) => `para ${index}`));
    // Pieces of the split row have side borders only where they were cut: no closed rectangle except the header.
    for (const page of pdf.pages.slice(1)) expect(borders(page.content)).toHaveLength(2);
  });

  it('keeps everything inside the margins when columns are too narrow for their words', async () => {
    const word = 'Supercalifragilisticexpialidocious';
    const { pdf } = await write([table(Array.from({ length: 8 }, () => cell(word)))]);
    for (const [, x] of pdf.pages[0].content.matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm/g)) expect(Number(x)).toBeLessThan(540);
    const cells = borders(pdf.pages[0].content);
    expect(cells[7][0] + cells[7][2]).toBeCloseTo(540);
  });

  it('lays out nested tables, lists and images in cells', async () => {
    const inner = table([cell('inner a'), cell('inner b')]);
    const list: Block = { type: 'list', ordered: true, items: [{ children: [p('one')] }, { children: [p('two')] }] };
    const { pdf, warnings } = await write([table([cell([inner]), cell([list])])]);
    expect(warnings).toEqual([]);
    expect(pdf.pages[0].text.split('\n')).toEqual(['inner a', 'inner b', '1.', 'one', '2.', 'two']);
    expect(borders(pdf.pages[0].content)).toHaveLength(4);
  });

  it('draws rows with no cells and ragged rows without failing', async () => {
    const { pdf } = await write([{ type: 'table', rows: [{ cells: [cell('a'), cell('b'), cell('c')] }, { cells: [] }, { cells: [cell('d')] }] }]);
    expect(pdf.pages[0].text.split('\n')).toEqual(['a', 'b', 'c', 'd']);
    const empty = await write([{ type: 'table', rows: [] }]);
    expect(empty.pdf.pages[0].text).toBe('');
  });
});
