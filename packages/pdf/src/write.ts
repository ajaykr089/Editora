/** The document tree to a PDF file. */

import { inlineText, type Block, type Doc, type Inline, type Link } from './ast.js';
import { canvasRasterize, defaultLoader, ImageError, isBitmap, readImage, sniff, type ImageOptions, type PdfImage } from './image.js';
import { compressor } from './compress.js';
import { firstDirection } from './bidi.js';
import { FontSet, loadShaper, withLoadedFonts, type FontOptions, type StandardFamily } from './fonts.js';
import { hyphenator, type Hyphenation } from './hyphenate.js';
import { drawLine, drawPlaced, itemLabel, layoutDocument, layoutNote, slug, type Heading, type LayoutEnv } from './layout.js';
import { Notes, targetOf } from './notes.js';
import { paginate } from './paginate.js';
import { Canvas, FontResources } from './render.js';
import type { Report } from './report.js';
import { name, PdfFile, Raw, type PdfDict, type Ref } from './serialize.js';
import { StructElem } from './structure.js';
import type { SvgImage } from './svg.js';
import { writeStructure, xmpPacket, type TaggedAnnotation } from './tagged.js';
import { breakLines, COLORS, directItems, pushText, type Item, type RunStyle } from './text.js';
import { EmbeddedFace } from './embedded.js';

export type PageSize = 'letter' | 'a4' | { width: number; height: number };

export interface PdfOptions extends ImageOptions {
  /** Document title, shown in the viewer's title bar. Defaults to the text of the first heading. */
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  /** Document language, e.g. `en-US` (the default). Screen readers use it to pick a voice. */
  lang?: string;
  /**
   * Text direction. `auto` (the default) goes by the first letter of each paragraph, list and table: Arabic and Hebrew
   * run from the right, with their lists, quotes and tables mirrored.
   */
  dir?: 'auto' | 'ltr' | 'rtl';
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
  /** Stored as the creation date. Left out by default, so the same document gives the same bytes on every run. */
  date?: Date;
  /**
   * Compress the file (default true). Each browser has its own compressor, so compressed files differ a little between
   * them: `'stable'` uses one of our own, and leaves nothing else to the browser either. The same document and fonts then
   * give the same bytes in every browser and in Node, and take longer. AVIF images need `rasterizeImage` with it.
   * `false` leaves the content streams readable, for debugging.
   */
  compress?: boolean | 'stable';
  /**
   * Text at the top or bottom of every page, in the margin: a string, a function of the page number, or text for the
   * left, centre and right. `{page}` and `{pages}` are replaced by the page number and the page count.
   */
  header?: PageText | PageCorners;
  footer?: PageText | PageCorners;
  /** Shorthand for a centred footer "Page 1 of 3" (when the footer has no centre text of its own). */
  pageNumbers?: boolean;
  /** Where footnotes go: at the bottom of the page their number is on (the default), or at the end of the document. */
  footnotes?: 'page' | 'end';
  /** Page numbers in a table of contents (default true). They count from 1, like `{page}`. */
  contentsPageNumbers?: boolean;
  /**
   * Break long words at the end of a line: patterns for the document's language, such as the default export of the
   * `hyphenation.en-us` or `hyphenation.de` package, or a function that cuts a word into its pieces.
   */
  hyphenation?: Hyphenation;
  /**
   * Write PDF/A-2a, the form of PDF for archives: everything needed to show the file is inside it. Needs fonts of your
   * own (`fonts.body`), like PDF/UA. When the document cannot meet it, a warning says why and the file does not claim it.
   */
  pdfa?: boolean;
  /** Bookmarks from the headings, in the viewer's sidebar (default true). */
  bookmarks?: boolean;
  /**
   * Called again and again during the work, between blocks and pages. Return a promise to let the page or app draw and answer
   * in the meantime; throw to stop. Without it the document is written in one go.
   */
  pause?: () => void | Promise<void>;
}

export type PageText = string | ((page: { number: number; count: number }) => string);

export interface PageCorners {
  left?: PageText;
  center?: PageText;
  right?: PageText;
}

export interface PdfResult {
  data: Uint8Array;
  pageCount: number;
  /** Whether the file declares PDF/UA-1 conformance (embedded fonts, a title, alt text for every image). */
  pdfua: boolean;
  /** Whether the file declares PDF/A-2a conformance (asked for with `pdfa`). */
  pdfa: boolean;
  unreadable: UnreadableText;
}

/** Text that is not in the file as it should be read. Empty lists for a document the fonts can show. */
export interface UnreadableText {
  /** Characters no font has, written as "?". */
  missing: string[];
  /** Scripts whose letters should join or combine, and do not. */
  unshaped: string[];
  /** Always empty: right-to-left text is written right to left. Kept for code that reads it. */
  reversed: string[];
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
    // Links inside the document go to a heading; they are matched once the pages are drawn.
    if (href.startsWith('#') && href.length > 1) return href;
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

const hasFormula = (blocks: Block[]): boolean =>
  blocks.some((block) => {
    if (block.type === 'paragraph' || block.type === 'heading') return block.children.some((node) => node.type === 'text' && !!node.formula);
    if (block.type === 'blockquote') return hasFormula(block.children);
    if (block.type === 'list') return block.items.some((item) => hasFormula(item.children));
    return block.type === 'table' && block.rows.some((row) => row.cells.some((cell) => hasFormula(cell.children)));
  });

const SVG_PARTS: Record<string, string> = { filter: 'filters', image: 'linked pictures', foreignObject: 'HTML content' };
const FORMAT_NAMES: Record<string, string> = { 'image/gif': 'GIF', 'image/webp': 'WebP', 'image/svg+xml': 'SVG', 'image/bmp': 'BMP', 'image/avif': 'AVIF' };

/** Load and read every image once, before layout, and say why any could not be used. */
async function loadImages(blocks: Block[], options: PdfOptions, fonts: FontSet, report: Report): Promise<{ images: Map<string, PdfImage>; problems: Map<string, string> }> {
  const images = new Map<string, PdfImage>();
  const problems = new Map<string, string>();
  const load = options.loadImage ?? defaultLoader(options.baseUrl);
  /** The caller's own way first, then the browser's, which is fast but not the same in all of them, so not for the same bytes. */
  const convert = async (bytes: Uint8Array, type: string | undefined) => {
    if (!type || (!options.rasterizeImage && options.compress === 'stable')) return undefined;
    return (options.rasterizeImage ?? canvasRasterize)(bytes, type).catch(() => undefined);
  };
  const inside = defaultLoader(undefined);
  /** Pictures in an SVG image, which may be SVG images with pictures themselves. */
  const picture = (depth: number) => async (src: string): Promise<PdfImage | undefined> => {
    const loaded = await (src.startsWith('data:') ? inside : load)(src);
    if (!loaded) return undefined;
    const bytes = loaded instanceof Uint8Array ? loaded : new Uint8Array(loaded);
    const type = sniff(bytes);
    if (type === 'image/svg+xml') return depth < 4 ? (await import('./svg.js')).readSvg(bytes, fonts, picture(depth + 1)) : undefined;
    const raster = type === 'image/png' || type === 'image/jpeg' ? undefined : await convert(bytes, type);
    if (!raster) return readImage(bytes, undefined, options.pause);
    return readImage(new Uint8Array(raster instanceof Uint8Array || raster instanceof ArrayBuffer ? raster : raster.data));
  };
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
      let vector: SvgImage | undefined;
      if (type === 'image/svg+xml') {
        vector = await (await import('./svg.js')).readSvg(bytes, fonts, picture(1)).catch(() => undefined);
        // A picture that cannot be found would not be in the pixels either.
        if (vector && !vector.unsupported.some((part) => part !== 'image')) {
          images.set(src, vector);
          if (vector.unsupported.length) report.warn('Pictures that SVG images link to could not be loaded');
          return;
        }
      }
      if (type && type !== 'image/png' && type !== 'image/jpeg') {
        const raster = await convert(bytes, type);
        if (!raster && vector) {
          images.set(src, vector);
          report.warn(`SVG images were drawn without their ${vector.unsupported.map((part) => SVG_PARTS[part] ?? part).join(', ')}`);
          return;
        }
        if (!raster && !isBitmap(type)) {
          problems.set(src, `${FORMAT_NAMES[type]} images need rasterizeImage to go into a PDF; their alt text was written instead`);
          return;
        }
        if (raster instanceof Uint8Array || raster instanceof ArrayBuffer) bytes = new Uint8Array(raster);
        else if (raster) {
          bytes = new Uint8Array(raster.data);
          size = raster;
        }
      }
      try {
        images.set(src, await readImage(bytes, size, options.pause));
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

function cornersOf(value: PageText | PageCorners | undefined): PageCorners {
  if (value === undefined) return {};
  if (typeof value === 'string' || typeof value === 'function') return { center: value };
  return { ...value };
}

interface MarginText {
  fonts: FontSet;
  fontSize: number;
  left: number;
  width: number;
  dir: 'auto' | 'ltr' | 'rtl';
}

/** Header or footer text, centred on `baseline` in the margin, drawn as a pagination artifact. */
function drawMarginText(canvas: Canvas, corners: PageCorners, page: { number: number; count: number }, middle: number, kind: 'Header' | 'Footer', env: MarginText): void {
  const entries = (['left', 'center', 'right'] as const).filter((key) => corners[key] !== undefined);
  if (!entries.length) return;
  const size = env.fontSize * 0.8;
  const owner = new StructElem('Span', null);
  const style: RunStyle = { font: {}, size, rise: 0, lineSize: size, color: COLORS.muted, owner };
  const face = env.fonts.face({});
  const baseline = middle + ((face.ascent + face.descent) * size) / 2000;
  canvas.artifact(() => {
    for (const key of entries) {
      const value = corners[key]!;
      const text = (typeof value === 'function' ? value(page) : value).replace(/\{page\}/g, String(page.number)).replace(/\{pages\}/g, String(page.count));
      const items: Item[] = [];
      pushText(items, text.replace(/\s+/g, ' '), style, env.fonts, false);
      // One line; text too long for the page is cut.
      const rtl = env.dir === 'auto' ? firstDirection(text) === 'rtl' : env.dir === 'rtl';
      const [line] = breakLines(directItems(items.filter((item) => item.kind !== 'newline'), env.fonts, rtl), entries.length === 1 ? env.width : env.width / 3, env.fonts, false, false, rtl);
      if (!line) continue;
      const lineWidth = line.fragments.reduce((total, fragment) => total + fragment.width, 0);
      const x = key === 'left' ? env.left : key === 'right' ? env.left + env.width - lineWidth : env.left + (env.width - lineWidth) / 2;
      drawLine(canvas, line, x, baseline, baseline - size, size);
    }
  }, kind);
}

function countMissingAlt(elem: StructElem): number {
  let count = elem.type === 'Figure' && !elem.props.alt ? 1 : 0;
  for (const kid of elem.kids) if (!('mcid' in kid)) count += countMissingAlt(kid);
  return count;
}

/** Bookmarks: the headings as a tree, each going to the top of its heading. */
function writeOutline(file: PdfFile, headings: Heading[], anchors: Map<string, { page: number; top: number }>, destination: (target: { page: number; top: number }) => PdfDict[string]): Ref | undefined {
  interface Node { heading: Heading; ref: Ref; children: Node[]; level: number }
  const root: Node[] = [];
  const stack: Node[] = [];
  for (const heading of headings) {
    if (!anchors.has(heading.id)) continue;
    const node: Node = { heading, ref: file.alloc(), children: [], level: heading.level };
    while (stack.length && stack[stack.length - 1].level >= heading.level) stack.pop();
    (stack.length ? stack[stack.length - 1].children : root).push(node);
    stack.push(node);
  }
  if (!root.length) return undefined;
  const outlines = file.alloc();
  const count = (nodes: Node[]): number => nodes.reduce((total, node) => total + 1 + count(node.children), 0);
  const write = (nodes: Node[], parent: Ref) => {
    nodes.forEach((node, index) => {
      file.set(node.ref, {
        Title: node.heading.title || 'Untitled',
        Parent: parent,
        Prev: index > 0 ? nodes[index - 1].ref : undefined,
        Next: index < nodes.length - 1 ? nodes[index + 1].ref : undefined,
        First: node.children[0]?.ref,
        Last: node.children[node.children.length - 1]?.ref,
        Count: node.children.length ? count(node.children) : undefined,
        Dest: destination(anchors.get(node.heading.id)!),
      });
      write(node.children, node.ref);
    });
  };
  write(root, outlines);
  file.set(outlines, { Type: name('Outlines'), First: root[0].ref, Last: root[root.length - 1].ref, Count: count(root) });
  return outlines;
}

/** Languages written from right to left. */
const RTL_LANGUAGES = /^(?:ar|arc|ckb|dv|fa|he|iw|ks|ps|sd|syr|ug|ur|yi)(?:-(?!latn)|$)/i;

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

/** Every string that may end up on a page. */
function* allText(value: unknown, options?: PdfOptions): Iterable<string> {
  if (typeof value === 'string') yield value;
  else if (Array.isArray(value)) for (const item of value) yield* allText(item);
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) if (key !== 'src' && key !== 'href') yield* allText(item);
  }
  for (const text of [options?.header, options?.footer]) if (text && typeof text !== 'function') yield* allText(text);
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

  const shaper = await loadShaper(allText(doc, options), options.fonts?.shaper, options.lang);
  const fonts = new FontSet(options.font ?? 'Helvetica', await withLoadedFonts(allText(doc, options), options.font, options.fonts), shaper);
  const dir = options.dir ?? 'auto';
  const root = new StructElem('Document', null);
  const { images, problems } = await loadImages(doc.children, options, fonts, report);
  const headings: Heading[] = [];
  const math = hasFormula(doc.children) ? await import('./math.js') : undefined;
  /** The page each named place is on, once they are known. */
  const pageOf = new Map<string, number>();
  const notes = options.footnotes === 'end' ? undefined : new Notes(doc, itemLabel);
  const env: LayoutEnv = {
    fonts,
    report,
    settings: { fontSize, lineHeight: options.lineHeight ?? 1.35, pageHeight: contentHeight, dir, rtl: dir === 'auto' ? RTL_LANGUAGES.test(options.lang ?? '') : dir === 'rtl' },
    resolveLink: resolveLinkWith(options.baseUrl, report),
    headings,
    image: (src) => images.get(src),
    pause: options.pause,
    onMissingImage: (src) => report.warn(problems.get(src) ?? 'Images that could not be loaded were written as their alt text'),
    notes,
    math,
    hyphenate: options.hyphenation && hyphenator(options.hyphenation),
    pageNumber: options.contentsPageNumbers === false ? undefined : (href) => {
      const target = targetOf(href);
      const index = pageOf.get(target) ?? pageOf.get(slug(target));
      return index === undefined ? undefined : index + 1;
    },
  };
  let noteCount = 0;
  if (notes) notes.layout = (id, label, item, owner) => layoutNote(id, label, item.children, owner, left, contentWidth, env, `note-${(noteCount += 1)}`);
  const flow = await layoutDocument(doc.children, left, contentWidth, root, env);

  const pages = paginate(flow, contentHeight, { x: left, width: contentWidth, gap: fontSize * 0.9 });
  pages.forEach((placed, index) => placed.forEach(({ line, repeat }) => {
    if (!repeat) for (const anchor of line.anchors ?? []) if (!pageOf.has(anchor)) pageOf.set(anchor, index);
  }));
  if (!pages.length) pages.push([]);

  const file = new PdfFile();
  const catalog = file.alloc();
  const pageTree = file.alloc();
  const resources = file.alloc();
  const fontResources = new FontResources();
  const deflate = await compressor(options.compress, options.pause);
  const pageRefs = pages.map(() => file.alloc());
  const canvases: Canvas[] = [];

  const footer = cornersOf(options.footer);
  if (options.pageNumbers && !footer.center) footer.center = 'Page {page} of {pages}';
  const header = cornersOf(options.header);
  const marginText = { fonts, fontSize, left, width: contentWidth, dir };

  for (const [index, placed] of pages.entries()) {
    if (options.pause) await options.pause();
    const canvas = new Canvas(index, page.height, fontResources);
    drawPlaced(canvas, placed, top);
    const number = { number: index + 1, count: pages.length };
    drawMarginText(canvas, header, number, top / 2, 'Header', marginText);
    drawMarginText(canvas, footer, number, page.height - bottom / 2, 'Footer', marginText);
    canvases.push(canvas);
  }

  // Anchors are known once every page is drawn: links inside the document can now find their heading.
  const anchors = new Map<string, { page: number; top: number }>();
  canvases.forEach((canvas, index) => canvas.anchors.forEach((anchor) => anchors.has(anchor.id) || anchors.set(anchor.id, { page: index, top: anchor.top })));
  const destination = (target: { page: number; top: number }) => [pageRefs[target.page], name('XYZ'), left, page.height - target.top, null];
  const findAnchor = (href: string) => {
    const target = targetOf(href);
    return anchors.get(target) ?? anchors.get(slug(target));
  };

  const annotations: TaggedAnnotation[] = [];
  for (const [index, canvas] of canvases.entries()) {
    if (options.pause) await options.pause();
    const content = canvas.content();
    const packed = (await deflate?.(content)) ?? null;
    const contents = packed === null ? file.addStream({}, content) : file.addStream({ Filter: name('FlateDecode') }, packed);
    const annots: Ref[] = [];
    for (const link of canvas.links) {
      let action: PdfDict;
      if (link.uri.startsWith('#')) {
        const target = findAnchor(link.uri);
        if (!target) {
          report.warn('Links to places that are not headings or paragraphs in the document are not clickable');
          continue;
        }
        action = { S: name('GoTo'), D: destination(target) };
      } else {
        action = { S: name('URI'), URI: new Raw(`(${link.uri.replace(/[\\()]/g, (char) => `\\${char}`)})`) };
      }
      const structParent = pages.length + annotations.length;
      const ref = file.add({
        Type: name('Annot'),
        Subtype: name('Link'),
        Rect: link.rect,
        Border: [0, 0, 0],
        F: 4,
        Contents: link.uri.startsWith('#') ? `Go to ${link.uri.slice(1)}` : link.uri,
        A: action,
        StructParent: structParent,
      });
      annots.push(ref);
      annotations.push({ ref, page: index, owner: link.owner, structParent });
    }
    file.set(pageRefs[index], {
      Type: name('Page'),
      Parent: pageTree,
      MediaBox: [0, 0, page.width, page.height],
      Resources: resources,
      Contents: contents,
      Annots: annots.length ? annots : undefined,
      // Tab through links in the order of the structure (PDF/UA).
      Tabs: name('S'),
      StructParents: index,
    });
  }

  const fontDict: PdfDict = {};
  for (const [key, face] of fontResources.entries()) fontDict[key] = await face.write(file, deflate);
  const xobjects: PdfDict = {};
  for (const [key, image] of fontResources.images()) xobjects[key] = await image.write(file, deflate);
  Object.assign(xobjects, await fontResources.writeForms(file, resources, deflate));
  const hasImages = Object.keys(xobjects).length > 0;
  file.set(resources, {
    Font: fontDict,
    XObject: hasImages ? xobjects : undefined,
    ...fontResources.rest(file),
    ProcSet: hasImages ? [name('PDF'), name('Text'), name('ImageB'), name('ImageC'), name('ImageI')] : [name('PDF'), name('Text')],
  });
  file.set(pageTree, { Type: name('Pages'), Kids: pageRefs, Count: pageRefs.length });

  if (options.pause) await options.pause();
  const structTree = writeStructure(file, root, pageRefs, canvases.map((canvas) => canvas.marks), annotations);
  const outlines = options.bookmarks === false ? undefined : writeOutline(file, headings, anchors, destination);

  const title = options.title ?? firstHeading(doc.children);
  const lang = options.lang ?? 'en-US';
  const keywords = options.keywords?.length ? options.keywords.join(', ') : undefined;

  // PDF/UA-1 is claimed only when the file can meet it: every font embedded, a title, and alt text for every image.
  const unembedded = fontResources.entries().some(([, face]) => !(face instanceof EmbeddedFace));
  const missingAlt = countMissingAlt(root);
  if (missingAlt) report.warn('Images without alt text cannot be described by screen readers; give every image alt text');
  const pdfua = !unembedded && !!title && missingAlt === 0;

  let pdfa = false;
  let intent: Ref | undefined;
  if (options.pdfa) {
    const obstacles = [
      ...(unembedded ? ['fonts have to be in the file (pass fonts.body, and fonts.code for code)'] : []),
      ...(fontResources.images().some(([, image]) => image.cmyk) ? ['CMYK images have to be RGB'] : []),
      ...(fonts.missing.size ? ['every character needs a font that has it'] : []),
    ];
    pdfa = obstacles.length === 0;
    if (!pdfa) report.warn(`The file is not PDF/A: ${obstacles.join('; ')}`);
    else {
      const profile = (await import('./icc.js')).srgbProfile();
      const packed = (await deflate?.(profile)) ?? null;
      const srgb = 'sRGB IEC61966-2.1';
      intent = file.add({
        Type: name('OutputIntent'),
        S: name('GTS_PDFA1'),
        OutputConditionIdentifier: srgb,
        Info: srgb,
        DestOutputProfile: file.addStream(packed === null ? { N: 3 } : { N: 3, Filter: name('FlateDecode') }, packed ?? profile),
      });
    }
  }

  const metadata = file.addStream({ Type: name('Metadata'), Subtype: name('XML') }, xmpPacket({ title, author: options.author, subject: options.subject, keywords, lang, date: options.date?.toISOString().replace(/\.\d+Z$/, 'Z'), pdfua, pdfa }));
  file.set(catalog, {
    Type: name('Catalog'),
    Pages: pageTree,
    Lang: lang,
    MarkInfo: { Marked: true },
    StructTreeRoot: structTree,
    Metadata: metadata,
    OutputIntents: intent && [intent],
    Outlines: outlines,
    ViewerPreferences: title ? { DisplayDocTitle: true } : undefined,
  });
  const info = file.add({
    Title: title,
    Author: options.author,
    Subject: options.subject,
    Keywords: keywords,
    Producer: '@editora/pdf',
    CreationDate: options.date ? pdfDate(options.date) : undefined,
  });

  if (fonts.missing.size) {
    const which = options.fonts ? 'the fonts' : 'the standard PDF fonts';
    report.warn(`Characters ${which} cannot show were replaced by "?" (pass a font that has them in fonts.fallback, or fonts.load): ${listMissing(fonts.missing)}`);
  }
  if (fonts.replaced.size) {
    report.warn(`Text in ${Array.from(fonts.replaced).join(', ')} was written in ${options.fonts?.body ? 'the body font' : 'the closest standard font'}`);
  }
  if (fonts.needsShaping.size) {
    report.warn(`Text in ${Array.from(fonts.needsShaping).join(', ')} needs shaping: its letters may not join or combine correctly. ${options.fonts?.shaper ? 'The font has no rules for them; pass one that does' : 'Pass the harfbuzzjs package as fonts.shaper'}`);
  }
  if (options.pause) await options.pause();
  return { data: await file.build(catalog, info, deflate), pageCount: pageRefs.length, pdfua, pdfa, unreadable: { missing: Array.from(fonts.missing), unshaped: Array.from(fonts.needsShaping), reversed: [] } };
}
