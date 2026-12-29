/**
 * Paints a piece of drawing into pixels, for the filters that have to see them. It reads the operators this package writes
 * itself (a form with paths, text, pictures, gradients, masks and forms in forms), so no browser is needed and the pixels
 * are the same everywhere.
 */

import type { EmbeddedFace } from './embedded.js';
import { outlineOf } from './glyphs.js';
import type { PdfImage, Raster } from './image.js';
import type { FontResources, Form, StoredForm } from './render.js';
import type { Name, PdfDict } from './serialize.js';
import type { Pixels } from './svg-noise.js';
import { back, clamp, IDENTITY, multiply, type Box, type Matrix } from './svg-parse.js';
import { cos, sin } from './steady.js';

/** Why something cannot be painted: letters without outlines, pictures nobody could read, or far too much work. */
export class PaintError extends Error {}

/** Lines looked at in each row of pixels. */
const LINES = 8;
/** Pixels touched, all layers together, before giving up: some seconds of work. */
const MOST_WORK = 1.5e9;
const MOST_STEPS = 3_000_000;
const DEEPEST = 40;

/** How much of each pixel in a box is covered, 0 to 1; nothing outside it. */
interface Cover {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  data: Float32Array;
}
/** Colours multiplied by their opacity, in a box. */
type Target = Cover;

type Path = Array<{ points: number[]; closed: boolean }>;
type RGB = [number, number, number];

interface State {
  matrix: Matrix;
  fill: RGB;
  line: RGB;
  width: number;
  cap: number;
  join: number;
  miter: number;
  dash: number[];
  phase: number;
  fillShare: number;
  lineShare: number;
  mode: string;
  clip?: Cover;
  mask?: Cover;
  font?: EmbeddedFace;
  size: number;
  spacing: number;
  rise: number;
  render: number;
}

const START: State = { matrix: IDENTITY, fill: [0, 0, 0], line: [0, 0, 0], width: 1, cap: 0, join: 0, miter: 10, dash: [], phase: 0, fillShare: 1, lineShare: 1, mode: 'Normal', size: 1, spacing: 0, rise: 0, render: 0 };

/** The pixels of a form in `region`. */
export function paint(resources: FontResources, form: Form, region: Box, width: number, height: number): Pixels {
  const painter = new Painter(resources);
  const target: Target = { x0: 0, y0: 0, x1: width, y1: height, data: new Float32Array(width * height * 4) };
  const [sx, sy] = [width / (region[2] - region[0]), height / (region[3] - region[1])];
  painter.form(form as StoredForm, { ...START, matrix: [sx, 0, 0, sy, -region[0] * sx, -region[1] * sy] }, target, 0);
  const { data } = target;
  for (let at = 0; at < data.length; at += 4) {
    const alpha = data[at + 3];
    for (let part = 0; part < 3; part += 1) data[at + part] = alpha > 1e-6 ? clamp(data[at + part] / alpha) : 0;
    data[at + 3] = alpha > 1e-6 ? clamp(alpha) : 0;
  }
  return { width, height, data, linear: false };
}

/** Whether all that a form shows can be painted. */
export function canPaint(resources: FontResources, form: Form): boolean {
  const seen = new Set<string>();
  const fonts = new Map(Array.from(resources.names, ([face, key]) => [key, face]));
  const images = new Map(Array.from(resources.imageNames, ([image, key]) => [key, image]));
  const forms = new Map(Array.from(resources.forms.values(), (one) => [one.key, one]));
  const masks = new Map(Array.from(resources.masks.values(), (one) => [one.key, one.form]));
  const look = ({ key, content }: StoredForm): boolean => {
    if (seen.has(key)) return true;
    seen.add(key);
    for (const [, name, op] of content.matchAll(/\/(\w+) (?:[-\d.]+ )?(Tf|Do|gs)(?=\s|$)/g)) {
      if (op === 'Tf' && !(fonts.get(name) as EmbeddedFace | undefined)?.font) return false;
      if (op === 'Do' && images.has(name) && !images.get(name)!.pixels) return false;
      const inner = op === 'Do' ? forms.get(name) : op === 'gs' ? masks.get(name) : undefined;
      if (inner && !look(inner)) return false;
    }
    return true;
  };
  return look(form as StoredForm);
}

class Painter {
  private readonly fonts: Map<string, EmbeddedFace>;
  private readonly images: Map<string, PdfImage>;
  private readonly forms: Map<string, StoredForm>;
  private readonly masks: Map<string, { form: StoredForm; by: string }>;
  private readonly programs = new Map<string, Token[]>();
  private work = 0;
  private steps = 0;

  constructor(private readonly resources: FontResources) {
    this.fonts = new Map(Array.from(resources.names, ([face, key]) => [key, face as EmbeddedFace]));
    this.images = new Map(Array.from(resources.imageNames, ([image, key]) => [key, image]));
    this.forms = new Map(Array.from(resources.forms.values(), (form) => [form.key, form]));
    this.masks = new Map(Array.from(resources.masks.values(), (mask) => [mask.key, mask]));
  }

  private spend(pixels: number): void {
    this.work += pixels;
    if (this.work > MOST_WORK) throw new PaintError('too much');
  }

  /** What a form shows, cut to its box. */
  form(form: StoredForm, state: State, target: Target, depth: number): void {
    if (depth > DEEPEST) return;
    const [left, top, right, bottom] = form.box;
    const box: Path = [{ points: [left, top, right, top, right, bottom, left, bottom], closed: true }];
    if (!form.group) {
      this.run(form, { ...state, clip: this.clipped(state, box, false, target) }, target, depth);
      return;
    }
    const cut = this.clipped(state, box, false, target);
    if (cut.x1 <= cut.x0 || cut.y1 <= cut.y0) return;
    const layer = this.layer(cut);
    this.run(form, { ...state, clip: undefined, mask: undefined, fillShare: 1, lineShare: 1, mode: 'Normal' }, layer, depth);
    const wide = (layer.x1 - layer.x0) * 4;
    const shown: RGB = [0, 0, 0];
    this.over(cut, { ...state, clip: undefined }, state.fillShare, target, (x, y) => {
      const at = (y - layer.y0) * wide + (x - layer.x0) * 4;
      const alpha = layer.data[at + 3];
      if (!alpha) return 0;
      for (let part = 0; part < 3; part += 1) shown[part] = layer.data[at + part] / alpha;
      return alpha;
    }, shown);
  }

  private layer({ x0, y0, x1, y1 }: Cover): Target {
    this.spend((x1 - x0) * (y1 - y0) * 2);
    return { x0, y0, x1, y1, data: new Float32Array((x1 - x0) * (y1 - y0) * 4) };
  }

  private run(form: StoredForm, start: State, target: Target, depth: number): void {
    let program = this.programs.get(form.key);
    if (!program) this.programs.set(form.key, (program = tokens(form.content)));
    let state = { ...start };
    const saved: State[] = [];
    let stack: Token[] = [];
    let path: Path = [];
    let rule: 'W' | 'W*' | undefined;
    let place: Matrix = IDENTITY;
    let letters: Path[] = [];
    const n = (index: number) => Number(stack[index]) || 0;
    const last = () => path[path.length - 1];
    const finish = () => {
      if (rule) state.clip = this.clipped(state, path, rule === 'W*', target);
      [path, rule] = [[], undefined];
    };
    const fill = (even: boolean, shape = path) => this.over(this.covered(shape, state.matrix, even, target, state.clip), state, state.fillShare, target, () => 1, state.fill);
    const stroke = (shape = path) => this.over(this.covered(this.stroked(shape, state), IDENTITY, false, target, state.clip), state, state.lineShare, target, () => 1, state.line);

    for (const token of program) {
      if (typeof token !== 'string' || token[0] === '/' || token[0] === '<') {
        stack.push(token);
        continue;
      }
      if ((this.steps += 1) > MOST_STEPS) throw new PaintError('too much');
      switch (token) {
        case 'q':
          saved.push({ ...state });
          break;
        case 'Q':
          state = saved.pop() ?? state;
          break;
        case 'cm':
          state.matrix = multiply(state.matrix, [n(0), n(1), n(2), n(3), n(4), n(5)]);
          break;
        case 'm':
          path.push({ points: [n(0), n(1)], closed: false });
          break;
        case 'l': {
          if (last()?.closed) path.push({ points: last().points.slice(0, 2), closed: false });
          last()?.points.push(n(0), n(1));
          break;
        }
        case 'c': {
          if (last()?.closed) path.push({ points: last().points.slice(0, 2), closed: false });
          if (last()) bent(last().points, [n(0), n(1), n(2), n(3), n(4), n(5)], state.matrix);
          break;
        }
        case 'h':
          if (last()) last().closed = true;
          break;
        case 're':
          path.push({ points: [n(0), n(1), n(0) + n(2), n(1), n(0) + n(2), n(1) + n(3), n(0), n(1) + n(3)], closed: true });
          break;
        case 'f':
        case 'f*':
          fill(token === 'f*');
          finish();
          break;
        case 'S':
          stroke();
          finish();
          break;
        case 'n':
          finish();
          break;
        case 'W':
        case 'W*':
          rule = token;
          break;
        case 'rg':
          state.fill = [n(0), n(1), n(2)];
          break;
        case 'RG':
          state.line = [n(0), n(1), n(2)];
          break;
        case 'w':
          state.width = n(0);
          break;
        case 'J':
          state.cap = n(0);
          break;
        case 'j':
          state.join = n(0);
          break;
        case 'M':
          state.miter = n(0);
          break;
        case 'd':
          state.dash = (stack[0] as Token[]).map(Number);
          state.phase = n(1);
          break;
        case 'gs':
          this.graphics(state, String(stack[0]).slice(1), target, depth);
          break;
        case 'sh':
          this.shading(state, String(stack[0]).slice(1), target);
          break;
        case 'Do': {
          const key = String(stack[0]).slice(1);
          const inner = this.forms.get(key);
          if (inner) this.form(inner, state, target, depth + 1);
          else if (this.images.has(key)) this.image(state, this.images.get(key)!, target);
          break;
        }
        case 'BT':
          place = IDENTITY;
          letters = [];
          break;
        case 'Tf':
          state.font = this.fonts.get(String(stack[0]).slice(1));
          state.size = n(1);
          break;
        case 'Tm':
          place = [n(0), n(1), n(2), n(3), n(4), n(5)];
          break;
        case 'Tc':
          state.spacing = n(0);
          break;
        case 'Ts':
          state.rise = n(0);
          break;
        case 'Tr':
          state.render = n(0);
          break;
        case 'Tj':
        case 'TJ': {
          const { font, size } = state;
          if (!font?.font) throw new PaintError('font');
          const scale = size / font.font.unitsPerEm;
          for (const part of token === 'TJ' ? (stack[0] as Token[]) : [stack[0]]) {
            if (typeof part === 'number') {
              place = multiply(place, [1, 0, 0, 1, (-part * size) / 1000, 0]);
              continue;
            }
            for (let at = 1; at + 4 < part.length; at += 4) {
              const id = parseInt(String(part).slice(at, at + 4), 16);
              const glyph = font.whole ? id : font.order[id] ?? 0;
              const shape = this.letter(font, glyph, multiply(place, [scale, 0, 0, scale, 0, state.rise]), state.matrix);
              if (state.render === 0 || state.render === 2) fill(false, shape);
              if (state.render === 1 || state.render === 2) stroke(shape);
              if (state.render === 7) letters.push(shape);
              const wide = Math.round((font.font.advance(glyph) * 1000) / font.font.unitsPerEm);
              place = multiply(place, [1, 0, 0, 1, (wide * size) / 1000 + state.spacing, 0]);
            }
          }
          break;
        }
        case 'ET':
          if (state.render === 7) state.clip = this.clipped(state, letters.flat(), false, target);
          break;
        default:
      }
      stack = [];
    }
  }

  private letter(font: EmbeddedFace, glyph: number, matrix: Matrix, outer: Matrix): Path {
    const path: Path = [];
    for (const [op, ...at] of outlineOf(font.font, glyph)) {
      const points = at.map((value, index) => (index % 2 ? matrix[1] * at[index - 1] + matrix[3] * value + matrix[5] : matrix[0] * value + matrix[2] * at[index + 1] + matrix[4]));
      if (op === 'm') path.push({ points, closed: true });
      else if (op === 'l') path[path.length - 1]?.points.push(...points);
      else if (path.length) bent(path[path.length - 1].points, points, outer);
    }
    return path;
  }

  // ---- shapes

  /** The part of each pixel inside a path. `within` is where it matters, and what it is cut with. */
  private covered(path: Path, matrix: Matrix, even: boolean, target: Cover, within?: Cover): Cover {
    const limit = within ?? target;
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    const shapes = path.filter(({ points }) => points.length > 4).map(({ points }) => {
      const out = new Float64Array(points.length);
      for (let index = 0; index < points.length; index += 2) {
        const [x, y] = [matrix[0] * points[index] + matrix[2] * points[index + 1] + matrix[4], matrix[1] * points[index] + matrix[3] * points[index + 1] + matrix[5]];
        [out[index], out[index + 1]] = [x, y];
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
      return out;
    });
    const x0 = Math.max(limit.x0, target.x0, Math.floor(left));
    const y0 = Math.max(limit.y0, target.y0, Math.floor(top));
    const x1 = Math.min(limit.x1, target.x1, Math.ceil(right));
    const y1 = Math.min(limit.y1, target.y1, Math.ceil(bottom));
    if (!(x1 > x0 && y1 > y0)) return { x0: 0, y0: 0, x1: 0, y1: 0, data: new Float32Array(0) };
    const [wide, tall] = [x1 - x0, y1 - y0];
    this.spend(wide * tall);
    const data = new Float32Array(wide * tall);
    const crossings: Array<number[] | undefined> = new Array(tall * LINES);
    for (const points of shapes) {
      for (let index = 0; index < points.length; index += 2) {
        const next = (index + 2) % points.length;
        const [ax, ay, bx, by] = [points[index] - x0, (points[index + 1] - y0) * LINES, points[next] - x0, (points[next + 1] - y0) * LINES];
        if (ay === by) continue;
        const [from, to, turn] = ay < by ? [ay, by, 1] : [by, ay, -1];
        // Each line runs through the middle of its strip.
        const slope = (bx - ax) / (by - ay);
        const end = Math.min(tall * LINES, Math.ceil(to - 0.5));
        for (let line = Math.max(0, Math.ceil(from - 0.5)); line < end; line += 1) (crossings[line] ??= []).push(ax + (line + 0.5 - ay) * slope, turn);
      }
    }
    const share = 1 / LINES;
    const steps = new Float32Array(wide + 2);
    for (let row = 0; row < tall; row += 1) {
      let any = false;
      for (let line = row * LINES; line < (row + 1) * LINES; line += 1) {
        const list = crossings[line];
        if (!list) continue;
        const order = Array.from({ length: list.length / 2 }, (_, index) => index).sort((a, b) => list[a * 2] - list[b * 2] || a - b);
        let winding = 0;
        for (let index = 0; index + 1 < order.length; index += 1) {
          winding += even ? 1 : list[order[index] * 2 + 1];
          if (!(even ? winding & 1 : winding)) continue;
          const from = Math.max(0, Math.min(wide, list[order[index] * 2]));
          const to = Math.max(0, Math.min(wide, list[order[index + 1] * 2]));
          if (to <= from) continue;
          any = true;
          // Written as changes from one pixel to the next: a run of any length is four numbers.
          const [first, final] = [Math.floor(from), Math.floor(to)];
          const [in1, in2] = [from - first, to - final];
          steps[first] += (1 - in1) * share;
          steps[first + 1] += in1 * share;
          steps[final] -= (1 - in2) * share;
          steps[final + 1] -= in2 * share;
        }
      }
      if (!any) continue;
      let sum = 0;
      for (let column = 0; column < wide; column += 1) {
        sum += steps[column];
        data[row * wide + column] = sum < 1e-5 ? 0 : sum > 0.99999 ? 1 : sum;
      }
      steps.fill(0);
    }
    const cover = { x0, y0, x1, y1, data };
    if (within) shared(cover, within);
    return cover;
  }

  private clipped(state: State, path: Path, even: boolean, target: Target): Cover {
    return this.covered(path, state.matrix, even, target, state.clip);
  }

  /** A line as shapes that together cover what it does. */
  private stroked(path: Path, state: State): Path {
    const { matrix, join, cap, miter } = state;
    const out: Path = [];
    const scale = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2])) || 1;
    // No thinner than the thinnest line a screen can show.
    const r = Math.max(state.width, 1 / scale) / 2;
    const add = (...points: number[]) => {
      const shape: number[] = [];
      let area = 0;
      for (let index = 0; index < points.length; index += 2) shape.push(matrix[0] * points[index] + matrix[2] * points[index + 1] + matrix[4], matrix[1] * points[index] + matrix[3] * points[index + 1] + matrix[5]);
      for (let index = 0; index < shape.length; index += 2) {
        const next = (index + 2) % shape.length;
        area += shape[index] * shape[next + 1] - shape[next] * shape[index + 1];
      }
      // All the same way around, or they would cancel each other.
      if (area < 0) {
        const turned: number[] = [];
        for (let index = shape.length - 2; index >= 0; index -= 2) turned.push(shape[index], shape[index + 1]);
        out.push({ points: turned, closed: true });
      } else if (area > 0) out.push({ points: shape, closed: true });
    };
    const corners = Math.max(8, Math.min(64, Math.ceil(Math.sqrt(r * scale) * 6)));
    const circle = Array.from({ length: corners }, (_, index) => [Math.fround(cos((index / corners) * 2 * Math.PI)) * r, Math.fround(sin((index / corners) * 2 * Math.PI)) * r]);
    const round = (x: number, y: number) => add(...circle.flatMap(([dx, dy]) => [x + dx, y + dy]));

    for (const piece of state.dash.some((length) => length > 0) ? dashed(path, state.dash, state.phase, scale) : path) {
      const points: number[] = [];
      for (let index = 0; index < piece.points.length; index += 2) {
        const [x, y] = [piece.points[index], piece.points[index + 1]];
        if (!points.length || x !== points[points.length - 2] || y !== points[points.length - 1]) points.push(x, y);
      }
      if (piece.closed && points.length > 4 && points[0] === points[points.length - 2] && points[1] === points[points.length - 1]) points.length -= 2;
      const count = points.length / 2;
      if (count === 1) {
        // A dot, when its ends show.
        const [x, y] = points;
        if (cap === 1) round(x, y);
        else if (cap === 2) add(x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r);
        continue;
      }
      const closed = piece.closed && count > 2;
      const at = (index: number) => [points[(index % count) * 2], points[(index % count) * 2 + 1]];
      const ways: Array<[number, number]> = [];
      for (let index = 0; index < (closed ? count : count - 1); index += 1) {
        const [[ax, ay], [bx, by]] = [at(index), at(index + 1)];
        const long = Math.sqrt((bx - ax) * (bx - ax) + (by - ay) * (by - ay));
        const way: [number, number] = [(bx - ax) / long, (by - ay) / long];
        ways.push(way);
        const [nx, ny] = [-way[1] * r, way[0] * r];
        const before = !closed && cap === 2 && index === 0 ? r : 0;
        const after = !closed && cap === 2 && index === count - 2 ? r : 0;
        const [px, py, qx, qy] = [ax - way[0] * before, ay - way[1] * before, bx + way[0] * after, by + way[1] * after];
        add(px + nx, py + ny, qx + nx, qy + ny, qx - nx, qy - ny, px - nx, py - ny);
      }
      if (!closed && cap === 1) {
        round(points[0], points[1]);
        round(points[count * 2 - 2], points[count * 2 - 1]);
      }
      for (let index = closed ? 0 : 1; index < (closed ? count : count - 1); index += 1) {
        const [x, y] = at(index);
        const [a, b] = [ways[(index + ways.length - 1) % ways.length], ways[index]];
        const cross = a[0] * b[1] - a[1] * b[0];
        const dot = a[0] * b[0] + a[1] * b[1];
        if (Math.abs(cross) < 1e-6 && dot > 0) continue;
        if (join === 1) {
          round(x, y);
          continue;
        }
        const side = cross > 0 ? -r : r;
        const [ax, ay, bx, by] = [x - a[1] * side, y + a[0] * side, x - b[1] * side, y + b[0] * side];
        // How far the tip is, in halves of the width: more than allowed and it is cut off.
        const long = 2 / (1 + dot);
        if (join === 0 && dot > -0.9999 && long <= miter * miter) add(x, y, ax, ay, x + ((ax + bx) / 2 - x) * long, y + ((ay + by) / 2 - y) * long, bx, by);
        else add(x, y, ax, ay, bx, by);
      }
    }
    return out;
  }

  // ---- paint

  /** Lay a colour over the target where it is covered. `share` says how much there is of it at a pixel. */
  private over(cover: Cover, state: State, opacity: number, target: Target, share: (x: number, y: number) => number, color: RGB): void {
    const { mask, mode } = state;
    const [wide, across] = [cover.x1 - cover.x0, (target.x1 - target.x0) * 4];
    this.spend(wide * (cover.y1 - cover.y0));
    const { data } = target;
    const blend = mode === 'Normal' ? undefined : BLENDS[mode];
    const whole = WHOLE.has(mode);
    const [below, mixed]: RGB[] = [[0, 0, 0], [0, 0, 0]];
    for (let y = cover.y0; y < cover.y1; y += 1) {
      for (let x = cover.x0; x < cover.x1; x += 1) {
        let alpha = cover.data[(y - cover.y0) * wide + x - cover.x0] * opacity;
        if (!alpha) continue;
        if (mask) alpha *= x < mask.x0 || x >= mask.x1 || y < mask.y0 || y >= mask.y1 ? 0 : mask.data[(y - mask.y0) * (mask.x1 - mask.x0) + x - mask.x0];
        if (!alpha || !(alpha *= share(x, y))) continue;
        const at = (y - target.y0) * across + (x - target.x0) * 4;
        const there = data[at + 3];
        if (blend || whole) {
          for (let part = 0; part < 3; part += 1) below[part] = there ? data[at + part] / there : 0;
          if (whole) mixAll(mode, below, color, mixed);
          else for (let part = 0; part < 3; part += 1) mixed[part] = blend!(below[part], color[part]);
        }
        for (let part = 0; part < 3; part += 1) {
          const own = blend || whole ? color[part] * (1 - there) + mixed[part] * there : color[part];
          data[at + part] = data[at + part] * (1 - alpha) + own * alpha;
        }
        data[at + 3] = there + alpha - there * alpha;
      }
    }
  }

  private graphics(state: State, key: string, target: Target, depth: number): void {
    const mask = this.masks.get(key);
    if (mask) {
      const box = state.clip ?? target;
      const layer = this.layer({ ...box, data: EMPTY });
      if (depth < DEEPEST) this.form(mask.form, { ...START, matrix: state.matrix }, layer, depth + 1);
      const data = new Float32Array(layer.data.length / 4);
      for (let index = 0; index < data.length; index += 1) {
        const [r, g, b, a] = [layer.data[index * 4], layer.data[index * 4 + 1], layer.data[index * 4 + 2], layer.data[index * 4 + 3]];
        data[index] = mask.by === 'Alpha' ? a : 0.3 * r + 0.59 * g + 0.11 * b;
      }
      state.mask = { ...layer, data };
      return;
    }
    const entries = this.resources.others.get('ExtGState')?.get(key);
    if (!entries) return;
    if (entries.ca !== undefined) state.fillShare = Number(entries.ca);
    if (entries.CA !== undefined) state.lineShare = Number(entries.CA);
    if (entries.BM !== undefined) state.mode = (entries.BM as Name).name;
  }

  private shading(state: State, key: string, target: Target): void {
    const entries = this.resources.others.get('Shading')?.get(key);
    const cover = state.clip ?? whole(target);
    const [a, b, c, d] = state.matrix;
    if (!entries || Math.abs(a * d - b * c) < 1e-12) return;
    const coords = (entries.Coords as number[]).map(Number);
    const stops = stopsOf(entries.Function as PdfDict);
    const color: RGB = [0, 0, 0];
    const along = coords.length === 4 ? straight(coords) : between(coords);
    const [ox, oy] = back(state.matrix, 0.5, 0.5);
    const [rx, ry] = back(state.matrix, 1.5, 0.5);
    const [dx, dy] = back(state.matrix, 0.5, 1.5);
    this.over(cover, { ...state }, state.fillShare, target, (x, y) => {
      const t = along(ox + x * (rx - ox) + y * (dx - ox), oy + x * (ry - oy) + y * (dy - oy));
      if (t === undefined) return 0;
      const at = clamp(t);
      let index = 0;
      while (index + 1 < stops.length && at >= stops[index].to) index += 1;
      const { from, to, start, end } = stops[index];
      const share = clamp((at - from) / (to - from));
      for (let part = 0; part < 3; part += 1) color[part] = (start[part] ?? start[0]) + ((end[part] ?? end[0]) - (start[part] ?? start[0])) * share;
      return 1;
    }, color);
  }

  private image(state: State, image: PdfImage, target: Target): void {
    let source = image.pixels;
    if (!source) throw new PaintError('picture');
    const { matrix } = state;
    const cover = this.covered([{ points: [0, 0, 1, 0, 1, 1, 0, 1], closed: true }], matrix, false, target, state.clip);
    if (!cover.data.length || Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]) < 1e-12) return;
    // Pictures with more pixels than there is room for are made smaller first, so that none is left out.
    const less = (pixels: number, x: number, y: number) => Math.max(1, Math.floor(pixels / Math.max(1, Math.sqrt(x * x + y * y))));
    source = smaller(source, less(source.width, matrix[0], matrix[1]), less(source.height, matrix[2], matrix[3]));
    const { width, height, data } = source;
    const color: RGB = [0, 0, 0];
    const [ox, oy] = back(matrix, 0.5, 0.5);
    const [rx, ry] = back(matrix, 1.5, 0.5);
    const [dx, dy] = back(matrix, 0.5, 1.5);
    this.over(cover, state, state.fillShare, target, (x, y) => {
      const u = Math.max(0, Math.min(width - 1, (ox + x * (rx - ox) + y * (dx - ox)) * width - 0.5));
      const v = Math.max(0, Math.min(height - 1, (1 - (oy + x * (ry - oy) + y * (dy - oy))) * height - 0.5));
      const [left, top] = [Math.floor(u), Math.floor(v)];
      const [fx, fy] = [u - left, v - top];
      let alpha = 0;
      color[0] = color[1] = color[2] = 0;
      for (let corner = 0; corner < 4; corner += 1) {
        const weight = (corner & 1 ? fx : 1 - fx) * (corner & 2 ? fy : 1 - fy);
        if (!weight) continue;
        const at = ((top + (corner >> 1)) * width + left + (corner & 1)) * 4;
        const own = (weight * data[at + 3]) / 255;
        alpha += own;
        for (let part = 0; part < 3; part += 1) color[part] += (own * data[at + part]) / 255;
      }
      if (alpha) for (let part = 0; part < 3; part += 1) color[part] /= alpha;
      return alpha;
    }, color);
  }
}

const EMPTY = new Float32Array(0);
const whole = ({ x0, y0, x1, y1 }: Cover): Cover => ({ x0, y0, x1, y1, data: new Float32Array((x1 - x0) * (y1 - y0)).fill(1) });

/** Keep of a cover what another covers too; it is inside the box of that. */
function shared(cover: Cover, other: Cover): void {
  const [wide, across] = [cover.x1 - cover.x0, other.x1 - other.x0];
  for (let y = cover.y0; y < cover.y1; y += 1) {
    for (let x = cover.x0; x < cover.x1; x += 1) cover.data[(y - cover.y0) * wide + x - cover.x0] *= other.data[(y - other.y0) * across + x - other.x0];
  }
}

/** Add a curve to a line, as so many short ones that nobody sees them. */
function bent(points: number[], [x1, y1, x2, y2, x3, y3]: number[], m: Matrix): void {
  const [x0, y0] = [points[points.length - 2], points[points.length - 1]];
  const size = (x: number, y: number) => Math.abs(m[0] * x + m[2] * y) + Math.abs(m[1] * x + m[3] * y);
  const bend = size(x0 - 2 * x1 + x2, y0 - 2 * y1 + y2) + size(x1 - 2 * x2 + x3, y1 - 2 * y2 + y3);
  const count = Math.max(1, Math.min(100, Math.ceil(Math.sqrt(bend * 3)) || 1));
  for (let step = 1; step < count; step += 1) {
    const t = step / count;
    const s = 1 - t;
    points.push(s * s * s * x0 + 3 * s * s * t * x1 + 3 * s * t * t * x2 + t * t * t * x3, s * s * s * y0 + 3 * s * s * t * y1 + 3 * s * t * t * y2 + t * t * t * y3);
  }
  points.push(x3, y3);
}

/** The dashes of a line, each a line of its own. */
function dashed(path: Path, dash: number[], phase: number, scale: number): Path {
  const out: Path = [];
  const total = dash.reduce((sum, length) => sum + length, 0) * (dash.length % 2 ? 2 : 1);
  // Dashes too fine to see are a line.
  if (total * scale < 0.1) return path;
  for (const { points, closed } of path) {
    const all = closed ? [...points, points[0], points[1]] : points;
    let index = 0;
    let left = phase % total;
    while (left >= dash[index % dash.length]) {
      left -= dash[index % dash.length];
      index += 1;
    }
    left = dash[index % dash.length] - left;
    let now: number[] | undefined = index % 2 ? undefined : [all[0], all[1]];
    for (let at = 0; at + 3 < all.length; at += 2) {
      let [x, y] = [all[at], all[at + 1]];
      const [toX, toY] = [all[at + 2], all[at + 3]];
      let long = Math.sqrt((toX - x) * (toX - x) + (toY - y) * (toY - y));
      while (long > left) {
        [x, y] = [x + ((toX - x) * left) / long, y + ((toY - y) * left) / long];
        long -= left;
        if (now) out.push({ points: [...now, x, y], closed: false });
        index += 1;
        now = index % 2 ? undefined : [x, y];
        left = dash[index % dash.length];
        if (out.length > 100_000) throw new PaintError('too much');
        if (!left && !dash[(index + 1) % dash.length]) break;
      }
      left -= long;
      now?.push(toX, toY);
    }
    if (now) out.push({ points: now, closed: false });
  }
  return out;
}

/** Where a gradient is at a point: 0 at its start, 1 at its end. */
function straight([x0, y0, x1, y1]: number[]): (x: number, y: number) => number {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const long = dx * dx + dy * dy;
  return (x, y) => (long ? ((x - x0) * dx + (y - y0) * dy) / long : 1);
}

/** The same for one that goes from one circle to another: the last circle that has the point on it. */
function between([x0, y0, r0, x1, y1, r1]: number[]): (x: number, y: number) => number | undefined {
  const [dx, dy, dr] = [x1 - x0, y1 - y0, r1 - r0];
  const a = dx * dx + dy * dy - dr * dr;
  return (x, y) => {
    const [px, py] = [x - x0, y - y0];
    const b = px * dx + py * dy + r0 * dr;
    const c = px * px + py * py - r0 * r0;
    if (Math.abs(a) < 1e-12) return b && r0 + (c / (2 * b)) * dr >= 0 ? c / (2 * b) : undefined;
    const inside = b * b - a * c;
    if (inside < 0) return undefined;
    const root = Math.sqrt(inside);
    const [far, near] = a > 0 ? [(b + root) / a, (b - root) / a] : [(b - root) / a, (b + root) / a];
    return r0 + far * dr >= 0 ? far : r0 + near * dr >= 0 ? near : undefined;
  };
}

/** The stretches of a gradient, from the function written for it. */
function stopsOf(source: PdfDict): Array<{ from: number; to: number; start: number[]; end: number[] }> {
  const one = (part: PdfDict, from: number, to: number) => ({ from, to, start: part.C0 as number[], end: part.C1 as number[] });
  if (!source.Functions) return [one(source, 0, 1)];
  const bounds = [0, ...(source.Bounds as number[]), 1];
  return (source.Functions as PdfDict[]).map((part, index) => one(part, bounds[index], bounds[index + 1]));
}

/** A picture with that many pixels taken together in each direction. */
export function smaller(source: Raster, byX: number, byY: number): Raster {
  if (byX <= 1 && byY <= 1) return source;
  const [width, height] = [Math.ceil(source.width / byX), Math.ceil(source.height / byY)];
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sums = [0, 0, 0, 0];
      let count = 0;
      for (let v = y * byY; v < Math.min(source.height, (y + 1) * byY); v += 1) {
        for (let u = x * byX; u < Math.min(source.width, (x + 1) * byX); u += 1) {
          const at = (v * source.width + u) * 4;
          const alpha = source.data[at + 3];
          for (let part = 0; part < 3; part += 1) sums[part] += source.data[at + part] * alpha;
          sums[3] += alpha;
          count += 1;
        }
      }
      const at = (y * width + x) * 4;
      if (sums[3]) for (let part = 0; part < 3; part += 1) data[at + part] = Math.round(sums[part] / sums[3]);
      data[at + 3] = Math.round(sums[3] / count);
    }
  }
  return { width, height, data };
}

// ---- blending -------------------------------------------------------------------------

/** What becomes of a colour above another, one part of it at a time. */
export const BLENDS: Record<string, (below: number, above: number) => number> = {
  Normal: (_, s) => s,
  Multiply: (b, s) => b * s,
  Screen: (b, s) => b + s - b * s,
  Overlay: (b, s) => BLENDS.HardLight(s, b),
  Darken: (b, s) => Math.min(b, s),
  Lighten: (b, s) => Math.max(b, s),
  ColorDodge: (b, s) => (b <= 0 ? 0 : s >= 1 ? 1 : Math.min(1, b / (1 - s))),
  ColorBurn: (b, s) => (b >= 1 ? 1 : s <= 0 ? 0 : 1 - Math.min(1, (1 - b) / s)),
  HardLight: (b, s) => (s <= 0.5 ? 2 * b * s : BLENDS.Screen(b, 2 * s - 1)),
  SoftLight: (b, s) => (s <= 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b)),
  Difference: (b, s) => Math.abs(b - s),
  Exclusion: (b, s) => b + s - 2 * b * s,
};
export const WHOLE = new Set(['Hue', 'Saturation', 'Color', 'Luminosity']);

const lightness = (c: ArrayLike<number>) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const spread = (c: ArrayLike<number>) => Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]);

/** The four ways that need all of the colour. */
export function mixAll(mode: string, below: ArrayLike<number>, above: ArrayLike<number>, out: { [index: number]: number }): void {
  const base = mode === 'Hue' || mode === 'Color' ? above : below;
  const rich = mode === 'Hue' ? spread(below) : mode === 'Saturation' ? spread(above) : undefined;
  const light = lightness(mode === 'Luminosity' ? above : below);
  let color = [base[0], base[1], base[2]];
  if (rich !== undefined) {
    const [low, range] = [Math.min(...color), spread(color)];
    color = color.map((value) => (range ? ((value - low) * rich) / range : 0));
  }
  const by = light - lightness(color);
  color = color.map((value) => value + by);
  const [level, low, high] = [lightness(color), Math.min(...color), Math.max(...color)];
  if (low < 0) color = color.map((value) => level + ((value - level) * level) / (level - low));
  if (high > 1) color = color.map((value) => level + ((value - level) * (1 - level)) / (high - level));
  for (let part = 0; part < 3; part += 1) out[part] = clamp(color[part]);
}

// ---- operators --------------------------------------------------------------------------

type Token = string | number | Token[];

/** Numbers, names, letters as hexadecimal, lists and operators. Dictionaries only say things about the text, so they are left out. */
function tokens(content: string): Token[] {
  const lists: Token[][] = [[]];
  for (let at = 0; at < content.length; ) {
    const char = content[at];
    if (char <= ' ') at += 1;
    else if (char === '(') at = afterText(content, at);
    else if (char === '<' && content[at + 1] === '<') {
      let depth = 0;
      do {
        if (content[at] === '(') {
          at = afterText(content, at);
          continue;
        }
        const two = content.slice(at, at + 2);
        if (two === '<<' || two === '>>') {
          depth += two === '<<' ? 1 : -1;
          at += 2;
        } else if (content[at] === '<') at = content.indexOf('>', at) + 1 || content.length;
        else at += 1;
      } while (depth && at < content.length);
    } else if (char === '<') {
      const end = content.indexOf('>', at) + 1 || content.length;
      lists[lists.length - 1].push(content.slice(at, end));
      at = end;
    } else if (char === '[') {
      lists.push([]);
      at += 1;
    } else if (char === ']') {
      const list = lists.pop()!;
      lists[lists.length - 1]?.push(list);
      at += 1;
    } else {
      let end = at + 1;
      while (end < content.length && !/[\s[\]<>(/]/.test(content[end])) end += 1;
      const word = content.slice(at, end);
      const value = Number(word);
      lists[lists.length - 1].push(Number.isNaN(value) ? word : value);
      at = end;
    }
  }
  return lists[0] ?? [];
}

function afterText(content: string, at: number): number {
  let depth = 0;
  do {
    if (content[at] === '\\') at += 1;
    else if (content[at] === '(') depth += 1;
    else if (content[at] === ')') depth -= 1;
    at += 1;
  } while (depth && at < content.length);
  return at;
}
