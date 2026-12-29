// Answers as files: the page of one form, and the table of many.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { answersHtml, answersTable, readAnswers } = require('../dist/cjs/results.js');
const { createForm } = require('../dist/cjs/engine.js');

const page = (...fields) => ({ pages: [{ fields }] });
const dom = (html) => new JSDOM(html).window.document;
const cells = (html) => Object.fromEntries([...dom(html).querySelectorAll('tr')].map((row) => [...row.children].map((cell) => cell.textContent)));
const table = ({ columns, rows }) => rows.map((row) => columns.map(({ value }) => value(row)));
const stroke = { points: [1, 1, 2, 0, 9, 9, 2, 10] };

test('results without React', () => {
  assert.ok(!Object.keys(require.cache).some((name) => /node_modules\/react/.test(name)));
});

test('each kind of answer as people read it', () => {
  const form = page(
    { name: 'a', type: 'yesno', label: 'Safe' }, { name: 'b', type: 'choice', label: 'Kind', options: [{ value: 1, label: 'New' }] }, { name: 'c', type: 'choices', label: 'Seen', options: ['X', { value: 'y', label: 'Why' }] },
    { name: 'd', type: 'date', label: 'Day' }, { name: 'e', type: 'time', label: 'Time' }, { name: 'f', type: 'rating', label: 'Rating' }, { name: 'g', type: 'number', label: 'Number' },
    { name: 'h', type: 'location', label: 'Place' }, { name: 'i', type: 'file', label: 'Files' }, { name: 'j', type: 'signature', label: 'Sign' }, { name: 'k', type: 'text' }, { name: 'n', type: 'note', label: 'Note', text: 'Read this' },
  );
  const answers = {
    a: false, b: 1, c: ['y', 'X', 'old'], d: '2026-12-28', e: '14:05', f: 4, g: 1.5, h: { latitude: 52.5, longitude: 13.25, accuracy: 8 }, i: [{ uri: 'file:///p.pdf', name: 'p.pdf' }],
    j: { width: 9, height: 9, strokes: [stroke] },
  };
  const texts = (options) => Object.fromEntries(readAnswers(form, answers, options)[0].lines.map(({ label, text }) => [label, text]));
  assert.deepEqual(texts({ locale: 'de-DE', labels: { no: 'Nein', rated: (value, most) => `${value} von ${most}` } }), {
    Safe: 'Nein', Kind: 'New', Seen: 'X, Why, old', Day: '28. Dezember 2026', Time: '14:05', Rating: '4 von 5', Number: '1,5', Place: '52,5; 13,25 ± 8 m', Files: 'p.pdf', Sign: 'Signed', k: '',
  });
  assert.equal(texts({ notes: true }).Note, 'Read this');
  assert.ok(!('k' in texts({ onlyAnswered: true })));
});

test('what people typed stays text', () => {
  const bad = '<img src=x onerror=alert(1)>"\'&\u0000\u0007';
  const form = { title: bad, pages: [{ title: bad, fields: [
    { name: 'a', type: 'text', label: bad }, { name: 'n', type: 'note', label: bad, text: bad }, { name: 'l', type: 'list', label: bad, fields: [{ name: 'b', type: 'text', label: bad }] },
    { name: 'p', type: 'photo' }, { name: 'q', type: 'photo' }, { name: 'f', type: 'file' }, { name: 's', type: 'signature' }, { name: 'c', type: 'choices', options: ['x'] },
  ] }] };
  const answers = {
    a: `${bad}\nsecond`, l: [{ b: bad }], c: [bad], p: [{ uri: 'javascript:alert(1)', name: bad }], q: [{ uri: 'https://x.y/"><script>1</script>', name: bad }], f: [{ uri: 'javascript:alert(1)', name: bad }, { uri: 'https://x.y/"onclick="1', name: 'ok' }],
    s: { width: 1, height: 1, strokes: [], typed: { text: bad } },
  };
  const html = answersHtml(form, answers, { notes: true, about: [[bad, bad]] });
  const document = dom(html);
  assert.equal(document.querySelectorAll('script').length, 0);
  assert.deepEqual([...document.querySelectorAll('img')].map(({ src }) => src.slice(0, 11)), ['https://x.y']);
  assert.deepEqual([...document.querySelectorAll('a')].map(({ href }) => href.slice(0, 11)), ['https://x.y']);
  assert.ok([...document.querySelectorAll('*')].every((one) => [...one.attributes].every(({ name }) => ['src', 'alt', 'style', 'scope', 'href'].includes(name))));
  // eslint-disable-next-line no-control-regex
  assert.ok(!/[\u0000\u0007]/.test(html));
  assert.equal(document.querySelector('h1').textContent, '<img src=x onerror=alert(1)>"\'&');
  assert.ok(html.includes('<br>second'));
});

test('pictures and signatures', () => {
  const form = page({ name: 'p', type: 'photo', label: 'Photos' }, { name: 'one', type: 'photo', label: 'One' }, { name: 's', type: 'signature', label: 'Sign' });
  const drawing = { width: 9, height: 9, strokes: [stroke] };
  const data = `data:image/png;base64,${'A'.repeat(20000)}`;
  const answers = { p: [{ uri: 'file:///1.jpg', name: '1.jpg' }, { uri: 'https://no.example/2.jpg', name: '2.jpg', size: 2048 }], one: [{ uri: data, name: 'x.png' }], s: drawing };
  const seen = [];
  const html = answersHtml(form, answers, { photo: ({ uri }, at) => { seen.push(at); return uri.startsWith('https:') ? null : uri; }, signature: () => '<svg xmlns="http://www.w3.org/2000/svg"/>' });
  assert.deepEqual(seen, ['p[0]', 'p[1]', 'one[0]']);
  assert.deepEqual([...dom(html).querySelectorAll('img')].map((image) => image.getAttribute('src').slice(0, 22)), ['file:///1.jpg', data.slice(0, 22), 'data:image/svg+xml,%3C']);
  assert.ok(html.includes('2.jpg (2 KB)'));
  assert.equal(cells(answersHtml(form, answers)).Sign, 'Signed');
  assert.equal(cells(answersHtml(form, answers, { signature: () => null })).Sign, 'Signed');
  assert.equal(cells(answersHtml(form, answers, { signature: () => 'javascript:1' })).Sign, 'Signed');
  // A name that was typed needs no drawing.
  assert.equal(cells(answersHtml(form, { s: { ...drawing, strokes: [], typed: { text: 'Ana' } } }, { signature: () => { throw new Error(); } })).Sign, 'Ana');
});

test('lists: a table, or a block for each row', () => {
  const small = page({ name: 'l', type: 'list', label: 'Parts', fields: [{ name: 'a', type: 'text', label: 'A' }, { name: 'b', type: 'number', label: 'B', showIf: { a: 'x' } }] });
  const flat = dom(answersHtml(small, { l: [{ a: 'x', b: 2 }, { a: 'y' }] }));
  assert.deepEqual([...flat.querySelectorAll('tr')].map((row) => [...row.children].map((cell) => cell.textContent)), [['A', 'B'], ['x', '2'], ['y', '']]);
  assert.equal(cells(answersHtml(small, { l: [] })).Parts, 'No answer');
  const deep = page({ name: 'rooms', type: 'list', label: 'Rooms', fields: [{ name: 'pics', type: 'photo', label: 'Pictures' }, { name: 'defects', type: 'list', label: 'Defects', fields: [{ name: 'what', type: 'text', label: 'What' }] }] });
  const blocks = dom(answersHtml(deep, { rooms: [{ defects: [{ what: 'Water' }] }, {}] }));
  assert.deepEqual([...blocks.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((one) => one.tagName + one.textContent), ['H2Rooms', 'H3Rooms 1', 'H4Defects', 'H3Rooms 2']);
});

test('answers that were sent stay as they were', () => {
  const form = { pages: [{ showIf: { old: true }, fields: [{ name: 'gone', type: 'text' }] }, { fields: [
    { name: 'count', type: 'number' }, { name: 'sum', type: 'result', value: { multiply: ['count', 10] } }, { name: 'other', type: 'result', value: 5 }, { name: 'old', type: 'yesno', showIf: { count: 0 } }, { name: 'text', type: 'text' }, { name: 'day', type: 'date' }, { name: 'city', type: 'choice', options: ['A'], default: 'A' },
  ] }] };
  const record = createForm(form, { record: true, answers: { count: 2, sum: 14, gone: 'here', text: { no: 1 }, day: 'soon', city: 'B' } });
  assert.deepEqual(record.pages().map(({ visible }) => visible), [true, true]);
  assert.equal(record.state('sum').value, 14);
  assert.equal(record.state('other').value, undefined);
  assert.equal(record.state('gone').visible, true);
  assert.equal(record.state('old').visible, false);
  const texts = readAnswers(form, { count: 2, sum: 14, gone: 'here', text: { no: 1 }, day: 'soon', city: 'B' }).flatMap(({ lines }) => lines.map(({ label, text }) => `${label}:${text}`));
  assert.deepEqual(texts, ['gone:here', 'count:2', 'sum:14', 'other:', 'text:', 'day:soon', 'city:B']);
  // Without it, everything is calculated.
  assert.equal(createForm(form, { answers: { count: 2, sum: 14 } }).state('sum').value, 20);
});

test('languages, titles and direction', () => {
  const form = { title: { en: 'Order', ar: 'طلب' }, pages: [{ title: { en: 'You', ar: 'أنت' }, fields: [{ name: 'a', type: 'text', label: { en: 'Name', ar: 'الاسم' } }] }] };
  assert.match(answersHtml(form, { a: 'x' }, { locale: 'ar-EG' }), /^<div dir="rtl"><h1>طلب<\/h1>/);
  assert.match(answersHtml(form, { a: 'x' }, { locale: 'ar', rightToLeft: false, title: 'Mine' }), /^<h1>Mine<\/h1>/);
  assert.match(answersHtml(form, { a: 'x' }, { locale: 'en', title: false }), /^<h2>You<\/h2>/);
  assert.equal(answersHtml(form, {}, { onlyAnswered: true, title: false }), '');
});

const order = page(
  { name: 'who', type: 'text', label: 'Who' }, { name: 'day', type: 'date', label: 'Day' }, { name: 'ok', type: 'yesno', label: 'OK' }, { name: 'kind', type: 'choice', label: 'Kind', options: [{ value: 'n', label: 'New' }] },
  { name: 'seen', type: 'choices', label: 'Seen', options: ['A', 'B'] }, { name: 'n', type: 'note', text: 'x' }, { name: 'at', type: 'location', label: 'At' }, { name: 'pics', type: 'photo', label: 'Pics' }, { name: 'sign', type: 'signature', label: 'Sign' },
  { name: 'parts', type: 'list', label: 'Parts', fields: [{ name: 'part', type: 'text', label: 'Part' }, { name: 'holes', type: 'list', label: 'Holes', fields: [{ name: 'size', type: 'number', label: 'Size' }] }] },
);

test('many answers as a table', () => {
  const rows = [
    { id: 7, data: { who: 'Ana', day: '2026-12-28', ok: false, kind: 'n', seen: ['B', 'A'], at: { latitude: 1.5, longitude: 2 }, pics: [{ uri: 'https://x.y/1', name: '1' }, { uri: 'file:///2', name: '2' }], sign: { width: 1, height: 1, strokes: [stroke] }, parts: [{ part: 'p', holes: [{ size: 3 }, { size: 4 }] }, { part: 'q' }] } },
    { id: 8, data: null }, { id: 9, data: { who: 5, day: 'soon', ok: 'maybe', seen: 'A', at: 'here', parts: 3, toString: 'x' } },
  ];
  const made = answersTable(order, rows, { answers: (row) => row.data });
  assert.equal(made.rows, rows);
  assert.deepEqual(made.columns.map(({ id, type }) => `${id}:${type}`), ['who:text', 'day:date', 'ok:boolean', 'kind:select', 'seen:text', 'at:text', 'pics:text', 'sign:text', 'parts:number']);
  const none = undefined;
  assert.deepEqual(table(made), [
    ['Ana', '2026-12-28', false, 'n', 'A, B', '1.5, 2', 'https://x.y/1\n2', 'Signed', 2],
    Array(9).fill(none),
    ['5', 'soon', none, none, 'A', 'here', none, none, none],
  ]);
  assert.deepEqual(Object.keys(made.lists), ['parts', 'parts.holes']);
  const inside = (name) => { const { rows: items, columns } = made.lists[name]; return rows.map((row) => table({ columns, rows: items(row) })); };
  assert.deepEqual(inside('parts'), [[['1', 'p', 2], ['2', 'q', none]], [], []]);
  assert.deepEqual(inside('parts.holes'), [[['1.1', 3], ['1.2', 4]], [], []]);
  const split = answersTable(order, [{ seen: ['B'] }, {}], { splitChoices: true });
  assert.deepEqual(split.columns.filter(({ id }) => id.startsWith('seen')).map(({ id, title, value }) => [id, title, ...split.rows.map(value)]), [['seen.A', 'Seen: A', false, none], ['seen.B', 'Seen: B', true, none]]);
});

test('several versions of a form in one table', () => {
  const old = page({ name: 'a', type: 'text', label: 'Old name' }, { name: 'c', type: 'choice', label: 'C', options: ['x', 'y'] }, { name: 'gone', type: 'number', label: 'Gone' }, { name: 'l', type: 'list', fields: [{ name: 'i', type: 'text' }] });
  const now = page({ name: 'a', type: 'text', label: 'Name' }, { name: 'c', type: 'choice', label: 'C', options: [{ value: 'x', label: 'Ex' }] }, { name: 'l', type: 'list', fields: [{ name: 'j', type: 'text' }] });
  const made = answersTable([now, old], []);
  assert.deepEqual(made.columns.map(({ title }) => title), ['Name', 'C', 'l', 'Gone']);
  assert.deepEqual(made.columns[1].options, [{ value: 'x', label: 'Ex' }, { value: 'y', label: 'y' }]);
  assert.deepEqual(made.lists.l.columns.map(({ id }) => id), ['#', 'j', 'i']);
});

test('options of a server by their names', () => {
  const form = page({ name: 'city', type: 'choice', label: 'City', optionsFrom: { url: 'https://x.y/c' } });
  const options = { city: [{ value: 'b', label: 'Berlin' }] };
  assert.equal(readAnswers(form, { city: 'b' }, { options })[0].lines[0].text, 'Berlin');
  assert.equal(readAnswers(form, { city: 'b' })[0].lines[0].text, 'b');
  assert.deepEqual(answersTable(form, [], { options }).columns[0].options, options.city);
  const several = page({ name: 'city', type: 'choices', label: 'City', optionsFrom: { url: 'https://x.y/c' } });
  assert.deepEqual(table(answersTable(several, [{ city: ['b', 'z'] }], { options })), [['Berlin, z']]);
});

test('made-up answers never throw', () => {
  const junk = [null, undefined, '', 'x', 0, NaN, 1e300, true, [], {}, [null], [[]], [{}], { uri: 1 }, [{ uri: 1 }], [{ uri: 'x' }], { latitude: 'x' }, { strokes: 1 }, { strokes: [], typed: { text: 1 } }];
  const names = order.pages[0].fields.map(({ name }) => name);
  for (const one of junk) for (const name of names) {
    const answers = { [name]: one };
    assert.equal(typeof answersHtml(order, answers, { notes: true, signature: () => 'x' }), 'string');
    const made = answersTable(order, [answers]);
    table(made);
    for (const { rows, columns } of Object.values(made.lists)) table({ columns, rows: rows(answers) });
  }
});
