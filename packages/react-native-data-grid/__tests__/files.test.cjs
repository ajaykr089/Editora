// CSV and Excel files: out, and back again.
const { assert, h, act, render, useDataGrid } = require('./harness.cjs');
const { test } = require('node:test');
const { toCsv, csvFile, readCsv, rowsFrom } = require('../dist/cjs/csv.js');
const { excelFile, readExcel } = require('../dist/cjs/excel.js');
const { numberStyle, serialOf, sheetName, letters } = require('../dist/cjs/files/excel.js');
const { isDateFormat } = require('../dist/cjs/files/readExcel.js');
const { ZipWriter, openZip } = require('../dist/cjs/files/zip.js');
const { runNow } = require('../dist/cjs/files/work.js');

const columns = [
  { id: 'name', title: 'Customer', pin: 'start', width: 210 },
  { id: 'total', title: 'Total', type: 'number', format: { currency: 'EUR' }, total: 'sum' },
  { id: 'share', title: 'Share', type: 'number', format: { style: 'percent', maximumFractionDigits: 1 }, total: 'average' },
  { id: 'day', title: 'Ordered', type: 'date' },
  { id: 'at', title: 'Paid at', type: 'date', format: { dateStyle: 'short', timeStyle: 'short' } },
  { id: 'open', title: 'Open', type: 'boolean' },
  { id: 'size', title: 'Size', type: 'select', options: [{ value: 1, label: 'Small' }, { value: 2, label: 'Large' }] },
  { id: 'buttons', title: '', exportable: false },
];
const rows = [
  { id: 1, name: 'Zoë "Z", Ltd', total: 1200.5, share: 0.125, day: '2026-02-03', at: new Date(2026, 1, 3, 14, 30), open: true, size: 2 },
  { id: 2, name: '=1+1', total: -3, share: 1, day: '2026-12-31', at: null, open: false, size: 1 },
  { id: 3, name: ' two\nlines ', total: null, share: null, day: null, at: null, open: null, size: null },
];
const source = { columns, rows, locale: 'en-US' };
const textIn = (data, name) => runNow(openZip(data, 1e9).text(name));
const zipOf = (files) => {
  const zip = new ZipWriter();
  for (const [name, text] of Object.entries(files)) zip.file(name, text);
  return zip.finish();
};
/** An Excel file from other hands: only the parts that are needed. */
const book = (sheet, { extra = {}, sheets = '<sheet name="One" sheetId="1" r:id="r1"/>', pr = '', styles = '', strings = '', rels = '' } = {}) => zipOf({
  '_rels/.rels': '<Relationships><Relationship Id="a" Type="x/officeDocument" Target="/xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml': `<workbook xmlns:r="r">${pr}<sheets>${sheets}</sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="r1" Type="x/worksheet" Target="worksheets/a.xml"/><Relationship Id="s" Type="x/styles" Target="styles.xml"/><Relationship Id="t" Type="x/sharedStrings" Target="strings.xml"/>${rels}</Relationships>`,
  'xl/worksheets/a.xml': `<worksheet><sheetData>${sheet}</sheetData></worksheet>`, 'xl/styles.xml': `<styleSheet>${styles}</styleSheet>`, 'xl/strings.xml': `<sst>${strings}</sst>`, ...extra,
});

test('CSV has what people see, in a form every program reads', () => {
  assert.equal(toCsv(source), [
    'Customer,Total,Share,Ordered,Paid at,Open,Size',
    '"Zoë ""Z"", Ltd",1200.5,0.125,2026-02-03,2026-02-03 14:30:00,TRUE,Large',
    "'=1+1,-3,1,2026-12-31,,FALSE,Small",
    '" two\nlines ",,,,,,', ''].join('\r\n'));
  assert.equal(toCsv({ columns: columns.slice(0, 2), rows: rows.slice(0, 1), locale: 'de-DE' }, { local: true, header: 'ids', totals: true }), 'name;total\r\n"Zoë ""Z"", Ltd";1200,5\r\nTotal;1200,5\r\n');
  assert.equal(toCsv({ columns: columns.slice(1, 2), rows: rows.slice(0, 1) }, { decimal: ',', delimiter: ',', header: false }), '"1200,5"\r\n');
  assert.equal(toCsv({ columns: [{ id: 'a' }], rows: [{ a: '-12.5%' }, { a: '-x' }, { a: '@b' }, { a: '\tc' }, { a: '' }] }, { header: false }), "-12.5%\r\n'-x\r\n'@b\r\n'\tc\r\n\"\"\r\n");
});

test('a grid gives the rows and columns it shows', async () => {
  let grid;
  const Own = () => ((grid = useDataGrid({ columns, rows, selection: 'multiple', defaultSelected: [1], locale: 'en-US' })), null);
  await render(h(Own));
  await act(async () => { grid.setSort([{ id: 'total' }]); grid.setHidden('share', true); });
  await act(async () => grid.moveColumn('total', 1));
  const small = (options) => toCsv(grid, options).split('\r\n').map((line) => line.split(',').slice(0, 2).join());
  assert.deepEqual(small().slice(0, 2), ['Customer,Ordered', "'=1+1,2026-12-31"]);
  assert.equal(toCsv(grid, { columns: 'all' }).split('\r\n')[0].split(',').length, 7);
  assert.equal(toCsv(grid, { rows: 'selected' }).match(/TRUE|FALSE/g).join(), 'TRUE');
  assert.equal(toCsv(grid, { rows: [rows[1]] }).match(/TRUE|FALSE/g).join(), 'FALSE');
});

test('rows that are not loaded are not left out silently', async () => {
  let grid;
  const Own = () => ((grid = useDataGrid({ columns, rowCount: 5, getRow: (index) => rows[index], totals: { total: 99 } })), null);
  await render(h(Own));
  assert.throws(() => toCsv(grid), { code: 'not-loaded' });
  await assert.rejects(excelFile(grid), { code: 'not-loaded' });
  assert.match(toCsv(grid, { rows }), /Zoë/);
});

test('a CSV file goes out and comes back the same', async () => {
  for (const options of [{}, { decimal: ',' }, { delimiter: '\t' }]) {
    const { data, name, mimeType } = await csvFile(source, { name: 'a/b:c.csv', ...options });
    assert.deepEqual([name, mimeType], ['a-b-c.csv', 'text/csv']);
    const { rows: back, problems, missing, unknown } = await rowsFrom(await readCsv(data), columns, { like: rows, locale: 'de-DE' });
    assert.deepEqual({ problems, missing, unknown }, { problems: [], missing: [], unknown: [] });
    const keys = columns.slice(0, 7).map(({ id }) => id);
    assert.deepEqual(back, rows.map((row) => Object.fromEntries(keys.map((key) => [key, row[key]]))));
  }
});

test('CSV of other programs is read', async () => {
  const read = async (text, options) => (await readCsv(text, options)).rows;
  assert.deepEqual(await read('a;b\n1,5;2,5\n3;"x;y"'), [['a', 'b'], ['1,5', '2,5'], ['3', 'x;y']]);
  assert.deepEqual(await read('sep=|\r\na|b,c'), [['a', 'b,c']]);
  assert.deepEqual(await read('a\tb\rc\td\r'), [['a', 'b'], ['c', 'd']]);
  assert.deepEqual(await read('"a ""b""\r\nc",d\r\n\r\n5" pipe,"x"y\n'), [['a "b"\r\nc', 'd'], [''], ['5" pipe', 'xy']]);
  assert.deepEqual(await read('"never closed,b\nc,d'), [['"never closed', 'b'], ['c', 'd']]);
  assert.deepEqual(await read('a,b,'), [['a', 'b', '']]);
  assert.deepEqual(await read(''), []);
  assert.deepEqual(await read(Uint8Array.from([0x5a, 0x6f, 0xeb, 0x3b, 0x31, 0x0a, 0x78, 0x3b, 0x32])), [['Zoë', '1'], ['x', '2']]);
  await assert.rejects(readCsv('abc', { maxSize: 2 }), { code: 'too-large' });
});

test('how a file writes numbers and dates is found in the file, not in the phone', async () => {
  const some = [{ id: 'n', type: 'number' }, { id: 'd', type: 'date' }];
  const read = async (text, locale) => (await rowsFrom(await readCsv(text), some, { locale })).rows.map(({ n, d }) => [n, d]);
  assert.deepEqual(await read('n,d\n1.234,02/03/2026\n5,25/03/2026', 'de-DE'), [[1.234, '2026-03-02'], [5, '2026-03-25']]);
  assert.deepEqual(await read('n;d\n1.234;02/03/2026\n"12,5";03/25/2026', 'en-GB'), [[1234, '2026-02-03'], [12.5, '2026-03-25']]);
  assert.deepEqual(await read('n\td\n1.234\t02/03/2026', 'de-DE'), [[1234, '2026-03-02']]);
  assert.deepEqual(await read('n\td\n1.234\t02/03/2026', 'en-US'), [[1.234, '2026-02-03']]);
});

test('columns are found by title, below other lines, in any order', async () => {
  const data = await readCsv('Report of May,,\n,,\nsize,CUSTOMER ,Color,total\nLarge,Ana,red,5\n,,,\nHuge,Ben,,x\n');
  const { rows: made, problems, missing, unknown } = await rowsFrom(data, columns, { newRow: (index) => ({ id: index + 10 }) });
  assert.deepEqual(made, [{ id: 10, name: 'Ana', total: 5, size: 2 }, { id: 11, name: 'Ben' }]);
  assert.deepEqual(problems.map(({ index, line, columnId, text }) => [index, line, columnId, text]), [[1, 6, 'total', 'x'], [1, 6, 'size', 'Huge']]);
  assert.deepEqual([missing, unknown], [['share', 'day', 'at', 'open'], ['Color']]);
  assert.deepEqual((await rowsFrom({ rows: [['x', 'y'], ['1', '2']] }, columns)).rows, []);
  const named = await rowsFrom({ rows: [['KUNDE', 'Total'], ['Ana', 1]] }, columns, { titles: { name: ['Client', 'Kunde'] } });
  assert.deepEqual([named.rows, named.unknown], [[{ name: 'Ana', total: 1 }], []]);
});

test('columns are found by place when there are no titles, and checked', async () => {
  const some = [{ id: 'a', required: true }, { id: 'twice', type: 'number', value: (row) => row.n * 2 }, { id: 'n', type: 'number', validate: (value) => value < 0 && 'Too low' }];
  const { rows: made, problems } = await rowsFrom({ rows: [['x', 4, 2], ['', 0, -1], [null, null, 3]] }, some, { header: false });
  assert.deepEqual(made, [{ a: 'x', n: 2 }, {}, { n: 3 }]);
  assert.deepEqual(problems.map(({ line, columnId, reason }) => [line, columnId, reason]), [[2, 'a', 'This cannot be empty'], [2, 'n', 'Too low'], [3, 'a', 'This cannot be empty']]);
});

test('two columns with the same title get their own values', async () => {
  const twins = [{ id: 'a', title: 'Name' }, { id: 'b', title: 'Name' }];
  const back = await rowsFrom(await readCsv(toCsv({ columns: twins, rows: [{ a: '1', b: '2' }] })), twins);
  assert.deepEqual(back.rows, [{ a: '1', b: '2' }]);
});

test('an Excel file goes out and comes back the same', async () => {
  const file = await excelFile(source, { name: 'Orders.xlsx' });
  assert.equal(file.name, 'Orders.xlsx');
  const read = await readExcel(file.data);
  assert.equal(read.sheet, 'Orders');
  assert.deepEqual(read.leftOut, [{ kind: 'formulas', count: 2 }, { kind: 'totals', count: 1 }]);
  assert.deepEqual(read.rows[1], ['Zoë "Z", Ltd', 1200.5, 0.125, new Date(2026, 1, 3), new Date(2026, 1, 3, 14, 30), true, 'Large']);
  const { rows: back, problems } = await rowsFrom(read, columns, { like: rows });
  assert.deepEqual(problems, []);
  assert.deepEqual(back, rows.map(({ id, ...row }) => row));
});

test('an Excel file has formats, widths, pinned columns, filters and totals that follow', async () => {
  const { data } = await excelFile(source, { name: 'A & B', formats: { day: 'yyyy' } });
  const sheet = textIn(data, 'xl/worksheets/sheet1.xml');
  assert.match(sheet, /<pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"\/>/);
  assert.match(sheet, /<col min="1" max="1" width="30" customWidth="1"\/>/);
  assert.match(sheet, /<autoFilter ref="A1:G4"\/>/);
  assert.match(sheet, /<c r="B5" s="\d+"><f>SUBTOTAL\(109,B2:B4\)<\/f><v>1197.5<\/v><\/c>/);
  assert.match(sheet, /<f>SUBTOTAL\(101,C2:C4\)<\/f><v>0.5625<\/v>/);
  const styles = textIn(data, 'xl/styles.xml');
  assert.match(styles, /formatCode="&quot;€&quot;#,##0.00"/);
  assert.match(styles, /formatCode="#,##0\.0%"/);
  assert.match(styles, /formatCode="yyyy"/);
  assert.match(textIn(data, 'xl/workbook.xml'), /name="A &amp; B"/);
  assert.match(textIn(data, 'xl/worksheets/sheet1.xml'), /^<\?xml/);
  const bare = textIn((await excelFile({ ...source, rows: [] }, { totals: false, filter: false, rightToLeft: true })).data, 'xl/worksheets/sheet1.xml');
  assert.match(bare, /rightToLeft="1"/);
  // Titles and cells on the same side: Excel itself puts numbers at the right, also in such a sheet.
  const mirrored = (await excelFile(source, { rightToLeft: true, totals: false })).data;
  const sides = [...textIn(mirrored, 'xl/styles.xml').match(/<cellXfs.*<\/cellXfs>/)[0].matchAll(/<xf [^>]*?(?:\/>|>(.*?)<\/xf>)/g)].map(([, side]) => /horizontal="(\w+)"/.exec(side ?? '')?.[1]);
  const styleOf = (place) => sides[new RegExp(`r="${place}" s="(\\d+)"`).exec(textIn(mirrored, 'xl/worksheets/sheet1.xml'))[1]];
  assert.deepEqual(['A1', 'A2', 'B1', 'B2', 'D1', 'D2'].map(styleOf), ['right', 'right', 'left', 'left', 'right', 'right']);
  assert.doesNotMatch(bare, /SUBTOTAL|autoFilter/);
  assert.doesNotMatch(styles, /wrapText/);
  const long = textIn((await excelFile({ ...source, columns: source.columns.map((column, at) => ({ ...column, wrap: !at })) })).data, 'xl/styles.xml');
  assert.equal(long.match(/<alignment vertical="top" wrapText="1"\/>/g).length, 1);
  assert.doesNotMatch(textIn((await excelFile({ ...source, rows: [] })).data, 'xl/worksheets/sheet1.xml'), /SUBTOTAL/);
});

test('number formats become those of Excel', () => {
  const code = (format, decimals = 0, locale = 'en-US') => { const style = numberStyle({ id: 'n', type: 'number', format }, locale); return style.code(Math.max(style.least, decimals)); };
  assert.equal(code(undefined), '#,##0');
  assert.equal(code(undefined, 2), '#,##0.00');
  assert.equal(code({ useGrouping: false }), '0');
  assert.equal(code({ currency: 'EUR' }, 0, 'de-DE'), '#,##0.00"\u00a0€"');
  assert.equal(code({ currency: 'JPY' }, 0), '"¥"#,##0');
  assert.equal(code({ style: 'percent' }), '#,##0%');
  assert.equal(code({ style: 'percent' }, 0, 'ar-EG'), '#,##0%');
  assert.equal(code({ style: 'unit', unit: 'percent' }), '#,##0"%"');
  assert.equal(code({ style: 'unit', unit: 'kilogram' }), '#,##0" kg"');
  assert.equal(code({ currency: 'USD', currencySign: 'accounting' }), '"$"#,##0.00;("$"#,##0.00)');
  assert.equal(code({ minimumFractionDigits: 3 }, 0, 'ar-EG'), '#,##0.000');
  for (const format of [{ notation: 'compact' }, { maximumSignificantDigits: 2 }, (value) => `${value}!`]) assert.equal(code(format), 'General');
});

test('dates are counted as Excel counts them', () => {
  assert.equal(serialOf(new Date(2026, 1, 3)), 46056);
  assert.equal(serialOf(new Date(2026, 1, 3, 12)), 46056.5);
  assert.equal(serialOf(new Date(1900, 0, 1)), 1);
  assert.equal(serialOf(new Date(1900, 1, 28)), 59);
  assert.equal(serialOf(new Date(1900, 2, 1)), 61);
  assert.equal(serialOf(new Date(1899, 11, 31)), null);
  for (const [format, is] of [['yyyy-mm-dd', true], ['[$-409]d mmm', true], ['[h]:mm', true], ['#,##0.00 "days"', false], ['[Red]0', false], ['General', false], ['0\\d', false], ['0.00E+00', false], ['0_h', false]]) assert.equal(isDateFormat(format), is, format);
});

test('names and places are ones that Excel takes', () => {
  assert.equal(sheetName("'a/b:[c]' "), 'a b c');
  assert.equal(sheetName('x'.repeat(40)).length, 31);
  assert.equal(sheetName('History'), 'Sheet1');
  assert.equal(sheetName('???'), 'Sheet1');
  assert.deepEqual([0, 25, 26, 701, 702, 16383].map(letters), ['A', 'Z', 'AA', 'ZZ', 'AAA', 'XFD']);
});

test('text that would break a file does not', async () => {
  const odd = ['a\u0000b\u001f', '_x0041_', '<&>"\'', 'x'.repeat(40000), '\ud800', '\ufffe', ' ', '😀', 'a\r\nb'];
  const { data } = await excelFile({ columns: [{ id: 'a' }], rows: odd.map((a) => ({ a })) }, { sheet: "It's <1>" });
  const { rows: back, sheet } = await readExcel(data);
  assert.equal(sheet, "It's <1>");
  assert.deepEqual(back.slice(1).map((row) => row[0]), ['ab', '_x0041_', '<&>"\'', 'x'.repeat(32767), undefined, undefined, ' ', '😀', 'a\nb']);
});

test('Excel files from other programs are read, and what is left out is said', async () => {
  const data = book(
    '<row r="2"><c r="B2" t="s"><v>0</v></c><c t="inlineStr"><is><t>in </t><r><t xml:space="preserve">cell</t></r></is></c><c r="D2" s="1"><v>1.5</v></c><c r="E2" t="e"><v>#DIV/0!</v></c></row>'
    + '<row><c t="b"><v>1</v></c><c t="str"><f>A1&amp;"x>y"</f><v>a &amp; b</v></c><c r="C3" t="d"><v>2026-02-03</v></c><c s="2"><v>0.5</v></c><c s="1"/></row></sheetData><mergeCells count="1"><mergeCell ref="A1:B1"/></mergeCells><conditionalFormatting/><hyperlinks><hyperlink ref="A1" display="a>b"/></hyperlinks><sheetData>',
    {
      strings: '<si><r><t>Zo</t></r><r><t>ë</t></r><rPh sb="0" eb="1"><t>NOT</t></rPh></si>', pr: '<workbookPr date1904="1"/>',
      styles: '<numFmts><numFmt numFmtId="170" formatCode="dd/mm/yyyy"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="20"/></cellXfs>',
      sheets: '<sheet name="Hidden" sheetId="2" state="hidden" r:id="r2"/><sheet name="One" sheetId="1" r:id="r1"/>',
      rels: '<Relationship Id="r2" Type="x/worksheet" Target="/xl/worksheets/a.xml"/>',
      extra: { 'xl/worksheets/_rels/a.xml.rels': '<Relationships><Relationship Id="c" Type="x/comments" Target="../comments1.xml"/></Relationships>', 'xl/comments1.xml': '<comments><comment ref="A1"/><comment ref="A2"/></comments>', 'xl/vbaProject.bin': 'x' },
    });
  const read = await readExcel(data);
  assert.deepEqual(read.rows, [[], [null, 'Zoë', 'in cell', new Date(1904, 0, 2, 12)], [true, 'a & b', new Date(2026, 1, 3), '12:00']]);
  assert.deepEqual([read.sheet, read.sheets], ['One', ['Hidden', 'One']]);
  assert.deepEqual(Object.fromEntries(read.leftOut.map(({ kind, count }) => [kind, count])), { errors: 1, formulas: 1, merged: 1, rules: 1, links: 1, comments: 2, sheets: 1, macros: 1 });
  assert.equal((await readExcel(data, { sheet: 'hidden' })).sheet, 'Hidden');
  await assert.rejects(readExcel(data, { sheet: 'Two' }), { code: 'no-sheet' });
});

test('tags with a prefix are read too', async () => {
  const data = book('</sheetData><x:sheetData><x:row r="1"><x:c r="A1" t="str"><x:v>yes</x:v></x:c></x:row></x:sheetData><sheetData>');
  assert.deepEqual((await readExcel(data)).rows, [['yes']]);
});

test('files that are no Excel files say what they are', async () => {
  const text = (string) => new Uint8Array(Buffer.from(string));
  await assert.rejects(readExcel(text('a,b\n1,2')), { code: 'not-excel' });
  await assert.rejects(readExcel(new Uint8Array(0)), { code: 'not-excel' });
  await assert.rejects(readExcel(zipOf({ 'word/document.xml': '<a/>' })), { code: 'not-excel' });
  await assert.rejects(readExcel(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0])), { code: 'old-or-locked' });
  const { data } = await excelFile(source);
  await assert.rejects(readExcel(data.slice(0, data.length / 2)), { code: 'damaged' });
  await assert.rejects(readExcel(data, { maxSize: 100 }), { code: 'too-large' });
  await assert.rejects(readExcel(data, { maxUnpacked: 100 }), { code: 'too-large' });
  await assert.rejects(readExcel(book('<row r="1048576"><c r="XFD1048576"><v>1</v></c></row>')), { code: 'too-large' });
  await assert.rejects(readExcel(book('<row r="5"/><row r="2"><c><v>1</v></c></row>')), { code: 'damaged' });
});

test('making a file can be stopped, and says how far it is', async () => {
  const many = { columns, rows: Array.from({ length: 60000 }, (_, index) => ({ ...rows[0], name: `n${index}` })) };
  const told = [];
  const signal = { aborted: false };
  await assert.rejects(excelFile(many, { signal, onProgress: (done) => { told.push(done); if (done > 0.3) signal.aborted = true; } }), { code: 'cancelled' });
  assert.ok(told.length > 1 && told.at(-1) < 0.8, `${told}`);
});

const goods = [
  { id: 1, name: 'Nut "M4"', kind: 'Metal', size: 3, up: null }, { id: 2, name: 'Pin', kind: 'Metal', size: 5, up: 1 },
  { id: 3, name: 'Board', kind: 'Wood', size: 7, up: 2 }, { id: 4, name: 'Dust', kind: null, size: null, up: null },
];
const goodsColumns = [{ id: 'name', title: 'Name', pin: 'start' }, { id: 'kind', title: 'Kind', mergeRows: true }, { id: 'size', title: 'Size', type: 'number', total: 'sum' }];
const gridOf = async (props) => { let grid; const Own = () => ((grid = useDataGrid({ columns: goodsColumns, rows: goods, locale: 'en-US', ...props })), null); await render(h(Own)); return grid; };
const sheetOf = async (from, options) => textIn((await excelFile(from, options)).data, 'xl/worksheets/sheet1.xml');

test('an Excel file has the groups, also closed ones, and reads as the plain rows', async () => {
  const grid = await gridOf({ defaultGroupBy: ['kind'], defaultExpanded: { groups: false } });
  const sheet = await sheetOf(grid);
  assert.match(sheet, /<sheetPr><outlinePr summaryBelow="0"\/>/);
  assert.match(sheet, /<c r="A2" s="\d+" t="str"><f>&quot;Metal \(&quot;&amp;SUBTOTAL\(3,A3:A4\)&amp;&quot;\)&quot;<\/f><v>Metal \(2\)<\/v><\/c>/);
  assert.match(sheet, /<c r="C2" s="\d+"><f>SUBTOTAL\(9,C3:C4\)<\/f><v>8<\/v>/);
  assert.match(sheet, /<row r="3" outlineLevel="1">/);
  assert.match(sheet, /<f>SUBTOTAL\(9,C2:C8\)<\/f><v>15<\/v>/);
  assert.doesNotMatch(sheet, /autoFilter/);
  const read = await readExcel((await excelFile(grid)).data);
  const { rows: back } = await rowsFrom(read, goodsColumns);
  assert.deepEqual(back.map(({ name }) => name), ['Nut "M4"', 'Pin', 'Board', 'Dust']);
  assert.doesNotMatch(await sheetOf(grid, { groups: false }), /outline/);
  await act(async () => grid.setSort([]));
  const some = await gridOf({ defaultGroupBy: ['kind'], selection: 'multiple', defaultSelected: [2, 3] });
  const part = await sheetOf(some, { rows: 'selected' });
  assert.match(part, /<v>Metal \(1\)<\/v>/);
  assert.match(part, /<v>Wood \(1\)<\/v>/);
  assert.doesNotMatch(part, /Empty/);
});

test('an Excel file has the rows of a tree one below the other', async () => {
  const sheet = await sheetOf(await gridOf({ parentKey: ({ up }) => up }));
  assert.deepEqual([...sheet.matchAll(/<row r="(\d)"(?: outlineLevel="(\d)")?/g)].map(([, line, level]) => [line, level]), [['1', undefined], ['2', undefined], ['3', '1'], ['4', '2'], ['5', undefined], ['6', undefined]]);
  assert.match(textIn((await excelFile(await gridOf({ parentKey: ({ up }) => up }))).data, 'xl/styles.xml'), /<alignment horizontal="left" indent="2"\/>/);
});

test('an Excel file has the colors of the rules, and cells drawn as one when asked', async () => {
  const rules = [{ column: 'size', bar: '#3355ff' }, { column: 'size', when: { min: 6 }, background: '#ffe0e0', bold: true }, { column: 'name', when: { contains: 'pin' }, background: '#003300', row: true }];
  const { data } = await excelFile({ columns: goodsColumns, rows: goods, rules });
  const sheet = textIn(data, 'xl/worksheets/sheet1.xml');
  const styles = textIn(data, 'xl/styles.xml');
  assert.match(sheet, /<conditionalFormatting sqref="C2:C5"><cfRule type="dataBar" priority="1"><dataBar minLength="0" maxLength="100"><cfvo type="num" val="0"\/><cfvo type="num" val="7"\/><color rgb="FF[0-9A-F]{6}"\/>/);
  assert.match(styles, /<fgColor rgb="FF003300"\/>/);
  assert.match(styles, /<b\/><sz val="11"\/><color rgb="FF111111"\/>/);
  assert.match(styles, /<color rgb="FFFFFFFF"\/>/, 'text that can be read on a dark row');
  assert.doesNotMatch(textIn((await excelFile({ columns: goodsColumns, rows: goods, rules }, { colors: false })).data, 'xl/worksheets/sheet1.xml'), /conditional/);
  const joined = await sheetOf({ columns: goodsColumns.map((column) => (column.id === 'name' ? { ...column, pin: undefined, span: ({ id }) => (id === 2 ? 2 : 1) } : column)), rows: [goods[0], goods[1], goods[0], goods[0]] }, { merged: true });
  assert.match(joined, /<mergeCells count="2"><mergeCell ref="A3:B3"\/><mergeCell ref="B4:B5"\/><\/mergeCells>/);
  assert.doesNotMatch(joined, /autoFilter/);
});
