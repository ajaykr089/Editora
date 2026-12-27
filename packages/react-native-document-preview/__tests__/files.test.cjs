// Reading files: what they are, their text, and how they get to the phone.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { afterEach, test } = require('node:test');
const { detectKind, languageOf, pictureType } = require('../dist/cjs/kind.js');
const { decodeText, parseTable } = require('../dist/cjs/text.js');
const { loadFile } = require('../dist/cjs/load.js');

const utf8 = (text) => new Uint8Array(Buffer.from(text));
const latin = (text) => new Uint8Array(Buffer.from(text, 'latin1'));

test('knows a file by its bytes first, then by its name, then by its type', () => {
  const pdf = new Uint8Array(readFileSync(join(__dirname, 'fixtures/guide.pdf')).subarray(0, 2000));
  assert.equal(detectKind(pdf, 'photo.png', 'image/png'), 'pdf');
  assert.equal(detectKind(latin('\n\n%PDF-1.7'), undefined, 'application/octet-stream'), 'pdf');
  assert.equal(detectKind(latin('\x89PNG\r\n\x1a\n'), 'a.txt'), 'image');
  assert.equal(detectKind(latin('PK\x03\x04'), 'a.docx'), 'word');
  assert.equal(detectKind(latin('PK\x03\x04 [Content_Types].xml word/document.xml')), 'word');
  assert.equal(detectKind(latin('PK\x03\x04'), 'a.xlsx'), undefined);
  assert.equal(detectKind(latin('\xd0\xcf\x11\xe0'), 'old.doc'), 'word');
  assert.equal(detectKind(latin('\xd0\xcf\x11\xe0'), 'old.xls'), undefined);
  assert.equal(detectKind(utf8('# Hi'), 'README.md', 'text/plain'), 'markdown');
  assert.equal(detectKind(utf8('a,b'), 'x', 'text/csv; charset=utf-8'), 'table');
  assert.equal(detectKind(utf8('{}'), 'x', 'application/json'), 'code');
  assert.equal(detectKind(utf8('x'), 'main.py'), 'code');
  assert.equal(detectKind(utf8('<!DOCTYPE html><p>'), undefined), 'html');
  assert.equal(detectKind(utf8('hello')), 'text');
  assert.equal(detectKind(utf8('BMX is a sport')), 'text');
  assert.equal(detectKind(latin('ab\0cd'), 'x.bin'), undefined);
  assert.equal(detectKind(latin('\xff\xfeh\0i\0'), 'x.txt'), 'text');
  assert.equal(detectKind(utf8('{\\rtf1 x}'), 'a.rtf'), undefined);
  assert.equal(detectKind(latin('ID3'), 'a.mp3', 'audio/mpeg'), undefined);
  assert.equal(detectKind(utf8('nothing here'), 'a.pdf'), 'pdf');
  assert.equal(pictureType(latin('RIFF1234WEBP')), 'image/webp');
  assert.equal(languageOf('a/b.TSX'), 'tsx');
});

test('reads text in UTF-8, UTF-16 and as older Windows programs write it', () => {
  for (const text of ['', 'a', 'é', '日本語😀 x', 'a\nb', `${'x'.repeat(9000)}é`, 'ü'.repeat(9000)]) assert.equal(decodeText(utf8(text)), text);
  assert.equal(decodeText(utf8('\ufeffbom\r\nb\rc')), 'bom\nb\nc');
  assert.equal(decodeText(latin('\xff\xfeh\0i\0')), 'hi');
  assert.equal(decodeText(latin('\xfe\xff\0h\0i')), 'hi');
  assert.equal(decodeText(latin('caf\xe9')), 'café');
  assert.equal(decodeText(latin('\x93quoted\x94 \x80')), '“quoted” €');
  assert.equal(decodeText(latin('c\xe2\x82')), 'c', 'cut off in the middle of a letter');
});

test('reads tables with any separator, quotes and lines in a cell', () => {
  assert.deepEqual(parseTable('a;b\n1,5;2\n\n"x;""y""";z\n'), [['a', 'b'], ['1,5', '2'], ['x;"y"', 'z']]);
  assert.deepEqual(parseTable('a,b,\nc,,d'), [['a', 'b', ''], ['c', '', 'd']]);
  assert.deepEqual(parseTable('a\tb, c\n1\t2'), [['a', 'b, c'], ['1', '2']]);
  assert.deepEqual(parseTable('a,"two\nlines"\n'), [['a', 'two\nlines']]);
  assert.deepEqual(parseTable('size,part\n5" pipe,x'), [['size', 'part'], ['5" pipe', 'x']]);
  assert.deepEqual(parseTable('a, b\nc', 'x.tsv'), [['a, b'], ['c']]);
  assert.deepEqual(parseTable('"never closed,1\n2'), [['never closed,1\n2']]);
});

// A phone's XMLHttpRequest: `answer` says what the server does.
let answer;
let requests = [];
const blobOf = (bytes) => ({ size: bytes.length, type: 'application/octet-stream', isClosed: false, slice: (from, to) => blobOf(bytes.subarray(from, to)), close() { this.isClosed = true; }, bytes });
class Request {
  headers = {};
  status = 0;
  open(method, url) { this.url = url; }
  setRequestHeader(name, value) { this.headers[name] = value; }
  getResponseHeader() { return this.disposition ?? null; }
  abort() { this.isAborted = true; }
  send() { requests.push(this); setTimeout(() => answer(this)); }
}
Object.assign(globalThis, {
  XMLHttpRequest: Request,
  FileReader: class { readAsText(blob) { setTimeout(() => { this.result = blob.bytes.includes(0xe9) ? null : Buffer.from(blob.bytes).toString(); this.onload(); }); } readAsDataURL(blob) { setTimeout(() => { if (blob.bytes.isBroken) return this.onerror(); this.result = `data:x/y;base64,${Buffer.from(blob.bytes).toString('base64')}`; this.onload(); }); } },
});
afterEach(() => { requests = []; });
const load = (source, options) => loadFile(source, { maxSize: 5e6, ...options }).file;
const sends = (bytes, more = {}) => (request) => { Object.assign(request, { status: 200, response: blobOf(bytes), ...more }); request.onload(); };

test('gets a file from a server in parts, with headers, progress and its real name', async () => {
  const bytes = new Uint8Array(4e6).map((_, index) => index * 7);
  const seen = [];
  answer = (request) => {
    request.onprogress({ lengthComputable: true, loaded: 1e6, total: 4e6 });
    request.onprogress({ lengthComputable: false, loaded: 2e6, total: 0 });
    sends(bytes, { disposition: `attachment; filename="x.pdf"; filename*=UTF-8''M%C3%BCller%20%281%29.pdf` })(request);
  };
  const file = await load({ uri: 'https://example.com/get?id=1', headers: { Authorization: 'x' } }, { onProgress: (part) => seen.push(part) });
  assert.deepEqual(seen, [0.25, null]);
  assert.equal(requests[0].headers.Authorization, 'x');
  assert.equal(file.name, 'Müller (1).pdf');
  assert.equal(file.uri, undefined);
  assert.deepEqual(await file.bytes(), bytes);
  assert.equal(await file.text(3000), null, 'not text');
  assert.deepEqual(new Uint8Array(Buffer.from(await file.read(3, 9), 'base64')), bytes.slice(3, 9));
});

test('takes the name from the address, and a file of the phone as it is', async () => {
  answer = sends(utf8('x'));
  assert.equal((await load('https://example.com/a/My%20file.pdf?x=/y#z')).name, 'My file.pdf');
  assert.equal((await load('https://example.com')).name, undefined);
  assert.equal((await load('https://example.com/100%.txt')).name, '100%.txt');
  answer = sends(utf8('x'), { status: 0 });
  const file = await load('/data/user/a.txt');
  assert.equal(await file.text(1), 'x');
  assert.equal(requests.at(-1).url, 'file:///data/user/a.txt');
  assert.deepEqual([file.name, file.uri], ['a.txt', 'file:///data/user/a.txt']);
});

test('takes bytes, text, base64 and data addresses without asking for anything', async () => {
  const text = async (source) => decodeText(await (await load(source)).bytes());
  assert.equal(await text({ data: 'é 😀 %41' }), 'é 😀 %41');
  assert.equal(await text({ data: 'half \ud83d' }), 'half \ufffd');
  assert.equal(await text({ data: utf8('ab').buffer }), 'ab');
  assert.equal(await text({ base64: ' data:text/plain;base64,aGk=\n'.trim() }), 'hi');
  assert.equal(await text('data:text/plain;charset=utf-8;base64,aGk='), 'hi');
  assert.equal(await text('data:text/plain,h%C3%A9,x'), 'hé,x');
  assert.equal((await load('data:text/csv,a')).type, 'text/csv');
  assert.equal(requests.length, 0);
});

test('says what went wrong', async () => {
  const fails = (source, code, options) => assert.rejects(load(source, options), (error) => error.name === 'PreviewError' && error.code === code);
  answer = (request) => { Object.assign(request, { status: 404 }); request.onload(); };
  await assert.rejects(load('https://example.com/a'), { code: 'http', status: 404 });
  answer = (request) => request.onerror();
  await fails('https://example.com/a', 'network');
  answer = (request) => request.ontimeout();
  await fails('https://example.com/a', 'network');
  answer = (request) => request.onprogress({ lengthComputable: true, loaded: 1, total: 1e9 });
  await fails('https://example.com/a', 'too-large');
  assert.equal(requests.at(-1).isAborted, true, 'it is not loaded to the end first');
  let blob;
  answer = (request) => { blob = blobOf(new Uint8Array(100)); Object.assign(request, { status: 200, response: blob }); request.onload(); };
  await fails('https://example.com/a', 'too-large', { maxSize: 10 });
  assert.equal(blob.isClosed, true);
  await fails({ data: new Uint8Array(11) }, 'too-large', { maxSize: 10 });
});
