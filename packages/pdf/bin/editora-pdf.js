#!/usr/bin/env node
// Turn Markdown, HTML, editor JSON or a Word file into a PDF.
//
//   npx @editora/pdf notes.md -o notes.pdf
//   npx @editora/pdf post.json --from tiptap -o post.pdf --page a4 --page-numbers
//   npx @editora/pdf report.docx -o report.pdf --font-file Inter.ttf --bold-file Inter-Bold.ttf
//
// Inputs other than the document tree (ast) need @editora/rich-text-convert; .docx input needs @editora/docx.
// Arabic, Hindi, Thai and other scripts whose letters join need harfbuzzjs.
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, relative, resolve } from 'node:path';
import { defaultImageLoader, fontCovers, writePdf } from '../dist/index.js';

const USAGE = `Usage: editora-pdf <file> -o <file.pdf> [options]

  The input format is taken from the extension (.md, .html, .json, .docx) or --from.

  -o, --output <file>       the PDF to write (required)
  --from <format>           html, markdown, tiptap, prosemirror, lexical, slate, plate,
                            portable-text, editorjs, docx or ast
  --title <text>            document title (default: the first heading)
  --author <text>           document author
  --lang <code>             document language (default en-US)
  --dir <auto|ltr|rtl>      text direction (default auto: by the first letter of each paragraph)
  --page <letter|a4>        page size (default letter)
  --margin <points>         page margins (default 72, one inch)
  --font <name>             Helvetica, Times or Courier (default Helvetica)
  --font-size <points>      body text size (default 11)
  --font-file <file>        embed this .ttf/.otf/.woff/.woff2 as the body font (needed for PDF/UA and PDF/A)
  --bold-file <file>        its bold, --italic-file <file> its italic, --bold-italic-file <file>
  --code-font-file <file>   embed this font for code
  --fallback-font <file>    a font for characters the others lack (repeat for more)
  --no-system-fonts         do not look on this computer for a font for characters the others lack
  --images <folder>         where local images may be read from (default: the input's folder)
  --base-url <url>          resolves relative links and http images
  --header <text>           text at the top of each page ({page} and {pages} are replaced)
  --footer <text>           text at the bottom of each page
  --page-numbers            "Page 1 of 3" at the bottom of each page
  --no-bookmarks            leave out bookmarks
  --footnotes <page|end>    footnotes at the bottom of their page (default) or at the end
  --hyphenate <language>    break long words, with the hyphenation.<language> package (en-us, de, fr...)
  --pdfa                    write PDF/A-2a, for archives (needs --font-file)
  --stable                  write the same bytes on every computer: does not look on this one for fonts
                            (see --fallback-font), and compresses by itself, which is slower
  --strict                  exit with code 1 when anything could not be carried over
  --quiet                   do not print warnings
  --help                    show this help`;

// Fonts that come with macOS, Windows and common Linux packages. TrueType first: those are cut down to the letters used.
const windows = `${process.env.WINDIR ?? 'C:\\Windows'}\\Fonts\\`;
const SYSTEM_FONTS = {
  // Fonts with the joining rules of a script before Arial Unicode, which has the letters of many but few rules.
  darwin: [
    'Supplemental/Arial.ttf', 'Kohinoor.ttc', 'KohinoorBangla.ttc', 'KohinoorTelugu.ttc', 'Supplemental/Tamil MN.ttc', 'Supplemental/Tahoma.ttf',
    'Supplemental/Khmer MN.ttc', 'Supplemental/Arial Unicode.ttf', 'STHeiti Light.ttc', 'AppleSDGothicNeo.ttc',
  ].map((file) => `/System/Library/Fonts/${file}`),
  win32: ['segoeui.ttf', 'arial.ttf', 'Nirmala.ttc', 'Nirmala.ttf', 'LeelawUI.ttf', 'msyh.ttc', 'simsun.ttc', 'YuGothR.ttc', 'meiryo.ttc', 'malgun.ttf', 'seguisym.ttf'].map(
    (file) => windows + file,
  ),
  linux: [
    'truetype/dejavu/DejaVuSans.ttf', 'truetype/noto/NotoSans-Regular.ttf', 'truetype/noto/NotoSansDevanagari-Regular.ttf',
    'truetype/noto/NotoSansArabic-Regular.ttf', 'truetype/noto/NotoSansHebrew-Regular.ttf', 'truetype/noto/NotoSansThai-Regular.ttf',
    'truetype/noto/NotoSansBengali-Regular.ttf', 'truetype/noto/NotoSansTamil-Regular.ttf', 'truetype/noto/NotoSansTelugu-Regular.ttf',
    'truetype/noto/NotoSansGujarati-Regular.ttf', 'truetype/noto/NotoSansKannada-Regular.ttf', 'truetype/noto/NotoSansMalayalam-Regular.ttf', 'truetype/droid/DroidSansFallbackFull.ttf',
    'truetype/wqy/wqy-microhei.ttc', 'opentype/noto/NotoSansCJK-Regular.ttc', 'google-noto-cjk/NotoSansCJK-Regular.ttc', 'noto-cjk/NotoSansCJK-Regular.ttc',
  ].map((file) => `/usr/share/fonts/${file}`),
};

/** The fewest of this computer's fonts, in the order above, that have as many of the characters as can be had. */
async function findSystemFonts(text) {
  let left = Array.from(text);
  const found = [];
  for (const path of SYSTEM_FONTS[process.platform] ?? SYSTEM_FONTS.linux) {
    if (!left.length) break;
    const data = await readFile(path).catch(() => undefined);
    if (!data) continue;
    const covered = fontCovers(data, left.join(''));
    if (!covered) continue;
    found.push({ path, data });
    left = left.filter((char) => !covered.includes(char));
  }
  return found;
}

const args = process.argv.slice(2);
if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}

let input;
let output;
let from;
let imageRoot;
let strict = false;
let quiet = false;
let systemFonts = true;
let hyphenate;
const options = {};
const files = { fallback: [] };
const number = (value, flag) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    console.error(`${flag} needs a number.`);
    process.exit(2);
  }
  return parsed;
};
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  const next = () => {
    const value = args[(index += 1)];
    if (value === undefined) {
      console.error(`${arg} needs a value.\n\n${USAGE}`);
      process.exit(2);
    }
    return value;
  };
  if (arg === '-o' || arg === '--output') output = next();
  else if (arg === '--from') from = next();
  else if (arg === '--title') options.title = next();
  else if (arg === '--author') options.author = next();
  else if (arg === '--lang') options.lang = next();
  else if (arg === '--dir') options.dir = next();
  else if (arg === '--page') options.page = next();
  else if (arg === '--margin') options.margin = number(next(), arg);
  else if (arg === '--font') options.font = next();
  else if (arg === '--font-size') options.fontSize = number(next(), arg);
  else if (arg === '--font-file') files.regular = next();
  else if (arg === '--bold-file') files.bold = next();
  else if (arg === '--italic-file') files.italic = next();
  else if (arg === '--bold-italic-file') files.boldItalic = next();
  else if (arg === '--code-font-file') files.code = next();
  else if (arg === '--fallback-font') files.fallback.push(next());
  else if (arg === '--no-system-fonts') systemFonts = false;
  else if (arg === '--images') imageRoot = next();
  else if (arg === '--base-url') options.baseUrl = next();
  else if (arg === '--header') options.header = next();
  else if (arg === '--footer') options.footer = next();
  else if (arg === '--page-numbers') options.pageNumbers = true;
  else if (arg === '--no-bookmarks') options.bookmarks = false;
  else if (arg === '--footnotes') options.footnotes = next();
  else if (arg === '--hyphenate') hyphenate = next();
  else if (arg === '--pdfa') options.pdfa = true;
  else if (arg === '--stable') [options.compress, systemFonts] = ['stable', false];
  else if (arg === '--strict') strict = true;
  else if (arg === '--quiet') quiet = true;
  else if (arg.startsWith('-')) {
    console.error(`Unknown option ${arg}\n\n${USAGE}`);
    process.exit(2);
  } else input = arg;
}
if (!input || !output) {
  console.error(`An input file and -o <file.pdf> are required.\n\n${USAGE}`);
  process.exit(2);
}
if (options.page && !['letter', 'a4'].includes(options.page)) {
  console.error('--page is letter or a4.');
  process.exit(2);
}
if (options.footnotes && !['page', 'end'].includes(options.footnotes)) {
  console.error('--footnotes is page or end.');
  process.exit(2);
}
if (hyphenate && !/^[a-z][a-z-]*$/i.test(hyphenate)) {
  console.error('--hyphenate takes a language, such as en-us or de.');
  process.exit(2);
}
if (options.dir && !['auto', 'ltr', 'rtl'].includes(options.dir)) {
  console.error('--dir is auto, ltr or rtl.');
  process.exit(2);
}
if (options.font && !['Helvetica', 'Times', 'Courier'].includes(options.font)) {
  console.error('--font is Helvetica, Times or Courier; use --font-file to embed another font.');
  process.exit(2);
}

async function optional(name, why) {
  try {
    return await import(name);
  } catch {
    console.error(`${why} needs ${name}: npm i ${name}`);
    process.exit(2);
  }
}

const warnings = [];
try {
  const byExtension = { '.md': 'markdown', '.markdown': 'markdown', '.html': 'html', '.htm': 'html', '.docx': 'docx' }[extname(input).toLowerCase()];
  const format = from ?? byExtension;
  let doc;
  if (format === 'docx') {
    const { readDocx } = await optional('@editora/docx', 'Reading .docx files');
    const result = await readDocx(await readFile(input), { comments: false });
    doc = result.doc;
    // The file's own page, header and footer, unless the command line says otherwise.
    if (result.layout) for (const key of ['page', 'margin', 'header', 'footer']) options[key] ??= result.layout[key];
    warnings.push(...result.warnings);
  } else {
    const source = await readFile(input, 'utf8');
    if (format === 'ast') doc = JSON.parse(source);
    else {
      const { read, Report } = await optional('@editora/rich-text-convert', `Reading ${format ?? 'this format'}`);
      const report = new Report();
      // .json files are detected (Tiptap, Lexical, Slate...) when --from is left out.
      doc = read(extname(input).toLowerCase() === '.json' && !format ? JSON.parse(source) : source, format, report);
      warnings.push(...report.warnings);
    }
  }

  if (files.regular || files.code || files.fallback.length) {
    options.fonts = {};
    if (files.regular) {
      options.fonts.body = { regular: await readFile(files.regular) };
      for (const key of ['bold', 'italic', 'boldItalic']) if (files[key]) options.fonts.body[key] = await readFile(files[key]);
    }
    if (files.code) options.fonts.code = { regular: await readFile(files.code) };
    if (files.fallback.length) options.fonts.fallback = await Promise.all(files.fallback.map((file) => readFile(file)));
  }

  // Joins the letters of Arabic, Hindi, Thai and others; asked for only when the document has them.
  const shaper = await import('harfbuzzjs').catch(() => undefined);
  if (shaper) options.fonts = { ...options.fonts, shaper };

  if (hyphenate) options.hyphenation = (await optional(`hyphenation.${hyphenate.toLowerCase()}`, 'Breaking words')).default;

  if (systemFonts) {
    options.fonts ??= {};
    options.fonts.load = async ({ scripts, text }) => {
      const found = await findSystemFonts(text);
      if (found.length && !quiet) console.error(`Using ${found.map((font) => basename(font.path)).join(', ')} for ${scripts.join(', ')}`);
      return found.map((font) => font.data);
    };
  }

  // data: and http(s) images use the built-in loader. Local images are read only from inside one folder,
  // so a document cannot pull in other files.
  const root = resolve(imageRoot ?? dirname(input));
  const builtIn = defaultImageLoader(options.baseUrl);
  options.loadImage = async (src) => {
    if (/^(data:|https?:)/i.test(src)) return builtIn(src);
    if (/^[a-z][a-z\d+.-]*:/i.test(src) && !/^file:/i.test(src)) return undefined;
    let path;
    try {
      path = resolve(root, decodeURIComponent(src.replace(/^file:\/\//i, '').replace(/[?#].*$/, '')));
    } catch {
      return undefined;
    }
    const inside = relative(root, path);
    if (inside && !inside.startsWith('..') && !isAbsolute(inside)) {
      const bytes = await readFile(path).catch(() => undefined);
      if (bytes) return bytes;
    }
    // Not a local file: relative to the site, when --base-url says where that is.
    return options.baseUrl ? builtIn(src) : undefined;
  };

  const result = await writePdf(doc, options);
  warnings.push(...result.warnings);
  await writeFile(output, result.data);
  if (!quiet) console.error(`Wrote ${output}: ${result.pageCount} page${result.pageCount === 1 ? '' : 's'}${result.pdfua ? ', PDF/UA' : ''}${result.pdfa ? ', PDF/A-2a' : ''}`);
} catch (error) {
  console.error(`editora-pdf: ${error.message}`);
  process.exit(2);
}

if (!quiet) for (const warning of warnings) console.error(`warning: ${warning}`);
if (strict && warnings.length) process.exit(1);
