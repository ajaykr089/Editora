/**
 * SVG and CSS filters, without turning the drawing into pixels. PDF has no blur, but it can lay copies of a drawing over
 * each other: each a little aside and weighing the same, they come to what a blur is, a weighted average of the
 * neighbourhood. Copies that keep the lighter or the darker of each other make it thicker or thinner. Everything else is
 * masks and blending, but for noise, which is worked out as a picture, with the light that falls on it. Noise can also push
 * a drawing around, a small piece at a time. What cannot be done (light on the drawing itself, or a drawing pushed around
 * by another) is refused, so the caller can fall back to pixels.
 */

import type { Canvas, Form } from './render.js';
import { name, num } from './serialize.js';
import { BLEND_MODES, clamp, cm, length, numbers, parseColor, type Box, type Style } from './svg-parse.js';
import { blurred, changed, fromLinear, imageOf, lit, partOf, toLinear, turbulence, type Pixels } from './svg-noise.js';
import type { RGB } from './text.js';
import { isElement, type XmlElement } from './xml.js';

/** One result of a filter: a drawing, and its colour when it has only one. */
interface Layer {
  readonly form: Form;
  /** Noise, whose colours can be changed one by one. */
  pixels?: Pixels;
  color?: RGB;
  /** Draws it again in other colours, while it is still a drawing of its own. */
  redraw?: Redraw;
}
type Recolor = (color: RGB) => RGB;
type Redraw = (map: Recolor) => Form;
export type Source = Pick<Layer, 'form' | 'redraw'>;

const BLACK: RGB = [0, 0, 0];
const WHITE: RGB = [1, 1, 1];
/** How far apart the copies are in each round of a blur. */
const ROUNDS = [1.29, 0.58];
/** Into how many pieces at most a drawing is cut to be pushed around. */
const PIECES = 30_000;
/** Pieces that show the same are drawn at once, but only within a part of the drawing: this many to a side. */
const PARTS = 6;

export class Layers {
  /** `density`: pixels to a unit, for noise, and how many are left for all of the drawing. `upright` draws in the page's own direction, as pictures need. */
  constructor(private readonly canvas: Canvas, readonly region: Box, private readonly density: { scale: number; left: number }, private readonly upright: (draw: () => void) => void = (draw) => draw()) {}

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

  /**
   * Thicker (or thinner) by x and y: at every place the most (or least) there is around it. The places are those of three
   * rounds of four copies, 64 in all, each round half as far apart as the one before.
   */
  spread(layer: Layer, x: number, y: number, thinner: boolean): Layer {
    const [left, top, right, bottom] = this.region;
    const wide: Box = [left - 2 * x, top - 2 * y, right + 2 * x, bottom + 2 * y];
    const mode = this.canvas.state({ BM: name(thinner ? 'Darken' : 'Lighten') });
    const rounds = (form: Form): Form =>
      [4, 2, 1].reduce(
        (from, part) =>
          this.canvas.form(wide, () => {
            // The first has nothing below it to compare with, and some readers take nothing for black.
            let first = true;
            for (const dx of x ? [-1, 1] : [0]) {
              for (const dy of y ? [-1, 1] : [0]) {
                this.own(() => {
                  if (!first) this.gs(mode);
                  first = false;
                  this.canvas.raw(cm([1, 0, 0, 1, (dx * x * part) / 7, (dy * y * part) / 7]));
                  this.show(from);
                });
              }
            }
          }),
        form,
      );
    const shape = rounds(
      this.canvas.form(wide, () => {
        this.rect(BLACK, wide);
        this.through(layer);
        this.rect(WHITE, wide);
      }),
    );
    const colors = layer.color ? undefined : rounds(layer.form);
    return this.make(() => {
      this.gs(this.canvas.mask(shape, 'Luminosity'));
      if (colors) this.quietly(() => this.show(colors));
      else this.rect(layer.color!);
    }, layer.color);
  }

  noise(attrs: Record<string, string>, area: Box, linear: boolean): Layer {
    const pixels = turbulence(attrs, area, this.density.scale, linear, this.density.left / 3);
    this.density.left -= pixels.width * pixels.height;
    return this.pixels(pixels, area);
  }

  /** Pixels that fill the area, made into a picture when they are shown. */
  pixels(pixels: Pixels, area = this.region): Layer {
    let form: Form | undefined;
    const make = () => this.make(() => {
      const picture = imageOf(pixels);
      this.upright(() => this.canvas.image(picture, area[0], area[1], area[2] - area[0], area[3] - area[1]));
    }).form;
    return {
      pixels,
      get form() {
        return (form ??= make());
      },
    };
  }

  /** A drawing in the colours of another, where both are: the one product of two layers that blending has. */
  product(light: Layer, layer: Layer): Layer {
    return this.stack([layer, this.inside(light, layer)], 'Multiply');
  }

  /**
   * Every place shows what is a little aside, by as much as two colours of the noise say. The drawing is laid down once for
   * each of the distances there are, cut to the pieces that need it.
   */
  displace(layer: Layer, map: Pixels, area: Box, [x, y]: [number, number], [scaleX, scaleY]: [number, number]): Layer {
    const [left, top, right, bottom] = this.region;
    const side = Math.max(0.75 / this.density.scale, Math.sqrt(((right - left) * (bottom - top)) / PIECES));
    const [columns, rows] = [Math.ceil((right - left) / side), Math.ceil((bottom - top) / side)];
    // Finer than a piece makes no difference to the eye.
    const fine = Math.max(side, Math.max(Math.abs(scaleX), Math.abs(scaleY)) / 24);
    const translucent = this.canvas.translucent(layer.form);
    // Where things lie over each other they have to become one before they are cut, or what is below would show at the
    // edges of the pieces. That takes readers longer, the more so the larger it is.
    const group = translucent || !this.canvas.single(layer.form);
    const groups = new Map<string, { dx: number; dy: number; part: number; pieces: Box[] }>();
    const value = (px: number, py: number, part: number) => {
      const column = Math.floor(((px - area[0]) / (area[2] - area[0])) * map.width);
      const row = Math.floor(((py - area[1]) / (area[3] - area[1])) * map.height);
      return part < 0 || column < 0 || row < 0 || column >= map.width || row >= map.height ? 0 : map.data[(row * map.width + column) * 4 + part];
    };
    for (let row = 0; row < rows; row += 1) {
      let last: { key: string; piece: Box } | undefined;
      for (let column = 0; column < columns; column += 1) {
        const [px, py] = [left + (column + 0.5) * side, top + (row + 0.5) * side];
        const [dx, dy] = [Math.round((scaleX * (value(px, py, x) - 0.5)) / fine) * fine, Math.round((scaleY * (value(px, py, y) - 0.5)) / fine) * fine];
        const part = group ? Math.floor((row / rows) * PARTS) * PARTS + Math.floor((column / columns) * PARTS) : 0;
        const key = `${num(dx)} ${num(dy)} ${part}`;
        if (last?.key === key) {
          last.piece[2] += side;
          continue;
        }
        const piece: Box = [left + column * side, top + row * side, side, side];
        last = { key, piece };
        const same = groups.get(key);
        if (same) same.pieces.push(piece);
        else groups.set(key, { dx, dy, part, pieces: [piece] });
      }
    }
    const [wide, tall] = [(right - left) / PARTS, (bottom - top) / PARTS];
    /** What pieces in a part of the drawing may show: that part and as far around it as they are moved. */
    const around = (form: Form, part: number): Form => {
      const [x, y] = [left + (part % PARTS) * wide, top + Math.floor(part / PARTS) * tall];
      const [reachX, reachY] = [Math.abs(scaleX) / 2 + 2 * side, Math.abs(scaleY) / 2 + 2 * side];
      return this.canvas.form([x - reachX, y - reachY, x + wide + reachX, y + tall + reachY].map((value) => Number(num(value))), () => this.show(form));
    };
    /** `aloud`: the text in it is there to be read, once. */
    const cut = (form: Form, aloud: boolean) => {
      const parts = new Map<number, Form>();
      if (group) for (const { part } of groups.values()) if (!parts.has(part)) parts.set(part, around(form, part));
      return this.canvas.form(this.region, () => {
        let first = aloud;
        for (const { dx, dy, part, pieces } of groups.values()) {
          const draw = () => this.own(() => {
            // A little over their edges, or thin lines would show between them.
            this.canvas.raw(`${pieces.map(([px, py, wide, tall]) => `${num(px)} ${num(py)} ${num(wide + side * 0.4)} ${num(tall + side * 0.4)} re`).join('\n')} W n`);
            this.canvas.raw(cm([1, 0, 0, 1, -dx, -dy]));
            this.show(parts.get(part) ?? form);
          });
          if (first || !aloud) draw();
          else this.quietly(draw);
          first = false;
        }
      });
    };
    if (!translucent) return { form: cut(this.canvas.repeat(layer.form, 1, false), true), color: layer.color };
    // Where pieces lie over each other, what is half transparent would be less so. The opacity is a mask, then, whose
    // pieces are opaque, and the colours below it are laid over each other until they are as good as opaque.
    const white = layer.redraw?.(() => WHITE);
    const shape = cut(
      this.canvas.form(this.region, () => {
        this.rect(BLACK);
        if (white) this.show(this.canvas.repeat(white, 1, false));
        else {
          this.through(layer);
          this.rect(WHITE);
        }
      }, false),
      false,
    );
    const colors = layer.color ? undefined : cut(this.canvas.repeat(layer.form, 12, false), false);
    return this.make(() => {
      if (colors) {
        this.own(() => {
          this.canvas.raw('0 0 0 0 re W n');
          this.show(layer.form);
        });
      }
      this.gs(this.canvas.mask(this.canvas.form(this.region, () => this.quietly(() => this.show(shape))), 'Luminosity'));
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
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)].map(Math.fround);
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

/** The whole matrix, four rows of five, for pixels: there, colours and opacity may mix. */
function rowsOf({ attrs }: XmlElement): number[][] {
  const v = numbers(attrs.values);
  const opaque = [0, 0, 0, 1, 0];
  const colors = (rows: number[][]) => [...rows.map((row) => [row[0], row[1], row[2], 0, 0]), opaque];
  if (attrs.type === 'saturate') return colors(saturation(Math.max(0, v[0] ?? 1)));
  if (attrs.type === 'hueRotate') return colors(turned(v[0] ?? 0));
  if (attrs.type === 'luminanceToAlpha') return [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0, 0, 0, 0, 0], [0.2125, 0.7154, 0.0721, 0, 0]];
  return v.length === 20 ? [0, 5, 10, 15].map((at) => v.slice(at, at + 5)) : colors(saturation(1));
}

/** What a component transfer makes of red, green, blue and opacity. */
function curvesOf(element: XmlElement): Array<(value: number) => number> {
  return ['R', 'G', 'B', 'A'].map((channel) => {
    const { type, slope, intercept, amplitude, exponent, offset, tableValues } = element.children.filter(isElement).filter((child) => child.tag === `feFunc${channel}`).pop()?.attrs ?? {};
    const number = (value: string | undefined, fallback: number) => (value === undefined ? fallback : Number(value) || 0);
    const table = numbers(tableValues);
    if (type === 'linear') return (value) => value * number(slope, 1) + number(intercept, 0);
    if (type === 'gamma') return (value) => number(amplitude, 1) * Math.fround(value ** number(exponent, 1)) + number(offset, 0);
    if (type === 'discrete' && table.length) return (value) => table[Math.min(table.length - 1, Math.floor(value * table.length))];
    if (type === 'table' && table.length) {
      return (value) => {
        const at = Math.min(table.length - 1, Math.floor(value * (table.length - 1)));
        return table[at] + (value * (table.length - 1) - at) * ((table[at + 1] ?? table[at]) - table[at]);
      };
    }
    return (value) => value;
  });
}

const primitives = (filter: XmlElement) => filter.children.filter(isElement).filter((child) => child.tag.startsWith('fe'));

const sums = (attrs: Record<string, string>) => ['k1', 'k2', 'k3', 'k4'].map((key) => Number(attrs[key] ?? 0)).join();

function possible(element: XmlElement): boolean {
  const { attrs } = element;
  switch (element.tag) {
    case 'feGaussianBlur':
    case 'feOffset':
    case 'feFlood':
    case 'feMerge':
    case 'feDropShadow':
    case 'feMorphology':
    case 'feTurbulence':
    case 'feDisplacementMap':
      return true;
    case 'feBlend':
      return !attrs.mode || attrs.mode === 'normal' || attrs.mode in BLEND_MODES;
    case 'feComposite':
      return attrs.operator !== 'arithmetic' || ['0,-1,1,0', '1,0,0,0'].includes(sums(attrs));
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
      /** Results that are noise, and whether the last one is. */
      const noise = new Set<string>();
      const named = new Set<string>();
      let last = false;
      return primitives(filter).every((one, index) => {
        const { in: key, result } = one.attrs;
        const isNoise = (key: string | undefined) => (key ? noise.has(key) || (last && !named.has(key) && !/^Source/.test(key)) : last);
        const pixels = isNoise(key);
        if (one.tag === 'feDisplacementMap' && !isNoise(one.attrs.in2)) return false;
        last = one.tag === 'feTurbulence' || (pixels && /^fe(?:ColorMatrix|ComponentTransfer|GaussianBlur|DiffuseLighting|SpecularLighting)$/.test(one.tag));
        if (result) {
          named.add(result);
          if (last) noise.add(result);
          else noise.delete(result);
        }
        if (last) return true;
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
  /** Where noise is. */
  const areas = new Map<Layer, Box>();
  const linear = (element: XmlElement) => styleOf(element)['color-interpolation-filters'] !== 'sRGB';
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
    const keep = (pixels: Pixels, area: Box) => {
      out = layers.pixels(pixels, area);
      areas.set(out, area);
    };
    switch (element.tag) {
      case 'feGaussianBlur':
        if (from.pixels) {
          const area = areas.get(from)!;
          const [x, y] = pair(attrs.stdDeviation, '0');
          keep(blurred(from.pixels, (x * from.pixels.width) / (area[2] - area[0]), (y * from.pixels.height) / (area[3] - area[1]), linear(element)), area);
        } else out = layers.blur(from, ...pair(attrs.stdDeviation, '0'));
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
        else if (attrs.operator === 'arithmetic') out = sums(attrs) === '1,0,0,0' ? layers.product(from, other) : layers.outside(other, from);
        else out = layers.stack([other, from]);
        break;
      }
      case 'feMorphology': {
        const [x, y] = pair(attrs.radius, '0');
        if (x > 0 || y > 0) out = layers.spread(from, x, y, attrs.operator !== 'dilate');
        break;
      }
      case 'feTurbulence': {
        const own = [attrs.x, attrs.y, attrs.width, attrs.height].map((value) => (filter.attrs.primitiveUnits === 'objectBoundingBox' ? undefined : length(value, 0)));
        const { region } = layers;
        const [x, y] = [own[0] ?? region[0], own[1] ?? region[1]];
        const area: Box = [Math.max(region[0], x), Math.max(region[1], y), Math.min(region[2], own[2] === undefined ? region[2] : x + own[2]), Math.min(region[3], own[3] === undefined ? region[3] : y + own[3])];
        out = area[2] > area[0] && area[3] > area[1] ? layers.noise(attrs, area, linear(element)) : layers.flood(BLACK, 0);
        areas.set(out, area);
        break;
      }
      case 'feDiffuseLighting':
      case 'feSpecularLighting': {
        const source = element.children.filter(isElement).find((child) => /^fe(?:Distant|Point|Spot)Light$/.test(child.tag));
        if (!from.pixels || !source) break;
        const style = styleOf(element);
        const [color] = parseColor(style['lighting-color'] ?? '#fff', style.color ?? '#000') ?? [WHITE];
        const number = (value: string | undefined) => (Number.isFinite(Number(value ?? 1)) ? Number(value ?? 1) : 1);
        const shine = element.tag === 'feSpecularLighting';
        keep(
          lit(from.pixels, areas.get(from)!, { kind: source.tag, attrs: source.attrs, color, height: number(attrs.surfaceScale), strength: Math.max(0, number(shine ? attrs.specularConstant : attrs.diffuseConstant)), shine: shine ? Math.max(1, Math.min(128, number(attrs.specularExponent))) : undefined }, linear(element)),
          areas.get(from)!,
        );
        break;
      }
      case 'feDisplacementMap': {
        const map = input(attrs.in2);
        const by = Number(attrs.scale ?? 0) || 0;
        if (!map.pixels || !by) break;
        out = layers.displace(from, changed(map.pixels, linear(element), (a, b) => b.set(a)), areas.get(map)!, [partOf(attrs.xChannelSelector), partOf(attrs.yChannelSelector)], [by * scale[0], by * scale[1]]);
        break;
      }
      case 'feColorMatrix': {
        if (from.pixels) {
          const rows = rowsOf(element);
          keep(changed(from.pixels, linear(element), (a, b) => rows.forEach((row, at) => (b[at] = row[0] * a[0] + row[1] * a[1] + row[2] * a[2] + row[3] * a[3] + row[4]))), areas.get(from)!);
          break;
        }
        const change = matrixOf(element, linear(element));
        // One colour whatever it was: no need to draw it again.
        const one = change && change.map([0, 0, 0]);
        if (change && one!.join() === change.map([1, 1, 1]).join() && one!.join() === change.map([1, 0, 0]).join()) out = layers.silhouette(from, one!, change.opacity);
        else if (change) out = layers.fade(layers.recolor(from, change), change.opacity);
        break;
      }
      case 'feComponentTransfer':
        if (from.pixels) {
          const curves = curvesOf(element);
          keep(changed(from.pixels, linear(element), (a, b) => curves.forEach((curve, at) => (b[at] = curve(a[at])))), areas.get(from)!);
          break;
        }
        out = layers.fade(from, transferOf(element) ?? 1);
        break;
      default:
    }
    if (attrs.result) results.set(attrs.result, out);
    last = out;
  }
  return last?.form;
}
