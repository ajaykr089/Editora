import type { Block, Doc, Inline, ListItemNode, TableCellNode } from '../ast.js';
import { readDocx, writeDocx, type ReadOptions, type WriteOptions } from '../index.js';
import { fromUtf8, unzip, utf8, zip } from '../zip.js';

const PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAEElEQVR4nGP4z8DAwMDAAAAN/wH/mqKQ+wAAAABJRU5ErkJggg==';
const PNG = `data:image/png;base64,${PNG_BASE64}`;
const pngBytes = new Uint8Array(Buffer.from(PNG_BASE64, 'base64'));

const t = (text: string, extra: object = {}): Inline => ({ type: 'text', text, ...extra });
const para = (text: string, extra: object = {}): Block => ({ type: 'paragraph', children: [t(text)], ...extra }) as Block;
const item = (...children: Block[]): ListItemNode => ({ children });
const cell = (text: string, extra: object = {}): TableCellNode => ({ children: [para(text)], ...extra }) as TableCellNode;
const docOf = (...children: Block[]): Doc => ({ type: 'doc', children });

async function write(doc: Doc, options: WriteOptions = {}) {
  const { data, warnings } = await writeDocx(doc, { date: new Date(0), ...options });
  const files = await unzip(data);
  const part = (name: string) => fromUtf8(files.get(name) ?? new Uint8Array());
  return { data, warnings, files, part, xml: part('word/document.xml'), rels: part('word/_rels/document.xml.rels') };
}

async function roundTrip(...children: Block[]) {
  const { data, warnings } = await write(docOf(...children));
  const back = await readDocx(data);
  expect(back.doc.children).toEqual(children);
  expect([...warnings, ...back.warnings]).toEqual([]);
}

describe('text Word would call damaged', () => {
  it('leaves out characters XML does not allow', async () => {
    const { data } = await write(docOf(para('a\u0000b\u000bc\ufffed\uffffe\ud800f\udc00g 😀')));
    expect((await readDocx(data)).doc.children).toEqual([para('abcdefg 😀')]);
  });

  it('always writes link targets as valid URIs', async () => {
    const links = ['https://example.com/a b?q=ü&x=<1>', 'https://example.com/100%', 'https://example.com/a#b#c', 'mailto:a@example.com?subject=Hi there', 'https://example.com'];
    const { rels, warnings } = await write(docOf({ type: 'paragraph', children: links.map((href) => t('x', { link: { href } })) }));
    const targets = [...rels.matchAll(/Target="([^"]*)" TargetMode/g)].map((match) => match[1].replace(/&amp;/g, '&'));
    expect(targets).toHaveLength(links.length);
    for (const target of targets) expect(target).toMatch(/^(?:[\w\-.~:/?#@!$&'()*+,;=]|%[0-9a-f]{2})+$/i);
    expect(targets.at(-1)).toBe('https://example.com');
    expect(targets[2].split('#')).toHaveLength(2);
    expect(warnings).toEqual([]);
  });

  it('writes links that could run scripts, or that are broken, as plain text', async () => {
    const { rels, warnings, xml } = await write(docOf({ type: 'paragraph', children: ['javascript:alert(1)', ' java\nscript:alert(1)', 'http://['].map((href) => t('x', { link: { href } })) }));
    expect(rels).not.toMatch(/hyperlink/);
    expect(xml).not.toContain('w:hyperlink');
    expect(warnings).toEqual(['Links that could run scripts were written as plain text (2 times)', 'Links with an address that is not valid were written as plain text']);
  });

  it('makes relative links full with baseUrl', async () => {
    const doc = docOf({ type: 'paragraph', children: [t('Pricing', { link: { href: '/pricing' } })] });
    const full = await write(doc, { baseUrl: 'https://example.com/docs/' });
    expect(full.rels).toContain('Target="https://example.com/pricing"');
    expect(full.warnings).toEqual([]);
    expect((await write(doc)).warnings).toEqual([expect.stringContaining('pass baseUrl')]);
  });
});

describe('links inside the document', () => {
  it('finds headings by their text and paragraphs by id', async () => {
    const { data, xml, warnings } = await write(docOf(
      { type: 'paragraph', children: [t('Go', { link: { href: '#getting-started' } }), t(' and '), t('note', { link: { href: '#n1' } }), t(' and '), t('nowhere', { link: { href: '#missing' } })] },
      { type: 'heading', level: 2, children: [t('Getting started')] },
      para('Noted', { id: 'n1' }),
    ));
    const names = [...xml.matchAll(/w:bookmarkStart [^>]*w:name="([^"]+)"/g)].map((match) => match[1]);
    expect(names).toEqual(['getting-started', 'n1']);
    expect([...xml.matchAll(/w:anchor="([^"]+)"/g)].map((match) => match[1])).toEqual(names);
    expect(warnings).toEqual(['Links to places that are not in the document were written as plain text']);
    const back = (await readDocx(data)).doc.children;
    expect(back[1]).toMatchObject({ id: 'getting-started' });
    expect(back[2]).toMatchObject({ id: 'n1' });
  });

  it('keeps bookmark names within the 40 characters Word allows, and apart', async () => {
    const long = 'a-very-long-heading-that-goes-on-and-on-past-the-limit';
    const { xml } = await write(docOf({ type: 'paragraph', children: [t('1', { link: { href: `#${long}-1` } }), t('2', { link: { href: `#${long}-2` } })] }, para('A', { id: `${long}-1` }), para('B', { id: `${long}-2` })));
    const names = [...xml.matchAll(/w:bookmarkStart [^>]*w:name="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(names).size).toBe(2);
    for (const name of names) expect(name.length).toBeLessThanOrEqual(40);
  });
});

describe('formatting', () => {
  it('keeps colours, sizes, fonts and alignment both ways', () => roundTrip(
    { type: 'heading', level: 1, align: 'center', children: [t('Title')] },
    { type: 'paragraph', align: 'justify', children: [t('red', { style: { color: '#c00000', size: 14.5, font: 'Georgia' } }), t(' plain '), t('shaded', { style: { background: '#eeeeff' } })] },
    { type: 'paragraph', align: 'right', children: [t('Right')] },
  ));

  it('keeps cell colours, column widths and image sizes', () => roundTrip(
    { type: 'table', widths: [120, 300], rows: [{ cells: [cell('A', { header: true }), cell('B', { header: true })] }, { cells: [cell('1'), cell('2', { background: '#ddeeff' })] }] },
    { type: 'image', src: PNG, alt: 'Red', width: 200, height: 100, align: 'center', link: { href: 'https://example.com/' } },
  ));

  it('scales an image that is wider than the page, in proportion', async () => {
    const { xml } = await write(docOf({ type: 'image', src: PNG, alt: '', width: 4000, height: 2000 }));
    const [, cx, cy] = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(xml)!.map(Number);
    expect(cx).toBe(6.5 * 914400);
    expect(cx / cy).toBeCloseTo(2, 2);
  });

  it('reads structure only with formatting: false', async () => {
    const { data } = await write(docOf({ type: 'paragraph', align: 'center', children: [t('red', { style: { color: '#c00000', size: 20 } })] }));
    const { doc, warnings } = await readDocx(data, { formatting: false });
    expect(doc.children).toEqual([para('red')]);
    expect(warnings).toEqual(expect.arrayContaining(['Text colours were not kept', 'Font sizes were not kept', 'Paragraph alignment was not kept']));
  });

  it('marks right-to-left paragraphs so they start on the right', async () => {
    const { xml, data } = await write(docOf(para('مرحبا بالعالم (123)'), para('Hello')));
    expect(xml.match(/<w:bidi\/>/g)).toHaveLength(1);
    expect(xml).toContain('<w:rtl/>');
    expect((await readDocx(data)).doc.children).toEqual([para('مرحبا بالعالم (123)'), para('Hello')]);
  });
});

describe('lists', () => {
  it('keeps bullets and numbers apart when they are nested in each other, with their start numbers', () => roundTrip(
    { type: 'list', ordered: true, items: [
      item(para('One'), { type: 'list', ordered: false, items: [item(para('Bullet'), { type: 'list', ordered: true, start: 3, items: [item(para('Three'))] })] }),
      item(para('Two'), { type: 'list', ordered: true, start: 7, items: [item(para('Seven'))] }),
    ] },
  ));

  it('keeps code, tables and paragraphs inside a list item, and the numbering after them', () => roundTrip(
    { type: 'list', ordered: true, items: [
      item(para('Run this'), { type: 'code', text: 'npm test' }, para('Then look.')),
      item(para('Compare'), { type: 'table', rows: [{ cells: [cell('a'), cell('b')] }] }),
      item(para('Done')),
    ] },
  ));

  it('writes task lists as boxes that can be ticked in Word', async () => {
    const list: Block = { type: 'list', ordered: false, items: [{ checked: true, children: [para('Done')] }, { checked: false, children: [para('Todo')] }] };
    const { xml, data } = await write(docOf(list));
    expect(xml.match(/<w14:checkbox>/g)).toHaveLength(2);
    expect(xml).toContain('mc:Ignorable="w14"');
    expect((await readDocx(data)).doc.children).toEqual([list]);
  });
});

describe('tables', () => {
  it('only gives a header look to tables that have a header row', async () => {
    const plain = await write(docOf({ type: 'table', rows: [{ cells: [cell('a')] }] }));
    expect(plain.xml).not.toContain('w:tblHeader');
    expect((await readDocx(plain.data)).doc.children).toEqual([{ type: 'table', rows: [{ cells: [cell('a')] }] }]);
  });

  it('keeps two tables in a row as two tables', async () => {
    const table = (text: string): Block => ({ type: 'table', rows: [{ cells: [cell(text)] }] });
    expect((await readDocx((await write(docOf(table('a'), table('b')))).data)).doc.children).toEqual([table('a'), table('b')]);
  });

  it('writes nothing for an empty table, and at most 63 columns', async () => {
    expect((await write(docOf({ type: 'table', rows: [] }, para('x')))).xml).not.toContain('<w:tbl>');
    const { xml, warnings } = await write(docOf({ type: 'table', rows: [{ cells: Array.from({ length: 70 }, (_, index) => cell(String(index))) }] }));
    expect(xml.match(/<w:gridCol /g)).toHaveLength(63);
    expect(xml).toContain('69');
    expect(warnings).toEqual([expect.stringContaining('at most 63 columns')]);
  });
});

describe('page setup', () => {
  it('writes size, orientation, margins, header, footer and page numbers', async () => {
    const { xml, files, part } = await write(docOf(para('x')), { page: 'a4', orientation: 'landscape', margin: { top: 36, left: 50 }, header: { left: 'A & B', right: 'Draft' }, footer: 'Page {page} of {pages}', subject: 'S', keywords: ['k1', 'k2'] });
    expect(xml).toMatch(/<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"\/>/);
    expect(xml).toMatch(/<w:pgMar w:top="720" w:right="1440" w:bottom="1440" w:left="1000"/);
    const header = [...files.keys()].find((name) => /header/.test(name))!;
    const footer = [...files.keys()].find((name) => /footer/.test(name))!;
    expect(part(header)).toContain('A &amp; B');
    expect(part(footer)).toMatch(/ PAGE .* NUMPAGES /s);
    expect(part('[Content_Types].xml')).toContain(footer);
    expect(part('docProps/core.xml')).toMatch(/<dc:subject>S<\/dc:subject>/);
    expect((await write(docOf(para('x')), { pageNumbers: true })).files.size).toBeGreaterThan((await write(docOf(para('x')))).files.size);
  });

  it('refuses settings that make a file Word cannot open', async () => {
    for (const options of [{ page: 'b5' as 'a5' }, { page: { width: 5000, height: 100 } }, { margin: 400 }, { margin: Number.NaN }, { fontSize: 0 }]) {
      await expect(writeDocx(docOf(para('x')), options)).rejects.toThrow(RangeError);
    }
  });
});

describe('images', () => {
  const image = (src: string): Doc => docOf({ type: 'image', src, alt: 'Alt text' });

  it('goes by what a file is, not by what it is called', async () => {
    const page = await write(image('https://example.com/a.png'), { loadImage: async () => utf8('<!doctype html><title>Not found</title>') });
    expect([...page.files.keys()].some((name) => name.includes('media/'))).toBe(false);
    expect(page.xml).toContain('Alt text');
    expect(page.warnings).toHaveLength(1);
    const real = await write(image('https://example.com/a.jpg'), { loadImage: async () => pngBytes.slice().buffer });
    expect([...real.files.keys()]).toContain('word/media/image1.png');
  });

  it('converts SVG with rasterizeImage, at the size it gives', async () => {
    const svg = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="80" height="40"/%3E';
    expect((await write(image(svg))).warnings).toEqual([expect.stringContaining('SVG images were left out')]);
    const { files, xml, warnings } = await write(image(svg), { rasterizeImage: async (_data, type) => (type === 'image/svg+xml' ? { data: pngBytes, width: 80, height: 40 } : undefined) });
    expect([...files.keys()]).toContain('word/media/image1.png');
    expect(xml).toContain(`cx="${80 * 9525}" cy="${40 * 9525}"`);
    expect(warnings).toEqual([]);
  });

  it('keeps the same file whatever order images arrive in, and the rest when one fails', async () => {
    const doc = docOf(...['a', 'b', 'c'].map((name): Block => ({ type: 'image', src: `https://example.com/${name}.png`, alt: name })));
    const load = (delays: Record<string, number>) => async (src: string) => {
      await new Promise((done) => setTimeout(done, delays[src.at(-5)!]));
      if (src.includes('b.png')) throw new Error('offline');
      return pngBytes;
    };
    const first = await write(doc, { loadImage: load({ a: 20, b: 0, c: 5 }) });
    const second = await write(doc, { loadImage: load({ a: 0, b: 10, c: 20 }) });
    expect(first.data).toEqual(second.data);
    expect(first.xml.match(/<w:drawing>/g)).toHaveLength(2);
    expect(first.warnings).toHaveLength(1);
  });
});

// ---- reading what Word itself writes --------------------------------------------------------

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
async function word(body: string, parts: Record<string, string> = {}, targets: Record<string, string> = {}, options: ReadOptions = {}) {
  const kinds = ['styles', 'numbering', 'footnotes'].filter((name) => parts[name]);
  const roots: Record<string, string> = { styles: 'styles', numbering: 'numbering', footnotes: 'footnotes' };
  const relationships = (list: string[]) => utf8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.join('')}</Relationships>`);
  const links = Object.entries(targets).map(([id, target]) => `<Relationship Id="${id}" Type="${REL}/hyperlink" Target="${target}" TargetMode="External"/>`);
  return readDocx(await zip([
    ['[Content_Types].xml', utf8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')],
    ['_rels/.rels', relationships([`<Relationship Id="r" Type="${REL}/officeDocument" Target="word/document.xml"/>`])],
    ['word/document.xml', utf8(`<w:document ${W}><w:body>${body}</w:body></w:document>`)],
    ['word/_rels/document.xml.rels', relationships([...kinds.map((name) => `<Relationship Id="${name}" Type="${REL}/${name}" Target="${name}.xml"/>`), ...links])],
    ...kinds.map((name): [string, Uint8Array] => [`word/${name}.xml`, utf8(`<w:${roots[name]} ${W}>${parts[name]}</w:${roots[name]}>`)]),
    ...(parts.footnoteRels ? [['word/_rels/footnotes.xml.rels', relationships([parts.footnoteRels])] as [string, Uint8Array]] : []),
  ]), options);
}
const wp = (text: string, pPr = '', rPr = '') => `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const num = (id: number, level = 0) => `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${id}"/></w:numPr>`;
const DECIMAL = '<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>';
const HEADING = '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>';

describe('reading files made in Word', () => {
  it('keeps numbered headings as headings', async () => {
    const { doc, warnings } = await word(wp('Scope', `<w:pStyle w:val="Heading1"/>${num(1)}`), { styles: HEADING, numbering: DECIMAL });
    expect(doc.children).toEqual([{ type: 'heading', level: 1, children: [t('Scope')] }]);
    expect(warnings).toEqual(['Heading numbers were not kept']);
  });

  it('continues numbering after a paragraph in between', async () => {
    const { doc } = await word(wp('a', num(1)) + wp('b', num(1)) + wp('Between') + wp('c', num(1)), { numbering: DECIMAL });
    expect(doc.children.map((block) => (block.type === 'list' ? [block.items.length, block.start ?? 1] : block.type))).toEqual([[2, 1], 'paragraph', [1, 3]]);
  });

  it('leaves hidden text out, and says so', async () => {
    const { doc, warnings } = await word(wp('Shown') + wp('Internal note', '', '<w:vanish/>'));
    expect(JSON.stringify(doc)).not.toContain('Internal');
    expect(warnings).toEqual(['Hidden text was left out']);
  });

  it('removes links that could run scripts', async () => {
    const link = (id: string) => `<w:p><w:hyperlink r:id="${id}"><w:r><w:t>${id}</w:t></w:r></w:hyperlink></w:p>`;
    const { doc, warnings } = await word(link('bad') + link('good'), {}, { bad: 'javascript:alert(1)', good: 'https://example.com/' });
    expect(doc.children).toEqual([para('bad'), { type: 'paragraph', children: [t('good', { link: { href: 'https://example.com/' } })] }]);
    expect(warnings).toEqual(['Links that could run scripts were removed']);
  });

  it('follows links in footnotes through the footnotes\' own list', async () => {
    const { doc } = await word('<w:p><w:r><w:t>Text</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r></w:p>', {
      footnotes: '<w:footnote w:id="2"><w:p><w:hyperlink r:id="same"><w:r><w:t>source</w:t></w:r></w:hyperlink></w:p></w:footnote>',
      footnoteRels: `<Relationship Id="same" Type="${REL}/hyperlink" Target="https://example.com/note" TargetMode="External"/>`,
    }, { same: 'https://example.com/wrong' });
    expect(JSON.stringify(doc)).toContain('https://example.com/note');
    expect(JSON.stringify(doc)).not.toContain('wrong');
  });

  it('accepts or rejects inserted and deleted table rows', async () => {
    const row = (text: string, change = '') => `<w:tr><w:trPr>${change}</w:trPr><w:tc>${wp(text)}</w:tc></w:tr>`;
    const by = 'w:id="1" w:author="a" w:date="2026-01-01T00:00:00Z"';
    const table = `<w:tbl>${row('kept')}${row('new', `<w:ins ${by}/>`)}${row('old', `<w:del ${by}/>`)}</w:tbl>`;
    const texts = async (trackedChanges: 'accept' | 'reject') => {
      const [block] = (await word(table, {}, {}, { trackedChanges })).doc.children;
      return block.type === 'table' && block.rows.map((one) => JSON.stringify(one).match(/"text":"(\w+)"/)?.[1]);
    };
    expect(await texts('accept')).toEqual(['kept', 'new']);
    expect(await texts('reject')).toEqual(['kept', 'old']);
  });

  it('leaves the body font to the page, and keeps what differs from it', async () => {
    const body = '<w:rFonts w:ascii="Garamond"/><w:sz w:val="24"/>';
    const { doc, warnings } = await word(wp('Body text that is long enough to count.', '', body) + wp('big', '', '<w:rFonts w:ascii="Garamond"/><w:sz w:val="40"/><w:color w:val="FF0000"/>'));
    expect(doc.children[0]).toEqual(para('Body text that is long enough to count.'));
    expect(doc.children[1]).toMatchObject({ children: [{ text: 'big', style: { size: 20, color: '#ff0000' } }] });
    expect(warnings).toEqual(["The body text's font (Garamond, 12 pt) was left to the page's own style"]);
  });

  it('shows the tick boxes of old Word forms', async () => {
    const box = (on: number) => `<w:p><w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:checkBox><w:sizeAuto/><w:default w:val="${on}"/></w:checkBox></w:ffData></w:fldChar></w:r><w:r><w:instrText> FORMCHECKBOX </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r><w:r><w:t> Agree</w:t></w:r></w:p>`;
    const text = JSON.stringify((await word(box(1) + box(0))).doc);
    expect(text).toMatch(/☒|"checked":true/);
    expect(text).toMatch(/☐|"checked":false/);
  });
});
