/**
 * SVG images, drawn as the vectors they are: sharp at any size, small, and with text that can be selected. Shapes,
 * paths, groups, `use`, transforms, gradients, clipping, markers, text and the usual CSS are drawn; what is not
 * (filters, masks, patterns, HTML inside the drawing) is reported, so the caller can draw the image as pixels instead.
 */

import type { FontSet } from './fonts.js';
import { fromBase64, readImage, type PdfImage } from './image.js';
import type { Canvas } from './render.js';
import { name, num, type PdfDict, type PdfFile, type Ref } from './serialize.js';
import { StructElem } from './structure.js';
import { breakLines, directItems, pushText, type Item, type RGB, type RunStyle } from './text.js';
import { isElement, parseXml, textOf, type XmlElement } from './xml.js';
import { firstDirection } from './bidi.js';

export interface SvgImage extends PdfImage {
  /** Features of the drawing that are left out here: `filter`, `mask`. */
  unsupported: string[];
}

type Matrix = [number, number, number, number, number, number];
type Style = Record<string, string>;
type Box = [number, number, number, number];
type Command = [string, ...number[]];

/** More elements than any drawing needs: a few lines of nested `use` can ask for billions. */
const MOST_ELEMENTS = 100_000;
const DEEPEST = 64;

const COLORS: Record<string, string> = Object.fromEntries('aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32'.split(' ').map((entry) => entry.split(':')));

const INHERITED = new Set([
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset',
  'color', 'visibility', 'clip-rule', 'marker-start', 'marker-mid', 'marker-end',
  'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'letter-spacing',
]);
const OWN = ['opacity', 'clip-path', 'display', 'stop-color', 'stop-opacity', 'filter', 'mask', 'transform', 'alignment-baseline', 'baseline-shift', 'overflow'];
const PROPERTIES = [...INHERITED, ...OWN];
/** Elements that draw nothing where they stand. */
const SILENT = new Set(['defs', 'style', 'title', 'desc', 'metadata', 'symbol', 'clipPath', 'mask', 'marker', 'pattern', 'filter', 'linearGradient', 'radialGradient', 'script', 'animate', 'animateTransform', 'animateMotion', 'set', 'view', 'cursor', 'font', 'font-face']);

// ---- numbers, colours, transforms ---------------------------------------------------

const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
const numbers = (value: string | undefined): number[] => (value?.match(NUMBER) ?? []).map(Number);

const UNITS: Record<string, number> = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, q: 96 / 101.6 };

/** A length in user units. Percentages are of `whole`. */
function length(value: string | undefined, whole: number, size = 16): number | undefined {
  const match = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(value ?? '');
  if (!match) return undefined;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === '%') return (amount / 100) * whole;
  if (unit === 'em' || unit === 'rem') return amount * (unit === 'em' ? size : 16);
  if (unit === 'ex') return amount * size * 0.5;
  return amount * (UNITS[unit] ?? 1);
}

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Any CSS colour as red, green, blue and opacity. */
function parseColor(value: string, current: string): [RGB, number] | undefined {
  const text = value.trim().toLowerCase();
  if (text === 'currentcolor') return current === 'currentcolor' ? undefined : parseColor(current, 'currentcolor');
  if (text === 'transparent') return [[0, 0, 0], 0];
  const hex = COLORS[text] ?? /^#([\da-f]{3,8})$/.exec(text)?.[1];
  if (hex) {
    const full = hex.length < 6 ? hex.replace(/./g, '$&$&') : hex;
    const parts = full.match(/../g)!.map((part) => parseInt(part, 16) / 255);
    return parts.length < 3 ? undefined : [[parts[0], parts[1], parts[2]], parts[3] ?? 1];
  }
  const call = /^(rgb|hsl)a?\(([^)]*)\)$/.exec(text);
  if (!call) return undefined;
  const parts: string[] = call[2].match(/[-+]?[\d.]+(?:e-?\d+)?%?/g) ?? [];
  if (parts.length < 3) return undefined;
  const share = (part: string, whole: number) => (part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part) / whole);
  const alpha = parts[3] === undefined ? 1 : clamp(share(parts[3], 1));
  if (call[1] === 'rgb') return [parts.slice(0, 3).map((part) => clamp(share(part, 255))) as RGB, alpha];
  const hue = (((parseFloat(parts[0]) % 360) + 360) % 360) / 30;
  const [saturation, light] = [clamp(parseFloat(parts[1]) / 100), clamp(parseFloat(parts[2]) / 100)];
  const channel = (offset: number) => {
    const at = (offset + hue) % 12;
    return light - saturation * Math.min(light, 1 - light) * Math.max(-1, Math.min(at - 3, 9 - at, 1));
  };
  return [[channel(0), channel(8), channel(4)], alpha];
}

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function parseTransform(value: string | undefined): Matrix {
  let out = IDENTITY;
  for (const [, kind, list] of (value ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi)) {
    const [a = 0, b, c, d, e, f] = numbers(list);
    const turn = (a * Math.PI) / 180;
    const next: Record<string, () => Matrix> = {
      matrix: () => [a, b ?? 0, c ?? 0, d ?? 1, e ?? 0, f ?? 0],
      translate: () => [1, 0, 0, 1, a, b ?? 0],
      scale: () => [a, 0, 0, b ?? a, 0, 0],
      rotate: () => {
        const turned: Matrix = [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0];
        return b === undefined ? turned : multiply(multiply([1, 0, 0, 1, b, c ?? 0], turned), [1, 0, 0, 1, -b, -(c ?? 0)]);
      },
      skewx: () => [1, 0, Math.tan(turn), 1, 0, 0],
      skewy: () => [1, Math.tan(turn), 0, 1, 0, 0],
    };
    out = multiply(out, next[kind.toLowerCase()]());
  }
  return out;
}

// PDF writes numbers with three decimals here, too few for the scale of small matrices.
const fine = (value: number) => String(Number(value.toFixed(6)) || 0);
const cm = (matrix: Matrix) => `${matrix.map(fine).join(' ')} cm`;

// ---- outlines -----------------------------------------------------------------------

/** Path data as absolute moves, lines, curves and closes. */
export function parsePath(data: string): Command[] {
  const out: Command[] = [];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  // The second control point of the last curve, which S and T mirror.
  let mirror: [string, number, number] | undefined;
  for (const [, letter, list] of data.matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
    const kind = letter.toUpperCase();
    const relative = letter !== kind;
    if (kind === 'Z') {
      out.push(['h']);
      [x, y] = [startX, startY];
      mirror = undefined;
      continue;
    }
    // The two flags of an arc are one digit each and need no space after them.
    const values = kind === 'A' ? arcNumbers(list) : numbers(list);
    const size = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[kind]!;
    for (let at = 0; at + size <= values.length; at += size) {
      const v = values.slice(at, at + size);
      const [dx, dy] = relative ? [x, y] : [0, 0];
      const curve = (x1: number, y1: number, x2: number, y2: number, toX: number, toY: number) => {
        out.push(['c', x1, y1, x2, y2, toX, toY]);
        [x, y] = [toX, toY];
      };
      const quadratic = (cx: number, cy: number, toX: number, toY: number) => {
        curve(x + (cx - x) * (2 / 3), y + (cy - y) * (2 / 3), toX + (cx - toX) * (2 / 3), toY + (cy - toY) * (2 / 3), toX, toY);
        mirror = ['Q', cx, cy];
      };
      const reflected = (of: string): [number, number] => (mirror?.[0] === of ? [2 * x - mirror[1], 2 * y - mirror[2]] : [x, y]);
      if (kind === 'M' || kind === 'L') {
        [x, y] = [v[0] + dx, v[1] + dy];
        // More points after a move are lines.
        if (kind === 'M' && at === 0) [startX, startY] = [x, y];
        out.push([kind === 'M' && at === 0 ? 'm' : 'l', x, y]);
      } else if (kind === 'H' || kind === 'V') {
        if (kind === 'H') x = v[0] + dx;
        else y = v[0] + dy;
        out.push(['l', x, y]);
      } else if (kind === 'C') {
        curve(v[0] + dx, v[1] + dy, v[2] + dx, v[3] + dy, v[4] + dx, v[5] + dy);
        mirror = ['C', v[2] + dx, v[3] + dy];
      } else if (kind === 'S') {
        const [cx, cy] = reflected('C');
        curve(cx, cy, v[0] + dx, v[1] + dy, v[2] + dx, v[3] + dy);
        mirror = ['C', v[0] + dx, v[1] + dy];
      } else if (kind === 'Q') quadratic(v[0] + dx, v[1] + dy, v[2] + dx, v[3] + dy);
      else if (kind === 'T') quadratic(...reflected('Q'), v[0] + dx, v[1] + dy);
      else arc(x, y, v, v[5] + dx, v[6] + dy, curve, (toX, toY) => {
        out.push(['l', toX, toY]);
        [x, y] = [toX, toY];
      });
      if (!'CSQT'.includes(kind)) mirror = undefined;
    }
  }
  // An outline has to start somewhere.
  return out[0] && out[0][0] !== 'm' ? [] : out;
}

function arcNumbers(list: string): number[] {
  const out: number[] = [];
  let rest = list;
  while (rest) {
    const flag = out.length % 7 === 3 || out.length % 7 === 4;
    const match = (flag ? /^[\s,]*([01])/ : /^[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/i).exec(rest);
    if (!match) break;
    out.push(Number(match[1]));
    rest = rest.slice(match[0].length);
  }
  return out;
}

/** An elliptical arc as curves of at most a quarter turn (SVG 1.1, F.6). */
function arc(x: number, y: number, v: number[], toX: number, toY: number, curve: (...points: [number, number, number, number, number, number]) => void, line: (x: number, y: number) => void): void {
  let [rx, ry] = [Math.abs(v[0]), Math.abs(v[1])];
  if (!rx || !ry) return line(toX, toY);
  if (x === toX && y === toY) return undefined;
  const turn = (v[2] * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [hx, hy] = [(x - toX) / 2, (y - toY) / 2];
  const [px, py] = [cos * hx + sin * hy, -sin * hx + cos * hy];
  const grow = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (grow > 1) [rx, ry] = [rx * Math.sqrt(grow), ry * Math.sqrt(grow)];
  const below = rx * rx * py * py + ry * ry * px * px;
  const scale = (v[3] === v[4] ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - below) / below));
  const [qx, qy] = [(scale * rx * py) / ry, (-scale * ry * px) / rx];
  const [cx, cy] = [cos * qx - sin * qy + (x + toX) / 2, sin * qx + cos * qy + (y + toY) / 2];
  const from = Math.atan2((py - qy) / ry, (px - qx) / rx);
  let sweep = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - from;
  if (v[4] && sweep < 0) sweep += 2 * Math.PI;
  if (!v[4] && sweep > 0) sweep -= 2 * Math.PI;
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / count;
  const k = (4 / 3) * Math.tan(step / 4);
  const at = (angle: number, along: number): [number, number] => {
    const ex = rx * (Math.cos(angle) - along * Math.sin(angle));
    const ey = ry * (Math.sin(angle) + along * Math.cos(angle));
    return [cos * ex - sin * ey + cx, sin * ex + cos * ey + cy];
  };
  for (let index = 0; index < count; index += 1) {
    const start = from + index * step;
    const end = index === count - 1 ? ([toX, toY] as const) : at(start + step, 0);
    curve(...at(start, k), ...at(start + step, -k), end[0], end[1]);
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number): Command[] {
  return parsePath(`M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`);
}

function bounds(outline: Command[]): Box | undefined {
  const xs: number[] = [];
  const ys: number[] = [];
  let [x, y] = [0, 0];
  for (const [op, ...v] of outline) {
    if (op === 'h') continue;
    if (op === 'c') {
      // Curves stay inside their control points, but gradients need where they really go.
      for (let t = 0.1; t < 1; t += 0.1) {
        const u = 1 - t;
        const point = (a: number, b: number, c: number, d: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
        xs.push(point(x, v[0], v[2], v[4]));
        ys.push(point(y, v[1], v[3], v[5]));
      }
    }
    [x, y] = v.slice(-2);
    xs.push(x);
    ys.push(y);
  }
  if (!xs.length) return undefined;
  const most = (list: number[], pick: (a: number, b: number) => number) => list.reduce((a, b) => pick(a, b));
  return [most(xs, Math.min), most(ys, Math.min), most(xs, Math.max), most(ys, Math.max)];
}

const coordinate = (value: number) => String(Number(value.toFixed(4)) || 0);
const write = (outline: Command[]) => outline.map(([op, ...at]) => [...at.map(coordinate), op].join(' ')).join(' ');

// ---- CSS ----------------------------------------------------------------------------

interface Rule {
  /** Compound selectors from the outermost to the element itself; `child` when only a direct parent counts. */
  parts: Array<{ tag?: string; id?: string; classes: string[]; child?: boolean }>;
  weight: number;
  style: Style;
}

function declarations(text: string): Style {
  const out: Style = {};
  for (const declaration of text.split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) continue;
    const key = declaration.slice(0, colon).trim().toLowerCase();
    // Variables are not looked up; their fallback is used.
    const value = declaration.slice(colon + 1).replace(/!important/i, '').replace(/var\(\s*--[\w-]+\s*(?:,\s*([^()]*(?:\([^)]*\))?[^()]*))?\)/g, '$1').trim();
    if (key === 'font') {
      const font = /^(.*?)([\d.]+(?:px|pt|em|rem|%))(?:\/\S+)?\s+(.+)$/.exec(value);
      if (font) Object.assign(out, { 'font-size': font[2], 'font-family': font[3], ...(/bold|[6-9]00/.test(font[1]) ? { 'font-weight': 'bold' } : {}), ...(/italic|oblique/.test(font[1]) ? { 'font-style': 'italic' } : {}) });
    } else if (key === 'marker') Object.assign(out, { 'marker-start': value, 'marker-mid': value, 'marker-end': value });
    else if (value) out[key] = value;
  }
  return out;
}

function parseCss(source: string): Rule[] {
  const rules: Rule[] = [];
  // At-rules (media queries, animations, fonts) go, with the blocks inside them.
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[^{;]*(?:;|\{(?:[^{}]|\{[^{}]*\})*\})/g, '');
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const style = declarations(body);
    for (const selector of selectors.split(',')) {
      const parts: Rule['parts'] = [];
      let weight = 0;
      let child = false;
      let good = true;
      for (const token of selector.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/)) {
        if (token === '>') {
          child = true;
          continue;
        }
        const match = /^(\*|[\w-]+)?((?:[.#][\w-]+)*)$/.exec(token);
        if (!token || !match) {
          good = false;
          break;
        }
        const names = match[2].match(/[.#][\w-]+/g) ?? [];
        const id = names.find((one) => one[0] === '#')?.slice(1);
        const classes = names.filter((one) => one[0] === '.').map((one) => one.slice(1));
        const tag = match[1] === '*' ? undefined : match[1];
        weight += (id ? 10_000 : 0) + classes.length * 100 + (tag ? 1 : 0);
        parts.push({ tag, id, classes, child });
        child = false;
      }
      if (good && parts.length) rules.push({ parts, weight, style });
    }
  }
  return rules.map((rule, index) => ({ rule, index })).sort((a, b) => a.rule.weight - b.rule.weight || a.index - b.index).map(({ rule }) => rule);
}

function matches(rule: Rule, path: XmlElement[]): boolean {
  const fits = (part: Rule['parts'][number], element: XmlElement) =>
    (!part.tag || part.tag === element.tag) && (!part.id || part.id === element.attrs.id) && part.classes.every((one) => (element.attrs.class ?? '').split(/\s+/).includes(one));
  const from = (part: number, at: number): boolean => {
    if (!fits(rule.parts[part], path[at])) return false;
    if (part === 0) return true;
    if (rule.parts[part].child) return at > 0 && from(part - 1, at - 1);
    for (let above = at - 1; above >= 0; above -= 1) if (from(part - 1, above)) return true;
    return false;
  };
  return from(rule.parts.length - 1, path.length - 1);
}

// ---- drawing ------------------------------------------------------------------------

/** How a viewBox fits its viewport. */
function viewport(viewBox: number[], width: number, height: number, aspect = ''): Matrix {
  const [minX, minY, boxWidth, boxHeight] = viewBox;
  let [sx, sy] = [width / boxWidth, height / boxHeight];
  if (/none/.test(aspect)) return [sx, 0, 0, sy, -minX * sx, -minY * sy];
  sx = sy = /slice/.test(aspect) ? Math.max(sx, sy) : Math.min(sx, sy);
  const place = (letter: string, spare: number) => (new RegExp(`${letter}Min`).test(aspect) ? 0 : new RegExp(`${letter}Max`).test(aspect) ? spare : spare / 2);
  return [sx, 0, 0, sy, place('x', width - boxWidth * sx) - minX * sx, place('Y', height - boxHeight * sy) - minY * sy];
}

const reference = (value: string | undefined) => /^url\(\s*["']?#([^"')]+)["']?\s*\)/.exec(value ?? '')?.[1];
const hrefOf = (element: XmlElement) => element.attrs.href ?? element.attrs['xlink:href'];

interface State {
  style: Style;
  path: XmlElement[];
  opacity: number;
}

class Drawing {
  private ids = new Map<string, XmlElement>();
  private rules: Rule[] = [];
  readonly images = new Map<string, PdfImage>();
  readonly unsupported = new Set<string>();
  private left = MOST_ELEMENTS;
  private owner = new StructElem('Span', null);
  readonly box: number[];
  readonly width: number;
  readonly height: number;

  constructor(readonly root: XmlElement, private fonts: FontSet) {
    const visit = (element: XmlElement) => {
      if (element.attrs.id && !this.ids.has(element.attrs.id)) this.ids.set(element.attrs.id, element);
      if (element.tag === 'style') this.rules.push(...parseCss(textOf(element)));
      element.children.filter(isElement).forEach(visit);
    };
    visit(root);
    this.rules.sort((a, b) => a.weight - b.weight);
    const viewBox = numbers(root.attrs.viewBox);
    const good = viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0;
    const given = (key: 'width' | 'height') => (/%\s*$/.test(root.attrs[key] ?? '') ? undefined : length(root.attrs[key], 0) || undefined);
    const [width, height] = [given('width'), given('height')];
    // One side alone keeps the shape of the drawing; without any, 300 by 150 is the web's default.
    this.width = width ?? (good ? (height ? (height * viewBox[2]) / viewBox[3] : viewBox[2]) : 300);
    this.height = height ?? (good ? (width ? (width * viewBox[3]) / viewBox[2] : viewBox[3]) : 150);
    this.box = good ? viewBox : [0, 0, this.width, this.height];
  }

  /** Look for what cannot be drawn, and read the pictures inside the drawing. */
  async prepare(): Promise<void> {
    const pictures: string[] = [];
    const visit = (element: XmlElement) => {
      if (element.tag === 'foreignObject' || element.tag === 'textPath') this.unsupported.add(element.tag);
      const style = { ...element.attrs, ...declarations(element.attrs.style ?? '') } as Style;
      for (const key of ['filter', 'mask']) if (reference(style[key])) this.unsupported.add(key);
      for (const key of ['fill', 'stroke']) if (this.ids.get(reference(style[key]) ?? '')?.tag === 'pattern') this.unsupported.add('pattern');
      if (element.tag === 'image') pictures.push(hrefOf(element) ?? '');
      element.children.filter(isElement).forEach(visit);
    };
    visit(this.root);
    for (const { style } of this.rules) for (const key of ['filter', 'mask']) if (reference(style[key])) this.unsupported.add(key);
    for (const src of new Set(pictures)) {
      const data = /^data:[^,]*;base64,(.*)$/s.exec(src);
      const image = data && (await readImage(fromBase64(data[1])).catch(() => undefined));
      if (image) this.images.set(src, image);
      else this.unsupported.add('image');
    }
  }

  draw(canvas: Canvas, x: number, top: number, width: number, height: number): void {
    this.left = MOST_ELEMENTS;
    const state: State = { style: {}, path: [], opacity: 1 };
    // From here on, positions are the drawing's own, counted from its top left corner.
    canvas.raw(`q ${num(x)} ${num(canvas.height - top - height)} ${num(width)} ${num(height)} re W n`);
    canvas.raw(cm([1, 0, 0, -1, x, canvas.height - top]));
    canvas.raw(cm(viewport(this.box, width, height, this.root.attrs.preserveAspectRatio)));
    this.children(canvas, this.root, this.enter(this.root, state));
    canvas.raw('Q');
  }

  // ---- style

  private enter(element: XmlElement, parent: State): State {
    const path = [...parent.path, element];
    const own: Style = {};
    for (const key of PROPERTIES) if (element.attrs[key] !== undefined) own[key] = element.attrs[key];
    for (const rule of this.rules) if (matches(rule, path)) Object.assign(own, rule.style);
    Object.assign(own, declarations(element.attrs.style ?? ''));
    const style: Style = {};
    for (const [key, value] of Object.entries(parent.style)) if (INHERITED.has(key)) style[key] = value;
    for (const [key, value] of Object.entries(own)) if (value !== 'inherit') style[key] = value;
    // Sizes in em are of the parent's.
    if (own['font-size']) style['font-size'] = String(length(own['font-size'], this.size(parent.style), this.size(parent.style)) ?? this.size(parent.style));
    return { style, path, opacity: parent.opacity * this.share(style.opacity) };
  }

  private size(style: Style): number {
    return length(style['font-size'], 16) ?? 16;
  }

  private share(value: string | undefined): number {
    return value === undefined ? 1 : clamp(length(value, 1) ?? 1);
  }

  private across(value: string | undefined, axis: 'x' | 'y' | 'both', size?: number): number {
    const [, , width, height] = this.box;
    return length(value, axis === 'x' ? width : axis === 'y' ? height : Math.sqrt((width * width + height * height) / 2), size) ?? 0;
  }

  // ---- elements

  private children(canvas: Canvas, element: XmlElement, state: State): void {
    for (const child of element.children) if (isElement(child)) this.element(canvas, child, state);
  }

  private element(canvas: Canvas, element: XmlElement, parent: State): void {
    this.left -= 1;
    if (this.left < 0 || parent.path.length > DEEPEST || SILENT.has(element.tag)) return;
    const state = this.enter(element, parent);
    const { style } = state;
    if (style.display === 'none' || state.opacity === 0) return;
    const { attrs } = element;
    const at = (key: string, axis: 'x' | 'y' | 'both') => this.across(attrs[key], axis, this.size(style));

    canvas.raw('q');
    const transform = parseTransform(style.transform);
    if (transform !== IDENTITY) canvas.raw(cm(transform));
    const outline = this.outline(element, state);
    this.clip(canvas, style['clip-path'], outline && bounds(outline), state);
    if (outline) {
      if (style.visibility !== 'hidden') this.paint(canvas, outline, state);
      if (style.visibility !== 'hidden') this.markers(canvas, outline, state);
    } else if (element.tag === 'text') {
      if (style.visibility !== 'hidden') this.text(canvas, element, state);
    } else if (element.tag === 'image') {
      const image = this.images.get(hrefOf(element) ?? '');
      const width = attrs.width ? at('width', 'x') : (image?.width ?? 0) / 0.75;
      const height = attrs.height ? at('height', 'y') : (image?.height ?? 0) / 0.75;
      if (image && width > 0 && height > 0) {
        const fit = viewport([0, 0, image.width, image.height], width, height, attrs.preserveAspectRatio);
        const [w, h] = [image.width * fit[0], image.height * fit[3]];
        canvas.raw(`${num(at('x', 'x'))} ${num(at('y', 'y'))} ${num(width)} ${num(height)} re W n`);
        this.alpha(canvas, state.opacity, state.opacity);
        this.upright(canvas, () => canvas.image(image, at('x', 'x') + fit[4], at('y', 'y') + fit[5], w, h));
      }
    } else if (element.tag === 'use') this.use(canvas, element, state);
    else if (element.tag === 'svg') this.nested(canvas, element, state, at('x', 'x'), at('y', 'y'), attrs.width ? at('width', 'x') : this.box[2], attrs.height ? at('height', 'y') : this.box[3]);
    else if (element.tag === 'g' || element.tag === 'a') this.children(canvas, element, state);
    // Of a switch, the last one is what every viewer can show.
    else if (element.tag === 'switch') {
      const last = element.children.filter(isElement).filter((child) => child.tag !== 'foreignObject').pop();
      if (last) this.element(canvas, last, state);
    }
    canvas.raw('Q');
  }

  private use(canvas: Canvas, element: XmlElement, state: State): void {
    const target = this.ids.get((hrefOf(element) ?? '').replace(/^#/, ''));
    if (!target || state.path.includes(target)) return;
    const { attrs } = element;
    const [x, y] = [this.across(attrs.x, 'x'), this.across(attrs.y, 'y')];
    if (target.tag !== 'symbol' && target.tag !== 'svg') {
      canvas.raw(cm([1, 0, 0, 1, x, y]));
      this.element(canvas, target, state);
      return;
    }
    const size = (key: 'width' | 'height', whole: number) => length(attrs[key] ?? target.attrs[key], whole) ?? whole;
    this.nested(canvas, target, this.enter(target, state), x, y, size('width', this.box[2]), size('height', this.box[3]));
  }

  private nested(canvas: Canvas, element: XmlElement, state: State, x: number, y: number, width: number, height: number): void {
    if (!(width > 0 && height > 0)) return;
    const viewBox = numbers(element.attrs.viewBox);
    if (state.style.overflow !== 'visible') canvas.raw(`${num(x)} ${num(y)} ${num(width)} ${num(height)} re W n`);
    canvas.raw(cm([1, 0, 0, 1, x, y]));
    if (viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0) canvas.raw(cm(viewport(viewBox, width, height, element.attrs.preserveAspectRatio)));
    this.children(canvas, element, state);
  }

  /** The outline of a shape; undefined for elements that are not one. */
  private outline(element: XmlElement, state: State): Command[] | undefined {
    const { attrs } = element;
    const at = (key: string, axis: 'x' | 'y' | 'both') => this.across(attrs[key] ?? state.style[key], axis, this.size(state.style));
    switch (element.tag) {
      case 'path':
        return parsePath(attrs.d ?? '');
      case 'rect': {
        const [x, y, width, height] = [at('x', 'x'), at('y', 'y'), at('width', 'x'), at('height', 'y')];
        if (!(width > 0 && height > 0)) return [];
        const given = (key: string) => (attrs[key] ?? state.style[key]) !== undefined && (attrs[key] ?? state.style[key]) !== 'auto';
        const rx = Math.min(width / 2, Math.max(0, given('rx') ? at('rx', 'x') : at('ry', 'y')));
        const ry = Math.min(height / 2, Math.max(0, given('ry') ? at('ry', 'y') : at('rx', 'x')));
        if (!rx || !ry) return [['m', x, y], ['l', x + width, y], ['l', x + width, y + height], ['l', x, y + height], ['h']];
        const corner = (toX: number, toY: number) => `A${rx} ${ry} 0 0 1 ${toX} ${toY}`;
        return parsePath(`M${x + rx} ${y}L${x + width - rx} ${y}${corner(x + width, y + ry)}L${x + width} ${y + height - ry}${corner(x + width - rx, y + height)}L${x + rx} ${y + height}${corner(x, y + height - ry)}L${x} ${y + ry}${corner(x + rx, y)}Z`);
      }
      case 'circle': {
        const r = at('r', 'both');
        return r > 0 ? ellipse(at('cx', 'x'), at('cy', 'y'), r, r) : [];
      }
      case 'ellipse': {
        const [rx, ry] = [at('rx', 'x'), at('ry', 'y')];
        return rx > 0 && ry > 0 ? ellipse(at('cx', 'x'), at('cy', 'y'), rx, ry) : [];
      }
      case 'line':
        return [['m', at('x1', 'x'), at('y1', 'y')], ['l', at('x2', 'x'), at('y2', 'y')]];
      case 'polyline':
      case 'polygon': {
        const points = numbers(attrs.points);
        const out: Command[] = [];
        for (let index = 0; index + 1 < points.length; index += 2) out.push([index ? 'l' : 'm', points[index], points[index + 1]]);
        return element.tag === 'polygon' && out.length ? [...out, ['h']] : out;
      }
      default:
        return undefined;
    }
  }

  // ---- paint

  private alpha(canvas: Canvas, fill: number, stroke: number): void {
    if (fill < 1 || stroke < 1) canvas.raw(`/${canvas.state({ ca: Number(fill.toFixed(3)), CA: Number(stroke.toFixed(3)) })} gs`);
  }

  private paint(canvas: Canvas, outline: Command[], state: State): void {
    if (!outline.length) return;
    const { style } = state;
    const current = style.color ?? '#000';
    const ops = write(outline);
    const even = style['fill-rule'] === 'evenodd' ? '*' : '';
    const fillOpacity = state.opacity * this.share(style['fill-opacity']);
    const strokeOpacity = state.opacity * this.share(style['stroke-opacity']);

    const fill = style.fill ?? '#000';
    const gradient = this.gradient(fill, outline, state);
    if (gradient) {
      canvas.raw(`q ${ops} W${even} n`);
      if (gradient.matrix) canvas.raw(cm(gradient.matrix));
      const { shading, soft } = gradient;
      this.alpha(canvas, fillOpacity, fillOpacity);
      if (soft) canvas.raw(`/${canvas.state({ SMask: { Type: name('Mask'), S: name('Luminosity'), G: soft } })} gs`);
      canvas.raw(`/${canvas.shading(shading)} sh Q`);
    } else {
      const color = fill === 'none' ? undefined : parseColor(this.solid(fill), current);
      if (color && color[1] * fillOpacity > 0) {
        canvas.raw('q');
        this.alpha(canvas, fillOpacity * color[1], 1);
        canvas.raw(`${color[0].map(num).join(' ')} rg ${ops} f${even} Q`);
      }
    }

    const stroke = style.stroke ?? 'none';
    const width = style['stroke-width'] === undefined ? 1 : this.across(style['stroke-width'], 'both', this.size(style));
    const color = stroke === 'none' || !(width > 0) ? undefined : parseColor(this.solid(stroke), current);
    if (!color || color[1] * strokeOpacity <= 0) return;
    canvas.raw('q');
    this.alpha(canvas, 1, strokeOpacity * color[1]);
    const cap = { round: 1, square: 2 }[style['stroke-linecap']] ?? 0;
    const join = { round: 1, bevel: 2 }[style['stroke-linejoin']] ?? 0;
    const dashes = style['stroke-dasharray'] === 'none' ? [] : (style['stroke-dasharray'] ?? '').split(/[\s,]+/).filter(Boolean).map((dash) => this.across(dash, 'both'));
    const dashed = dashes.length > 0 && dashes.every((dash) => dash >= 0) && dashes.some((dash) => dash > 0);
    canvas.raw(
      [
        `${color[0].map(num).join(' ')} RG ${num(width)} w`,
        cap ? `${cap} J` : '',
        join ? `${join} j` : '',
        join ? '' : `${num(Math.max(1, Number(style['stroke-miterlimit']) || 4))} M`,
        dashed ? `[${dashes.map(num).join(' ')}] ${num(Math.max(0, this.across(style['stroke-dashoffset'], 'both')))} d` : '',
        `${ops} S Q`,
      ].filter(Boolean).join(' '),
    );
  }

  /** The colour itself, or for a gradient that cannot be drawn there, the one in its middle. */
  private solid(value: string): string {
    const id = reference(value);
    if (!id) return value;
    const target = this.ids.get(id);
    const stops = target && this.stops(target);
    if (stops?.length) {
      const [r, g, b] = stops[Math.floor(stops.length / 2)].color.map((part) => Math.round(part * 255));
      return `rgb(${r},${g},${b})`;
    }
    // What follows the reference is used when it leads nowhere.
    return value.replace(/^url\([^)]*\)\s*/, '') || 'none';
  }

  private stops(element: XmlElement, seen: XmlElement[] = []): Array<{ offset: number; color: RGB; opacity: number }> {
    const own = element.children.filter(isElement).filter((child) => child.tag === 'stop');
    if (!own.length) {
      const next = this.ids.get((hrefOf(element) ?? '').replace(/^#/, ''));
      return next && !seen.includes(next) ? this.stops(next, [...seen, element]) : [];
    }
    let last = 0;
    return own.map((stop) => {
      const { style } = this.enter(stop, { style: {}, path: [this.root, element], opacity: 1 });
      const [color, opacity] = parseColor(style['stop-color'] ?? '#000', style.color ?? '#000') ?? [[0, 0, 0] as RGB, 1];
      last = Math.max(last, clamp(length(stop.attrs.offset, 1) ?? 0));
      return { offset: last, color, opacity: opacity * this.share(style['stop-opacity']) };
    });
  }

  /** The shading of a gradient, and the soft mask for one that fades. */
  private gradient(value: string, outline: Command[], state: State): { shading: PdfDict; matrix?: Matrix; soft?: (file: PdfFile) => Ref } | undefined {
    const element = this.ids.get(reference(value) ?? '');
    if (!element || !/^(linear|radial)Gradient$/.test(element.tag)) return undefined;
    const stops = this.stops(element);
    const box = bounds(outline);
    if (stops.length < 2 || !box) return undefined;
    // Attributes come from the gradient itself, then from the one it refers to.
    const attrs: Record<string, string> = {};
    for (let next: XmlElement | undefined = element, steps = 0; next && steps < 8; steps += 1) {
      for (const [key, own] of Object.entries(next.attrs)) attrs[key] ??= own;
      next = this.ids.get((hrefOf(next) ?? '').replace(/^#/, ''));
    }
    const own = attrs.gradientUnits === 'userSpaceOnUse';
    const [width, height] = [box[2] - box[0], box[3] - box[1]];
    if (!own && !(width > 0 && height > 0)) return undefined;
    const at = (key: string, fallback: string, axis: 'x' | 'y' | 'both') => (own ? this.across(attrs[key] ?? fallback, axis, this.size(state.style)) : length(attrs[key] ?? fallback, 1) ?? 0);
    let coords: number[];
    if (element.tag === 'linearGradient') coords = [at('x1', '0%', 'x'), at('y1', '0%', 'y'), at('x2', '100%', 'x'), at('y2', '0%', 'y')];
    else {
      const [cx, cy, r] = [at('cx', '50%', 'x'), at('cy', '50%', 'y'), at('r', '50%', 'both')];
      coords = [attrs.fx === undefined ? cx : at('fx', '50%', 'x'), attrs.fy === undefined ? cy : at('fy', '50%', 'y'), attrs.fr === undefined ? 0 : at('fr', '0%', 'both'), cx, cy, r];
      if (!(r > 0)) return undefined;
    }
    let matrix: Matrix = own ? IDENTITY : [width, 0, 0, height, box[0], box[1]];
    if (attrs.gradientTransform) matrix = multiply(matrix, parseTransform(attrs.gradientTransform));
    if (Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) < 1e-12) return undefined;
    const shade = (space: string, pick: (stop: (typeof stops)[number]) => number[]): PdfDict => ({
      ShadingType: coords.length === 4 ? 2 : 3,
      ColorSpace: name(space),
      Coords: coords,
      Function: stitched(stops.map((stop) => ({ offset: stop.offset, value: pick(stop) }))),
      Extend: [true, true],
    });
    const fades = stops.some((stop) => stop.opacity < 1);
    // The mask is in the coordinates in force where it is set, those of the gradient. Its box has to hold the shape.
    const soft = fades ? (file: PdfFile): Ref => {
      const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => back(matrix, x, y));
      const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
      return file.addStream(
        {
          Type: name('XObject'),
          Subtype: name('Form'),
          BBox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((edge, index) => edge + (index < 2 ? -0.01 : 0.01)),
          Group: { S: name('Transparency'), CS: name('DeviceGray') },
          Resources: { Shading: { S: shade('DeviceGray', (stop) => [stop.opacity]) } },
        },
        '/S sh',
      );
    } : undefined;
    return { shading: shade('DeviceRGB', (stop) => stop.color), matrix: matrix === IDENTITY ? undefined : matrix, soft };
  }

  private clip(canvas: Canvas, value: string | undefined, box: Box | undefined, state: State): void {
    const element = this.ids.get(reference(value) ?? '');
    if (element?.tag !== 'clipPath') return;
    const ops: string[] = [];
    let even = false;
    const collect = (parent: XmlElement, matrix: Matrix, depth: number, from: State) => {
      for (const child of parent.children.filter(isElement)) {
        const inner = this.enter(child, from);
        let own = multiply(matrix, parseTransform(inner.style.transform));
        if (child.tag === 'use' && depth < 4) {
          const target = this.ids.get((hrefOf(child) ?? '').replace(/^#/, ''));
          own = multiply(own, [1, 0, 0, 1, this.across(child.attrs.x, 'x'), this.across(child.attrs.y, 'y')]);
          if (target) collect({ tag: 'g', attrs: {}, children: [target] }, own, depth + 1, inner);
          continue;
        }
        const outline = this.outline(child, inner);
        if (!outline?.length) continue;
        if (inner.style['clip-rule'] === 'evenodd') even = true;
        ops.push(write(outline.map(([op, ...at]) => [op, ...at.map((_, index) => (index % 2 ? own[1] * at[index - 1] + own[3] * at[index] + own[5] : own[0] * at[index] + own[2] * at[index + 1] + own[4]))] as Command)));
      }
    };
    const scaled = element.attrs.clipPathUnits === 'objectBoundingBox';
    if (scaled && !box) return;
    collect(element, scaled && box ? [box[2] - box[0], 0, 0, box[3] - box[1], box[0], box[1]] : parseTransform(element.attrs.transform), 0, { ...state, style: {}, path: [this.root, element] });
    // Nothing in the clip path: nothing of the shape is left.
    canvas.raw(ops.length ? `${ops.join(' ')} W${even ? '*' : ''} n` : '0 0 0 0 re W n');
  }

  /** Arrow heads and dots on the ends and corners of lines. */
  private markers(canvas: Canvas, outline: Command[], state: State): void {
    const { style, path } = state;
    if (!['path', 'line', 'polyline', 'polygon'].includes(path[path.length - 1].tag) || path.some((element) => element.tag === 'marker')) return;
    const find = (key: string) => {
      const element = this.ids.get(reference(style[key]) ?? '');
      return element?.tag === 'marker' ? element : undefined;
    };
    const [first, middle, last] = [find('marker-start'), find('marker-mid'), find('marker-end')];
    if (!first && !middle && !last) return;
    // Each corner, with the directions the line comes in and goes out.
    const corners: Array<{ x: number; y: number; in?: number; out?: number }> = [];
    let start = 0;
    for (const [op, ...v] of outline) {
      const before = corners[corners.length - 1];
      const [x, y] = op === 'h' ? [corners[start].x, corners[start].y] : v.slice(-2);
      const angle = (fromX: number, fromY: number, toX: number, toY: number) => (fromX === toX && fromY === toY ? undefined : Math.atan2(toY - fromY, toX - fromX));
      if (op === 'm') {
        start = corners.length;
        corners.push({ x, y });
      } else {
        before.out = op === 'c' ? angle(before.x, before.y, v[0], v[1]) ?? angle(before.x, before.y, v[2], v[3]) ?? angle(before.x, before.y, x, y) : angle(before.x, before.y, x, y);
        corners.push({ x, y, in: op === 'c' ? angle(v[2], v[3], x, y) ?? angle(v[0], v[1], x, y) ?? before.out : before.out });
      }
    }
    corners.forEach((corner, index) => {
      const marker = index === 0 ? first : index === corners.length - 1 ? last : middle;
      if (!marker) return;
      const { attrs } = marker;
      const both = corner.in !== undefined && corner.out !== undefined;
      let turn = both ? Math.atan2(Math.sin(corner.in!) + Math.sin(corner.out!), Math.cos(corner.in!) + Math.cos(corner.out!)) : corner.in ?? corner.out ?? 0;
      if (attrs.orient === 'auto-start-reverse' && index === 0) turn += Math.PI;
      else if (!/^auto/.test(attrs.orient ?? '')) turn = ((parseFloat(attrs.orient ?? '0') || 0) * Math.PI) / 180;
      const stroke = style['stroke-width'] === undefined ? 1 : this.across(style['stroke-width'], 'both');
      const scale = attrs.markerUnits === 'userSpaceOnUse' ? 1 : stroke;
      const [width, height] = [length(attrs.markerWidth, 3) ?? 3, length(attrs.markerHeight, 3) ?? 3];
      const viewBox = numbers(attrs.viewBox);
      const fit = viewBox.length === 4 && viewBox[2] > 0 && viewBox[3] > 0 ? viewport(viewBox, width, height, attrs.preserveAspectRatio) : IDENTITY;
      const [refX, refY] = [length(attrs.refX, 0) ?? 0, length(attrs.refY, 0) ?? 0];
      canvas.raw('q');
      canvas.raw(cm([Math.cos(turn) * scale, Math.sin(turn) * scale, -Math.sin(turn) * scale, Math.cos(turn) * scale, corner.x, corner.y]));
      canvas.raw(cm([1, 0, 0, 1, -(refX * fit[0] + fit[4]), -(refY * fit[3] + fit[5])]));
      if (marker.attrs.overflow !== 'visible') canvas.raw(`0 0 ${num(width)} ${num(height)} re W n`);
      if (fit !== IDENTITY) canvas.raw(cm(fit));
      // Markers take their colours from where they are defined, not from the line.
      this.children(canvas, marker, { ...this.enter(marker, { style: {}, path: [this.root], opacity: state.opacity }), opacity: state.opacity });
      canvas.raw('Q');
    });
  }

  // ---- text

  /** Draw with a canvas that counts from the top of the page, where the drawing's own axes are in force. */
  private upright(canvas: Canvas, draw: () => void): void {
    canvas.raw(`q ${cm([1, 0, 0, -1, 0, canvas.height])}`);
    draw();
    canvas.raw('Q');
  }

  private text(canvas: Canvas, element: XmlElement, state: State): void {
    interface Piece { text: string; state: State; dx: number; dy: number }
    /** Text from one given position to the next is aligned as a whole. */
    const chunks: Array<{ x?: number; y?: number; pieces: Piece[] }> = [{ pieces: [] }];
    let space = true;
    const visit = (node: XmlElement, own: State) => {
      const position = (key: string, axis: 'x' | 'y') => {
        const value = node.attrs[key]?.trim().split(/[\s,]+/)[0];
        return value ? this.across(value, axis, this.size(own.style)) : undefined;
      };
      const [x, y] = [position('x', 'x'), position('y', 'y')];
      if (x !== undefined || y !== undefined) chunks.push({ x, y, pieces: [] });
      let [dx, dy] = [position('dx', 'x') ?? 0, position('dy', 'y') ?? 0];
      for (const child of node.children) {
        if (isElement(child)) {
          if (child.tag !== 'tspan' && child.tag !== 'a') continue;
          const inner = this.enter(child, own);
          if (inner.style.display !== 'none') visit(child, inner);
          continue;
        }
        const keep = node.attrs['xml:space'] === 'preserve' || element.attrs['xml:space'] === 'preserve';
        let text = keep ? child.replace(/[\r\n\t]/g, ' ') : child.replace(/\s+/g, ' ');
        if (space && !keep) text = text.trimStart();
        if (!text) continue;
        space = text.endsWith(' ');
        chunks[chunks.length - 1].pieces.push({ text, state: own, dx, dy });
        [dx, dy] = [0, 0];
      }
    };
    visit(element, state);
    let [penX, penY] = [0, 0];
    for (const chunk of chunks) {
      if (chunk.x !== undefined) penX = chunk.x;
      if (chunk.y !== undefined) penY = chunk.y;
      const last = chunk.pieces[chunk.pieces.length - 1];
      if (!last) continue;
      if (last.text.endsWith(' ')) last.text = last.text.trimEnd();
      const rtl = firstDirection(chunk.pieces.map((piece) => piece.text).join('')) === 'rtl';
      const set = chunk.pieces.map((piece) => {
        const { style } = piece.state;
        const size = this.size(style);
        const family = style['font-family'] ?? '';
        const font = {
          bold: /^(?:bold(?:er)?|[6-9]\d\d)$/.test(style['font-weight'] ?? ''),
          italic: /italic|oblique/.test(style['font-style'] ?? ''),
          ...this.fonts.like(family),
        };
        const color = style.fill === 'none' ? undefined : parseColor(this.solid(style.fill ?? '#000'), style.color ?? '#000');
        const run: RunStyle = { font, size, rise: 0, lineSize: size, color: color?.[0] ?? [0, 0, 0], owner: this.owner };
        const items: Item[] = [];
        pushText(items, piece.text, run, this.fonts, true);
        const [line] = breakLines(directItems(items, this.fonts, rtl), Infinity, this.fonts, true, false, rtl);
        const face = this.fonts.face(font);
        // Lines leave out the spaces at their end, but the next piece starts after them.
        const spacing = length(style['letter-spacing'], 0, size) ?? 0;
        const width = (line?.width ?? 0) + (/ *$/.exec(piece.text)![0].length * face.width(' ') * size) / 1000 + spacing * Array.from(piece.text).length;
        return { ...piece, line, width, spacing, size, face, opacity: piece.state.opacity * this.share(style['fill-opacity']) * (color?.[1] ?? 0) };
      });
      const width = set.reduce((total, piece) => total + piece.dx + piece.width, 0);
      const anchor = chunk.pieces[0].state.style['text-anchor'] ?? 'start';
      // The start of right-to-left text is its right end.
      let x = penX - (anchor === 'middle' ? width / 2 : (anchor === 'end') !== rtl ? width : 0);
      for (const piece of rtl ? set.slice().reverse() : set) {
        x += piece.dx;
        penY += piece.dy;
        const { ascent, descent } = piece.face;
        const { style } = piece.state;
        const base = style['dominant-baseline'] ?? style['alignment-baseline'] ?? '';
        const shift = /middle/.test(base) ? 0.26 : /central/.test(base) ? (ascent + descent) / 2000 : /hanging|before-edge|text-top/.test(base) ? (ascent / 1000) * 0.9 : /after-edge|ideographic|text-bottom/.test(base) ? descent / 1000 : 0;
        const raise = style['baseline-shift'] === 'super' ? -0.35 : style['baseline-shift'] === 'sub' ? 0.2 : 0;
        const y = penY + (shift + raise) * piece.size;
        if (piece.line && piece.opacity > 0) {
          canvas.raw('q');
          this.alpha(canvas, piece.opacity, piece.opacity);
          const left = x;
          if (piece.spacing) canvas.raw(`${num(piece.spacing)} Tc`);
          this.upright(canvas, () => canvas.text(piece.line.fragments.map((fragment) => ({ ...fragment, x: left + fragment.x, y }))));
          canvas.raw('Q');
        }
        x += piece.width;
      }
      penX = x;
    }
  }
}

/** Where a point is before the matrix moved it. */
function back(m: Matrix, x: number, y: number): [number, number] {
  const area = m[0] * m[3] - m[1] * m[2];
  const [dx, dy] = [x - m[4], y - m[5]];
  return [(m[3] * dx - m[2] * dy) / area, (m[0] * dy - m[1] * dx) / area];
}

/** A function through the stops of a gradient. */
function stitched(stops: Array<{ offset: number; value: number[] }>): PdfDict {
  const all = stops.slice();
  if (all[0].offset > 0) all.unshift({ ...all[0], offset: 0 });
  if (all[all.length - 1].offset < 1) all.push({ ...all[all.length - 1], offset: 1 });
  // Two stops at one place are a hard edge; PDF wants the edges in rising order.
  const pairs = all.slice(1).map((stop, index) => [all[index], stop] as const).filter(([from, to]) => to.offset - from.offset > 1e-4);
  const between = ([from, to]: (typeof pairs)[number]): PdfDict => ({ FunctionType: 2, Domain: [0, 1], C0: from.value, C1: to.value, N: 1 });
  if (pairs.length === 1) return between(pairs[0]);
  return { FunctionType: 3, Domain: [0, 1], Functions: pairs.map(between), Bounds: pairs.slice(1).map(([from]) => from.offset), Encode: pairs.flatMap(() => [0, 1]) };
}

/** Read an SVG file; undefined when it is not one. */
export async function readSvg(bytes: Uint8Array, fonts: FontSet): Promise<SvgImage | undefined> {
  const root = parseXml(new TextDecoder().decode(bytes));
  if (root?.tag !== 'svg') return undefined;
  const drawing = new Drawing(root, fonts);
  await drawing.prepare();
  return {
    width: drawing.width * 0.75,
    height: drawing.height * 0.75,
    orientation: 1,
    unsupported: Array.from(drawing.unsupported),
    draw: (canvas, x, top, width, height) => drawing.draw(canvas, x, top, width, height),
    write: () => Promise.reject(new Error('SVG images are drawn on the page')),
  };
}
