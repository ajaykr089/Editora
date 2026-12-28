/**
 * Blocks to a flow of line boxes, gaps and page breaks. Every line box knows
 * its height, how to draw itself at a given position, whether the page may
 * break after it, and which frames (quote bars, code backgrounds) it is part
 * of. Pagination then only has to stack them.
 */

import { inlineText, type Align, type Block, type BlockLayout, type CodeNode, type ImageNode, type Inline, type ListNode, type ListNumbering, type TextNode } from './ast.js';
import { firstDirection } from './bidi.js';
import type { FontSet } from './fonts.js';
import type { Note } from './notes.js';
import type { Canvas } from './render.js';
import type { Report } from './report.js';
import type { StructElem, StructType } from './structure.js';
import { table } from './table.js';
import { breakLines, COLORS, directItems, fitImage, inlineItems, pushText, type Fragment, type InlineEnv, type Line, type RGB, type RunStyle } from './text.js';

/** A decoration spanning several lines; drawn on each page from its first to its last line there. */
export interface Frame {
  draw(canvas: Canvas, top: number, bottom: number): void;
}

export interface LineBox {
  kind: 'line';
  height: number;
  /** Distance from the top of the box to the first baseline (list markers line up with it). */
  baseline: number;
  /** The page may not break between this line and the next. */
  keepWithNext: boolean;
  frames: Frame[];
  draw(canvas: Canvas, top: number): void;
  /** Width of its text (tables of contents put dots after it). */
  inlineWidth?: number;
  /** Names that links in the document go to, and footnotes whose numbers are on this line. */
  anchors?: string[];
  notes?: Note[];
  /** Table rows: the header rows to repeat above this row when it starts a page. */
  header?: LineBox[];
}

export interface Gap {
  kind: 'gap';
  size: number;
}

export interface PageBreak {
  kind: 'break';
}

export type FlowItem = LineBox | Gap | PageBreak;

export interface LayoutSettings {
  fontSize: number;
  lineHeight: number;
  /** Height of the page's content area: the tallest an image or table row may be. */
  pageHeight: number;
  /** Text direction; `auto` goes by the first letter of each paragraph, list and table. */
  dir: 'auto' | 'ltr' | 'rtl';
  /** The document's own direction, for text without letters. */
  rtl: boolean;
}

export interface LayoutEnv extends InlineEnv {
  fonts: FontSet;
  report: Report;
  settings: LayoutSettings;
  /** Headings in document order, with the anchor id links and bookmarks use. */
  headings: Heading[];
  /** The number of the page a link inside the document goes to, once the pages are known; left out: no numbers in a table of contents. */
  pageNumber?: (href: string) => number | undefined;
  /** Called between the blocks of the document. */
  pause?: () => void | Promise<void>;
}

export interface Heading {
  id: string;
  level: number;
  title: string;
}

/** A heading's anchor: lower case, punctuation dropped, spaces as hyphens (as GitHub and most Markdown tools do). */
export function slug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

export interface Ctx {
  x: number;
  width: number;
  parent: StructElem;
  color: RGB;
  /** Paragraph text is bold here (table header cells). */
  bold?: boolean;
  /** Space between paragraphs here (less inside list items). */
  paragraphGap: number;
  frames: Frame[];
  listDepth: number;
  /** What this is in runs right to left. */
  rtl: boolean;
  /** In a table of contents. */
  contents?: boolean;
}

/** All text of some blocks, for telling their direction. */
function blocksText(blocks: Block[]): string {
  return blocks
    .map((block): string => {
      if (block.type === 'paragraph' || block.type === 'heading') return inlineText(block.children);
      if (block.type === 'blockquote') return blocksText(block.children);
      if (block.type === 'list') return block.items.map((item) => blocksText(item.children)).join(' ');
      if (block.type === 'table') return block.rows.map((row) => row.cells.map((cell) => blocksText(cell.children)).join(' ')).join(' ');
      return '';
    })
    .join(' ');
}

/** Whether text runs right to left. */
export function runsRtl(content: string | Block[], ctx: Pick<Ctx, 'rtl'>, env: LayoutEnv): boolean {
  if (env.settings.dir !== 'auto') return env.settings.dir === 'rtl';
  const direction = firstDirection(typeof content === 'string' ? content : blocksText(content));
  return direction ? direction === 'rtl' : ctx.rtl;
}

const HEADING_SCALE = [2, 1.6, 1.35, 1.15, 1, 0.9];

export async function layoutDocument(blocks: Block[], x: number, width: number, root: StructElem, env: LayoutEnv): Promise<FlowItem[]> {
  const { fontSize } = env.settings;
  const ctx: Ctx = { x, width, parent: root, color: COLORS.text, paragraphGap: fontSize * 0.75, frames: [], listDepth: 0, rtl: env.settings.rtl };
  const flow: FlowItem[] = [];
  for (const block of blocks) {
    if (env.pause) await env.pause();
    for (const item of layoutBlock(block, ctx, env)) flow.push(item);
  }
  return flow;
}

export function layoutBlocks(blocks: Block[], ctx: Ctx, env: LayoutEnv): FlowItem[] {
  return blocks.flatMap((block) => layoutBlock(block, ctx, env));
}

function layoutBlock(block: Block, ctx: Ctx, env: LayoutEnv): FlowItem[] {
  const { fontSize } = env.settings;
  switch (block.type) {
    case 'paragraph':
      // A paragraph holding only an image is a block image (formats disagree on which they write).
      if (block.children.length === 1 && block.children[0].type === 'image') return blockImage(block.align && !block.children[0].align ? { ...block.children[0], align: block.align } : block.children[0], ctx, env);
      // No space before: a paragraph right after a heading sits close to it, as the heading's own space says.
      if (ctx.contents && env.pageNumber) {
        const entry = contentsEntry(block.children, ctx, env);
        if (entry) return anchored([block.id], entry);
      }
      return anchored([block.id], textBlock(block.children, ctx.parent.child('P'), { size: fontSize, bold: ctx.bold }, ctx, env, 0, ctx.paragraphGap, false, block.align, block));
    case 'heading': {
      const size = fontSize * HEADING_SCALE[block.level - 1];
      const elem = ctx.parent.child(`H${block.level}` as StructType);
      const title = inlineText(block.children).replace(/\s+/g, ' ').trim();
      // Repeated headings get -1, -2... like GitHub.
      const base = slug(title) || 'section';
      let id = base;
      for (let count = 1; env.headings.some((heading) => heading.id === id); count += 1) id = `${base}-${count}`;
      env.headings.push({ id, level: block.level, title });
      const flow = textBlock(block.children, elem, { size, bold: true }, ctx, env, size * 0.85, size * 0.4, true, block.align, block);
      return anchored([id, block.id], flow);
    }
    case 'blockquote':
      return blockquote(block.children, ctx, env);
    case 'list':
      return list(block, ctx, env);
    case 'code':
      return codeBlock(block, ctx, env);
    case 'rule':
      return rule(ctx, env);
    case 'pageBreak':
      return [{ kind: 'break' }];
    case 'image':
      return blockImage(block, ctx, env);
    case 'table':
      return table(block, ctx, env);
    default:
      return [];
  }
}

/** Baseline position in a line of `height` for text of `size`, centring the font's ascent and descent (CSS half-leading). */
export function baselineIn(height: number, size: number, env: LayoutEnv): number {
  const face = env.fonts.face({});
  const ascent = (face.ascent * size) / 1000;
  const descent = (-face.descent * size) / 1000;
  return (height - ascent - descent) / 2 + ascent;
}

function textBlock(
  inlines: Inline[],
  owner: StructElem,
  font: { size: number; bold?: boolean },
  ctx: Ctx,
  env: LayoutEnv,
  gapBefore: number,
  gapAfter: number,
  keepAll: boolean,
  given?: Align,
  layout: BlockLayout = {},
): FlowItem[] {
  const rtl = runsRtl(inlineText(inlines), ctx, env);
  // A formula alone in its paragraph stands in the middle, as on a web page.
  const alone = inlines.length > 0 && inlines.every((node) => node.type === 'text' && node.formula && env.math?.isDisplay(node.formula.mathml));
  const align = given ?? (alone ? 'center' : rtl ? 'right' : 'left');
  // Indents leave a few words' room, however deep they are.
  const indent = Math.max(0, Math.min(layout.indent ?? 0, ctx.width - font.size * 6));
  const width = ctx.width - indent;
  const start = rtl ? ctx.x : ctx.x + indent;
  const firstLine = align === 'center' ? 0 : Math.max(-indent, Math.min(layout.firstLine ?? 0, width - font.size * 6));
  const lineHeight = layout.lineHeight ?? env.settings.lineHeight;
  const limits = { width, height: env.settings.pageHeight * 0.9 };
  const items = inlineItems(inlines, { size: font.size, bold: font.bold, color: ctx.color, owner, rtl, whole: keepAll }, env, limits);
  const lines = breakLines(items, width, env.fonts, false, align === 'justify', rtl, firstLine);
  const boxes = lines.map((line, index): LineBox => {
    const size = Math.max(font.size, ...line.fragments.map((fragment) => fragment.style.lineSize));
    let height = size * lineHeight;
    let baseline = baselineIn(height, size, env);
    // Images sit on the baseline; a tall one makes room above it.
    const image = Math.max(0, ...line.fragments.map((fragment) => fragment.image?.height ?? 0));
    if (image > baseline) {
      height += image - baseline;
      baseline = image;
    }
    // Formulas reach below it too, and the lines around them stay clear of both ends.
    const depth = Math.max(0, ...line.fragments.map((fragment) => fragment.image?.depth ?? 0));
    if (depth > 0) {
      const above = image + size * 0.15 - baseline;
      if (above > 0) {
        height += above;
        baseline += above;
      }
      height = Math.max(height, baseline + depth + size * 0.15);
    }
    const keep = keepAll || keepLine(index, lines.length);
    const first = index === 0 ? firstLine : 0;
    const x = start + (rtl ? 0 : first) + indentFor(align === 'justify' && rtl ? 'right' : align, width - first - line.width);
    return textLine(line, x, height, baseline, keep, ctx.frames);
  });
  return [{ kind: 'gap', size: gapBefore }, ...boxes, { kind: 'gap', size: gapAfter }];
}

/** How far from the left something starts that leaves `spare` of its line free. */
function indentFor(align: Align | undefined, spare: number): number {
  if (spare <= 0) return 0;
  return align === 'center' ? spare / 2 : align === 'right' ? spare : 0;
}

/** Makes the first line of a block a place that links in the document can go to. */
function anchored(ids: Array<string | undefined>, flow: FlowItem[]): FlowItem[] {
  const names = ids.filter((id): id is string => !!id);
  const first = flow.findIndex((entry) => entry.kind === 'line');
  if (first < 0 || !names.length) return flow;
  const line = flow[first] as LineBox;
  const copy = flow.slice();
  copy[first] = {
    ...line,
    anchors: [...names, ...(line.anchors ?? [])],
    draw(canvas, top) {
      for (const id of names) canvas.anchor(id, top);
      line.draw(canvas, top);
    },
  };
  return copy;
}

/** Widow and orphan control: a page break needs two lines of a block on each side of it. */
export function keepLine(index: number, count: number): boolean {
  return index < count - 1 && (index === 0 || index >= count - 2);
}

function textLine(line: Line, x: number, height: number, baseline: number, keepWithNext: boolean, frames: Frame[], offset = 0): LineBox {
  const notes = line.fragments.flatMap((fragment) => fragment.style.note ?? []);
  return {
    ...(notes.length ? { notes } : {}),
    inlineWidth: line.width,
    kind: 'line',
    height,
    baseline: offset + baseline,
    keepWithNext,
    frames,
    draw(canvas, top) {
      drawLine(canvas, line, x, top + offset + baseline, top + offset, height);
    },
  };
}

/** Draw one line: highlights behind the text, the text tagged by its element, then underlines and link areas. */
export function drawLine(canvas: Canvas, line: Line, x: number, baseline: number, top: number, height: number): void {
  const { fragments } = line;
  const backgrounds = fragments.filter((fragment) => fragment.style.background && fragment.width > 0);
  if (backgrounds.length) {
    canvas.artifact(() => {
      for (const fragment of backgrounds) {
        const { size } = fragment.style;
        const y = baseline - fragment.style.rise;
        canvas.fillRect(x + fragment.x - 1, y - size * 0.8, fragment.width + 2, size * 1.05, fragment.style.background!);
      }
    });
  }
  let index = 0;
  while (index < fragments.length) {
    const inline = fragments[index].image;
    if (inline) {
      canvas.tag(inline.elem, undefined, () => inline.draw(canvas, x + fragments[index].x, baseline));
      index += 1;
      continue;
    }
    const owner = fragments[index].style.owner;
    let end = index;
    while (end + 1 < fragments.length && fragments[end + 1].style.owner === owner && !fragments[end + 1].image) end += 1;
    const group = fragments.slice(index, end + 1);
    canvas.tag(owner, undefined, () => {
      canvas.text(group.map((fragment) => ({ x: x + fragment.x, y: baseline - fragment.style.rise, style: fragment.style, parts: fragment.parts, rtl: fragment.rtl, width: fragment.width })));
    });
    index = end + 1;
  }
  const decorated = fragments.filter((fragment) => (fragment.style.underline || fragment.style.strike) && fragment.width > 0);
  if (decorated.length) {
    canvas.artifact(() => {
      for (const fragment of decorated) {
        const { size, color } = fragment.style;
        const y = baseline - fragment.style.rise;
        const thickness = Math.max(0.5, size * 0.05);
        // Trailing spaces are not underlined.
        const space = fragment.joined ? 0 : trailingSpace(fragment);
        const width = fragment.width - space;
        const left = x + fragment.x + (fragment.rtl ? space : 0);
        if (fragment.style.underline) canvas.fillRect(left, y + size * 0.1, width, thickness, color);
        if (fragment.style.strike) canvas.fillRect(left, y - size * 0.3, width, thickness, color);
      }
    });
  }
  for (let start = 0; start < fragments.length; ) {
    const uri = fragments[start].style.uri;
    let end = start;
    while (end + 1 < fragments.length && fragments[end + 1].style.uri === uri) end += 1;
    if (uri) {
      // In mixed text the parts of one link can have other text between them.
      const pieces = fragments.slice(start, end + 1).sort((a, b) => a.x - b.x);
      let left = pieces[0].x;
      pieces.forEach((piece, index) => {
        const next = pieces[index + 1];
        const right = piece.x + piece.width;
        if (next && next.x - right < 0.5) return;
        canvas.link(x + left, top, right - left, height, uri, piece.style.owner);
        if (next) left = next.x;
      });
    }
    start = end + 1;
  }
}

function trailingSpace(fragment: Fragment): number {
  const last = fragment.parts[fragment.parts.length - 1];
  if (!last) return 0;
  const spaces = last.text.length - last.text.trimEnd().length;
  return spaces ? (last.face.width(' '.repeat(spaces)) * fragment.style.size) / 1000 : 0;
}

function blockquote(children: Block[], ctx: Ctx, env: LayoutEnv): FlowItem[] {
  const { fontSize } = env.settings;
  const rtl = runsRtl(children, ctx, env);
  const left = rtl ? ctx.x + ctx.width - 2.5 : ctx.x;
  const bar: Frame = {
    draw(canvas, top, bottom) {
      canvas.artifact(() => canvas.fillRect(left, top, 2.5, bottom - top, COLORS.rule));
    },
  };
  const indent = fontSize * 1.3;
  const inner: Ctx = { ...ctx, rtl, x: rtl ? ctx.x : ctx.x + indent, width: ctx.width - indent, parent: ctx.parent.child('BlockQuote'), color: COLORS.muted, frames: [...ctx.frames, bar] };
  return [{ kind: 'gap', size: ctx.paragraphGap }, ...layoutBlocks(children, inner, env), { kind: 'gap', size: ctx.paragraphGap }];
}

/** Draws the bullet or number of a list item; `edge` is where the gutter meets the text. */
type Marker = (canvas: Canvas, edge: number, baseline: number) => void;

function list(node: ListNode, ctx: Ctx, env: LayoutEnv): FlowItem[] {
  const { fontSize } = env.settings;
  const face = env.fonts.face({});
  // Footnotes at the bottom of their pages are not in the list at the end.
  if (node.role === 'footnotes' && env.notes && node.items.some((item) => env.notes!.moved(item))) {
    const kept = node.items.map((item, index) => ({ item, index })).filter(({ item }) => !env.notes!.moved(item));
    return kept.flatMap(({ item, index }) => list({ ...node, role: undefined, start: (node.start ?? 1) + index, items: [item] }, ctx, env));
  }
  const contents = ctx.contents || node.role === 'contents';
  const labels = node.items.map((_, index) => `${itemLabel(node, index)}.`);
  const labelWidth = node.ordered ? Math.max(...labels.map((label) => (face.width(label) * fontSize) / 1000)) : 0;
  const gap = fontSize * 0.5;
  // The entries of a table of contents have no bullets, and only those under another entry are indented.
  const gutter = contents && !node.ordered ? (ctx.contents ? fontSize * 1.6 : 0) : Math.max(fontSize * 1.6, labelWidth + gap * 1.5);
  const task = node.items.some((item) => item.checked !== undefined);
  const rtl = runsRtl([node], ctx, env);
  // The gutter is on the side the text starts from.
  const outward = rtl ? 1 : -1;
  const elem = contents ? ctx.parent.child('TOC') : ctx.parent.child('L', { listNumbering: node.ordered ? NUMBERING[node.numbering ?? 'decimal'] : task ? 'None' : (['Disc', 'Circle', 'Square'] as const)[ctx.listDepth % 3] });
  const out: FlowItem[] = [{ kind: 'gap', size: ctx.paragraphGap }];

  node.items.forEach((item, index) => {
    const li = elem.child(contents ? 'TOCI' : 'LI');
    const task = item.checked !== undefined;
    const actualText = task ? (item.checked ? '\u2611' : '\u2610') : node.ordered ? undefined : '\u2022';
    const lbl = li.child('Lbl', actualText ? { actualText } : {});
    const body = contents ? li : li.child('LBody');
    const inner: Ctx = { ...ctx, rtl, x: rtl ? ctx.x : ctx.x + gutter, width: ctx.width - gutter, parent: body, paragraphGap: fontSize * 0.25, listDepth: ctx.listDepth + 1, ...(contents ? { contents } : {}) };
    let flow = layoutBlocks(item.children, inner, env);
    if (!flow.some((entry) => entry.kind === 'line')) {
      const height = fontSize * env.settings.lineHeight;
      flow = [textLine({ fragments: [], width: 0 }, inner.x, height, baselineIn(height, fontSize, env), false, ctx.frames)];
    }
    if (contents && !node.ordered) {
      out.push(...flow, { kind: 'gap', size: fontSize * 0.25 });
      return;
    }
    const marker: Marker = task
      ? (canvas, edge, baseline) => drawCheckbox(canvas, edge + outward * fontSize * 0.75, baseline, fontSize, item.checked!)
      : node.ordered
        ? (canvas, edge, baseline) => {
            const label = labels[index];
            const style: RunStyle = { font: {}, size: fontSize, rise: 0, lineSize: fontSize, color: ctx.color, owner: lbl };
            const items: Parameters<typeof pushText>[0] = [];
            pushText(items, label, style, env.fonts, false);
            const [line] = breakLines(directItems(items, env.fonts, rtl), Infinity, env.fonts, false, false, rtl);
            const x = rtl ? edge + gap : edge - gap - line.width;
            canvas.text(line.fragments.map((fragment) => ({ ...fragment, x: x + fragment.x, y: baseline })));
          }
        : (canvas, edge, baseline) => drawBullet(canvas, edge + outward * fontSize * 0.75, baseline - fontSize * 0.3, fontSize, ctx.listDepth, ctx.color);
    const first = flow.findIndex((entry) => entry.kind === 'line');
    const line = flow[first] as LineBox;
    const edge = rtl ? ctx.x + ctx.width - gutter : ctx.x + gutter;
    flow[first] = {
      ...line,
      draw(canvas, top) {
        canvas.tag(lbl, actualText ? { actualText } : undefined, () => marker(canvas, edge, top + line.baseline));
        line.draw(canvas, top);
      },
    };
    out.push(...flow, { kind: 'gap', size: fontSize * 0.25 });
  });
  out.push({ kind: 'gap', size: ctx.paragraphGap });
  return out;
}

const NUMBERING = { decimal: 'Decimal', 'lower-alpha': 'LowerAlpha', 'upper-alpha': 'UpperAlpha', 'lower-roman': 'LowerRoman', 'upper-roman': 'UpperRoman' } as const;
const ROMAN: Array<[number, string]> = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];

function numeral(value: number, numbering: ListNumbering | undefined): string {
  // Neither letters nor roman numerals have a zero or minus; browsers write those as numbers too.
  if (!numbering || value < 1 || (numbering.endsWith('roman') && value > 3999)) return String(value);
  let out = '';
  let rest = value;
  if (numbering.endsWith('roman')) {
    for (const [size, digits] of ROMAN) for (; rest >= size; rest -= size) out += digits;
  } else for (; rest > 0; rest = Math.floor((rest - 1) / 26)) out = String.fromCharCode(97 + ((rest - 1) % 26)) + out;
  return numbering.startsWith('upper') ? out.toUpperCase() : out;
}

/** What stands before an item: 3, c or iii. */
export function itemLabel(node: ListNode, index: number): string {
  return numeral((node.start ?? 1) + index, node.numbering);
}

/** An entry of a table of contents: its link, a line of dots, and the number of the page it goes to. */
function contentsEntry(children: Inline[], ctx: Ctx, env: LayoutEnv): FlowItem[] | undefined {
  const href = children.find((node): node is TextNode => node.type === 'text' && !!node.link?.href.startsWith('#'))?.link!.href;
  if (!href) return undefined;
  const { fontSize } = env.settings;
  const face = env.fonts.face({});
  const width = (text: string) => (face.width(text) * fontSize) / 1000;
  const room = width('0000') + fontSize * 0.5;
  const rtl = runsRtl(inlineText(children), ctx, env);
  const owner = ctx.parent.child('P');
  // The number is always on the outer edge, and entries never run into it.
  const inner: Ctx = { ...ctx, x: rtl ? ctx.x + room : ctx.x, width: ctx.width - room };
  const flow = textBlock(children, owner, { size: fontSize, bold: ctx.bold }, inner, env, 0, ctx.paragraphGap, false);
  const at = flow.reduce((last, entry, index) => (entry.kind === 'line' ? index : last), -1);
  if (at < 0) return undefined;
  const last = flow[at] as LineBox;
  const end = last.inlineWidth ?? 0;
  flow[at] = {
    ...last,
    draw(canvas, top) {
      last.draw(canvas, top);
      const number = env.pageNumber!(href);
      if (number === undefined) return;
      const text = String(number);
      const x = rtl ? ctx.x : ctx.x + ctx.width - width(text);
      const y = top + last.baseline;
      const from = rtl ? ctx.x + width(text) + fontSize * 0.4 : ctx.x + end + fontSize * 0.4;
      const to = rtl ? ctx.x + ctx.width - end - fontSize * 0.4 : x - fontSize * 0.4;
      if (to - from > fontSize) canvas.artifact(() => canvas.dots(from, to, y - fontSize * 0.05, fontSize * 0.09, fontSize * 0.45, COLORS.muted));
      const style: RunStyle = { font: {}, size: fontSize, rise: 0, lineSize: fontSize, color: ctx.color, owner };
      const items: Parameters<typeof pushText>[0] = [];
      // The space keeps the number apart from the entry when the text is copied or read out.
      pushText(items, ` ${text}`, style, env.fonts, false);
      const [line] = breakLines(items, Infinity, env.fonts, true);
      const space = line.width - width(text);
      canvas.tag(owner, undefined, () => canvas.text(line.fragments.map((fragment) => ({ ...fragment, x: x - space + fragment.x, y }))));
    },
  };
  return flow;
}

/** A footnote for the bottom of the page: smaller text, with its number in front. */
export function layoutNote(id: string, label: string, children: Block[], owner: StructElem, x: number, width: number, env: LayoutEnv, key: string): Note {
  const fontSize = env.settings.fontSize * 0.82;
  // Numbers in a note that go to other notes are links only.
  const small: LayoutEnv = { ...env, notes: undefined, settings: { ...env.settings, fontSize } };
  const elem = owner.child('Note', { id: key });
  const lbl = elem.child('Lbl');
  const face = env.fonts.face({});
  const labelSize = fontSize * 0.8;
  const labelWidth = (face.width(label) * labelSize) / 1000;
  const gutter = Math.max(fontSize * 1.1, labelWidth + fontSize * 0.4);
  const rtl = runsRtl(children, { rtl: env.settings.rtl }, env);
  const ctx: Ctx = { x: rtl ? x : x + gutter, width: width - gutter, parent: elem, color: COLORS.text, paragraphGap: fontSize * 0.3, frames: [], listDepth: 0, rtl };
  // The first paragraph carries the name already.
  const flow = layoutBlocks(children, ctx, small);
  const lines: Note['lines'] = [];
  let gap = 0;
  for (const entry of flow) {
    if (entry.kind === 'gap') gap = Math.max(gap, entry.size);
    else if (entry.kind === 'line') {
      lines.push({ line: entry, gap: lines.length ? gap : fontSize * 0.3 });
      gap = 0;
    }
  }
  if (lines.length) {
    const { line } = lines[0];
    lines[0].line = {
      ...line,
      draw(canvas, top) {
        const style: RunStyle = { font: {}, size: labelSize, rise: fontSize * 0.3, lineSize: fontSize, color: COLORS.text, owner: lbl };
        const items: Parameters<typeof pushText>[0] = [];
        pushText(items, label, style, env.fonts, false);
        const [text] = breakLines(items, Infinity, env.fonts);
        const left = rtl ? x + width - text.width : x;
        canvas.tag(lbl, undefined, () => canvas.text(text.fragments.map((fragment) => ({ ...fragment, x: left + fragment.x, y: top + line.baseline - style.rise }))));
        line.draw(canvas, top);
      },
    };
  }
  return { id, lines };
}

/** Disc, circle, then square for deeper levels, as browsers draw them. */
function drawBullet(canvas: Canvas, cx: number, cy: number, fontSize: number, depth: number, color: RGB): void {
  const kind = depth % 3;
  const r = fontSize * (kind === 2 ? 0.14 : 0.16);
  if (kind === 0) canvas.circle(cx, cy, r, color, 'fill');
  else if (kind === 1) canvas.circle(cx, cy, r - 0.4, color, 'stroke', 0.8);
  else canvas.fillRect(cx - r, cy - r, r * 2, r * 2, color);
}

function drawCheckbox(canvas: Canvas, cx: number, baseline: number, fontSize: number, checked: boolean): void {
  const side = fontSize * 0.72;
  const left = cx - side / 2;
  const top = baseline - side * 0.95;
  if (checked) {
    canvas.fillRect(left, top, side, side, COLORS.link);
    canvas.polyline([[left + side * 0.22, top + side * 0.52], [left + side * 0.42, top + side * 0.72], [left + side * 0.78, top + side * 0.3]], [1, 1, 1], Math.max(1, fontSize * 0.1));
  } else {
    canvas.strokeRect(left + 0.4, top + 0.4, side - 0.8, side - 0.8, COLORS.muted, 0.8);
  }
}

function expandTabs(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      let out = '';
      for (const char of line) out += char === '\t' ? ' '.repeat(4 - (Array.from(out).length % 4)) : char;
      return out;
    })
    .join('\n');
}

function codeBlock(node: CodeNode, ctx: Ctx, env: LayoutEnv): FlowItem[] {
  const { fontSize } = env.settings;
  const size = fontSize * 0.88;
  const height = size * 1.45;
  const pad = size * 0.8;
  // Code is an inline-level structure type, so a code block is a paragraph of code.
  const elem = ctx.parent.child('P').child('Code');
  const style: RunStyle = { font: { mono: true }, size, rise: 0, lineSize: size, color: COLORS.text, owner: elem };
  const items: Parameters<typeof pushText>[0] = [];
  pushText(items, expandTabs(node.text.replace(/\r\n?/g, '\n').replace(/\n$/, '')), style, env.fonts, true);
  // Code runs left to right, whatever is in it.
  const lines = breakLines(directItems(items, env.fonts, false), ctx.width - pad * 2, env.fonts, true);
  const left = ctx.x;
  const width = ctx.width;
  const background: Frame = {
    draw(canvas, top, bottom) {
      canvas.artifact(() => canvas.fillRect(left, top, width, bottom - top, COLORS.codeBackground));
    },
  };
  const frames = [...ctx.frames, background];
  const boxes = lines.map((line, index): LineBox => {
    const first = index === 0;
    const last = index === lines.length - 1;
    const box = textLine(line, ctx.x + pad, height, baselineIn(height, size, env), keepLine(index, lines.length), frames, first ? pad : 0);
    return { ...box, height: height + (first ? pad : 0) + (last ? pad : 0) };
  });
  return [{ kind: 'gap', size: ctx.paragraphGap }, ...boxes, { kind: 'gap', size: ctx.paragraphGap }];
}

function rule(ctx: Ctx, env: LayoutEnv): FlowItem[] {
  const height = env.settings.fontSize;
  const { x, width } = ctx;
  return [
    { kind: 'gap', size: ctx.paragraphGap },
    {
      kind: 'line',
      height,
      baseline: height / 2,
      keepWithNext: false,
      frames: ctx.frames,
      draw(canvas, top) {
        canvas.artifact(() => canvas.fillRect(x, top + height / 2 - 0.4, width, 0.8, COLORS.rule));
      },
    },
    { kind: 'gap', size: ctx.paragraphGap },
  ];
}

function blockImage(node: ImageNode, ctx: Ctx, env: LayoutEnv): FlowItem[] {
  const image = env.image(node.src);
  if (!image) {
    env.onMissingImage(node.src);
    if (!node.alt) return [];
    const { fontSize } = env.settings;
    return textBlock([{ type: 'text', text: `[${node.alt}]`, marks: ['italic'] }], ctx.parent.child('P'), { size: fontSize }, ctx, env, ctx.paragraphGap, ctx.paragraphGap, false);
  }
  const { width, height } = fitImage(image, { width: ctx.width, height: env.settings.pageHeight }, node);
  const uri = node.link && env.resolveLink(node.link);
  const link = uri ? ctx.parent.child('P').child('Link', { href: uri }) : undefined;
  const elem = (link ?? ctx.parent).child('Figure', node.alt ? { alt: node.alt } : {});
  const x = ctx.x + indentFor(node.align, ctx.width - width);
  return [
    { kind: 'gap', size: ctx.paragraphGap },
    {
      kind: 'line',
      height,
      baseline: height,
      keepWithNext: false,
      frames: ctx.frames,
      draw(canvas, top) {
        canvas.tag(elem, undefined, () => canvas.image(image, x, top, width, height));
        if (link) canvas.link(x, top, width, height, uri!, link);
      },
    },
    { kind: 'gap', size: ctx.paragraphGap },
  ];
}

/** Lines placed at positions, drawn with their frames (quote bars, code backgrounds) behind them. */
export function drawPlaced(canvas: Canvas, placed: Array<{ line: LineBox; top: number; repeat?: boolean }>, origin: number): void {
  const extents = new Map<Frame, { top: number; bottom: number }>();
  for (const { line, top } of placed) {
    for (const frame of line.frames) {
      const extent = extents.get(frame);
      const y = origin + top;
      if (extent) extent.bottom = y + line.height;
      else extents.set(frame, { top: y, bottom: y + line.height });
    }
  }
  for (const [frame, extent] of extents) frame.draw(canvas, extent.top, extent.bottom);
  for (const { line, top, repeat } of placed) {
    // Repeated table headers are drawn again on each page, as artifacts: their content was tagged once.
    if (repeat) canvas.artifact(() => line.draw(canvas, origin + top));
    else line.draw(canvas, origin + top);
  }
}
