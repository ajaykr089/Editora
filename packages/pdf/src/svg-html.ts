/**
 * HTML inside a drawing (`foreignObject`), as chart and diagram tools use it for their labels: blocks and lines of text
 * with their fonts, colours, borders, margins and alignment, lists, tables, flex boxes and grids, floats and boxes with a
 * place of their own, pictures, the first picture of films, drawings, and form fields as they look on the page.
 */

import { firstDirection } from './bidi.js';
import type { FontSet } from './fonts.js';
import type { PdfImage } from './image.js';
import type { Canvas } from './render.js';
import { num } from './serialize.js';
import type { StructElem } from './structure.js';
import { areasOf, AUTO, MOST_SPANS, placed, sized, tracksOf, type Track } from './svg-grid.js';
import { clamp, cm, ellipse, length, numbers, viewport, write, type Style } from './svg-parse.js';
import { breakLines, directItems, pushText, type InlineImage, type Item, type RGB, type RunStyle } from './text.js';
import { isElement, textOf, type XmlElement } from './xml.js';

interface Styled {
  style: Style;
  path: XmlElement[];
}
export interface HtmlHost<State extends Styled> {
  fonts: FontSet;
  owner: StructElem;
  images: Map<string, PdfImage>;
  enter(element: XmlElement, parent: State, defaults?: Style): State;
  size(style: Style): number;
  font(style: Style): RunStyle['font'];
  color(value: string, current: string): [RGB, number] | undefined;
  upright(canvas: Canvas, draw: () => void): void;
  /** Draws an `svg` element among the HTML. */
  nested(canvas: Canvas, element: XmlElement, state: State, x: number, y: number, width: number, height: number): void;
}

const bold = { 'font-weight': 'bold' };
const italic = { 'font-style': 'italic' };
const mono = { 'font-family': 'monospace' };
const line = { 'text-decoration': 'underline' };
const struck = { 'text-decoration': 'line-through' };
const indented = { margin: '1em 0', padding: '0 0 0 40px' };
/** Fields have a font of their own, whatever the text around them is in. */
const field: Style = {
  display: 'inline-block', 'font-family': 'Arial', 'font-size': '13.333px', 'font-weight': 'normal', 'font-style': 'normal', 'text-align': 'start', 'text-decoration': 'none', 'line-height': 'normal', color: '#000',
  background: '#fff', border: '1px solid #767676', 'border-radius': '2px', padding: '2px 3px', 'white-space': 'pre',
};
const button: Style = { ...field, 'text-align': 'center', background: '#efefef', 'border-radius': '3px', padding: '2px 7px', 'white-space': 'normal' };
/** What browsers give these elements. */
const DEFAULTS: Record<string, Style> = {
  p: { margin: '1em 0' }, h1: { margin: '.67em 0', 'font-size': '2em', ...bold }, h2: { margin: '.83em 0', 'font-size': '1.5em', ...bold }, h3: { margin: '1em 0', 'font-size': '1.17em', ...bold },
  h4: { margin: '1.33em 0', ...bold }, h5: { margin: '1.67em 0', 'font-size': '.83em', ...bold }, h6: { margin: '2.33em 0', 'font-size': '.67em', ...bold },
  ul: indented, ol: indented, dl: { margin: '1em 0' }, dd: { margin: '0 0 0 40px' }, pre: { margin: '1em 0', 'white-space': 'pre', ...mono }, blockquote: { margin: '1em 40px' }, figure: { margin: '1em 40px' },
  hr: { margin: '.5em 0', border: '1px solid #9a9a9a', height: '0' }, address: italic, center: { 'text-align': 'center' },
  fieldset: { margin: '0 2px', border: '2px solid #c0c0c0', padding: '.35em .75em .625em' }, legend: { padding: '0 2px', display: 'table' },
  b: bold, strong: bold, i: italic, em: italic, cite: italic, dfn: italic, var: italic, code: mono, kbd: mono, samp: mono, tt: mono, small: { 'font-size': '.83em' }, big: { 'font-size': '1.2em' },
  u: line, ins: line, s: struck, del: struck, strike: struck, mark: { background: '#ff0', color: '#000' }, nobr: { 'white-space': 'nowrap' },
  sub: { 'font-size': '.83em', 'vertical-align': 'sub' }, sup: { 'font-size': '.83em', 'vertical-align': 'super' },
  table: { display: 'table', 'text-align': 'start', 'white-space': 'normal' }, caption: { 'text-align': 'center' }, th: { padding: '1px', 'text-align': 'center', ...bold }, td: { padding: '1px' },
  summary: { padding: '0 0 0 1.05em' }, audio: { background: '#f1f3f4', 'border-radius': '27px' }, video: { background: '#000' },
  button, input: field, select: { ...field, padding: '2px 22px 2px 6px', 'border-radius': '3px' }, textarea: { ...field, ...mono, padding: '2px', 'white-space': 'pre-wrap' },
};
const words = (list: string) => new Set(list.split(' '));
const BLOCKS = words('div li section body html p h1 h2 h3 h4 h5 h6 ul ol dl dt dd pre center blockquote figure figcaption address article aside header footer main nav hr form fieldset legend table details summary search hgroup menu');
const FIELDS = words('button input select textarea progress meter img video audio canvas svg');
/** What is never seen. */
const HIDDEN = words('style script template noscript source track param datalist link meta head title');
const INLINE = words('span br wbr a abbr label font b strong i em cite dfn var code kbd samp tt small big u ins s del strike mark nobr sub sup q time bdi bdo output data picture');
const PARTS = words('caption colgroup col thead tbody tfoot tr td th option optgroup');
/** Checked boxes and full bars. */
const ACCENT: RGB = [0, 0.459, 1];
const GREY: RGB = [0.463, 0.463, 0.463];

/** Whether all of it can be drawn here. */
export const isPlainHtml = (element: XmlElement): boolean =>
  element.children.filter(isElement).every((child) => HIDDEN.has(child.tag) || /^(?:svg|video|audio|canvas)$/.test(child.tag) || ([BLOCKS, INLINE, FIELDS, PARTS].some((set) => set.has(child.tag)) && isPlainHtml(child)));

/** The pictures it shows. */
export const picturesIn = (element: XmlElement): string[] =>
  element.children.filter(isElement).flatMap((child) => {
    if (child.tag === 'video') return child.attrs.poster ? [child.attrs.poster] : [];
    if (child.tag === 'svg') return [];
    return child.tag === 'img' || (child.tag === 'input' && child.attrs.type === 'image') ? [child.attrs.src ?? ''] : picturesIn(child);
  });

/** The drawings among the HTML. */
export const drawingsIn = (element: XmlElement): XmlElement[] => element.children.filter(isElement).flatMap((child) => (child.tag === 'svg' ? [child] : drawingsIn(child)));

type Sides = [number, number, number, number];
const SIDES = ['top', 'right', 'bottom', 'left'];

/** One value for each side, from `margin` or `padding` and the properties for one side. */
function sides(style: Style, key: string, size: number, whole = 0): Sides {
  const given = (style[key] ?? '0').trim().split(/\s+/);
  const at = (index: number) => given[index] ?? given[index - 2] ?? given[0];
  return SIDES.map((side, index) => length(style[`${key}-${side}`] ?? at(index), whole, size) ?? 0) as Sides;
}

interface Edge {
  width: number;
  color: string;
  kind: string;
}

/** The four borders, from the shorthands and the properties for one side or one aspect. */
function borders(style: Style, size: number): Edge[] {
  return SIDES.map((side, index) => {
    const edge: Edge = { width: 3, color: 'currentcolor', kind: 'none' };
    const take = (value: string | undefined) => {
      for (const word of value?.match(/[\w-]+\([^)]*\)|\S+/g) ?? []) {
        if (/^(?:none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)$/.test(word)) edge.kind = word;
        else if (/^[\d.]/.test(word)) edge.width = length(word, 0, size) ?? 0;
        else if (/^(?:thin|medium|thick)$/.test(word)) edge.width = { thin: 1, medium: 3, thick: 5 }[word]!;
        else edge.color = word;
      }
    };
    take(style.border);
    for (const aspect of ['width', 'style', 'color']) {
      const list = style[`border-${aspect}`]?.match(/[\w-]+\([^)]*\)|\S+/g) ?? [];
      take(list[index] ?? list[index - 2] ?? list[0]);
    }
    take(style[`border-${side}`]);
    for (const aspect of ['width', 'style', 'color']) take(style[`border-${side}-${aspect}`]);
    return edge.kind === 'none' || edge.kind === 'hidden' ? { ...edge, width: 0 } : edge;
  });
}

/** How many lists something is in. */
const depthOf = ({ path }: Styled) => path.filter((one) => one.tag === 'ul' || one.tag === 'ol').length;

interface Cell<State> {
  element: XmlElement;
  state: State;
  row: number;
  column: number;
  rows: number;
  columns: number;
  /** Padding and borders. */
  pad: Sides;
  align: string;
}
/** Something with a place of its own in a row: what it draws, and how tall that is. */
interface Laid {
  content: string;
  height: number;
  /** Where its text stands. */
  line: number;
  /** Boxes in it that find their place later. */
  loose: Array<Loose>;
}
/** A box that is out of the text, and where it would be in it. */
interface Loose {
  element: XmlElement;
  state: Styled;
  x: number;
  y: number;
}
/** A box at the side, which text goes around. */
interface Float {
  right: boolean;
  /** Where the room beside it starts, or ends. */
  edge: number;
  top: number;
  bottom: number;
}
/** Something in a flex box, a grid or beside the text: a box that is told how large it is. */
interface Part<State> {
  child: XmlElement;
  inner: State;
  margin: Sides;
  field?: InlineImage;
  /** The widths it can do with, margins and all. */
  least: number;
  most: number;
  given: boolean;
  /** Margins and all that is around the content. */
  beside: number;
  /** Which margins take what room there is. */
  auto: { left: boolean; right: boolean };
  room: number;
}

/** Whether what is in a box stays in it, floats too. */
const isolates = (style: Style) => /flex|grid|table|inline|flow-root/.test(style.display ?? '') || /hidden|clip|auto|scroll/.test(style.overflow ?? '');
const isLoose = (style: Style) => /^(?:absolute|fixed)$/.test(style.position ?? '');
const added = (list: number[]) => list.reduce((sum, value) => sum + value, 0);

export class Html<State extends Styled> {
  /** The widest line since this was last set. */
  private widest = 0;
  /** The last baseline drawn, to put boxes on the line they are in. */
  private baseline = 0;
  /** Only look for the least width that breaks no word, or the most there is use for, or how tall it gets. */
  private measuring: 'least' | 'most' | 'tall' | undefined;
  private floats: Float[] = [];
  /** How wide the floats are, when looking for the most there is use for. */
  private floated = 0;
  private loose: Loose[] = [];
  /** In a table: its columns are as wide as they have to be, and there is a neighbour. */
  private exact = false;
  private readonly needs = new Map<XmlElement, [number, number]>();
  constructor(private readonly canvas: Canvas, private readonly host: HtmlHost<State>) {}

  draw(element: XmlElement, state: State, x: number, y: number, width: number, height: number): void {
    this.flow(element, state, x, width, y, height);
    this.settle([x, y, width, height]);
  }

  /** Whether it is about widths only. */
  private get wide(): boolean {
    return !!this.measuring && this.measuring !== 'tall';
  }

  private raw(ops: string): void {
    if (!this.measuring) this.canvas.raw(ops);
  }

  private color(value: string | undefined, current?: string): [RGB, number] {
    return this.host.color(value ?? '#000', current ?? '#000') ?? [[0, 0, 0], 1];
  }

  /** The style of an element in a label, with what its attributes say. */
  private enter(element: XmlElement, parent: State): State {
    const { attrs, tag } = element;
    const defaults: Style = { ...DEFAULTS[tag] };
    if (HIDDEN.has(tag) || attrs.hidden !== undefined || (tag === 'audio' && attrs.controls === undefined) || (parent.path[parent.path.length - 1]?.tag === 'details' && tag !== 'summary' && parent.path[parent.path.length - 1].attrs.open === undefined)) return this.host.enter(element, parent, { display: 'none' });
    const type = (attrs.type ?? '').toLowerCase();
    if (tag === 'input' && /^(?:submit|reset|button)$/.test(type)) Object.assign(defaults, button);
    if (attrs.disabled !== undefined && FIELDS.has(tag)) Object.assign(defaults, { color: '#6d6d6d', 'border-color': '#c5c5c5' });
    if (tag === 'font' && attrs.color) defaults.color = attrs.color;
    if (/^(?:table|td|th|tr|col|img|input|hr|video|canvas)$/.test(tag)) {
      if (attrs.width) defaults.width = attrs.width;
      if (attrs.height) defaults.height = attrs.height;
      if (attrs.bgcolor) defaults['background-color'] = attrs.bgcolor;
      if (attrs.valign) defaults['vertical-align'] = attrs.valign;
    }
    // Lists in lists stand closer.
    if (/^[uo]l$/.test(tag) && depthOf(parent)) defaults.margin = '0';
    if (attrs.align && tag !== 'img') Object.assign(defaults, tag === 'table' ? (attrs.align === 'center' ? { margin: '0 auto' } : {}) : { 'text-align': attrs.align });
    if (tag === 'table' && Number(attrs.border) > 0) defaults.border = `${attrs.border}px solid #808080`;
    return this.host.enter(element, parent, defaults);
  }

  /** Draws what is inside an element and returns where it ends. */
  private flow(element: XmlElement, state: State, left: number, width: number, top: number, height: number): number {
    let y = top;
    let margin = 0;
    let items: Item[] = [];
    let number = Number(element.attrs.start ?? 1) || 1;
    const flush = () => {
      if (items.some((item) => item.kind === 'box')) {
        y = this.lines(items, state.style, left, width, y + margin);
        margin = 0;
      }
      items = [];
    };
    const closed = element.tag === 'details' && element.attrs.open === undefined;
    const inline = (parent: XmlElement, own: State, background: string | undefined) => {
      for (const child of parent.children) {
        if (!isElement(child)) {
          if (closed && parent === element) continue;
          this.push(items, child, own.style, background);
          continue;
        }
        const inner = this.enter(child, own);
        const { style } = inner;
        if (style.display === 'none' || (child.tag === 'input' && child.attrs.type === 'hidden')) continue;
        const aside = /^(?:left|right)$/.test(style.float ?? '');
        if (isLoose(style)) {
          if (!this.measuring) this.loose.push({ element: child, state: inner, x: left, y: y + margin });
        } else if (aside) this.float(child, inner, left, width, y + margin, height);
        else if (child.tag === 'br') items.push({ kind: 'newline' });
        else if (child.tag === 'wbr') items.push({ kind: 'penalty' });
        else if (FIELDS.has(child.tag) || /^inline-/.test(style.display ?? '')) {
          const box = FIELDS.has(child.tag) ? this.field(child, inner, width, height) : this.box(child, inner, width, height);
          if (box) items.push({ kind: 'penalty' }, { kind: 'box', text: '', style: this.run(style), parts: [], width: box.width, image: box }, { kind: 'penalty' });
        } else if ((BLOCKS.has(child.tag) && style.display !== 'inline') || /^(?:block|flex|grid|table|list-item|flow-root)/.test(style.display ?? '')) {
          flush();
          const own = sides(style, 'margin', this.host.size(style), width);
          y += Math.max(margin, own[0]);
          const marker = child.tag === 'li' ? (element.tag === 'ol' ? `${Number(child.attrs.value) || number}.` : '') : undefined;
          if (child.tag === 'li') number = (Number(child.attrs.value) || number) + 1;
          if (style.clear && style.clear !== 'none') y = Math.max(y, this.below(style.clear));
          // Text flows around what is at the side, but boxes that keep to themselves stand next to it.
          let [from, room] = [left, width];
          if (this.floats.length && !this.measuring && (isolates(style) || child.tag === 'table')) {
            [from, room] = this.beside(y, 1, left, width);
            if (this.need(child, inner, height)[0] > room) [y, from, room] = [Math.max(y, this.below('both')), left, width];
          }
          y = this.block(child, inner, from, room, y, height, own, marker);
          margin = own[2];
        } else {
          if (child.tag === 'q') this.push(items, '“', style, background);
          inline(child, inner, style['background-color'] ?? style.background ?? background);
          if (child.tag === 'q') this.push(items, '”', style, background);
        }
      }
    };
    inline(element, state, undefined);
    flush();
    // The space below the last block shows only where something keeps it in.
    return y;
  }

  // ---- boxes out of the text

  /** The room between what is at the sides, there and as far down as `tall`. */
  private beside(y: number, tall: number, left: number, width: number): [number, number] {
    let right = left + width;
    for (const { top, bottom, right: end, edge } of this.floats) {
      if (top >= y + tall || bottom <= y + 0.01) continue;
      if (end) right = Math.min(right, edge);
      else left = Math.max(left, edge);
    }
    return [left, Math.max(0, right - left)];
  }

  /** Where what is at a side ends. */
  private below(side: string): number {
    return Math.max(-Infinity, ...this.floats.filter((one) => side !== (one.right ? 'left' : 'right')).map((one) => one.bottom));
  }

  private float(child: XmlElement, inner: State, left: number, width: number, y: number, whole: number): void {
    const part = this.part(child, inner, width, whole);
    if (this.wide) {
      this.floated += part.most;
      this.widest = Math.max(this.widest, this.measuring === 'least' ? part.least : this.floated);
      return;
    }
    const wide = Math.min(part.most, Math.max(part.least, width));
    if (inner.style.clear) y = Math.max(y, this.below(inner.style.clear));
    let [from, room] = this.beside(y, 1, left, width);
    while (room < wide - 0.01) {
      const next = Math.min(...this.floats.map((one) => one.bottom).filter((bottom) => bottom > y + 0.01));
      if (!Number.isFinite(next)) break;
      y = next;
      [from, room] = this.beside(y, 1, left, width);
    }
    const right = inner.style.float === 'right';
    const x = right ? from + room - wide : from;
    const box = this.sizedTo(part, wide, undefined, whole);
    this.put(box, x, y);
    if (Number.isFinite(y + box.height)) this.floats.push({ right, edge: right ? x : x + wide, top: y, bottom: y + box.height });
  }

  /** Put the boxes that are out of the text in their places within the box that holds them. */
  private settle([x, y, width, height]: Sides, before = false): void {
    if (this.measuring) return;
    const layer = ({ state }: Loose) => Number(state.style['z-index']) || 0;
    const now = this.loose.filter((one) => layer(one) < 0 === before).sort((a, b) => layer(a) - layer(b));
    this.loose = this.loose.filter((one) => !now.includes(one));
    for (const { element, state, x: ownX, y: ownY } of now) {
      const { style } = state;
      const size = this.host.size(style);
      const inset = (style.inset ?? 'auto').trim().split(/\s+/);
      const [top, right, bottom, left] = SIDES.map((side, index) => length(style[side] ?? inset[index] ?? inset[index - 2] ?? inset[0], index % 2 ? width : height, size));
      const part = this.part(element, state as State, width, height);
      const wide = !part.given && !part.field && left !== undefined && right !== undefined ? Math.max(0, width - left - right) : Math.min(part.most, Math.max(part.least, width - (left ?? right ?? 0)));
      const own = part.field || (style.height && style.height !== 'auto') || top === undefined || bottom === undefined ? undefined : Math.max(0, height - top - bottom);
      const tall = own ?? this.tall(part, wide, height).height;
      const box = this.sizedTo(part, wide, own, height);
      const spare = (from: number | undefined, to: number | undefined, all: number, room: number) => (from !== undefined && to !== undefined ? room - from - to - all : 0);
      const middle = part.auto.left && part.auto.right ? spare(left, right, wide, width) / 2 : 0;
      const upright = /auto/.test((style.margin ?? '').split(/\s+/)[0]) && style.height && style.height !== 'auto' ? spare(top, bottom, tall, height) / 2 : 0;
      this.put(box, left !== undefined ? x + left + middle : right !== undefined ? x + width - right - wide : ownX, top !== undefined ? y + top + upright : bottom !== undefined ? y + height - bottom - tall : ownY);
    }
  }

  // ---- boxes that are told how large they are

  private part(child: XmlElement, inner: State, room: number, whole: number): Part<State> {
    const { style } = inner;
    const size = this.host.size(style);
    const margin = sides(style, 'margin', size, room);
    const around = [...sides(style, 'padding', size, room), ...borders(style, size).map((edge) => edge.width)].reduce((sum, value, index) => sum + (index % 2 ? value : 0), 0);
    const field = FIELDS.has(child.tag) ? this.field(child, inner, room, whole) : undefined;
    const beside = around + margin[1] + margin[3];
    const given = this.given(style, 'width', room, size, around);
    let [least, most] = field ? [field.width, field.width] : given !== undefined ? [given + beside, given + beside] : this.need(child, inner, whole).map((value) => value + beside);
    if (!field) {
      const [low, high] = [(this.given(style, 'min-width', room, size, around) ?? 0) + beside, (this.given(style, 'max-width', room, size, around) ?? Infinity) + beside];
      [least, most] = [Math.max(low, Math.min(high, least)), Math.max(low, Math.min(high, most))];
    }
    const all = (style.margin ?? '0').trim().split(/\s+/);
    const auto = (key: 'left' | 'right') => (style[`margin-${key}`] ?? (key === 'left' ? all[3] : undefined) ?? all[1] ?? all[0]) === 'auto';
    return { child, inner, margin, field, least, most, given: given !== undefined, beside, auto: { left: auto('left'), right: auto('right') }, room };
  }

  /** Every child that has a box; text on its own has one too. */
  private parts(element: XmlElement, state: State, room: number, whole: number, left: number, top: number): Array<Part<State>> {
    return element.children
      .flatMap((child) => (isElement(child) ? [child] : child.trim() ? [{ tag: 'span', attrs: {}, children: [child.trim()] } as XmlElement] : []))
      .map((child) => ({ child, inner: this.enter(child, state) }))
      .filter(({ child, inner }) => {
        if (inner.style.display === 'none' || child.tag === 'br' || (child.tag === 'input' && child.attrs.type === 'hidden')) return false;
        if (!isLoose(inner.style)) return true;
        if (!this.measuring) this.loose.push({ element: child, state: inner, x: left, y: top });
        return false;
      })
      .sort((a, b) => (Number(a.inner.style.order) || 0) - (Number(b.inner.style.order) || 0))
      .map(({ child, inner }) => this.part(child, inner, room, whole));
  }

  private flat(part: Part<State>, width: number, height?: number): State {
    const { inner, margin, beside } = part;
    const { style } = inner;
    const outer = margin[1] + margin[3];
    const flat: Style = { ...style, margin: margin.map((value) => `${value}px`).join(' '), width: String(Math.max(0, width - (style['box-sizing'] === 'border-box' ? outer : beside))) };
    for (const key of ['min-width', 'max-width', ...SIDES.map((side) => `margin-${side}`)]) delete flat[key];
    if (isLoose(style)) delete flat.position;
    if (height !== undefined) {
      const size = this.host.size(style);
      const above = [...sides(style, 'padding', size, width), ...borders(style, size).map((edge) => edge.width)].reduce((sum, value, index) => sum + (index % 2 ? 0 : value), 0);
      flat.height = String(Math.max(0, height - margin[0] - margin[2] - (style['box-sizing'] === 'border-box' ? 0 : above)));
    }
    return { ...inner, style: flat };
  }

  private boxOf(part: Part<State>, width: number, height: number | undefined, whole: number): number {
    const { child, inner, margin } = part;
    return this.block(child, this.flat(part, width, height), 0, width, margin[0], whole, margin, child.tag === 'li' && !/flex|grid/.test(inner.style.display ?? '') ? '' : undefined) + margin[2];
  }

  /** How tall it is at that width. */
  private tall(part: Part<State>, width: number, whole: number): Laid {
    if (part.field) return { content: '', height: part.field.height + (part.field.depth ?? 0), line: part.field.height, loose: [] };
    const mode = this.measuring;
    this.measuring = 'tall';
    const box = this.laid(() => this.boxOf(part, width, undefined, whole));
    this.measuring = mode;
    return box;
  }

  private sizedTo(part: Part<State>, width: number, height: number | undefined, whole: number): Laid {
    const { field } = part;
    return this.laid(() => {
      if (!field) return this.boxOf(part, width, height, whole);
      if (!this.measuring) field.draw(this.canvas, 0, field.height);
      return field.height + (field.depth ?? 0);
    });
  }

  // ---- boxes

  /** Fill and border of a box. `shared` lines, between the cells of a table, lie on its edges and not inside them. */
  private frame(style: Style, size: number, [x, y, width, height]: Sides, shared = false, gap?: [number, number]): void {
    if (this.measuring) return;
    const current = style.color ?? '#000';
    const [fill, opacity] = this.host.color(style['background-color'] ?? style.background ?? 'none', current) ?? [undefined, 0];
    const edges = borders(style, size);
    const radius = Math.min(length(style['border-radius'], Math.min(width, height), size) ?? 0, width / 2, height / 2);
    const outline = (inset: number) => {
      const [l, t, w, h] = [x + inset, y + inset, width - 2 * inset, height - 2 * inset];
      const r = Math.max(0, radius - inset);
      if (r < 0.1) return `${num(l)} ${num(t)} ${num(w)} ${num(h)} re`;
      const k = r * 0.4477;
      const at = (...points: number[]) => points.map(num).join(' ');
      return [
        `${at(l + r, t)} m ${at(l + w - r, t)} l ${at(l + w - k, t, l + w, t + k, l + w, t + r)} c ${at(l + w, t + h - r)} l ${at(l + w, t + h - k, l + w - k, t + h, l + w - r, t + h)} c`,
        `${at(l + r, t + h)} l ${at(l + k, t + h, l, t + h - k, l, t + h - r)} c ${at(l, t + r)} l ${at(l, t + k, l + k, t, l + r, t)} c h`,
      ].join(' ');
    };
    if (fill && opacity > 0) this.raw(`q ${this.fade(opacity)}${fill.map(num).join(' ')} rg ${outline(0)} f Q`);
    const same = edges.every((edge) => edge.width === edges[0].width && edge.color === edges[0].color && edge.kind === edges[0].kind);
    const pen = ({ width: thick, color, kind }: Edge) => {
      const [rgb, alpha] = this.color(color === 'currentcolor' ? current : color, current);
      const dash = kind === 'dashed' ? ` [${num(thick * 3)}] 0 d` : kind === 'dotted' ? ` [${num(thick)}] 0 d` : '';
      return `q ${this.fade(alpha)}${rgb.map(num).join(' ')} RG ${num(thick)} w${dash}`;
    };
    if (same && !shared && !gap) {
      if (edges[0].width > 0) this.raw(`${pen(edges[0])} ${outline(edges[0].width / 2)} S Q`);
      return;
    }
    edges.forEach((edge, index) => {
      if (!(edge.width > 0)) return;
      const inset = shared ? 0 : edge.width / 2;
      const over = shared ? edge.width / 2 : 0;
      const across = index % 2 === 0;
      const at = index === 0 ? y + inset : index === 1 ? x + width - inset : index === 2 ? y + height - inset : x + inset;
      const [from, to] = across ? [x - over, x + width + over] : [y - over, y + height + over];
      const pieces = index === 0 && gap ? [[from, gap[0]], [gap[1], to]] : [[from, to]];
      for (const [start, end] of pieces) if (end > start) this.raw(`${pen(edge)} ${across ? `${num(start)} ${num(at)} m ${num(end)} ${num(at)} l` : `${num(at)} ${num(start)} m ${num(at)} ${num(end)} l`} S Q`);
    });
  }

  private fade(opacity: number): string {
    return opacity < 1 ? `/${this.canvas.state({ ca: Number(opacity.toFixed(3)), CA: Number(opacity.toFixed(3)) })} gs ` : '';
  }

  /** The least and the most width there is use for inside an element. */
  private need(element: XmlElement, state: State, whole: number): [number, number] {
    const known = this.needs.get(element);
    if (known) return known;
    const [mode, widest, floated] = [this.measuring, this.widest, this.floated];
    const [least, most] = (['least', 'most'] as const).map((which) => {
      this.measuring = which;
      this.widest = 0;
      this.floated = 0;
      this.inside(element, state, 0, 1e5, 0, whole);
      return this.widest;
    });
    this.measuring = mode;
    this.widest = widest;
    this.floated = floated;
    const need: [number, number] = [least, Math.max(least, most)];
    this.needs.set(element, need);
    return need;
  }

  /** What is in a box, the way it arranges it. */
  private inside(element: XmlElement, state: State, left: number, width: number, top: number, whole: number, fixed?: number): number {
    const { display = '', 'flex-direction': direction = '' } = state.style;
    if (/grid/.test(display) || (/flex/.test(display) && /column/.test(direction))) return this.grid(element, state, left, width, top, fixed ?? 0);
    if (/flex/.test(display)) return this.row(element, state, left, width, top, fixed ?? 0);
    return this.flow(element, state, left, width, top, fixed ?? whole);
  }

  /** The width of the content, when the style gives one. */
  private given(style: Style, key: string, whole: number, size: number, around: number): number | undefined {
    const value = length(style[key], whole, size);
    return value === undefined ? undefined : Math.max(0, style['box-sizing'] === 'border-box' ? value - around : value);
  }

  private block(element: XmlElement, state: State, from: number, room: number, top: number, whole: number, margin: Sides, marker?: string): number {
    const { style } = state;
    if (/^(?:relative|sticky)$/.test(style.position ?? '') && !this.measuring) {
      // Drawn elsewhere, while its place stays free.
      const at = (one: string, other: string, all: number) => length(style[one], all, this.host.size(style)) ?? -(length(style[other], all, this.host.size(style)) ?? 0);
      const [x, y] = [at('left', 'right', room), at('top', 'bottom', whole)];
      if (x || y) {
        let end = 0;
        const content = this.canvas.capture(() => (end = this.boxed(element, state, from, room, top, whole, margin, marker)));
        this.raw(`q ${cm([1, 0, 0, 1, x, y])}\n${content}\nQ`);
        return end;
      }
    }
    return this.boxed(element, state, from, room, top, whole, margin, marker);
  }

  private boxed(element: XmlElement, state: State, from: number, room: number, top: number, whole: number, margin: Sides, marker?: string): number {
    const { style } = state;
    const size = this.host.size(style);
    if (element.tag === 'table') return this.table(element, state, from + margin[3], room - margin[1] - margin[3], top, whole, /auto/.test(style.margin ?? '') || style['margin-left'] === 'auto');
    const padding = sides(style, 'padding', size, room);
    const edges = borders(style, size).map((edge) => edge.width);
    const pad = padding.map((value, index) => value + edges[index]) as Sides;
    const [beside, above] = [pad[1] + pad[3], pad[0] + pad[2]];
    const most = room - margin[1] - margin[3] - beside;
    const given = this.given(style, 'width', room, size, beside);
    let inner = given ?? most;
    // Cells and the like are as wide as what is in them.
    const shrinks = given === undefined && /^(?:table|table-cell|inline.*)$/.test(style.display ?? '');
    if (shrinks && !this.wide) inner = Math.min(most, this.need(element, state, whole)[1]);
    inner = Math.max(1, Math.min(inner, this.given(style, 'max-width', room, size, beside) ?? Infinity));
    inner = Math.max(inner, this.given(style, 'min-width', room, size, beside) ?? 0);
    let left = from + margin[3];
    if (/auto/.test(style.margin ?? '') || (style['margin-left'] === 'auto' && style['margin-right'] === 'auto')) left = Math.max(from, from + (room - inner - beside) / 2);

    const fixed = this.given(style, 'height', whole, size, above);
    const outer = this.widest;
    this.widest = 0;

    // The heading of a group of fields sits on its border.
    const legend = element.tag === 'fieldset' ? element.children.filter(isElement).find((child) => child.tag === 'legend') : undefined;
    let raised = 0;
    let gap: [number, number] | undefined;
    if (legend) {
      const own = this.enter(legend, state);
      const wide = Math.min(inner, this.need(legend, own, whole)[1] + 4);
      raised = this.block(legend, own, left + pad[3], wide, top, whole, [0, 0, 0, 0]) - top;
      gap = [left + pad[3], left + pad[3] + wide];
      element = { ...element, children: element.children.filter((child) => child !== legend) };
    }
    const holds = /^(?:relative|absolute|fixed|sticky)$/.test(style.position ?? '') ;
    const [floats, loose] = [this.floats, this.loose];
    const alone = isolates(style) || !!legend;
    if (alone) this.floats = [];
    this.loose = [];
    const start = top + (legend ? Math.max(raised, edges[0]) + padding[0] : pad[0]);
    let end = 0;
    const content = this.canvas.capture(() => {
      end = this.inside(element, state, left + pad[3], inner, start, whole, fixed);
    });
    if (alone) {
      end = Math.max(end, this.below('both'));
      this.floats = floats;
    }
    const height = Math.max(fixed ?? end - start, this.given(style, 'min-height', whole, size, above) ?? 0);
    const upright = style.display === 'table-cell' ? style['vertical-align'] ?? '' : '';
    const shift = /center|middle/.test(upright) ? (height - (end - start)) / 2 : /end|bottom/.test(upright) ? height - (end - start) : 0;
    this.baseline += shift;
    this.widest = Math.max(outer, Math.max(given ?? this.widest, gap ? gap[1] - gap[0] : 0) + beside + margin[1] + margin[3]);

    const roof = legend ? top + Math.max(0, (raised - edges[0]) / 2) : top;
    this.frame(style, size, [left, roof, inner + beside, start + height + pad[2] - roof], false, gap);
    if (element.tag === 'summary') {
      const open = state.path[state.path.length - 2]?.attrs.open !== undefined;
      const at = (...points: number[]) => points.map((value, index) => num((index % 2 ? start : left + edges[3]) + value * size)).join(' ');
      const [a, b, c] = open ? [at(0.05, 0.38), at(0.75, 0.38), at(0.4, 0.95)] : [at(0.12, 0.25), at(0.12, 0.95), at(0.7, 0.6)];
      this.raw(`q ${this.color(style.color)[0].map(num).join(' ')} rg ${a} m ${b} l ${c} l h f Q`);
    }
    if (marker !== undefined && !/none/.test(`${style['list-style'] ?? ''} ${style['list-style-type'] ?? ''}`)) {
      const [ink] = this.color(style.color);
      if (marker) {
        const items: Item[] = [];
        this.push(items, `${marker}\u00a0\u00a0`, style);
        this.lines(items, { ...style, 'text-align': 'right' }, left - 40, 40, start);
      } else {
        // A dot, then a ring, then squares.
        const depth = depthOf(state);
        const [x, y, r] = [left - size, start + size * 0.6, size * 0.17];
        const shape = depth > 2 ? `${num(x - r)} ${num(y - r)} ${num(2 * r)} ${num(2 * r)} re` : write(ellipse(x, y, r, r));
        this.raw(depth === 2 ? `q ${ink.map(num).join(' ')} RG ${num(size * 0.06)} w ${shape} S Q` : `q ${ink.map(num).join(' ')} rg ${shape} f Q`);
      }
    }
    if (shift) for (const one of this.loose) one.y += shift;
    const hides = /hidden|clip|auto|scroll/.test(style.overflow ?? '');
    const area: Sides = [left + edges[3], roof + edges[0], inner + beside - edges[1] - edges[3], start + height + pad[2] - roof - edges[0] - edges[2]];
    if (hides && !this.measuring) this.raw(`q ${area.map(num).join(' ')} re W n`);
    if (holds) this.settle(area, true);
    if (content) this.raw(shift ? `q ${cm([1, 0, 0, 1, 0, shift])}\n${content}\nQ` : content);
    if (holds) this.settle(area);
    if (hides) this.raw('Q');
    this.loose = [...loose, ...this.loose];
    return start + height + pad[2];
  }

  /** A box in a line of text. */
  private box(element: XmlElement, state: State, room: number, whole: number, after?: (width: number, height: number) => void): InlineImage {
    const { style } = state;
    const [floats, loose] = [this.floats, this.loose];
    this.floats = [];
    this.loose = [];
    const margin = sides(style, 'margin', this.host.size(style), room);
    const outer = [this.widest, this.baseline];
    this.widest = 0;
    this.baseline = 0;
    let height = 0;
    let width = 0;
    const content = this.canvas.capture(() => {
      height = this.block(element, state, 0, room, margin[0], whole, margin);
      width = this.widest;
      if (!this.wide) {
        const size = this.host.size(style);
        const beside = [...sides(style, 'padding', size, room), ...borders(style, size).map((edge) => edge.width)].reduce((sum, value, index) => sum + (index % 2 ? value : 0), 0);
        const given = this.given(style, 'width', room, size, beside);
        const least = this.given(style, 'min-width', room, size, beside) ?? 0;
        const most = this.given(style, 'max-width', room, size, beside) ?? Infinity;
        width = Math.max(least, Math.min(given ?? this.need(element, state, whole)[1], most, given ?? room - beside)) + beside + margin[1] + margin[3];
      }
      after?.(width - margin[1] - margin[3], height - margin[0]);
    });
    height += margin[2];
    const baseline = this.baseline || height;
    [this.widest, this.baseline] = outer;
    const box = { content, height, line: baseline, loose: this.loose };
    this.floats = floats;
    this.loose = loose;
    return { ...this.placed(width, baseline, height - baseline, ''), draw: (_, x, line) => this.put(box, x, line - baseline) };
  }

  private placed(width: number, height: number, depth: number, content: string): InlineImage {
    return { width, height, depth, elem: this.host.owner, draw: (canvas, x, baseline) => canvas.raw(`q ${cm([1, 0, 0, 1, x, baseline - height])}\n${content}\nQ`) };
  }

  // ---- rows and tables

  /** Something laid out from the top, to be put in its place when the others are known. */
  private laid(draw: () => number): Laid {
    const [floats, loose, baseline] = [this.floats, this.loose, this.baseline];
    this.floats = [];
    this.loose = [];
    let height = 0;
    const content = this.canvas.capture(() => (height = draw()));
    const box = { content, height: Math.max(height, this.below('both')), line: this.baseline, loose: this.loose };
    [this.floats, this.loose, this.baseline] = [floats, loose, baseline];
    return box;
  }

  private put({ content, loose }: Laid, x: number, y: number): void {
    if (content) this.raw(`q ${cm([1, 0, 0, 1, x, y])}\n${content}\nQ`);
    if (!this.measuring) this.loose.push(...loose.map((one) => ({ ...one, x: one.x + x, y: one.y + y })));
  }

  /** The space between rows and between columns. */
  private gaps(style: Style, width: number): [number, number] {
    const both = (style.gap ?? style['grid-gap'] ?? '0').trim().split(/\s+/);
    const at = (value: string | undefined) => Math.max(0, length(value, width, this.host.size(style)) ?? 0);
    return [at(style['row-gap'] ?? both[0]), at(style['column-gap'] ?? both[1] ?? both[0])];
  }

  /** Where things start when there is room to spare, and what comes between them. */
  private spread(justify: string, rest: number, many: number): [number, number] {
    if (/around/.test(justify)) return [rest / many / 2, rest / many];
    if (/evenly/.test(justify)) return [rest / (many + 1), rest / (many + 1)];
    if (/between/.test(justify)) return [0, many > 1 ? rest / (many - 1) : 0];
    return [/center/.test(justify) ? rest / 2 : /end|right/.test(justify) ? rest : 0, 0];
  }

  /** Running the other way, the start is the end. */
  private turned(style: Style): string {
    const justify = style['justify-content'] ?? 'start';
    if (!/reverse/.test(`${style['flex-flow'] ?? ''} ${style['flex-direction'] ?? ''}`.replace('wrap-reverse', ''))) return justify;
    return /end/.test(justify) ? 'start' : /start|normal/.test(justify) ? 'end' : justify;
  }

  /** The children of a flex box, side by side, in one row or more. */
  private row(element: XmlElement, state: State, left: number, width: number, top: number, fixed: number): number {
    const { style } = state;
    const flow = `${style['flex-flow'] ?? ''} ${style['flex-direction'] ?? ''} ${style['flex-wrap'] ?? ''}`;
    const [below, space] = this.gaps(style, width);
    const parts = this.parts(element, state, width, fixed, left, top);
    if (/row-reverse/.test(flow)) parts.reverse();
    const wraps = /\bwrap/.test(flow);
    const own = parts.map((part) => {
      const { style: inner } = part.inner;
      const [grow, second, third] = (inner.flex ?? '').trim().split(/\s+/);
      const plain = /^[\d.]+$/.test(grow);
      const basis = inner['flex-basis'] ?? (plain ? third ?? (second && !/^[\d.]+$/.test(second) ? second : '0') : undefined);
      const asked = part.field ? undefined : length(basis, width, this.host.size(inner));
      return { grow: Number(inner['flex-grow'] ?? (plain ? grow : grow === 'auto' ? 1 : 0)) || 0, shrink: Number(inner['flex-shrink'] ?? (plain && /^[\d.]+$/.test(second ?? '') ? second : grow === 'none' ? 0 : 1)), base: asked === undefined ? part.most : Math.max(0, asked + part.beside) };
    });
    if (this.wide) {
      const all = parts.map((part) => (this.measuring === 'least' ? part.least : part.most));
      this.widest = Math.max(this.widest, this.measuring === 'least' && wraps ? Math.max(0, ...all) : added(all) + space * Math.max(0, parts.length - 1));
      return top;
    }
    const rows: number[][] = [[]];
    let taken = 0;
    parts.forEach((part, index) => {
      const wide = Math.max(own[index].base, part.least);
      if (wraps && rows[rows.length - 1].length && taken + wide > width + 0.01) {
        rows.push([]);
        taken = 0;
      }
      rows[rows.length - 1].push(index);
      taken += wide + space;
    });
    const laid = rows.map((row) => {
      const inside = width - space * Math.max(0, row.length - 1);
      const widths = new Map(row.map((index) => [index, own[index].base]));
      // What will not get that narrow keeps its width, and the others share the rest.
      let open = row;
      for (let round = 0; round < 10 && open.length; round += 1) {
        const spare = inside - added(row.map((index) => (open.includes(index) ? own[index].base : widths.get(index)!)));
        const weight = (index: number) => (spare > 0 ? own[index].grow : own[index].shrink * own[index].base);
        const all = added(open.map(weight));
        for (const index of open) widths.set(index, own[index].base + (all > 0 ? (spare * weight(index)) / (spare > 0 ? Math.max(1, all) : all) : 0));
        const stuck = open.filter((index) => widths.get(index)! < parts[index].least);
        for (const index of stuck) widths.set(index, parts[index].least);
        if (!stuck.length) break;
        open = open.filter((index) => !stuck.includes(index));
      }
      const heights = new Map(row.map((index) => [index, this.tall(parts[index], widths.get(index)!, fixed)]));
      const height = Math.max(0, ...row.map((index) => heights.get(index)!.height));
      return { row, widths, heights, rest: Math.max(0, inside - added([...widths.values()])), height };
    });
    // One row is as tall as the box; more share what it has left.
    const spare = Math.max(0, fixed - added(laid.map((one) => one.height)) - below * (rows.length - 1));
    if (/wrap-reverse/.test(flow)) laid.reverse();
    let y = top;
    let line = 0;
    for (const { row, widths, heights, rest, height: own } of laid) {
      const height = own + spare / laid.length;
      const autos = added(row.map((index) => Number(parts[index].auto.left) + Number(parts[index].auto.right)));
      const [start, between] = autos ? [0, 0] : this.spread(this.turned(style), rest, row.length);
      let x = left + start;
      for (const index of row) {
        const part = parts[index];
        const align = part.inner.style['align-self'] ?? style['align-items'] ?? 'stretch';
        const stretches = /stretch|normal/.test(align) && !part.field && (part.inner.style.height ?? 'auto') === 'auto';
        const known = heights.get(index)!;
        const tall = known.height;
        if (part.auto.left) x += rest / autos;
        const down = y + (/center/.test(align) ? (height - tall) / 2 : /end/.test(align) ? height - tall : 0);
        // Once is enough to know how tall it is: twice for each box in a box would never end.
        const box = this.measuring ? known : this.sizedTo(part, widths.get(index)!, stretches ? height : undefined, fixed);
        this.put(box, x, down);
        line ||= down + box.line;
        x += widths.get(index)! + space + between + (part.auto.right ? rest / autos : 0);
      }
      y += height + below;
    }
    const end = Math.max(top, y - below);
    this.baseline = line || end;
    return end;
  }

  /** The children in a grid. A flex box that runs down is one too, with a single column. */
  private grid(element: XmlElement, state: State, left: number, width: number, top: number, fixed: number): number {
    const { style } = state;
    const size = this.host.size(style);
    const [below, space] = this.gaps(style, width);
    const parts = this.parts(element, state, width, fixed, left, top);
    const down = /flex/.test(style.display ?? '');
    if (down && /reverse/.test(style['flex-direction'] ?? '')) parts.reverse();
    if (!parts.length) return top + fixed;

    // `grid-template` and `grid` give all of it in one: rows, with the names of areas between them, then columns.
    const [upper, lower] = (down ? '' : style['grid-template'] ?? style.grid ?? '').split('/');
    const areas = areasOf(down ? undefined : style['grid-template-areas'] ?? upper);
    const across = down ? { tracks: [{ least: 0, most: { fr: 1 } } as Track], names: new Map<string, number>() } : tracksOf(style['grid-template-columns'] ?? lower, this.wide ? 0 : width, size, space, parts.length);
    const upright = tracksOf(down ? undefined : style['grid-template-rows'] ?? upper.replace(/"[^"]*"|'[^']*'/g, ' '), fixed, size, below, parts.length);
    const more = (key: string) => tracksOf(style[`grid-auto-${key}`], key === 'rows' ? fixed : width, size, 0).tracks;
    const [columnsMore, rowsMore] = [more('columns'), more('rows')];
    const names = (one: Map<string, number>, other: Map<string, number>) => new Map([...one, ...other]);
    const { spots, columns, rows } = placed(
      down ? parts.map(() => ({})) : parts.map((part) => part.inner.style),
      [Math.max(across.tracks.length, areas.across), Math.max(upright.tracks.length, areas.down)],
      [names(across.names, areas.columns), names(upright.names, areas.rows)],
      down ? '' : style['grid-auto-flow'] ?? '',
    );
    const filled = (tracks: Track[], count: number, rest: Track[]) => Array.from({ length: count }, (_, index) => tracks[index] ?? rest[(index - tracks.length) % rest.length] ?? AUTO);
    const wides = filled(across.tracks, columns, columnsMore);
    const needs = spots.map((spot, index) => ({ at: spot.column, span: spot.columns, least: parts[index].least, most: parts[index].most }));
    if (this.wide) {
      const least = this.measuring === 'least';
      const all = sized(wides, least ? needs.map((need) => ({ ...need, most: need.least })) : needs, undefined, space, false);
      this.widest = Math.max(this.widest, down ? Math.max(...needs.map((need) => need[least ? 'least' : 'most'])) : added(all) + space * (columns - 1));
      return top;
    }
    const content = (key: string) => (style[key] ?? (style['place-content'] ?? '').split(' ')[key === 'align-content' ? 0 : 1] ?? style['place-content']) || 'normal';
    const [justify, align] = down ? ['normal', this.turned(style)] : [content('justify-content'), content('align-content')];
    const grows = (how: string) => /normal|stretch/.test(how);
    const widths = sized(wides, needs, width, space, grows(justify));

    /** How something stands in its place: across, then down. */
    const stands = ({ inner, field, given, auto }: Part<State>): [string, string] => {
      const own = inner.style;
      const at = (value: string | undefined, index: number) => value?.trim().split(/\s+/)[index] ?? value?.trim().split(/\s+/)[0];
      const flat = field || given ? 'start' : 'stretch';
      const pick = (value: string | undefined, fallback: string) => (!value || /^(?:auto|normal)$/.test(value) || (value === 'stretch' && fallback === 'start') ? fallback : value);
      const over = down ? pick(own['align-self'] ?? style['align-items'], flat) : pick(own['justify-self'] ?? at(own['place-self'], 1) ?? style['justify-items'] ?? at(style['place-items'], 1), flat);
      const tall = field || (own.height ?? 'auto') !== 'auto' ? 'start' : 'stretch';
      return [auto.left && auto.right ? 'center' : auto.left ? 'end' : auto.right ? 'start' : over, down ? tall : pick(own['align-self'] ?? at(own['place-self'], 0) ?? style['align-items'] ?? at(style['place-items'], 0), tall)];
    };
    const how = parts.map(stands);
    const span = (list: number[], from: number, many: number, gap: number) => added(list.slice(from, from + many)) + gap * (many - 1);
    const own = parts.map((part, index) => {
      const room = span(widths, spots[index].column, spots[index].columns, space);
      return how[index][0] === 'stretch' ? Math.min(room, this.given(part.inner.style, 'max-width', room, this.host.size(part.inner.style), 0) === undefined ? Infinity : part.most) : Math.min(part.most, part.given || part.field ? Infinity : Math.max(room, part.least));
    });
    const talls = parts.map((part, index) => this.tall(part, own[index], fixed));
    const grow = ({ inner: { style: one } }: Part<State>) => Number(one['flex-grow'] ?? /^\s*([\d.]+)/.exec(one.flex ?? '')?.[1]) || 0;
    const highs = down ? parts.map((part): Track => (grow(part) && fixed ? { least: 'auto', most: { fr: grow(part) } } : AUTO)) : filled(upright.tracks, rows, rowsMore);
    const heights = sized(highs, spots.map((spot, index) => ({ at: spot.row, span: spot.rows, least: talls[index].height, most: talls[index].height })), fixed || undefined, below, grows(align));

    const starts = (list: number[], from: number, room: number, gap: number, way: string) => {
      const [start, between] = this.spread(way, Math.max(0, room - added(list) - gap * (list.length - 1)), list.length);
      let at = from + start;
      return list.map((value) => {
        const now = at;
        at += value + gap + between;
        return now;
      });
    };
    const lefts = starts(widths, left, width, space, justify);
    let line = 0;
    const tops = starts(heights, top, fixed, below, align);
    parts.forEach((part, index) => {
      const { column, row, columns: wide, rows: high } = spots[index];
      const [room, tall] = [lefts[column + wide - 1] + widths[column + wide - 1] - lefts[column], tops[row + high - 1] + heights[row + high - 1] - tops[row]];
      const shift = (way: string, spare: number) => (/center/.test(way) ? spare / 2 : /end|right/.test(way) ? spare : 0);
      const box = this.measuring ? talls[index] : this.sizedTo(part, own[index], how[index][1] === 'stretch' ? tall : undefined, fixed);
      const y = tops[row] + shift(how[index][1], tall - talls[index].height);
      this.put(box, lefts[column] + shift(how[index][0], room - own[index]), y);
      line ||= y + box.line;
    });
    const end = Math.max(top + fixed, tops[rows - 1] + heights[rows - 1]);
    this.baseline = line || end;
    return end;
  }

  private table(element: XmlElement, state: State, left: number, room: number, top: number, whole: number, centred: boolean): number {
    const { style } = state;
    const size = this.host.size(style);
    const shared = style['border-collapse'] === 'collapse';
    const space = shared ? 0 : length((style['border-spacing'] ?? element.attrs.cellspacing ?? '2').split(' ')[0], 0, size) ?? 2;
    const half = (edges: number[]) => edges.map((edge) => (shared ? edge / 2 : edge));

    // The rows, with the heading first and the foot last, wherever they are written.
    const rows: Array<{ element: XmlElement; state: State; align?: string }> = [];
    const captions: XmlElement[] = [];
    const columns: XmlElement[] = [];
    const collect = (parent: XmlElement, own: State, align?: string) => {
      const order = (child: XmlElement) => (child.tag === 'thead' ? 0 : child.tag === 'tfoot' ? 2 : 1);
      for (const child of parent.children.filter(isElement).sort((a, b) => order(a) - order(b))) {
        if (child.tag === 'caption') captions.push(child);
        else if (child.tag === 'col') columns.push(...Array.from({ length: Math.min(MOST_SPANS, Number(child.attrs.span) || 1) }, () => child));
        else if (child.tag === 'colgroup') collect(child, own);
        else if (/^(?:tr|thead|tbody|tfoot)$/.test(child.tag)) {
          const inner = this.enter(child, own);
          if (inner.style.display === 'none') continue;
          if (child.tag === 'tr') rows.push({ element: child, state: inner, align: inner.style['vertical-align'] ?? align });
          else collect(child, inner, inner.style['vertical-align'] ?? align);
        }
      }
    };
    collect(element, state);

    // Which cell is where: one that spans rows takes its place in the rows below.
    const cells: Array<Cell<State>> = [];
    const taken: number[] = [];
    rows.forEach((row, index) => {
      let column = 0;
      for (const child of row.element.children.filter(isElement)) {
        if (child.tag !== 'td' && child.tag !== 'th') continue;
        const inner = this.enter(child, row.state);
        if (inner.style.display === 'none') continue;
        if (element.attrs.cellpadding !== undefined && !/padding/.test(child.attrs.style ?? '')) inner.style.padding = element.attrs.cellpadding;
        if (Number(element.attrs.border) > 0 && !Object.keys(inner.style).some((key) => key.startsWith('border'))) inner.style.border = '1px solid #808080';
        const span = (key: string) => Math.max(1, Math.min(MOST_SPANS, Math.floor(Number(child.attrs[key] ?? 1)) || 1));
        while ((taken[column] ?? 0) > index) column += 1;
        const below = child.attrs.rowspan === '0' ? rows.length - index : Math.min(rows.length - index, span('rowspan'));
        for (let at = column; at < column + span('colspan'); at += 1) taken[at] = index + below;
        const own = this.host.size(inner.style);
        const edges = half(borders(inner.style, own).map((edge) => edge.width));
        const pad = sides(inner.style, 'padding', own, room).map((value, side) => value + edges[side]) as Sides;
        cells.push({ element: child, state: inner, row: index, column, rows: below, columns: span('colspan'), pad, align: inner.style['vertical-align'] ?? row.align ?? 'middle' });
        column += span('colspan');
      }
    });

    const edges = half(borders(style, size).map((edge) => edge.width));
    const padding = shared ? [0, 0, 0, 0] : sides(style, 'padding', size, room);
    const pad = edges.map((edge, side) => edge + padding[side]) as Sides;
    const count = taken.length;
    const around = pad[1] + pad[3] + space * (count + 1);
    const wide = length(style.width, room, size);
    const target = (wide === undefined ? room : wide) - around;

    // Widths: what each column needs, and then its share of what there is.
    const least = new Array<number>(count).fill(0);
    const most = new Array<number>(count).fill(0);
    const set = new Array<boolean>(count).fill(false);
    /** Shares of the whole table, for one that takes its width from them. */
    const shares = new Map<number, number>();
    const fix = (column: number, value: string | undefined, beside: number, own: number) => {
      const part = /^\s*([\d.]+)%/.exec(value ?? '')?.[1];
      if (part && (this.wide || wide === undefined)) {
        if (Number(part) > 0) shares.set(column, Math.min(1, Number(part) / 100));
        return;
      }
      const width = length(value, target, own);
      if (!width || width <= 0) return;
      most[column] = Math.max(least[column], /%/.test(value!) ? width : width + beside);
      set[column] = true;
    };
    for (const cell of [...cells].sort((a, b) => a.columns - b.columns)) {
      const beside = cell.pad[1] + cell.pad[3];
      const [low, high] = this.need(cell.element, cell.state, whole).map((value) => value + beside);
      const all = Array.from({ length: cell.columns }, (_, index) => cell.column + index);
      for (const [list, value] of [[least, low], [most, high]] as const) {
        const has = all.reduce((sum, column) => sum + list[column], 0) + space * (cell.columns - 1);
        if (value > has) all.forEach((column) => (list[column] += has > space * (cell.columns - 1) ? ((value - has) * list[column]) / (has - space * (cell.columns - 1)) : (value - has) / cell.columns));
      }
      if (cell.columns === 1) fix(cell.column, cell.state.style.width, cell.state.style['box-sizing'] === 'border-box' ? 0 : beside, this.host.size(cell.state.style));
    }
    columns.slice(0, count).forEach((column, index) => fix(index, this.enter(column, state).style.width, 0, size));
    most.forEach((value, column) => (most[column] = Math.max(value, least[column])));
    const total = (list: number[]) => list.reduce((sum, value) => sum + value, 0);
    if (shares.size) {
      const [taken, rest] = [total([...shares.values()]), total(most.filter((_, column) => !shares.has(column)))];
      const all = Math.min(target, Math.max(...[...shares].map(([column, part]) => most[column] / part), rest && taken < 1 ? rest / (1 - taken) : 0));
      if (this.measuring !== 'least') {
        most.forEach((value, column) => (most[column] = Math.max(least[column], shares.has(column) ? all * shares.get(column)! : (value * all * Math.max(0, 1 - taken)) / (rest || 1))));
      }
    }
    const natural = this.measuring === 'least' ? total(least) : total(most);
    this.widest = Math.max(this.widest, Math.max(natural, this.wide && !/%/.test(style.width ?? '') ? (wide ?? 0) - around : 0) + around);
    if (this.wide) return top;
    const spare = (wide === undefined ? Math.min(target, total(most)) : target) - total(most);
    const slack = total(most) - total(least);
    const open = most.map((value, column) => (set[column] && set.includes(false) ? 0 : value || 1));
    const widths = most.map((value, column) => (spare >= 0 ? value + (spare * open[column]) / (total(open) || 1) : value + (slack > 0 ? (Math.max(spare, -slack) * (value - least[column])) / slack : 0)));
    const across = total(widths) + around;
    if (centred) left += Math.max(0, (room - across) / 2);

    let y = top;
    for (const caption of captions) y = this.block(caption, this.enter(caption, state), left, across, y, whole, [0, 0, 0, 0]);

    // Heights: what is in the rows, and what is asked for.
    const span = (list: number[], from: number, many: number) => total(list.slice(from, from + many)) + space * (many - 1);
    const heights = rows.map((row) => length(row.state.style.height, 0, size) ?? 0);
    const outer = this.exact;
    this.exact = true;
    const laid = cells.map((cell) => this.laid(() => this.flow(cell.element, cell.state, 0, span(widths, cell.column, cell.columns) - cell.pad[1] - cell.pad[3], 0, whole)));
    this.exact = outer;
    const order = cells.map((_, index) => index).sort((a, b) => cells[a].rows - cells[b].rows);
    for (const index of order) {
      const cell = cells[index];
      const asked = length(cell.state.style.height, whole, this.host.size(cell.state.style)) ?? 0;
      const missing = Math.max(asked, laid[index].height) + cell.pad[0] + cell.pad[2] - span(heights, cell.row, cell.rows);
      if (missing > 0) heights[cell.row + cell.rows - 1] += missing;
    }
    const beyond = (length(style.height, whole, size) ?? 0) - total(heights) - space * (rows.length + 1) - pad[0] - pad[2];
    if (beyond > 0 && rows.length) heights.forEach((height, row) => (heights[row] = height + beyond / rows.length));
    const tall = total(heights) + space * (rows.length + 1) + pad[0] + pad[2];

    const lefts = widths.map((_, column) => left + pad[3] + space + total(widths.slice(0, column)) + space * column);
    const tops = heights.map((_, row) => y + pad[0] + space + total(heights.slice(0, row)) + space * row);
    const inset = shared ? edges : [0, 0, 0, 0];
    this.frame(style, size, [left + inset[3], y + inset[0], across - inset[1] - inset[3], tall - inset[0] - inset[2]], shared);
    rows.forEach((row, index) => this.frame({ 'background-color': row.state.style['background-color'] ?? row.state.style.background ?? 'none' }, size, [left + pad[3] + space, tops[index], total(widths) + space * Math.max(0, count - 1), heights[index]]));
    cells.forEach((cell, index) => {
      const place: Sides = [lefts[cell.column], tops[cell.row], span(widths, cell.column, cell.columns), span(heights, cell.row, cell.rows)];
      this.frame(cell.state.style, this.host.size(cell.state.style), place, shared);
      const free = place[3] - cell.pad[0] - cell.pad[2] - laid[index].height;
      this.put(laid[index], place[0] + cell.pad[3], place[1] + cell.pad[0] + (/top|baseline/.test(cell.align) ? 0 : /bottom/.test(cell.align) ? free : free / 2));
    });
    this.baseline = y + tall;
    return y + tall;
  }

  // ---- fields

  /** A form field as it looks, or a picture. */
  private field(element: XmlElement, state: State, room: number, whole: number): InlineImage | undefined {
    const { attrs, tag } = element;
    const { style } = state;
    const size = this.host.size(style);
    const type = tag === 'input' ? (attrs.type ?? 'text').toLowerCase() : tag;
    const shows = (text: string, more: Style = {}, after?: (width: number, height: number) => void) =>
      this.box({ tag, attrs: {}, children: [text || '\u00a0'] }, { ...state, style: { ...style, ...more } }, room, whole, after);
    const paint = (color: RGB, ops: string) => this.raw(`q ${color.map(num).join(' ')} rg ${ops} f Q`);
    /** One that is drawn by hand, in a box of this size. */
    const drawn = (width: number, height: number, depth: number, margin: Sides, draw: (x: number, y: number) => void) =>
      this.placed(width + margin[1] + margin[3], height + margin[0] - depth, depth + margin[2], this.canvas.capture(() => draw(margin[3], margin[0])));
    const on = attrs.checked !== undefined;
    const accent = attrs.disabled !== undefined ? ([0.72, 0.72, 0.72] as RGB) : ACCENT;
    const rect = (x: number, y: number, width: number, height: number) => `${num(x)} ${num(y)} ${num(width)} ${num(height)} re`;
    const range = (fallback: number) => {
      const [low, high] = [Number(attrs.min ?? 0) || 0, Number(attrs.max ?? (type === 'range' ? 100 : 1)) || 1];
      return clamp((Number(attrs.value ?? low + (high - low) * fallback) - low) / (high - low || 1));
    };

    if (/^(?:img|image|video|canvas|audio|svg)$/.test(type)) {
      const film = !/^im/.test(type);
      const image = this.host.images.get((type === 'video' ? attrs.poster : attrs.src) ?? '');
      if (!image && !film) return attrs.alt ? this.box({ tag: 'span', attrs: {}, children: [attrs.alt] }, state, room, whole) : undefined;
      const viewBox = type === 'svg' ? numbers(attrs.viewBox) : [];
      const [own, tall] = image ? [image.width / 0.75, image.height / 0.75] : type === 'audio' ? [300, 54] : viewBox[2] > 0 && viewBox[3] > 0 ? [type === 'svg' && !attrs.height ? room : (300 * viewBox[2]) / viewBox[3], type === 'svg' && !attrs.height ? (room * viewBox[3]) / viewBox[2] : 300] : [300, 150];
      const [given, high] = [length(style.width ?? (type === 'svg' ? attrs.width : undefined), room, size), length(style.height ?? (type === 'svg' ? attrs.height : undefined), whole, size)];
      const width = Math.min(given ?? (high === undefined ? own : (high * own) / tall), length(style['max-width'], room, size) ?? Infinity);
      const height = high ?? (type === 'audio' ? tall : (width * tall) / own);
      const middle = /middle/.test(style['vertical-align'] ?? '');
      return drawn(width, height, middle ? height / 2 - size * 0.25 : 0, sides(style, 'margin', size, room), (x, y) => {
        if (this.measuring || !(width > 0 && height > 0)) return;
        if (type === 'svg') {
          this.raw('q');
          this.host.nested(this.canvas, element, state, x, y, width, height);
          this.raw('Q');
          return;
        }
        if (film && !image && type !== 'canvas') this.frame(style, size, [x, y, width, height]);
        if (film && !image && type !== 'canvas') {
          // What plays has a mark to say so.
          const [r, at, middle] = [Math.min(width, height) * (type === 'audio' ? 0.16 : 0.12), type === 'audio' ? x + height / 2 : x + width / 2, y + height / 2];
          paint(type === 'audio' ? [0, 0, 0] : [1, 1, 1], `${num(at - r * 0.7)} ${num(middle - r)} m ${num(at + r)} ${num(middle)} l ${num(at - r * 0.7)} ${num(middle + r)} l h`);
        }
        if (!image) return;
        const fits = /contain|cover/.exec(style['object-fit'] ?? (type === 'video' ? 'contain' : ''))?.[0];
        const fit = viewport([0, 0, image.width, image.height], width, height, fits ? `xMidYMid ${fits === 'cover' ? 'slice' : 'meet'}` : 'none');
        if (fits) this.raw(`q ${rect(x, y, width, height)} W n`);
        this.host.upright(this.canvas, () => this.canvas.image(image, x + fit[4], y + fit[5], image.width * fit[0], image.height * fit[3]));
        if (fits) this.raw('Q');
      });
    }
    if (type === 'checkbox' || type === 'radio') {
      const round = type === 'radio';
      const side = length(style.width, 0, size) ?? 13;
      const margin: Sides = style.margin ? sides(style, 'margin', size) : [3, 3, round ? 0 : 3, round ? 5 : 4];
      return drawn(side, side, side * 0.15, margin, (x, y) => {
        const shape = (inset: number) => (round ? write(ellipse(x + side / 2, y + side / 2, side / 2 - inset, side / 2 - inset)) : '');
        if (round) {
          paint(on ? accent : GREY, shape(0));
          paint([1, 1, 1], shape(on ? 1.2 : 1));
          if (on) paint(accent, shape(side * 0.23));
          return;
        }
        this.frame({ background: on ? `rgb(${accent.map((value) => Math.round(value * 255)).join()})` : '#fff', border: on ? 'none' : '1px solid #767676', 'border-radius': '2px' }, size, [x, y, side, side]);
        const at = (...points: number[]) => points.map((value, index) => num((index % 2 ? y : x) + value * side)).join(' ');
        if (on) this.raw(`q 1 1 1 RG ${num(side * 0.14)} w ${at(0.22, 0.52)} m ${at(0.42, 0.72)} l ${at(0.78, 0.28)} l S Q`);
      });
    }
    if (type === 'range' || type === 'progress' || type === 'meter') {
      const slides = type === 'range';
      const [width, height] = [length(style.width, room, size) ?? (slides ? 129 : type === 'meter' ? size * 5 : size * 10), length(style.height, whole, size) ?? (slides ? 16 : size)];
      const full = type === 'progress' && attrs.value === undefined ? 0 : range(0.5);
      return drawn(width, height, height * 0.2, slides && !style.margin ? [2, 2, 2, 2] : sides(style, 'margin', size), (x, y) => {
        const thick = Math.min(height, slides ? 6 : 8);
        const bar = (wide: number, background: string) => this.frame({ background, 'border-radius': `${thick / 2}px` }, size, [x, y + (height - thick) / 2, wide, thick]);
        bar(width, '#e4e4e4');
        const knob = height / 2;
        const filled = slides ? knob + (width - 2 * knob) * full : width * full;
        if (filled > 0) bar(filled, type === 'meter' ? '#107c10' : `rgb(${accent.map((value) => Math.round(value * 255)).join()})`);
        if (slides) paint(accent, write(ellipse(x + filled, y + height / 2, knob, knob)));
      });
    }
    if (type === 'color') {
      return drawn(length(style.width, room, size) ?? 50, length(style.height, whole, size) ?? 27, 7, sides(style, 'margin', size), (x, y) => {
        this.frame({ background: '#efefef', border: '1px solid #767676' }, size, [x, y, 50, 27]);
        paint(this.color(attrs.value ?? '#000')[0], rect(x + 5, y + 5, 40, 17));
      });
    }
    if (tag === 'button') return this.box(element, state, room, whole);
    if (tag === 'select') {
      const options = (parent: XmlElement): XmlElement[] => parent.children.filter(isElement).flatMap((child) => (child.tag === 'option' ? [child] : options(child)));
      const all = options(element);
      const says = (option: XmlElement | undefined) => (option ? (option.attrs.label ?? textOf(option)).replace(/\s+/g, ' ').trim() : '');
      const chosen = all.filter((option) => option.attrs.selected !== undefined);
      const lines = Number(attrs.size) || (attrs.multiple !== undefined ? 4 : 1);
      if (lines > 1) {
        const list: XmlElement = { tag: 'select', attrs: {}, children: all.slice(0, lines).map((option) => ({ tag: 'div', attrs: chosen.includes(option) ? { style: 'background:#cfcfcf;padding:0 3px' } : { style: 'padding:0 3px' }, children: [says(option)] })) };
        return this.box(list, { ...state, style: { ...style, padding: '1px', height: style.height ?? String(lines * size * 1.2) } }, room, whole);
      }
      // As wide as the longest choice.
      const run = this.run(style);
      const widest = Math.max(0, ...all.slice(0, 1000).map((option) => {
        const items: Item[] = [];
        pushText(items, says(option), run, this.host.fonts, true);
        return items.reduce((sum, item) => sum + ('width' in item ? item.width : 0), 0);
      }));
      return shows(says(chosen[chosen.length - 1] ?? all[0]), { width: style.width ?? String(widest) }, (width, height) => {
        const [x, y] = [width - 14, height / 2 + 1];
        this.raw(`q 0.2 0.2 0.2 RG 1.5 w ${num(x)} ${num(y - 2)} m ${num(x + 4)} ${num(y + 2)} l ${num(x + 8)} ${num(y - 2)} l S Q`);
      });
    }
    if (tag === 'textarea') {
      const text = textOf(element).replace(/^\r?\n/, '');
      const [cols, lines] = [Number(attrs.cols) || 20, Number(attrs.rows) || 2];
      const more = { width: style.width ?? String(cols * size * 0.6), height: style.height ?? String(lines * size * 1.17) };
      const box = shows(text || (attrs.placeholder ?? ''), text ? more : { ...more, color: '#757575' });
      // It stands on the line with its lower edge.
      return { ...box, height: box.height + (box.depth ?? 0), depth: 0, draw: (canvas, x, baseline) => box.draw(canvas, x, baseline - (box.depth ?? 0)) };
    }
    if (/^(?:submit|reset|button)$/.test(type)) return shows(attrs.value ?? { submit: 'Submit', reset: 'Reset' }[type] ?? '');
    if (type === 'file') return shows('Choose File  No file chosen', { border: 'none', background: 'none' });
    const value = attrs.value ?? '';
    const width = style.width ?? String((Number(attrs.size) || 20) * size * 0.551);
    if (type === 'password' && value) {
      // Dots, which not every font has.
      return shows('', { width }, (_, height) => {
        const dots = Array.from(value).slice(0, 200).map((_, index) => write(ellipse(4 + size * (0.2 + index * 0.37), height / 2, size * 0.14, size * 0.14)));
        paint(this.color(style.color)[0], dots.join(' '));
      });
    }
    return shows(value || (attrs.placeholder ?? ''), value ? { width } : { width, color: '#757575' });
  }

  // ---- text

  private run(style: Style, background?: string): RunStyle {
    const behind = background ? this.host.color(background, '#000') : undefined;
    const size = this.host.size(style);
    const decoration = style['text-decoration'] ?? '';
    const raised = style['vertical-align'];
    return {
      font: this.host.font(style), size, rise: raised === 'super' ? size * 0.4 : raised === 'sub' ? -size * 0.2 : 0, lineSize: size, color: this.color(style.color)[0], owner: this.host.owner,
      underline: /underline/.test(decoration), strike: /line-through/.test(decoration), background: behind && behind[1] > 0 ? behind[0] : undefined,
    };
  }

  private push(items: Item[], text: string, style: Style, background?: string): void {
    const run = this.run(style, background);
    const lines = /^pre/.test(style['white-space'] ?? '') ? text.split('\n') : [text];
    lines.forEach((line, index) => {
      if (index) items.push({ kind: 'newline' });
      pushText(items, line, run, this.host.fonts, /^pre/.test(style['white-space'] ?? ''));
    });
  }

  private lines(items: Item[], style: Style, left: number, width: number, top: number): number {
    const { canvas, host } = this;
    const narrow = /^(?:nowrap|pre)$/.test(style['white-space'] ?? '');
    if (this.wide) {
      // The longest word, or the longest line.
      const whole = narrow || this.measuring === 'most';
      let now = 0;
      let space = 0;
      for (const item of items) {
        if (item.kind === 'newline' || (!whole && item.kind !== 'box')) now = space = 0;
        else if (item.kind === 'glue') space += now ? item.width : 0;
        else if (item.kind === 'box') {
          now += space + item.width;
          space = 0;
          this.widest = Math.max(this.widest, now + (this.measuring === 'most' ? this.floated : 0));
        }
      }
      return top;
    }
    const says = items.map((item) => (item.kind === 'box' ? item.text : '')).join('');
    const rtl = firstDirection(says) === 'rtl';
    // Labels are cut to the width of their text in the font of their maker; in another it may take a little more.
    const align = style['text-align'] ?? 'start';
    const share = align === 'center' ? 0.5 : align === 'right' || (align === 'end') !== rtl ? 1 : 0;
    const own = host.size(style);
    const given = style['line-height'] ?? 'normal';
    /** How far a line of text reaches above and below its baseline. */
    const reach = (font: RunStyle['font'], size: number, rise = 0) => {
      const height = /^[\d.]+$/.test(given) ? Number(given) * size : length(given, size, own) ?? size * 1.17;
      const { ascent, descent } = host.fonts.face(font);
      const above = height / 2 + ((ascent + descent) / 2000) * size;
      return [above + rise, height - above - rise];
    };
    let y = top;
    const step = added(reach(host.font(style), own));
    if (this.floats.length && !narrow) {
      // Below what is at the side, if not even a word fits next to it.
      const word = Math.min(width, Math.max(0, items.find((item) => item.kind === 'box')?.width ?? 0));
      while (this.beside(y, step, left, width)[1] < word) y = Math.min(...this.floats.map((one) => one.bottom).filter((bottom) => bottom > y + 0.01));
    }
    const first = y;
    const room = (index: number) => (this.floats.length ? this.beside(first + index * step, step, left, width) : [left, width]);
    const lines = breakLines(directItems(items, host.fonts, rtl), narrow ? Infinity : (index) => (this.exact || this.floats.length ? room(index)[1] + 0.1 : room(index)[1] * 1.03 + 1), host.fonts, false, false, rtl);
    for (const [index, line] of lines.entries()) {
      this.widest = Math.max(this.widest, line.width);
      const reaches = [reach(host.font(style), own), ...line.fragments.map((fragment) => (fragment.image ? [fragment.image.height, fragment.image.depth ?? 0] : reach(fragment.style.font, fragment.style.size, fragment.style.rise)))];
      const [above, below] = [0, 1].map((index) => Math.max(...reaches.map((one) => one[index])));
      const [from, wide] = room(index);
      const start = from + (wide - line.width) * share;
      const baseline = y + above;
      this.baseline = baseline;
      if (this.measuring) {
        y += above + below;
        continue;
      }
      const bar = (fragment: (typeof line.fragments)[number], from: number, tall: number, color: number[]) =>
        canvas.raw(`${color.map(num).join(' ')} rg ${num(start + fragment.x)} ${num(from)} ${num(fragment.width)} ${num(tall)} re f`);
      for (const fragment of line.fragments) if (fragment.style.background && !fragment.image) bar(fragment, y, above + below, fragment.style.background);
      // In the order they are read, so that copied text has it too.
      const written = line.fragments.filter((fragment) => !fragment.image);
      let words: typeof written = [];
      const say = () => {
        const now = words;
        words = [];
        if (now.length) host.upright(canvas, () => canvas.text(now.map((fragment) => ({ ...fragment, x: start + fragment.x, y: baseline - fragment.style.rise }))));
      };
      for (const fragment of line.fragments) {
        if (fragment.image) {
          say();
          fragment.image.draw(canvas, start + fragment.x, baseline);
        } else words.push(fragment);
      }
      say();
      for (const fragment of written) {
        const { size, rise, color } = fragment.style;
        if (fragment.style.underline) bar(fragment, baseline - rise + size * 0.1, size * 0.06, color);
        if (fragment.style.strike) bar(fragment, baseline - rise - size * 0.28, size * 0.06, color);
      }
      y += above + below;
    }
    return y;
  }
}
