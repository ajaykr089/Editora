#!/usr/bin/env node
/**
 * Write a set of PDFs that use every feature, and validate them against PDF/UA-1 and PDF/A-2a with veraPDF.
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
import katexToHtml from 'katex';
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
  formulas: `<h1>Formulas</h1>${['\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}', '\\sum_{i=1}^{n} \\hat{x}_i', '\\begin{pmatrix} 1 & 0 \\\\ 0 & 1\\end{pmatrix}', '\\color{#aa0000}{\\boxed{E = mc^2}}'].map((tex) => `<p>${katexToHtml.renderToString(tex, { displayMode: true })}</p>`).join('')}
    <p>And ${katexToHtml.renderToString('\\frac{a}{b}')} in text.</p>`,
  notes: `<h1>Contents and notes</h1><div class="rte-toc"><ul><li><a href="#one">One</a></li><li><a href="#two">Two</a></li></ul></div>
    <h2 id="one">One</h2><p>Text<sup><a href="#fn-1" id="fnref-1">1</a></sup> with notes<sup><a href="#fn-2" id="fnref-2">2</a></sup>.</p><h2 id="two">Two</h2>
    <ol type="a"><li>Letters<ol type="i"><li>Numerals</li></ol></li></ol><p style="text-indent: 24px; line-height: 2; margin-left: 40px">An indented paragraph.</p>
    <section class="footnotes"><ol><li id="fn-1">First note.</li><li id="fn-2">Second note with a <a href="https://example.com">link</a>.</li></ol></section>`,
  drawings: `<h1>Drawings</h1><img alt="A drawing with every effect" src="data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 200">
    <linearGradient id="g" spreadMethod="reflect" x2=".3"><stop stop-color="red"/><stop offset="1" stop-color="blue" stop-opacity=".4"/></linearGradient>
    <mask id="m"><circle cx="40" cy="40" r="30" fill="white"/></mask><pattern id="p" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r="3"/></pattern>
    <filter id="f"><feDropShadow dx="2" dy="2" stdDeviation="2"/></filter><defs><path id="t" d="M10 180Q150 120 290 180"/></defs>
    <rect width="80" height="80" fill="url(#g)" mask="url(#m)"/><rect x="90" width="80" height="80" fill="url(#p)" stroke="url(#g)" stroke-width="4"/>
    <g filter="url(#f)"><rect x="190" y="10" width="80" height="40" fill="teal"/><text x="200" y="30">Shadow</text></g>
    <g style="mix-blend-mode:multiply" opacity=".5"><rect x="200" y="60" width="50" height="50" fill="orange"/></g><text fill="url(#g)"><textPath href="#t">Text along a path</textPath></text>
    <foreignObject x="10" y="90" width="120" height="50"><div xmlns="http://www.w3.org/1999/xhtml"><p>A <b>label</b></p><ul><li>Item</li></ul></div></foreignObject>
    <filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".1"/></filter><filter id="o"><feMorphology operator="dilate" radius="1"/></filter><rect x="150" y="90" width="40" height="30" filter="url(#n)"/><text x="200" y="130" filter="url(#o)">Thick</text>
    <foreignObject x="150" y="135" width="150" height="60" font-size="9"><table xmlns="http://www.w3.org/1999/xhtml" border="1"><tr><th>Name</th><td><input value="Asha" size="8"/></td></tr><tr><th>Yes</th><td><input type="checkbox" checked=""/><select><option>One</option></select><input type="password" value="abc" size="4"/></td></tr></table></foreignObject></svg>`).toString('base64')}">`,
};

const vera = process.env.VERAPDF;
let failed = 0;
for (const [name, html] of Object.entries(cases)) {
  const result = await writePdf(read(html, 'html'), { fonts, pdfa: true, header: 'Header', footer: { left: name, right: 'Page {page} of {pages}' } });
  const file = join(out, `${name}.pdf`);
  writeFileSync(file, result.data);
  let verdict = 'written';
  if (vera) {
    verdict = 'PASS';
    for (const flavour of ['ua1', '2a']) {
      let report;
      try {
        report = execFileSync(vera, ['--flavour', flavour, '--format', 'text', file], { encoding: 'utf8' });
      } catch (error) {
        report = `${error.stdout ?? ''}${error.stderr ?? ''}`;
      }
      if (/^PASS /m.test(report)) continue;
      verdict = 'FAIL';
      failed += 1;
      console.log(flavour, report);
    }
  }
  console.log(`${verdict} ${name}.pdf: ${result.pageCount} pages, pdfua ${result.pdfua}${result.warnings.length ? `, warnings: ${result.warnings.join('; ')}` : ''}`);
  if (!result.pdfua) failed += 1;
}
if (!vera) console.log(`Set VERAPDF to the veraPDF command to validate. Files are in ${out}`);
process.exit(failed ? 1 : 0);
