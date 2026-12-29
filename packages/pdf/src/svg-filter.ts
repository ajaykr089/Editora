/**
 * SVG and CSS filters, without turning the drawing into pixels. PDF has no blur, but it can lay copies of a drawing over
 * each other: each a little aside and weighing the same, they come to what a blur is, a weighted average of the
 * neighbourhood. Copies that keep the lighter or the darker of each other make it thicker or thinner. Everything else is
 * masks and blending, but for noise, which is worked out as a picture, with the light that falls on it. What PDF has
 * nothing for (light on a drawing, pushing it around, mixing colours with opacity) is worked out on its pixels, which
 * `svg-steps` makes. That is loaded only for filters with such a step, and only that step becomes a picture.
 */

import type { Canvas, Form } from './render.js';
import { name, num } from './serialize.js';
import { BLEND_MODES, clamp, cm, length, numbers, parseColor, type Box, type Style } from './svg-parse.js';
import type * as Steps from './svg-steps.js';
import type { StoredForm } from './render.js';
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

  /** Nothing outside a box. */
  crop(layer: Layer, box: Box): Layer {
    return this.make(() => {
      this.canvas.raw(`${num(box[0])} ${num(box[1])} ${num(box[2] - box[0])} ${num(box[3] - box[1])} re W n`);
      this.show(layer.form);
    }, layer.color);
  }

  /** The words of a drawing that is not itself to be seen: they can still be found, copied and read out. */
  withWords(layer: Layer, source: Layer): Layer {
    if (!this.speaks(source.form) || this.speaks(layer.form)) return layer;
    return this.make(() => {
      this.own(() => {
        this.canvas.raw('0 0 0 0 re W n');
        this.show(source.form);
      });
      this.show(layer.form);
    }, layer.color);
  }

  private speaks({ key }: Form): boolean {
    const forms = new Map(Array.from(this.canvas.fonts.forms.values(), (form) => [form.key, form]));
    const seen = new Set<string>();
    const look = (form: StoredForm | undefined): boolean => {
      if (!form || seen.has(form.key)) return false;
      seen.add(form.key);
      const aloud = form.content.replace(/\/Span <<\/ActualText \(\)>> BDC[^]*?\nEMC/g, '');
      return /\bT[jJ]\b/.test(aloud) || Array.from(aloud.matchAll(/\/(X\d+) Do/g)).some(([, name]) => look(forms.get(name)));
    };
    return look(forms.get(key));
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

/** Filters mix amounts of light, and PDF the steps of a screen. For these ways to mix that comes to the same. */
const SAME_IN_LIGHT = new Set(['normal', 'multiply', 'darken', 'lighten']);

/** Whether a step can be drawn. */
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
    case 'feImage':
      return true;
    case 'feBlend':
      return SAME_IN_LIGHT.has(attrs.mode ?? 'normal') || !(attrs.mode in BLEND_MODES) || attrs['color-interpolation-filters'] === 'sRGB';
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

/** Whether a `filter` property has a step that needs the pixels of the drawing. `picture` says that there is one in it. */
export function needsPixels(value: string, picture: boolean, find: (id: string) => XmlElement | undefined): boolean {
  let drawing = !picture;
  return !functions(value).every(({ key, inner }) => {
    if (key === 'url') {
      const filter = find(inner.replace(/["']/g, '').replace(/^#/, ''));
      if (filter?.tag !== 'filter') return true;
      /** Results that are noise, and whether the last one is. */
      const noise = new Set<string>();
      const named = new Set<string>();
      let last = false;
      return primitives(filter).every((one, index) => {
        const { in: key, result } = one.attrs;
        const pixels = key ? noise.has(key) || (last && !named.has(key) && !/^Source/.test(key)) : last;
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
        return possible(one) && (!change || !!change.grey || constant(change) || from === 'SourceAlpha' || (from === 'SourceGraphic' && drawing));
      });
    }
    const change = colorFunction(key, inner);
    if (change) return drawing || !!change.grey;
    if (key !== 'opacity') drawing = false;
    return true;
  });
}

/** One colour whatever it was. */
const constant = ({ map }: Change) => map([0, 0, 0]).join() === map([1, 1, 1]).join() && map([1, 0, 0]).join() === map([0, 0, 1]).join();

/** How far a `filter` property reaches beyond the drawing. A `<filter>` says it itself. */
export function reachOf(value: string): number {
  return functions(value).reduce((sum, { key, inner }) => {
    const [a, b, c] = inner.replace(/(?:rgb|hsl)a?\([^)]*\)|#[\da-f]+/gi, ' ').trim().split(/\s+/).map((part) => Math.abs(length(part, 1) ?? 0));
    return sum + (key === 'blur' ? 3 * (a ?? 0) : key === 'drop-shadow' ? Math.max(a ?? 0, b ?? 0) + 3 * (c ?? 0) : 0);
  }, 0);
}

/** What the steps on pixels need: `scale` pixels to a unit, and of a screen `css`, with so many `left` for all of the drawing. */
export interface Tools {
  steps: typeof Steps;
  scale: number;
  css: number;
  room: { left: number };
  /** Only find out whether it can be done. */
  dry: boolean;
}

/** Enough for half a page of a printed book. */
const MOST_PIXELS = 1_000_000;

/** The pixels of the results of a filter, each worked out when something asks for it. They are all of the same place. */
class Twins {
  private known = new Map<Layer, () => Pixels>();
  private source?: Pixels;
  width = 1;
  height = 1;

  constructor(private readonly canvas: Canvas, private readonly region: Box, private readonly graphic: Layer, private readonly tools: Tools) {}

  get steps(): typeof Steps {
    return this.tools.steps;
  }

  /** The drawing, painted at a size that can be done. */
  private start(): Pixels {
    if (this.source) return this.source;
    const { steps, scale, room, dry } = this.tools;
    if (!steps.canPaint(this.canvas.fonts, this.graphic.form)) throw new steps.PaintError('not to be painted');
    if (dry) return (this.source = { width: 1, height: 1, data: new Float32Array(4), linear: false });
    const [wide, tall] = [this.region[2] - this.region[0], this.region[3] - this.region[1]];
    let size = Math.min(scale, Math.sqrt(Math.min(MOST_PIXELS, Math.max(20_000, room.left / 3)) / (wide * tall)));
    for (let tries = 0; ; tries += 1) {
      [this.width, this.height] = [Math.max(1, Math.ceil(wide * size)), Math.max(1, Math.ceil(tall * size))];
      try {
        this.source = steps.paint(this.canvas.fonts, this.graphic.form, this.region, this.width, this.height);
        room.left -= this.width * this.height;
        return this.source;
      } catch (error) {
        if (!(error instanceof steps.PaintError) || tries > 3) throw error;
        size /= 2;
      }
    }
  }

  /** The pixels of another drawing in the same place. */
  picture(form: Form | undefined): Pixels {
    const { steps, dry } = this.tools;
    const like = this.start();
    if (!form || dry) {
      if (form && !steps.canPaint(this.canvas.fonts, form)) throw new steps.PaintError('not to be painted');
      return steps.flood(like, BLACK, 0);
    }
    return steps.paint(this.canvas.fonts, form, this.region, this.width, this.height);
  }

  set(layer: Layer, make: () => Pixels): void {
    let made: Pixels | undefined;
    this.known.set(layer, () => (made ??= make()));
  }

  of(layer: Layer): Pixels {
    const source = this.start();
    if (layer === this.graphic) return source;
    const make = this.known.get(layer);
    if (!make) throw new this.steps.PaintError('no pixels');
    return make();
  }

  /** Noise has pixels of its own. */
  placed(pixels: Pixels, area: Box): Pixels {
    this.start();
    return this.steps.placed(pixels, area, this.region, this.width, this.height);
  }

  x(value: number): number {
    return (value * this.width) / (this.region[2] - this.region[0]);
  }
  y(value: number): number {
    return (value * this.height) / (this.region[3] - this.region[1]);
  }
  box([left, top, right, bottom]: Box): Box {
    return [this.x(left - this.region[0]), this.y(top - this.region[1]), this.x(right - this.region[0]), this.y(bottom - this.region[1])];
  }
  /** How many pixels there are to one of a screen: how far apart the neighbours are that light and the like look at. */
  get apart(): [number, number] {
    return [Math.max(1, Math.round(this.x(1 / this.tools.css))), Math.max(1, Math.round(this.y(1 / this.tools.css)))];
  }
}

/** Apply the functions of a `filter` property that are not a `<filter>`. */
export function applyFunctions(layers: Layers, source: Source, value: string, current: string, canvas: Canvas, tools?: Tools): Form {
  let layer: Layer = source;
  const twins = tools && new Twins(canvas, layers.region, layer, tools);
  const next = (out: Layer, make: (from: Pixels, twins: Twins) => Pixels) => {
    const from = layer;
    twins?.set(out, () => make(twins.of(from), twins));
    layer = out;
  };
  for (const { key, inner } of functions(value)) {
    const change = colorFunction(key, inner);
    if (change) {
      const make = (from: Pixels) => changed(from, false, (a, b) => {
        b.set(change.map([a[0], a[1], a[2]]));
        b[3] = a[3];
      });
      if (twins && !layer.color && !layer.redraw && !change.grey) next(layers.pixels(make(twins.of(layer))), make);
      else next(layers.recolor(layer, change), make);
    }
    if (key === 'blur') {
      const size = length(inner || '0', 1) ?? 0;
      next(layers.blur(layer, size, size), (from, t) => t.steps.blur(from, t.x(size), t.y(size), false));
    } else if (key === 'opacity') {
      const opacity = clamp(amount(inner));
      next(layers.fade(layer, opacity), (from) => changed(from, false, (a, b) => b.set([a[0], a[1], a[2], a[3] * opacity])));
    } else if (key === 'drop-shadow') {
      const color = /(?:rgb|hsl)a?\([^)]*\)|#[\da-f]+|\b[a-z]{3,}\b/i.exec(inner)?.[0];
      const [dx = 0, dy = 0, blur = 0] = (color ? inner.replace(color, ' ') : inner).trim().split(/\s+/).map((part) => length(part, 1) ?? 0);
      const [rgb, opacity] = parseColor(color ?? current, current) ?? [BLACK, 1];
      next(layers.shadow(layer, dx, dy, blur, blur, rgb, opacity), (from) => shadowOf(twins!, from, [dx, dy], [blur, blur], rgb, opacity, false));
    }
  }
  return layers.withWords(layer, source).form;
}

function shadowOf(twins: Twins, from: Pixels, [dx, dy]: [number, number], [x, y]: [number, number], color: RGB, opacity: number, light: boolean): Pixels {
  const { steps } = twins;
  const below = steps.blur(steps.move(steps.silhouette(from, color, opacity), twins.x(dx), twins.y(dy)), twins.x(x), twins.y(y), light);
  return steps.composite(from, below, light);
}

/** What the filter is for: the box of the element, and how to draw what an `feImage` shows. */
export interface Place {
  box?: Box;
  picture(element: XmlElement, area: Box): Form | undefined;
}

/** Apply a `<filter>`. `scale` is what one unit of its numbers is, `styleOf` finds the style of its parts. */
export function applyFilter(layers: Layers, source: Source, filter: XmlElement, scale: [number, number], styleOf: (element: XmlElement) => Style, canvas: Canvas, place: Place, tools?: Tools): Form | undefined {
  const graphic: Layer = source;
  const { region } = layers;
  const twins = tools && new Twins(canvas, region, graphic, tools);
  const results = new Map<string, Layer>();
  /** Where results are, when not everywhere: noise, and what was cut. */
  const areas = new Map<Layer, Box>();
  const linear = (element: XmlElement) => styleOf(element)['color-interpolation-filters'] !== 'sRGB';
  let last: Layer | undefined;
  let alpha: Layer | undefined;
  const input = (key: string | undefined): Layer => {
    if (key === 'SourceAlpha') {
      if (!alpha) {
        alpha = layers.silhouette(graphic, BLACK);
        twins?.set(alpha, () => twins.steps.silhouette(twins.of(graphic), BLACK));
      }
      return alpha;
    }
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
  /** The part of the region a step says it is for. */
  const areaOf = ({ attrs }: XmlElement): Box | undefined => {
    const keys = ['x', 'y', 'width', 'height'];
    if (keys.every((key) => attrs[key] === undefined)) return undefined;
    const shares = filter.attrs.primitiveUnits === 'objectBoundingBox';
    const [x, y, width, height] = keys.map((key, index) => {
      const across = index % 2;
      const whole = region[across + 2] - region[across];
      const value = attrs[key];
      if (value === undefined) return index < 2 ? region[across] : undefined;
      if (shares) return (length(value, 1) ?? 0) * scale[across] + (index < 2 ? place.box?.[across] ?? 0 : 0);
      return length(value, whole) ?? 0;
    });
    const right = width === undefined ? region[2] : x! + Math.max(0, width);
    const bottom = height === undefined ? region[3] : y! + Math.max(0, height);
    return [Math.max(region[0], Math.min(region[2], x!)), Math.max(region[1], Math.min(region[3], y!)), Math.max(region[0], Math.min(region[2], right)), Math.max(region[1], Math.min(region[3], bottom))];
  };

  for (const element of primitives(filter)) {
    const { attrs } = element;
    const from = input(attrs.in);
    const light = linear(element);
    const offset = (fallback: number): [number, number] => [(length(attrs.dx, 1) ?? fallback) * scale[0], (length(attrs.dy, 1) ?? fallback) * scale[1]];
    let own = areaOf(element);
    let out = from;
    /** A picture that stands for a result, of all of the region or, for noise, of its place. */
    const keep = (pixels: Pixels, area: Box = region) => {
      out = layers.pixels(pixels, area);
      if (area !== region) areas.set(out, area);
      twins?.set(out, () => twins.placed(pixels, area));
    };
    /** The result as a drawing, and how its pixels come about if they are asked for. */
    const drawn = (layer: Layer, make: (twins: Twins) => Pixels) => {
      // The drawing itself may come out as it was; what is known of it stays.
      out = layer === graphic || layer === from ? { ...layer, form: layer.form } : layer;
      const area = layer === from && areas.get(from);
      if (area) areas.set(out, area);
      twins?.set(out, () => make(twins));
    };
    /** The result as pixels: there is no other way. */
    const painted = (make: (twins: Twins) => Pixels) => {
      if (!twins) throw new Error('pixels were not expected');
      keep(make(twins));
    };
    const noise = from.pixels && areas.get(from);
    /** Changing pixels that are there already is better than drawing the picture of them many times. */
    const flat = !!from.pixels && !!twins;

    switch (element.tag) {
      case 'feGaussianBlur': {
        const [x, y] = pair(attrs.stdDeviation, '0');
        const make = (t: Twins) => t.steps.blur(t.of(from), t.x(x), t.y(y), light);
        if (flat) painted(make);
        else if (from.pixels) {
          const area = noise ?? region;
          keep(blurred(from.pixels, (x * from.pixels.width) / (area[2] - area[0]), (y * from.pixels.height) / (area[3] - area[1]), light), area);
        } else drawn(layers.blur(from, x, y), make);
        break;
      }
      case 'feOffset': {
        const [dx, dy] = offset(0);
        drawn(layers.move(from, dx, dy), (t) => t.steps.move(t.of(from), t.x(dx), t.y(dy)));
        break;
      }
      case 'feFlood': {
        const [color, opacity] = colorOf(element);
        drawn(layers.flood(color, opacity), (t) => t.steps.flood(t.of(graphic), color, opacity));
        break;
      }
      case 'feDropShadow': {
        const [by, size, [color, opacity]] = [offset(2), pair(attrs.stdDeviation, '2'), colorOf(element)];
        drawn(layers.shadow(from, ...by, ...size, color, opacity), (t) => shadowOf(t, t.of(from), by, size, color, opacity, light));
        break;
      }
      case 'feMerge': {
        const all = element.children.filter(isElement).filter((child) => child.tag === 'feMergeNode').map((child) => input(child.attrs.in));
        drawn(layers.stack(all), (t) => all.reduce((below, layer) => t.steps.composite(t.of(layer), below, light), t.steps.flood(t.of(graphic), BLACK, 0)));
        break;
      }
      case 'feBlend': {
        const other = input(attrs.in2);
        const mode = BLEND_MODES[attrs.mode];
        const make = (t: Twins) => t.steps.blend(t.of(from), t.of(other), light, mode ?? 'Normal');
        if (twins && light && !SAME_IN_LIGHT.has(attrs.mode ?? 'normal')) painted(make);
        else drawn(layers.stack([other, from], mode), make);
        break;
      }
      case 'feComposite': {
        const other = input(attrs.in2);
        const { operator } = attrs;
        const make = (t: Twins) => t.steps.composite(t.of(from), t.of(other), light, operator, ['k1', 'k2', 'k3', 'k4'].map((key) => Number(attrs[key]) || 0));
        if (operator === 'in') drawn(layers.inside(from, other), make);
        else if (operator === 'out') drawn(layers.outside(from, other), make);
        else if (operator === 'atop') drawn(layers.stack([other, layers.inside(from, other)]), make);
        else if (operator === 'xor') drawn(layers.stack([layers.outside(other, from), layers.outside(from, other)]), make);
        else if (operator === 'arithmetic' && sums(attrs) === '1,0,0,0' && !twins) drawn(layers.product(from, other), make);
        // The one sum in use for drawings: the second less the first, for shadows on the inside.
        else if (operator === 'arithmetic' && sums(attrs) === '0,-1,1,0' && !twins) drawn(layers.outside(other, from), make);
        else if (operator === 'arithmetic' || operator === 'lighter') painted(make);
        else drawn(layers.stack([other, from]), make);
        break;
      }
      case 'feMorphology': {
        const [x, y] = pair(attrs.radius, '0');
        const thinner = attrs.operator !== 'dilate';
        const make = (t: Twins) => t.steps.spread(t.of(from), t.x(x), t.y(y), thinner, light);
        if (!(x > 0 || y > 0)) drawn(from, (t) => t.of(from));
        else if (flat) painted(make);
        else drawn(layers.spread(from, x, y, thinner), make);
        break;
      }
      case 'feTurbulence': {
        const area = own ?? region;
        own = undefined;
        if (area[2] > area[0] && area[3] > area[1]) keep(layers.noise(attrs, area, light).pixels!, area === region ? region.slice() as Box : area);
        else drawn(layers.flood(BLACK, 0), (t) => t.steps.flood(t.of(graphic), BLACK, 0));
        break;
      }
      case 'feDiffuseLighting':
      case 'feSpecularLighting': {
        const lamp = element.children.filter(isElement).find((child) => /^fe(?:Distant|Point|Spot)Light$/.test(child.tag));
        const style = styleOf(element);
        const [color] = parseColor(style['lighting-color'] ?? '#fff', style.color ?? '#000') ?? [WHITE];
        const number = (value: string | undefined) => (Number.isFinite(Number(value ?? 1)) ? Number(value ?? 1) : 1);
        const shine = element.tag === 'feSpecularLighting';
        if (!lamp) {
          drawn(layers.flood(BLACK, 0), (t) => t.steps.flood(t.of(graphic), BLACK, 0));
          break;
        }
        const how = {
          kind: lamp.tag,
          attrs: lamp.attrs,
          color,
          height: number(attrs.surfaceScale),
          strength: Math.max(0, number(shine ? attrs.specularConstant : attrs.diffuseConstant)),
          shine: shine ? Math.max(1, Math.min(128, number(attrs.specularExponent))) : undefined,
        };
        if (from.pixels && noise) keep(lit(from.pixels, noise, how, light), noise);
        else painted((t) => lit(t.of(from), region, how, light, t.apart));
        break;
      }
      case 'feDisplacementMap': {
        const map = input(attrs.in2);
        const by = Number(attrs.scale ?? 0) || 0;
        const parts: [number, number] = [partOf(attrs.xChannelSelector), partOf(attrs.yChannelSelector)];
        if (!by) drawn(from, (t) => t.of(from));
        else if (twins?.steps.canPaint(canvas.fonts, graphic.form)) painted((t) => t.steps.displace(t.of(from), t.of(map), parts, [t.x(by * scale[0]), t.y(by * scale[1])], light));
        // Letters of the fonts every reader has cannot be painted here, but they can be drawn in pieces.
        else if (map.pixels) out = layers.displace(from, changed(map.pixels, light, (a, b) => b.set(a)), areas.get(map) ?? region, parts, [by * scale[0], by * scale[1]]);
        else painted((t) => t.of(from));
        break;
      }
      case 'feColorMatrix': {
        const rows = rowsOf(element);
        const matrix = (pixels: Pixels) => changed(pixels, light, (a, b) => rows.forEach((row, at) => (b[at] = row[0] * a[0] + row[1] * a[1] + row[2] * a[2] + row[3] * a[3] + row[4])));
        if (from.pixels) {
          keep(matrix(from.pixels), noise || region);
          break;
        }
        const change = matrixOf(element, light);
        if (change && constant(change)) drawn(layers.silhouette(from, change.map(BLACK), change.opacity), (t) => matrix(t.of(from)));
        else if (change && (change.grey || from.color || from.redraw || !twins)) drawn(layers.fade(layers.recolor(from, change), change.opacity), (t) => matrix(t.of(from)));
        else painted((t) => matrix(t.of(from)));
        break;
      }
      case 'feComponentTransfer': {
        const curves = curvesOf(element);
        const transfer = (pixels: Pixels) => changed(pixels, light, (a, b) => curves.forEach((curve, at) => (b[at] = curve(a[at]))));
        const opacity = transferOf(element);
        if (from.pixels) keep(transfer(from.pixels), noise || region);
        else if (opacity !== undefined) drawn(layers.fade(from, opacity), (t) => transfer(t.of(from)));
        else painted((t) => transfer(t.of(from)));
        break;
      }
      case 'feConvolveMatrix':
        painted((t) => t.steps.convolve(t.of(from), attrs, { order: numbers(attrs.order), kernel: numbers(attrs.kernelMatrix) }, t.apart, light) ?? t.of(from));
        break;
      case 'feTile':
        painted((t) => t.steps.tile(t.of(from), t.box(areas.get(from) ?? region)));
        break;
      case 'feImage': {
        const form = place.picture(element, own ?? region);
        out = form ? { form } : layers.flood(BLACK, 0);
        twins?.set(out, () => twins.picture(form));
        break;
      }
      default:
    }
    if (own) {
      const area = own;
      const whole = out;
      const cut = (t: Twins) => t.steps.crop(t.of(whole), t.box(area));
      if (whole.pixels && twins) painted(cut);
      else drawn(layers.crop(whole, area), cut);
      areas.set(out, area);
    }
    if (attrs.result) results.set(attrs.result, out);
    last = out;
  }
  return last && layers.withWords(last, graphic).form;
}
