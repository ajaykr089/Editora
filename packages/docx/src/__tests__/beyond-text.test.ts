import type { Block, Doc, Inline } from '../ast.js';
import { formatNumber } from '../charts.js';
import { readDocx, writeDocx, type CommentThreadInput, type ReadOptions } from '../index.js';
import { fromUtf8, unzip, utf8, zip } from '../zip.js';

// What a Word file holds besides its text: headers and footers, comments, charts.

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${REL}" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml" xmlns:w15="http://schemas.microsoft.com/office/word/2012/wordml"`;
type Part = [id: string, type: string, file: string, xml: string];

async function word(body: string, parts: Part[] = [], options: ReadOptions = {}) {
  const rels = (list: string[]) => utf8(`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.join('')}</Relationships>`);
  return readDocx(await zip([
    ['_rels/.rels', rels([`<Relationship Id="r" Type="${REL}/officeDocument" Target="word/document.xml"/>`])],
    ['word/document.xml', utf8(`<w:document ${NS}><w:body>${body}</w:body></w:document>`)],
    ['word/_rels/document.xml.rels', rels(parts.map(([id, type, file]) => `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : `${REL}/${type}`}" Target="${file}"/>`))],
    ...parts.map(([, , file, xml]): [string, Uint8Array] => [`word/${file}`, utf8(xml)]),
  ]), options);
}
const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
const p = (content: string, pPr = '') => `<w:p><w:pPr>${pPr}</w:pPr>${content}</w:p>`;
const field = (name: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> ${name} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run('9')}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const TAB = '<w:r><w:tab/></w:r>';

const t = (text: string, extra: object = {}): Inline => ({ type: 'text', text, ...extra });
const para = (...children: Inline[]): Block => ({ type: 'paragraph', children });
const docOf = (...children: Block[]): Doc => ({ type: 'doc', children });

describe('headers, footers and page setup', () => {
  const header = (xml: string): Part => ['h1', 'header', 'header1.xml', `<w:hdr ${NS}>${xml}</w:hdr>`];
  const section = (inside: string) => `<w:sectPr>${inside}</w:sectPr>`;
  const first = section('<w:headerReference w:type="default" r:id="h1"/>');

  it('come back as options for writeDocx', async () => {
    const setup = { page: { width: 841.9, height: 595.3 }, margin: { top: 36, right: 72, bottom: 72, left: 50 }, header: { left: 'A & B\nSecond line', right: 'Draft' }, footer: { center: 'Page {page} of {pages}' } };
    const { layout, warnings } = await readDocx((await writeDocx(docOf(para(t('x'))), setup)).data);
    expect(layout).toEqual(setup);
    expect(warnings).toEqual([]);
    const again = await readDocx((await writeDocx(docOf(para(t('x'))), { ...layout })).data);
    expect(again.layout).toEqual(setup);
  });

  it('reads tabs, page fields of both kinds, and alignment', async () => {
    expect((await word(p(run('x')) + first, [header(p(`${run('Left')}${TAB}${field('PAGE')}${TAB}${run('of ')}<w:fldSimple w:instr=" NUMPAGES \\* MERGEFORMAT ">${run('3')}</w:fldSimple>`))])).layout.header).toEqual({ left: 'Left', center: '{page}', right: 'of {pages}' });
    expect((await word(p(run('x')) + first, [header(p(run('Only'), '<w:jc w:val="right"/>'))])).layout.header).toEqual({ right: 'Only' });
    // One stop, on the right.
    expect((await word(p(run('x')) + first, [header(p(`${run('A')}${TAB}${run('B')}`, '<w:tabs><w:tab w:val="right" w:pos="9000"/></w:tabs>'))])).layout.header).toEqual({ left: 'A', right: 'B' });
  });

  it('never gives writeDocx a page it refuses', async () => {
    for (const inside of ['<w:pgSz w:w="0" w:h="99999"/>', '<w:pgSz w:w="1440" w:h="1440"/><w:pgMar w:top="9000" w:left="720" w:right="720" w:bottom="0"/>', '<w:pgSz w:w="x" w:h="-15840"/><w:pgMar w:left="-20000"/>']) {
      const { layout } = await word(p(run('x')) + section(inside));
      await expect(writeDocx(docOf(para(t('x'))), { ...layout })).resolves.toBeTruthy();
    }
  });

  it('reads a header laid out as a table', async () => {
    const cell = (text: string) => `<w:tc>${p(run(text))}</w:tc>`;
    expect((await word(p(run('x')) + first, [header(`<w:tbl><w:tr>${cell('Logo Ltd')}${cell('Report')}${cell('2026')}</w:tr></w:tbl>${p('')}`)])).layout.header).toEqual({ left: 'Logo Ltd', center: 'Report', right: '2026' });
  });

  it('says what it leaves out', async () => {
    const other = (id: string, text: string): Part => [id, 'header', `${id}.xml`, `<w:hdr ${NS}>${p(run(text))}</w:hdr>`];
    const cover = await word(p(run('x')) + section('<w:headerReference w:type="default" r:id="h1"/><w:headerReference w:type="first" r:id="h2"/><w:titlePg/>'), [header(p(run('Main'))), other('h2', 'Cover')]);
    expect(cover.layout.header).toEqual({ left: 'Main' });
    expect(cover.warnings).toEqual(['A different header or footer on the first page or on even pages was left out']);
    // The same file without titlePg does not show that header, so nothing is lost.
    expect((await word(p(run('x')) + section('<w:headerReference w:type="default" r:id="h1"/><w:headerReference w:type="first" r:id="h2"/>'), [header(p(run('Main'))), other('h2', 'Cover')])).warnings).toEqual([]);
    const two = await word(p(run('x'), first) + p(run('y')) + section('<w:headerReference w:type="default" r:id="h2"/>'), [header(p(run('One'))), other('h2', 'Two')]);
    expect(two.warnings).toEqual(['Only the first header and footer were kept; later sections have their own']);
  });
});

describe('comments', () => {
  const thread: CommentThreadInput = {
    id: 'c1', anchorId: 'c1-anchor', author: { name: 'Ada Lovelace' }, text: 'Is this right?\nI doubt <it>.', createdAt: '2026-10-01T09:30:00.000Z', resolved: true,
    replies: [{ author: 'Bo', text: 'Yes.', createdAt: '2026-10-02T10:00:00.000Z' }],
  };
  const marked = docOf(
    para(t('Before ')),
    para(t('start ', { comments: [{ id: 'c1' }] }), t('bold', { marks: ['bold'], comments: [{ id: 'c1' }] }), t(' after')),
  );

  it('become Word comments with replies, and come back the same', async () => {
    const { data, warnings } = await writeDocx(marked, { comments: [thread] });
    const files = await unzip(data);
    const xml = fromUtf8(files.get('word/document.xml')!);
    expect(xml.match(/<w:commentRangeStart /g)).toHaveLength(2);
    expect(xml.match(/<w:commentReference /g)).toHaveLength(2);
    expect(fromUtf8(files.get('word/comments.xml')!)).toContain('w:initials="AL"');
    expect(warnings).toEqual([]);

    const back = await readDocx(data);
    expect(back.warnings).toEqual([]);
    expect(back.comments).toEqual([{
      id: 'word-0', anchorId: 'word-0-anchor', quote: 'start bold', author: { name: 'Ada Lovelace' }, text: 'Is this right?\nI doubt <it>.', createdAt: '2026-10-01T09:30:00.000Z', resolved: true,
      replies: [{ id: 'word-1', author: { name: 'Bo' }, text: 'Yes.', createdAt: '2026-10-02T10:00:00.000Z' }],
    }]);
    expect(back.doc.children[1]).toEqual(para(t('start ', { comments: [{ id: 'word-0' }] }), t('bold', { marks: ['bold'], comments: [{ id: 'word-0' }] }), t(' after')));
  });

  it('can overlap, run over paragraphs, and sit in links and header cells', async () => {
    const at = (...ids: string[]) => ({ comments: ids.map((id) => ({ id })) });
    const doc = docOf(
      para(t('a', at('word-0')), t('b', at('word-0', 'word-1')), t('c', { link: { href: 'https://example.com/' }, ...at('word-1') })),
      para(t('d', at('word-1'))),
      { type: 'table', rows: [{ cells: [{ header: true, children: [para(t('head', at('word-2')))] }] }, { cells: [{ children: [para(t('cell'))] }] }] },
    );
    const { data } = await writeDocx(doc, { comments: ['word-0', 'word-1', 'word-2'].map((id) => ({ id, text: id })) });
    const back = await readDocx(data);
    expect(back.doc).toEqual(doc);
    expect(back.comments.map(({ quote }) => quote)).toEqual(['ab', 'bc d', 'head']);
  });

  it('keep a note about the whole document', async () => {
    for (const doc of [docOf(para(t('x'))), docOf({ type: 'rule' })]) {
      const back = await readDocx((await writeDocx(doc, { comments: [{ id: 'n', text: 'General' }] })).data);
      expect(back.comments).toEqual([expect.objectContaining({ text: 'General', author: { name: 'Unknown' } })]);
      expect(back.comments[0].anchorId).toBeUndefined();
    }
  });

  it('say so when they are not written or not wanted', async () => {
    expect((await writeDocx(marked)).warnings).toEqual(['The document has comments that were not written; pass them as `comments`']);
    const back = await readDocx((await writeDocx(marked, { comments: [thread] })).data, { comments: false });
    expect(back.comments).toEqual([]);
    expect(JSON.stringify(back.doc)).not.toContain('comments');
    expect(back.warnings).toEqual(['Comments were dropped']);
  });

  it('are read from files with no reply information, and with ranges between paragraphs', async () => {
    const body = `<w:commentRangeStart w:id="5"/>${p(run('One'))}${p(run('Two'))}<w:commentRangeEnd w:id="5"/>${p(`<w:r><w:commentReference w:id="5"/></w:r>${run('Three')}`)}`;
    const { comments, doc } = await word(body, [['c', 'comments', 'comments.xml', `<w:comments ${NS}><w:comment w:id="5" w:author="Cy" w:date="2026-01-02T03:04:05Z">${p(run('Look'))}</w:comment></w:comments>`]]);
    expect(comments).toEqual([{ id: 'word-5', anchorId: 'word-5-anchor', quote: 'One Two', author: { name: 'Cy' }, text: 'Look', createdAt: '2026-01-02T03:04:05.000Z', resolved: false, replies: [] }]);
    expect(doc.children[2]).toEqual(para(t('Three')));
  });
});

describe('charts', () => {
  const points = (tag: string, kind: 'str' | 'num', values: Array<string | number>, format = 'General') => `<c:${tag}><c:${kind}Ref><c:${kind}Cache>${kind === 'num' ? `<c:formatCode>${format}</c:formatCode>` : ''}<c:ptCount val="${values.length}"/>${values.map((value, index) => (value === '' ? '' : `<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`)).join('')}</c:${kind}Cache></c:${kind}Ref></c:${tag}>`;
  const chart = (kind: string, title = 'Sales') => `<c:chartSpace ${NS}><c:chart><c:title><c:tx><c:rich><a:p><a:r><a:t>${title}</a:t></a:r></a:p></c:rich></c:tx></c:title><c:plotArea><c:${kind}><c:barDir val="col"/><c:ser><c:idx val="0"/>${points('tx', 'str', ['2026'])}${points('cat', 'str', ['Q1', 'Q2', 'Q3'])}${points('val', 'num', [1200, '', -300], '"$"#,##0')}</c:ser></c:${kind}></c:plotArea><c:legend/></c:chart></c:chartSpace>`;
  const drawing = '<w:r><w:drawing><wp:inline><wp:extent cx="3810000" cy="1905000"/><wp:docPr id="1" name="Chart 1"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="c1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>';
  const read = (xml: string, options?: ReadOptions) => word(p(run('Before')) + p(drawing), [['c1', 'chart', 'charts/chart1.xml', xml]], options);

  it('are drawn from the numbers in the file, at their size on the page', async () => {
    const { doc, warnings } = await read(chart('barChart'));
    const image = doc.children[1];
    if (image.type !== 'image') throw new Error('expected an image');
    expect(image).toMatchObject({ width: 400, height: 200, alt: 'Column chart: Sales. 2026: Q1 $1,200, Q3 -$300.' });
    const svg = Buffer.from(image.src.replace('data:image/svg+xml;base64,', ''), 'base64').toString();
    expect(svg).toMatch(/^<svg [^>]*width="400" height="200"/);
    for (const text of ['Sales', 'Q1', '$1,000', '-$500', '2026']) expect(svg).toContain(`>${text}</text>`);
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(warnings).toEqual([]);
  });

  it('draw every common kind with real numbers in it', async () => {
    for (const kind of ['barChart', 'bar3DChart', 'lineChart', 'areaChart', 'pieChart', 'doughnutChart', 'scatterChart', 'bubbleChart', 'radarChart', 'stockChart']) {
      const [, image] = (await read(chart(kind))).doc.children;
      const svg = image.type === 'image' ? Buffer.from(image.src.split(',')[1], 'base64').toString() : '';
      expect(svg, kind).toContain('</svg>');
      expect(svg, kind).not.toMatch(/NaN|undefined|Infinity/);
    }
  });

  it('cannot bring markup of their own into the picture', async () => {
    const [, image] = (await read(chart('pieChart', '&lt;/text&gt;&lt;script&gt;alert(1)&lt;/script&gt;'))).doc.children;
    expect(Buffer.from((image as { src: string }).src.split(',')[1], 'base64').toString()).not.toContain('<script');
  });

  it('can be a table, go through `image`, or be left out', async () => {
    const [, title, table] = (await read(chart('barChart'), { charts: 'table' })).doc.children;
    expect(title).toEqual(para(t('Sales', { marks: ['bold'] })));
    expect(table).toMatchObject({ type: 'table', rows: [{ cells: [{ header: true }, { header: true, children: [para(t('2026'))] }] }, { cells: [{}, { children: [para(t('$1,200'))] }] }, {}, {}] });
    const seen: string[] = [];
    const uploaded = await read(chart('barChart'), { image: ({ path, contentType }) => (seen.push(`${path} ${contentType}`), 'https://example.com/chart.svg') });
    expect(seen).toEqual(['word/charts/chart1.svg image/svg+xml']);
    expect(uploaded.doc.children[1]).toMatchObject({ type: 'image', src: 'https://example.com/chart.svg' });
    const none = await read(chart('barChart'), { charts: false });
    expect(none.doc.children).toHaveLength(1);
    expect(none.warnings).toEqual(['Charts were dropped']);
  });

  it('that cannot be drawn become a table, or a warning', async () => {
    const surface = await read(chart('surfaceChart'));
    expect(surface.doc.children.map((block) => block.type)).toEqual(['paragraph', 'paragraph', 'table']);
    expect(surface.warnings).toEqual(['Charts of a kind that cannot be drawn were read as tables']);
    expect((await read('<c:chartSpace')).warnings).toEqual(['Charts were dropped']);
    const newer = await word(p(`<w:r><mc:AlternateContent><mc:Choice Requires="cx"><w:drawing><a:graphicData uri="http://schemas.microsoft.com/office/drawing/2014/chartex"/></w:drawing></mc:Choice><mc:Fallback>${'<w:pict/>'}</mc:Fallback></mc:AlternateContent></w:r>${run('x')}`));
    expect(newer.warnings).toEqual([expect.stringContaining('newer kinds')]);
  });

  it('show numbers the way their format does', () => {
    expect([formatNumber(1234567.891, '#,##0.00'), formatNumber(0.125, '0.0%'), formatNumber(-5, '0'), formatNumber(-0.2, '0'), formatNumber(12, '#,##0 "€"'), formatNumber(0.1 + 0.2), formatNumber(1.5, '0.##')]).toEqual(['1,234,567.89', '12.5%', '-5', '0', '12 €', '0.3', '1.5']);
  });
});

describe('checklists with a box as the bullet', () => {
  it('are written with tab stops on the indent and after the box (for Google Docs), and only on the items with a box', async () => {
    const doc: Doc = docOf({ type: 'list', ordered: false, items: [{ checked: true, children: [para(t('Done')), { type: 'list', ordered: false, items: [{ checked: false, children: [para(t('Open'))] }, { checked: false, children: [para(t('Later'))] }] }] }] }, { type: 'list', ordered: false, items: [{ children: [para(t('Plain'))] }] });
    const { data } = await writeDocx(doc);
    const xml = fromUtf8((await unzip(data)).get('word/document.xml')!);
    expect([...xml.matchAll(/<w:tab w:val="left" w:pos="(\d+)"\/>/g)].map((match) => match[1])).toEqual(['720', '1020', '1440', '1740', '1440', '1740']);
    expect((await readDocx(data)).doc).toEqual(doc);
  });

  it('are task lists: from Google Docs, and with the Wingdings boxes of Word', async () => {
    const level = (id: number, text: string, font = 'Noto Sans Symbols') => `<w:abstractNum w:abstractNumId="${id}"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="${text}"/><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/></w:rPr></w:lvl></w:abstractNum>`;
    const kinds: Array<[string, string?]> = [['❏'], ['☐'], ['☑'], ['\uf0a8', 'Wingdings'], ['\uf0fe', 'Wingdings'], ['●'], ['\uf0a7', 'Wingdings'], ['\uf0a8', 'Symbol']];
    const numbering = `<w:numbering ${NS}>${kinds.map(([text, font], id) => level(id, text, font)).join('')}${kinds.map((_, id) => `<w:num w:numId="${id + 1}"><w:abstractNumId w:val="${id}"/></w:num>`).join('')}</w:numbering>`;
    const { doc } = await word(kinds.map((_, id) => p(run(`Item ${id}`), `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${id + 1}"/></w:numPr>`)).join(''), [['n', 'numbering', 'numbering.xml', numbering]]);
    expect(doc.children.flatMap((block) => (block.type === 'list' ? block.items.map((item) => item.checked) : []))).toEqual([false, false, true, false, true, undefined, undefined, undefined]);
  });
});
