/**
 * Inline content to lines: styled text is cut into boxes (words), glue
 * (spaces) and penalties (places a word may break), then broken greedily to
 * the line width. Words longer than a line are broken between characters.
 */

import type { Inline, Link, Mark } from './ast.js';
import type { FontSet, FontStyle, Segment } from './fonts.js';
import type { PdfImage } from './image.js';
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
}

export interface MeasuredSegment extends Segment {
  width: number;
}

/** An image inside text, sitting on the baseline. */
export interface InlineImage {
  image: PdfImage;
  width: number;
  height: number;
  /** Its Figure element. */
  elem: StructElem;
}

interface Box {
  kind: 'box';
  text: string;
  style: RunStyle;
  parts: MeasuredSegment[];
  width: number;
  image?: InlineImage;
}

interface Glue {
  kind: 'glue';
  style: RunStyle;
  parts: MeasuredSegment[];
  width: number;
}

/** A place a word may break; `hyphen` shows a hyphen when it does (soft hyphens). */
interface Penalty {
  kind: 'penalty';
  hyphen?: RunStyle;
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
  image?: InlineImage;
}

export interface Line {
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
}

/** Largest size an image may be drawn at: the line width, and the page height. */
export interface ImageLimits {
  width: number;
  height: number;
}

/** Image size scaled down (never up) to fit the limits. */
export function fitImage(image: PdfImage, limits: ImageLimits): { width: number; height: number } {
  const scale = Math.min(1, limits.width / image.width, limits.height / image.height);
  return { width: image.width * scale, height: image.height * scale };
}

export interface BaseStyle {
  size: number;
  color: RGB;
  bold?: boolean;
  italic?: boolean;
  owner: StructElem;
}

function measure(fonts: FontSet, text: string, style: RunStyle): MeasuredSegment[] {
  return fonts.segments(text, style.font).map((segment) => ({ ...segment, width: (segment.face.width(segment.text) * style.size) / 1000 }));
}

const sum = (parts: MeasuredSegment[]) => parts.reduce((total, part) => total + part.width, 0);

const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef\u{20000}-\u{3ffff}]/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;
/** Characters a line may not start with (closing punctuation, small kana), and ones it may not end with (opening brackets). */
const NO_LINE_START = /[\u3001\u3002\uff0c\uff0e\uff1a\uff1b\uff01\uff1f\uff09\u300d\u300f\u3011\u3009\u300b\u3015\u3017\u3019\u301b\uff5d\uff3d\u301f\u30fc\u30fb\u309d\u309e\u30fd\u30fe\u3005\u3041\u3043\u3045\u3047\u3049\u3063\u3083\u3085\u3087\u308e\u30a1\u30a3\u30a5\u30a7\u30a9\u30c3\u30e3\u30e5\u30e7\u30ee\u30f5\u30f6.,!?:;)\]}%\u00bb\u201d\u2019]/;
const NO_LINE_END = /[\uff08\u300c\u300e\u3010\u3008\u300a\u3014\u3016\u3018\u301a\uff5b\uff3b\u301d([{\u00ab\u201c\u2018]/;

function styleFor(marks: Mark[] | undefined, base: BaseStyle, owner: StructElem, uri: string | undefined, link: boolean): RunStyle {
  const has = (mark: Mark) => marks?.includes(mark) ?? false;
  const code = has('code');
  const script = has('superscript') ? 1 : has('subscript') ? -1 : 0;
  const size = base.size * (code ? 0.9 : 1) * (script ? 0.72 : 1);
  const style: RunStyle = {
    font: { bold: base.bold || has('bold'), italic: base.italic || has('italic'), mono: code },
    size,
    rise: script > 0 ? base.size * 0.34 : script < 0 ? -base.size * 0.18 : 0,
    lineSize: base.size,
    color: link ? COLORS.link : base.color,
    owner,
  };
  if (has('underline') || link) style.underline = true;
  if (has('strike')) style.strike = true;
  if (has('highlight')) style.background = COLORS.highlight;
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

  for (const node of inlines) {
    if (node.type === 'break') {
      items.push({ kind: 'newline' });
      continue;
    }
    if (node.type === 'image') {
      const image = env.image(node.src);
      if (image) {
        const size = fitImage(image, limits);
        const style = styleFor(undefined, base, base.owner, undefined, false);
        const elem = base.owner.child('Figure', node.alt ? { alt: node.alt } : {});
        // An image may start or end a line, even with no space next to it.
        if (items[items.length - 1]?.kind === 'box') items.push({ kind: 'penalty' });
        items.push({ kind: 'box', text: '', style, parts: [], width: size.width, image: { image, width: size.width, height: size.height, elem } });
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
    pushText(items, node.text, styleFor(node.marks, base, owner, link?.uri, !!link), env.fonts, false);
  }
  return items;
}

/**
 * Text as items. `preserve` keeps every space and line break (code blocks);
 * otherwise whitespace collapses.
 */
export function pushText(items: Item[], text: string, style: RunStyle, fonts: FontSet, preserve: boolean): void {
  const source = preserve ? text : text.replace(/[ \t\n\r\f]+/g, ' ');
  let word = '';
  const flush = () => {
    if (!word) return;
    const parts = measure(fonts, word, style);
    items.push({ kind: 'box', text: word, style, parts, width: sum(parts) });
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
  const make = (text: string): Box => {
    const parts = measure(fonts, text, box.style);
    return { kind: 'box', text, style: box.style, parts, width: sum(parts) };
  };
  return [make(chars.slice(0, count).join('')), make(chars.slice(count).join(''))];
}

const EPSILON = 0.01;

/**
 * Break items into lines of at most `maxWidth`. In `preserve` mode spaces at
 * the start of a line are kept (code indentation), except after a wrap.
 */
export function breakLines(source: Item[], maxWidth: number, fonts: FontSet, preserve = false): Line[] {
  const items = source.slice();
  const lines: Line[] = [];
  let line: Array<{ item: Item; index: number }> = [];
  let width = 0;
  let breakAt = -1;
  let afterNewline = true;

  const emit = (entries: Array<{ item: Item; index: number }>, hyphen?: RunStyle) => {
    const kept = entries.map((entry) => entry.item).filter((item): item is Box | Glue => item.kind === 'box' || item.kind === 'glue');
    while (kept.length && kept[kept.length - 1].kind === 'glue') kept.pop();
    if (hyphen) {
      const parts = measure(fonts, '-', hyphen);
      kept.push({ kind: 'box', text: '-', style: hyphen, parts, width: sum(parts) });
    }
    lines.push(toLine(kept));
  };

  let index = 0;
  while (index < items.length) {
    const item = items[index];
    if (item.kind === 'newline') {
      emit(line);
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
        breakAt = line.length - 1;
      }
      index += 1;
      continue;
    }
    if (width + item.width <= maxWidth + EPSILON) {
      line.push({ item, index });
      width += item.width;
      index += 1;
      continue;
    }
    if (breakAt >= 0) {
      const at = line[breakAt];
      emit(line.slice(0, breakAt), at.item.kind === 'penalty' ? at.item.hyphen : undefined);
      index = at.index + 1;
      line = [];
      width = 0;
      breakAt = -1;
      afterNewline = false;
      continue;
    }
    // An image is never cut: it starts the next line.
    if (item.image) {
      emit(line);
      line = [];
      width = 0;
      breakAt = -1;
      afterNewline = false;
      continue;
    }
    // No place to break: cut the word between characters.
    const [first, rest] = splitBox(item, maxWidth - width, fonts);
    if (line.length && width + first.width > maxWidth + EPSILON) {
      emit(line);
    } else {
      emit([...line, { item: first, index }]);
      if (rest) items[index] = rest;
      else index += 1;
    }
    line = [];
    width = 0;
    breakAt = -1;
    afterNewline = false;
  }
  // A line break at the very end adds no line, as in HTML.
  if (line.length || lines.length === 0) emit(line);
  return lines;
}

const sameStyle = (a: RunStyle, b: RunStyle) => a === b;

function toLine(items: Array<Box | Glue>): Line {
  const fragments: Fragment[] = [];
  let x = 0;
  for (const item of items) {
    const last = fragments[fragments.length - 1];
    const image = item.kind === 'box' ? item.image : undefined;
    if (image) {
      fragments.push({ x, width: item.width, style: item.style, parts: [], image });
    } else if (last && !last.image && sameStyle(last.style, item.style)) {
      last.parts = mergeParts(last.parts, item.parts);
      last.width += item.width;
    } else {
      fragments.push({ x, width: item.width, style: item.style, parts: item.parts.slice() });
    }
    x += item.width;
  }
  return { fragments, width: x };
}

function mergeParts(a: MeasuredSegment[], b: MeasuredSegment[]): MeasuredSegment[] {
  const out = a.slice();
  for (const part of b) {
    const last = out[out.length - 1];
    if (last && last.face === part.face) out[out.length - 1] = { face: last.face, text: last.text + part.text, width: last.width + part.width };
    else out.push(part);
  }
  return out;
}
