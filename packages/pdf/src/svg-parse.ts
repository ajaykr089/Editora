/** Reading SVG: numbers, colours, transforms, paths and style rules. */

import type { RGB } from './text.js';
import type { XmlElement } from './xml.js';
import { atan2, cos, hypot, sin, tan } from './steady.js';

export type Matrix = [number, number, number, number, number, number];
export type Style = Record<string, string>;
export type Box = [number, number, number, number];
export type Command = [string, ...number[]];

const COLORS: Record<string, string> = Object.fromEntries('aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32'.split(' ').map((entry) => entry.split(':')));

export const INHERITED = new Set([
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset',
  'color', 'visibility', 'clip-rule', 'marker-start', 'marker-mid', 'marker-end',
  'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'paint-order', 'text-decoration',
  'text-align', 'line-height', 'white-space', 'color-interpolation-filters',
]);
export const OWN = ['opacity', 'clip-path', 'display', 'stop-color', 'stop-opacity', 'filter', 'mask', 'transform', 'alignment-baseline', 'baseline-shift', 'overflow', 'mix-blend-mode', 'mask-type', 'flood-color', 'flood-opacity', 'lighting-color'];
export const PROPERTIES = [...INHERITED, ...OWN];

// ---- numbers, colours, transforms ---------------------------------------------------

export const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
export const numbers = (value: string | undefined): number[] => (value?.match(NUMBER) ?? []).map(Number);

export const UNITS: Record<string, number> = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, q: 96 / 101.6 };

/** A length in user units. Percentages are of `whole`. */
export function length(value: string | undefined, whole: number, size = 16): number | undefined {
  const match = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(value ?? '');
  if (!match) return undefined;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === '%') return (amount / 100) * whole;
  if (unit === 'em' || unit === 'rem') return amount * (unit === 'em' ? size : 16);
  if (unit === 'ex') return amount * size * 0.5;
  return amount * (UNITS[unit] ?? 1);
}

export const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Any CSS colour as red, green, blue and opacity. */
export function parseColor(value: string, current: string): [RGB, number] | undefined {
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

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function parseTransform(value: string | undefined): Matrix {
  let out = IDENTITY;
  for (const [, kind, list] of (value ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi)) {
    const [a = 0, b, c, d, e, f] = numbers(list);
    const turn = (a * Math.PI) / 180;
    const next: Record<string, () => Matrix> = {
      matrix: () => [a, b ?? 0, c ?? 0, d ?? 1, e ?? 0, f ?? 0],
      translate: () => [1, 0, 0, 1, a, b ?? 0],
      scale: () => [a, 0, 0, b ?? a, 0, 0],
      rotate: () => {
        const turned: Matrix = [cos(turn), sin(turn), -sin(turn), cos(turn), 0, 0];
        return b === undefined ? turned : multiply(multiply([1, 0, 0, 1, b, c ?? 0], turned), [1, 0, 0, 1, -b, -(c ?? 0)]);
      },
      skewx: () => [1, 0, tan(turn), 1, 0, 0],
      skewy: () => [1, tan(turn), 0, 1, 0, 0],
    };
    out = multiply(out, next[kind.toLowerCase()]());
  }
  return out;
}

// PDF writes numbers with three decimals here, too few for the scale of small matrices.
export const fine = (value: number) => String(Number(value.toFixed(6)) || 0);
export const cm = (matrix: Matrix) => `${matrix.map(fine).join(' ')} cm`;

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

export function arcNumbers(list: string): number[] {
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
export function arc(x: number, y: number, v: number[], toX: number, toY: number, curve: (...points: [number, number, number, number, number, number]) => void, line: (x: number, y: number) => void): void {
  let [rx, ry] = [Math.abs(v[0]), Math.abs(v[1])];
  if (!rx || !ry) return line(toX, toY);
  if (x === toX && y === toY) return undefined;
  const turn = (v[2] * Math.PI) / 180;
  const [level, lift] = [cos(turn), sin(turn)];
  const [hx, hy] = [(x - toX) / 2, (y - toY) / 2];
  const [px, py] = [level * hx + lift * hy, -lift * hx + level * hy];
  const grow = (px * px) / (rx * rx) + (py * py) / (ry * ry);
  if (grow > 1) [rx, ry] = [rx * Math.sqrt(grow), ry * Math.sqrt(grow)];
  const below = rx * rx * py * py + ry * ry * px * px;
  const scale = (v[3] === v[4] ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - below) / below));
  const [qx, qy] = [(scale * rx * py) / ry, (-scale * ry * px) / rx];
  const [cx, cy] = [level * qx - lift * qy + (x + toX) / 2, lift * qx + level * qy + (y + toY) / 2];
  const from = atan2((py - qy) / ry, (px - qx) / rx);
  let sweep = atan2((-py - qy) / ry, (-px - qx) / rx) - from;
  if (v[4] && sweep < 0) sweep += 2 * Math.PI;
  if (!v[4] && sweep > 0) sweep -= 2 * Math.PI;
  const count = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / count;
  const k = (4 / 3) * tan(step / 4);
  const at = (angle: number, along: number): [number, number] => {
    const ex = rx * (cos(angle) - along * sin(angle));
    const ey = ry * (sin(angle) + along * cos(angle));
    return [level * ex - lift * ey + cx, lift * ex + level * ey + cy];
  };
  for (let index = 0; index < count; index += 1) {
    const start = from + index * step;
    const end = index === count - 1 ? ([toX, toY] as const) : at(start + step, 0);
    curve(...at(start, k), ...at(start + step, -k), end[0], end[1]);
  }
}

export function ellipse(cx: number, cy: number, rx: number, ry: number): Command[] {
  return parsePath(`M${cx - rx} ${cy}A${rx} ${ry} 0 1 1 ${cx + rx} ${cy}A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`);
}

export function bounds(outline: Command[]): Box | undefined {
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

export const coordinate = (value: number) => String(Number(value.toFixed(4)) || 0);
export const write = (outline: Command[]) => outline.map(([op, ...at]) => [...at.map(coordinate), op].join(' ')).join(' ');

// ---- CSS ----------------------------------------------------------------------------

export interface Rule {
  /** Compound selectors from the outermost to the element itself; `child` when only a direct parent counts. */
  parts: Array<{ tag?: string; id?: string; classes: string[]; child?: boolean }>;
  weight: number;
  style: Style;
}

export function declarations(text: string): Style {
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

export function parseCss(source: string): Rule[] {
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

export function matches(rule: Rule, path: XmlElement[]): boolean {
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

/** How a viewBox fits its viewport. */
export function viewport(viewBox: number[], width: number, height: number, aspect = ''): Matrix {
  const [minX, minY, boxWidth, boxHeight] = viewBox;
  let [sx, sy] = [width / boxWidth, height / boxHeight];
  if (/none/.test(aspect)) return [sx, 0, 0, sy, -minX * sx, -minY * sy];
  sx = sy = /slice/.test(aspect) ? Math.max(sx, sy) : Math.min(sx, sy);
  const place = (letter: string, spare: number) => (new RegExp(`${letter}Min`).test(aspect) ? 0 : new RegExp(`${letter}Max`).test(aspect) ? spare : spare / 2);
  return [sx, 0, 0, sy, place('x', width - boxWidth * sx) - minX * sx, place('Y', height - boxHeight * sy) - minY * sy];
}

/** Where a point is before the matrix moved it. */
export function back(m: Matrix, x: number, y: number): [number, number] {
  const area = m[0] * m[3] - m[1] * m[2];
  const [dx, dy] = [x - m[4], y - m[5]];
  return [(m[3] * dx - m[2] * dy) / area, (m[0] * dy - m[1] * dx) / area];
}

export const reference = (value: string | undefined) => /^url\(\s*["']?#([^"')]+)["']?\s*\)/.exec(value ?? '')?.[1];
export const hrefOf = (element: XmlElement) => element.attrs.href ?? element.attrs['xlink:href'];

/** The box around a box that a matrix moved. */
export function moved(box: Box, m: Matrix): Box {
  const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  const [xs, ys] = [corners.map(([x]) => x), corners.map(([, y]) => y)];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export const joined = (a: Box | undefined, b: Box | undefined): Box | undefined =>
  a && b ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : a ?? b;

export const grown = (box: Box, by: number): Box => [box[0] - by, box[1] - by, box[2] + by, box[3] + by];

/** An outline to walk along: where each distance from its start is, and which way it goes there. */
export function walker(outline: Command[]): { total: number; at(distance: number): { x: number; y: number; angle: number } } {
  const parts: Array<{ from: number; length: number; x: number; y: number; toX: number; toY: number }> = [];
  let [x, y, startX, startY, total] = [0, 0, 0, 0, 0];
  const line = (toX: number, toY: number) => {
    const size = hypot(toX - x, toY - y);
    if (size > 0) parts.push({ from: total, length: size, x, y, toX, toY });
    total += size;
    [x, y] = [toX, toY];
  };
  for (const [op, ...v] of outline) {
    if (op === 'm') [x, y, startX, startY] = [v[0], v[1], v[0], v[1]];
    else if (op === 'l') line(v[0], v[1]);
    else if (op === 'h') line(startX, startY);
    else {
      const [fromX, fromY] = [x, y];
      const point = (a: number, b: number, c: number, d: number, t: number) => (1 - t) * (1 - t) * (1 - t) * a + 3 * (1 - t) * (1 - t) * t * b + 3 * (1 - t) * t * t * c + t * t * t * d;
      for (let step = 1; step <= 24; step += 1) line(point(fromX, v[0], v[2], v[4], step / 24), point(fromY, v[1], v[3], v[5], step / 24));
    }
  }
  return {
    total,
    at(distance) {
      const part = parts.find((one) => distance <= one.from + one.length) ?? parts[parts.length - 1];
      const share = (distance - part.from) / part.length;
      return { x: part.x + (part.toX - part.x) * share, y: part.y + (part.toY - part.y) * share, angle: atan2(part.toY - part.y, part.toX - part.x) };
    },
  };
}

/** CSS names of blend modes, and PDF's. */
export const BLEND_MODES: Record<string, string> = Object.fromEntries(
  ['Multiply', 'Screen', 'Overlay', 'Darken', 'Lighten', 'ColorDodge', 'ColorBurn', 'HardLight', 'SoftLight', 'Difference', 'Exclusion', 'Hue', 'Saturation', 'Color', 'Luminosity'].map((mode) => [
    mode.replace(/\B[A-Z]/g, '-$&').toLowerCase(),
    mode,
  ]),
);
