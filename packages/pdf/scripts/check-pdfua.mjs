#!/usr/bin/env node
/**
 * Write a set of PDFs that use every feature, and validate them against PDF/UA-1 with veraPDF.
 *
 *   npm run build -w @editora/pdf -w @editora/rich-text-convert
 *   VERAPDF=/path/to/verapdf/verapdf node packages/pdf/scripts/check-pdfua.mjs
 *
 * veraPDF is free (https://verapdf.org/software/); the CLI needs Java 11 or later. Without VERAPDF the files are
 * only written, to packages/pdf/ua-out/, for checking with another validator. Fonts and images come from packages
 * already installed (KaTeX, Source Code Pro), so nothing is downloaded.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { read } from '@editora/rich-text-convert';
import { writePdf } from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const modules = join(here, '../../../node_modules');
const out = join(here, '../ua-out');
mkdirSync(out, { recursive: true });

const katex = (name) => readFileSync(join(modules, `katex/dist/fonts/KaTeX_${name}.ttf`));
const fonts = {
  body: { regular: katex('Main-Regular'), bold: katex('Main-Bold'), italic: katex('Main-Italic') },
  code: { regular: readFileSync(join(modules, 'polished/docs/assets/fonts/OTF/SourceCodePro-Regular.otf')) },
  fallback: [readFileSync(join(modules, 'polished/docs/assets/fonts/TTF/SourceCodePro-Regular.ttf'))],
};

/** A small RGBA PNG, so images with a soft mask are covered. */
function png(width, height) {
  const crc = (bytes) => {
    let value = 0xffffffff;
    for (const byte of bytes) {
      value ^= byte;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    return (value ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(body));
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    rows.push(Buffer.from([0]));
    for (let x = 0; x < width; x += 1) rows.push(Buffer.from([x * 4, y * 4, 200, (x + y) * 2]));
  }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}
const picture = `data:image/png;base64,${png(60, 40).toString('base64')}`;

const rows = Array.from({ length: 60 }, (_, i) => `<tr><td>${i}</td><td>Item ${i} <a href="https://example.com/${i}">link</a></td><td>${i * 3}</td></tr>`).join('');
const cases = {
  text: `<h1>Report</h1><p>Text with <strong>bold</strong>, <em>italic</em>, <strong><em>both</em></strong>, <u>underline</u>, <s>strike</s>,
    <code>code</code>, <mark>highlight</mark>, H<sub>2</sub>O and x<sup>2</sup>. A <a href="https://example.com">link</a> and a
    <a href="#details">link to Details</a>.</p><h2>Details</h2><p>${'Words in a long paragraph. '.repeat(200)}</p>
    <pre><code>function code() {\n  return 1;\n}</code></pre><hr><div class="rte-page-break" data-type="page-break"></div><h2>After a break</h2><p>End.</p>`,
  lists: `<h1>Lists</h1><ol start="3"><li>Three<ul><li>Nested<ul><li>Deep</li></ul></li></ul></li><li><p>One</p><p>Two</p></li></ol>
    <ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Done</p></li><li data-type="taskItem" data-checked="false"><p>To do</p></li></ul>
    <blockquote><p>A quote <a href="#lists">back to the top</a>.</p><ul><li>A list in a quote</li></ul></blockquote>`,
  tables: `<h1>Tables</h1><table><thead><tr><th>#</th><th>Item</th><th>Value</th></tr></thead><tbody>${rows}</tbody></table>
    <table><tr><th rowspan="2">Region</th><th colspan="2">Sales</th></tr><tr><th>Q1</th><th>Q2</th></tr><tr><td>North</td><td></td><td>3</td></tr></table>
    <table><tr><th>Key</th><th>Value</th></tr><tr><td>Notes</td><td>${Array.from({ length: 80 }, (_, i) => `<p>Paragraph ${i}</p>`).join('')}</td></tr></table>`,
  images: `<h1>Images</h1><p>Inline <img src="${picture}" alt="A small gradient"> in text.</p><img src="${picture}" alt="The same gradient as a block">`,
};

const vera = process.env.VERAPDF;
let failed = 0;
for (const [name, html] of Object.entries(cases)) {
  const result = await writePdf(read(html, 'html'), { fonts, header: 'Header', footer: { left: name, right: 'Page {page} of {pages}' } });
  const file = join(out, `${name}.pdf`);
  writeFileSync(file, result.data);
  let verdict = 'written';
  if (vera) {
    let report;
    try {
      report = execFileSync(vera, ['--flavour', 'ua1', '--format', 'text', file], { encoding: 'utf8' });
    } catch (error) {
      report = `${error.stdout ?? ''}${error.stderr ?? ''}`;
    }
    verdict = /^PASS /m.test(report) ? 'PASS' : 'FAIL';
    if (verdict === 'FAIL') {
      failed += 1;
      console.log(report);
    }
  }
  console.log(`${verdict} ${name}.pdf: ${result.pageCount} pages, pdfua ${result.pdfua}${result.warnings.length ? `, warnings: ${result.warnings.join('; ')}` : ''}`);
  if (!result.pdfua) failed += 1;
}
if (!vera) console.log(`Set VERAPDF to the veraPDF command to validate. Files are in ${out}`);
process.exit(failed ? 1 : 0);
