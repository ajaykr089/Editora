#!/usr/bin/env node
/**
 * Make the pictures for the README and the docs site from real PDFs (demo/samples.mjs).
 *
 *   npm run build -w @editora/pdf -w @editora/rich-text-convert
 *   PLAYWRIGHT=/path/to/node_modules/playwright-core/index.mjs node packages/pdf/scripts/readme-images.mjs
 *
 * Needs Poppler (pdftoppm), Chrome, and a Mac: the fonts are the system's. The PDFs go to packages/pdf/ua-out/.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { read } from '@editora/rich-text-convert';
import { drawing, formulas, languages, pictures, report } from '../demo/samples.mjs';
import { writePdf } from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const work = join(here, '../ua-out');
const out = join(here, '../docs/images');
for (const folder of [work, out]) mkdirSync(folder, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright-core');

const file = (name) => new Uint8Array(readFileSync(`/System/Library/Fonts/${name}`));
const arial = (style = '') => file(`Supplemental/Arial${style}.ttf`);
const body = { regular: arial(), bold: arial(' Bold'), italic: arial(' Italic'), boldItalic: arial(' Bold Italic') };

/** Write a PDF, and draw its pages. */
async function pages(name, html, options = {}, dpi = 200) {
  const { data, warnings, pageCount, pdfua, pdfa } = await writePdf(read(html, 'html'), { lang: 'en', page: 'a4', fonts: { body }, ...options });
  if (warnings.length) throw new Error(`${name}: ${warnings.join(' ')}`);
  writeFileSync(join(work, `${name}.pdf`), data);
  execFileSync('pdftoppm', ['-r', String(dpi), '-png', join(work, `${name}.pdf`), join(work, name)]);
  console.log(name, { pageCount, bytes: data.length, pdfua, pdfa });
  return Array.from({ length: pageCount }, (_, index) => `data:image/png;base64,${readFileSync(join(work, `${name}-${String(index + 1).padStart(String(pageCount).length, '0')}.png`)).toString('base64')}`);
}

const browser = await chromium.launch({ channel: 'chrome' });
const view = await browser.newPage({ deviceScaleFactor: 2 });
async function shot(name, width, content) {
  await view.setViewportSize({ width, height: 400 });
  await view.setContent(`<!doctype html><style>
    body{margin:0;background:#eef2f7;font:600 13px system-ui;color:#334155}
    main{display:flex;gap:24px;padding:28px;align-items:flex-start}
    figure{margin:0;flex:1;min-width:0} figcaption{margin:0 0 10px}
    .page{display:block;overflow:hidden;background:#fff;border:1px solid #d5dce6;box-shadow:0 6px 20px #0f172a1f;border-radius:3px;position:relative}
    .page img{display:block;width:100%}
  </style><main>${content}</main>`);
  await view.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  await view.locator('main').screenshot({ path: join(out, `${name}.png`) });
}
/** A page, or the part of it from `top` to `bottom` and `left` to `right` (0 to 1). */
const part = (src, caption, width, [left, top, right, bottom] = [0, 0, 1, 1], tall = Math.SQRT2) => {
  const zoom = width / (right - left);
  return `<figure style="flex:none;width:${width}px">${caption ? `<figcaption>${caption}</figcaption>` : ''}<div class="page" style="height:${zoom * tall * (bottom - top)}px"><img src="${src}" alt="" style="position:absolute;width:${zoom}px;left:${-left * zoom}px;top:${-top * zoom * tall}px"></div></figure>`;
};

const chart = `<p><img alt="Orders go to the warehouse and then to the customer, and a bar chart of the orders for each day" src="data:image/svg+xml;base64,${Buffer.from(drawing).toString('base64')}" width="600"></p>`;
const made = await pages('sample-report', report.replace('<section', `<h2>Spare parts this week</h2>${chart}<section`), { title: 'Wind on the coast, 2026', header: 'Coast survey', footer: { left: 'Draft for the council', right: 'Page {page} of {pages}' }, margin: 64, fonts: { body, code: { regular: file('Supplemental/Courier New.ttf') } } });
await shot('report', 1000, made.slice(0, 2).map((src) => part(src, '', made.length > 1 ? 460 : 640)).join(''));

const [sums] = await pages('sample-formulas', formulas, { title: 'Formulas', fonts: { body: { regular: file('Supplemental/Times New Roman.ttf'), italic: file('Supplemental/Times New Roman Italic.ttf') } } }, 300);
await shot('formulas', 900, part(sums, '', 844, [0.1, 0.075, 0.9, 0.225]));

const picture = `<p><img alt="A diagram and a chart" src="data:image/svg+xml;base64,${Buffer.from(drawing).toString('base64')}" width="602"></p>`;
// A page of the size of the drawing, so that it can be enlarged a lot.
const [drawn] = await pages('sample-drawing', picture, { title: 'Drawing', page: { width: 472, height: 266 }, margin: 10 }, 720);
await shot('svg', 1000, part(drawn, 'The SVG image in the PDF', 560, undefined, 266 / 472) + part(drawn, 'Part of it, three times larger', 336, [0.5, 0.05, 0.7, 0.36], 266 / 472));

const load = async (src) => new Uint8Array(readFileSync(join(here, '../demo/pictures', src)));
const [photos] = await pages('sample-pictures', pictures, { title: 'Pictures from Node', compress: 'stable', loadImage: load }, 220);
await shot('pictures', 760, part(photos, '', 704, [0.07, 0.06, 0.93, 0.555]));

const [scripts] = await pages('sample-languages', languages, {
  title: 'One document, six scripts',
  fonts: { body, fallback: [file('Kohinoor.ttc'), file('Supplemental/Tahoma.ttf'), file('Hiragino Sans GB.ttc')], shaper: () => import('harfbuzzjs') },
}, 220);
await shot('languages', 760, part(scripts, '', 704, [0.07, 0.06, 0.93, 0.465]));

// The card that downloadPdf shows, for a document with something that cannot be kept.
const site = 'http://pdf.test/';
await view.route(`${site}**`, (route) => {
  const path = new URL(route.request().url()).pathname;
  const folder = { pdf: '../dist', convert: '../../rich-text-convert/dist' }[path.split('/')[1]];
  if (!folder) return path === '/' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>PDF</title>' }) : route.fulfill({ status: 404, body: '' });
  return route.fulfill({ contentType: 'text/javascript', body: readFileSync(join(here, folder, path.split('/').slice(2).join('/'))) });
});
await view.setViewportSize({ width: 760, height: 250 });
await view.goto(site);
await view.setContent(`<!doctype html><style>
  body{margin:0;background:#eef2f7;font:15px/1.5 system-ui;color:#1f2328} main{margin:28px;padding:20px 24px;height:154px;background:#fff;border:1px solid #d5dce6;border-radius:12px}
  h1{font-size:20px;margin:0 0 6px} p{margin:0 0 14px;max-width:300px;color:#59636e} button{font:600 14px system-ui;padding:8px 14px;border:0;border-radius:8px;background:#0b57d0;color:#fff}
</style><main><h1>Wind on the coast, 2026</h1><p>Last edited today at 10:42</p><button>Download PDF</button></main>`);
await view.evaluate(async (html) => {
  const [{ downloadPdf }, { read }] = await Promise.all([import('/pdf/ui.js'), import('/convert/index.js')]);
  await downloadPdf(read(html, 'html'), 'Wind on the coast.pdf', { title: 'Wind on the coast' });
}, `${report}<p><img src="/missing.jpg" alt="The mast at Gull Point"></p><p>Привет</p>`);
await view.waitForTimeout(600);
await view.screenshot({ path: join(out, 'export-card.png') });
await browser.close();
