import type { Block, Doc, Inline } from '../ast.js';
import { FontSet } from '../fonts.js';
import { writePdf } from '../index.js';
import type { FlowItem, LineBox } from '../layout.js';
import { md5 } from '../md5.js';
import { paginate } from '../paginate.js';
import { serialize, name, num } from '../serialize.js';
import { StructElem } from '../structure.js';
import { breakLines, inlineItems, pushText, type RunStyle } from '../text.js';
import { parsePdf } from './parse.js';

const doc = (...children: Block[]): Doc => ({ type: 'doc', children });
const p = (...children: Inline[]): Block => ({ type: 'paragraph', children });
const t = (text: string, marks?: Array<'bold' | 'italic' | 'code' | 'underline' | 'strike' | 'subscript' | 'superscript' | 'highlight'>, href?: string): Inline => ({
  type: 'text',
  text,
  ...(marks ? { marks } : {}),
  ...(href ? { link: { href } } : {}),
});
const h = (level: 1 | 2 | 3, text: string): Block => ({ type: 'heading', level, children: [t(text)] });

const LOREM = 'The quick brown fox jumps over the lazy dog and keeps running across the field until the evening comes. ';

describe('file structure', () => {
  it('writes a valid header, cross-reference table and trailer', async () => {
    const { data } = await writePdf(doc(h(1, 'Title'), p(t('Hello'))), { compress: false });
    const text = Buffer.from(data).toString('latin1');
    expect(text.startsWith('%PDF-1.7\n')).toBe(true);
    expect(text.endsWith('%%EOF\n')).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const [, count] = /^xref\n0 (\d+)\n/.exec(text.slice(startxref))!;
    const entries = text.slice(startxref).split('\r\n').slice(1, Number(count));
    entries.forEach((entry, index) => {
      const offset = Number(entry.slice(0, 10));
      expect(text.slice(offset).startsWith(`${index + 1} 0 obj\n`)).toBe(true);
    });
    expect(text).toMatch(/\/Size \d+\/Root 1 0 R\/Info \d+ 0 R\/ID \[<[0-9a-f]{32}> <[0-9a-f]{32}>\]/);
  });

  it('gives the same bytes for the same document, unless a date is passed', async () => {
    const input = doc(h(1, 'Report'), p(t(LOREM.repeat(20))));
    const a = await writePdf(input);
    const b = await writePdf(input);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    const dated = parsePdf((await writePdf(input, { date: new Date(Date.UTC(2026, 10, 27, 9, 5, 0)) })).data);
    expect(dated.text).toContain('/CreationDate (D:20261127090500Z)');
  });

  it('packs the other objects into object streams, found through a cross-reference stream', async () => {
    const input = doc(...Array.from({ length: 250 }, (_, index) => p(t(`Paragraph ${index}`))));
    const packed = await writePdf(input);
    const plain = await writePdf(input, { compress: false });
    const text = Buffer.from(packed.data).toString('latin1');
    const { streams, objects } = parsePdf(packed.data);
    expect(text.match(/\/Type \/ObjStm/g)!.length).toBeGreaterThan(1);
    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    const id = Number(/^(\d+) 0 obj\n<<\/Type \/XRef/.exec(text.slice(start))![1]);
    const table = Buffer.from(streams.get(id)!, 'latin1');
    const size = Number(/\/Size (\d+)/.exec(objects.get(id)!)![1]);
    expect(table.length).toBe(size * 7);
    let inside = 0;
    for (let object = 1; object < size; object += 1) {
      const [type, value, place] = [table[object * 7], table.readUInt32BE(object * 7 + 1), table.readUInt16BE(object * 7 + 5)];
      if (type === 1) expect(text.slice(value).startsWith(`${object} 0 obj\n`)).toBe(true);
      else {
        inside += 1;
        expect(type).toBe(2);
        expect(streams.get(value)!.split(' ')[place * 2]).toBe(String(object));
      }
    }
    expect(inside).toBeGreaterThan(150);
    // The same objects as in the readable file.
    for (const [object, body] of parsePdf(plain.data).objects) if (!body.includes('\nstream\n')) expect(objects.get(object)).toBe(body);
    expect(packed.data.length).toBeLessThan(plain.data.length / 4);
  });

  it('compresses page content unless told not to', async () => {
    const input = doc(p(t(LOREM.repeat(10))));
    const packed = await writePdf(input);
    const plain = await writePdf(input, { compress: false });
    expect(Buffer.from(packed.data).toString('latin1')).toContain('/Filter /FlateDecode');
    expect(Buffer.from(plain.data).toString('latin1')).not.toContain('/FlateDecode');
    expect(packed.data.length).toBeLessThan(plain.data.length);
    expect(parsePdf(packed.data).pages[0].text).toBe(parsePdf(plain.data).pages[0].text);
  });

  it('compresses with its own compressor when the bytes have to be the same everywhere', async () => {
    const pixels = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 20"><filter id="f"><feTurbulence baseFrequency=".1"/></filter><rect width="60" height="20" filter="url(#f)"/></svg>').toString('base64');
    const input = doc(h(1, 'Title'), p(t(LOREM.repeat(10))), p({ type: 'image', alt: 'Noise', src: `data:image/svg+xml;base64,${pixels}` }));
    const plain = await writePdf(input, { compress: false });
    const usual = await writePdf(input);
    // Not one part goes through the compressor of the browser.
    vi.stubGlobal('CompressionStream', class { constructor() { throw new Error('not this one'); } });
    try {
      let pauses = 0;
      const stable = await writePdf(input, { compress: 'stable', pause: () => void (pauses += 1) });
      expect(pauses).toBeGreaterThan(0);
      expect(Buffer.from(stable.data).equals(Buffer.from((await writePdf(input, { compress: 'stable' })).data))).toBe(true);
      expect(Buffer.from(stable.data).toString('latin1')).toContain('/Type /ObjStm');
      expect(stable.data.length).toBeLessThan(plain.data.length);
      expect(stable.data.length).toBeLessThan(usual.data.length * 1.02);
      expect(parsePdf(stable.data).pages[0].text).toBe(parsePdf(plain.data).pages[0].text);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('writes uncompressed streams where CompressionStream is missing', async () => {
    const original = globalThis.CompressionStream;
    // @ts-expect-error simulating an old browser
    delete globalThis.CompressionStream;
    try {
      const { data } = await writePdf(doc(p(t('Hello'))));
      expect(Buffer.from(data).toString('latin1')).not.toContain('/FlateDecode');
      expect(parsePdf(data).pages[0].text).toBe('Hello');
    } finally {
      globalThis.CompressionStream = original;
    }
  });

  it('writes one blank page for an empty document', async () => {
    const result = await writePdf(doc());
    expect(result.pageCount).toBe(1);
    expect(parsePdf(result.data).pages).toHaveLength(1);
  });

  it('uses the page size and margins', async () => {
    const a4 = parsePdf((await writePdf(doc(p(t('x'))), { page: 'a4' })).data);
    expect(a4.pages[0].dict).toContain('/MediaBox [0 0 595.28 841.89]');
    const custom = parsePdf((await writePdf(doc(p(t('x'))), { page: { width: 400, height: 300 }, margin: { left: 20, top: 30 } })).data);
    expect(custom.pages[0].dict).toContain('/MediaBox [0 0 400 300]');
    // First baseline: 30pt margin, plus half-leading and ascent of 11pt Helvetica (10.24pt), from the bottom of 300pt.
    expect(custom.pages[0].content).toMatch(/1 0 0 1 20 259\.76\d* Tm/);
  });

  it('rejects sizes that leave no room', async () => {
    await expect(writePdf(doc(), { page: { width: 100, height: 100 } })).rejects.toThrow(/margins/);
    await expect(writePdf(doc(), { page: { width: -1, height: 100 } })).rejects.toThrow(/positive/);
    await expect(writePdf(doc(), { fontSize: 0 })).rejects.toThrow(/fontSize/);
  });
});

describe('document information', () => {
  it('takes the title from the first heading and shows it in the title bar', async () => {
    const { text } = parsePdf((await writePdf(doc(p(t('intro')), h(2, 'Quarterly  report'), h(1, 'Later')))).data);
    expect(text).toContain('/Title (Quarterly report)');
    expect(text).toContain('/ViewerPreferences <</DisplayDocTitle true>>');
    expect(text).toContain('/Lang (en-US)');
    expect(text).toContain('/Producer (@editora/pdf)');
  });

  it('writes other text as UTF-16 and keeps the options', async () => {
    const { text } = parsePdf((await writePdf(doc(), { title: 'Café ₹', author: 'A (B)', keywords: ['one', 'two'], lang: 'hi-IN' })).data);
    expect(text).toContain('/Title <FEFF00430061006600E9002020B9>');
    expect(text).toContain('/Author (A \\(B\\))');
    expect(text).toContain('/Keywords (one, two)');
    expect(text).toContain('/Lang (hi-IN)');
  });
});

describe('text', () => {
  it('shows the text in reading order with the fonts its marks ask for', async () => {
    const { data, warnings } = await writePdf(
      doc(h(1, 'Heading'), p(t('plain '), t('bold', ['bold']), t(' '), t('italic', ['italic']), t(' '), t('both', ['bold', 'italic']), t(' '), t('code', ['code']))),
    );
    expect(warnings).toEqual([]);
    const pdf = parsePdf(data);
    // Inline code is its own element, so its text is a separate text object.
    expect(pdf.pages[0].text.split('\n')).toEqual(['Heading', 'plain bold italic both ', 'code']);
    for (const font of ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique', 'Courier']) {
      expect(pdf.text).toContain(`/BaseFont /${font}/Encoding /WinAnsiEncoding`);
    }
  });

  it('uses Times or Courier for the body when asked', async () => {
    const pdf = parsePdf((await writePdf(doc(p(t('a'), t('b', ['bold']))), { font: 'Times' })).data);
    expect(pdf.text).toContain('/BaseFont /Times-Roman');
    expect(pdf.text).toContain('/BaseFont /Times-Bold');
    expect(pdf.text).not.toContain('/BaseFont /Helvetica');
  });

  it('encodes Western European text and typographic punctuation, and replaces the rest', async () => {
    const { data, warnings } = await writePdf(doc(p(t('Café “naïve” – €5 … ₹10 你好 ₹'))));
    expect(parsePdf(data).pages[0].text).toBe('Café “naïve” – €5 … ?10 ?? ?');
    expect(warnings).toEqual(['Characters the standard PDF fonts cannot show were replaced by "?" (pass a font that has them in fonts.fallback, or fonts.load): ₹ 你 好']);
  });

  it('shows close equivalents for spaces and dashes the fonts lack, and drops invisible characters', async () => {
    const { data, warnings } = await writePdf(doc(p(t('a\u2009b \u2212 c\u200bd\ufeff e\u00a0f'))));
    // The no-break space is in WinAnsiEncoding, so it stays one.
    expect(parsePdf(data).pages[0].text).toBe('a b - cd e\u00a0f');
    expect(warnings).toEqual([]);
  });

  it('wraps long paragraphs inside the margins', async () => {
    const pdf = parsePdf((await writePdf(doc(p(t(LOREM.repeat(8)))), { compress: false })).data);
    const lines = pdf.pages[0].text.split('\n');
    expect(lines.length).toBeGreaterThan(8);
    expect(lines.join(' ').replace(/\s+/g, ' ').trim()).toBe(LOREM.repeat(8).trim());
    const xs = Array.from(pdf.pages[0].content.matchAll(/1 0 0 1 ([\d.]+) [\d.]+ Tm/g), (match) => Number(match[1]));
    expect(new Set(xs)).toEqual(new Set([72]));
  });

  it('marks every piece of text with an MCID, numbered from 0 on each page, and decorations as artifacts', async () => {
    const blocks: Block[] = [h(1, 'Title')];
    for (let index = 0; index < 60; index += 1) blocks.push(p(t(`${index} `), t('under', ['underline']), t(' '), t('mark', ['highlight'])));
    const pdf = parsePdf((await writePdf(doc(...blocks), { compress: false })).data);
    expect(pdf.pages.length).toBeGreaterThan(1);
    for (const page of pdf.pages) {
      let depth = 0;
      const mcids: number[] = [];
      for (const token of page.content.split('\n')) {
        if (/ BDC$| BMC$/.test(token)) depth += 1;
        if (token === 'EMC') depth -= 1;
        const mcid = /<<\/MCID (\d+)>> BDC$/.exec(token);
        if (mcid) mcids.push(Number(mcid[1]));
        if (token.endsWith(' Tj')) expect(depth).toBeGreaterThan(0);
        expect(depth).toBeGreaterThanOrEqual(0);
      }
      expect(depth).toBe(0);
      expect(mcids).toEqual(mcids.map((_, index) => index));
    }
    expect(pdf.pages[0].content).toMatch(/\/H1 <<\/MCID 0>> BDC/);
    expect(pdf.pages[0].content).toMatch(/\/P <<\/MCID 1>> BDC/);
    expect(pdf.pages[0].content).toContain('/Artifact BMC');
  });
});

describe('blocks', () => {
  it('draws lists with bullets, numbers from the start value, and checkboxes', async () => {
    const item = (text: string, checked?: boolean) => ({ children: [p(t(text))], ...(checked === undefined ? {} : { checked }) });
    const pdf = parsePdf(
      (
        await writePdf(
          doc(
            { type: 'list', ordered: false, items: [item('one'), { children: [p(t('two')), { type: 'list', ordered: false, items: [item('nested')] }] }] },
            { type: 'list', ordered: true, start: 9, items: [item('nine'), item('ten')] },
            { type: 'list', ordered: false, items: [item('done', true), item('todo', false)] },
          ),
          { compress: false },
        )
      ).data,
    );
    expect(pdf.pages[0].text.split('\n')).toEqual(['one', 'two', 'nested', '9.', 'nine', '10.', 'ten', 'done', 'todo']);
    const content = pdf.pages[0].content;
    expect(content.match(/\/Lbl <<\/MCID \d+\/ActualText <FEFF2022>>> BDC/g)).toHaveLength(3);
    expect(content).toMatch(/\/Lbl <<\/MCID \d+\/ActualText <FEFF2611>>> BDC/);
    expect(content).toMatch(/\/Lbl <<\/MCID \d+\/ActualText <FEFF2610>>> BDC/);
    // Nested items are indented further than their parents.
    const x = (word: string) => {
      const hex = Buffer.from(word, 'latin1').toString('hex');
      return Number(new RegExp(`1 0 0 1 ([\\d.]+) [\\d.]+ Tm <${hex}> Tj`).exec(content)![1]);
    };
    expect(x('nested')).toBeGreaterThan(x('two'));
    expect(x('two')).toBeGreaterThan(72);
    expect(x('9.')).toBeLessThan(x('nine'));
    expect(x('10.')).toBeLessThan(x('9.'));
  });

  it('keeps code indentation and wraps long code lines', async () => {
    const code = 'if (a) {\n\treturn b;\n}\n' + 'x'.repeat(200);
    const pdf = parsePdf((await writePdf(doc({ type: 'code', text: code, language: 'js' }), { compress: false })).data);
    const lines = pdf.pages[0].text.split('\n');
    expect(lines.slice(0, 3)).toEqual(['if (a) {', '    return b;', '}']);
    expect(lines.slice(3).join('')).toBe('x'.repeat(200));
    expect(lines.length).toBeGreaterThan(4);
    expect(pdf.pages[0].content).toMatch(/\/Code <<\/MCID \d+>> BDC/);
    expect(pdf.text).toContain('/BaseFont /Courier');
  });

  it('draws quotes, rules and highlights as artifacts around tagged text', async () => {
    const pdf = parsePdf(
      (await writePdf(doc({ type: 'blockquote', children: [p(t('quoted'))] }, { type: 'rule' }, p(t('after'))), { compress: false })).data,
    );
    expect(pdf.pages[0].text.split('\n')).toEqual(['quoted', 'after']);
    expect(pdf.pages[0].content.match(/\/Artifact BMC\n[^\n]* re f\nEMC/g)!.length).toBeGreaterThanOrEqual(2);
  });

  it('writes the alt text of images that cannot be loaded, with a warning', async () => {
    const { data, warnings } = await writePdf(doc({ type: 'image', src: 'missing.png', alt: 'A chart' }, p(t('x '), { type: 'image', src: 'b.png' })));
    expect(parsePdf(data).pages[0].text.split('\n')).toEqual(['[A chart]', 'x']);
    expect(warnings).toEqual(['Images that could not be loaded were written as their alt text (2 times)']);
  });
});

describe('links', () => {
  const linked = (href: string) => doc(p(t('see '), t('this', undefined, href), t(' page')));
  const annots = (data: Uint8Array) => Array.from(parsePdf(data).objects.values()).filter((body) => body.includes('/Subtype /Link'));

  it('makes absolute links clickable over their text', async () => {
    const { data, warnings } = await writePdf(linked('https://example.com/a b'));
    expect(warnings).toEqual([]);
    const [annot] = annots(data);
    expect(annot).toContain('/A <</S /URI/URI (https://example.com/a%20b)>>');
    expect(annot).toContain('/F 4');
    const [left, , right] = /\/Rect \[([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+)\]/.exec(annot)!.slice(1).map(Number);
    expect(left).toBeGreaterThan(72);
    expect(right - left).toBeGreaterThan(10);
    expect(right - left).toBeLessThan(30);
    expect(parsePdf(data).pages[0].content).toMatch(/\/Link <<\/MCID \d+>> BDC/);
  });

  it('resolves relative links against baseUrl, and otherwise warns', async () => {
    const resolved = await writePdf(linked('/pricing'), { baseUrl: 'https://example.com/docs/' });
    expect(annots(resolved.data)[0]).toContain('(https://example.com/pricing)');
    const plain = await writePdf(linked('/pricing'));
    expect(annots(plain.data)).toEqual([]);
    expect(plain.warnings).toEqual(['Relative links are not clickable in a PDF; pass baseUrl to resolve them']);
    const anchor = await writePdf(linked('#intro'));
    expect(anchor.warnings).toEqual(['Links to places that are not headings or paragraphs in the document are not clickable']);
  });

  it('never makes script or data URLs clickable', async () => {
    for (const href of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x']) {
      const { data } = await writePdf(linked(href), { baseUrl: 'https://example.com/' });
      expect(annots(data)).toEqual([]);
      expect(Buffer.from(data).toString('latin1')).not.toMatch(/script:|data:/i);
    }
  });

  it('joins a link that changes style into one area per line', async () => {
    const { data } = await writePdf(doc(p(t('a', ['bold'], 'https://x.org'), t('b', undefined, 'https://x.org'))));
    expect(annots(data)).toHaveLength(1);
  });
});

describe('page breaks and pagination', () => {
  it('starts a new page at a page break, without blank pages at the ends or for two in a row', async () => {
    const result = await writePdf(doc({ type: 'pageBreak' }, p(t('one')), { type: 'pageBreak' }, { type: 'pageBreak' }, p(t('two')), { type: 'pageBreak' }));
    expect(result.pageCount).toBe(2);
    expect(parsePdf(result.data).pages.map((page) => page.text)).toEqual(['one', 'two']);
  });

  it('flows long documents onto more pages and keeps headings with what follows', async () => {
    const blocks: Block[] = [];
    for (let index = 0; index < 30; index += 1) blocks.push(h(2, `Section ${index}`), p(t(LOREM.repeat(3))));
    const pdf = parsePdf((await writePdf(doc(...blocks))).data);
    expect(pdf.pages.length).toBeGreaterThan(3);
    for (const page of pdf.pages) expect(page.text.split('\n').pop()).not.toMatch(/^Section/);
  });
});

describe('line breaking', () => {
  const fonts = new FontSet();
  const owner = new StructElem('P', null);
  const style: RunStyle = { font: {}, size: 10, rise: 0, lineSize: 10, color: [0, 0, 0], owner };
  const env = { fonts, resolveLink: () => undefined, image: () => undefined, onMissingImage: () => undefined };
  const lines = (inlines: Inline[], width: number) =>
    breakLines(inlineItems(inlines, { size: 10, color: [0, 0, 0], owner }, env), width, fonts).map((line) =>
      line.fragments.map((fragment) => fragment.parts.map((part) => part.text).join('')).join(''),
    );

  it('breaks between words and drops the space at the break', () => {
    expect(lines([t('aaa bbb ccc')], 40)).toEqual(['aaa bbb', 'ccc']);
  });

  it('collapses runs of whitespace, also across marks', () => {
    expect(lines([t('a  \n b '), t(' c', ['bold'])], 500)).toEqual(['a b c']);
  });

  it('breaks after a hyphen between letters, and at soft hyphens with a hyphen shown', () => {
    expect(lines([t('well-known')], 30)).toEqual(['well-', 'known']);
    expect(lines([t('-5 -5')], 12)).toEqual(['-5', '-5']);
    expect(lines([t('extra\u00adordinary')], 40)).toEqual(['extra-', 'ordinary']);
    expect(lines([t('extra\u00adordinary')], 500)).toEqual(['extraordinary']);
  });

  it('breaks between CJK characters, but not before closing or after opening punctuation', () => {
    // The standard fonts show these as "?", so widths are counted in "?" characters.
    const fonts2 = new FontSet();
    const one = fonts2.segments('?', {})[0].face.width('?') / 100;
    const out = lines([t('\u4e00\u4e8c\u3002\u300c\u4e09\u300d\u56db')], one * 3.5);
    // 一二。 | 「三」 | 四: 。 and 」 stay on the line before them, 「 with the character after it.
    expect(out).toEqual(['???', '???', '?']);
    // Latin punctuation after CJK text is not moved to the next line either.
    expect(lines([t('\u4e00\u4e8c.')], one * 2.2)).toEqual(['?', '?.']);
  });

  it('cuts words longer than the line between characters', () => {
    const out = lines([t('x'.repeat(50))], 50);
    expect(out.join('')).toBe('x'.repeat(50));
    expect(out.length).toBeGreaterThan(2);
    // A line narrower than one character still makes progress.
    expect(lines([t('abc')], 1)).toEqual(['a', 'b', 'c']);
  });

  it('keeps forced line breaks, but not one at the very end', () => {
    expect(lines([t('a'), { type: 'break' }, t('b'), { type: 'break' }], 500)).toEqual(['a', 'b']);
    expect(lines([t('a'), { type: 'break' }, { type: 'break' }, t('b')], 500)).toEqual(['a', '', 'b']);
  });

  it('keeps leading spaces in code, except where a long line wraps', () => {
    const items: Parameters<typeof pushText>[0] = [];
    pushText(items, '  a b\n    c', style, fonts, true);
    const out = breakLines(items, 500, fonts, true).map((line) => line.fragments.map((fragment) => fragment.parts.map((part) => part.text).join('')).join(''));
    expect(out).toEqual(['  a b', '    c']);
    const wrapped: Parameters<typeof pushText>[0] = [];
    pushText(wrapped, 'aaaa bbbb', style, fonts, true);
    expect(breakLines(wrapped, 30, fonts, true).map((line) => line.fragments[0].parts[0].text)).toEqual(['aaaa', 'bbbb']);
  });
});

describe('pagination', () => {
  const line = (id: string, keepWithNext = false, height = 10): LineBox & { id: string } => ({
    kind: 'line', id, height, baseline: 8, keepWithNext, frames: [], draw: () => undefined,
  });
  const ids = (pages: ReturnType<typeof paginate>) => pages.map((page) => page.map((placed) => (placed.line as LineBox & { id: string }).id).join(','));

  it('collapses gaps to the largest and drops them at the top of a page', () => {
    const flow: FlowItem[] = [line('a'), { kind: 'gap', size: 5 }, { kind: 'gap', size: 8 }, line('b'), { kind: 'gap', size: 20 }, line('c')];
    const pages = paginate(flow, 30);
    expect(ids(pages)).toEqual(['a,b', 'c']);
    expect(pages[0][1].top).toBe(18);
    expect(pages[1][0].top).toBe(0);
  });

  it('moves lines that must stay together to the next page', () => {
    const flow: FlowItem[] = [line('a'), line('b'), line('heading', true), line('first', true), line('second')];
    expect(ids(paginate(flow, 40))).toEqual(['a,b', 'heading,first,second']);
  });

  it('breaks anyway when everything on the page is kept together', () => {
    const flow: FlowItem[] = [line('a', true), line('b', true), line('c', true), line('d')];
    expect(ids(paginate(flow, 25))).toEqual(['a,b', 'c,d']);
  });

  it('places a line taller than the page on its own page', () => {
    expect(ids(paginate([line('a'), line('tall', false, 100), line('b')], 50))).toEqual(['a', 'tall', 'b']);
  });
});

describe('serialization', () => {
  it('writes numbers without exponents or negative zero', () => {
    expect([num(1), num(0.1 + 0.2), num(-0.0001), num(1e-7), num(123456.7891), num(NaN)]).toEqual(['1', '0.3', '0', '0', '123456.789', '0']);
  });

  it('escapes names and strings', () => {
    expect(serialize(name('A B#(x)'))).toBe('/A#20B#23#28x#29');
    expect(serialize('a(b)\\c')).toBe('(a\\(b\\)\\\\c)');
    expect(serialize({ A: 1, B: undefined, C: [true, null] })).toBe('<</A 1/C [true null]>>');
  });

  it('computes MD5 like RFC 1321', () => {
    const hex = (input: string) => Array.from(md5(input), (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join('');
    expect(hex('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(hex('The quick brown fox jumps over the lazy dog')).toBe('9e107d9d372bb6826bd81d3542a419d6');
    expect(hex('a'.repeat(1000))).toBe('cabe45dcc9ae5b66ba86600cca6b8ba8');
  });
});

it('pauses between blocks, writes the same file, and stops when told to', async () => {
  const doc: Doc = { type: 'doc', children: Array.from({ length: 40 }, (_, index) => ({ type: 'paragraph', children: [{ type: 'text', text: `Line ${index}` }] })) };
  const date = new Date(0);
  let calls = 0;
  const paused = await writePdf(doc, { date, pause: async () => void (calls += 1) });
  expect(calls).toBeGreaterThanOrEqual(40);
  expect(paused.data).toEqual((await writePdf(doc, { date })).data);
  await expect(writePdf(doc, { pause: () => { throw new Error('stopped'); } })).rejects.toThrow('stopped');
});
