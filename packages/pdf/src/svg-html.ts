/**
 * HTML inside a drawing (`foreignObject`), as chart and diagram tools use it for their labels: blocks and lines of text
 * with their fonts, colours, backgrounds, margins and alignment. Tables, pictures and the like are not laid out.
 */

import { firstDirection } from './bidi.js';
import type { FontSet } from './fonts.js';
import type { Canvas } from './render.js';
import { num } from './serialize.js';
import type { StructElem } from './structure.js';
import { cm, ellipse, length, parseColor, write, type Style } from './svg-parse.js';
import { breakLines, directItems, pushText, type Item, type RunStyle } from './text.js';
import { isElement, type XmlElement } from './xml.js';

interface Styled {
  style: Style;
}
export interface HtmlHost<State extends Styled> {
  fonts: FontSet;
  owner: StructElem;
  enter(element: XmlElement, parent: State, defaults?: Style): State;
  size(style: Style): number;
  font(style: Style): RunStyle['font'];
  upright(canvas: Canvas, draw: () => void): void;
}

const bold = { 'font-weight': 'bold' };
const italic = { 'font-style': 'italic' };
const mono = { 'font-family': 'monospace' };
/** What browsers give these elements. */
const DEFAULTS: Record<string, Style> = {
  p: { margin: '1em 0' }, h1: { margin: '.67em 0', 'font-size': '2em', ...bold }, h2: { margin: '.83em 0', 'font-size': '1.5em', ...bold }, h3: { margin: '1em 0', 'font-size': '1.17em', ...bold },
  h4: { margin: '1.33em 0', ...bold }, h5: { margin: '1.67em 0', 'font-size': '.83em', ...bold }, h6: { margin: '2.33em 0', 'font-size': '.67em', ...bold },
  ul: { margin: '1em 0', padding: '0 0 0 40px' }, ol: { margin: '1em 0', padding: '0 0 0 40px' }, pre: { margin: '1em 0', 'white-space': 'pre', ...mono },
  center: { 'text-align': 'center' }, b: bold, strong: bold, i: italic, em: italic, code: mono, small: { 'font-size': '.83em' }, u: { 'text-decoration': 'underline' }, s: { 'text-decoration': 'line-through' },
};
const BLOCKS = new Set(['div', 'li', 'section', 'body', 'html', ...'p h1 h2 h3 h4 h5 h6 ul ol pre center'.split(' ')]);
const INLINE = new Set(['span', 'br', 'a', 'label', 'font', 'b', 'strong', 'i', 'em', 'code', 'small', 'u', 's']);

/** Whether it is text alone, which is what can be drawn here. */
export const isPlainHtml = (element: XmlElement): boolean =>
  element.children.filter(isElement).every(
    (child) => (BLOCKS.has(child.tag) || INLINE.has(child.tag)) && !/(?:display:\s*(?:inline-)?grid|position:\s*absolute|float:)/.test(child.attrs.style ?? '') && isPlainHtml(child),
  );

/** One value for each side, from `margin` or `padding` and the properties for one side. */
function sides(style: Style, key: string, size: number): [number, number, number, number] {
  const given = (style[key] ?? '0').trim().split(/\s+/);
  const at = (index: number) => given[index] ?? given[index - 2] ?? given[0];
  return ['top', 'right', 'bottom', 'left'].map((side, index) => length(style[`${key}-${side}`] ?? at(index), 0, size) ?? 0) as [number, number, number, number];
}

export class Html<State extends Styled> {
  /** The widest line since this was last set. */
  private widest = 0;
  constructor(private readonly canvas: Canvas, private readonly host: HtmlHost<State>) {}

  draw(element: XmlElement, state: State, x: number, y: number, width: number, height: number): void {
    this.flow(element, state, x, width, y, height);
  }

  /** Draws what is inside an element and returns where it ends. */
  private flow(element: XmlElement, state: State, left: number, width: number, top: number, height: number): number {
    let y = top;
    let margin = 0;
    let items: Item[] = [];
    let number = 0;
    const flush = () => {
      if (items.some((item) => item.kind === 'box')) {
        y = this.lines(items, state.style, left, width, y + margin);
        margin = 0;
      }
      items = [];
    };
    const inline = (parent: XmlElement, own: State, background: string | undefined) => {
      for (const child of parent.children) {
        if (!isElement(child)) {
          this.push(items, child, own.style, background);
          continue;
        }
        const inner = this.host.enter(child, own, DEFAULTS[child.tag]);
        const { style } = inner;
        if (style.display === 'none') continue;
        if (child.tag === 'br') items.push({ kind: 'newline' });
        else if ((BLOCKS.has(child.tag) && style.display !== 'inline') || style.display === 'block') {
          flush();
          number += 1;
          const own = sides(style, 'margin', this.host.size(style));
          y += Math.max(margin, own[0]);
          y = this.block(child, inner, left + own[3], width - own[1] - own[3], y, height, element.tag === 'ol' ? `${number}.` : undefined);
          margin = own[2];
        } else inline(child, inner, style['background-color'] ?? style.background ?? background);
      }
    };
    inline(element, state, undefined);
    flush();
    return y;
  }

  private block(element: XmlElement, state: State, left: number, width: number, top: number, whole: number, marker: string | undefined): number {
    const { canvas } = this;
    const { style } = state;
    const size = this.host.size(style);
    const padding = sides(style, 'padding', size);
    const given = length(style.width, width, size);
    let inner = Math.max(1, given ?? width - padding[1] - padding[3]);
    const flex = /flex/.test(style.display ?? '');
    const column = /column/.test(style['flex-direction'] ?? '');
    const across = flex ? style[column ? 'align-items' : 'justify-content'] : undefined;
    if (across && /center/.test(across)) style['text-align'] = 'center';
    let end = 0;
    const start = top + padding[0];
    // Cells and inline blocks are as wide as what is in them.
    if (given === undefined && /^(?:table-cell|inline-block|table)$/.test(style.display ?? '')) {
      const before = this.widest;
      this.widest = 0;
      canvas.capture(() => this.flow(element, state, left, inner, start, whole));
      const needed = Math.min(inner, Math.max(1, this.widest));
      this.widest = Math.max(before, this.widest);
      if (style.display === 'inline-block' && style['text-align'] === 'center') left += (inner - needed) / 2;
      inner = needed;
    }
    const content = canvas.capture(() => {
      end = this.flow(element, state, left + padding[3], inner, start, whole);
    });
    const height = length(style.height, whole, size) ?? end - start;
    const upright = flex ? style[column ? 'justify-content' : 'align-items'] ?? '' : style.display === 'table-cell' ? style['vertical-align'] ?? '' : '';
    const shift = /center|middle/.test(upright) ? (height - (end - start)) / 2 : /end|bottom/.test(upright) ? height - (end - start) : 0;
    const paint = parseColor(style['background-color'] ?? style.background ?? 'none', style.color ?? '#000');
    if (paint && paint[1] > 0) {
      canvas.raw('q');
      if (paint[1] < 1) canvas.raw(`/${canvas.state({ ca: Number(paint[1].toFixed(3)), CA: 1 })} gs`);
      canvas.raw(`${paint[0].map(num).join(' ')} rg ${num(left)} ${num(top)} ${num(inner + padding[1] + padding[3])} ${num(height + padding[0] + padding[2])} re f Q`);
    }
    if (element.tag === 'li') {
      if (marker) {
        const items: Item[] = [];
        this.push(items, `${marker}\u00a0\u00a0`, style);
        this.lines(items, { ...style, 'text-align': 'right' }, left - 40, 40, start);
      } else {
        const color = parseColor(style.color ?? '#000', '#000')?.[0] ?? [0, 0, 0];
        canvas.raw(`q ${color.map(num).join(' ')} rg ${write(ellipse(left - size, start + size * 0.6, size * 0.17, size * 0.17))} f Q`);
      }
    }
    canvas.raw(`q ${cm([1, 0, 0, 1, 0, shift])}\n${content}\nQ`);
    return start + height + padding[2];
  }

  private push(items: Item[], text: string, style: Style, background?: string): void {
    const color = parseColor(style.color ?? '#000', '#000') ?? [[0, 0, 0], 1];
    const behind = background ? parseColor(background, '#000') : undefined;
    const size = this.host.size(style);
    const decoration = style['text-decoration'] ?? '';
    const run: RunStyle = {
      font: this.host.font(style), size, rise: 0, lineSize: size, color: color[0], owner: this.host.owner,
      underline: /underline/.test(decoration), strike: /line-through/.test(decoration), background: behind && behind[1] > 0 ? behind[0] : undefined,
    };
    const lines = /^pre/.test(style['white-space'] ?? '') ? text.split('\n') : [text];
    lines.forEach((line, index) => {
      if (index) items.push({ kind: 'newline' });
      pushText(items, line, run, this.host.fonts, lines.length > 1);
    });
  }

  private lines(items: Item[], style: Style, left: number, width: number, top: number): number {
    const { canvas, host } = this;
    const says = items.map((item) => (item.kind === 'box' ? item.text : '')).join('');
    const rtl = firstDirection(says) === 'rtl';
    const narrow = /^(?:nowrap|pre)$/.test(style['white-space'] ?? '');
    // Labels are cut to the width of their text in the font of their maker; in another it may take a little more.
    const lines = breakLines(directItems(items, host.fonts, rtl), narrow ? Infinity : width * 1.03 + 1, host.fonts, false, false, rtl);
    const align = style['text-align'] ?? 'start';
    const share = align === 'center' ? 0.5 : align === 'right' || (align === 'end') !== rtl ? 1 : 0;
    const own = this.host.size(style);
    const given = style['line-height'] ?? 'normal';
    let y = top;
    for (const line of lines) {
      this.widest = Math.max(this.widest, line.width);
      const size = Math.max(...line.fragments.map((fragment) => fragment.style.size), line.fragments.length ? 0 : own);
      const height = /^[\d.]+$/.test(given) ? Number(given) * size : length(given, size, own) ?? size * 1.17;
      const start = left + (width - line.width) * share;
      const { ascent, descent } = host.fonts.face(line.fragments[0]?.style.font ?? host.font(style));
      const baseline = y + height / 2 + ((ascent + descent) / 2000) * size;
      const bar = (fragment: (typeof line.fragments)[number], from: number, tall: number, color: number[]) =>
        canvas.raw(`${color.map(num).join(' ')} rg ${num(start + fragment.x)} ${num(from)} ${num(fragment.width)} ${num(tall)} re f`);
      for (const fragment of line.fragments) if (fragment.style.background) bar(fragment, y, height, fragment.style.background);
      if (line.fragments.length) host.upright(canvas, () => canvas.text(line.fragments.map((fragment) => ({ ...fragment, x: start + fragment.x, y: baseline }))));
      for (const fragment of line.fragments) {
        if (fragment.style.underline) bar(fragment, baseline + size * 0.1, size * 0.06, fragment.style.color);
        if (fragment.style.strike) bar(fragment, baseline - size * 0.28, size * 0.06, fragment.style.color);
      }
      y += height;
    }
    return y;
  }
}
