/**
 * SVG and CSS filters, without turning the drawing into pixels. PDF has no blur, but it can lay copies of a drawing over
 * each other: each a little aside and weighing the same, they come to what a blur is, a weighted average of the
 * neighbourhood. Everything else is masks and blending. What cannot be done this way (noise, lighting, displacement) is
 * refused, so the caller can fall back to pixels.
 */

import type { Canvas, Form } from './render.js';
import { name, num } from './serialize.js';
import { clamp, cm, length, numbers, parseColor, type Box, type Style } from './svg-parse.js';
import type { RGB } from './text.js';
import { isElement, type XmlElement } from './xml.js';

/** One result of a filter: a drawing, and its colour when it has only one. */
interface Layer {
  form: Form;
  color?: RGB;
  /** Draws it again in other colours, while it is still a drawing of its own. */
  redraw?: Redraw;
}
type Recolor = (color: RGB) => RGB;
type Redraw = (map: Recolor) => Form;
export type Source = Pick<Layer, 'form' | 'redraw'>;

const BLACK: RGB = [0, 0, 0];
const WHITE: RGB = [1, 1, 1];
export const BLEND_MODES: Record<string, string> = Object.fromEntries(
  ['Multiply', 'Screen', 'Overlay', 'Darken', 'Lighten', 'ColorDodge', 'ColorBurn', 'HardLight', 'SoftLight', 'Difference', 'Exclusion', 'Hue', 'Saturation', 'Color', 'Luminosity'].map((mode) => [
    mode.replace(/\B[A-Z]/g, '-$&').toLowerCase(),
    mode,
  ]),
);

/** How far apart the copies are in each round of a blur. */
const ROUNDS = [1.29, 0.58];

export class Layers {
  constructor(private readonly canvas: Canvas, readonly region: Box) {}

  private make(draw: () => void, color?: RGB, box = this.region): Layer {
    return { form: this.canvas.form(box, draw), color };
  }

  private gs(state: string): void {
    this.canvas.raw(`/${state} gs`);
  }

  private alpha(value: number): void {
    if (value < 1) this.gs(this.canvas.state({ ca: Number(clamp(value).toFixed(4)), CA: Number(clamp(value).toFixed(4)) }));
  }

  private rect(color: RGB, box = this.region): void {
    this.canvas.raw(`${color.map(num).join(' ')} rg ${num(box[0])} ${num(box[1])} ${num(box[2] - box[0])} ${num(box[3] - box[1])} re f`);
  }

  private show(form: Form): void {
    this.canvas.raw(`/${form.key} Do`);
  }

  /** Use a layer as a mask. Some readers look for text in masks too, where the drawing itself has it already. */
  private through(layer: Layer): void {
    this.gs(this.canvas.mask(this.canvas.form(this.region, () => this.quietly(() => this.show(layer.form))), 'Alpha'));
  }

  private quietly(draw: () => void): void {
    this.canvas.raw('/Span <</ActualText ()>> BDC');
    draw();
    this.canvas.raw('EMC');
  }

  private own(draw: () => void): void {
    this.canvas.raw('q');
    draw();
    this.canvas.raw('Q');
  }

  flood(color: RGB, opacity: number, box = this.region): Layer {
    return this.make(() => {
      this.alpha(opacity);
      this.rect(color, box);
    }, color);
  }

  /** The shape of a layer, in one colour. */
  silhouette(layer: Layer, color: RGB, opacity = 1): Layer {
    return this.make(() => {
      this.through(layer);
      this.alpha(opacity);
      this.rect(color);
    }, color);
  }

  fade(layer: Layer, opacity: number): Layer {
    if (opacity >= 1) return layer;
    return {
      ...this.make(() => {
        this.alpha(opacity);
        this.show(layer.form);
      }, layer.color),
      redraw: layer.redraw && ((map) => this.fade({ form: layer.redraw!(map) }, opacity).form),
    };
  }

  move(layer: Layer, dx: number, dy: number): Layer {
    return this.make(() => {
      this.canvas.raw(cm([1, 0, 0, 1, dx, dy]));
      this.show(layer.form);
    }, layer.color);
  }

  stack(layers: Layer[], mode?: string): Layer {
    const [first] = layers;
    return this.make(() => layers.forEach((layer, index) => this.own(() => {
      if (index && mode) this.gs(this.canvas.state({ BM: name(mode) }));
      this.show(layer.form);
    })), layers.every((layer) => layer.color?.join() === first?.color?.join()) ? first?.color : undefined);
  }

  /** What of `layer` is inside the other. */
  inside(layer: Layer, other: Layer): Layer {
    return this.make(() => {
      this.through(other);
      this.show(layer.form);
    }, layer.color);
  }

  /** What of `layer` is outside the other. */
  outside(layer: Layer, other: Layer): Layer {
    const hole = this.make(() => {
      this.rect(WHITE);
      this.through(other);
      this.rect(BLACK);
    });
    return this.make(() => {
      this.gs(this.canvas.mask(hole.form, 'Luminosity'));
      this.show(layer.form);
    }, layer.color);
  }

  /** A colour laid over a layer with a blend mode, only where the layer is. */
  tint(layer: Layer, color: RGB, opacity: number, mode?: string): Layer {
    return this.make(() => {
      this.own(() => this.show(layer.form));
      this.through(layer);
      this.alpha(opacity);
      if (mode) this.gs(this.canvas.state({ BM: name(mode) }));
      this.rect(color);
    });
  }

  blur(layer: Layer, x: number, y: number): Layer {
    if (!(x > 0.001 || y > 0.001)) return layer;
    const [left, top, right, bottom] = this.region;
    const wide: Box = [left - 3 * x, top - 3 * y, right + 3 * x, bottom + 3 * y];
    // Two rounds: five copies each are 25 places, enough for a small blur; a wide one shows its steps sooner.
    const width = Math.max(x, y);
    const each = width < 3 ? 5 : width < 8 ? 6 : 8;
    const round = (form: Form, index: number, covered: boolean): Form =>
      this.canvas.form(wide, () => {
        const copies = (even: boolean) => {
          for (let copy = 0; copy < each; copy += 1) {
            const turn = ((copy + index * 0.5) / each) * 2 * Math.PI + 0.2;
            this.own(() => {
              // The nth copy takes an nth of what is there: in the end all weigh the same.
              if (even) this.alpha(1 / (copy + 1));
              this.canvas.raw(cm([1, 0, 0, 1, Math.cos(turn) * x * ROUNDS[index], Math.sin(turn) * y * ROUNDS[index]]));
              this.show(form);
            });
          }
        };
        // Where not every copy is, the colours of those that are have to fill the place alone.
        if (covered) copies(false);
        copies(true);
      });
    const twice = (form: Form, covered: boolean) => round(round(form, 0, covered), 1, covered);
    const opaque = this.canvas.form(wide, () => {
      this.rect(BLACK, wide);
      this.through(layer);
      this.rect(WHITE, wide);
    });
    const soft = twice(opaque, false);
    const colors = layer.color ? undefined : twice(layer.form, true);
    return this.make(() => {
      this.gs(this.canvas.mask(soft, 'Luminosity'));
      if (colors) this.quietly(() => this.show(colors));
      else this.rect(layer.color!);
    }, layer.color);
  }

  shadow(layer: Layer, dx: number, dy: number, x: number, y: number, color: RGB, opacity: number): Layer {
    const below = this.fade(this.blur(this.move(this.silhouette(layer, color), dx, dy), x, y), opacity);
    return this.stack([below, layer]);
  }

  recolor(layer: Layer, change: Change): Layer {
    const { map, grey } = change;
    if (layer.color) return this.silhouette(layer, map(layer.color));
    if (layer.redraw) return { form: layer.redraw(map), redraw: (next) => layer.redraw!((color) => next(map(color))) };
    // Pictures and the like: greyer is the one change blending can do.
    return grey ? this.tint(layer, [0.5, 0.5, 0.5], grey, 'Saturation') : layer;
  }
}

/** What a filter makes of a colour, and how much greyer that is when it is all it does. */
interface Change {
  map: Recolor;
  grey?: number;
}

const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const fromLinear = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** Rows of a colour matrix: shares of red, green and blue, and what is added. */
function changeOf(rows: number[][], linear = false): Change['map'] {
  return (color) => {
    const from = linear ? color.map(toLinear) : color;
    return rows.map((row) => {
      const value = clamp(row[0] * from[0] + row[1] * from[1] + row[2] * from[2] + row[3]);
      return linear ? fromLinear(value) : value;
    }) as RGB;
  };
}

const saturation = (s: number) => [
  [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0],
  [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0],
  [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s, 0],
];

function turned(degrees: number): number[][] {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return [
    [0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928, 0],
    [0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283, 0],
    [0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072, 0],
  ];
}

// ---- <filter> -----------------------------------------------------------------------

/** What a colour matrix does: a change of the colours, and how much opacity is left. Nothing when it mixes the two. */
function matrixOf(element: XmlElement, linear = true): (Change & { opacity: number }) | undefined {
  const { type = 'matrix', values } = element.attrs;
  const v = numbers(values);
  if (type === 'saturate') {
    const amount = Math.max(0, v[0] ?? 1);
    return { map: changeOf(saturation(amount), linear), grey: amount < 1 ? 1 - amount : undefined, opacity: 1 };
  }
  if (type === 'hueRotate') return { map: changeOf(turned(v[0] ?? 0), linear), opacity: 1 };
  if (type !== 'matrix') return undefined;
  if (!values) return { map: (color) => color, opacity: 1 };
  if (v.length !== 20) return undefined;
  const [red, green, blue, alpha] = [0, 5, 10, 15].map((at) => v.slice(at, at + 5));
  if (alpha.some((value, index) => index !== 3 && Math.abs(value) > 0.001) || !(alpha[3] >= 0 && alpha[3] <= 1)) return undefined;
  // What comes from the opacity counts as added: the drawing is opaque where it is.
  return { map: changeOf([red, green, blue].map((row) => [row[0], row[1], row[2], row[3] + row[4]]), linear), opacity: alpha[3] };
}

/** How much opacity is left, when that is all a component transfer changes. */
function transferOf(element: XmlElement): number | undefined {
  let opacity = 1;
  for (const child of element.children.filter(isElement).filter((one) => one.tag.startsWith('feFunc'))) {
    const { type = 'identity', slope = '1', intercept = '0', tableValues } = child.attrs;
    if (type === 'identity') continue;
    const table = numbers(tableValues);
    const share = type === 'linear' && Number(intercept) === 0 ? Number(slope) : type === 'table' && table.length === 2 && table[0] === 0 ? table[1] : undefined;
    if (child.tag !== 'feFuncA' || share === undefined || !(share >= 0 && share <= 1)) return undefined;
    opacity = share;
  }
  return opacity;
}

const primitives = (filter: XmlElement) => filter.children.filter(isElement).filter((child) => child.tag.startsWith('fe'));

function possible(element: XmlElement): boolean {
  const { attrs } = element;
  switch (element.tag) {
    case 'feGaussianBlur':
    case 'feOffset':
    case 'feFlood':
    case 'feMerge':
    case 'feDropShadow':
      return true;
    case 'feBlend':
      return !attrs.mode || attrs.mode === 'normal' || attrs.mode in BLEND_MODES;
    case 'feComposite':
      return attrs.operator !== 'arithmetic' || (Number(attrs.k1 ?? 0) === 0 && Number(attrs.k2 ?? 0) === -1 && Number(attrs.k3 ?? 0) === 1 && Number(attrs.k4 ?? 0) === 0);
    case 'feColorMatrix':
      return !!matrixOf(element);
    case 'feComponentTransfer':
      return transferOf(element) !== undefined;
    default:
      return false;
  }
}

/** `blur(2px) drop-shadow(...)` as a list. */
const functions = (value: string) => Array.from(value.matchAll(/([\w-]+)\(((?:[^()]|\([^()]*\))*)\)/g), ([, key, inner]) => ({ key: key.toLowerCase(), inner: inner.trim() }));
/** `50%`, `0.5`, or nothing for all of it. */
const amount = (value: string) => Math.max(0, value ? length(value, 1) ?? 1 : 1);

/** The CSS functions that change colours. */
function colorFunction(key: string, inner: string): Change | undefined {
  const a = amount(inner);
  const same = (scale: number, add: number) => changeOf([[scale, 0, 0, add], [0, scale, 0, add], [0, 0, scale, add]]);
  switch (key) {
    case 'grayscale':
      return { map: changeOf(saturation(1 - Math.min(1, a))), grey: Math.min(1, a) };
    case 'saturate':
      return { map: changeOf(saturation(a)), grey: a < 1 ? 1 - a : undefined };
    case 'brightness':
      return { map: same(a, 0) };
    case 'contrast':
      return { map: same(a, 0.5 - a / 2) };
    case 'invert':
      return { map: same(1 - 2 * Math.min(1, a), Math.min(1, a)) };
    case 'hue-rotate': {
      const turn = /^(-?[\d.]+)(deg|rad|turn|grad)?$/.exec(inner);
      return { map: changeOf(turned(Number(turn?.[1] ?? 0) * ({ rad: 180 / Math.PI, turn: 360, grad: 0.9 }[turn?.[2] ?? ''] ?? 1))) };
    }
    case 'sepia': {
      const s = Math.min(1, a);
      const full = [[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]];
      return { map: changeOf(full.map((row, index) => [...row.map((value, column) => value * s + (index === column ? 1 - s : 0)), 0])) };
    }
    default:
      return undefined;
  }
}

/** Whether a `filter` property can be drawn without pixels. `picture` says that there is one in the drawing it is for. */
export function canFilter(value: string, picture: boolean, find: (id: string) => XmlElement | undefined): boolean {
  let drawing = !picture;
  return functions(value).every(({ key, inner }) => {
    if (key === 'url') {
      const filter = find(inner.replace(/["']/g, '').replace(/^#/, ''));
      if (filter?.tag !== 'filter') return true;
      return primitives(filter).every((one, index) => {
        const change = one.tag === 'feColorMatrix' ? matrixOf(one) : undefined;
        // Only the drawing itself, or something in one colour, can be drawn again in other colours.
        const from = one.attrs.in ?? (index ? '' : 'SourceGraphic');
        const constant = change && change.map([0, 0, 0]).join() === change.map([1, 1, 1]).join() && change.map([1, 0, 0]).join() === change.map([0, 0, 1]).join();
        return possible(one) && (!change || !!change.grey || !!constant || from === 'SourceAlpha' || (from === 'SourceGraphic' && drawing));
      });
    }
    const change = colorFunction(key, inner);
    if (change) return drawing || !!change.grey;
    if (key !== 'opacity') drawing = false;
    return ['blur', 'drop-shadow', 'opacity'].includes(key);
  });
}

/** How far a `filter` property reaches beyond the drawing. A `<filter>` says it itself. */
export function reachOf(value: string): number {
  return functions(value).reduce((sum, { key, inner }) => {
    const [a, b, c] = inner.replace(/(?:rgb|hsl)a?\([^)]*\)|#[\da-f]+/gi, ' ').trim().split(/\s+/).map((part) => Math.abs(length(part, 1) ?? 0));
    return sum + (key === 'blur' ? 3 * (a ?? 0) : key === 'drop-shadow' ? Math.max(a ?? 0, b ?? 0) + 3 * (c ?? 0) : 0);
  }, 0);
}

/** Apply the functions of a `filter` property that are not a `<filter>`. */
export function applyFunctions(layers: Layers, source: Source, value: string, current: string): Form {
  let layer: Layer = source;
  for (const { key, inner } of functions(value)) {
    const change = colorFunction(key, inner);
    if (change) layer = layers.recolor(layer, change);
    if (key === 'blur') layer = layers.blur(layer, length(inner || '0', 1) ?? 0, length(inner || '0', 1) ?? 0);
    else if (key === 'opacity') layer = layers.fade(layer, clamp(amount(inner)));
    else if (key === 'drop-shadow') {
      const color = /(?:rgb|hsl)a?\([^)]*\)|#[\da-f]+|\b[a-z]{3,}\b/i.exec(inner)?.[0];
      const [dx = 0, dy = 0, blur = 0] = (color ? inner.replace(color, ' ') : inner).trim().split(/\s+/).map((part) => length(part, 1) ?? 0);
      const [rgb, opacity] = parseColor(color ?? current, current) ?? [BLACK, 1];
      layer = layers.shadow(layer, dx, dy, blur, blur, rgb, opacity);
    }
  }
  return layer.form;
}

/** Apply a `<filter>`. `scale` is what one unit of its numbers is, `styleOf` finds the style of its parts. */
export function applyFilter(layers: Layers, source: Source, filter: XmlElement, scale: [number, number], styleOf: (element: XmlElement) => Style): Form | undefined {
  const graphic: Layer = source;
  const results = new Map<string, Layer>();
  let last: Layer | undefined;
  const input = (key: string | undefined): Layer => {
    if (key === 'SourceAlpha') return layers.silhouette(graphic, BLACK);
    if (key === 'SourceGraphic') return graphic;
    return (key ? results.get(key) : undefined) ?? last ?? graphic;
  };
  const colorOf = (element: XmlElement): [RGB, number] => {
    const style = styleOf(element);
    const [color, opacity] = parseColor(style['flood-color'] ?? '#000', style.color ?? '#000') ?? [BLACK, 1];
    return [color, opacity * clamp(length(style['flood-opacity'], 1) ?? 1)];
  };
  const pair = (value: string | undefined, fallback: string): [number, number] => {
    const [x, y = x] = numbers(value ?? fallback);
    return [Math.max(0, x ?? 0) * scale[0], Math.max(0, y ?? 0) * scale[1]];
  };
  for (const element of primitives(filter)) {
    const { attrs } = element;
    const from = input(attrs.in);
    const offset = (fallback: number): [number, number] => [(length(attrs.dx, 1) ?? fallback) * scale[0], (length(attrs.dy, 1) ?? fallback) * scale[1]];
    let out = from;
    switch (element.tag) {
      case 'feGaussianBlur':
        out = layers.blur(from, ...pair(attrs.stdDeviation, '0'));
        break;
      case 'feOffset':
        out = layers.move(from, ...offset(0));
        break;
      case 'feFlood':
        out = layers.flood(...colorOf(element));
        break;
      case 'feDropShadow':
        out = layers.shadow(from, ...offset(2), ...pair(attrs.stdDeviation, '2'), ...colorOf(element));
        break;
      case 'feMerge':
        out = layers.stack(element.children.filter(isElement).filter((child) => child.tag === 'feMergeNode').map((child) => input(child.attrs.in)));
        break;
      case 'feBlend':
        out = layers.stack([input(attrs.in2), from], BLEND_MODES[attrs.mode]);
        break;
      case 'feComposite': {
        const other = input(attrs.in2);
        if (attrs.operator === 'in') out = layers.inside(from, other);
        else if (attrs.operator === 'out') out = layers.outside(from, other);
        else if (attrs.operator === 'atop') out = layers.stack([other, layers.inside(from, other)]);
        else if (attrs.operator === 'xor') out = layers.stack([layers.outside(other, from), layers.outside(from, other)]);
        // The one sum in use: the second less the first, for shadows on the inside.
        else if (attrs.operator === 'arithmetic') out = layers.outside(other, from);
        else out = layers.stack([other, from]);
        break;
      }
      case 'feColorMatrix': {
        const change = matrixOf(element, styleOf(element)['color-interpolation-filters'] !== 'sRGB');
        // One colour whatever it was: no need to draw it again.
        const one = change && change.map([0, 0, 0]);
        if (change && one!.join() === change.map([1, 1, 1]).join() && one!.join() === change.map([1, 0, 0]).join()) out = layers.silhouette(from, one!, change.opacity);
        else if (change) out = layers.fade(layers.recolor(from, change), change.opacity);
        break;
      }
      case 'feComponentTransfer':
        out = layers.fade(from, transferOf(element) ?? 1);
        break;
      default:
    }
    if (attrs.result) results.set(attrs.result, out);
    last = out;
  }
  return last?.form;
}
