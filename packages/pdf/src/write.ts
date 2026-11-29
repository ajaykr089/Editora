/** The document tree to a PDF file. */

import { inlineText, type Block, type Doc, type Inline, type Link } from './ast.js';
import { canvasRasterize, defaultLoader, ImageError, readImage, sniff, type ImageOptions, type PdfImage } from './image.js';
import { deflate } from './compress.js';
import { FontSet, type FontOptions, type StandardFamily } from './fonts.js';
import { drawPlaced, layoutDocument } from './layout.js';
import { paginate } from './paginate.js';
import { Canvas, FontResources } from './render.js';
import type { Report } from './report.js';
import { name, PdfFile, Raw, type PdfDict, type Ref } from './serialize.js';
import { StructElem } from './structure.js';

export type PageSize = 'letter' | 'a4' | { width: number; height: number };

export interface PdfOptions extends ImageOptions {
  /** Document title, shown in the viewer's title bar. Defaults to the text of the first heading. */
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  /** Document language, e.g. `en-US` (the default). Screen readers use it to pick a voice. */
  lang?: string;
  /** `letter` (the default), `a4`, or a size in points (1/72 inch). */
  page?: PageSize;
  /** Page margins in points: one number for all sides, or each side. Default 72 (one inch). */
  margin?: number | { top?: number; right?: number; bottom?: number; left?: number };
  /** Body font: one of the fonts every PDF reader has. Default Helvetica. Code uses Courier. */
  font?: StandardFamily;
  /**
   * Font files (.ttf, .otf, .ttc) to embed: a body or code family that replaces the standard font, and fallbacks for
   * characters it lacks, such as other scripts. Only the glyphs used are embedded from TrueType fonts.
   */
  fonts?: FontOptions;
  /** Body text size in points. Default 11. */
  fontSize?: number;
  /** Line height as a multiple of the font size. Default 1.35. */
  lineHeight?: number;
  /** Links that are not absolute URLs (`/pricing`, `docs/setup`) are resolved against this. Without it they are not clickable. */
  baseUrl?: string;
  /** Stored as the creation date. Left out by default, so the same document always gives the same bytes. */
  date?: Date;
  /** Compress page content (default true). Turn off to read the content streams while debugging. */
  compress?: boolean;
}

export interface PdfResult {
  data: Uint8Array;
  pageCount: number;
}

const PAGES = {
  letter: { width: 612, height: 792 },
  a4: { width: 595.28, height: 841.89 },
};

const OPENABLE = /^(https?|mailto|tel|ftp):/i;

function resolveLinkWith(baseUrl: string | undefined, report: Report): (link: Link) => string | undefined {
  return (link) => {
    const href = link.href.trim();
    if (OPENABLE.test(href)) {
      try {
        return new URL(href).href;
      } catch {
        return undefined;
      }
    }
    // Anything else with a scheme (javascript:, data:...) is never made clickable.
    if (/^[a-z][a-z\d+.-]*:/i.test(href)) return undefined;
    if (href.startsWith('#')) {
      report.warn('Links to places inside the document are not clickable yet');
      return undefined;
    }
    if (baseUrl) {
      try {
        const url = new URL(href, baseUrl);
        if (OPENABLE.test(url.href)) return url.href;
      } catch {
        // Fall through to the warning.
      }
    }
    report.warn('Relative links are not clickable in a PDF; pass baseUrl to resolve them');
    return undefined;
  };
}

function collectImages(blocks: Block[], out: Set<string>): Set<string> {
  const inline = (inlines: Inline[]) => inlines.forEach((node) => node.type === 'image' && out.add(node.src));
  for (const block of blocks) {
    if (block.type === 'image') out.add(block.src);
    else if (block.type === 'paragraph' || block.type === 'heading') inline(block.children);
    else if (block.type === 'blockquote') collectImages(block.children, out);
    else if (block.type === 'list') block.items.forEach((item) => collectImages(item.children, out));
    else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => collectImages(cell.children, out)));
  }
  return out;
}

const FORMAT_NAMES: Record<string, string> = { 'image/gif': 'GIF', 'image/webp': 'WebP', 'image/svg+xml': 'SVG', 'image/bmp': 'BMP', 'image/avif': 'AVIF' };

/** Load and read every image once, before layout, and say why any could not be used. */
async function loadImages(blocks: Block[], options: PdfOptions): Promise<{ images: Map<string, PdfImage>; problems: Map<string, string> }> {
  const images = new Map<string, PdfImage>();
  const problems = new Map<string, string>();
  const load = options.loadImage ?? defaultLoader(options.baseUrl);
  const rasterize = options.rasterizeImage ?? canvasRasterize;
  await Promise.all(
    Array.from(collectImages(blocks, new Set())).map(async (src) => {
      let bytes: Uint8Array | undefined;
      try {
        const loaded = await load(src);
        bytes = loaded === undefined ? undefined : loaded instanceof Uint8Array ? loaded : new Uint8Array(loaded);
      } catch {
        bytes = undefined;
      }
      if (!bytes?.length) {
        problems.set(src, 'Images that could not be loaded were written as their alt text');
        return;
      }
      let size: { width?: number; height?: number } | undefined;
      const type = sniff(bytes);
      if (type && type !== 'image/png' && type !== 'image/jpeg') {
        const raster = await rasterize(bytes, type).catch(() => undefined);
        if (!raster) {
          problems.set(src, `${FORMAT_NAMES[type]} images need rasterizeImage to go into a PDF; their alt text was written instead`);
          return;
        }
        if (raster instanceof Uint8Array || raster instanceof ArrayBuffer) bytes = new Uint8Array(raster);
        else {
          bytes = new Uint8Array(raster.data);
          size = raster;
        }
      }
      try {
        images.set(src, await readImage(bytes, size));
      } catch (error) {
        const reason = error instanceof ImageError ? error.message : 'damaged';
        problems.set(
          src,
          reason === 'too-large'
            ? 'Images over 50 megapixels were written as their alt text'
            : reason === 'no-decompression'
              ? 'PNG images with transparency need DecompressionStream, which this browser lacks; their alt text was written instead'
              : reason.startsWith('unsupported')
                ? 'Images in a format PDF cannot hold were written as their alt text'
                : 'Images that could not be read (damaged files) were written as their alt text',
        );
      }
    }),
  );
  return { images, problems };
}

function firstHeading(blocks: Block[]): string | undefined {
  for (const block of blocks) {
    if (block.type === 'heading') return inlineText(block.children).replace(/\s+/g, ' ').trim() || undefined;
  }
  return undefined;
}

/** PDF date string, in UTC: D:YYYYMMDDHHmmSSZ. */
function pdfDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `D:${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function listMissing(missing: Set<string>): string {
  const chars = Array.from(missing);
  const shown = chars.slice(0, 12).map((char) => (char.trim() ? char : `U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`));
  return chars.length > 12 ? `${shown.join(' ')} and ${chars.length - 12} more` : shown.join(' ');
}

export async function writePdfDoc(doc: Doc, report: Report, options: PdfOptions = {}): Promise<PdfResult> {
  const page = typeof options.page === 'object' ? options.page : PAGES[options.page ?? 'letter'];
  if (!(page.width > 0 && page.height > 0)) throw new RangeError('page width and height must be positive numbers of points');
  const margin = typeof options.margin === 'object' ? options.margin : { top: options.margin, right: options.margin, bottom: options.margin, left: options.margin };
  const top = margin.top ?? 72;
  const right = margin.right ?? 72;
  const bottom = margin.bottom ?? 72;
  const left = margin.left ?? 72;
  const contentWidth = page.width - left - right;
  const contentHeight = page.height - top - bottom;
  if (contentWidth < 36 || contentHeight < 36) throw new RangeError('the margins leave less than half an inch for content');
  const fontSize = options.fontSize ?? 11;
  if (!(fontSize > 0)) throw new RangeError('fontSize must be a positive number');

  const fonts = new FontSet(options.font ?? 'Helvetica', options.fonts);
  const root = new StructElem('Document', null);
  const { images, problems } = await loadImages(doc.children, options);
  const flow = layoutDocument(doc.children, left, contentWidth, root, {
    fonts,
    report,
    settings: { fontSize, lineHeight: options.lineHeight ?? 1.35, pageHeight: contentHeight },
    resolveLink: resolveLinkWith(options.baseUrl, report),
    image: (src) => images.get(src),
    onMissingImage: (src) => report.warn(problems.get(src) ?? 'Images that could not be loaded were written as their alt text'),
  });

  const pages = paginate(flow, contentHeight);
  if (!pages.length) pages.push([]);

  const file = new PdfFile();
  const catalog = file.alloc();
  const pageTree = file.alloc();
  const resources = file.alloc();
  const fontResources = new FontResources();
  const compress = options.compress !== false;
  const pageRefs: Ref[] = [];

  for (const [index, placed] of pages.entries()) {
    const canvas = new Canvas(index, page.height, fontResources);
    drawPlaced(canvas, placed, top);

    const content = canvas.content();
    const packed = compress ? await deflate(content) : null;
    const contents = packed === null ? file.addStream({}, content) : file.addStream({ Filter: name('FlateDecode') }, packed);
    const pageRef = file.alloc();
    const annots = canvas.links.map((link) =>
      file.add({
        Type: name('Annot'),
        Subtype: name('Link'),
        Rect: link.rect,
        Border: [0, 0, 0],
        F: 4,
        Contents: link.uri,
        A: { S: name('URI'), URI: new Raw(`(${link.uri.replace(/[\\()]/g, (char) => `\\${char}`)})`) },
      }),
    );
    file.set(pageRef, {
      Type: name('Page'),
      Parent: pageTree,
      MediaBox: [0, 0, page.width, page.height],
      Resources: resources,
      Contents: contents,
      Annots: annots.length ? annots : undefined,
    });
    pageRefs.push(pageRef);
  }

  const fontDict: PdfDict = {};
  for (const [key, face] of fontResources.entries()) fontDict[key] = await face.write(file, compress);
  const xobjects: PdfDict = {};
  for (const [key, image] of fontResources.images()) xobjects[key] = await image.write(file, compress);
  const hasImages = Object.keys(xobjects).length > 0;
  file.set(resources, {
    Font: fontDict,
    XObject: hasImages ? xobjects : undefined,
    ProcSet: hasImages ? [name('PDF'), name('Text'), name('ImageB'), name('ImageC'), name('ImageI')] : [name('PDF'), name('Text')],
  });
  file.set(pageTree, { Type: name('Pages'), Kids: pageRefs, Count: pageRefs.length });

  const title = options.title ?? firstHeading(doc.children);
  const lang = options.lang ?? 'en-US';
  file.set(catalog, {
    Type: name('Catalog'),
    Pages: pageTree,
    Lang: lang,
    ViewerPreferences: title ? { DisplayDocTitle: true } : undefined,
  });
  const info = file.add({
    Title: title,
    Author: options.author,
    Subject: options.subject,
    Keywords: options.keywords?.length ? options.keywords.join(', ') : undefined,
    Producer: '@editora/pdf',
    CreationDate: options.date ? pdfDate(options.date) : undefined,
  });

  if (fonts.missing.size) {
    const which = options.fonts ? 'the fonts' : 'the standard PDF fonts';
    report.warn(`Characters ${which} cannot show were replaced by "?" (pass a font that has them in fonts.fallback): ${listMissing(fonts.missing)}`);
  }
  if (fonts.needsShaping.size) {
    report.warn(`Text in ${Array.from(fonts.needsShaping).join(', ')} needs shaping, which is not supported yet: letters may not join or combine correctly`);
  }
  if (fonts.rightToLeft.size) {
    report.warn(`Right-to-left text (${Array.from(fonts.rightToLeft).join(', ')}) was written left to right`);
  }
  return { data: file.build(catalog, info), pageCount: pageRefs.length };
}
