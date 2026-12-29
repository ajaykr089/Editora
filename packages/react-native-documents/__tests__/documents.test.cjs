const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const zlib = require('node:zlib');
const { buildSync } = require('esbuild');
const { onPhone } = require('./phone.cjs');

/** The stand-ins on their own: the package does not export them. */
const shims = { exports: {} };
new Function('module', 'exports', buildSync({ entryPoints: [join(__dirname, '../src/shims.ts')], bundle: true, format: 'cjs', target: 'es2020', platform: 'browser', write: false }).outputFiles[0].text)(shims, shims.exports);

const dist = join(__dirname, '../dist/cjs');
let api;
const phone = (work) => onPhone(() => work((api ??= require(join(dist, 'index.js')))));

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** The files in a zip, read with Node's own zlib. */
function unzip(bytes) {
  const data = Buffer.from(bytes);
  const files = {};
  for (let at = data.readUInt32LE(data.length - 6); data.readUInt32LE(at) === 0x02014b50; ) {
    const [size, name, extra, note, start] = [data.readUInt32LE(at + 20), data.readUInt16LE(at + 28), data.readUInt16LE(at + 30), data.readUInt16LE(at + 32), data.readUInt32LE(at + 42)];
    const from = start + 30 + data.readUInt16LE(start + 26) + data.readUInt16LE(start + 28);
    const content = zlib.inflateRawSync(data.subarray(from, from + size));
    if (zlib.crc32) assert.equal(zlib.crc32(content), data.readUInt32LE(at + 16)); // Node 22 and later.
    files[data.toString('utf8', at + 46, at + 46 + name)] = content;
    at += 46 + name + extra + note;
  }
  return files;
}
const documentXml = (file) => unzip(file.data)['word/document.xml'].toString();

/** What a PDF draws, as the bytes of its content streams. */
function pdfContent(bytes) {
  const data = Buffer.from(bytes);
  let out = '';
  for (let at = data.indexOf('stream\n'); at >= 0; at = data.indexOf('stream\n', at + 7)) {
    if (data.toString('latin1', at - 3, at) === 'end') continue;
    try {
      out += zlib.inflateSync(data.subarray(at + 7, data.indexOf('endstream', at))).toString('latin1');
    } catch {
      // Not compressed, or a picture.
    }
  }
  return out;
}

test('a Word file has the text, headings, lists, table, picture and link', async () => {
  const html = `<h1>Café 😀 नमस्ते</h1><p>Hello <strong>bold</strong> <a href="https://example.com/a b">link</a></p>
    <ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>Done</p></li></ul>
    <table><tr><th>Name</th></tr><tr><td>Asha</td></tr></table><p><img src="${PNG}" alt="A dot"></p>`;
  const file = await phone((docs) => docs.exportWord(html, { author: 'Asha' }));
  assert.equal(file.name, 'Café 😀 नमस्ते.docx');
  assert.match(file.mimeType, /wordprocessingml/);
  assert.deepEqual(file.warnings, []);
  const files = unzip(file.data);
  const xml = files['word/document.xml'].toString();
  for (const part of ['Café 😀 नमस्ते', 'Heading1', '<w:b/>', 'Done', '<w:tbl>', 'A dot']) assert.ok(xml.includes(part), part);
  assert.ok(files['word/_rels/document.xml.rels'].toString().includes('https://example.com/a%20b'));
  assert.ok(Object.keys(files).some((name) => /media\/.*png/.test(name)));
  assert.ok(files['docProps/core.xml'].toString().includes('Asha'));
});

test('a Word file reads back as the same document', async () => {
  const html = '<h2>Title</h2><p>One <em>two</em></p><ul data-type="checklist"><li data-type="checklist-item" data-checked="false">Buy</li><li data-type="checklist-item" data-checked="true">Sold</li></ul><ol><li>a</li></ol>';
  const back = await phone(async (docs) => docs.importDocument({ data: (await docs.exportWord(html)).data }));
  assert.equal(back.format, 'word');
  assert.equal(back.html, html);
  assert.ok(Math.abs(back.layout.page.width - 595.3) < 1);
});

test('comments go to Word and come back, with new ids when theirs are taken', async () => {
  const html = '<p>Look at <span id="c1-anchor" class="rte-comment-anchor" data-comment-id="c1">this</span></p>';
  const comments = [{ id: 'c1', anchorId: 'c1-anchor', author: { name: 'Ben' }, text: 'Why?', createdAt: '2026-01-02T03:04:05.000Z', resolved: false, replies: [{ author: { name: 'Asha' }, text: 'Because', createdAt: '2026-01-02T04:04:05.000Z' }] }];
  const { data } = await phone((docs) => docs.exportWord(html, { comments }));
  const first = await phone((docs) => docs.importWord(data));
  assert.equal(first.comments[0].text, 'Why?');
  assert.equal(first.comments[0].replies[0].author.name, 'Asha');
  assert.ok(first.html.includes(`data-comment-id="${first.comments[0].id}"`));

  const taken = [first.comments[0].id];
  const second = await phone((docs) => docs.importWord(data, { takenCommentIds: taken }));
  const [thread] = second.comments;
  assert.notEqual(thread.id, taken[0]);
  assert.ok(second.html.includes(`id="${thread.anchorId}"`) && second.html.includes(`data-comment-id="${thread.id}"`));
});

test('suggestions are written as accepted', async () => {
  const html = '<p>The <ins data-track-change="insert">new</ins> <del data-track-change="delete">old</del> text</p><p data-track-change="block-delete">gone</p>';
  const file = await phone((docs) => docs.exportWord(html));
  const xml = documentXml(file);
  assert.ok(xml.includes('new') && !xml.includes('old') && !xml.includes('gone'));
  assert.ok(file.warnings.some((warning) => /^3 suggested changes were written as if accepted$/.test(warning)));
});

test('formulas, videos, collapsible sections and captions become text', async () => {
  const html = `<p><span data-math-formula="a > b" data-math-format="latex"><math>x</math></span></p>
    <iframe src="https://youtu.be/x" title="Launch"></iframe><video src="blob:x"></video>
    <details><summary>More</summary><p>inside</p></details><table><caption>Sales</caption><tr><td>1</td></tr></table>`;
  const { markdown, warnings } = await phone((docs) => docs.toMarkdown(html));
  assert.match(markdown, /a (\\)?> b/);
  assert.match(markdown, /\[Launch\]\(https:\/\/youtu\.be\/x\)/);
  assert.match(markdown, /\*\*More\*\*\n\ninside\n\nSales/);
  assert.equal(warnings.length, 4); // The fourth: a Markdown table needs a header row.
});

test('links to a place inside the document reach the paragraph it is in', async () => {
  const html = '<p><a href="#there">go</a></p><p>x <span id="there">target</span></p><ul><li id="item">one</li></ul><p><a href="#item">item</a></p>';
  const file = await phone((docs) => docs.exportWord(html));
  assert.equal((documentXml(file).match(/<w:hyperlink w:anchor=/g) ?? []).length, 2);
  assert.deepEqual(file.warnings, []);
});

test('a footnote number links to its note, and the arrow back is left out', async () => {
  const html = '<p>See<sup class="rte-footnote-ref" data-footnote-id="fn1">1</sup></p><section class="rte-footnotes"><ol><li id="fn1"><div class="rte-footnote-content">The note.</div><a class="rte-footnote-backref" href="#ref-fn1">↩</a></li></ol></section>';
  const file = await phone((docs) => docs.exportWord(html));
  const xml = documentXml(file);
  assert.ok(/<w:hyperlink w:anchor="fn1"/.test(xml) && /<w:bookmarkStart[^>]*w:name="fn1"/.test(xml) && !xml.includes('↩'));
  assert.deepEqual(file.warnings, []);
});

test('a PDF has pages, text, a title, a link and a picture', async () => {
  const photo = readFileSync(join(__dirname, 'photo.jpg')).toString('base64');
  const html = `<h1>Report</h1><p>Body text <a href="https://Example.com">site</a> <a href="/pricing">price</a></p><p><img src="data:image/jpeg;base64,${photo}" alt="Photo"></p><div class="rte-page-break" data-type="page-break"></div><p>Next</p>`;
  const file = await phone((docs) => docs.exportPdf(html, { pageNumbers: true, baseUrl: 'https://example.com/docs/' }));
  assert.equal(file.name, 'Report.pdf');
  assert.equal(file.pageCount, 2);
  assert.deepEqual(file.unreadable, { missing: [], unshaped: [], reversed: [] });
  assert.deepEqual(file.warnings, []);
  const raw = Buffer.from(file.data).toString('latin1');
  assert.ok(raw.startsWith('%PDF-') && raw.includes('/DCTDecode'));
  // Links and the like are packed together, as pages are.
  assert.ok(pdfContent(file.data).includes('(https://example.com/)') && pdfContent(file.data).includes('(https://example.com/pricing)'));
  assert.ok(pdfContent(file.data).includes(`<${Buffer.from('Report').toString('hex')}>`));
});

test('a PDF keeps transparent pictures, drawings, formulas and web fonts', async () => {
  // Two pixels: red, half transparent, and green.
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    return out;
  };
  const png = Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', Buffer.from([0, 0, 0, 2, 0, 0, 0, 1, 8, 6, 0, 0, 0])),
    chunk('IDAT', zlib.deflateSync(Buffer.from([0, 255, 0, 0, 128, 0, 255, 0, 255]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  const font = new Uint8Array(readFileSync(join(require.resolve('katex'), '../fonts/KaTeX_Main-Regular.woff')));
  const packed = new Uint8Array(readFileSync(join(require.resolve('katex'), '../fonts/KaTeX_Main-Regular.woff2')));
  const html = `<p>Hi <img src="data:image/png;base64,${png.toString('base64')}" alt="Dots"></p><p><svg viewBox="0 0 9 9"><path d="M1 2L3 4" stroke="#00f"/></svg></p><p><math><mfrac><mi>a</mi><mi>b</mi></mfrac></math></p>`;
  const file = await phone((docs) => docs.exportPdf(html, { fonts: { body: { regular: font } } }));
  const content = pdfContent(file.data);
  assert.ok(content.includes('\xff\x00\x00\x00\xff\x00') && content.includes('\x80\xff'));
  assert.ok(content.includes('1 2 m 3 4 l'));
  assert.ok(content.includes('/Formula'));
  assert.ok(content.includes('KaTeX_Main'));
  // WOFF2 is unpacked by the library itself: phones cannot.
  const second = await phone((docs) => docs.exportPdf(html, { fonts: { body: { regular: packed } } }));
  assert.ok(pdfContent(second.data).includes('KaTeX_Main'));
  assert.deepEqual(second.warnings, file.warnings);
});

test('formulas are equations in a Word file, and come back as formulas', async () => {
  const html = '<p>So <math><mfrac><mi>a</mi><mi>b</mi></mfrac></math>.</p>';
  const { data } = await phone((docs) => docs.exportWord(html));
  assert.match(documentXml({ data }), /<m:oMath><m:f><m:num>/);
  const back = await phone((docs) => docs.importDocument({ data }));
  assert.match(back.html, /<mfrac><mrow><mi>a<\/mi><\/mrow><mrow><mi>b<\/mi>/);
});

test('a PDF says which text cannot be read in it', async () => {
  const file = await phone((docs) => docs.exportPdf('<p>नमस्ते</p>'));
  assert.ok(file.unreadable.missing.length > 0);
  assert.ok(file.warnings.length > 0);
  assert.ok(file.warnings.every((warning) => !/pass |fonts\./.test(warning)), file.warnings.join());
});

test('pictures: the app can read and convert its own, and one that fails leaves its text', async () => {
  const png = Uint8Array.from(Buffer.from(PNG.split(',')[1], 'base64'));
  const webp = Uint8Array.from(Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), Buffer.alloc(20)]));
  const asked = [];
  const options = {
    loadImage: async (src) => (src.startsWith('file:') ? webp : undefined),
    convertImage: async (data, type) => (asked.push(type), { data: png, width: 40, height: 20 }),
  };
  for (const make of ['exportWord', 'exportPdf']) {
    const file = await phone((docs) => docs[make](`<p><img src="file:///a.webp" alt="Mine"></p><p><img src="${PNG}" alt="Dot"></p>`, options));
    assert.deepEqual(file.warnings, [], make);
  }
  assert.deepEqual(asked, ['image/webp', 'image/webp']);
  const left = await phone((docs) => docs.exportWord('<p><img src="file:///a.webp" alt="Mine"></p>'));
  assert.ok(documentXml(left).includes('Mine'));
  assert.equal(left.warnings.length, 1);
});

test('web pictures are downloaded, relative ones from baseUrl', async () => {
  const real = globalThis.fetch;
  const asked = [];
  const png = Uint8Array.from(Buffer.from(PNG.split(',')[1], 'base64')).buffer;
  globalThis.fetch = async (address) => (asked.push(address), { ok: true, arrayBuffer: async () => png });
  try {
    const file = await phone((docs) => docs.exportWord('<p><img src="../pics/ä b.png" alt="x"></p>', { baseUrl: 'https://example.com/docs/page?x=1' }));
    assert.deepEqual(asked, ['https://example.com/pics/%C3%A4%20b.png']);
    assert.deepEqual(file.warnings, []);
  } finally {
    globalThis.fetch = real;
  }
});

test('Markdown goes both ways', async () => {
  const markdown = '# Title\n\nSome **bold** text\n\n- [x] done\n- [ ] open\n';
  const read = await phone((docs) => docs.importMarkdown(markdown));
  assert.match(read.html, /<ul data-type="checklist"><li data-type="checklist-item" data-checked="true">done<\/li>/);
  const written = await phone((docs) => docs.exportMarkdown(read.html));
  assert.equal(written.name, 'Title.md');
  assert.equal(Buffer.from(written.data).toString().trim(), markdown.trim());
});

test('what a file is comes from its content, name and type', async () => {
  const bytes = (text) => Uint8Array.from(Buffer.from(text));
  const read = (file, options) => phone((docs) => docs.importDocument(file, options));
  assert.equal((await read({ data: bytes('# Hi'), name: 'a.md', mimeType: 'application/octet-stream' })).html, '<h1>Hi</h1>');
  assert.equal((await read({ data: '# Hi\n\n1 < 2\nline', name: 'a.txt' })).html, '<p># Hi</p><p>1 &lt; 2<br>line</p>');
  assert.equal((await read({ data: '<!DOCTYPE html><title>x</title><p>Hi</p>' })).html, '<p>Hi</p>');
  assert.equal((await read({ data: '# Hi' }, { format: 'markdown' })).format, 'markdown');
  assert.equal((await read({ data: Uint8Array.from(Buffer.from('\ufeffhé', 'utf16le')), name: 'a.txt' })).html, '<p>hé</p>');
  assert.equal((await read({ data: bytes('').buffer, name: 'a.txt' })).html, '<p><br></p>');
});

test('files that cannot be read say why', async () => {
  const code = async (data, options) => {
    try {
      await phone((docs) => docs.importDocument({ data }, options));
    } catch (error) {
      assert.equal(error.name, 'DocumentError');
      assert.ok(!/maxSize|maxUncompressed/.test(error.message));
      return error.code;
    }
    return 'read';
  };
  const { data } = await phone((docs) => docs.exportWord(`<p>${'word '.repeat(5000)}</p>`));
  assert.equal(await code(Uint8Array.from(Buffer.from('%PDF-1.7'))), 'unsupported');
  assert.equal(await code(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)), 'protected');
  assert.equal(await code(Uint8Array.of(1, 0, 2, 0)), 'unsupported');
  assert.equal(await code(data.slice(0, data.length / 2)), 'unsupported');
  const broken = data.slice();
  const main = Buffer.from(data).indexOf('word/document.xml'); // The first is the one in front of the content.
  broken.fill(255, main + 20, main + 60);
  assert.equal(await code(broken), 'damaged');
  assert.equal(await code(data, { maxSize: 100 }), 'too-large');
  assert.equal(await code(data, { maxUncompressedSize: 1000 }), 'too-large');
});

test('nothing in an imported file can run', async () => {
  const html = '<p onclick="x()">a<script>x()</script><a href="java\tscript:x()">b</a><img src="javascript:x()"><img src="data:text/html,x"><a href="/ok">c</a></p><iframe src="https://e.com"></iframe><style>p{}</style>';
  const read = await phone((docs) => docs.importDocument({ data: html, name: 'a.html' }));
  assert.equal(read.html, '<p>ab<a href="/ok">c</a></p>');
  const markdown = await phone((docs) => docs.importMarkdown('[x](javascript:alert(1)) <img src=x onerror=alert(1)>'));
  assert.ok(!/javascript:|<img[^>]*onerror/.test(markdown.html), markdown.html);
});

test('file names are safe everywhere', async () => {
  const name = async (html, options) => (await phone((docs) => docs.exportMarkdown(html, options))).name;
  assert.equal(await name('<p>x</p>'), 'document.md');
  assert.equal(await name('<h1>a/b: "c"?</h1>'), 'a b c.md');
  assert.equal(await name('<p>x</p>', { fileName: '../../Notes.MD' }), 'Notes.md');
  assert.ok((await name(`<h1>${'long '.repeat(60)}</h1>`)).length <= 83);
});

test('text and base64 match Node, damaged bytes included', async () => {
  const encoder = new shims.exports.TextEncoder();
  const decoder = new shims.exports.TextDecoder();
  const samples = ['', 'plain', 'é€😀\ud800x\udc00', 'नमस्ते مرحبا 漢字'.repeat(900)];
  for (const text of samples) {
    assert.deepEqual(Buffer.from(encoder.encode(text)), Buffer.from(new TextEncoder().encode(text)));
    assert.equal(decoder.decode(encoder.encode(text)), new TextDecoder().decode(new TextEncoder().encode(text)));
  }
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647);
  for (let round = 0; round < 3000; round += 1) {
    const bytes = Uint8Array.from({ length: random() % 14 }, () => (random() % 3 ? 0x80 + (random() % 128) : random() % 256));
    assert.equal(decoder.decode(bytes), new TextDecoder().decode(bytes), Buffer.from(bytes).toString('hex'));
    const { toBase64, fromBase64 } = api ?? require(join(dist, 'index.js'));
    assert.equal(toBase64(bytes), Buffer.from(bytes).toString('base64'));
    assert.deepEqual(Buffer.from(fromBase64(toBase64(bytes))), Buffer.from(bytes));
  }
});

test('addresses resolve as in a browser', () => {
  const bases = ['https://a.com', 'https://a.com/x/y?q=1#h', 'http://a.com/x/'];
  const paths = ['b', './b', '../b', '../../../b', '/b/c', '//c.com/d', '?z', '#z', '', 'b/../c/.', '..', 'ü b', 'https://c.com', 'HTTPS://C.com/A?b#c', 'mailto:a@b.c', 'tel:+12'];
  for (const base of bases) for (const path of paths) assert.equal(new shims.exports.URL(path, base).href, new URL(path, base).href, `${path} on ${base}`);
  for (const bad of ['b', '', 'https://', 'http:// a']) assert.throws(() => new shims.exports.URL(bad), TypeError);
});

test('the entries for one format bring only that format', () => {
  const size = (name) => {
    const seen = new Set();
    const add = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, next] of readFileSync(join(dist, file), 'utf8').matchAll(/require\("\.\/([^"]+)"\)/g)) add(next);
    };
    add(name);
    return [...seen].reduce((sum, file) => sum + readFileSync(join(dist, file)).length, 0);
  };
  assert.ok(size('markdown.js') < size('index.js') / 3);
  assert.ok(size('pdf.js') < size('index.js') * 0.8);
  assert.ok(!readdirSync(dist).some((file) => /require\("(?!\.\/|expo-)/.test(readFileSync(join(dist, file), 'utf8'))));
});

test('AVIF pictures are left to the phone', async () => {
  const { exportPdf } = require(join(dist, 'pdf.js'));
  assert.ok(!readdirSync(dist).some((file) => readFileSync(join(dist, file), 'utf8').includes('mpegB:cicp')));
  const avif = Uint8Array.from(Buffer.from('\0\0\0\x18ftypavif\0\0\0\0mif1avif', 'latin1'));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const asked = [];
  const html = '<p><img src="a.avif" alt="A"></p>';
  const good = await exportPdf(html, { loadImage: async () => avif, convertImage: async (_, type) => (asked.push(type), { data: new Uint8Array(png), width: 1, height: 1 }) });
  assert.deepEqual([asked, good.warnings], [['image/avif'], []]);
  const without = await exportPdf(html, { loadImage: async () => avif });
  assert.equal(without.warnings.length, 1);
  assert.match(without.warnings[0], /format PDF cannot hold/);
});

test('Expo: a file is shared from a folder of its own, and a cancelled choice is null', async () => {
  const Module = require('node:module');
  const load = Module._load;
  const written = [];
  let taken;
  let picked;
  let full = false;
  const deleted = [];
  class Directory {
    constructor(...parts) { this.uri = parts.map((part) => part.uri ?? part).join('/'); }
    static async pickDirectoryAsync() {
      if (taken) return new Directory('file:///docs');
      throw Object.assign(new Error('User cancelled the picker'), { code: 'ERR_PICKER_CANCELLED' });
    }
    createFile(name) {
      if (name.startsWith('Locked')) throw new Error('No permission');
      if (taken.has(name)) throw new Error(`Calling the 'createFile' function has failed\n→ Caused by: FileAlreadyExistsException: File '${name}' already exists`);
      taken.add(name);
      return new File(this, name);
    }
    create() {}
  }
  class File extends Directory {
    static async pickFileAsync() { return picked ? { result: picked, canceled: false } : { result: null, canceled: true }; }
    write(data) {
      if (full) throw new Error('No space left');
      written.push([this.uri, data.length]);
    }
    delete() { deleted.push(this.uri); }
  }
  const shared = [];
  const stubs = {
    'expo-file-system': { Directory, File, Paths: { cache: new Directory('file:///cache') } },
    'expo-sharing': { isAvailableAsync: async () => true, shareAsync: async (...given) => shared.push(given) },
  };
  Module._load = (name, ...rest) => stubs[name] ?? load(name, ...rest);
  try {
    const expo = require(join(dist, 'expo.js'));
    const file = { name: 'A.pdf', mimeType: 'application/pdf', data: new Uint8Array(3), warnings: [] };
    await expo.shareDocument(file);
    await expo.shareDocument(file);
    assert.notEqual(written[0][0], written[1][0]);
    assert.ok(written.every(([uri, size]) => /^file:\/\/\/cache\/editora-documents\/[^/]+\/A\.pdf$/.test(uri) && size === 3));
    assert.equal(shared[0][0], written[0][0]);
    assert.equal(shared[0][1].UTI, 'com.adobe.pdf');
    assert.equal(await expo.saveDocument(file), null);
    assert.equal(await expo.pickDocument(), null);
    taken = new Set(['A.pdf', 'A (1).pdf']);
    assert.equal(await expo.saveDocument(file), 'file:///docs/A (2).pdf');
    await assert.rejects(expo.saveDocument({ ...file, name: 'Locked.pdf' }), /No permission/);
    full = true;
    await assert.rejects(expo.saveDocument({ ...file, name: 'B.pdf' }), /No space left/);
    assert.deepEqual(deleted, ['file:///docs/B.pdf'], 'no empty file stays behind');

    picked = { name: 'U\u0308bung.md', type: 'text/markdown', size: 3, bytes: async () => new Uint8Array(3) };
    assert.equal((await expo.pickDocument()).name, '\u00dcbung.md');
    let opened = false;
    picked = { name: 'film.mov', type: 'video/quicktime', size: 3e9, bytes: async () => (opened = true) };
    const { DocumentError } = require(join(dist, 'index.js'));
    await assert.rejects(expo.pickDocument(), (error) => error instanceof DocumentError && error.code === 'too-large');
    await assert.rejects(expo.pickDocument({ maxSize: 1024 * 512 }), /0\.5 MB/);
    assert.equal(opened, false, 'a file that is too large is not read');
  } finally {
    Module._load = load;
  }
});

test('text from an older Windows program keeps its letters, and damaged UTF-8 stays UTF-8', async () => {
  const read = async (...bytes) => (await phone((docs) => docs.importDocument({ data: Uint8Array.from(bytes), name: 'a.txt' }))).html;
  assert.equal(await read(0x63, 0x61, 0x66, 0xe9, 0x20, 0x93, 0x80, 0x94), '<p>caf\u00e9 \u201c\u20ac\u201d</p>');
  assert.equal(await read(0xc3, 0xa9, 0x20, 0xe9), '<p>\u00e9 \ufffd</p>');
});

test('the app can draw before and during the work', async () => {
  const order = [];
  const timer = setTimeout(() => order.push('app'), 0);
  await require(join(dist, 'index.js')).exportPdf('<h1>x</h1>').then(() => order.push('file'));
  clearTimeout(timer);
  assert.deepEqual(order, ['app', 'file']);
});

test('pictures are read a few at a time, and one that fails does not hold up the rest', async () => {
  let now = 0;
  let most = 0;
  let asked = 0;
  const html = Array.from({ length: 30 }, (_, index) => `<p><img src="file:///${index}.jpg" alt="p"></p>`).join('');
  await phone((docs) =>
    docs.exportWord(html, {
      loadImage: async () => {
        asked += 1;
        most = Math.max(most, (now += 1));
        await new Promise((resolve) => setTimeout(resolve, 2));
        now -= 1;
        if (asked % 3 === 0) throw new Error('gone');
        return readFileSync(join(__dirname, 'photo.jpg'));
      },
    })
  );
  assert.equal(asked, 30);
  assert.equal(most, 4);
});

test('nothing saved yet, and characters no file can show', async () => {
  await phone(async (docs) => {
    for (const nothing of ['', null, undefined]) {
      assert.equal((await docs.exportPdf(nothing)).pageCount, 1);
      assert.equal(docs.toMarkdown(nothing).markdown.trim(), '');
    }
    const pdf = await docs.exportPdf('<p>a\u0000b\u0008c\uffff\ud800</p>');
    assert.deepEqual([pdf.warnings, pdf.unreadable.missing], [[], []]);
  });
});

test('blank lines, script links, pictures with no address and crowded tables', async () => {
  const docs = require(join(dist, 'index.js'));
  const word = await docs.exportWord('<p>a</p><p><br></p><p>b</p>');
  assert.equal((documentXml(word).match(/<w:p>|<w:p /g) ?? []).length, 3);
  assert.equal(docs.toMarkdown('<p>\u{1F600}</p>').markdown.trim(), '\u{1F600}');
  const lines = async (html) => (pdfContent((await docs.exportPdf(html)).data).match(/ Tm/g) ?? []).length;
  assert.equal(await lines('<p>a</p><p><br></p><p>b</p>'), 1 + (await lines('<p>a</p><p>b</p>')));
  for (const href of ['javascript:alert(1)', ' JAVA&#10;SCRIPT:alert(1)', 'data:text/html,x', 'vbscript:x']) {
    const { markdown, warnings } = docs.toMarkdown(`<p><a href="${href}">go</a> <a href="https://x.y">ok</a></p>`);
    assert.equal(markdown.trim(), 'go [ok](https://x.y)');
    assert.match(warnings.join(), /1 link that could run a script/);
  }
  const { markdown, warnings } = docs.toMarkdown('<p>x <img src="" alt="cat"></p><img alt="dog"><ol type="a"><li>i</li></ol>');
  assert.match(markdown, /x cat\n\ndog/);
  assert.match(warnings.join(), /2 pictures have no address.*Lists are numbered/);
  const wide = await docs.exportPdf(`<table><tr>${'<td>word</td>'.repeat(25)}</tr></table>`);
  assert.match(wide.warnings.join(), /too many columns/);
});

test('text that looks like a Markdown list or heading stays text', () => {
  const docs = require(join(dist, 'index.js'));
  const lines = ['1. one', '2) two', '- dash', '+ plus', '# hash', '> more', '10. ten *x*'];
  const html = lines.map((line) => `<p>${line.replace('>', '&gt;')}</p>`).join('');
  const { markdown } = docs.toMarkdown(html);
  assert.match(markdown, /^1\\\. one$/m);
  assert.equal(docs.importMarkdown(markdown).html, html);
});

test('a picture the app cannot store is not called a damaged file', async () => {
  const docs = require(join(dist, 'index.js'));
  const { data } = await docs.exportWord(`<p><img src="data:image/jpeg;base64,${readFileSync(join(__dirname, 'photo.jpg')).toString('base64')}" alt="p"></p>`);
  const offline = new Error('offline');
  await assert.rejects(docs.importWord(data, { saveImage: async () => { throw offline; } }), (error) => error === offline);
});

test('files with a wrong or unknown content are refused in words for people', async () => {
  const docs = require(join(dist, 'index.js'));
  const refused = (data, name, pattern) => assert.rejects(docs.importDocument({ data, name }), (error) => error.name === 'DocumentError' && pattern.test(error.message) && !/xml/.test(error.message));
  await refused(new Uint8Array(0), 'empty.docx', /./);
  await refused(Buffer.from('hello'), 'renamed.docx', /cannot be imported/);
  await refused(Buffer.from('{\\rtf1 hello}'), 'a.rtf', /RTF/);
  const { zipSync } = require('fflate');
  await refused(zipSync({ 'content.xml': Buffer.from('<x/>') }), 'a.odt', /cannot be imported/);
  await refused(zipSync({ 'xl/workbook.xml': Buffer.from('<x/>') }), 'a.xlsx', /Excel/);
  const pdf = await docs.exportPdf('<p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="g"></p>');
  assert.ok(pdf.warnings.length && !/rasterize|alt text/.test(pdf.warnings.join()));
});

test('the app is never kept waiting long by a long document', async () => {
  const docs = require(join(dist, 'index.js'));
  const html = '<h2>Part</h2><p>Some <b>text</b> of a usual length, with a <a href="https://x.y">link</a>.</p><ul><li>a</li><li>b</li></ul>'.repeat(1500);
  let turns = 0;
  const timer = setInterval(() => (turns += 1), 1);
  let word = 0;
  try {
    await docs.exportWord(html);
    word = turns;
    await docs.exportPdf(html);
  } finally {
    clearInterval(timer);
  }
  assert.ok(word >= 3 && turns - word >= 3, `${word} and ${turns - word} turns`);
});

test('broken and hostile text neither crashes nor hangs', async () => {
  const many = (part) => part.repeat(4000);
  const started = Date.now();
  for (const text of [many('<div>'), many('<b'), many('<ul><li>'), many('<a href="'), many('<table><tr><td>'), many('&#'), many('<!--')]) {
    await phone((docs) => docs.importDocument({ data: text, name: 'a.html' }));
    await phone((docs) => docs.exportPdf(text));
  }
  for (const text of [many('['), many('a** *b '), many('<b> '), many('*a '), many('|a')]) await phone((docs) => docs.importMarkdown(text));
  await assert.rejects(phone(async (docs) => docs.importMarkdown('> '.repeat(50000))), { name: 'DocumentError', code: 'damaged' });
  assert.ok(Date.now() - started < 20000, `${Date.now() - started} ms`);
});

test('ES modules work too', async () => {
  const { exportMarkdown } = await import('../dist/esm/index.js');
  assert.equal((await exportMarkdown('<h1>Hi</h1>')).name, 'Hi.md');
});
