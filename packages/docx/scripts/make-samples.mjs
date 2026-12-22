#!/usr/bin/env node
// Write .docx files that cover every feature, to open in Word, LibreOffice and Google Docs by hand.
//
//   npm run build -w @editora/docx -w @editora/rich-text-convert
//   node packages/docx/scripts/make-samples.mjs [output folder]   # default packages/docx/samples-out
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { readDocx, writeDocx } = await import(join(here, '..', 'dist', 'index.js'));
const { read } = await import(join(here, '..', '..', 'rich-text-convert', 'dist', 'index.js'));
const out = process.argv[2] ?? join(here, '..', 'samples-out');
await mkdir(out, { recursive: true });

// Images made here, so the samples need no network: a PNG gradient strip and a wide banner.
function png(width, height, pixel) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes) => {
    let c = 0xffffffff;
    for (const byte of bytes) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    rows.push(0);
    for (let x = 0; x < width; x += 1) rows.push(...pixel(x, y));
  }
  // Stored (uncompressed) deflate blocks keep this dependency-free.
  const raw = Buffer.from(rows);
  const blocks = [];
  for (let offset = 0; offset < raw.length; offset += 65535) {
    const part = raw.subarray(offset, offset + 65535);
    const head = Buffer.alloc(5);
    head[0] = offset + 65535 >= raw.length ? 1 : 0;
    head.writeUInt16LE(part.length, 1);
    head.writeUInt16LE(~part.length & 0xffff, 3);
    blocks.push(head, part);
  }
  let a = 1;
  let b = 0;
  for (const byte of raw) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const adler = Buffer.alloc(4);
  adler.writeUInt32BE(((b << 16) | a) >>> 0);
  const idat = Buffer.concat([Buffer.from([0x78, 0x01]), ...blocks, adler]);
  return `data:image/png;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]).toString('base64')}`;
}
const strip = png(240, 60, (x) => [Math.round((x / 240) * 255), 90, 200]);
const banner = png(1600, 200, (x, y) => [20, Math.round((y / 200) * 180), Math.round((x / 1600) * 255)]);

const samples = {
  '01-text-and-marks.html': `<h1>Text and marks</h1>
<p>Plain, <strong>bold</strong>, <em>italic</em>, <u>underline</u>, <s>strike</s>, <code>inline code</code>, H<sub>2</sub>O, E = mc<sup>2</sup>, <mark>highlight</mark>.</p>
<p><strong><em>Bold italic</em></strong>, <a href="https://example.com/docs?a=1&amp;b=2">a link with a query</a>, and a <a href="mailto:team@example.com">mail link</a>.<br>A line break inside a paragraph, then a tab:\there.</p>
<p>Unicode: café, naïve, Ελληνικά, 日本語, emoji 🚀, quotes “like this” — and an en dash – too.</p>
<h2>Heading 2</h2><h3>Heading 3</h3><h4>Heading 4</h4><h5>Heading 5</h5><h6>Heading 6</h6>
<blockquote><p>A quote, in the Quote style.</p><p>Its second paragraph.</p></blockquote>
<pre><code>function hello(name) {
\treturn \`Hello, \${name}!\`;
}</code></pre>
<hr>
<p>After the rule.</p>`,
  '02-lists.html': `<h1>Lists</h1>
<ul><li>Bullet one<ul><li>Level two<ul><li>Level three<ul><li>Level four</li></ul></li></ul></li></ul></li><li>Bullet two</li></ul>
<ol><li>Number one<ol><li>Nested number</li><li>Another</li></ol></li><li>Number two</li></ol>
<ol start="7"><li>Starts at seven</li><li>Eight</li></ol>
<ul><li>Mixed: bullet<ol><li>with numbered children</li></ol></li></ul>
<ul data-type="taskList"><li data-checked="true">Done task</li><li data-checked="false">Open task</li></ul>
<ul><li><p>Item with two paragraphs.</p><p>The second paragraph of the same item.</p></li></ul>`,
  '03-tables.html': `<h1>Tables</h1>
<table><tr><th>Name</th><th>Role</th><th>Since</th></tr><tr><td>Ada</td><td>Engineer</td><td>2021</td></tr><tr><td>Grace</td><td>Admiral</td><td>2019</td></tr></table>
<p>Merged cells:</p>
<table><tr><th>Region</th><th colspan="2">Q1–Q2</th></tr><tr><td rowspan="2">North</td><td>10</td><td>12</td></tr><tr><td>11</td><td>13</td></tr><tr><td colspan="3">Total row across all columns</td></tr></table>
<p>A table inside a table cell:</p>
<table><tr><td>Outer</td><td><table><tr><td>Inner A</td><td>Inner B</td></tr></table></td></tr></table>`,
  '04-images.html': `<h1>Images</h1>
<p>A small image (240×60):</p><p><img src="${strip}" alt="Purple gradient strip"></p>
<p>A wide image (1600×200), scaled to the page width:</p><p><img src="${banner}" alt="Blue banner"></p>
<p>An inline image <img src="${strip}" alt="Inline strip"> inside a sentence.</p>`,
};

const report = [];
for (const [name, html] of Object.entries(samples)) {
  const file = name.replace(/\.html$/, '.docx');
  const { data, warnings } = await writeDocx(read(html, 'html'), { title: file.slice(3, -5).replace(/-/g, ' ') });
  await writeFile(join(out, file), data);
  report.push(`${file}: ${(data.length / 1024).toFixed(1)} KB${warnings.length ? `, warnings: ${warnings.join('; ')}` : ''}`);
}

// A long document, for page flow and the navigation pane.
const sections = Array.from({ length: 60 }, (_, index) => `<h2>Section ${index + 1}</h2>${'<p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.</p>'.repeat(5)}<ul><li>Point A</li><li>Point B</li></ul>`).join('');
const long = await writeDocx(read(`<h1>Long report</h1>${sections}`, 'html'), { title: 'Long report', page: 'a4' });
await writeFile(join(out, '05-long-report-a4.docx'), long.data);
report.push(`05-long-report-a4.docx: ${(long.data.length / 1024).toFixed(1)} KB`);

// What a business document has: page furniture, colours, alignment, sized images, set column widths, links inside the document.
const business = `<h1 style="text-align: center">Quarterly report</h1>
<p style="text-align: center"><span style="color: #59636e; font-size: 14pt">Prepared for the board, October 2026</span></p>
<ul><li><a href="#summary">Summary</a></li><li><a href="#results-by-region">Results by region</a></li><li><a href="#next-steps">Next steps</a></li></ul>
<h2>Summary</h2>
<p style="text-align: justify">Revenue grew <strong><span style="color: #1a7f37">12.4%</span></strong> over the last quarter, mostly from renewals. <mark style="background-color: #a5f3fc">Two contracts are still open</mark> and are <span style="font-family: Georgia; font-size: 13pt">not counted here</span>. See <a href="https://example.com/method" title="How we count revenue">how we count revenue</a>, with <code>npm run report</code> for the raw numbers.</p>
<p><a href="https://example.com/chart"><img src="${banner}" alt="Revenue by month" style="width: 60%; display: block; margin-left: auto; margin-right: auto"></a></p>
<h2>Results by region</h2>
<table><colgroup><col style="width: 90px"><col style="width: 90px"><col style="width: 90px"><col style="width: 330px"></colgroup><tbody>
<tr><th>Region</th><th style="text-align: right">Q3</th><th style="text-align: right">Q4</th><th>Notes</th></tr>
<tr><td>North</td><td style="text-align: right">1,204</td><td style="text-align: right">1,391</td><td>Renewals came in early, and two new offices opened in the second month of the quarter.</td></tr>
<tr><td>South</td><td style="text-align: right">980</td><td style="text-align: right; background-color: #ffebe9">902</td><td>One large customer left.</td></tr></tbody></table>
<p>Without set widths, columns follow their content:</p>
<table><tbody><tr><th>ID</th><th>Finding</th><th>Owner</th></tr><tr><td>1</td><td>Invoices sent after the 25th are paid a month later on average, so the billing run moves to the 20th.</td><td>Finance</td></tr><tr><td>2</td><td>Support tickets fell by a third.</td><td>Support</td></tr></tbody></table>
<h2>Next steps</h2>
<ul data-type="taskList"><li data-checked="true">Close the two open contracts</li><li data-checked="false">Plan the spring release, including the parts that depend on other teams and need dates from them first</li></ul>
<ol><li><p>Agree the budget.</p><pre><code>npm run budget -- --year 2027</code></pre><p>Send the result to finance.</p></li><li>Publish the plan<ul><li>to the team</li><li>to partners<ol start="3"><li>starting with number three</li></ol></li></ul></li></ol>
<blockquote><p>Ship it, carefully.</p></blockquote>
<p>مرحبا بالعالم، هذا نص عربي (123).</p>
<div class="rte-page-break"></div>
<h2>Appendix</h2><p>On a page of its own.</p>`;
const full = await writeDocx(read(business, 'html'), { title: 'Quarterly report', author: 'Finance', page: 'a4', header: { left: 'Example Ltd', right: 'Confidential' }, pageNumbers: true, date: new Date('2026-10-01') });
await writeFile(join(out, '07-business-report.docx'), full.data);
report.push(`07-business-report.docx: ${(full.data.length / 1024).toFixed(1)} KB${full.warnings.length ? `, warnings: ${full.warnings.join('; ')}` : ''}`);
const wide = await writeDocx(read(business, 'html'), { title: 'Landscape', orientation: 'landscape', margin: 36, footer: '{page} / {pages}' });
await writeFile(join(out, '08-landscape.docx'), wide.data);
report.push(`08-landscape.docx: ${(wide.data.length / 1024).toFixed(1)} KB`);

// Comments with a reply, one resolved, one about the whole document, and one over two paragraphs.
const commented = '<h1>Contract draft</h1><p>The supplier delivers within <span id="a1" data-comment-id="c1">thirty days</span> of the order.</p><p>Payment is due <span id="a2" data-comment-id="c2">on receipt.</span></p><p><span data-comment-id="c2">Late payments cost 2%.</span></p><table><tr><th>Item</th><th><span id="a3" data-comment-id="c3">Price</span></th></tr><tr><td>Desk</td><td>$400</td></tr></table>';
const review = await writeDocx(read(commented, 'html'), {
  title: 'Contract draft',
  header: { left: 'Contract', right: 'Draft\nNot for signature' },
  footer: { right: '{page} / {pages}' },
  date: new Date('2026-10-01'),
  comments: [
    { id: 'c1', author: 'Ada Lovelace', text: 'Can we say twenty?\nThe last two were late.', createdAt: '2026-10-01T09:30:00Z', replies: [{ author: 'Bo Chen', text: 'I will ask.', createdAt: '2026-10-01T10:00:00Z' }] },
    { id: 'c2', author: 'Bo Chen', text: 'Agreed with legal.', createdAt: '2026-10-02T08:00:00Z', resolved: true },
    { id: 'c3', author: 'Ada Lovelace', text: 'With or without tax?', createdAt: '2026-10-02T09:00:00Z' },
    { id: 'c4', author: 'Cy Young', text: 'Please finish by Friday.', createdAt: '2026-10-02T11:00:00Z' },
  ],
});
await writeFile(join(out, '09-comments.docx'), review.data);
report.push(`09-comments.docx: ${(review.data.length / 1024).toFixed(1)} KB`);

// A file from another writer, read and written back (with a picture people can see: the one in it is a damaged 2x1 PNG).
const library = await readDocx(await readFile(join(here, '..', 'src', '__tests__', 'fixtures', 'docx-library.docx')), { image: () => strip });
const back = await writeDocx(library.doc, { title: 'Round trip' });
await writeFile(join(out, '06-round-trip-from-docx-library.docx'), back.data);
report.push(`06-round-trip-from-docx-library.docx: ${(back.data.length / 1024).toFixed(1)} KB`);

console.log(`Wrote ${report.length} files to ${out}\n${report.map((line) => `  ${line}`).join('\n')}`);
