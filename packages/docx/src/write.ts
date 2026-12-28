import type { Align, Block, Doc, Formula, ImageNode, Inline, Link, ListItemNode, ListNode, Mark, TableCellNode, TableNode, TextNode, TextStyle } from './ast.js';
import { collectAnchors, linkTarget, type Anchors } from './links.js';
import { canvasRasterize, EXTENSIONS, fromBase64, imageSize, jpegOrientation, sniff, type ImageBytes, type RasterizedImage } from './media.js';
import type { Report } from './report.js';
import { hasCommentRefs, writeComments, type CommentThreadInput, type CommentsWritten } from './comments.js';
import type { PageCorners } from './layout.js';
import { isDisplayMath, mathToWord } from './math.js';
import { stylesXml, TABLE_BORDERS } from './styles.js';
import { el, escapeXml } from './xml.js';
import { utf8, zip } from './zip.js';

export type PageSize = 'letter' | 'legal' | 'a3' | 'a4' | 'a5' | { width: number; height: number };

export interface WriteOptions {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string[];
  /** Document language, e.g. `en-US`. */
  lang?: string;
  /** Page size: a name (default `letter`), or a size in points (1/72 inch). */
  page?: PageSize;
  /** `landscape` turns the page on its side. */
  orientation?: 'portrait' | 'landscape';
  /** Page margins in points: one number for all sides, or each side. Default 72 (one inch). */
  margin?: number | { top?: number; right?: number; bottom?: number; left?: number };
  /** Body font and size in points. Defaults: Calibri, 11. */
  font?: string;
  fontSize?: number;
  /**
   * Text at the top or bottom of every page: a string (centred), or text for the left, centre and right. `{page}` and
   * `{pages}` become Word's own page number and page count.
   */
  header?: string | PageCorners;
  footer?: string | PageCorners;
  /** Shorthand for a centred footer "Page 1 of 3" (when the footer has no centre text of its own). */
  pageNumbers?: boolean;
  /** Relative links and images (`/pricing`, `images/a.png`) are resolved against this. Default in browsers: the page's address. */
  baseUrl?: string;
  /**
   * Comments, as `readDocx` returns them or as `@editora/comments` stores them. Each is put on the text marked with its id
   * (`data-comment-id` in HTML); one with no text of its own goes at the start of the document.
   */
  comments?: readonly CommentThreadInput[];
  /** Stored as the document's created and modified time. Default: now. */
  date?: Date;
  /**
   * Load an image's bytes. Default: `data:` URLs are decoded, and http(s) and `blob:` URLs are fetched with `fetch`.
   * Return undefined to leave the image out (its alt text is written instead).
   */
  loadImage?: (src: string) => Promise<ImageBytes | undefined>;
  /**
   * Turn an image Word cannot show (SVG, AVIF, HEIC, WebP) into PNG or JPEG. Default in browsers: draw it on a canvas.
   * Elsewhere there is no default.
   */
  rasterizeImage?: (data: Uint8Array, type: string) => Promise<RasterizedImage | undefined>;
  /**
   * Called again and again during the work, between blocks. Return a promise to let the page or app draw and answer in
   * the meantime; throw to stop. Without it the document is written in one go.
   */
  pause?: () => void | Promise<void>;
}

interface Media {
  rId: string;
  /** Natural size in CSS pixels. */
  width: number;
  height: number;
}

interface State {
  report: Report;
  rels: string[];
  links: Map<string, string>;
  media: Map<string, Media | null>;
  anchors: Anchors;
  comments: CommentsWritten;
  baseUrl?: string;
  abstracts: string[];
  nums: string[];
  drawingId: number;
  bookmarkId: number;
  controlId: number;
  fontSize: number;
  /** Height of the text area in EMU: a taller image would be cut off. */
  maxHeight: number;
}

/** Where blocks are being written: how wide the space is and how far in it starts, in twips. */
interface Place {
  width: number;
  indent: number;
  quoted?: boolean;
  /** Inside a list item: later blocks need an indent of their own to read as part of it. */
  item?: boolean;
}

const EMU_PER_PX = 9525;
const EMU_PER_TWIP = 635;
const TWIPS_PER_PX = 15;
/** Points. */
const PAGES = { letter: [612, 792], legal: [612, 1008], a3: [841.9, 1190.55], a4: [595.3, 841.9], a5: [419.55, 595.3] };
/** Word refuses a table with more columns than this. */
const MAX_COLUMNS = 63;
const CELL_PADDING = 108;
const CODE_FONT = 'Consolas';

/** Word's highlighter pens; any other colour is written as shading. */
const PENS: Record<string, string> = {
  '#ffff00': 'yellow', '#00ff00': 'green', '#00ffff': 'cyan', '#ff00ff': 'magenta', '#0000ff': 'blue', '#ff0000': 'red', '#000080': 'darkBlue', '#008080': 'darkCyan',
  '#008000': 'darkGreen', '#800080': 'darkMagenta', '#800000': 'darkRed', '#808000': 'darkYellow', '#808080': 'darkGray', '#c0c0c0': 'lightGray', '#000000': 'black',
};

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
/** Whether the first letter is from a right-to-left script. */
const isRtl = (text: string) => RTL.test(/\p{L}/u.exec(text)?.[0] ?? '');
const hexOf = (color: string | undefined) => (color && /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1).toUpperCase() : undefined);
const val = (name: string, value: string | number) => el(name, { 'w:val': value });

// ---- runs ---------------------------------------------------------------------------------

interface RunExtra {
  link?: boolean;
  rtl?: boolean;
}

/** Run properties in the order the schema requires. */
function runProperties(marks: Mark[] = [], style: TextStyle = {}, { link, rtl }: RunExtra = {}): string {
  const has = (mark: Mark) => marks.includes(mark);
  // A run has one character style. In a link that is Hyperlink, so code needs its font spelled out.
  const font = style.font ?? (link && has('code') ? CODE_FONT : undefined);
  const color = hexOf(style.color);
  const fill = hexOf(style.background);
  const pen = has('highlight') ? (fill ? PENS[style.background!.toLowerCase()] : 'yellow') : undefined;
  const size = style.size ? Math.max(2, Math.min(3276, Math.round(style.size * 2))) : undefined;
  const parts = [
    link ? val('w:rStyle', 'Hyperlink') : has('code') ? val('w:rStyle', 'CodeChar') : '',
    font ? el('w:rFonts', { 'w:ascii': font, 'w:hAnsi': font, 'w:eastAsia': font, 'w:cs': font }) : '',
    has('bold') ? el('w:b') + (rtl ? el('w:bCs') : '') : '',
    has('italic') ? el('w:i') + (rtl ? el('w:iCs') : '') : '',
    has('strike') ? el('w:strike') : '',
    color ? val('w:color', color) : '',
    size ? val('w:sz', size) + val('w:szCs', size) : '',
    pen ? val('w:highlight', pen) : '',
    has('underline') ? val('w:u', 'single') : '',
    fill && !pen ? el('w:shd', { 'w:val': 'clear', 'w:color': 'auto', 'w:fill': fill }) : '',
    has('superscript') ? val('w:vertAlign', 'superscript') : has('subscript') ? val('w:vertAlign', 'subscript') : '',
    rtl ? el('w:rtl') : '',
  ].join('');
  return parts ? el('w:rPr', null, parts) : '';
}

function textRuns(text: string, marks?: Mark[], style?: TextStyle, link?: boolean): string {
  const rPr = runProperties(marks, style, { link, rtl: RTL.test(text) });
  // Tabs and line breaks are elements of their own inside a run.
  const content = text
    .split(/(\t|\r\n|[\r\n])/)
    .map((part) => (part === '\t' ? el('w:tab') : /^[\r\n]/.test(part) ? el('w:br') : part ? `<w:t xml:space="preserve">${escapeXml(part)}</w:t>` : ''))
    .join('');
  return content ? `<w:r>${rPr}${content}</w:r>` : '';
}

/** Wrap runs in a hyperlink, or give them back as they are (undefined) when the link cannot be written. */
function hyperlink(link: Link, state: State): ((runs: string) => string) | undefined {
  const href = link.href.trim();
  const attrs = { 'w:history': 1, 'w:tooltip': link.title ? link.title.slice(0, 260) : undefined };
  if (href.startsWith('#')) {
    const name = state.anchors.names.get(href.slice(1));
    if (name) return (runs) => el('w:hyperlink', { 'w:anchor': name, ...attrs }, runs);
    if (href.length > 1) state.report.warn('Links to places that are not in the document were written as plain text');
    return undefined;
  }
  const target = linkTarget(href, state.baseUrl);
  if ('problem' in target) {
    if (target.problem === 'unsafe') state.report.warn('Links that could run scripts were written as plain text');
    if (target.problem === 'invalid') state.report.warn('Links with an address that is not valid were written as plain text');
    return undefined;
  }
  if (target.relative) state.report.warn('Relative links only work next to the files they point at; pass baseUrl to make them full addresses');
  let id = state.links.get(target.url);
  if (!id) {
    id = `rId${state.rels.length + 1}`;
    state.links.set(target.url, id);
    state.rels.push(el('Relationship', { Id: id, Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', Target: target.url, TargetMode: 'External' }));
  }
  return (runs) => el('w:hyperlink', { 'r:id': id, ...attrs }, runs);
}

function drawing(media: Media, image: ImageNode, state: State, place: Place): string {
  const available = Math.max(1, place.width) * EMU_PER_TWIP;
  // A width or height alone keeps the proportions, as in a browser.
  const ratio = media.height / media.width;
  const wanted = typeof image.width === 'number' ? image.width * EMU_PER_PX : image.width ? (available * parseFloat(image.width)) / 100 : undefined;
  let cx = wanted ?? (image.height ? (image.height / ratio) * EMU_PER_PX : media.width * EMU_PER_PX);
  let cy = image.height ? image.height * EMU_PER_PX : cx * ratio;
  const scale = Math.min(1, available / cx, state.maxHeight / cy);
  cx = Math.max(1, Math.round(cx * scale));
  cy = Math.max(1, Math.round(cy * scale));
  const id = (state.drawingId += 1);
  const name = `Picture ${id}`;
  const descr = image.alt || undefined;
  return `<w:r><w:drawing>${el(
    'wp:inline',
    { distT: 0, distB: 0, distL: 0, distR: 0 },
    el('wp:extent', { cx, cy }),
    el('wp:effectExtent', { l: 0, t: 0, r: 0, b: 0 }),
    el('wp:docPr', { id, name, descr, title: image.title || undefined }),
    el('wp:cNvGraphicFramePr', null, el('a:graphicFrameLocks', { noChangeAspect: 1 })),
    el(
      'a:graphic',
      null,
      el(
        'a:graphicData',
        { uri: 'http://schemas.openxmlformats.org/drawingml/2006/picture' },
        el(
          'pic:pic',
          null,
          el('pic:nvPicPr', null, el('pic:cNvPr', { id, name, descr }), el('pic:cNvPicPr')),
          el('pic:blipFill', null, el('a:blip', { 'r:embed': media.rId }), el('a:stretch', null, el('a:fillRect'))),
          el('pic:spPr', null, el('a:xfrm', null, el('a:off', { x: 0, y: 0 }), el('a:ext', { cx, cy })), el('a:prstGeom', { prst: 'rect' }, el('a:avLst'))),
        ),
      ),
    ),
  )}</w:drawing></w:r>`;
}

const sameLink = (a: Link, b: Link | undefined) => a.href === b?.href && a.title === b.title;

function writeInlines(inlines: Inline[], state: State, place: Place): string {
  /** Formulas already written: their text is in several nodes, for formats that have only text. */
  const written = new Map<number, boolean>();
  const alone = inlines.every((node) => (node.type === 'text' ? node.formula ? isDisplayMath(node.formula.mathml) : !node.text.trim() : node.type === 'break'));
  const equation = (node: TextNode, { mathml, key }: Formula): string | undefined => {
    if (written.has(key)) return written.get(key) ? '' : undefined;
    const { color, size } = node.style ?? {};
    const all = inlines.filter((one): one is TextNode => one.type === 'text' && one.formula?.key === key);
    const xml = mathToWord(mathml, { bold: all.every((one) => one.marks?.includes('bold')), color: hexOf(color), size: size && Math.max(2, Math.min(3276, Math.round(size * 2))) }, alone);
    written.set(key, xml !== undefined);
    return xml;
  };
  const run = (node: Inline, linked: boolean): string => (state.comments.before.get(node) ?? '') + bare(node, linked) + (state.comments.after.get(node) ?? '');
  const bare = (node: Inline, linked: boolean): string => {
    if (node.type === 'break') return `<w:r>${el('w:br')}</w:r>`;
    if (node.type === 'text') return node.formula ? equation(node, node.formula) ?? textRuns(node.text, node.marks, node.style, linked) : textRuns(node.text, node.marks, node.style, linked);
    const media = state.media.get(node.src);
    if (media) return drawing(media, node, state, place);
    return node.alt ? textRuns(`[${node.alt}]`, undefined, undefined, linked) : '';
  };
  let out = '';
  let index = 0;
  while (index < inlines.length) {
    const first = inlines[index];
    const link = first.type === 'break' ? undefined : first.link;
    if (!link) {
      out += run(first, false);
      index += 1;
      continue;
    }
    // Neighbours with the same link share one hyperlink element.
    const wrap = hyperlink(link, state);
    let runs = '';
    for (; index < inlines.length; index += 1) {
      const next = inlines[index];
      if (next.type === 'break' || !sameLink(link, next.link)) break;
      runs += run(next, !!wrap);
    }
    out += wrap && runs ? wrap(runs) : runs;
  }
  return out;
}

// ---- paragraphs ---------------------------------------------------------------------------

interface ParagraphProps {
  style?: string;
  numId?: number;
  ilvl?: number;
  indent?: number;
  /** Tab stops, in twips. */
  tabs?: number[];
  border?: boolean;
  align?: Align;
  rtl?: boolean;
  /** Extra space above, in twips. */
  before?: number;
}

function paragraphXml(content: string, props: ParagraphProps = {}): string {
  // In a right-to-left paragraph Word reads "left" and "right" as start and end, the other way round.
  const align = props.rtl ? { left: 'right', right: 'left', center: 'center', justify: 'both' }[props.align ?? 'right'] : props.align && { left: 'left', right: 'right', center: 'center', justify: 'both' }[props.align];
  const pPr = [
    props.style ? val('w:pStyle', props.style) : '',
    props.numId !== undefined ? el('w:numPr', null, val('w:ilvl', props.ilvl ?? 0), val('w:numId', props.numId)) : '',
    props.border ? el('w:pBdr', null, el('w:bottom', { 'w:val': 'single', 'w:sz': 6, 'w:space': 1, 'w:color': 'auto' })) : '',
    props.tabs ? el('w:tabs', null, ...props.tabs.map((at) => el('w:tab', { 'w:val': 'left', 'w:pos': at }))) : '',
    props.rtl ? el('w:bidi') : '',
    props.before ? el('w:spacing', { 'w:before': props.before }) : '',
    props.indent ? el('w:ind', { 'w:left': props.indent }) : '',
    align && align !== 'left' ? val('w:jc', align) : '',
  ].join('');
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${content}</w:p>`;
}

const plainText = (inlines: Inline[]) => inlines.map((node) => (node.type === 'text' ? node.text : '')).join('');

/** A paragraph or heading: its text, direction, alignment and the bookmarks links point at. */
function textBlock(block: Extract<Block, { type: 'paragraph' | 'heading' }>, state: State, place: Place, props: ParagraphProps, before = ''): string {
  let content = before + writeInlines(block.children, state, place) + state.comments.loose;
  state.comments.loose = '';
  for (const name of state.anchors.marks.get(block) ?? []) {
    const id = (state.bookmarkId += 1);
    content = el('w:bookmarkStart', { 'w:id': id, 'w:name': name }) + content + el('w:bookmarkEnd', { 'w:id': id });
  }
  const rtl = isRtl(plainText(block.children));
  return paragraphXml(content, { ...props, rtl, align: block.align });
}

// ---- lists --------------------------------------------------------------------------------

const BULLETS = ['•', '◦', '▪'];
const STEP = 720;

/** One numbering definition in the file, and what each of its levels looks like. */
interface Group {
  numId: number;
  levels: string[];
}

const isTask = (list: ListNode) => list.items.some((item) => item.checked !== undefined);
/** Lists that look the same at a level can share its definition; Word restarts it under each new parent item. */
const kindOf = (list: ListNode) => (isTask(list) ? 'task' : list.ordered ? `ordered ${list.start ?? 1}` : 'bullet');

/** A numbering definition for a list at a depth, with deeper levels taken from the first list found at each. */
function newGroup(list: ListNode, state: State, depth: number, base: number): Group {
  const kinds: string[] = [];
  const visit = (node: ListNode, at: number) => {
    kinds[at] ??= kindOf(node);
    if (at < 8) for (const item of node.items) for (const child of item.children) if (child.type === 'list') visit(child, at + 1);
  };
  visit(list, depth);
  const levels = Array.from({ length: 9 }, (_, level) => kinds[level] ?? kinds[Math.max(depth, kinds.length - 1)]);
  const abstractId = state.abstracts.length;
  const lvls = levels.map((kind, level) => {
    const start = /^ordered (-?\d+)$/.exec(kind)?.[1];
    return el(
      'w:lvl',
      { 'w:ilvl': level },
      val('w:start', start === undefined ? 1 : Math.max(0, Number(start))),
      // A checklist item starts with its checkbox instead of a marker.
      val('w:numFmt', start !== undefined ? 'decimal' : kind === 'task' ? 'none' : 'bullet'),
      kind === 'task' ? val('w:suff', 'nothing') : '',
      val('w:lvlText', start !== undefined ? `%${level + 1}.` : kind === 'task' ? '' : BULLETS[level % 3]),
      val('w:lvlJc', 'left'),
      el('w:pPr', null, el('w:ind', { 'w:left': base + STEP * (level + 1), 'w:hanging': 360 })),
    );
  });
  state.abstracts.push(el('w:abstractNum', { 'w:abstractNumId': abstractId }, val('w:multiLevelType', 'hybridMultilevel'), ...lvls));
  const numId = state.nums.length + 1;
  state.nums.push(el('w:num', { 'w:numId': numId }, val('w:abstractNumId', abstractId)));
  return { numId, levels };
}

/** Word's own checkbox control: people can tick it in the document. */
function checkbox(checked: boolean, state: State): string {
  const id = (state.controlId += 1);
  const font = 'MS Gothic';
  return `${el(
    'w:sdt',
    null,
    el('w:sdtPr', null, val('w:id', id), el('w14:checkbox', null, el('w14:checked', { 'w14:val': checked ? 1 : 0 }), el('w14:checkedState', { 'w14:val': '2612', 'w14:font': font }), el('w14:uncheckedState', { 'w14:val': '2610', 'w14:font': font }))),
    el('w:sdtContent', null, `<w:r>${el('w:rPr', null, el('w:rFonts', { 'w:ascii': font, 'w:hAnsi': font, 'w:eastAsia': font, 'w:hint': 'eastAsia' }))}<w:t>${checked ? '☒' : '☐'}</w:t></w:r>`),
  )}<w:r>${el('w:tab')}</w:r>`;
}

function writeList(list: ListNode, state: State, place: Place, depth = 0, group?: Group): string {
  // Reuse the parent list's definition where this list looks the same, or else start one.
  const { numId, levels } = group && group.levels[depth] === kindOf(list) ? group : newGroup(list, state, depth, place.indent);
  const indent = place.indent + STEP * (depth + 1);
  const inside: Place = { width: Math.max(STEP, place.width - STEP * (depth + 1)), indent, item: true };
  let out = '';
  for (const item of list.items) {
    const box = item.checked === undefined ? '' : checkbox(item.checked, state);
    // The tab after a box goes to the hanging indent. Google Docs puts the box itself there, so it needs a second stop
    // just after the box; without one the text starts a whole level further in. The first stop is where the
    // hanging indent already is, so nothing moves in Word.
    const marker = { style: 'ListParagraph', numId, ilvl: depth, ...(box ? { tabs: [indent, indent + 300] } : {}) };
    let first = true;
    let numbered = false;
    for (const child of item.children) {
      if (child.type === 'list') {
        if (first && box) out += paragraphXml(box, marker);
        // A second numbered list in the same item would carry on counting from the first.
        const shared = child.ordered && numbered ? undefined : { numId, levels };
        // Word has nine levels. Deeper lists stay on the last one.
        out += depth < 8 ? writeList(child, state, place, depth + 1, shared) : writeList(child, state, place, depth, { numId, levels: levels.map(() => kindOf(child)) });
        numbered ||= child.ordered;
      } else if (first && (child.type === 'paragraph' || child.type === 'heading')) {
        if (child.type === 'heading') state.report.warn('Headings inside list items were written as list text');
        out += textBlock(child, state, inside, marker, box);
      } else {
        if (first) out += paragraphXml(box, marker);
        out += writeBlocks([child], state, inside);
      }
      first = false;
    }
    if (first) out += paragraphXml(box, marker);
  }
  return out;
}

// ---- tables -------------------------------------------------------------------------------

interface Slot {
  cell: TableCellNode;
  /** The top-left corner, where the content goes. */
  start: boolean;
}

/** Longest line and longest word of some blocks, in characters. */
function measure(blocks: Block[]): { line: number; word: number } {
  let line = 0;
  let word = 0;
  const add = (text: string) => {
    line = Math.max(line, text.length);
    for (const part of text.split(/\s+/)) word = Math.max(word, part.length);
  };
  for (const block of blocks) {
    if (block.type === 'paragraph' || block.type === 'heading') add(plainText(block.children));
    else if (block.type === 'code') block.text.split('\n').forEach(add);
    else if (block.type === 'image') line = Math.max(line, 20);
    else {
      const inner = measure(block.type === 'list' ? block.items.flatMap((item) => item.children) : block.type === 'blockquote' ? block.children : []);
      line = Math.max(line, block.type === 'table' ? 40 : inner.line + 6);
      word = Math.max(word, inner.word);
    }
  }
  return { line, word };
}

/** Column widths in twips that add up to `width`: the ones the table has, or shares that follow the content. */
function columnWidths(table: TableNode, grid: Array<Array<Slot | undefined>>, columns: number, width: number, state: State): number[] {
  const given = Array.from({ length: columns }, (_, column) => (table.widths?.[column] ?? 0) * TWIPS_PER_PX);
  if (given.every((value) => value > 0)) {
    const total = given.reduce((sum, value) => sum + value, 0);
    return given.map((value) => Math.max(1, Math.floor(value * Math.min(1, width / total))));
  }
  const share = Array.from({ length: columns }, () => 4);
  const least = Array.from({ length: columns }, () => 0);
  const character = state.fontSize * 11;
  for (const row of grid) {
    row.forEach((slot, column) => {
      if (!slot?.start || (slot.cell.colspan ?? 1) > 1) return;
      const { line, word } = measure(slot.cell.children);
      // Past about 50 characters a longer text wraps anyway; the square root keeps one long cell from starving the rest.
      share[column] = Math.max(share[column], line <= 10 ? line : 10 + Math.sqrt(Math.min(line, 400) - 10) * 3);
      least[column] = Math.max(least[column], Math.min(word, 24) * character + CELL_PADDING * 2 + 60);
    });
  }
  const known = given.reduce((sum, value) => sum + value, 0);
  const free = Math.max(0, width - known);
  const shares = share.reduce((sum, value, column) => sum + (given[column] ? 0 : value), 0);
  const widths = share.map((value, column) => given[column] || (free * value) / shares);
  // Widen columns too narrow for their longest word, at the cost of those with room to spare.
  const missing = widths.map((value, column) => Math.max(0, least[column] - value));
  const spare = widths.map((value, column) => Math.max(0, value - least[column]));
  const need = missing.reduce((sum, value) => sum + value, 0);
  const have = spare.reduce((sum, value) => sum + value, 0);
  const taken = have ? Math.min(1, need / have) : 0;
  const met = need ? Math.min(1, have / need) : 0;
  const total = Math.max(width, known);
  return widths.map((value, column) => Math.max(1, Math.floor(((value + missing[column] * met - spare[column] * taken) * width) / total)));
}

function writeTable(table: TableNode, state: State, place: Place): string {
  // Lay the cells out on a grid, so rowspans can be written as vertical merges.
  const grid: Array<Array<Slot | undefined>> = table.rows.map(() => []);
  const spans = new Map<TableCellNode, number>();
  table.rows.forEach((row, rowIndex) => {
    let column = 0;
    let last: TableCellNode | undefined;
    for (const cell of row.cells) {
      while (grid[rowIndex][column]) column += 1;
      if (column >= MAX_COLUMNS) {
        // Keep the text of cells past Word's limit in the last column.
        state.report.warn(`Word tables have at most ${MAX_COLUMNS} columns; the rest were joined into the last one`);
        const slot = grid[rowIndex][MAX_COLUMNS - 1];
        if (slot && last) slot.cell = last = { ...last, children: [...last.children, ...cell.children] };
        continue;
      }
      let colspan = Math.min(Math.max(1, Math.floor(cell.colspan ?? 1)), MAX_COLUMNS - column);
      // Overlapping spans (invalid HTML) stop at the cell that is already there.
      for (let c = 1; c < colspan; c += 1) if (grid[rowIndex][column + c]) colspan = c;
      const rowspan = Math.min(Math.max(1, Math.floor(cell.rowspan ?? 1)), table.rows.length - rowIndex);
      spans.set(cell, colspan);
      for (let r = 0; r < rowspan; r += 1) for (let c = 0; c < colspan; c += 1) grid[rowIndex + r][column + c] = { cell, start: r === 0 && c === 0 };
      last = cell;
      column += colspan;
    }
  });
  const columns = Math.max(0, ...grid.map((row) => row.length));
  if (!columns) return '';
  const widths = columnWidths(table, grid, columns, place.width, state);
  // Only rows at the top can be header rows that repeat on each page.
  let headers = 0;
  while (headers < table.rows.length && table.rows[headers].cells.length && table.rows[headers].cells.every((cell) => cell.header)) headers += 1;
  if (headers === table.rows.length) headers = Math.min(1, headers);

  const rows = grid.map((row, rowIndex) => {
    const header = rowIndex < headers;
    let cells = '';
    for (let column = 0; column < columns; ) {
      const slot = row[column];
      const colspan = slot ? (spans.get(slot.cell) ?? 1) : 1;
      const width = widths.slice(column, column + colspan).reduce((sum, value) => sum + value, 0);
      // The first of a run of slots of one cell stands for all of them; the merge continues when the row above has it too.
      const merged = !!slot && (grid[rowIndex + 1]?.[column]?.cell === slot.cell || grid[rowIndex - 1]?.[column]?.cell === slot.cell);
      const fill = hexOf(slot?.cell.background) ?? (header ? 'F3F4F6' : undefined);
      const tcPr = el(
        'w:tcPr',
        null,
        el('w:tcW', { 'w:w': width, 'w:type': 'dxa' }),
        colspan > 1 ? val('w:gridSpan', colspan) : '',
        merged ? (slot.start ? val('w:vMerge', 'restart') : el('w:vMerge')) : '',
        fill ? el('w:shd', { 'w:val': 'clear', 'w:color': 'auto', 'w:fill': fill }) : '',
      );
      let body = '';
      if (slot?.start) {
        const { cell } = slot;
        if (cell.header && !header) state.report.warn('Header cells outside a header row were written as bold text');
        body = writeBlocks(cell.header ? boldBlocks(cell.children, state) : cell.children, state, { width: Math.max(200, width - CELL_PADDING * 2), indent: 0 });
      }
      // A cell must end with a paragraph.
      if (!body.endsWith('</w:p>') && !body.endsWith('<w:p/>')) body += '<w:p/>';
      cells += el('w:tc', null, tcPr, body);
      column += colspan;
    }
    return `<w:tr>${header ? el('w:trPr', null, el('w:tblHeader')) : ''}${cells}</w:tr>`;
  });
  const fixed = !!table.widths?.some((width) => width > 0);
  // Borders, header fill and bold are also in the table style, but previews (macOS, iOS, mail apps) do not read styles.
  const tblPr = el(
    'w:tblPr',
    null,
    val('w:tblStyle', 'TableGrid'),
    // Set widths are kept as they are; otherwise the table fills the space, as wide as the page or cell it is in.
    fixed || place.indent ? el('w:tblW', { 'w:w': widths.reduce((sum, value) => sum + value, 0), 'w:type': 'dxa' }) : el('w:tblW', { 'w:w': 5000, 'w:type': 'pct' }),
    place.indent ? el('w:tblInd', { 'w:w': place.indent, 'w:type': 'dxa' }) : '',
    TABLE_BORDERS,
    fixed ? el('w:tblLayout', { 'w:type': 'fixed' }) : '',
    el('w:tblLook', { 'w:val': headers ? '0420' : '0400', 'w:firstRow': headers ? 1 : 0, 'w:lastRow': 0, 'w:firstColumn': 0, 'w:lastColumn': 0, 'w:noHBand': 0, 'w:noVBand': 1 }),
  );
  return `<w:tbl>${tblPr}${el('w:tblGrid', null, ...widths.map((width) => el('w:gridCol', { 'w:w': width })))}${rows.join('')}</w:tbl>`;
}

function boldBlocks(blocks: Block[], { comments }: State): Block[] {
  const bold = (node: Inline): Inline => {
    if (node.type !== 'text') return node;
    const copy = { ...node, marks: [...new Set([...(node.marks ?? []), 'bold' as Mark])] };
    for (const map of [comments.before, comments.after]) if (map.has(node)) map.set(copy, map.get(node)!);
    return copy;
  };
  return blocks.map((block) => (block.type === 'paragraph' ? { ...block, children: block.children.map(bold) } : block));
}

// ---- blocks -------------------------------------------------------------------------------

const writeBlocks = (blocks: Block[], state: State, place: Place): string => Array.from(blockParts(blocks, state, place)).join('');

/** The blocks as XML, one after the other, so that the caller can pause between them. */
function* blockParts(blocks: Block[], state: State, place: Place): Generator<string> {
  const { quoted, indent } = place;
  let afterTable = false;
  for (const block of blocks) {
    let xml = '';
    switch (block.type) {
      case 'paragraph':
        xml = textBlock(block, state, place, { style: quoted ? 'Quote' : place.item ? 'ListParagraph' : undefined, indent: quoted && indent ? indent + 360 : indent, before: afterTable ? 160 : undefined });
        break;
      case 'heading': {
        if (quoted) state.report.warn('Headings inside quotes were written as quote paragraphs');
        const level = Math.min(6, Math.max(1, Math.round(block.level) || 1));
        xml = textBlock(block, state, place, { style: quoted ? 'Quote' : `Heading${level}`, indent: quoted && indent ? indent + 360 : indent });
        break;
      }
      case 'blockquote':
        if (quoted) state.report.warn('Nested quotes were flattened');
        xml = writeBlocks(block.children, state, { ...place, quoted: true });
        break;
      case 'list':
        if (quoted) state.report.warn('Lists inside quotes were written without the quote');
        xml = writeList(block, state, { width: place.width, indent });
        break;
      case 'code':
        if (block.language) state.report.warn('Code block languages were not kept (Word has no place for them)');
        xml = paragraphXml(textRuns(block.text), { style: 'Code', indent });
        break;
      case 'rule':
        xml = paragraphXml('', { border: true, indent });
        break;
      case 'pageBreak':
        // What Word's Insert > Page Break writes.
        xml = paragraphXml(`<w:r>${el('w:br', { 'w:type': 'page' })}</w:r>`);
        break;
      case 'image':
        xml = paragraphXml(writeInlines([block], state, place), { style: quoted ? 'Quote' : undefined, indent, align: block.align });
        break;
      case 'table':
        xml = writeTable(block, state, place);
        // Word joins two tables with nothing between them into one.
        if (xml && afterTable) yield '<w:p/>';
        break;
    }
    if (xml) afterTable = block.type === 'table';
    yield xml;
  }
}

// ---- images -------------------------------------------------------------------------------

function collectImages(blocks: Block[], out: Set<string>): Set<string> {
  const inlines = (list: Inline[]) => list.forEach((node) => node.type === 'image' && out.add(node.src));
  for (const block of blocks) {
    if (block.type === 'paragraph' || block.type === 'heading') inlines(block.children);
    else if (block.type === 'image') out.add(block.src);
    else if (block.type === 'blockquote') collectImages(block.children, out);
    else if (block.type === 'list') block.items.forEach((item: ListItemNode) => collectImages(item.children, out));
    else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => collectImages(cell.children, out)));
  }
  return out;
}

async function defaultLoad(src: string, baseUrl: string | undefined): Promise<Uint8Array | undefined> {
  const data = /^data:([^,]*),(.*)$/s.exec(src);
  if (data) return /;base64$/i.test(data[1]) ? fromBase64(data[2]) : utf8(decodeURIComponent(data[2]));
  const url = new URL(src, baseUrl);
  if (!/^(https?|blob):$/.test(url.protocol) || typeof fetch !== 'function') return undefined;
  // One image that never answers must not keep the whole export waiting.
  const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(20_000) : undefined;
  const response = await fetch(url.href, signal ? { signal } : undefined);
  return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
}

const toBytes = (data: ImageBytes) => (data instanceof Uint8Array ? data : new Uint8Array(data));

/** Shown by every version of Word. */
const NATIVE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/bmp', 'image/tiff']);
const LABELS: Record<string, string> = { 'image/svg+xml': 'SVG', 'image/avif': 'AVIF', 'image/heic': 'HEIC', 'image/webp': 'WebP' };

interface LoadedImage {
  bytes: Uint8Array;
  type: string;
  width: number;
  height: number;
}

async function loadImage(src: string, options: WriteOptions, baseUrl: string | undefined): Promise<{ image?: LoadedImage; warnings: string[] }> {
  const warnings: string[] = [];
  let loaded: ImageBytes | undefined;
  try {
    loaded = await (options.loadImage ? options.loadImage(src) : defaultLoad(src, baseUrl));
  } catch {
    loaded = undefined;
  }
  if (!loaded) return { warnings: [`An image could not be loaded and was replaced by its alt text (${src.length > 80 ? `${src.slice(0, 77)}...` : src})`] };
  let bytes = toBytes(loaded);
  // By content, not by name: a server's "not found" page saved as photo.png would show as a broken picture.
  let type = sniff(bytes);
  let size: { width: number; height: number } | undefined;
  const turned = type === 'image/jpeg' && jpegOrientation(bytes) > 1;
  if (type && (!NATIVE.has(type) || turned)) {
    const result = await (options.rasterizeImage ?? canvasRasterize)(bytes, type).catch(() => undefined);
    if (result) {
      const drawn = 'data' in result ? result : { data: result };
      const drawnBytes = toBytes(drawn.data);
      const drawnType = sniff(drawnBytes);
      if (drawnType && NATIVE.has(drawnType)) {
        if (drawn.width && drawn.height) size = { width: drawn.width, height: drawn.height };
        bytes = drawnBytes;
        type = drawnType;
      }
    } else if (turned) warnings.push('A photo may appear on its side: Word ignores the rotation phones store. Pass rasterizeImage to turn it');
  }
  if (!type || !EXTENSIONS[type] || (!NATIVE.has(type) && type !== 'image/webp')) {
    return { warnings: [`${type ? LABELS[type] : 'Unrecognised'} images were left out${type ? '; convert them to PNG, or pass rasterizeImage' : ''}`] };
  }
  if (type === 'image/webp') warnings.push('WebP images may not show in older versions of Word; PNG or JPEG is safer');
  size ??= imageSize(bytes);
  if (!size?.width || !size.height) {
    warnings.push('An image size could not be read; it was set to 400×300');
    size = { width: 400, height: 300 };
  }
  return { image: { bytes, type, ...size }, warnings };
}

async function loadMedia(sources: string[], state: State, options: WriteOptions, files: Array<[string, Uint8Array]>): Promise<void> {
  // A few at a time, then added in document order so the same input gives the same file.
  const results: Array<Awaited<ReturnType<typeof loadImage>>> = [];
  let next = 0;
  const worker = async () => {
    while (next < sources.length) {
      const index = next;
      next += 1;
      results[index] = await loadImage(sources[index], options, state.baseUrl);
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, sources.length) }, worker));
  results.forEach(({ image, warnings }, index) => {
    warnings.forEach((warning) => state.report.warn(warning));
    if (!image) {
      state.media.set(sources[index], null);
      return;
    }
    const path = `media/image${files.length + 1}.${EXTENSIONS[image.type]}`;
    const rId = `rId${state.rels.length + 1}`;
    state.rels.push(el('Relationship', { Id: rId, Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image', Target: path }));
    files.push([`word/${path}`, image.bytes]);
    state.media.set(sources[index], { rId, width: image.width, height: image.height });
  });
}

// ---- package ------------------------------------------------------------------------------

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NAMESPACES = {
  'xmlns:w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'xmlns:r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  'xmlns:wp': 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
  'xmlns:a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
  'xmlns:pic': 'http://schemas.openxmlformats.org/drawingml/2006/picture',
  'xmlns:mc': 'http://schemas.openxmlformats.org/markup-compatibility/2006',
  'xmlns:m': 'http://schemas.openxmlformats.org/officeDocument/2006/math',
  'xmlns:w14': 'http://schemas.microsoft.com/office/word/2010/wordml',
  'mc:Ignorable': 'w14',
};
const W_NS = NAMESPACES['xmlns:w'];

/** Text with `{page}` and `{pages}` as fields, which Word fills in on each page. */
function fieldRuns(text: string): string {
  return text
    .split(/(\{pages?\})/)
    .map((part) => (part === '{page}' || part === '{pages}' ? el('w:fldSimple', { 'w:instr': part === '{page}' ? ' PAGE ' : ' NUMPAGES ' }, '<w:r><w:t>1</w:t></w:r>') : textRuns(part)))
    .join('');
}

function pageText(kind: 'header' | 'footer', text: string | PageCorners, width: number): string {
  const corners = typeof text === 'string' ? { center: text } : text;
  const tabs = el('w:tabs', null, el('w:tab', { 'w:val': 'center', 'w:pos': Math.round(width / 2) }), el('w:tab', { 'w:val': 'right', 'w:pos': width }));
  const style = val('w:pStyle', kind === 'header' ? 'Header' : 'Footer');
  // The first line of each corner shares a line on the page, and so on.
  const parts = [corners.left, corners.center, corners.right].map((part) => (part ?? '').split(/\r\n|[\r\n]/));
  const lines = Array.from({ length: Math.max(...parts.map((part) => part.length)) }, (_, line) => `<w:p>${el('w:pPr', null, style, tabs)}${parts.map((part) => fieldRuns(part[line] ?? '')).join(`<w:r>${el('w:tab')}</w:r>`)}</w:p>`);
  return `${XML}${el(kind === 'header' ? 'w:hdr' : 'w:ftr', { 'xmlns:w': W_NS }, ...lines)}`;
}

const hasText = (text: string | PageCorners | undefined): text is string | PageCorners => (typeof text === 'string' ? !!text : !!text && !!(text.left || text.center || text.right));

function pageLayout(options: WriteOptions) {
  const page = options.page ?? 'letter';
  const named = typeof page === 'string' ? PAGES[page] : undefined;
  if (typeof page === 'string' && !named) throw new RangeError(`Unknown page size "${page}". Use ${Object.keys(PAGES).join(', ')}, or { width, height } in points.`);
  let [width, height] = (named ?? [(page as { width: number }).width, (page as { height: number }).height]).map((points) => Math.round(points * 20));
  if (options.orientation === 'landscape' ? width < height : options.orientation === 'portrait' && width > height) [width, height] = [height, width];
  const sides = typeof options.margin === 'object' ? options.margin : { top: options.margin, right: options.margin, bottom: options.margin, left: options.margin };
  const margin = (points: number | undefined) => Math.max(0, Math.round((points ?? 72) * 20));
  const layout = { width, height, top: margin(sides.top), right: margin(sides.right), bottom: margin(sides.bottom), left: margin(sides.left) };
  // Word's largest page is 22 inches; a page with no room for text cannot be laid out.
  if (!(width > 0 && width <= 31680 && height > 0 && height <= 31680)) throw new RangeError('The page size must be between 1 and 1584 points on each side.');
  if (!(width - layout.left - layout.right >= 720 && height - layout.top - layout.bottom >= 720)) throw new RangeError('The margins leave no room for text on the page.');
  return layout;
}

export async function writeDocxDoc(doc: Doc, report: Report, options: WriteOptions = {}): Promise<Uint8Array> {
  const page = pageLayout(options);
  const fontSize = options.fontSize ?? 11;
  if (!(fontSize >= 1 && fontSize <= 1638)) throw new RangeError('fontSize must be between 1 and 1638 points.');
  const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const date = (options.date ?? new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const comments = writeComments(options.comments ?? [], doc.children, date);
  if (!options.comments && hasCommentRefs(doc.children)) report.warn('The document has comments that were not written; pass them as `comments`');
  const state: State = {
    report,
    rels: ['styles', 'numbering', 'settings'].map((part, index) => el('Relationship', { Id: `rId${index + 1}`, Type: `${relationships}/${part}`, Target: `${part}.xml` })),
    links: new Map(),
    media: new Map(),
    anchors: collectAnchors(doc.children),
    comments,
    baseUrl: options.baseUrl ?? (typeof document !== 'undefined' && /^https?:/.test(document.baseURI) ? document.baseURI : undefined),
    abstracts: [],
    nums: [],
    drawingId: 0,
    bookmarkId: 0,
    controlId: 0,
    fontSize,
    maxHeight: (page.height - page.top - page.bottom) * EMU_PER_TWIP,
  };
  const mediaFiles: Array<[string, Uint8Array]> = [];
  await loadMedia([...collectImages(doc.children, new Set())], state, options, mediaFiles);

  const textWidth = page.width - page.left - page.right;
  let body = '';
  for (const part of blockParts(doc.children, state, { width: textWidth, indent: 0 })) {
    body += part;
    if (options.pause) await options.pause();
  }
  if (comments.loose) body += `<w:p>${comments.loose}</w:p>`;
  // The last thing in a document is a paragraph; Word adds one after a table that ends it.
  if (!body.endsWith('</w:p>') && !body.endsWith('<w:p/>')) body += '<w:p/>';

  let footer = options.footer;
  if (options.pageNumbers) {
    const corners: PageCorners = typeof footer === 'string' ? { center: footer } : { ...footer };
    corners.center ||= 'Page {page} of {pages}';
    footer = corners;
  }
  const extras: Array<{ kind: 'header' | 'footer'; xml: string; id: string }> = [];
  for (const [kind, text] of [['header', options.header], ['footer', footer]] as const) {
    if (!hasText(text)) continue;
    const id = `rId${state.rels.length + 1}`;
    state.rels.push(el('Relationship', { Id: id, Type: `${relationships}/${kind}`, Target: `${kind}1.xml` }));
    extras.push({ kind, id, xml: pageText(kind, text, textWidth) });
  }
  for (const { name, type } of comments.parts) state.rels.push(el('Relationship', { Id: `rId${state.rels.length + 1}`, Type: type, Target: `${name}.xml` }));
  const sectPr = el(
    'w:sectPr',
    null,
    ...extras.map(({ kind, id }) => el(`w:${kind}Reference`, { 'w:type': 'default', 'r:id': id })),
    el('w:pgSz', { 'w:w': page.width, 'w:h': page.height, 'w:orient': page.width > page.height ? 'landscape' : undefined }),
    el('w:pgMar', { 'w:top': page.top, 'w:right': page.right, 'w:bottom': page.bottom, 'w:left': page.left, 'w:header': Math.min(720, Math.round(page.top / 2)), 'w:footer': Math.min(720, Math.round(page.bottom / 2)), 'w:gutter': 0 }),
    el('w:cols', { 'w:space': 720 }),
  );
  const documentXml = `${XML}${el('w:document', NAMESPACES, el('w:body', null, body, sectPr))}`;

  const lang = options.lang ?? 'en-US';
  const types = new Set(mediaFiles.map(([path]) => path.split('.').pop()!));
  const contentTypes = `${XML}${el(
    'Types',
    { xmlns: 'http://schemas.openxmlformats.org/package/2006/content-types' },
    el('Default', { Extension: 'rels', ContentType: 'application/vnd.openxmlformats-package.relationships+xml' }),
    el('Default', { Extension: 'xml', ContentType: 'application/xml' }),
    ...[...types].sort().map((extension) => el('Default', { Extension: extension, ContentType: Object.entries(EXTENSIONS).find(([, value]) => value === extension)![0] })),
    el('Override', { PartName: '/word/document.xml', ContentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml' }),
    el('Override', { PartName: '/word/styles.xml', ContentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml' }),
    el('Override', { PartName: '/word/numbering.xml', ContentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml' }),
    el('Override', { PartName: '/word/settings.xml', ContentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml' }),
    ...comments.parts.map(({ name, contentType }) => el('Override', { PartName: `/word/${name}.xml`, ContentType: contentType })),
    ...extras.map(({ kind }) => el('Override', { PartName: `/word/${kind}1.xml`, ContentType: `application/vnd.openxmlformats-officedocument.wordprocessingml.${kind}+xml` })),
    el('Override', { PartName: '/docProps/core.xml', ContentType: 'application/vnd.openxmlformats-package.core-properties+xml' }),
    el('Override', { PartName: '/docProps/app.xml', ContentType: 'application/vnd.openxmlformats-officedocument.extended-properties+xml' }),
  )}`;
  const rootRels = `${XML}${el(
    'Relationships',
    { xmlns: 'http://schemas.openxmlformats.org/package/2006/relationships' },
    el('Relationship', { Id: 'rId1', Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument', Target: 'word/document.xml' }),
    el('Relationship', { Id: 'rId2', Type: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', Target: 'docProps/core.xml' }),
    el('Relationship', { Id: 'rId3', Type: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties', Target: 'docProps/app.xml' }),
  )}`;
  const core = `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${options.title ? el('dc:title', null, escapeXml(options.title)) : ''}${options.subject ? el('dc:subject', null, escapeXml(options.subject)) : ''}${options.author ? el('dc:creator', null, escapeXml(options.author)) : ''}${options.keywords?.length ? el('cp:keywords', null, escapeXml(options.keywords.join(', '))) : ''}${options.author ? el('cp:lastModifiedBy', null, escapeXml(options.author)) : ''}<dcterms:created xsi:type="dcterms:W3CDTF">${date}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${date}</dcterms:modified></cp:coreProperties>`;
  const app = `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Editora</Application></Properties>`;
  const settings = `${XML}${el('w:settings', { 'xmlns:w': W_NS }, el('w:defaultTabStop', { 'w:val': 720 }), el('w:characterSpacingControl', { 'w:val': 'doNotCompress' }), el('w:compat', null, el('w:compatSetting', { 'w:name': 'compatibilityMode', 'w:uri': 'http://schemas.microsoft.com/office/word', 'w:val': 15 })))}`;
  const numberingXml = `${XML}${el('w:numbering', { 'xmlns:w': W_NS }, ...state.abstracts, ...state.nums)}`;
  const documentRels = `${XML}${el('Relationships', { xmlns: 'http://schemas.openxmlformats.org/package/2006/relationships' }, ...state.rels)}`;

  return zip([
    ['[Content_Types].xml', utf8(contentTypes)],
    ['_rels/.rels', utf8(rootRels)],
    ['docProps/core.xml', utf8(core)],
    ['docProps/app.xml', utf8(app)],
    ['word/document.xml', utf8(documentXml)],
    ['word/styles.xml', utf8(stylesXml(options.font ?? 'Calibri', fontSize, lang))],
    ['word/numbering.xml', utf8(numberingXml)],
    ['word/settings.xml', utf8(settings)],
    ['word/_rels/document.xml.rels', utf8(documentRels)],
    ...extras.map(({ kind, xml }): [string, Uint8Array] => [`word/${kind}1.xml`, utf8(xml)]),
    ...comments.parts.map(({ name, xml }): [string, Uint8Array] => [`word/${name}.xml`, utf8(XML + xml)]),
    ...mediaFiles,
  ]);
}
