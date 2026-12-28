// Compression and text, against what Node has.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { deflateRawSync, inflateRawSync, constants } = require('node:zlib');
const { ZipWriter, openZip, inflate } = require('../dist/cjs/files/zip.js');
const { utf8, decode, decodeAny } = require('../dist/cjs/files/bytes.js');
const { run, runNow } = require('../dist/cjs/files/work.js');

let seed = 7;
const random = (below) => (seed = (seed * 48271) % 2147483647) % below;
const noise = (length, signs) => Array.from({ length }, () => signs[random(signs.length)]).join('');
const texts = {
  nothing: '', letter: 'a', same: 'a'.repeat(200000), noise: noise(150000, 'abcdefghijklmnopqrstuvwxyz0123456789é€😀'.match(/./gu)),
  sheet: Array.from({ length: 9000 }, (_, row) => `<row r="${row}"><c r="A${row}" s="1"><v>${random(9999) / 100}</v></c><c r="B${row}" t="s"><v>${random(50)}</v></c></row>`).join(''),
  // A repeat from just inside and just outside the 32 KB that can be reached.
  far: ['x', 'y'].map((sign, at) => noise(32768 + at - 40, '0123456789').replace(/^.{40}/, (part) => part) + sign).join('') + 'The end of the line, again and again. '.repeat(3000),
};

test('what is packed can be unpacked by Node and by the grid', () => {
  for (const [name, text] of Object.entries(texts)) {
    const zip = new ZipWriter();
    zip.file('a/first.txt', 'first');
    zip.begin('ü.txt');
    // In uneven pieces, as a table is written.
    for (let at = 0; at < text.length; ) { const size = 1 + random(9000); zip.write(text.slice(at, at + size)); at += size; }
    const bytes = zip.finish();
    if (/[\ud800-\udfff]/.test(text)) continue;
    const view = new DataView(bytes.buffer);
    const from = 30 + 11 + view.getUint32(18, true);
    assert.equal(view.getUint32(from, true), 0x04034b50);
    const packed = bytes.subarray(from + 30 + 6, from + 36 + view.getUint32(from + 18, true));
    assert.equal(inflateRawSync(packed).toString(), text, name);
    assert.equal(runNow(openZip(bytes, 1e8).text('Ü.txt'.toLowerCase())), text, name);
  }
});

test('the check sum and the size are right', () => {
  const zip = new ZipWriter();
  zip.file('check', '123456789');
  const view = new DataView(zip.finish().buffer);
  assert.equal(view.getUint32(14, true), 0xcbf43926);
  assert.equal(view.getUint32(22, true), 9);
});

test('text with signs outside the first plane is written whole', () => {
  const zip = new ZipWriter();
  zip.file('a', texts.noise);
  assert.equal(runNow(openZip(zip.finish(), 1e8).text('a')), texts.noise);
});

test('tables become much smaller', () => {
  const zip = new ZipWriter();
  zip.file('a', texts.sheet);
  const { length } = zip.finish();
  const node = deflateRawSync(Buffer.from(texts.sheet)).length;
  assert.ok(length < texts.sheet.length / 4 && length < node * 1.8, `${length}, Node ${node}, of ${texts.sheet.length}`);
});

test('every kind of packing that other programs use is read', () => {
  for (const [name, text] of Object.entries(texts)) {
    const bytes = Buffer.from(text);
    for (const options of [{ level: 0 }, { level: 1 }, { level: 9 }, { strategy: constants.Z_FIXED }, { strategy: constants.Z_HUFFMAN_ONLY }, { strategy: constants.Z_RLE }]) {
      const read = runNow(inflate(new Uint8Array(deflateRawSync(bytes, options)), bytes.length));
      assert.ok(Buffer.from(read).equals(bytes), `${name} ${JSON.stringify(options)}`);
    }
  }
});

test('damaged files are refused and never hang', () => {
  const good = deflateRawSync(Buffer.from(texts.sheet));
  const { length } = texts.sheet;
  assert.throws(() => runNow(inflate(new Uint8Array(good.subarray(0, 5000)), length)), { code: 'damaged' });
  assert.throws(() => runNow(inflate(new Uint8Array(good), length - 1)), { code: 'damaged' });
  assert.throws(() => runNow(inflate(new Uint8Array(good), length + 1)), { code: 'damaged' });
  for (let turn = 0; turn < 300; turn++) {
    const bad = new Uint8Array(good);
    bad[random(bad.length)] ^= 1 << random(8);
    try { runNow(inflate(bad, length)); } catch (error) { assert.equal(error.code, 'damaged'); }
  }
});

test('a small file that says it is huge is refused', () => {
  const zip = new ZipWriter();
  zip.file('a', texts.same);
  assert.throws(() => runNow(openZip(zip.finish(), 1000).text('a')), { code: 'too-large' });
});

test('text is read in the ways programs save it', () => {
  const text = 'Zoë €5 😀 مرحبا';
  assert.deepEqual(utf8(text), new Uint8Array(Buffer.from(text)));
  assert.deepEqual(utf8('\ud800x'), new Uint8Array(Buffer.from('\ufffdx')));
  assert.equal(runNow(decodeAny(new Uint8Array(Buffer.from(`\ufeff${text}`)))), text);
  assert.equal(runNow(decodeAny(new Uint8Array(Buffer.from(`\ufeff${text}`, 'utf16le')))), text);
  assert.equal(runNow(decodeAny(new Uint8Array(Buffer.from(`\ufeff${text}`, 'utf16le').swap16()))), text);
  assert.equal(runNow(decodeAny(Uint8Array.from([0x5a, 0x6f, 0xeb, 0x20, 0x80, 0x35]))), 'Zoë €5');
  assert.equal(runNow(decode(Uint8Array.from([0x61, 0xff, 0x62]), true)), 'a\ufffdb');
  assert.equal(runNow(decode(Uint8Array.from([0xed, 0xa0, 0x80]))), undefined);
  assert.equal(runNow(decode(utf8(texts.noise))), texts.noise);
});

test('long work lets the app draw, tells how far it is and can be stopped', async () => {
  function* work() { for (let at = 0; at < 60; at++) { const until = Date.now() + 5; while (Date.now() < until); yield at / 60; } return 'done'; }
  const told = [];
  let turns = 0;
  const timer = setInterval(() => turns++, 1);
  const start = Date.now();
  assert.equal(await run(work(), { onProgress: (done) => told.push(done) }), 'done');
  clearInterval(timer);
  // A busy computer needs longer, and then more is told.
  const most = (Date.now() - start) / 100 + 3;
  assert.ok(turns >= 8, `${turns}`);
  assert.ok(told.length >= 3 && told.length <= most && told.at(-1) === 1 && told.every((done, at) => !at || done > told[at - 1]), `${told}`);
  const signal = { aborted: false };
  setTimeout(() => (signal.aborted = true), 30);
  await assert.rejects(run(work(), { signal }), { code: 'cancelled' });
});
