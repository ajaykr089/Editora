#!/usr/bin/env node
// Convert Word files to and from other formats.
//
//   npx @editora/docx report.docx --to markdown -o report.md
//   npx @editora/docx notes.md -o notes.docx
//   npx @editora/docx page.html -o page.docx --title "Page"
//
// Formats other than the document tree (ast) need @editora/rich-text-convert.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { readDocx, writeDocx } from '../dist/index.js';

const USAGE = `Usage: editora-docx <file> [options]

  A .docx input is read and converted --to a format (default html).
  Any other input is converted into a .docx.

  --to <format>         html, markdown, tiptap, prosemirror, lexical, slate, plate,
                        portable-text, editorjs or ast (default html)
  --from <format>       input format when writing a .docx (detected when left out)
  -o, --output <file>   write to a file instead of stdout (needed for .docx output)
  --title <text>        document title when writing
  --page <size>         letter (default), legal, a3, a4 or a5
  --landscape           turn the page on its side
  --margin <points>     page margins (default 72, one inch)
  --font <name>         body font (default Calibri)
  --font-size <points>  body text size (default 11)
  --header <text>       text at the top of every page; {page} and {pages} become page numbers
  --footer <text>       the same, at the bottom
  --page-numbers        "Page 1 of 3" at the bottom of every page
  --base-url <url>      full address for relative links, and for images that are not on disk
  --images <folder>     when reading: save images to files in this folder instead of data: URLs
  --no-formatting       when reading: leave out colours, sizes, fonts, alignment and widths
  --charts <how>        when reading: image (default), table or none
  --reject-changes      when reading: reject tracked changes instead of accepting them
  --strict              exit with code 1 when anything could not be carried over
  --quiet               do not print warnings
  --help                show this help`;

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}

let input;
let output;
let to = 'html';
let from;
let imageFolder;
let strict = false;
let quiet = false;
const writeOptions = {};
const readOptions = {};
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  const next = () => args[(index += 1)];
  if (arg === '-o' || arg === '--output') output = next();
  else if (arg === '--to') to = next();
  else if (arg === '--from') from = next();
  else if (arg === '--title') writeOptions.title = next();
  else if (arg === '--page') writeOptions.page = next();
  else if (arg === '--landscape') writeOptions.orientation = 'landscape';
  else if (arg === '--margin') writeOptions.margin = Number(next());
  else if (arg === '--font') writeOptions.font = next();
  else if (arg === '--font-size') writeOptions.fontSize = Number(next());
  else if (arg === '--header') writeOptions.header = next();
  else if (arg === '--footer') writeOptions.footer = next();
  else if (arg === '--page-numbers') writeOptions.pageNumbers = true;
  else if (arg === '--base-url') writeOptions.baseUrl = next();
  else if (arg === '--charts') {
    const how = next();
    readOptions.charts = how === 'none' ? false : how;
  } else if (arg === '--no-formatting') readOptions.formatting = false;
  else if (arg === '--images') imageFolder = next();
  else if (arg === '--reject-changes') readOptions.trackedChanges = 'reject';
  else if (arg === '--strict') strict = true;
  else if (arg === '--quiet') quiet = true;
  else if (arg.startsWith('-')) {
    console.error(`Unknown option ${arg}\n\n${USAGE}`);
    process.exit(2);
  } else input = arg;
}
if (!input) {
  console.error(`An input file is required.\n\n${USAGE}`);
  process.exit(2);
}

async function converter() {
  try {
    return await import('@editora/rich-text-convert');
  } catch {
    console.error('Converting to or from formats other than "ast" needs @editora/rich-text-convert: npm i @editora/rich-text-convert');
    process.exit(2);
  }
}

let warnings;
try {
  if (extname(input).toLowerCase() === '.docx') {
    if (imageFolder) {
      const { mkdir } = await import('node:fs/promises');
      await mkdir(imageFolder, { recursive: true });
      readOptions.image = async ({ path, data }) => {
        const file = `${imageFolder}/${path.split('/').pop()}`;
        await writeFile(file, data);
        return file;
      };
    }
    const result = await readDocx(await readFile(input), { ...readOptions, comments: to !== 'html' && to !== 'ast' ? false : undefined });
    warnings = result.warnings;
    // They come back apart from the document, so this output has no place for them.
    if (result.layout.header || result.layout.footer) warnings.push('Headers and footers are not in the output');
    if (result.comments.length) warnings.push(`Comments are not in the output (${result.comments.length})`);
    let text;
    if (to === 'ast') text = `${JSON.stringify(result.doc, null, 2)}\n`;
    else {
      const { convert } = await converter();
      const converted = convert(result.doc, { from: 'ast', to });
      warnings.push(...converted.warnings);
      text = typeof converted.output === 'string' ? converted.output : `${JSON.stringify(converted.output, null, 2)}\n`;
    }
    if (output) await writeFile(output, text);
    else process.stdout.write(text);
  } else {
    if (!output) {
      console.error('Writing a .docx needs -o <file.docx>.');
      process.exit(2);
    }
    const source = await readFile(input, 'utf8');
    const byExtension = { '.md': 'markdown', '.markdown': 'markdown', '.html': 'html', '.htm': 'html' }[extname(input).toLowerCase()];
    let doc;
    const format = from ?? byExtension;
    if (format === 'ast') doc = JSON.parse(source);
    else {
      const { read, Report } = await converter();
      const report = new Report();
      doc = read(source, format, report);
      warnings = report.warnings;
    }
    // Images next to the file (![](images/a.png)) are read from disk; everything else is loaded as usual.
    writeOptions.loadImage = async (src) => {
      if (!/^([a-z][a-z\d+.-]*:|\/\/)/i.test(src)) {
        const path = src.replace(/[?#].*$/, '');
        for (const name of new Set([path, decodeURI(path)])) {
          const bytes = await readFile(resolve(dirname(input), name)).catch(() => undefined);
          if (bytes) return bytes;
        }
        if (!writeOptions.baseUrl) return undefined;
      }
      const response = await fetch(new URL(src.startsWith('//') ? `https:${src}` : src, writeOptions.baseUrl), { signal: AbortSignal.timeout(20_000) });
      return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
    };
    const result = await writeDocx(doc, writeOptions);
    warnings = [...(warnings ?? []), ...result.warnings];
    await writeFile(output, result.data);
  }
} catch (error) {
  console.error(`editora-docx: ${error.message}`);
  process.exit(2);
}

if (!quiet) for (const warning of warnings) console.error(`warning: ${warning}`);
if (strict && warnings.length) process.exit(1);
