/**
 * The outlines of letters, read from the font file, for the few drawings that need their pixels. TrueType and CFF fonts
 * (the usual .ttf and .otf files) both come out as lines and cubic curves, in the units of the font.
 */

import type { SfntFont } from './sfnt.js';

export type Outline = Array<['m' | 'l', number, number] | ['c', number, number, number, number, number, number]>;

/** Glyphs made of glyphs made of glyphs... a damaged font may go round in circles. */
const DEEPEST = 8;

const known = new WeakMap<SfntFont, Map<number, Outline>>();
const programs = new WeakMap<SfntFont, Cff | null>();

/** The outline of a glyph: empty for a space, or for one that is damaged. */
export function outlineOf(font: SfntFont, glyph: number): Outline {
  let own = known.get(font);
  if (!own) known.set(font, (own = new Map()));
  let outline = own.get(glyph);
  if (!outline) {
    try {
      outline = font.cff ? ofCff(font, glyph) : ofTrueType(font, glyph, 0);
    } catch {
      outline = [];
    }
    own.set(glyph, outline);
  }
  return outline;
}

function ofTrueType(font: SfntFont, glyph: number, depth: number): Outline {
  const bytes = font.glyph(glyph);
  if (bytes.length < 10 || depth > DEEPEST) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const contours = view.getInt16(0);
  const out: Outline = [];
  if (contours < 0) {
    for (const { glyph: part, at } of font.components(bytes)) {
      const flags = view.getUint16(at - 2);
      const words = flags & 1;
      // Parts placed by matching points are rare, and left where they are.
      const [dx, dy] = !(flags & 2) ? [0, 0] : words ? [view.getInt16(at + 2), view.getInt16(at + 4)] : [view.getInt8(at + 2), view.getInt8(at + 3)];
      const rest = at + (words ? 6 : 4);
      const share = (index: number) => view.getInt16(rest + index * 2) / 16384;
      const [a, b, c, d] = flags & 8 ? [share(0), 0, 0, share(0)] : flags & 0x40 ? [share(0), 0, 0, share(1)] : flags & 0x80 ? [share(0), share(1), share(2), share(3)] : [1, 0, 0, 1];
      for (const [op, ...at] of ofTrueType(font, part, depth + 1)) {
        out.push([op, ...at.map((value, index) => (index % 2 ? b * at[index - 1] + d * value + dy : a * value + c * at[index + 1] + dx))] as Outline[number]);
      }
    }
    return out;
  }

  const ends = Array.from({ length: contours }, (_, index) => view.getUint16(10 + index * 2));
  const count = contours ? ends[contours - 1] + 1 : 0;
  let at = 10 + contours * 2;
  at += 2 + view.getUint16(at);
  const flags = new Uint8Array(count);
  for (let index = 0; index < count; ) {
    const flag = view.getUint8(at++);
    flags[index++] = flag;
    if (flag & 8) for (let more = view.getUint8(at++); more > 0 && index < count; more -= 1) flags[index++] = flag;
  }
  const along = (short: number, same: number) => {
    let value = 0;
    return Array.from(flags, (flag) => {
      if (flag & short) value += flag & same ? view.getUint8(at++) : -view.getUint8(at++);
      else if (!(flag & same)) {
        value += view.getInt16(at);
        at += 2;
      }
      return value;
    });
  };
  const xs = along(2, 16);
  const ys = along(4, 32);
  let start = 0;
  for (const end of ends) {
    const points = Array.from({ length: end - start + 1 }, (_, index) => ({ x: xs[start + index], y: ys[start + index], on: flags[start + index] & 1 }));
    start = end + 1;
    if (points.length < 2) continue;
    // Between two points beside the line there is one on it.
    const middle = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, on: 1 });
    const first = points.findIndex((point) => point.on);
    const turned = first < 0 ? [middle(points[points.length - 1], points[0]), ...points] : [...points.slice(first), ...points.slice(0, first)];
    turned.push(turned[0]);
    let last = turned[0];
    out.push(['m', last.x, last.y]);
    for (let index = 1; index < turned.length; index += 1) {
      const point = turned[index];
      if (point.on) {
        out.push(['l', point.x, point.y]);
        last = point;
        continue;
      }
      const next = turned[index + 1];
      const to = next.on ? next : middle(point, next);
      out.push(['c', last.x + (point.x - last.x) * (2 / 3), last.y + (point.y - last.y) * (2 / 3), to.x + (point.x - to.x) * (2 / 3), to.y + (point.y - to.y) * (2 / 3), to.x, to.y]);
      last = to;
      if (next.on) index += 1;
    }
  }
  return out;
}

// ---- CFF ------------------------------------------------------------------------------

interface Cff {
  glyphs: Uint8Array[];
  shared: Uint8Array[];
  /** The subroutines of each glyph. */
  own(glyph: number): Uint8Array[];
}

function readCff(bytes: Uint8Array): Cff {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const list = (at: number): { items: Uint8Array[]; end: number } => {
    const count = view.getUint16(at);
    if (!count) return { items: [], end: at + 2 };
    const size = view.getUint8(at + 2);
    const offset = (index: number) => {
      let value = 0;
      for (let byte = 0; byte < size; byte += 1) value = value * 256 + view.getUint8(at + 3 + index * size + byte);
      return value;
    };
    const base = at + 2 + (count + 1) * size;
    return { items: Array.from({ length: count }, (_, index) => bytes.subarray(base + offset(index), base + offset(index + 1))), end: base + offset(count) };
  };
  /** Only whole numbers are of use here; others are left as 0. */
  const dict = (data: Uint8Array): Map<number, number[]> => {
    const out = new Map<number, number[]>();
    let numbers: number[] = [];
    for (let at = 0; at < data.length; ) {
      const byte = data[at++];
      if (byte <= 21) {
        out.set(byte === 12 ? 1200 + data[at++] : byte, numbers);
        numbers = [];
      } else if (byte === 28) numbers.push((((data[at++] << 8) | data[at++]) << 16) >> 16);
      else if (byte === 29) numbers.push((data[at++] << 24) | (data[at++] << 16) | (data[at++] << 8) | data[at++]);
      else if (byte === 30) {
        while (at < data.length && (data[at] & 15) !== 15) at += 1;
        at += 1;
        numbers.push(0);
      } else if (byte <= 246) numbers.push(byte - 139);
      else if (byte <= 250) numbers.push((byte - 247) * 256 + data[at++] + 108);
      else numbers.push(-(byte - 251) * 256 - data[at++] - 108);
    }
    return out;
  };
  const subroutines = (from: Map<number, number[]>): Uint8Array[] => {
    const [size, offset] = from.get(18) ?? [0, 0];
    const start = size ? dict(bytes.subarray(offset, offset + size)).get(19)?.[0] : undefined;
    return start ? list(offset + start).items : [];
  };
  const names = list(view.getUint8(2));
  const tops = list(names.end);
  const shared = list(list(tops.end).end).items;
  const top = dict(tops.items[0]);
  const glyphs = list(top.get(17)![0]).items;
  const fonts = top.has(1236) ? list(top.get(1236)![0]).items.map((item) => subroutines(dict(item))) : [subroutines(top)];
  const select = top.get(1237)?.[0];
  const own = (glyph: number): Uint8Array[] => {
    if (select === undefined) return fonts[0];
    if (view.getUint8(select) === 0) return fonts[view.getUint8(select + 1 + glyph)] ?? [];
    let font = 0;
    for (let index = 0; index < view.getUint16(select + 1) && view.getUint16(select + 3 + index * 3) <= glyph; index += 1) font = view.getUint8(select + 5 + index * 3);
    return fonts[font] ?? [];
  };
  return { glyphs, shared, own };
}

function ofCff(font: SfntFont, glyph: number): Outline {
  let cff = programs.get(font);
  if (cff === undefined) {
    const table = font.tables.get('CFF ');
    cff = table ? readCff(font.bytes.subarray(table.offset, table.offset + table.length)) : null;
    programs.set(font, cff);
  }
  const program = cff?.glyphs[glyph];
  if (!cff || !program) return [];
  const { shared } = cff;
  const own = cff.own(glyph);
  const out: Outline = [];
  let [x, y, hints, steps] = [0, 0, 0, 0];
  let stack: number[] = [];
  let done = false;
  const move = (dx: number, dy: number) => out.push(['m', (x += dx), (y += dy)]);
  const line = (dx: number, dy: number) => out.push(['l', (x += dx), (y += dy)]);
  const curve = (a: number, b: number, c: number, d: number, e: number, f: number) => {
    const [x1, y1] = [x + a, y + b];
    const [x2, y2] = [x1 + c, y1 + d];
    out.push(['c', x1, y1, x2, y2, (x = x2 + e), (y = y2 + f)]);
  };
  const run = (code: Uint8Array, depth: number): void => {
    for (let at = 0; at < code.length && !done; ) {
      if ((steps += 1) > 100_000) throw new Error('endless');
      const op = code[at++];
      if (op >= 32 || op === 28) {
        if (op === 28) {
          stack.push((((code[at] << 8) | code[at + 1]) << 16) >> 16);
          at += 2;
        } else if (op <= 246) stack.push(op - 139);
        else if (op <= 250) stack.push((op - 247) * 256 + code[at++] + 108);
        else if (op <= 254) stack.push(-(op - 251) * 256 - code[at++] - 108);
        else {
          stack.push(((code[at] << 24) | (code[at + 1] << 16) | (code[at + 2] << 8) | code[at + 3]) / 65536);
          at += 4;
        }
        continue;
      }
      const s = stack;
      if (op === 10 || op === 29) {
        const from = op === 10 ? own : shared;
        const index = (s.pop() ?? 0) + (from.length < 1240 ? 107 : from.length < 33900 ? 1131 : 32768);
        if (from[index] && depth < 12) run(from[index], depth + 1);
        continue;
      }
      if (op === 11) return;
      stack = [];
      switch (op) {
        case 1:
        case 3:
        case 18:
        case 23:
          hints += s.length >> 1;
          break;
        case 19:
        case 20:
          hints += s.length >> 1;
          at += (hints + 7) >> 3;
          break;
        // The first of them may have the width in front.
        case 21:
          move(s[s.length - 2] ?? 0, s[s.length - 1] ?? 0);
          break;
        case 22:
          move(s[s.length - 1] ?? 0, 0);
          break;
        case 4:
          move(0, s[s.length - 1] ?? 0);
          break;
        case 5:
          for (let i = 0; i + 1 < s.length; i += 2) line(s[i], s[i + 1]);
          break;
        case 6:
        case 7:
          s.forEach((by, i) => ((i % 2 === 0) === (op === 6) ? line(by, 0) : line(0, by)));
          break;
        case 8:
        case 24: {
          let i = 0;
          for (; i + 5 < s.length; i += 6) curve(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], s[i + 5]);
          if (op === 24) line(s[i], s[i + 1]);
          break;
        }
        case 25: {
          let i = 0;
          for (; i + 7 < s.length; i += 2) line(s[i], s[i + 1]);
          curve(s[i], s[i + 1], s[i + 2], s[i + 3], s[i + 4], s[i + 5]);
          break;
        }
        case 26: {
          let i = s.length % 4;
          for (let first = i ? s[0] : 0; i + 3 < s.length; i += 4, first = 0) curve(first, s[i], s[i + 1], s[i + 2], 0, s[i + 3]);
          break;
        }
        case 27: {
          let i = s.length % 4;
          for (let first = i ? s[0] : 0; i + 3 < s.length; i += 4, first = 0) curve(s[i], first, s[i + 1], s[i + 2], s[i + 3], 0);
          break;
        }
        case 30:
        case 31: {
          let across = op === 31;
          for (let i = 0; i + 3 < s.length; i += 4, across = !across) {
            const last = s.length - i === 5 ? s[i + 4] : 0;
            if (across) curve(s[i], 0, s[i + 1], s[i + 2], last, s[i + 3]);
            else curve(0, s[i], s[i + 1], s[i + 2], s[i + 3], last);
          }
          break;
        }
        case 12: {
          const kind = code[at++];
          const back = y;
          if (kind === 35) {
            curve(s[0], s[1], s[2], s[3], s[4], s[5]);
            curve(s[6], s[7], s[8], s[9], s[10], s[11]);
          } else if (kind === 34) {
            curve(s[0], 0, s[1], s[2], s[3], 0);
            curve(s[4], 0, s[5], back - y, s[6], 0);
          } else if (kind === 36) {
            curve(s[0], s[1], s[2], s[3], s[4], 0);
            curve(s[5], 0, s[6], s[7], s[8], back - y - s[7]);
          } else if (kind === 37) {
            const [dx, dy] = [s[0] + s[2] + s[4] + s[6] + s[8], s[1] + s[3] + s[5] + s[7] + s[9]];
            curve(s[0], s[1], s[2], s[3], s[4], s[5]);
            if (Math.abs(dx) > Math.abs(dy)) curve(s[6], s[7], s[8], s[9], s[10], back - y - s[7] - s[9]);
            else curve(s[6], s[7], s[8], s[9], -dx, s[10]);
          }
          break;
        }
        case 14:
          done = true;
          break;
        default:
      }
    }
  };
  run(program, 0);
  return out;
}
