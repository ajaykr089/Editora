const assert = require('node:assert/strict');
const { test } = require('node:test');
const { join } = require('node:path');
const Module = require('node:module');
const native = new Proxy({ Platform: { OS: 'ios' }, I18nManager: { isRTL: false } }, { get: (target, key) => target[key] ?? (() => null) });
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'react-native' ? native : load.call(this, request, ...rest); };
const { finder, findInBlocks, withActive } = require('../dist/cjs/find.js');
const { linesOf, piecesOf } = require('../dist/cjs/Lines.js');
const { columnsOf } = require('../dist/cjs/Table.js');
const { detail, fitted, held, zoomed, WHOLE } = require('../dist/cjs/zoom.js');
const { parseContent } = require('@editora/react-native-viewer');

const all = (text, query, options) => (finder(query, options)?.(text) ?? []).map(({ from, to }) => text.slice(from, to));
test('finds a text however it is written', () => {
  assert.deepEqual(all('Heron, HERON, herons', 'heron'), ['Heron', 'HERON', 'heron']);
  assert.deepEqual(all('Heron, HERON', 'HERON', { matchCase: true }), ['HERON']);
  assert.deepEqual(all('Café CAFE cafe\u0301!', 'café'), ['Café', 'CAFE', 'cafe\u0301']);
  assert.deepEqual(all('two\n  words', 'two words'), ['two\n  words']);
  assert.deepEqual(all('a.b axb', 'a.b'), ['a.b']);
  assert.deepEqual(all('😀 İstanbul x', 'x'), ['x'], 'letters that change their length');
  assert.deepEqual(all('heron herons über', 'heron', { wholeWords: true }), ['heron']);
  assert.deepEqual(all('übermut über', 'über', { wholeWords: true }), ['über']);
  assert.deepEqual(all('日本。日本語', '日本', { wholeWords: true }), ['日本']);
  assert.equal(finder('   '), null);
});

const colors = { found: [1, 1, 1, 1], active: [2, 2, 2, 1] };
const marks = (blocks) => JSON.stringify(blocks).split('"background":[').slice(1).map((part) => Number(part[0]));
test('marks what is found everywhere in a document, also over two runs', () => {
  const blocks = parseContent('<p>A her<b>on</b> and a heron</p><p>none</p><ul><li>heron</li></ul><blockquote><p>heron</p></blockquote><table><tr><td>heron</td></tr></table><pre><code>heron</code></pre>');
  const { blocks: marked, at, code } = findInBlocks(blocks, finder('heron'), 1, colors);
  assert.deepEqual(at, [0, 0, 2, 3, 4, 5]);
  assert.deepEqual(marks(marked), [1, 1, 2, 1, 1, 1]);
  assert.equal(marked[1], blocks[1], 'what did not change is the same object');
  assert.equal(code.has(blocks[5]), true);
  assert.equal(marked[0].runs.map((run) => run.text).join(''), 'A heron and a heron');
  assert.deepEqual(marks(blocks), [], 'the document itself stays as it was');
});

test('cuts text into lines, with their numbers, colors and marks', () => {
  assert.deepEqual(linesOf('a\n\nb\n').map((line) => [line.number, line.text]), [[1, 'a'], [2, ''], [3, 'b']]);
  assert.deepEqual(linesOf('').map((line) => line.text), ['']);
  const long = `${'x'.repeat(3000)}\nend`;
  const lines = linesOf(long);
  assert.deepEqual(lines.map((line) => line.number), [1, undefined, undefined, 2]);
  assert.equal(lines.slice(0, 3).map((line) => line.text).join(''), 'x'.repeat(3000));
  assert.equal(linesOf('😀'.repeat(2000)).map((line) => line.text).join(''), '😀'.repeat(2000));
  assert.ok(linesOf('😀'.repeat(2000)).every((line) => line.text.isWellFormed?.() ?? true));
  const [, second] = linesOf('/* a\nb */ const c = 1;', 'js');
  assert.deepEqual(second.tokens.slice(0, 1), [{ text: 'b */', kind: 'comment' }]);
  const pieces = piecesOf([{ text: 'const', kind: 'keyword' }, { text: ' abc' }], [{ from: 3, to: 7 }], 0);
  assert.deepEqual(pieces, [{ text: 'con', kind: 'keyword' }, { text: 'st', kind: 'keyword', mark: 'active' }, { text: ' a', mark: 'active' }, { text: 'bc' }]);
});

test('gives columns the width of what they hold', () => {
  const [name, price, empty] = columnsOf([['Name', 'Price', ''], ['Oak', '$1,200.50'], ['A much longer name than that, really', '-3 %']], 8);
  assert.equal(name.isNumber, false);
  assert.equal(price.isNumber, true);
  assert.equal(name.width, 280);
  assert.ok(columnsOf([['Remark'], ...Array(100).fill(['']), ['x'.repeat(66)]], 8)[0].width > 180, 'a rare long cell does not get a line for each letter');
  // One longer name among short ones is not cut in two.
  assert.ok(columnsOf([['Who'], ...Array(30).fill(['Ana']), ['Hannah']], 8)[0].width >= 7 * 8 + 26);
  assert.deepEqual(empty, { width: 56, isNumber: false });
  assert.equal(columnsOf([Array(500).fill('x')], 8).length, 60);
});

test('zooms a picture around the fingers and keeps it in view', () => {
  const view = { width: 400, height: 800 };
  const shown = fitted({ width: 4000, height: 2000 }, view);
  assert.deepEqual(shown, { width: 400, height: 200 });
  assert.deepEqual(fitted({ width: 20, height: 10 }, view), { width: 20, height: 10 });
  const place = zoomed(WHOLE, 2, { x: 100, y: 20 });
  assert.deepEqual(place, { zoom: 2, x: -100, y: -20 });
  assert.deepEqual(held(place, shown, view), { zoom: 2, x: -100, y: 0 });
  assert.deepEqual(held({ zoom: 2, x: 900, y: 0 }, shown, view), { zoom: 2, x: 200, y: 0 });
  assert.equal(zoomed(WHOLE, 0.2, { x: 0, y: 0 }).zoom, 1);
});

test('decodes a zoomed picture as large as is needed, and never larger than a phone can draw', () => {
  const view = { width: 400, height: 800 };
  const sizeAt = (picture, zoom, isAndroid = false) => detail(picture, fitted(picture, view), zoom, 3, isAndroid);
  const photo = { width: 4000, height: 3000 };
  assert.equal(sizeAt(photo, 1), 1);
  assert.equal(sizeAt(photo, 1.05), 1);
  assert.equal(sizeAt(photo, 1.6), 2);
  assert.equal(sizeAt(photo, 2), 2);
  assert.ok(Math.abs(sizeAt(photo, 8) - 4000 / 1200) < 0.001, 'no larger than it is');
  assert.equal(sizeAt({ width: 900, height: 900 }, 5), 1, 'everything there is was drawn already');
  const huge = { width: 6000, height: 8000 };
  const dots = (picture, zoom, isAndroid) => { const fit = fitted(picture, view); return fit.width * fit.height * (3 * sizeAt(picture, zoom, isAndroid)) ** 2; };
  assert.ok(dots(huge, 8, false) <= 24.1e6 && dots(huge, 8, false) > 20e6);
  // Android decodes a half, a quarter, an eighth of the size: whichever is nearest to what was asked for.
  for (const picture of [huge, { width: 12000, height: 9000 }, { width: 3000, height: 20000 }, photo]) {
    const share = (sizeAt(picture, 8, true) * fitted(picture, view).width * 3) / picture.width;
    let every = 1;
    while (share <= (4 / 3) / (every * 2)) every *= 2;
    assert.ok((picture.width * picture.height) / every ** 2 <= 24e6, JSON.stringify({ picture, share, every }));
  }
});

test('a line of text starts at the side of its own script', () => {
  const { sideOf } = require('../dist/cjs/mono.js');
  const native = require('react-native');
  for (const isRTL of [false, true]) {
    native.I18nManager.isRTL = isRTL;
    const [start, end] = isRTL ? ['right', 'left'] : ['left', 'right'];
    for (const text of ['Heron', '12. Heron مالك', '日本語', 'ελ', '']) assert.equal(sideOf(text), start, text);
    for (const text of ['مالك الحزين', '- 12 שלום heron']) assert.equal(sideOf(text), end, text);
  }
  native.I18nManager.isRTL = false;
});

test('reads how large a picture is from its file', async () => {
  const { pictureSize } = require('../dist/cjs/pictureSize.js');
  const reads = [];
  const sizeOf = (...parts) => {
    const bytes = Buffer.concat(parts.map((part) => (typeof part === 'string' ? Buffer.from(part, 'latin1') : Buffer.from(part))));
    reads.length = 0;
    return pictureSize({ size: bytes.length, read: async (from, to) => { assert.equal(from % 3, 0); reads.push(from); return bytes.subarray(from, to).toString('base64'); } });
  };
  const rest = Buffer.alloc(40);
  const two = (value) => [value >> 8, value & 255];
  const landscape = { width: 4032, height: 3024 };
  assert.deepEqual(await sizeOf('\x89PNG\r\n\x1a\n\0\0\0\rIHDR', [0, 0, ...two(4032), 0, 0, ...two(3024)], rest), landscape);
  assert.deepEqual(await sizeOf('GIF89a', [0xc0, 0x0f, 0xd0, 0x0b], rest), landscape);
  // Rows from the top down have a height below zero.
  assert.deepEqual(await sizeOf('BM', Buffer.alloc(12), [40, 0, 0, 0, 0xc0, 0x0f, 0, 0, 0x30, 0xf4, 0xff, 0xff], rest), landscape);
  const webp = (kind, ...parts) => sizeOf('RIFF\0\0\0\0WEBP', kind, [0, 0, 0, 0], ...parts, rest);
  assert.deepEqual(await webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0xc0, 0x0f, 0xd0, 0x0b]), landscape);
  assert.deepEqual(await webp('VP8X', [0, 0, 0, 0, 0xbf, 0x0f, 0, 0xcf, 0x0b, 0]), landscape);
  const packed = 4031 | (3023 << 14);
  assert.deepEqual(await webp('VP8L', [0x2f, packed & 255, (packed >> 8) & 255, (packed >> 16) & 255, packed >>> 24]), landscape);

  const part = (kind, body) => Buffer.concat([Buffer.from([0xff, kind, ...two(body.length + 2)]), Buffer.from(body)]);
  const frame = part(0xc2, [8, ...two(3024), ...two(4032), 3, ...Buffer.alloc(9)]);
  const start = [0xff, 0xd8];
  const exif = (way, isLittle) => {
    const body = Buffer.alloc(40);
    body.write('Exif\0\0', 'latin1');
    const [n2, n4] = isLittle ? ['writeUInt16LE', 'writeUInt32LE'] : ['writeUInt16BE', 'writeUInt32BE'];
    body.write(isLittle ? 'II' : 'MM', 6); body[n2](42, 8); body[n4](8, 10); body[n2](1, 14); body[n2](0x0112, 16); body[n2](3, 18); body[n4](1, 20); body[n2](way, 24);
    return part(0xe1, body);
  };
  assert.deepEqual(await sizeOf(start, frame, rest), landscape);
  for (const isLittle of [true, false]) {
    assert.deepEqual(await sizeOf(start, exif(6, isLittle), frame, rest), { width: 3024, height: 4032 }, 'held upright');
    assert.deepEqual(await sizeOf(start, exif(3, isLittle), frame, rest), landscape);
  }
  // Behind color profiles, a small picture and empty bytes, without reading all of them.
  assert.deepEqual(await sizeOf(start, part(0xe0, Buffer.alloc(14)), part(0xe2, Buffer.alloc(60000)), part(0xe2, Buffer.alloc(60000)), [0xff, 0xff], frame, rest), landscape);
  assert.ok(reads.length <= 5, `${reads}`);
  for (const strange of [[start], [start, [0xff, 0xda, 0, 9], rest], [start, 'nothing', rest], [start, [0xff, 0xe0, 0, 0], rest], ['\0\0\0\x18ftypheic', rest], ['\x89PNG'], [start, part(0xe1, Buffer.from('Exif\0\0II*\0\xff\xff\xff\xff and more of it', 'latin1'))]]) assert.equal(await sizeOf(...strange), null);
});

test('a step to the next match only changes the blocks it leaves and gets to', () => {
  const colors = { found: [1, 1, 1, 1], active: [2, 2, 2, 1] };
  const blocks = parseContent('<p>heron one</p><p>nothing</p><ul><li>a heron and a heron</li></ul><table><tr><td>heron</td></tr></table>');
  const find = finder('heron');
  const marked = findInBlocks(blocks, find, -1, colors);
  assert.deepEqual(marked.at, [0, 2, 2, 3]);
  for (let active = 0; active < 4; active += 1) {
    const shown = withActive(blocks, marked, find, active, colors);
    assert.deepEqual(shown, findInBlocks(blocks, find, active, colors).blocks);
    assert.deepEqual(shown.map((block, index) => block !== marked.blocks[index]), [0, 1, 2, 3].map((index) => index === marked.at[active]));
  }
  assert.equal(withActive(blocks, findInBlocks(blocks, finder('stork'), -1, colors), finder('stork'), 0, colors)[0], blocks[0]);
});
