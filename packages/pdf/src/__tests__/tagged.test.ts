import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Block, Doc, Inline } from '../ast.js';
import { writePdf, type PdfOptions } from '../index.js';
import { parsePdf, type ParsedPdf } from './parse.js';

const modules = fileURLToPath(new URL('../../../../node_modules/', import.meta.url));
const katex = readFileSync(`${modules}katex/dist/fonts/KaTeX_Main-Regular.ttf`);
/** A 1 x 1 gray PNG. */
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108000000003a7e9b550000000a49444154789c636800000082008177cd72b60000000049454e44ae426082', 'hex');
const embedded: PdfOptions = { fonts: { body: { regular: katex }, code: { regular: katex } } };

const doc = (...children: Block[]): Doc => ({ type: 'doc', children });
const t = (text: string, href?: string): Inline => ({ type: 'text', text, ...(href ? { link: { href } } : {}) });
const p = (...children: Inline[]): Block => ({ type: 'paragraph', children });
const h = (level: 1 | 2 | 3 | 4, text: string): Block => ({ type: 'heading', level, children: [t(text)] });

async function write(blocks: Block[], options: PdfOptions = {}) {
  const result = await writePdf(doc(...blocks), { compress: false, ...options });
  return { ...result, pdf: parsePdf(result.data) };
}

interface Node {
  id: number;
  type: string;
  body: string;
  kids: Node[];
  /** MCIDs and the annotations (OBJR) the element holds. */
  mcids: number;
  objects: number[];
}

const ref = (body: string, key: string) => Number(new RegExp(`/${key} (\\d+) 0 R`).exec(body)?.[1]);

/** The structure tree, from StructTreeRoot down. */
function tree(pdf: ParsedPdf): Node {
  const rootBody = Array.from(pdf.objects.values()).find((body) => body.includes('/Type /StructTreeRoot'))!;
  const read = (id: number): Node => {
    const body = pdf.objects.get(id)!;
    const k = /\/K (\[[^\]]*\]|\d+ 0 R|\d+)/.exec(body)?.[1] ?? '';
    const objects = Array.from(k.matchAll(/\/Type \/OBJR\/Pg \d+ 0 R\/Obj (\d+) 0 R/g), (match) => Number(match[1]));
    const bare = k.replace(/<<[^>]*>>/g, (dict) => (dict.includes('/MCR') ? ' mcr ' : ' '));
    const kids = Array.from(bare.matchAll(/(\d+) 0 R/g), (match) => read(Number(match[1])));
    const mcids = (bare.replace(/\d+ 0 R/g, '').match(/\b\d+\b|mcr/g) ?? []).length;
    return { id, type: /\/S \/(\w+)/.exec(body)![1], body, kids, mcids, objects };
  };
  return read(ref(rootBody, 'K'));
}

const shape = (node: Node): unknown => (node.kids.length ? { [node.type]: node.kids.map(shape) } : node.type);
const find = (node: Node, type: string): Node[] => [...(node.type === type ? [node] : []), ...node.kids.flatMap((kid) => find(kid, type))];

describe('structure tree', () => {
  it('records the document as Document, headings, paragraphs, lists, quotes, code and figures', async () => {
    const { pdf } = await write(
      [
        h(1, 'Title'),
        p(t('Intro')),
        { type: 'list', ordered: false, items: [{ children: [p(t('item'))] }] },
        { type: 'blockquote', children: [p(t('quoted'))] },
        { type: 'code', text: 'x()' },
        { type: 'image', src: 'a.png', alt: 'A dot' },
      ],
      { loadImage: async () => png },
    );
    expect(shape(tree(pdf))).toEqual({
      Document: ['H1', 'P', { L: [{ LI: ['Lbl', { LBody: ['P'] }] }] }, { BlockQuote: ['P'] }, { P: ['Code'] }, 'Figure'],
    });
    const figure = find(tree(pdf), 'Figure')[0];
    expect(figure.body).toContain('/Alt (A dot)');
    expect(pdf.text).toContain('/MarkInfo <</Marked true>>');
    expect(pdf.pages[0].dict).toContain('/Tabs /S/StructParents 0');
  });

  it('maps every MCID back to its element in the parent tree', async () => {
    const blocks: Block[] = [];
    for (let index = 0; index < 50; index += 1) blocks.push(h(2, `Heading ${index}`), p(t(`text ${index}`)));
    const { pdf } = await write(blocks);
    expect(pdf.pages.length).toBeGreaterThan(1);
    const parentTree = Array.from(pdf.objects.values()).find((body) => body.startsWith('<</Nums ['))!;
    pdf.pages.forEach((page, index) => {
      const mcids = (page.content.match(/<<\/MCID \d+/g) ?? []).length;
      const row = new RegExp(`(?:\\[| )${index} \\[([^\\]]*)\\]`).exec(parentTree)![1];
      const refs = Array.from(row.matchAll(/(\d+) 0 R/g), (match) => Number(match[1]));
      expect(refs).toHaveLength(mcids);
      // MCID n of this page is the n-th marked sequence; its element is H2 or P.
      for (const id of refs) expect(pdf.objects.get(id)).toMatch(/\/S \/(H2|P)\//);
    });
    expect(Array.from(pdf.objects.values()).find((body) => body.includes('/Type /StructTreeRoot'))).toContain(`/ParentTreeNextKey ${pdf.pages.length}`);
  });

  it('ties each link annotation to its Link element both ways', async () => {
    const { pdf } = await write([p(t('see '), t('this page', 'https://example.com'))]);
    const [link] = find(tree(pdf), 'Link');
    expect(link.objects).toHaveLength(1);
    const annot = pdf.objects.get(link.objects[0])!;
    expect(annot).toContain('/Subtype /Link');
    expect(annot).toContain('/StructParent 1');
    const parentTree = Array.from(pdf.objects.values()).find((body) => body.startsWith('<</Nums ['))!;
    expect(parentTree).toContain(` 1 ${link.id} 0 R`);
  });

  it('gives tables their rows and cells, with scope and span attributes, and keeps empty cells', async () => {
    const cell = (text: string, extra = {}) => ({ children: text ? [p(t(text))] : [], ...extra });
    const { pdf } = await write([
      { type: 'table', rows: [{ cells: [cell('h1', { header: true }), cell('h2', { header: true })] }, { cells: [cell('', { rowspan: 2 }), cell('b')] }, { cells: [cell('c')] }, { cells: [cell('wide', { colspan: 2 })] }] },
    ]);
    const table = find(tree(pdf), 'Table')[0];
    expect(shape(table)).toEqual({ Table: [{ TR: [{ TH: ['P'] }, { TH: ['P'] }] }, { TR: ['TD', { TD: ['P'] }] }, { TR: [{ TD: ['P'] }] }, { TR: [{ TD: ['P'] }] }] });
    const [th] = find(table, 'TH');
    expect(th.body).toContain('/A <</O /Table/Scope /Column>>');
    const tds = find(table, 'TD');
    expect(tds[0].body).toContain('/A <</O /Table/RowSpan 2>>');
    expect(tds[3].body).toContain('/A <</O /Table/ColSpan 2>>');
  });

  it('describes list numbering and gives bullets and checkboxes their text', async () => {
    const item = (text: string, checked?: boolean) => ({ children: [p(t(text))], ...(checked === undefined ? {} : { checked }) });
    const { pdf } = await write([
      { type: 'list', ordered: false, items: [{ children: [p(t('a')), { type: 'list', ordered: false, items: [item('b')] }] }] },
      { type: 'list', ordered: true, items: [item('one')] },
      { type: 'list', ordered: false, items: [item('done', true)] },
    ]);
    const lists = find(tree(pdf), 'L').map((node) => /\/ListNumbering \/(\w+)/.exec(node.body)![1]);
    expect(lists).toEqual(['Disc', 'Circle', 'Decimal', 'None']);
    const labels = find(tree(pdf), 'Lbl').map((node) => /\/ActualText (<[0-9A-F]+>|\([^)]*\))/.exec(node.body)?.[1]);
    expect(labels).toEqual(['<FEFF2022>', '<FEFF2022>', undefined, '<FEFF2611>']);
  });
});

describe('links inside the document', () => {
  const annotations = (pdf: ParsedPdf) => Array.from(pdf.objects.values()).filter((body) => body.includes('/Subtype /Link'));

  it('go to the heading whose anchor matches, on its page', async () => {
    const filler = Array.from({ length: 60 }, (_, index) => p(t(`line ${index}`)));
    const { pdf, warnings } = await write([
      p(t('Go to '), t('setup', '#getting-started'), t(', '), t('setup again', '#Getting%20Started'), t(', '), t('second', '#notes-1'), t(', '), t('café', '#caf%C3%A9')),
      ...filler,
      h(2, 'Getting started!'),
      h(2, 'Notes'),
      h(2, 'Notes'),
      h(3, 'Café'),
    ]);
    expect(warnings).toEqual([]);
    const gotos = annotations(pdf).map((body) => /\/D \[(\d+) 0 R \/XYZ 72 ([\d.]+) null\]/.exec(body)!);
    expect(gotos).toHaveLength(4);
    // All four land on the last page, top-down in heading order, the duplicate "Notes" on the second one.
    expect(pdf.pages.length).toBeGreaterThan(1);
    const last = Array.from(pdf.objects.entries()).find(([, body]) => body === pdf.pages[pdf.pages.length - 1].dict)![0];
    for (const goto of gotos) expect(Number(goto[1])).toBe(last);
    const ys = gotos.map((goto) => Number(goto[2]));
    expect(ys[0]).toBe(ys[1]);
    expect(ys[2]).toBeLessThan(ys[0]);
    expect(ys[3]).toBeLessThan(ys[2]);
  });

  it('are left unclickable, with a warning, when no heading matches', async () => {
    const { pdf, warnings } = await write([p(t('nowhere', '#missing')), h(2, 'Present')]);
    expect(annotations(pdf)).toEqual([]);
    expect(warnings).toEqual(['Links to places that are not headings or paragraphs in the document are not clickable']);
  });
});

describe('bookmarks', () => {
  it('nest headings by level, each going to its heading', async () => {
    const { pdf } = await write([h(1, 'Report'), h(2, 'One'), h(4, 'Deep'), h(2, 'Two'), h(1, 'Appendix')]);
    const outline = Array.from(pdf.objects.values()).find((body) => body.includes('/Type /Outlines'))!;
    expect(outline).toContain('/Count 5');
    const items = Array.from(pdf.objects.entries()).filter(([, body]) => body.startsWith('<</Title ') && body.includes('/Parent '));
    const byId = new Map(items);
    const title = (body: string) => /\/Title \(([^)]*)\)/.exec(body)![1];
    const children = (body: string): unknown[] => {
      const first = ref(body, 'First');
      const out: unknown[] = [];
      for (let id = first; id; id = ref(byId.get(id)!, 'Next')) {
        const kid = byId.get(id)!;
        out.push(ref(kid, 'First') ? { [title(kid)]: children(kid) } : title(kid));
      }
      return out;
    };
    // A skipped level (H2 to H4) nests under the heading before it.
    expect(children(outline)).toEqual([{ Report: [{ One: ['Deep'] }, 'Two'] }, 'Appendix']);
    for (const [, body] of items) expect(body).toMatch(/\/Dest \[\d+ 0 R \/XYZ 72 [\d.]+ null\]/);
  });

  it('can be turned off', async () => {
    const { pdf } = await write([h(1, 'Report')], { bookmarks: false });
    expect(pdf.text).not.toContain('/Outlines');
  });
});

describe('headers and footers', () => {
  const blocks = Array.from({ length: 80 }, (_, index) => p(t(`line ${index}`)));

  it('write text in the margins of every page, with page numbers, as pagination artifacts', async () => {
    const { pdf } = await write(blocks, { header: 'Quarterly report', footer: { left: 'Confidential', right: 'Page {page} of {pages}' } });
    const count = pdf.pages.length;
    expect(count).toBeGreaterThan(1);
    pdf.pages.forEach((page, index) => {
      expect(page.content).toContain('/Artifact <</Type /Pagination/Subtype /Header>> BDC');
      const lines = page.text.split('\n');
      expect(lines).toContain('Quarterly report');
      expect(lines).toContain('Confidential');
      expect(lines).toContain(`Page ${index + 1} of ${count}`);
      expect(page.content).toContain('/Artifact <</Type /Pagination/Subtype /Footer>> BDC');
    });
    // Header above the content, footer below it.
    const y = (page: string, text: string) => Number(new RegExp(`1 0 0 1 [\\d.]+ ([\\d.]+) Tm <${Buffer.from(text).toString('hex')}> Tj`).exec(page)![1]);
    const content = pdf.pages[0].content;
    expect(y(content, 'Quarterly report')).toBeGreaterThan(720);
    expect(y(content, 'Confidential')).toBeLessThan(72);
    expect(y(content, 'Confidential')).toBeGreaterThan(20);
    expect(xOf(content, 'Confidential')).toBe(72);
    expect(xOf(content, `Page 1 of ${count}`)).toBeGreaterThan(400);
  });

  it('take functions, a page-number shorthand, and cut text too long for one line', async () => {
    const numbered = await write(blocks, { pageNumbers: true, header: ({ number }) => (number === 1 ? 'First' : 'Later '.repeat(40)) });
    expect(numbered.pdf.pages[0].text.split('\n')).toContain(`Page 1 of ${numbered.pdf.pages.length}`);
    expect(numbered.pdf.pages[0].text.split('\n')).toContain('First');
    const long = numbered.pdf.pages[1].text.split('\n').find((line) => line.startsWith('Later'))!;
    expect(long.length).toBeLessThan(240);
  });
});

function xOf(content: string, text: string): number {
  return Number(new RegExp(`1 0 0 1 ([\\d.]+) [\\d.]+ Tm <${Buffer.from(text).toString('hex')}> Tj`).exec(content)![1]);
}

describe('PDF/UA', () => {
  it('is declared only with embedded fonts, a title and alt text for every image', async () => {
    const titled = [h(1, 'Report'), p(t('Body'))];
    expect((await write(titled)).pdfua).toBe(false);
    const ok = await write(titled, embedded);
    expect(ok.pdfua).toBe(true);
    expect(ok.warnings).toEqual([]);
    expect(ok.pdf.text).toContain('<pdfuaid:part>1</pdfuaid:part>');
    expect((await write([p(t('No heading'))], embedded)).pdfua).toBe(false);
    expect((await write([p(t('No heading'))], { ...embedded, title: 'Given' })).pdfua).toBe(true);

    const noAlt = await write([...titled, { type: 'image', src: 'a.png' }], { ...embedded, loadImage: async () => png });
    expect(noAlt.pdfua).toBe(false);
    expect(noAlt.warnings).toEqual(['Images without alt text cannot be described by screen readers; give every image alt text']);
    expect(noAlt.pdf.text).not.toContain('pdfuaid');
  });

  it('writes XMP metadata with the title, author, language and date, escaped', async () => {
    const { pdf } = await write([h(1, 'R&D <2026> "plans"')], { author: 'Zoë', lang: 'fr-FR', date: new Date(Date.UTC(2026, 0, 2, 3, 4, 5)) });
    const xmp = Array.from(pdf.streams.values()).find((data) => data.includes('<x:xmpmeta'))!;
    const text = Buffer.from(xmp, 'latin1').toString('utf8');
    expect(text).toContain('<dc:title><rdf:Alt><rdf:li xml:lang="x-default">R&amp;D &lt;2026&gt; &quot;plans&quot;</rdf:li></rdf:Alt></dc:title>');
    expect(text).toContain('<dc:creator><rdf:Seq><rdf:li>Zoë</rdf:li></rdf:Seq></dc:creator>');
    expect(text).toContain('<rdf:li>fr-FR</rdf:li>');
    expect(text).toContain('<xmp:CreateDate>2026-01-02T03:04:05.000Z</xmp:CreateDate>');
    expect(pdf.text).toContain('/Type /Metadata/Subtype /XML');
  });
});
