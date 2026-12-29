/**
 * Inline content to lines: styled text is cut into boxes (words), glue
 * (spaces) and penalties (places a word may break), then broken greedily to
 * the line width. Words longer than a line are broken between characters.
 */

import type { ImageNode, Inline, Link, Mark, TextStyle } from './ast.js';
import { firstDirection, hasRtl, levels, visualOrder } from './bidi.js';
import type { FontSet, FontStyle, Segment } from './fonts.js';
import type { PdfImage } from './image.js';
import type { Note, Notes } from './notes.js';
import type * as MathModule from './math.js';
import type { Canvas } from './render.js';
import type { Cluster } from './shape.js';
import type { StructElem } from './structure.js';

export type RGB = [number, number, number];

export interface RunStyle {
  font: FontStyle;
  size: number;
  /** Baseline shift (superscript up, subscript down), in points. */
  rise: number;
  /** Size the line height is based on: sub/superscript keep the size of the text around them. */
  lineSize: number;
  color: RGB;
  underline?: boolean;
  strike?: boolean;
  background?: RGB;
  /** Absolute URL the text links to, when it can be opened from a PDF. */
  uri?: string;
  /** The structure element the text belongs to. */
  owner: StructElem;
  /** The footnote this number stands for, which goes to the bottom of its page. */
  note?: Note;
}

export interface MeasuredSegment extends Segment {
  width: number;
  /** The glyphs of shaped text, from left to right. */
  clusters?: Cluster[];
  /** What the text says, where it is drawn with other characters. */
  says?: string;
}

/** An image or formula inside text, sitting on the baseline. */
export interface InlineImage {
  width: number;
  /** Above the baseline, and below it. */
  height: number;
  depth?: number;
  /** Its Figure or Formula element. */
  elem: StructElem;
  draw(canvas: Canvas, x: number, baseline: number): void;
}

interface Box {
  kind: 'box';
  text: string;
  style: RunStyle;
  parts: MeasuredSegment[];
  width: number;
  image?: InlineImage;
  /** Embedding level (UAX #9), when the paragraph has right-to-left text: odd ones run right to left. */
  level?: number;
}

interface Glue {
  kind: 'glue';
  level?: number;
  style: RunStyle;
  parts: MeasuredSegment[];
  width: number;
}

/** A place a word may break; `hyphen` shows a hyphen when it does (soft hyphens). */
interface Penalty {
  kind: 'penalty';
  hyphen?: RunStyle;
  /** Found by the hyphenation patterns, not in the text. */
  found?: boolean;
}

interface Newline {
  kind: 'newline';
}

export type Item = Box | Glue | Penalty | Newline;

/** A piece of a line in one style. */
export interface Fragment {
  x: number;
  width: number;
  style: RunStyle;
  parts: MeasuredSegment[];
  /** The parts are placed from the right edge leftwards. */
  rtl?: boolean;
  image?: InlineImage;
  /** Ends in a space widened to justify the line, and the text goes on in the same style after it. */
  joined?: boolean;
}

export interface Line {
  /** In reading order, which in right-to-left text is not the order from left to right. */
  fragments: Fragment[];
  width: number;
}

export const COLORS = {
  text: [0.1, 0.1, 0.1] as RGB,
  muted: [0.33, 0.33, 0.36] as RGB,
  link: [0.02, 0.33, 0.75] as RGB,
  highlight: [1, 0.93, 0.45] as RGB,
  codeBackground: [0.95, 0.95, 0.96] as RGB,
  rule: [0.8, 0.8, 0.82] as RGB,
};

export interface InlineEnv {
  fonts: FontSet;
  /** Resolves a link to an absolute URL, or undefined when it cannot be opened from a PDF. */
  resolveLink(link: Link): string | undefined;
  /** The loaded image for a src, or undefined when it could not be loaded or read. */
  image(src: string): PdfImage | undefined;
  /** Called for images that could not be drawn (their alt text is written instead). */
  onMissingImage(src: string): void;
  /** How to draw formulas, loaded when the document has some. */
  math?: typeof MathModule;
  /** Footnotes that go to the bottom of the page. */
  notes?: Notes;
  /** The pieces a word may be broken into. */
  hyphenate?: (word: string) => string[];
}

/** Largest size an image may be drawn at: the line width, and the page height. */
export interface ImageLimits {
  width: number;
  height: number;
}

const PT_PER_PX = 0.75;

/** The size to draw an image at: the size the document gives it, or its own, scaled down to fit the limits. */
export function fitImage(image: PdfImage, limits: ImageLimits, node: Pick<ImageNode, 'width' | 'height'> = {}): { width: number; height: number } {
  const ratio = image.height / image.width;
  let width: number | undefined;
  if (typeof node.width === 'number') width = node.width * PT_PER_PX;
  else if (node.width && Number.isFinite(limits.width)) width = (limits.width * parseFloat(node.width)) / 100;
  let height = node.height ? node.height * PT_PER_PX : undefined;
  if (!(width! > 0)) width = undefined;
  if (!(height! > 0)) height = undefined;
  width ??= height !== undefined ? height / ratio : image.width;
  height ??= width * ratio;
  const scale = Math.min(1, limits.width / width, limits.height / height);
  return { width: width * scale, height: height * scale };
}

export interface BaseStyle {
  size: number;
  color: RGB;
  bold?: boolean;
  italic?: boolean;
  owner: StructElem;
  /** Long words are not hyphenated here (headings). */
  whole?: boolean;
  /** The paragraph runs right to left. Left out: as its first letter does. */
  rtl?: boolean;
}

function measure(fonts: FontSet, text: string, style: RunStyle, rtl = false, before = '', after = ''): MeasuredSegment[] {
  return fonts.shape(text, style.font, rtl, before, after).map(({ units, ...segment }) => ({ ...segment, width: (units * style.size) / 1000 }));
}

/**
 * Items of a paragraph with right-to-left text get the level their text runs at, and are cut where it changes; letters
 * that join across a change of style, such as one bold letter in an Arabic word, are shaped together.
 */
export function directItems(items: Item[], fonts: FontSet, rtl?: boolean): Item[] {
  const joins = (item: Item | undefined): item is Box => item?.kind === 'box' && !item.image && item.parts.some((part) => part.script);
  const text = items.map((item) => (item.kind === 'box' ? item.text : '')).join('');
  if (!rtl && !hasRtl(text)) return joinStyles(items, joins, fonts);
  const base = rtl ?? firstDirection(text) === 'rtl';
  const out: Item[] = [];
  for (let start = 0; start < items.length; start += 1) {
    let end = start;
    while (end < items.length && items[end].kind !== 'newline') end += 1;
    const line = items.slice(start, end);
    // An image takes part as one neutral character.
    const chars = line.map((item) => (item.kind === 'box' ? (item.image ? ['\ufffc'] : Array.from(item.text)) : item.kind === 'glue' ? [' '] : []));
    const all = levels(chars.flat(), base);
    let at = 0;
    line.forEach((item, index) => {
      const own = all.slice(at, (at += chars[index].length));
      if (item.kind === 'glue' || (item.kind === 'box' && item.image)) out.push({ ...item, level: own[0] });
      else if (item.kind !== 'box') out.push(item);
      else {
        for (let from = 0, to = 0; from < own.length; from = to) {
          while (to < own.length && own[to] === own[from]) to += 1;
          out.push(makeBox(chars[index].slice(from, to).join(''), item.style, fonts, own[from]));
        }
      }
    });
    if (end < items.length) out.push(items[end]);
    start = end;
  }
  return joinStyles(out, joins, fonts);
}

function joinStyles(items: Item[], joins: (item: Item | undefined) => item is Box, fonts: FontSet): Item[] {
  return items.map((item, index) => {
    if (!joins(item)) return item;
    const [before, after] = [items[index - 1], items[index + 1]];
    const near = (other: Item | undefined): other is Box => joins(other) && other.level === item.level;
    return near(before) || near(after) ? makeBox(item.text, item.style, fonts, item.level, near(before) ? before.text : '', near(after) ? after.text : '') : item;
  });
}

function makeBox(text: string, style: RunStyle, fonts: FontSet, level?: number, before = '', after = ''): Box {
  const parts = measure(fonts, text, style, !!level && level % 2 === 1, before, after);
  return { kind: 'box', text, style, parts, width: sum(parts), ...(level === undefined ? {} : { level }) };
}

const sum = (parts: MeasuredSegment[]) => parts.reduce((total, part) => total + part.width, 0);

const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u{20000}-\u{3ffff}]/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;
/** Characters a line may not start with (closing punctuation, small kana), and ones it may not end with (opening brackets). */
const NO_LINE_START = /[\u3001\u3002\uff0c\uff0e\uff1a\uff1b\uff01\uff1f\uff09\u300d\u300f\u3011\u3009\u300b\u3015\u3017\u3019\u301b\uff5d\uff3d\u301f\u30fc\u30fb\u309d\u309e\u30fd\u30fe\u3005\u3041\u3043\u3045\u3047\u3049\u3063\u3083\u3085\u3087\u308e\u30a1\u30a3\u30a5\u30a7\u30a9\u30c3\u30e3\u30e5\u30e7\u30ee\u30f5\u30f6.,!?:;)\]}%\u00bb\u201d\u2019]/;
const NO_LINE_END = /[\uff08\u300c\u300e\u3010\u3008\u300a\u3014\u3016\u3018\u301a\uff5b\uff3b\u301d([{\u00ab\u201c\u2018]/;

/** Scripts written without spaces between words. */
const UNSPACED = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff]/;
/** Tibetan ends syllables, where a line may break, with a mark. */
const TIBETAN = /[\u0f0b\u0f0d]+(?=[^\u0f0b\u0f0d])/g;

interface Segmenter {
  segment(text: string): Iterable<{ segment: string }>;
}
type SegmenterClass = new (locale: undefined, options: { granularity: 'word' | 'grapheme' }) => Segmenter;
const segmenters = new Map<string, Segmenter | undefined>();

/** Text in words or in letters with their marks, as the browser or Node tells them apart. */
function cut(text: string, granularity: 'word' | 'grapheme'): string[] {
  if (!segmenters.has(granularity)) {
    const { Segmenter: Native } = Intl as unknown as { Segmenter?: SegmenterClass };
    segmenters.set(granularity, Native && new Native(undefined, { granularity }));
  }
  const segmenter = segmenters.get(granularity);
  if (segmenter) return Array.from(segmenter.segment(text), (part) => part.segment);
  return granularity === 'word' ? [text] : (text.match(/\P{M}\p{M}*|\p{M}+/gu) ?? []);
}

/** The pieces of a word a line may break between: Thai, Lao, Burmese, Khmer and Tibetan put no spaces between words. */
function wordPieces(word: string): string[] {
  if (/[\u0f00-\u0fff]/.test(word)) return word.replace(TIBETAN, '$&\n').split('\n');
  if (!UNSPACED.test(word)) return [word];
  const out: string[] = [];
  for (const piece of cut(word, 'word')) {
    const last = out[out.length - 1];
    // Not before closing punctuation or the Thai and Khmer repeat marks, and not after an opening bracket.
    if (last !== undefined && (NO_LINE_START.test(piece[0]) || /[\u0e46\u0eaf\u17d7]/.test(piece[0]) || /^[^\p{L}\p{N}]/u.test(piece) || NO_LINE_END.test(last.slice(-1)))) out[out.length - 1] += piece;
    else out.push(piece);
  }
  return out;
}

/** `#rrggbb` as PDF colour values. */
export function rgb(hex: string | undefined): RGB | undefined {
  const match = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex ?? '');
  return match ? (match.slice(1).map((part) => parseInt(part, 16) / 255) as RGB) : undefined;
}

function styleFor(marks: Mark[] | undefined, base: BaseStyle, owner: StructElem, uri: string | undefined, link: boolean, own?: TextStyle, fonts?: FontSet): RunStyle {
  const has = (mark: Mark) => marks?.includes(mark) ?? false;
  const code = has('code');
  const script = has('superscript') ? 1 : has('subscript') ? -1 : 0;
  const full = own?.size && own.size > 0 ? own.size : base.size * (code ? 0.9 : 1);
  const size = full * (script ? 0.72 : 1);
  const family = own?.font && !code ? fonts?.familyFor(own.font) : undefined;
  const style: RunStyle = {
    font: { bold: base.bold || has('bold'), italic: base.italic || has('italic'), mono: code, ...(family ? { family } : {}) },
    size,
    rise: script > 0 ? full * 0.34 : script < 0 ? -full * 0.18 : 0,
    lineSize: own?.size && own.size > 0 ? full : base.size,
    color: rgb(own?.color) ?? (link ? COLORS.link : base.color),
    owner,
  };
  if (has('underline') || link) style.underline = true;
  if (has('strike')) style.strike = true;
  const background = rgb(own?.background);
  if (background) style.background = background;
  else if (has('highlight')) style.background = COLORS.highlight;
  else if (code) style.background = COLORS.codeBackground;
  if (uri) style.uri = uri;
  return style;
}

const sameLink = (a?: Link, b?: Link) => a?.href === b?.href && a?.title === b?.title;

/** Inline content as items. Runs of whitespace collapse to one space, as in HTML. */
export function inlineItems(inlines: Inline[], base: BaseStyle, env: InlineEnv, limits: ImageLimits = { width: Infinity, height: Infinity }): Item[] {
  const items: Item[] = [];
  let link: { value: Link; elem: StructElem; uri?: string } | undefined;
  let code: { parent: StructElem; elem: StructElem } | undefined;

  let formula: number | undefined;
  for (const node of inlines) {
    if (node.type === 'text' && node.formula && env.math) {
      // All text of a formula that was drawn is in the drawing.
      if (node.formula.key === formula) continue;
      const style = styleFor(node.marks?.includes('bold') ? ['bold'] : undefined, base, base.owner, undefined, false, node.style, env.fonts);
      const elem = base.owner.child('Formula', { alt: env.math.describeFormula(node.formula.mathml) });
      const pieces = env.math.layoutFormula(node.formula.mathml, env.fonts, { size: style.size, color: style.color, bold: style.font.bold, owner: elem }, limits.width);
      if (pieces) {
        formula = node.formula.key;
        pieces.forEach(({ width, height, depth, draw }, index) => {
          if (index) items.push({ kind: 'penalty' });
          items.push({ kind: 'box', text: '', style: { ...style, owner: elem }, parts: [], width, image: { width, height, depth, elem, draw } });
        });
        continue;
      }
    } else formula = undefined;
    if (node.type === 'break') {
      items.push({ kind: 'newline' });
      continue;
    }
    if (node.type === 'image') {
      const image = env.image(node.src);
      if (image) {
        const size = fitImage(image, limits, node);
        const uri = node.link && env.resolveLink(node.link);
        const owner = uri ? base.owner.child('Link', { href: uri }) : base.owner;
        const style = styleFor(undefined, base, owner, uri, false);
        const elem = owner.child('Figure', node.alt ? { alt: node.alt } : {});
        // An image may start or end a line, even with no space next to it.
        if (items[items.length - 1]?.kind === 'box') items.push({ kind: 'penalty' });
        items.push({ kind: 'box', text: '', style, parts: [], width: size.width, image: { width: size.width, height: size.height, elem, draw: (canvas, x, baseline) => canvas.image(image, x, baseline - size.height, size.width, size.height) } });
        items.push({ kind: 'penalty' });
        continue;
      }
      env.onMissingImage(node.src);
      if (node.alt) pushText(items, `[${node.alt}]`, styleFor(['italic'], base, base.owner, undefined, false), env.fonts, false);
      continue;
    }
    if (node.link && !sameLink(link?.value, node.link)) {
      const uri = env.resolveLink(node.link);
      link = { value: node.link, uri, elem: base.owner.child('Link', uri ? { href: uri } : {}) };
    } else if (!node.link) link = undefined;
    const parent = link?.elem ?? base.owner;
    let owner = parent;
    if (node.marks?.includes('code')) {
      if (code?.parent !== parent) code = { parent, elem: parent.child('Code') };
      owner = code.elem;
    } else code = undefined;
    const style = styleFor(node.marks, base, owner, link?.uri, !!link, node.style, env.fonts);
    const note = env.notes?.take(node.link, base.owner);
    if (note) style.note = note;
    pushText(items, node.text, style, env.fonts, false, base.whole || node.marks?.includes('code') ? undefined : env.hyphenate);
  }
  return directItems(items, env.fonts, base.rtl);
}

/**
 * Text as items. `preserve` keeps every space and line break (code blocks);
 * otherwise whitespace collapses.
 */
export function pushText(items: Item[], text: string, style: RunStyle, fonts: FontSet, preserve: boolean, hyphenate?: (word: string) => string[]): void {
  const source = preserve ? text : text.replace(/[ \t\n\r\f]+/g, ' ');
  let word = '';
  const flush = () => {
    if (!word) return;
    wordPieces(word).forEach((piece, index) => {
      if (index) items.push({ kind: 'penalty' });
      (hyphenate?.(piece) ?? [piece]).forEach((part, at) => {
        if (at) items.push({ kind: 'penalty', hyphen: style, found: true });
        items.push(makeBox(part, style, fonts));
      });
    });
    word = '';
  };
  const chars = Array.from(source);
  chars.forEach((char, index) => {
    if (char === '\n') {
      flush();
      items.push({ kind: 'newline' });
    } else if (char === ' ') {
      flush();
      // Collapse with a space already there (across styles too).
      const last = items[items.length - 1];
      if (!preserve && last?.kind === 'glue') return;
      const parts = measure(fonts, ' ', style);
      items.push({ kind: 'glue', style, parts, width: sum(parts) });
    } else if (char === '\u00ad') {
      flush();
      items.push({ kind: 'penalty', hyphen: style });
    } else if (char === '\u200b') {
      flush();
      items.push({ kind: 'penalty' });
    } else if (CJK.test(char)) {
      flush();
      const last = items[items.length - 1];
      if (NO_LINE_START.test(char)) {
        // No break just before closing punctuation.
        if (last?.kind === 'penalty' && !last.hyphen) items.pop();
      } else if (last?.kind === 'box' && !NO_LINE_END.test(last.text.slice(-1))) {
        items.push({ kind: 'penalty' });
      }
      word = char;
      flush();
      if (!NO_LINE_END.test(char)) items.push({ kind: 'penalty' });
    } else {
      // Latin punctuation right after CJK text stays on its line too.
      if (!word && NO_LINE_START.test(char)) {
        const last = items[items.length - 1];
        if (last?.kind === 'penalty' && !last.hyphen) items.pop();
      }
      word += char;
      // A hyphen or dash between letters may end a line ("well-|known").
      if ('-\u2013\u2014'.includes(char) && WORD_CHAR.test(chars[index - 1] ?? '') && WORD_CHAR.test(chars[index + 1] ?? '')) {
        flush();
        items.push({ kind: 'penalty' });
      }
    }
  });
  flush();
}

/** Split a box so that its start fits `room`; at least one character goes first. */
function splitBox(box: Box, room: number, fonts: FontSet): [Box, Box | undefined] {
  // Letters that join or combine are measured together, and never cut from their marks.
  if (box.parts.some((part) => part.script)) {
    const letters = cut(box.text, 'grapheme');
    const start = (count: number) => makeBox(letters.slice(0, count).join(''), box.style, fonts, box.level, '', letters.slice(count).join(''));
    let low = 1;
    let high = Math.min(letters.length, 400);
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (start(middle).width <= room) low = middle;
      else high = middle - 1;
    }
    if (low >= letters.length) return [box, undefined];
    return [start(low), makeBox(letters.slice(low).join(''), box.style, fonts, box.level, letters.slice(0, low).join(''))];
  }
  const chars = Array.from(box.text);
  let width = 0;
  let count = 0;
  for (const char of chars) {
    const charWidth = sum(measure(fonts, char, box.style));
    if (count > 0 && width + charWidth > room) break;
    width += charWidth;
    count += 1;
  }
  if (count >= chars.length) return [box, undefined];
  const make = (text: string) => makeBox(text, box.style, fonts, box.level);
  return [make(chars.slice(0, count).join('')), make(chars.slice(count).join(''))];
}

const EPSILON = 0.01;

/**
 * Break items into lines of at most `maxWidth`, which may differ from line to line. In `preserve` mode spaces at
 * the start of a line are kept (code indentation), except after a wrap.
 * `justify` widens the spaces of every line that was wrapped until it is full.
 * `rtl` says that the paragraph runs right to left. `firstLine` is what the first line is shorter (or, with a hanging
 * indent, longer) by.
 */
export function breakLines(source: Item[], maxWidth: number | ((line: number) => number), fonts: FontSet, preserve = false, justify = false, rtl = false, firstLine = 0): Line[] {
  const items = source.slice();
  const lines: Line[] = [];
  let line: Array<{ item: Item; index: number }> = [];
  let width = 0;
  let breakAt = -1;
  let afterNewline = true;
  /** Lines in a row that end in a hyphen the text does not have. */
  let hyphens = 0;
  const lineWidth = () => (typeof maxWidth === 'number' ? maxWidth : maxWidth(lines.length)) - (lines.length ? 0 : firstLine);
  const hyphenWidths = new Map<RunStyle, number>();
  const hyphenWidth = (style: RunStyle) => {
    if (!hyphenWidths.has(style)) hyphenWidths.set(style, makeBox('-', style, fonts).width);
    return hyphenWidths.get(style)!;
  };

  const emit = (entries: Array<{ item: Item; index: number }>, wrapped: boolean, at?: Penalty) => {
    const hyphen = at?.hyphen;
    hyphens = at?.found ? hyphens + 1 : 0;
    const kept = entries.map((entry) => entry.item).filter((item): item is Box | Glue => item.kind === 'box' || item.kind === 'glue');
    while (kept.length && kept[kept.length - 1].kind === 'glue') kept.pop();
    if (hyphen) {
      const box = makeBox('-', hyphen, fonts, rtl ? 1 : undefined);
      // A soft hyphen for whoever copies or listens to the text: the word goes on.
      kept.push({ ...box, parts: box.parts.map((part) => ({ ...part, says: '\u00ad' })) });
    }
    const spaces = justify && wrapped ? kept.filter((item) => item.kind === 'glue').length : 0;
    const spare = lineWidth() - kept.reduce((total, item) => total + item.width, 0);
    const stretch = spaces && spare > 0 ? spare / spaces : 0;
    lines.push(rtl || kept.some((item) => item.level) ? toMixedLine(kept, stretch) : toLine(kept, stretch));
  };

  let index = 0;
  while (index < items.length) {
    const item = items[index];
    if (item.kind === 'newline') {
      emit(line, false);
      line = [];
      width = 0;
      breakAt = -1;
      afterNewline = true;
      index += 1;
      continue;
    }
    if (item.kind === 'glue') {
      if (line.length === 0 && !(preserve && afterNewline)) {
        index += 1;
        continue;
      }
      line.push({ item, index });
      breakAt = line.length - 1;
      width += item.width;
      index += 1;
      continue;
    }
    if (item.kind === 'penalty') {
      if (line.length) {
        line.push({ item, index });
        // The hyphen must fit too, and no more than two lines in a row get one.
        if (!item.hyphen || (width + hyphenWidth(item.hyphen) <= lineWidth() + EPSILON && !(item.found && hyphens >= 2))) breakAt = line.length - 1;
      }
      index += 1;
      continue;
    }
    if (width + item.width <= lineWidth() + EPSILON) {
      line.push({ item, index });
      width += item.width;
      index += 1;
      continue;
    }
    if (breakAt >= 0) {
      const at = line[breakAt];
      emit(line.slice(0, breakAt), true, at.item.kind === 'penalty' ? at.item : undefined);
      index = at.index + 1;
      line = [];
      width = 0;
      breakAt = -1;
      afterNewline = false;
      continue;
    }
    // An image is never cut: it starts the next line.
    if (item.image) {
      // One wider than the line itself stands on its own.
      if (!line.length) index += 1;
      emit(line.length ? line : [{ item, index: index - 1 }], true);
      line = [];
      width = 0;
      breakAt = -1;
      afterNewline = false;
      continue;
    }
    // No place to break: cut the word between characters.
    const [first, rest] = splitBox(item, lineWidth() - width, fonts);
    if (line.length && width + first.width > lineWidth() + EPSILON) {
      emit(line, true);
    } else {
      emit([...line, { item: first, index }], true);
      if (rest) items[index] = rest;
      else index += 1;
    }
    line = [];
    width = 0;
    breakAt = -1;
    afterNewline = false;
  }
  // A line break at the very end adds no line, as in HTML.
  if (line.length || lines.length === 0) emit(line, false);
  return lines;
}

const sameStyle = (a: RunStyle, b: RunStyle) => a === b;

function toLine(items: Array<Box | Glue>, stretch = 0): Line {
  const fragments: Fragment[] = [];
  let x = 0;
  // After a widened space the text starts at a place of its own.
  let widened = false;
  for (const item of items) {
    const last = fragments[fragments.length - 1];
    const image = item.kind === 'box' ? item.image : undefined;
    if (widened && last && !image && sameStyle(last.style, item.style)) last.joined = true;
    if (image) {
      fragments.push({ x, width: item.width, style: item.style, parts: [], image });
    } else if (last && !last.image && !widened && sameStyle(last.style, item.style)) {
      last.parts = mergeParts(last.parts, item.parts);
      last.width += item.width;
    } else {
      fragments.push({ x, width: item.width, style: item.style, parts: item.parts.slice() });
    }
    x += item.width;
    widened = stretch > 0 && item.kind === 'glue';
    if (widened) {
      fragments[fragments.length - 1].width += stretch;
      x += stretch;
    }
  }
  return { fragments, width: x };
}

/** A line with right-to-left text: placed in the order it is seen in, and kept in the order it is read in. */
function toMixedLine(items: Array<Box | Glue>, stretch: number): Line {
  const widths = items.map((item) => item.width + (item.kind === 'glue' ? stretch : 0));
  const lefts: number[] = [];
  let x = 0;
  for (const index of visualOrder(items.map((item) => item.level ?? 0))) {
    lefts[index] = x;
    x += widths[index];
  }
  const fragments: Fragment[] = [];
  let widened = false;
  items.forEach((item, index) => {
    const rtl = (item.level ?? 0) % 2 === 1;
    const image = item.kind === 'box' ? item.image : undefined;
    const last = fragments[fragments.length - 1];
    const left = lefts[index];
    const width = widths[index];
    const adjacent = !!last && Math.abs(rtl ? left + width - last.x : last.x + last.width - left) < EPSILON;
    const goesOn = !!last && !image && !last.image && sameStyle(last.style, item.style) && !!last.rtl === rtl && adjacent;
    if (goesOn && widened) last.joined = true;
    if (goesOn && !widened) {
      last.parts = rtl ? [...last.parts, ...item.parts] : mergeParts(last.parts, item.parts);
      last.width += width;
      if (rtl) last.x = left;
    } else fragments.push({ x: left, width, style: item.style, parts: image ? [] : item.parts.slice(), ...(image ? { image } : {}), ...(rtl ? { rtl } : {}) });
    widened = stretch > 0 && item.kind === 'glue';
  });
  return { fragments, width: x };
}

function mergeParts(a: MeasuredSegment[], b: MeasuredSegment[]): MeasuredSegment[] {
  const out = a.slice();
  for (const part of b) {
    const last = out[out.length - 1];
    if (last && last.face === part.face && !last.clusters && !part.clusters && !last.says && !part.says) out[out.length - 1] = { face: last.face, text: last.text + part.text, width: last.width + part.width };
    else out.push(part);
  }
  return out;
}
