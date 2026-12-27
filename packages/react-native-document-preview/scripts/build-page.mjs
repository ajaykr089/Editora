// Bundles web/page.ts with PDF.js into one HTML page held in a string, so PDFs open without a network, and the small files
// PDF.js asks for (picture decoders, symbol fonts, East Asian character tables) into strings the app hands over.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build, transform } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pdfjs = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const TARGET = ['chrome88', 'safari14.1'];
const shared = { bundle: true, write: false, format: 'iife', minify: true, target: TARGET, legalComments: 'none', charset: 'ascii', logLevel: 'error', define: { 'import.meta.url': '""' }, external: ['module', 'fs', 'fs/promises', 'path', 'url', 'http', 'https', 'zlib', '@napi-rs/canvas'] };
const script = async (options) => (await build({ ...shared, ...options })).outputFiles[0].text
  // Either would end the tag.
  .replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');

// PDF.js sizes its pages with round(), which came to Chrome in 2024. Without it a page has no height at all.
const sizes = {
  name: 'sizes',
  setup({ onLoad }) {
    onLoad({ filter: /legacy[\\/]build[\\/]pdf\.mjs$/ }, ({ path }) => {
      let changed = 0;
      const contents = readFileSync(path, 'utf8').replace(/`round\(down, (var\(--total-scale-factor\) \* \$\{page(?:Width|Height)\}px), var\(--scale-round-[xy]\)\)`/g, (all, size) => {
        changed += 1;
        return `(CSS.supports('width', 'round(down, 1px, 1px)') ? ${all} : \`calc(${size})\`)`;
      });
      if (changed !== 2) throw new Error('PDF.js sizes its pages differently now: look for round() in setLayerDimensions.');
      return { contents, loader: 'js' };
    });
  },
};
const page = await script({ entryPoints: [resolve(root, 'web/page.ts')], plugins: [sizes] });
const worker = await script({ entryPoints: [join(pdfjs, 'legacy/build/pdf.worker.mjs')] });

// PDF.js styles a whole application. Only the pages, their text and their links are used here.
const sheet = readFileSync(join(pdfjs, 'legacy/web/pdf_viewer.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The declarations and blocks directly inside `text`. */
function parts(text) {
  const found = [];
  let from = 0, depth = 0, open = 0, quote = '', round = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (quote) { if (char === '\\') at += 1; else if (char === quote) quote = ''; }
    else if (char === '"' || char === "'") quote = char;
    else if (char === '(') round += 1;
    else if (char === ')') round -= 1;
    else if (round) continue;
    else if (char === '{' && (depth += 1) === 1) open = at;
    else if (char === '}' && (depth -= 1) === 0) { found.push({ head: text.slice(from, open).trim(), body: text.slice(open + 1, at) }); from = at + 1; }
    else if (char === ';' && !depth) { found.push({ line: text.slice(from, at).trim() }); from = at + 1; }
  }
  const rest = text.slice(from).trim();
  return rest ? [...found, { line: rest }] : found;
}
const selectors = (head) => {
  const list = [''];
  let round = 0;
  for (const char of head) {
    if (char === '(') round += 1;
    if (char === ')') round -= 1;
    if (char === ',' && !round) list.push('');
    else list[list.length - 1] += char;
  }
  return list.map((one) => one.trim());
};
/** Rules in rules, written out: browsers before 2023 cannot read those. */
function flatten(head, body) {
  let css = '', lines = '';
  const flush = () => { if (lines) css += `${head}{${lines}}\n`; lines = ''; };
  for (const part of parts(body)) {
    if (part.line !== undefined) { lines += `${part.line};`; continue; }
    flush();
    if (part.head.startsWith('@')) css += `${part.head}{${flatten(head, part.body)}}\n`;
    else css += flatten(selectors(head).flatMap((up) => selectors(part.head).map((down) => (down.includes('&') ? down.replaceAll('&', up) : `${up} ${down}`))).join(','), part.body);
  }
  flush();
  return css;
}
const rules = parts(sheet).filter((part) => part.head).map(({ head, body }) => ({ head, text: head.startsWith('@') ? '' : flatten(head, body) }));
const own = rules.filter(({ head }) => /^(\.textLayer|\.annotationLayer|\.pdfViewer|\.canvasWrapper)\b/.test(head) && !/Editor|toggle/i.test(head));
if (own.length < 5) throw new Error('The style sheet of PDF.js looks different: check the selectors above.');
const styles = (await transform(`${own.map(({ text }) => text).join('\n')}\n${readFileSync(resolve(root, 'web/page.css'), 'utf8')}`, { loader: 'css', minify: true, target: TARGET, logLevel: 'error' })).code
  // Only the editor of PDF.js has pictures.
  .replace(/url\((?!["']?data:)[^)]*\)/g, 'none')
  // An older color stands in front of it.
  .replace(/background:color-mix\([^{};]*;/g, '');

if (/&|[{;}][^{}]*:[^{}]*;[^{};]*\{/.test(styles.replace(/"(\\.|[^"])*"/g, ''))) throw new Error('A rule in a rule is left, which older phones cannot read.');
const tooNew = styles.match(/\b(round|mod|rem|abs|sign|light-dark|color-mix|oklch|oklab|anchor)\(|@container|@layer|\b\d+(dvh|svh|lvh|cqw)\b/);
// A rule with :has() is left out as a whole. That may only cost something nice, and not take others along.
if ([...styles.matchAll(/([^{}]+)\{/g)].some(([, head]) => head.includes(':has(') && selectors(head).some((one) => !one.includes(':has(')))) throw new Error('A rule stands together with one that uses :has().');
if (tooNew) throw new Error(`Older phones cannot read ${tooNew[0]} in the style sheet.`);
const css = styles;

// The first script is old JavaScript on purpose: it says so when the phone's browser is too old for the second.
const guard = 'window.onerror=function(m){if(!window.isUp)window.ReactNativeWebView.postMessage(JSON.stringify({type:"error",code:"outdated",message:String(m)}))};';
const hash = (code) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`;
// Whatever is in a document, it cannot run code or talk to a server.
const csp = [
  "default-src 'none'",
  `script-src ${hash(guard)} ${hash(page)} 'wasm-unsafe-eval' blob:`,
  'worker-src blob:',
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data: blob:',
].join('; ');
const html = [
  '<!DOCTYPE html><html><head><meta charset="utf-8">',
  `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
  '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">',
  '<style>', css, '</style></head><body><div id="container"><div id="viewer" class="pdfViewer"></div></div>',
  '<script id="worker" type="text/plain">', worker, '</script><script>', guard, '</script><script>', page, '</script></body></html>',
].join('');

const HEAD = '// Generated by scripts/build-page.mjs. PDF.js is under the Apache License 2.0: see LICENSE-pdfjs.\n';
const files = (folder, names) => Object.fromEntries(names.map((name) => [name, readFileSync(join(pdfjs, folder, name)).toString('base64')]));
const write = (name, text) => writeFileSync(resolve(root, 'src', name), HEAD + text);
write('pdfPage.generated.ts', `export const PDF_PAGE: string = ${JSON.stringify(html)};\n`);
write('pdfFiles.generated.ts', `export const PDF_FILES: Record<string, string> = ${JSON.stringify({ ...files('wasm', ['jbig2.wasm', 'openjpeg.wasm']), ...files('standard_fonts', ['FoxitSymbol.pfb', 'FoxitDingbats.pfb']) })};\n`);
const maps = files('cmaps', readdirSync(join(pdfjs, 'cmaps')).filter((name) => name.endsWith('.bcmap')));
write('cjk.generated.ts', `export const CMAPS: Record<string, string> = ${JSON.stringify(maps)};\n`);
const kb = (text) => `${Math.round(text.length / 1024)} KB (${Math.round(gzipSync(text).length / 1024)} KB gzip)`;
console.log(`PDF page ${kb(html)}, its worker ${kb(worker)}, styles ${kb(css)}; East Asian tables ${kb(JSON.stringify(maps))}`);
