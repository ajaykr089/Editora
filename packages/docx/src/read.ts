import { cleanStyle, normalize, paragraph, type Align, type Block, type Doc, type ImageNode, type Inline, type Link, type ListItemNode, type ListNode, type Mark, type TableCellNode, type TextStyle } from './ast.js';
import type { Chart } from './charts.js';
import { anchorThreads, partOf, readComments, type CommentThread } from './comments.js';
import { readLayout, type PageLayout } from './layout.js';
import { isUnsafeHref } from './links.js';
import { mathAsText, mathFromWord } from './math.js';
import { base64, imageSize, imageType } from './media.js';
import type { Report } from './report.js';
import { child, children, find, findAll, isElement, parseXml, textContent, type XElement } from './xml.js';
import { DocxError, fromUtf8, openZip, utf8, type ZipFiles } from './zip.js';

export interface DocxImage {
  /** Path inside the .docx, e.g. `word/media/image1.png`. */
  path: string;
  contentType: string;
  data: Uint8Array;
  alt?: string;
}

export interface DocxRead {
  doc: Doc;
  layout: PageLayout;
  comments: CommentThread[];
}

export interface ReadOptions {
  /**
   * Where images go. Return the `src` to use (for example after uploading the
   * bytes). Default: a `data:` URL.
   */
  image?: (image: DocxImage) => string | Promise<string>;
  /** Tracked changes: keep the document as if they were accepted (default) or rejected. */
  trackedChanges?: 'accept' | 'reject';
  /**
   * Keep how text looks: colours, sizes and fonts that differ from the document's body text, alignment, image sizes,
   * column widths and cell colours. Default true; false keeps only structure and marks.
   */
  formatting?: boolean;
  /**
   * Charts: `image` (default) draws them as SVG pictures from the numbers in the file, `table` gives the numbers as a
   * table, and `false` leaves them out.
   */
  charts?: 'image' | 'table' | false;
  /** Read comments and mark the text they are about. Default true. */
  comments?: boolean;
  /** Keep empty paragraphs (Word documents often use them for spacing). Default false. */
  keepEmptyParagraphs?: boolean;
  /**
   * Infer structure from formatting when a file has none: typed bullets and
   * numbers become lists, and (in a document without heading styles) short,
   * bold, larger paragraphs become headings. Default true.
   */
  inferStructure?: boolean;
  /** Largest file accepted, in bytes. Default 100 MB. */
  maxSize?: number;
  /** Most bytes the parts read may expand to, in total; guards against "zip bombs". Default 500 MB. */
  maxUncompressedSize?: number;
}

interface Rel {
  target: string;
  external: boolean;
  type: string;
}

interface StyleInfo {
  id: string;
  name: string;
  type: string;
  basedOn?: string;
  pPr?: XElement;
  rPr?: XElement;
  /** Table styles: whether the first row has a look of its own. */
  firstRow?: boolean;
}

/** Checklists made with a box as the bullet: how Google Docs writes them, and many Word templates (in Wingdings). */
function boxBullet(lvl: XElement): boolean | undefined {
  const text = child(lvl, 'w:lvlText')?.attrs['w:val']?.trim() ?? '';
  if (/^[☐❏❑]$/.test(text)) return false;
  if (/^[☑☒]$/.test(text)) return true;
  if (!/^wingdings$/i.test(find(lvl, 'w:rFonts')?.attrs['w:ascii'] ?? '')) return undefined;
  return /^[\uf06f\uf071\uf0a8]$/.test(text) ? false : text === '\uf0fe' ? true : undefined;
}

interface Level {
  ordered: boolean;
  /** The bullet is an empty or a ticked box. */
  checked?: boolean;
  start: number;
  /** Where the item's text starts, in twips. */
  left?: number;
}

interface Numbering {
  /** Paragraphs with the same key count together, as Word's do when they share a definition. */
  key: string;
  levels: Level[];
}

interface Context {
  files: ZipFiles;
  rels: Map<string, Rel>;
  styles: Map<string, StyleInfo>;
  chains: Map<string, StyleInfo[]>;
  /** numId -> levels, with level overrides applied. */
  numbering: Map<string, Numbering>;
  /** The last number given out at each level, by numbering key. */
  counters: Map<string, Array<number | undefined>>;
  images: Map<string, { src: string; width?: number; height?: number }>;
  charts: Map<string, { src?: string; alt: string; width: number; height: number; table?: Block[] }>;
  /** Word's id of each comment that starts a thread -> the thread. */
  commentIds: Map<string, string>;
  /** How many formulas were read. */
  formulas: number;
  /** Threads whose text is being read now. */
  openComments: Set<string>;
  /** Bookmarks that links in the document point at. */
  targets: Set<string>;
  /** Bookmark names found since the last paragraph that was kept. */
  pendingIds: string[];
  /** Other bookmarks on a paragraph -> the one that became its id. */
  aliases: Map<string, string>;
  /** The look of most of the text, which is the page's to decide and not repeated on every run. */
  body: TextStyle;
  /** Background of the table cell being read. */
  cellFill?: string;
  footnotes: Map<string, XElement>;
  endnotes: Map<string, XElement>;
  notes: Array<{ kind: 'footnote' | 'endnote'; id: string }>;
  report: Report;
  options: ReadOptions;
  /** Blocks found inside runs (text boxes), emitted after the current paragraph. */
  after: Block[];
  field: FieldState;
  reported: Set<string>;
}

interface FieldState {
  depth: number;
  phase: 'instr' | 'result' | 'none';
  instr: string;
  link?: Link;
}

const MONOSPACE = /^(courier|courier new|consolas|menlo|monaco|lucida console|source code pro|fira code|fira mono|jetbrains mono|sf mono|roboto mono|ubuntu mono|dejavu sans mono|liberation mono|cascadia (code|mono)|inconsolata|andale mono)$/i;

// ---- package parts ------------------------------------------------------------------------

function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const segment of target.split('/')) {
    if (segment === '..') parts.pop();
    else if (segment !== '.') parts.push(segment);
  }
  return parts.join('/');
}

function readRels(files: ZipFiles, part: string): Map<string, Rel> {
  const relsPath = resolvePath(part, `_rels/${part.split('/').pop()}.rels`);
  const rels = new Map<string, Rel>();
  const data = files.get(relsPath);
  if (!data) return rels;
  for (const rel of findAll(parseXml(fromUtf8(data)), 'rel:Relationship')) {
    if (!rel.attrs.Id || !rel.attrs.Target) continue;
    const external = rel.attrs.TargetMode === 'External';
    rels.set(rel.attrs.Id, { target: external ? rel.attrs.Target : resolvePath(part, rel.attrs.Target), external, type: rel.attrs.Type ?? '' });
  }
  return rels;
}

const relOfType = (rels: Map<string, Rel>, suffix: string) => [...rels.values()].find((rel) => rel.type.endsWith(`/${suffix}`));

function readStyles(root: XElement | undefined): Map<string, StyleInfo> {
  const styles = new Map<string, StyleInfo>();
  for (const style of findAll(root, 'w:style')) {
    const id = style.attrs['w:styleId'];
    if (!id) continue;
    styles.set(id, {
      id,
      name: (child(style, 'w:name')?.attrs['w:val'] ?? id).toLowerCase(),
      type: style.attrs['w:type'] ?? 'paragraph',
      basedOn: child(style, 'w:basedOn')?.attrs['w:val'],
      pPr: child(style, 'w:pPr'),
      rPr: child(style, 'w:rPr'),
      ...(children(style, 'w:tblStylePr').some((part) => part.attrs['w:type'] === 'firstRow' && part.children.length) ? { firstRow: true } : {}),
    });
  }
  return styles;
}

function readNumbering(files: ZipFiles, path: string | undefined): Map<string, Numbering> {
  const out = new Map<string, Numbering>();
  const data = path && files.get(path);
  if (!data) return out;
  const root = parseXml(fromUtf8(data));
  const level = (lvl: XElement): Level => {
    const format = child(lvl, 'w:numFmt')?.attrs['w:val'] ?? 'decimal';
    const indent = child(child(lvl, 'w:pPr'), 'w:ind');
    const left = Number(indent?.attrs['w:left'] ?? indent?.attrs['w:start']);
    const checked = format === 'bullet' ? boxBullet(lvl) : undefined;
    return { ordered: format !== 'bullet' && format !== 'none', ...(checked === undefined ? {} : { checked }), start: Number(child(lvl, 'w:start')?.attrs['w:val'] ?? 1), ...(Number.isFinite(left) ? { left } : {}) };
  };
  const abstracts = new Map<string, Level[]>();
  // List styles: an abstractNum with numStyleLink has no levels of its own; the one with the matching styleLink does.
  const byStyleLink = new Map<string, Level[]>();
  const linked = new Map<string, string>();
  for (const abstract of findAll(root, 'w:abstractNum')) {
    const levels: Level[] = [];
    for (const lvl of children(abstract, 'w:lvl')) levels[Number(lvl.attrs['w:ilvl'] ?? 0)] = level(lvl);
    const id = abstract.attrs['w:abstractNumId'];
    abstracts.set(id, levels);
    const styleLink = child(abstract, 'w:styleLink')?.attrs['w:val'];
    if (styleLink && levels.length) byStyleLink.set(styleLink, levels);
    const numStyleLink = child(abstract, 'w:numStyleLink')?.attrs['w:val'];
    if (numStyleLink) linked.set(id, numStyleLink);
  }
  for (const [id, style] of linked) if (!abstracts.get(id)?.length) abstracts.set(id, byStyleLink.get(style) ?? []);
  for (const num of findAll(root, 'w:num')) {
    const abstractId = child(num, 'w:abstractNumId')?.attrs['w:val'] ?? '';
    const levels = [...(abstracts.get(abstractId) ?? [])];
    const overrides = children(num, 'w:lvlOverride');
    for (const override of overrides) {
      const index = Number(override.attrs['w:ilvl'] ?? 0);
      // An override can replace the whole level, or just restart its numbering.
      const replaced = child(override, 'w:lvl');
      if (replaced) levels[index] = level(replaced);
      const start = child(override, 'w:startOverride')?.attrs['w:val'];
      if (start !== undefined) levels[index] = { ...(levels[index] ?? { ordered: true, start: 1 }), start: Number(start) };
    }
    out.set(num.attrs['w:numId'], { key: overrides.length ? `num ${num.attrs['w:numId']}` : `abstract ${linked.get(abstractId) ?? abstractId}`, levels });
  }
  return out;
}

function readNotes(files: ZipFiles, path: string | undefined, name: string): Map<string, XElement> {
  const out = new Map<string, XElement>();
  const data = path && files.get(path);
  if (!data) return out;
  for (const note of findAll(parseXml(fromUtf8(data)), name)) {
    // Ids -1 and 0 are the separator notes.
    if (!note.attrs['w:type'] || note.attrs['w:type'] === 'normal') out.set(note.attrs['w:id'], note);
  }
  return out;
}

// ---- styles -------------------------------------------------------------------------------

/** A style and the ones it is based on. Kept per style: every paragraph and run asks. */
function styleChain(context: Context, id: string | undefined): StyleInfo[] {
  const first = id ?? '';
  const kept = context.chains.get(first);
  if (kept) return kept;
  const chain: StyleInfo[] = [];
  context.chains.set(first, chain);
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const style = context.styles.get(id);
    if (!style) break;
    chain.push(style);
    id = style.basedOn;
  }
  return chain;
}

type ParagraphKind = { kind: 'heading'; level: number } | { kind: 'quote' } | { kind: 'code' } | { kind: 'normal' };

function paragraphKind(context: Context, pPr: XElement | undefined): ParagraphKind {
  const chain = styleChain(context, child(pPr, 'w:pStyle')?.attrs['w:val']);
  for (const style of chain) {
    const heading = /^heading\s*([1-9])$/.exec(style.name);
    if (heading) return { kind: 'heading', level: Math.min(6, Number(heading[1])) };
    if (style.name === 'title') return { kind: 'heading', level: 1 };
    if (/quote|block text/.test(style.name)) return { kind: 'quote' };
    if (/\bcode\b|preformatted|source|macro text|verbatim/.test(style.name)) return { kind: 'code' };
  }
  const outline = child(pPr, 'w:outlineLvl')?.attrs['w:val'] ?? chain.map((style) => child(style.pPr, 'w:outlineLvl')?.attrs['w:val']).find((value) => value !== undefined);
  if (outline !== undefined && Number(outline) < 6) return { kind: 'heading', level: Number(outline) + 1 };
  return { kind: 'normal' };
}

function numberingOf(context: Context, pPr: XElement | undefined): { numId: string; ilvl: number } | undefined {
  let numPr = child(pPr, 'w:numPr');
  let ilvl = numPr ? child(numPr, 'w:ilvl')?.attrs['w:val'] : undefined;
  if (!child(numPr, 'w:numId')) {
    // List styles: the numbering can come from the paragraph style.
    for (const style of styleChain(context, child(pPr, 'w:pStyle')?.attrs['w:val'])) {
      const styled = child(style.pPr, 'w:numPr');
      if (child(styled, 'w:numId')) {
        numPr = styled;
        ilvl = ilvl ?? child(styled, 'w:ilvl')?.attrs['w:val'];
        break;
      }
    }
  }
  const numId = child(numPr, 'w:numId')?.attrs['w:val'];
  if (!numId || numId === '0') return undefined;
  return { numId, ilvl: Math.min(8, Number(ilvl ?? 0)) };
}

/** Count a numbered paragraph and return its number, as Word shows it. */
function nextNumber(context: Context, key: string, ilvl: number, start: number): number {
  let counts = context.counters.get(key);
  if (!counts) context.counters.set(key, (counts = []));
  const value = counts[ilvl] === undefined ? start : counts[ilvl]! + 1;
  counts[ilvl] = value;
  // Deeper levels start over under a new item.
  counts.length = ilvl + 1;
  return value;
}

/** A toggle property: <w:b/> is on, <w:b w:val="0"/> is off. */
function toggle(rPr: XElement | undefined, name: string): boolean | undefined {
  const element = child(rPr, name);
  if (!element) return undefined;
  const value = element.attrs['w:val'];
  return value === undefined || !['0', 'false', 'off', 'none'].includes(value);
}

/** Formatting the tree cannot hold: say so once per document, not once per run. */
function once(context: Context, message: string): void {
  if (context.reported.has(message)) return;
  context.reported.add(message);
  context.report.warn(message);
}

const PENS: Record<string, string> = {
  green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000',
  darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff',
};
/** The blues Word, Google Docs and this package colour links with: the link's look, not a colour someone picked. */
const LINK_BLUE = new Set(['#0563c1', '#0000ff', '#1155cc', '#0b57d0', '#467886']);
const colorOf = (value: string | undefined) => (value && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : undefined);

const fontOf = (rPr: XElement | undefined): string | undefined => {
  const fonts = child(rPr, 'w:rFonts');
  return (fonts?.attrs['w:ascii'] ?? fonts?.attrs['w:hAnsi'])?.trim() || undefined;
};
const sizeOf = (rPr: XElement | undefined): number | undefined => {
  const size = Number(child(rPr, 'w:sz')?.attrs['w:val']);
  return size > 0 ? size / 2 : undefined;
};

/** Formatting layers of a run, weakest first: the paragraph's own style (unless it is Normal), character styles, the run. */
function formattingLayers(context: Context, rPr: XElement | undefined, paragraphStyle: string | undefined): Array<XElement | undefined> {
  const styles = styleChain(context, paragraphStyle).filter((style) => !/^(normal|body text|list paragraph|no spacing|footnote text|endnote text)$/.test(style.name));
  const characters = styleChain(context, child(rPr, 'w:rStyle')?.attrs['w:val']).filter((style) => !/^(followed)?\s?hyperlink$|\bcode\b|verbatim|^(strong|emphasis|(footnote|endnote) reference)$/.test(style.name));
  return [...styles.reverse(), ...characters.reverse()].map((style) => style.rPr).concat(rPr);
}

/** Colour, background, size and font of a run, where they differ from the body text. */
function runStyle(context: Context, rPr: XElement | undefined, paragraphStyle: string | undefined, link: boolean): TextStyle | undefined {
  const style: TextStyle = {};
  for (const layer of formattingLayers(context, rPr, paragraphStyle)) {
    const color = child(layer, 'w:color')?.attrs['w:val'];
    if (color) style.color = colorOf(color);
    const fill = child(layer, 'w:shd')?.attrs['w:fill'];
    if (fill) style.background = colorOf(fill);
    const pen = child(layer, 'w:highlight')?.attrs['w:val'];
    if (pen && PENS[pen]) style.background = PENS[pen];
    style.size = sizeOf(layer) ?? style.size;
    style.font = fontOf(layer) ?? style.font;
  }
  if (style.color === (context.body.color ?? '#000000') || style.color === '#000000' || (link && style.color && LINK_BLUE.has(style.color))) delete style.color;
  if (style.background === '#ffffff') delete style.background;
  // White text needs the dark colour it was on; without it the text would vanish.
  if (style.color && /^#f[a-f]f[a-f]f[a-f]$/.test(style.color) && !style.background && !context.cellFill) delete style.color;
  if (style.size === context.body.size) delete style.size;
  if (style.font && (style.font === context.body.font || MONOSPACE.test(style.font) || /^(symbol|wingdings.*|webdings|ms gothic)$/i.test(style.font))) delete style.font;
  return cleanStyle(style);
}

/** What most of the text is set in: by direct formatting (Google Docs writes it on every run), or else the styles. */
function bodyStyle(context: Context, body: XElement | undefined, defaults: XElement | undefined, themeFont: string | undefined): TextStyle {
  const sizes = new Map<number | undefined, number>();
  const fonts = new Map<string | undefined, number>();
  for (const p of findAll(body, 'w:p')) {
    const pPr = child(p, 'w:pPr');
    if (paragraphKind(context, pPr).kind !== 'normal') continue;
    const styleId = child(pPr, 'w:pStyle')?.attrs['w:val'];
    for (const run of findAll(p, 'w:r')) {
      const length = children(run, 'w:t').reduce((sum, text) => sum + textContent(text).length, 0);
      if (!length) continue;
      const layers = formattingLayers(context, child(run, 'w:rPr'), styleId).reverse();
      const size = layers.map(sizeOf).find((value) => value !== undefined);
      const font = layers.map(fontOf).find((value) => value !== undefined);
      sizes.set(size, (sizes.get(size) ?? 0) + length);
      fonts.set(font, (fonts.get(font) ?? 0) + length);
    }
  }
  const most = <T>(weights: Map<T, number>) => [...weights].sort((a, b) => b[1] - a[1])[0]?.[0];
  const normal = [...context.styles.values()].find((style) => style.type === 'paragraph' && style.name === 'normal')?.rPr;
  const own = { size: sizeOf(normal) ?? sizeOf(defaults) ?? 10, font: fontOf(normal) ?? fontOf(defaults) ?? themeFont };
  const size = most(sizes) ?? own.size;
  const font = most(fonts) ?? own.font;
  // Body text formatted by hand, over the document's own Normal style: worth saying that the page decides it now.
  if (context.options.formatting !== false && ((sizes.size && size !== own.size) || (fonts.size && font && own.font && font !== own.font))) {
    context.report.warn(`The body text's font (${[font, `${size} pt`].filter(Boolean).join(', ')}) was left to the page's own style`);
  }
  return {
    size,
    font,
    color: colorOf(child(normal, 'w:color')?.attrs['w:val']) ?? colorOf(child(defaults, 'w:color')?.attrs['w:val']),
  };
}

function runMarks(context: Context, rPr: XElement | undefined, paragraphStyle?: string): Mark[] {
  // Character styles first, then direct formatting on the run.
  // The Hyperlink character style's blue underline is the link's look, not underlined text.
  const characterStyles = styleChain(context, child(rPr, 'w:rStyle')?.attrs['w:val']).filter((style) => !/^(followed)?\s?hyperlink$/.test(style.name));
  const styled = context.options.formatting === false || !paragraphStyle ? [] : formattingLayers(context, undefined, paragraphStyle).slice(0, -1);
  const layers = [...styled, ...characterStyles.reverse().map((style) => style.rPr), rPr];
  const state: Partial<Record<Mark, boolean>> = {};
  for (const style of styleChain(context, child(rPr, 'w:rStyle')?.attrs['w:val'])) {
    if (style.name === 'strong') state.bold = true;
    if (style.name === 'emphasis') state.italic = true;
    if (/\bcode\b|html code|verbatim|source/.test(style.name)) state.code = true;
  }
  for (const layer of layers) {
    if (!layer) continue;
    for (const [name, mark] of [['w:b', 'bold'], ['w:i', 'italic'], ['w:strike', 'strike'], ['w:dstrike', 'strike']] as const) {
      const value = toggle(layer, name);
      if (value !== undefined) state[mark] = value;
    }
    const underline = child(layer, 'w:u')?.attrs['w:val'];
    if (underline !== undefined) state.underline = underline !== 'none';
    const vertical = child(layer, 'w:vertAlign')?.attrs['w:val'];
    if (vertical) {
      state.superscript = vertical === 'superscript';
      state.subscript = vertical === 'subscript';
    }
    const highlight = child(layer, 'w:highlight')?.attrs['w:val'];
    if (highlight) state.highlight = highlight !== 'none';
    const fonts = child(layer, 'w:rFonts');
    const font = fonts?.attrs['w:ascii'] ?? fonts?.attrs['w:hAnsi'];
    if (font) state.code = MONOSPACE.test(font.trim());
  }
  if (context.options.formatting !== false) return (Object.keys(state) as Mark[]).filter((mark) => state[mark]);
  if (rPr && (child(rPr, 'w:color')?.attrs['w:val'] ?? 'auto') !== 'auto') once(context, 'Text colours were not kept');
  if (child(rPr, 'w:sz') || child(rPr, 'w:szCs')) once(context, 'Font sizes were not kept');
  return (Object.keys(state) as Mark[]).filter((mark) => state[mark]);
}

// ---- inline content -----------------------------------------------------------------------

function readRuns(nodes: XElement['children'], context: Context, out: Inline[], link?: Link, style?: string): void {
  for (const node of nodes) {
    if (!isElement(node)) continue;
    switch (node.name) {
      case 'w:r':
        readRun(node, context, out, link ?? context.field.link, style);
        break;
      case 'w:hyperlink': {
        const rel = node.attrs['r:id'] ? context.rels.get(node.attrs['r:id']) : undefined;
        const anchor = node.attrs['w:anchor'];
        // A link to a place in another file has both.
        const next = safeLink(rel ? `${rel.target}${anchor && rel.external ? `#${anchor}` : ''}` : anchor ? `#${anchor}` : undefined, context, node.attrs['w:tooltip']);
        readRuns(node.children, context, out, next ?? link, style);
        break;
      }
      case 'w:fldSimple': {
        const target = hyperlinkTarget(node.attrs['w:instr'] ?? '');
        readRuns(node.children, context, out, safeLink(target, context) ?? link, style);
        break;
      }
      case 'w:ins':
      case 'w:moveTo':
        once(context, `Tracked changes were ${context.options.trackedChanges === 'reject' ? 'rejected' : 'accepted'}`);
        if (context.options.trackedChanges !== 'reject') readRuns(node.children, context, out, link, style);
        break;
      case 'w:del':
      case 'w:moveFrom':
        once(context, `Tracked changes were ${context.options.trackedChanges === 'reject' ? 'rejected' : 'accepted'}`);
        if (context.options.trackedChanges === 'reject') readRuns(node.children, context, out, link, style);
        break;
      case 'w:sdt':
        readRuns(child(node, 'w:sdtContent')?.children ?? [], context, out, link, style);
        break;
      case 'w:smartTag':
      case 'w:customXml':
      case 'w:dir':
      case 'w:bdo':
        readRuns(node.children, context, out, link, style);
        break;
      case 'mc:AlternateContent':
        readRuns(alternate(node, context)?.children ?? [], context, out, link, style);
        break;
      case 'w:commentRangeStart':
      case 'w:commentRangeEnd':
        commentRange(node, context);
        break;
      case 'm:oMathPara':
        children(node, 'm:oMath').forEach((equation, index) => {
          if (index) out.push({ type: 'break' });
          readEquation(equation, context, out, true, link);
        });
        break;
      case 'm:oMath':
        readEquation(node, context, out, false, link);
        break;
      default:
        // Bookmarks are read with their paragraph. Proofing marks, permissions: no content.
        break;
    }
  }
}

function readEquation(node: XElement, context: Context, out: Inline[], display: boolean, link?: Link): void {
  const mathml = mathFromWord(node, display);
  context.formulas += 1;
  for (const part of mathAsText(mathml)) out.push({ ...part, ...(link ? { link } : {}), formula: { mathml, key: context.formulas } });
}

/** Content written twice: for the newest Word, and for everything else. */
function alternate(node: XElement, context: Context): XElement | undefined {
  // Sunburst, waterfall, box plot and the like. Their stand-in only says that the chart cannot be shown.
  if (/chartex/i.test(find(child(node, 'mc:Choice'), 'a:graphicData')?.attrs.uri ?? '')) {
    context.report.warn('Charts of the newer kinds (sunburst, waterfall, box plot...) were left out');
    return undefined;
  }
  return child(node, 'mc:Fallback') ?? child(node, 'mc:Choice');
}

function commentRange(node: XElement, context: Context): void {
  const thread = context.commentIds.get(node.attrs['w:id']);
  if (!thread) return;
  if (node.name === 'w:commentRangeStart') context.openComments.add(thread);
  else context.openComments.delete(thread);
}

/** Links that would run a script when clicked are not carried into a web page. */
function safeLink(href: string | undefined, context: Context, title?: string): Link | undefined {
  if (!href) return undefined;
  if (isUnsafeHref(href)) {
    once(context, 'Links that could run scripts were removed');
    return undefined;
  }
  return { href, ...(title ? { title } : {}) };
}

function hyperlinkTarget(instr: string): string | undefined {
  const match = /^\s*HYPERLINK\s+(?:\\l\s+)?"([^"]+)"/i.exec(instr);
  if (!match) return undefined;
  return /\\l/.test(instr.split('"')[0]) ? `#${match[1]}` : match[1];
}

function isHidden(context: Context, rPr: XElement | undefined): boolean {
  let hidden = toggle(rPr, 'w:vanish');
  for (const style of styleChain(context, child(rPr, 'w:rStyle')?.attrs['w:val'])) hidden ??= toggle(style.rPr, 'w:vanish');
  return hidden === true;
}

function readRun(run: XElement, context: Context, out: Inline[], link?: Link, style?: string): void {
  const rPr = child(run, 'w:rPr');
  const field = context.field;
  if (isHidden(context, rPr)) {
    // Fields can sit in hidden runs, so those are still followed.
    if (run.children.some((node) => isElement(node) && node.name === 'w:t' && textContent(node).trim())) once(context, 'Hidden text was left out');
    run = { ...run, children: run.children.filter((node) => isElement(node) && /^w:(fldChar|instrText)$/.test(node.name)) };
  }
  const comments = context.openComments.size ? [...context.openComments].map((id) => ({ id })) : undefined;
  let marks = runMarks(context, rPr, style);
  const look = context.options.formatting === false ? undefined : runStyle(context, rPr, style, !!link || !!field.link);
  // Some tools underline and colour links by hand instead of with the Hyperlink style.
  if ((link || field.link) && marks.includes('underline') && LINK_BLUE.has(colorOf(child(rPr, 'w:color')?.attrs['w:val']) ?? '')) marks = marks.filter((mark) => mark !== 'underline');
  const push = (text: string) => {
    if (field.phase === 'instr') field.instr += text;
    else if (text) out.push({ type: 'text', text, ...(marks.length ? { marks } : {}), ...(look ? { style: look } : {}), ...(link ? { link } : {}), ...(comments ? { comments } : {}) });
  };
  for (const node of run.children) {
    if (!isElement(node)) continue;
    switch (node.name) {
      case 'w:t':
        push(textContent(node));
        break;
      case 'w:delText':
        if (context.options.trackedChanges === 'reject') push(textContent(node));
        break;
      case 'w:instrText':
        if (field.phase === 'instr') field.instr += textContent(node);
        break;
      case 'w:fldChar': {
        const type = node.attrs['w:fldCharType'];
        if (type === 'begin') {
          // Tick boxes of Word's older form fields.
          const box = child(child(node, 'w:ffData'), 'w:checkBox');
          if (box) push((toggle(box, 'w:checked') ?? toggle(box, 'w:default')) ? '☒' : '☐');
          field.depth += 1;
          if (field.depth === 1) Object.assign(field, { phase: 'instr', instr: '', link: undefined });
        } else if (type === 'separate' && field.depth === 1) {
          const target = hyperlinkTarget(field.instr);
          field.phase = 'result';
          field.link = safeLink(target, context);
          link = field.link ?? link;
        } else if (type === 'end') {
          field.depth = Math.max(0, field.depth - 1);
          if (field.depth === 0) Object.assign(field, { phase: 'none', instr: '', link: undefined });
        }
        break;
      }
      case 'w:tab':
      case 'w:ptab':
        push('\t');
        break;
      case 'w:br':
      case 'w:cr':
        if (field.phase === 'instr') break;
        if (node.attrs['w:type'] === 'page') out.push(pageMark());
        else if (node.attrs['w:type'] === 'column') once(context, 'Column breaks were dropped');
        else out.push({ type: 'break' });
        break;
      case 'w:noBreakHyphen':
        push('‑');
        break;
      case 'w:sym': {
        const code = parseInt(node.attrs['w:char'] ?? '', 16);
        // Symbol fonts map their glyphs to F000-F0FF; only plain code points are real characters.
        if (Number.isFinite(code) && code < 0xf000) push(String.fromCodePoint(code));
        else context.report.warn('Symbol-font characters were dropped');
        break;
      }
      case 'w:footnoteReference':
      case 'w:endnoteReference': {
        const kind = node.name === 'w:footnoteReference' ? 'footnote' : 'endnote';
        context.notes.push({ kind, id: node.attrs['w:id'] });
        out.push({ type: 'text', text: String(context.notes.length), marks: ['superscript'] });
        break;
      }
      case 'w:drawing':
      case 'w:pict':
      case 'w:object':
        readDrawing(node, context, out, link);
        break;
      case 'mc:AlternateContent': {
        const choice = alternate(node, context);
        if (choice) readRun({ ...run, children: choice.children }, context, out, link, style);
        break;
      }
      default:
        break;
    }
  }
}

/** The size a picture is shown at, when it is not simply its own. */
function shownSize(node: XElement, natural: { width?: number; height?: number } | undefined): { width?: number; height?: number } {
  const extent = find(node, 'wp:extent');
  let width = Number(extent?.attrs.cx) / 9525;
  let height = Number(extent?.attrs.cy) / 9525;
  if (!extent) {
    // Older markup gives the size as CSS: style="width:120pt;height:80pt".
    const style = find(node, 'v:shape')?.attrs.style ?? '';
    const points = (name: string) => Number(new RegExp(`(?:^|;)\\s*${name}:([\\d.]+)pt`).exec(style)?.[1]) / 0.75;
    width = points('width');
    height = points('height');
  }
  if (!(width >= 1 && height >= 1)) return {};
  width = Math.round(width);
  height = Math.round(height);
  if (natural?.width && natural.height && Math.abs(natural.width - width) <= 1 && Math.abs(natural.height - height) <= 1) return {};
  return { width, height };
}

/** A floating picture placed in the centre or on the right. */
function floatAlign(node: XElement): { align?: Align } {
  const align = textContent(find(find(node, 'wp:positionH'), 'wp:align') ?? { name: '', attrs: {}, children: [] });
  return align === 'center' || align === 'right' ? { align } : {};
}

function readDrawing(node: XElement, context: Context, out: Inline[], link?: Link, style?: string): void {
  // Text boxes: their paragraphs follow the current one.
  for (const box of findAll(node, 'w:txbxContent')) {
    context.report.warn('Text boxes were read as normal paragraphs after the text they sit in');
    context.after.push(...readBody(box.children, context));
  }
  if (find(node, 'w:txbxContent')) return;
  // Word's "horizontal line" is a VML rectangle marked o:hr.
  const rect = find(node, 'v:rect');
  if (rect && (rect.attrs['o:hr'] === 't' || rect.attrs['o:hr'] === 'true')) {
    context.after.unshift({ type: 'rule' });
    return;
  }
  const blip = find(node, 'a:blip');
  const embed = blip?.attrs['r:embed'] ?? find(node, 'v:imagedata')?.attrs['r:id'];
  const linked = blip?.attrs['r:link'];
  const docPr = find(node, 'wp:docPr');
  const alt = docPr?.attrs.descr || docPr?.attrs.title || find(node, 'v:shape')?.attrs.alt || undefined;
  const image = embed ? context.images.get(embed) : undefined;
  const src = image?.src ?? (linked ? context.rels.get(linked)?.target : undefined);
  if (src) {
    const click = child(docPr, 'a:hlinkClick')?.attrs['r:id'];
    const target = link ?? safeLink(click ? context.rels.get(click)?.target : undefined, context);
    const picture: ImageNode = { type: 'image', src, ...(alt ? { alt } : {}), ...(docPr?.attrs.title && docPr.attrs.descr ? { title: docPr.attrs.title } : {}), ...(target ? { link: target } : {}) };
    if (context.options.formatting !== false) Object.assign(picture, shownSize(node, image), floatAlign(node));
    out.push(picture);
    return;
  }
  const uri = find(node, 'a:graphicData')?.attrs.uri ?? '';
  const chart = context.charts.get(find(node, 'c:chart')?.attrs['r:id'] ?? '');
  if (chart?.table) {
    context.after.push(...chart.table);
    return;
  }
  if (chart?.src) {
    out.push({ type: 'image', src: chart.src, alt: alt ?? chart.alt, ...(context.options.formatting === false ? {} : { width: chart.width, height: chart.height, ...floatAlign(node) }), ...(link ? { link } : {}) });
    return;
  }
  if (/chart/.test(uri)) context.report.warn('Charts were dropped');
  else if (/diagram/.test(uri)) context.report.warn('SmartArt was dropped');
  else if (node.name === 'w:object') context.report.warn('Embedded objects were dropped');
  else if (embed) context.report.warn('An image whose file is missing from the document was dropped');
  else if (find(node, 'wps:wsp') || find(node, 'v:shape')) context.report.warn('Shapes were dropped');
}

// ---- blocks -------------------------------------------------------------------------------

// A page break inside a paragraph's runs. readBody splits the paragraph there; the mark never leaves this file.
type PageMark = Inline & { pageBreak: true };
const pageMark = (): PageMark => ({ type: 'break', pageBreak: true });
const isPageMark = (node: Inline): node is PageMark => (node as Partial<PageMark>).pageBreak === true;

function splitAtPageMarks(inlines: Inline[]): Inline[][] {
  const parts: Inline[][] = [[]];
  for (const node of inlines) {
    if (isPageMark(node)) parts.push([]);
    else parts[parts.length - 1].push(node);
  }
  return parts;
}

interface ParagraphInfo {
  kind: ParagraphKind;
  list?: { numId: string; ilvl: number };
  /** A list typed by hand: a bullet or number and a tab at the start. */
  typed?: { ordered: boolean; start: number; ilvl: number };
  indented: boolean;
  inlines: Inline[];
  align?: Align;
  id?: string;
  /** Left indent of the paragraph itself, in twips. */
  left: number;
  rule: boolean;
  /** "Page break before", set on the paragraph or its style. */
  pageBreakBefore: boolean;
  /** The paragraph ends a section that starts on a new page. */
  sectionBreak: boolean;
  /** Font size in half-points of most of the text, when set. */
  size?: number;
  bold: boolean;
  length: number;
}

// A bullet or number, then a tab: how Pages, TextEdit and hand-made Word lists look.
const TYPED_ITEM = /^[\t ]*(?:([•◦▪▫‣⁃●○■□·\-–*])|(\d{1,3}|[a-zA-Z])[.)]?)\t[\t ]*/;

/** Remove the first `length` characters of text from inline content. */
function dropPrefix(inlines: Inline[], length: number): Inline[] {
  const out: Inline[] = [];
  let remaining = length;
  for (const node of inlines) {
    if (remaining > 0 && node.type === 'text') {
      if (node.text.length <= remaining) {
        remaining -= node.text.length;
        continue;
      }
      out.push({ ...node, text: node.text.slice(remaining) });
      remaining = 0;
    } else out.push(node);
  }
  return out;
}

function readParagraph(p: XElement, context: Context): ParagraphInfo {
  const pPr = child(p, 'w:pPr');
  const inlines: Inline[] = [];
  const kind = paragraphKind(context, pPr);
  const styleId = child(pPr, 'w:pStyle')?.attrs['w:val'];
  // How headings, quotes and code look is the page's to decide; other styles carry their look with the text.
  readRuns(p.children, context, inlines, undefined, kind.kind === 'normal' ? styleId : undefined);
  for (const mark of findAll(p, 'w:bookmarkStart')) if (context.targets.has(mark.attrs['w:name'])) context.pendingIds.push(mark.attrs['w:name']);
  const border = child(child(pPr, 'w:pBdr'), 'w:bottom');
  const hasText = inlines.some((node) => (node.type !== 'text' && !isPageMark(node)) || (node.type === 'text' && node.text.trim()));
  let pageBreakBefore = toggle(pPr, 'w:pageBreakBefore');
  for (const style of styleChain(context, child(pPr, 'w:pStyle')?.attrs['w:val'])) pageBreakBefore ??= toggle(style.pPr, 'w:pageBreakBefore');
  const sectPr = child(pPr, 'w:sectPr');
  const sectionType = child(sectPr, 'w:type')?.attrs['w:val'] ?? 'nextPage';
  const justify = child(pPr, 'w:jc')?.attrs['w:val'];
  let align: Align | undefined;
  if (context.options.formatting === false) {
    if (justify && ['center', 'right', 'end', 'both', 'distribute'].includes(justify) && hasText) once(context, 'Paragraph alignment was not kept');
  } else {
    const chain = kind.kind === 'normal' ? styleChain(context, styleId) : [];
    const value = justify ?? chain.map((style) => child(style.pPr, 'w:jc')?.attrs['w:val']).find((found) => found !== undefined);
    // In a right-to-left paragraph "left" and "right" mean start and end.
    const rtl = toggle(pPr, 'w:bidi') ?? chain.map((style) => toggle(style.pPr, 'w:bidi')).find((found) => found !== undefined);
    align = value === 'center' ? 'center' : value === 'both' || value === 'distribute' ? 'justify' : value === (rtl ? 'nothing' : 'right') || (value === 'end' && !rtl) ? 'right' : undefined;
  }
  let id: string | undefined;
  if (hasText && context.pendingIds.length) {
    [id] = context.pendingIds;
    for (const other of context.pendingIds) context.aliases.set(other, id);
    context.pendingIds = [];
  }
  const indent = child(pPr, 'w:ind');
  const left = Number(indent?.attrs['w:left'] ?? indent?.attrs['w:start'] ?? 0);
  // Size and boldness of the text, for inferring headings.
  const sizes = new Map<number, number>();
  let bold = true;
  let length = 0;
  for (const run of findAll(p, 'w:r')) {
    const text = children(run, 'w:t').map(textContent).join('');
    if (!text.trim()) continue;
    length += text.length;
    const rPr = child(run, 'w:rPr');
    const size = Number(child(rPr, 'w:sz')?.attrs['w:val'] ?? 0);
    if (size) sizes.set(size, (sizes.get(size) ?? 0) + text.length);
    if (!runMarks(context, rPr).includes('bold')) bold = false;
  }
  const size = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0];
  const list = numberingOf(context, pPr);
  if (list && kind.kind === 'heading') {
    // Numbered headings, as in contracts and reports: still headings. They count, because lists can share their numbering.
    const numbering = context.numbering.get(list.numId);
    if (numbering) nextNumber(context, numbering.key, list.ilvl, numbering.levels[list.ilvl]?.start ?? 1);
    if (hasText) once(context, 'Heading numbers were not kept');
  }
  let typed: ParagraphInfo['typed'];
  let content = inlines;
  if (!list && kind.kind === 'normal' && context.options.inferStructure !== false) {
    const first = inlines.map((node) => (node.type === 'text' ? node.text : '\u0000')).join('');
    const match = TYPED_ITEM.exec(first);
    if (match && first.length > match[0].length) {
      const marker = match[2];
      typed = { ordered: !!marker, start: marker && /^\d+$/.test(marker) ? Number(marker) : 1, ilvl: Math.max(0, Math.min(8, Math.round(left / 720) - 1)) };
      content = dropPrefix(inlines, match[0].length);
    }
  }
  return {
    kind,
    list: kind.kind === 'heading' ? undefined : list,
    align,
    id,
    left,
    typed,
    indented: left > 0,
    inlines: content,
    rule: !hasText && !!border && border.attrs['w:val'] !== 'none' && border.attrs['w:val'] !== 'nil',
    pageBreakBefore: pageBreakBefore === true,
    sectionBreak: !!sectPr && ['nextPage', 'oddPage', 'evenPage'].includes(sectionType),
    size,
    bold: bold && length > 0,
    length,
  };
}

/**
 * Headings from formatting, for documents that use no heading styles: short,
 * fully bold paragraphs set larger than the body text. Larger sizes get
 * higher levels.
 */
function inferHeadings(infos: ParagraphInfo[], context: Context): void {
  if (context.options.inferStructure === false || infos.some((info) => info.kind.kind === 'heading')) return;
  const weights = new Map<number, number>();
  for (const info of infos) if (info.size) weights.set(info.size, (weights.get(info.size) ?? 0) + info.length);
  const body = [...weights].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!body) return;
  const candidates = infos.filter((info) => info.kind.kind === 'normal' && !info.list && !info.typed && info.bold && info.size && info.size >= body * 1.15 && info.length <= 120);
  const sizes = [...new Set(candidates.map((info) => info.size!))].sort((a, b) => b - a);
  for (const info of candidates) {
    info.kind = { kind: 'heading', level: Math.min(6, sizes.indexOf(info.size!) + 1) };
    // The boldness and size are the heading's, not the text's.
    info.inlines = info.inlines.map((node) => (node.type === 'text' ? { ...node, marks: node.marks?.filter((mark) => mark !== 'bold'), style: cleanStyle({ ...node.style, size: undefined }) } : node));
  }
  if (candidates.length) context.report.warn('Headings were inferred from text size (the document has no heading styles)');
}

const codeText = (inlines: Inline[]) => inlines.map((node) => (node.type === 'text' ? node.text : node.type === 'break' ? '\n' : '')).join('');

/** Read a sequence of body elements (paragraphs, tables, content controls) into blocks. */
function readBody(nodes: XElement['children'], context: Context, inferTopLevel = false): Block[] {
  const out: Block[] = [];
  // Open lists by level; the numId says which list a paragraph belongs to.
  let stack: Array<{ list: ListNode; key: string; left: number }> = [];
  const closeLists = () => {
    stack = [];
  };
  // Breaks that meet (a section break, then a heading styled "page break before") are one break.
  const pageBreak = () => {
    closeLists();
    if (out[out.length - 1]?.type !== 'pageBreak') out.push({ type: 'pageBreak' });
  };

  /** The open list item a block indented this far belongs to, if any. Lists nested deeper than that are finished. */
  const itemAt = (left: number): ListItemNode | undefined => {
    if (!stack.length || left <= 0) return undefined;
    while (stack.length > 1 && stack[stack.length - 1].left > left + 60) stack.pop();
    const { items } = stack[stack.length - 1].list;
    return items[items.length - 1];
  };
  const paragraphOf = (info: ParagraphInfo): Block => ({ ...paragraph(info.inlines), ...(info.align ? { align: info.align } : {}), ...(info.id ? { id: info.id } : {}) });

  const addParagraph = (info: ParagraphInfo) => {
    const previous = out[out.length - 1];
    if (info.typed && !info.list) {
      once(context, 'Lists were inferred from typed bullets and numbers');
      info.list = { numId: info.typed.ordered ? '#typed-ordered' : '#typed-bullet', ilvl: info.typed.ilvl };
    }
    if (info.list) {
      const numbering = info.typed ? undefined : context.numbering.get(info.list.numId);
      const key = numbering?.key ?? info.list.numId;
      const depth = info.list.ilvl;
      const level: Level = info.typed ? { ordered: info.typed.ordered, start: info.typed.start } : numbering?.levels[depth] ?? { ordered: false, start: 1 };
      // The number Word shows: a list goes on counting after a paragraph in between.
      const number = info.typed ? info.typed.start : nextNumber(context, key, depth, level.start);
      while (stack.length > depth + 1) stack.pop();
      // Another definition at the same level is another list: bullets after numbers, or numbering that starts over.
      if (stack.length === depth + 1 && stack[depth].key !== key) stack.pop();
      if (stack.length && depth === 0 && stack[0].key !== key) closeLists();
      while (stack.length < depth + 1) {
        const at = stack.length;
        const own = at === depth;
        const shape = own ? level : numbering?.levels[at] ?? level;
        const list: ListNode = { type: 'list', ordered: shape.ordered, items: [], ...(own && shape.ordered && number !== 1 ? { start: number } : {}) };
        const parent = stack[stack.length - 1];
        if (parent) {
          if (!parent.list.items.length) parent.list.items.push({ children: [] });
          parent.list.items[parent.list.items.length - 1].children.push(list);
        } else out.push(list);
        stack.push({ list, key, left: shape.left ?? 720 * (at + 1) });
      }
      const item: ListItemNode = { children: [paragraphOf(info)], ...(level.checked === undefined ? {} : { checked: level.checked }) };
      // Word checklists are a symbol at the start of the item.
      const first = info.inlines[0];
      if (first?.type === 'text' && /^[☐☑☒]\s?/.test(first.text)) {
        item.checked = first.text[0] !== '☐';
        first.text = first.text.replace(/^[☐☑☒]\s?/, '');
        // Word's checkbox control is a run of its own, with the space or tab in the next one.
        const next = info.inlines[1];
        if (!first.text && next?.type === 'text') next.text = next.text.replace(/^[\t ]/, '');
      }
      stack[stack.length - 1].list.items.push(item);
      return;
    }
    // An indented paragraph right after a list item continues that item.
    const empty = !info.inlines.some((node) => node.type !== 'text' || node.text.trim());
    if (stack.length && info.indented && info.kind.kind !== 'heading') {
      const item = empty && !info.rule ? undefined : itemAt(info.left);
      if (item) {
        const last = item.children[item.children.length - 1];
        if (info.rule) item.children.push({ type: 'rule' });
        else if (info.kind.kind === 'code') {
          if (last?.type === 'code') last.text += `\n${codeText(info.inlines)}`;
          else item.children.push({ type: 'code', text: codeText(info.inlines) });
        } else if (info.kind.kind === 'quote') {
          if (last?.type === 'blockquote') last.children.push(paragraphOf(info));
          else item.children.push({ type: 'blockquote', children: [paragraphOf(info)] });
        } else item.children.push(paragraphOf(info));
        return;
      }
    }
    if (empty && !info.rule && stack.length) return; // Spacing inside a list.
    closeLists();
    if (info.rule) {
      out.push({ type: 'rule' });
      return;
    }
    switch (info.kind.kind) {
      case 'heading':
        if (!empty) out.push({ type: 'heading', level: info.kind.level as 1, children: info.inlines, ...(info.align ? { align: info.align } : {}), ...(info.id ? { id: info.id } : {}) });
        break;
      case 'code':
        if (previous?.type === 'code') previous.text += `\n${codeText(info.inlines)}`;
        else out.push({ type: 'code', text: codeText(info.inlines) });
        break;
      case 'quote':
        if (empty) break;
        if (previous?.type === 'blockquote') previous.children.push(paragraphOf(info));
        else out.push({ type: 'blockquote', children: [paragraphOf(info)] });
        break;
      default:
        if (!empty || context.options.keepEmptyParagraphs) out.push(paragraphOf(info));
    }
  };

  // Read every paragraph first, so headings can be inferred from the whole body.
  type Entry = { info: ParagraphInfo; after: Block[] } | { blocks: Block[]; indent?: number };
  const entries: Entry[] = [];
  for (const node of nodes) {
    if (!isElement(node)) continue;
    if (node.name === 'w:p') {
      context.after = [];
      const info = readParagraph(node, context);
      entries.push({ info, after: context.after });
      context.after = [];
    } else if (node.name === 'w:tbl') entries.push(readTable(node, context));
    else if (node.name === 'w:bookmarkStart' && context.targets.has(node.attrs['w:name'])) context.pendingIds.push(node.attrs['w:name']);
    else if (/^w:commentRange(Start|End)$/.test(node.name)) commentRange(node, context);
    else if (node.name === 'w:sdt') entries.push({ blocks: readBody(child(node, 'w:sdtContent')?.children ?? [], context) });
    else if (node.name === 'w:customXml' || node.name === 'w:ins' || node.name === 'w:moveTo') entries.push({ blocks: readBody(node.children, context) });
    else if (node.name === 'mc:AlternateContent') entries.push({ blocks: readBody(alternate(node, context)?.children ?? [], context) });
  }
  if (inferTopLevel) inferHeadings(entries.flatMap((entry) => ('info' in entry ? [entry.info] : [])), context);
  for (const entry of entries) {
    if ('blocks' in entry) {
      const item = entry.indent ? itemAt(entry.indent) : undefined;
      if (item) {
        item.children.push(...entry.blocks);
        continue;
      }
      closeLists();
      out.push(...entry.blocks);
      continue;
    }
    const { info } = entry;
    if (info.pageBreakBefore) pageBreak();
    const parts = splitAtPageMarks(info.inlines);
    if (parts.length === 1) addParagraph(info);
    else {
      parts.forEach((inlines, index) => {
        if (index > 0) pageBreak();
        // Nothing before a break (Word's "Insert > Page break" paragraph): only the break is kept.
        const last = index === parts.length - 1;
        if (!last && !inlines.some((node) => node.type !== 'text' || node.text.trim())) return;
        // Text after a break inside a list item continues as a plain paragraph of the same kind.
        addParagraph(index === 0 ? { ...info, inlines } : { ...info, inlines, list: undefined, typed: undefined, rule: false });
      });
    }
    if (entry.after.length) {
      closeLists();
      for (const block of entry.after) {
        if (block.type === 'pageBreak') pageBreak();
        else out.push(block);
      }
    }
    if (info.sectionBreak) pageBreak();
  }
  return out;
}

/** Take bold off a header cell whose text is all bold. */
function unbold(blocks: Block[]): void {
  const texts = blocks.flatMap((block) => (block.type === 'paragraph' ? block.children.filter((node): node is Extract<Inline, { type: 'text' }> => node.type === 'text') : []));
  if (!texts.every((node) => !node.text.trim() || node.marks?.includes('bold'))) return;
  for (const node of texts) if (node.marks) node.marks = node.marks.filter((mark) => mark !== 'bold');
}

function readTable(table: XElement, context: Context): { blocks: Block[]; indent: number } {
  const rows: Array<{ cells: TableCellNode[] }> = [];
  // Cells that started a vertical merge, by grid column.
  const merging = new Map<number, TableCellNode>();
  const tblPr = child(table, 'w:tblPr');
  const formatting = context.options.formatting !== false;
  // A header row is one that repeats on each page, or the first row of a table style that sets it apart ("Header Row" in Word).
  const look = child(tblPr, 'w:tblLook');
  const firstRow = look?.attrs['w:firstRow'] ?? (parseInt(look?.attrs['w:val'] ?? '0', 16) & 0x20 ? '1' : '0');
  const styledHeader = ['1', 'true', 'on'].includes(firstRow) && styleChain(context, child(tblPr, 'w:tblStyle')?.attrs['w:val']).some((style) => style.firstRow);
  const reject = context.options.trackedChanges === 'reject';
  // Rows can sit in content controls (repeating sections).
  const trs = children(table).flatMap((node) => (node.name === 'w:tr' ? [node] : node.name === 'w:sdt' ? children(child(node, 'w:sdtContent'), 'w:tr') : []));
  for (const tr of trs) {
    const trPr = child(tr, 'w:trPr');
    if (child(trPr, 'w:ins') || child(trPr, 'w:del')) {
      once(context, `Tracked changes were ${reject ? 'rejected' : 'accepted'}`);
      if (child(trPr, reject ? 'w:ins' : 'w:del')) continue;
    }
    const header = toggle(trPr, 'w:tblHeader') ?? (styledHeader && tr === trs[0] && trs.length > 1);
    let column = Number(child(trPr, 'w:gridBefore')?.attrs['w:val'] ?? 0);
    const cells: TableCellNode[] = [];
    const tcs = children(tr, 'w:tc').concat(children(tr, 'w:sdt').flatMap((sdt) => children(child(sdt, 'w:sdtContent'), 'w:tc')));
    for (const tc of tcs) {
      const tcPr = child(tc, 'w:tcPr');
      const span = Number(child(tcPr, 'w:gridSpan')?.attrs['w:val'] ?? 1);
      const vMerge = child(tcPr, 'w:vMerge');
      const fill = colorOf(child(tcPr, 'w:shd')?.attrs['w:fill']);
      const outer = context.cellFill;
      context.cellFill = fill;
      const blocks = readBody(tc.children, context);
      context.cellFill = outer;
      if (vMerge && vMerge.attrs['w:val'] !== 'restart') {
        const origin = merging.get(column);
        if (origin) {
          origin.rowspan = (origin.rowspan ?? 1) + 1;
          column += span;
          continue;
        }
      }
      const cell: TableCellNode = { children: blocks.length ? blocks : [paragraph()] };
      if (header) cell.header = true;
      if (span > 1) cell.colspan = span;
      // Bold and this package's grey are how a header looks; being one says that already.
      if (header) unbold(blocks);
      if (formatting && fill && fill !== '#ffffff' && !(header && fill === '#f3f4f6')) cell.background = fill;
      if (vMerge?.attrs['w:val'] === 'restart') merging.set(column, cell);
      else for (let index = column; index < column + span; index += 1) merging.delete(index);
      cells.push(cell);
      column += span;
    }
    rows.push({ cells });
  }
  if (!rows.some((row) => row.cells.length)) return { blocks: [], indent: 0 };
  const result: Block = { type: 'table', rows };
  // Column widths someone set. Equal ones are Word's default, and a table that fills the page is as well left to do that.
  const widths = children(child(table, 'w:tblGrid'), 'w:gridCol').map((column) => Math.round(Number(column.attrs['w:w'] ?? 0) / 15));
  const fixed = child(tblPr, 'w:tblLayout')?.attrs['w:type'] === 'fixed';
  const fills = child(tblPr, 'w:tblW')?.attrs['w:type'] === 'pct' && !fixed;
  if (formatting && !fills && widths.length > 0 && widths.every((width) => width > 0) && (fixed || Math.max(...widths) - Math.min(...widths) > 2)) result.widths = widths;
  const indent = child(tblPr, 'w:tblInd');
  return { blocks: [result], indent: indent?.attrs['w:type'] === 'dxa' ? Number(indent.attrs['w:w'] ?? 0) : 0 };
}

/** Point links at the id a paragraph got, when it had several bookmarks. */
function relink(blocks: Block[], aliases: Map<string, string>): void {
  const fix = (node: { link?: Link }) => {
    const id = node.link?.href.startsWith('#') ? aliases.get(node.link.href.slice(1)) : undefined;
    if (id) node.link = { ...node.link!, href: `#${id}` };
  };
  for (const block of blocks) {
    if (block.type === 'paragraph' || block.type === 'heading') block.children.forEach((node) => node.type !== 'break' && fix(node));
    else if (block.type === 'image') fix(block);
    else if (block.type === 'blockquote') relink(block.children, aliases);
    else if (block.type === 'list') block.items.forEach((item) => relink(item.children, aliases));
    else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => relink(cell.children, aliases)));
  }
}

// ---- entry point --------------------------------------------------------------------------

export async function readDocxDoc(data: Uint8Array | ArrayBuffer, report: Report, options: ReadOptions = {}): Promise<DocxRead> {
  try {
    return await readPackage(data, report, options);
  } catch (error) {
    if (error instanceof DocxError) throw error;
    // Anything else means a damaged part; keep the original for debugging.
    throw new DocxError('The file could not be read: it may be damaged.', 'corrupt', { cause: error });
  }
}

async function readPackage(data: Uint8Array | ArrayBuffer, report: Report, options: ReadOptions): Promise<DocxRead> {
  const archive = openZip(data instanceof Uint8Array ? data : new Uint8Array(data), options);
  // Expand only the parts that are read: relationships first, then what they point at.
  const files: ZipFiles = new Map();
  const load = async (name: string | undefined) => {
    if (!name || files.has(name)) return;
    const bytes = await archive.read(name);
    if (bytes) files.set(name, bytes);
  };
  const relsOf = (part: string) => resolvePath(part, `_rels/${part.split('/').pop()}.rels`);
  await load(relsOf(''));
  const rootMain = relOfType(readRels(files, ''), 'officeDocument')?.target ?? 'word/document.xml';
  await load(rootMain);
  const coreRel = relOfType(readRels(files, ''), 'core-properties');
  if (coreRel) await load(coreRel.target);
  await load(relsOf(rootMain));
  for (const rel of readRels(files, rootMain).values()) {
    if (!rel.external && /\/(styles|numbering|settings|footnotes|endnotes|comments\w*|header|footer|image|theme|chart)$/.test(rel.type)) await load(rel.target);
    // Notes have links and images of their own.
    if (!rel.external && /\/(footnotes|endnotes)$/.test(rel.type)) {
      await load(relsOf(rel.target));
      for (const own of readRels(files, rel.target).values()) if (!own.external && own.type.endsWith('/image')) await load(own.target);
    }
  }
  const rootRels = readRels(files, '');
  const main = relOfType(rootRels, 'officeDocument')?.target ?? 'word/document.xml';
  const xml = files.get(main);
  if (!xml) throw new DocxError(archive.names.some((name) => name.startsWith('xl/')) ? 'This is an Excel file, not a Word document.' : archive.names.some((name) => name.startsWith('ppt/')) ? 'This is a PowerPoint file, not a Word document.' : 'Not a Word document: word/document.xml is missing.', 'not-docx');
  const rels = readRels(files, main);

  const known = new Map<string, { src: string; width?: number; height?: number }>();
  const readImages = async (from: Map<string, Rel>): Promise<Context['images']> => {
    const images: Context['images'] = new Map();
    for (const [id, rel] of from) {
      if (!rel.type.endsWith('/image') || rel.external) continue;
      const bytes = files.get(rel.target);
      if (!bytes) continue;
      let entry = known.get(rel.target);
      if (!entry) {
        const contentType = imageType(rel.target, bytes);
        if (/emf|wmf/.test(contentType)) report.warn('EMF/WMF images cannot be shown in browsers; convert them to PNG');
        if (contentType === 'image/tiff') report.warn('TIFF images only show in Safari; convert them to PNG');
        const image: DocxImage = { path: rel.target, contentType, data: bytes };
        entry = { src: options.image ? await options.image(image) : `data:${contentType};base64,${base64(bytes)}`, ...imageSize(bytes) };
        known.set(rel.target, entry);
      }
      images.set(id, entry);
    }
    return images;
  };
  const images = await readImages(rels);

  const body = find(parseXml(fromUtf8(xml)), 'w:body');
  const part = partOf(files, [...rels.values()].filter((rel) => !rel.external));
  const themeRoot = part('theme');
  const charts = await readCharts(body, rels, files, themeRoot, report, options);
  const { threads, starts } = options.comments === false ? { threads: [], starts: new Map<string, string>() } : readComments(part, savedDate(files.get(coreRel?.target ?? '')), report);
  const targets = new Set<string>();
  for (const link of findAll(body, 'w:hyperlink')) if (link.attrs['w:anchor'] && !link.attrs['r:id']) targets.add(link.attrs['w:anchor']);
  for (const field of findAll(body, 'w:instrText')) {
    const target = hyperlinkTarget(textContent(field));
    if (target?.startsWith('#')) targets.add(target.slice(1));
  }

  const stylesPart = files.get(relOfType(rels, 'styles')?.target ?? '');
  const stylesRoot = stylesPart && parseXml(fromUtf8(stylesPart));
  const context: Context = {
    files,
    rels,
    styles: readStyles(stylesRoot),
    numbering: readNumbering(files, relOfType(rels, 'numbering')?.target),
    chains: new Map(),
    counters: new Map(),
    targets,
    pendingIds: [],
    aliases: new Map(),
    body: {},
    images,
    charts,
    commentIds: starts,
    formulas: 0,
    openComments: new Set(),
    footnotes: readNotes(files, relOfType(rels, 'footnotes')?.target, 'w:footnote'),
    endnotes: readNotes(files, relOfType(rels, 'endnotes')?.target, 'w:endnote'),
    notes: [],
    report,
    options,
    after: [],
    field: { depth: 0, phase: 'none', instr: '' },
    reported: new Set(),
  };

  const defaults = child(find(stylesRoot, 'w:rPrDefault'), 'w:rPr');
  const themeFont = find(find(themeRoot, 'a:minorFont'), 'a:latin')?.attrs.typeface;
  context.body = bodyStyle(context, body, defaults, themeFont || undefined);
  const blocks = readBody(body?.children ?? [], context, true);
  // A range that never ends must not run on into the footnotes.
  context.openComments.clear();
  // A break before the first block or after the last one (a styled first heading, a final section) is only a blank page.
  while (blocks[0]?.type === 'pageBreak') blocks.shift();
  while (blocks[blocks.length - 1]?.type === 'pageBreak') blocks.pop();

  // Footnotes and endnotes: a numbered list at the end, matching the superscript numbers in the text.
  if (context.notes.length) {
    report.warn('Footnotes and endnotes were moved to a numbered list at the end');
    const own = async (kind: string) => {
      const target = relOfType(rels, kind)?.target;
      const noteRels = target ? readRels(files, target) : new Map<string, Rel>();
      return { rels: noteRels, images: await readImages(noteRels) };
    };
    const parts = { footnote: await own('footnotes'), endnote: await own('endnotes') };
    const items: ListItemNode[] = context.notes.map(({ kind, id }) => {
      const note = (kind === 'footnote' ? context.footnotes : context.endnotes).get(id);
      const content = note ? readBody(note.children, { ...context, ...parts[kind], notes: [] }).filter((block) => block.type !== 'pageBreak') : [];
      return { children: content.length ? content : [paragraph()] };
    });
    blocks.push({ type: 'rule' }, { type: 'list', ordered: true, items });
  }

  if (options.comments === false && findAll(part('comments'), 'w:comment').length) report.warn('Comments were dropped');
  if ([...context.aliases].some(([name, id]) => name !== id)) relink(blocks, context.aliases);
  const doc = normalize({ type: 'doc', children: blocks });
  anchorThreads(threads, doc.children);
  const layout = readLayout({
    body,
    settings: part('settings'),
    part: (id) => {
      const bytes = files.get(rels.get(id)?.target ?? '');
      return bytes && children(parseXml(fromUtf8(bytes)))[0];
    },
    styled: (pPr, name) => styleChain(context, child(pPr, 'w:pStyle')?.attrs['w:val']).map((style) => child(style.pPr, name)).find(Boolean),
    report,
  });
  return { doc, layout, comments: threads };
}

/** When the file was last saved, for comments that do not say when they were written. */
function savedDate(core: Uint8Array | undefined): string {
  const text = core ? /<dcterms:(?:modified|created)[^>]*>([^<]+)</.exec(fromUtf8(core))?.[1] : undefined;
  const date = new Date(text ?? '');
  return (Number.isNaN(date.getTime()) ? new Date() : date).toISOString();
}

/** Every chart in the document, drawn at the size it has on the page, by relationship id. */
async function readCharts(body: XElement | undefined, rels: Map<string, Rel>, files: ZipFiles, theme: XElement | undefined, report: Report, options: ReadOptions): Promise<Context['charts']> {
  const out: Context['charts'] = new Map();
  if (options.charts === false) return out;
  const drawings = findAll(body, 'w:drawing').filter((drawing) => find(drawing, 'c:chart'));
  if (!drawings.length) return out;
  // A file of its own in the build: most documents have no chart.
  const { chartTable, describeChart, drawChart, readChart, themeColors } = await import('./charts.js');
  const colors = themeColors(theme);
  for (const drawing of drawings) {
    const id = find(drawing, 'c:chart')?.attrs['r:id'];
    const rel = id ? rels.get(id) : undefined;
    const bytes = rel && !rel.external ? files.get(rel.target) : undefined;
    if (!id || !rel || !bytes || out.has(id)) continue;
    const extent = find(drawing, 'wp:extent')?.attrs;
    const size = (value: string | undefined, fallback: number) => Math.max(80, Math.min(4000, Math.round(Number(value) / 9525) || fallback));
    const width = size(extent?.cx, 576);
    const height = size(extent?.cy, 336);
    let chart: Chart;
    try {
      chart = readChart(parseXml(fromUtf8(bytes)), colors);
    } catch {
      // One damaged chart is no reason to lose the document.
      continue;
    }
    const alt = describeChart(chart);
    if (options.charts === 'table' || !chart.known) {
      const table = chartTable(chart);
      if (table.length) out.set(id, { alt, width, height, table });
      if (options.charts !== 'table' && table.length) report.warn('Charts of a kind that cannot be drawn were read as tables');
      continue;
    }
    const data = utf8(drawChart(chart, width, height));
    const image: DocxImage = { path: rel.target.replace(/\.xml$/, '.svg'), contentType: 'image/svg+xml', data };
    out.set(id, { src: options.image ? await options.image(image) : `data:image/svg+xml;base64,${base64(data)}`, alt, width, height });
  }
  return out;
}
