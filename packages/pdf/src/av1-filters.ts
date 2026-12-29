/** What AV1 does to a picture once its blocks are decoded: smooth the edges between them, remove ringing, and restore it. */

import type { Pause } from './image.js';
import { loopLevels, unitsOf, type Frame, type Unit } from './av1.js';

const TX_W = [2, 3, 4, 5, 6, 2, 3, 3, 4, 4, 5, 5, 6, 2, 4, 3, 5, 4, 6];
const TX_H = [2, 3, 4, 5, 6, 3, 2, 4, 3, 5, 4, 6, 5, 4, 2, 5, 3, 6, 4];

export async function finish(frame: Frame, pause?: Pause): Promise<void> {
  const { header: h } = frame;
  if (h.loop[0] || h.loop[1])
    for (let plane = 0; plane < frame.planes.length; plane += 1)
      if (!plane || h.loop[1 + plane])
        for (const pass of [0, 1]) {
          smoothEdges(frame, plane, pass);
          await pause?.();
        }
  // Restoration looks at rows above and below as they were before ringing was removed.
  let before = frame.planes;
  if (h.cdef) frame.planes = await removeRinging(frame, pause);
  else if (h.restoration.some(Boolean)) frame.planes = frame.planes.slice();
  if (h.codedWidth !== h.width) {
    const same = !h.cdef;
    const strides = frame.strides.slice();
    frame.planes = frame.planes.map((data, plane) => widen(frame, data, plane, strides));
    if (h.restoration.some(Boolean)) before = same ? frame.planes.slice() : before.map((data, plane) => widen(frame, data, plane, strides));
    frame.strides = strides;
    await pause?.();
  }
  for (let plane = 0; plane < frame.planes.length; plane += 1) if (h.restoration[plane]) frame.planes[plane] = await restore(frame, before[plane], frame.planes[plane], plane, pause);
}

// ---- edges --------------------------------------------------------------------------

function smoothEdges(frame: Frame, plane: number, pass: number): void {
  const { header: h, sequence: s, miStride } = frame;
  const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
  const data = frame.planes[plane];
  const stride = frame.strides[plane];
  const sizes = frame.sizes[plane ? 1 : 0];
  const power = pass ? TX_H : TX_W;
  const kind = plane ? plane + 1 : pass;
  const levels = frame.levels?.[kind];
  const same = loopLevels(h, 0, [0, 0, 0, 0])[kind];
  if (!levels && !same) return;
  const columns = Math.min(h.columns, (h.codedWidth + 3) >> 2);
  const rows = Math.min(h.rows, (h.height + 3) >> 2);
  const across = pass ? stride : 1;
  const along = pass ? 1 : stride;
  const back = pass ? miStride << subY : 1 << subX;
  const sizeBack = pass ? miStride : 1;
  const most = plane ? 3 : 4;
  for (let row = 0; row < rows; row += 1 << subY)
    for (let column = 0; column < columns; column += 1 << subX) {
      const x = column >> subX;
      const y = row >> subY;
      const place = pass ? y : x;
      if (!place) continue;
      const at = y * miStride + x;
      const size = power[sizes[at]];
      if (place & ((1 << (size - 2)) - 1)) continue;
      let level = same;
      if (levels) {
        const cell = (row | subY) * miStride + (column | subX);
        level = levels[cell] || levels[cell - back];
      }
      if (!level) continue;
      smoothEdge(data, (y * stride + x) * 4, across, along, Math.min(most, size, power[sizes[at - sizeBack]]), level, h.sharpness, plane > 0, s.depth);
    }
}

const row = new Int32Array(16);

function smoothEdge(data: Uint16Array, start: number, across: number, along: number, size: number, level: number, sharpness: number, chroma: boolean, depth: number): void {
  const up = depth - 8;
  const inner = level >> (sharpness > 4 ? 2 : sharpness > 0 ? 1 : 0);
  const base = Math.max(1, sharpness ? Math.min(9 - sharpness, inner) : inner);
  const limit = base << up;
  const outer = (2 * (level + 2) + base) << up;
  const high = (level >> 4) << up;
  const flat = 1 << up;
  const middle = 128 << up;
  const least = -middle;
  const most = middle - 1;
  for (let index = 0, at = start; index < 4; index += 1, at += along) {
    const p1 = data[at - 2 * across];
    const p0 = data[at - across];
    const q0 = data[at];
    const q1 = data[at + across];
    const dp = Math.abs(p1 - p0);
    const dq = Math.abs(q1 - q0);
    if (dp > limit || dq > limit || Math.abs(p0 - q0) * 2 + (Math.abs(p1 - q1) >> 1) > outer) continue;
    if (size > 2) {
      const p2 = data[at - 3 * across];
      const q2 = data[at + 2 * across];
      if (Math.abs(p2 - p1) > limit || Math.abs(q2 - q1) > limit) continue;
      let even = dp <= flat && dq <= flat && Math.abs(p2 - p0) <= flat && Math.abs(q2 - q0) <= flat;
      if (chroma) {
        if (even) {
          data[at - 2 * across] = (p2 * 3 + p1 * 2 + p0 * 2 + q0 + 4) >> 3;
          data[at - across] = (p2 + p1 * 2 + p0 * 2 + q0 * 2 + q1 + 4) >> 3;
          data[at] = (p1 + p0 * 2 + q0 * 2 + q1 * 2 + q2 + 4) >> 3;
          data[at + across] = (p0 + q0 * 2 + q1 * 2 + q2 * 3 + 4) >> 3;
          continue;
        }
      } else {
        const p3 = data[at - 4 * across];
        const q3 = data[at + 3 * across];
        if (Math.abs(p3 - p2) > limit || Math.abs(q3 - q2) > limit) continue;
        even = even && Math.abs(p3 - p0) <= flat && Math.abs(q3 - q0) <= flat;
        if (even) {
          let wide = size > 3;
          if (wide)
            for (let far = 4; far < 7 && wide; far += 1) wide = Math.abs(data[at - (far + 1) * across] - p0) <= flat && Math.abs(data[at + far * across] - q0) <= flat;
          if (wide) {
            // Thirteen samples, the middle three twice.
            for (let far = 0; far < 14; far += 1) row[far] = data[at + (far - 7) * across];
            for (let to = 1; to < 13; to += 1) {
              let sum = 8;
              for (let step = -6; step <= 6; step += 1) {
                const from = to + step;
                const value = row[from < 0 ? 0 : from > 13 ? 13 : from];
                sum += step >= -1 && step <= 1 ? value * 2 : value;
              }
              data[at + (to - 7) * across] = sum >> 4;
            }
          } else {
            data[at - 3 * across] = (p3 * 3 + p2 * 2 + p1 + p0 + q0 + 4) >> 3;
            data[at - 2 * across] = (p3 * 2 + p2 + p1 * 2 + p0 + q0 + q1 + 4) >> 3;
            data[at - across] = (p3 + p2 + p1 + p0 * 2 + q0 + q1 + q2 + 4) >> 3;
            data[at] = (p2 + p1 + p0 + q0 * 2 + q1 + q2 + q3 + 4) >> 3;
            data[at + across] = (p1 + p0 + q0 + q1 * 2 + q2 + q3 * 2 + 4) >> 3;
            data[at + 2 * across] = (p0 + q0 + q1 + q2 * 2 + q3 * 3 + 4) >> 3;
          }
          continue;
        }
      }
    }
    const clamp = (value: number) => (value < least ? least : value > most ? most : value);
    const edge = dp > high || dq > high;
    const change = clamp((edge ? clamp(p1 - q1) : 0) + 3 * (q0 - p0));
    const first = clamp(change + 4) >> 3;
    const second = clamp(change + 3) >> 3;
    data[at] = clamp(q0 - middle - first) + middle;
    data[at - across] = clamp(p0 - middle + second) + middle;
    if (!edge) {
      const half = (first + 1) >> 1;
      data[at + across] = clamp(q1 - middle - half) + middle;
      data[at - 2 * across] = clamp(p1 - middle + half) + middle;
    }
  }
}

// ---- ringing ------------------------------------------------------------------------

/** For each direction the first and the second step, as rows and columns. */
const DIRECTIONS = [
  [-1, 1, -2, 2],
  [0, 1, -1, 2],
  [0, 1, 0, 2],
  [0, 1, 1, 2],
  [1, 1, 2, 2],
  [1, 0, 2, 1],
  [1, 0, 2, 0],
  [1, 0, 2, -1],
];
const NARROW = [
  [
    [0, 1, 2, 3, 4, 5, 6, 7],
    [1, 2, 2, 2, 3, 4, 6, 0],
  ],
  [
    [7, 0, 2, 4, 5, 6, 6, 6],
    [0, 1, 2, 3, 4, 5, 6, 7],
  ],
];
/** 840 / n */
const SHARE = [0, 840, 420, 280, 210, 168, 140, 120, 105];
const NOTHING = 0xffff;

const partial = new Int32Array(8 * 15);
const cost = new Float64Array(8);
let spread = 0;

/** The direction in which a block of 8 by 8 changes least; how much it matters is put in `spread`. */
function directionOf(data: Uint16Array, start: number, stride: number, shift: number): number {
  partial.fill(0);
  for (let i = 0; i < 8; i += 1)
    for (let j = 0, at = start + i * stride; j < 8; j += 1) {
      const x = (data[at + j] >> shift) - 128;
      partial[i + j] += x;
      partial[15 + i + (j >> 1)] += x;
      partial[30 + i] += x;
      partial[45 + 3 + i - (j >> 1)] += x;
      partial[60 + 7 + i - j] += x;
      partial[75 + 3 - (i >> 1) + j] += x;
      partial[90 + j] += x;
      partial[105 + (i >> 1) + j] += x;
    }
  const square = (at: number) => partial[at] * partial[at];
  for (let kind = 0; kind < 8; kind += 1) {
    const at = kind * 15;
    let sum = 0;
    if (kind & 1) {
      for (let j = 0; j < 5; j += 1) sum += square(at + 3 + j);
      sum *= SHARE[8];
      for (let j = 0; j < 3; j += 1) sum += (square(at + j) + square(at + 10 - j)) * SHARE[2 * j + 2];
    } else if (kind & 2) {
      for (let j = 0; j < 8; j += 1) sum += square(at + j);
      sum *= SHARE[8];
    } else {
      for (let j = 0; j < 7; j += 1) sum += (square(at + j) + square(at + 14 - j)) * SHARE[j + 1];
      sum += square(at + 7) * SHARE[8];
    }
    cost[kind] = sum;
  }
  let best = 0;
  for (let kind = 1; kind < 8; kind += 1) if (cost[kind] > cost[best]) best = kind;
  spread = Math.floor((cost[best] - cost[(best + 4) & 7]) / 1024);
  return best;
}

const bordered = new Uint16Array(12 * 12);

/** How much a difference counts, for every difference there can be. */
const tables = new Map<number, Int16Array>();
function counted(strength: number, damping: number, depth: number): Int16Array {
  const key = strength * 64 + damping;
  let table = tables.get(key);
  if (!table) {
    const half = 1 << depth;
    table = new Int16Array(half * 2);
    if (strength) {
      const shift = Math.max(0, damping - (31 - Math.clz32(strength)));
      for (let difference = 0; difference < half; difference += 1) {
        const value = Math.max(0, Math.min(difference, strength - (difference >> shift)));
        table[half + difference] = value;
        table[half - difference] = -value;
      }
    }
    tables.set(key, table);
  }
  return table;
}

function filterBlock(
  from: Uint16Array,
  start: number,
  line: number,
  to: Uint16Array,
  toStart: number,
  toLine: number,
  w: number,
  h: number,
  first: number,
  second: number,
  damping: number,
  direction: number,
  depth: number,
): void {
  const half = 1 << depth;
  const odd = (first >> (depth - 8)) & 1;
  const tapNear = odd ? 3 : 4;
  const tapFar = odd ? 3 : 2;
  const one = counted(first, damping, depth);
  const two = counted(second, damping, depth);
  const step = (kind: number, far: number) => DIRECTIONS[kind & 7][far * 2] * line + DIRECTIONS[kind & 7][far * 2 + 1];
  const places = [step(direction, 0), step(direction, 1), step(direction + 6, 0), step(direction + 6, 1), step(direction + 2, 0), step(direction + 2, 1)];
  for (let i = 0; i < h; i += 1)
    for (let j = 0; j < w; j += 1) {
      const at = start + i * line + j;
      const x = from[at];
      let sum = 0;
      let high = x;
      let low = x;
      const base = half - x;
      for (let index = 0; index < 6; index += 1) {
        const table = index < 2 ? one : two;
        const tap = index < 2 ? (index ? tapFar : tapNear) : index & 1 ? 1 : 2;
        const place = places[index];
        const p = from[at + place];
        if (p !== NOTHING) {
          sum += tap * table[p + base];
          if (p > high) high = p;
          else if (p < low) low = p;
        }
        const q = from[at - place];
        if (q !== NOTHING) {
          sum += tap * table[q + base];
          if (q > high) high = q;
          else if (q < low) low = q;
        }
      }
      const value = x + ((8 + sum - (sum < 0 ? 1 : 0)) >> 4);
      to[toStart + i * toLine + j] = value < low ? low : value > high ? high : value;
    }
}

async function removeRinging(frame: Frame, pause?: Pause): Promise<Uint16Array[]> {
  const { header: h, sequence: s, planes, strides, skipped, miStride } = frame;
  tables.clear();
  const out = planes.map((data) => data.slice());
  const shift = s.depth - 8;
  for (let r = 0; r < h.rows; r += 2) {
    for (let c = 0; c < h.columns; c += 2) {
      const index = frame.cdef[(r >> 4) * (miStride >> 4) + (c >> 4)];
      const at = r * miStride + c;
      if (index < 0 || (skipped[at] && skipped[at + 1] && skipped[at + miStride] && skipped[at + miStride + 1])) continue;
      const [lumaFirst, lumaSecond, chromaFirst, chromaSecond] = h.cdef![index];
      if (!(lumaFirst || lumaSecond || chromaFirst || chromaSecond)) continue;
      const direction = directionOf(planes[0], r * 4 * strides[0] + c * 4, strides[0], shift);
      const by = spread >> 6;
      for (let plane = 0; plane < planes.length; plane += 1) {
        let first = (plane ? chromaFirst : lumaFirst) << shift;
        const second = (plane ? chromaSecond : lumaSecond) << shift;
        const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
        const way = first ? (plane ? NARROW[subX][subY][direction] : direction) : 0;
        if (!plane) first = spread ? (first * (4 + (by ? Math.min(31 - Math.clz32(by), 12) : 0)) + 8) >> 4 : 0;
        if (!first && !second) continue;
        const [w, t] = [8 >> subX, 8 >> subY];
        const [x, y] = [(c * 4) >> subX, (r * 4) >> subY];
        const [endX, endY] = [(h.columns * 4) >> subX, (h.rows * 4) >> subY];
        const stride = strides[plane];
        const damping = h.cdefDamping + shift - (plane ? 1 : 0);
        const start = y * stride + x;
        if (x && y && x + w < endX && y + t < endY) filterBlock(planes[plane], start, stride, out[plane], start, stride, w, t, first, second, damping, way, s.depth);
        else {
          for (let i = -2; i < t + 2; i += 1)
            for (let j = -2; j < w + 2; j += 1)
              bordered[(i + 2) * 12 + j + 2] = x + j < 0 || y + i < 0 || x + j >= endX || y + i >= endY ? NOTHING : planes[plane][start + i * stride + j];
          filterBlock(bordered, 26, 12, out[plane], start, stride, w, t, first, second, damping, way, s.depth);
        }
      }
    }
    if (!(r & 15)) await pause?.();
  }
  return out;
}

// ---- width --------------------------------------------------------------------------

/** Eight weights for each 64th between two samples; the second half is the first one backwards. */
const WIDEN = [
  0, 0, 0, 128, 0, 0, 0, 0, 0, 0, -1, 128, 2, -1, 0, 0, 0, 1, -3, 127, 4, -2, 1, 0, 0, 1, -4, 127, 6, -3, 1, 0, 0, 2, -6, 126, 8, -3, 1, 0, 0, 2, -7, 125, 11, -4, 1,
  0, -1, 2, -8, 125, 13, -5, 2, 0, -1, 3, -9, 124, 15, -6, 2, 0, -1, 3, -10, 123, 18, -6, 2, -1, -1, 3, -11, 122, 20, -7, 3, -1, -1, 4, -12, 121, 22, -8, 3, -1, -1,
  4, -13, 120, 25, -9, 3, -1, -1, 4, -14, 118, 28, -9, 3, -1, -1, 4, -15, 117, 30, -10, 4, -1, -1, 5, -16, 116, 32, -11, 4, -1, -1, 5, -16, 114, 35, -12, 4, -1, -1,
  5, -17, 112, 38, -12, 4, -1, -1, 5, -18, 111, 40, -13, 5, -1, -1, 5, -18, 109, 43, -14, 5, -1, -1, 6, -19, 107, 45, -14, 5, -1, -1, 6, -19, 105, 48, -15, 5, -1, -1,
  6, -19, 103, 51, -16, 5, -1, -1, 6, -20, 101, 53, -16, 6, -1, -1, 6, -20, 99, 56, -17, 6, -1, -1, 6, -20, 97, 58, -17, 6, -1, -1, 6, -20, 95, 61, -18, 6, -1, -2, 7,
  -20, 93, 64, -18, 6, -2, -2, 7, -20, 91, 66, -19, 6, -1, -2, 7, -20, 88, 69, -19, 6, -1, -2, 7, -20, 86, 71, -19, 6, -1, -2, 7, -20, 84, 74, -20, 7, -2, -2, 7, -20,
  81, 76, -20, 7, -1, -2, 7, -20, 79, 79, -20, 7, -2,
];
const weightOf = (part: number, tap: number): number => (part <= 32 ? WIDEN[part * 8 + tap] : WIDEN[(64 - part) * 8 + 7 - tap]);

function widen(frame: Frame, data: Uint16Array, plane: number, strides: number[]): Uint16Array {
  const { header: h, sequence: s } = frame;
  const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
  const from = (h.codedWidth + subX) >> subX;
  const to = (h.width + subX) >> subX;
  const tall = (h.height + subY) >> subY;
  const stride = frame.strides[plane];
  const step = Math.floor((from * 16384 + (to >> 1)) / to);
  const error = to * step - from * 16384;
  const first = (Math.trunc((-(to - from) * 8192 + (to >> 1)) / to) + 128 - Math.trunc(error / 2)) & 16383;
  const last = ((h.columns >> subX) * 4) - 1;
  const most = (1 << s.depth) - 1;
  const out = new Uint16Array(to * tall);
  strides[plane] = to;
  const taps = new Int32Array(8);
  for (let x = 0; x < to; x += 1) {
    const place = first + x * step - 16384;
    const near = place >> 14;
    const part = (place & 16383) >> 8;
    for (let tap = 0; tap < 8; tap += 1) taps[tap] = Math.max(0, Math.min(last, near + tap - 3));
    const w = [0, 1, 2, 3, 4, 5, 6, 7].map((tap) => weightOf(part, tap));
    for (let y = 0, at = 0, target = x; y < tall; y += 1, at += stride, target += to) {
      const sum =
        data[at + taps[0]] * w[0] +
        data[at + taps[1]] * w[1] +
        data[at + taps[2]] * w[2] +
        data[at + taps[3]] * w[3] +
        data[at + taps[4]] * w[4] +
        data[at + taps[5]] * w[5] +
        data[at + taps[6]] * w[6] +
        data[at + taps[7]] * w[7];
      const value = (sum + 64) >> 7;
      out[target] = value < 0 ? 0 : value > most ? most : value;
    }
  }
  return out;
}

// ---- restoration --------------------------------------------------------------------

/** How far each of the two self-guided filters looks, and how strong it is, for each set. */
const GUIDED = [
  [2, 12, 1, 4],
  [2, 15, 1, 6],
  [2, 18, 1, 8],
  [2, 21, 1, 9],
  [2, 24, 1, 10],
  [2, 29, 1, 11],
  [2, 36, 1, 12],
  [2, 45, 1, 13],
  [2, 56, 1, 14],
  [2, 68, 1, 15],
  [0, 0, 1, 5],
  [0, 0, 1, 8],
  [0, 0, 1, 11],
  [0, 0, 1, 14],
  [2, 30, 0, 0],
  [2, 75, 0, 0],
];

/** Room for part of a stripe, with three more samples on every side. */
const WIDE = 390 + 8;
const TALL = 72;
let source = new Int32Array(0);
let between = new Int32Array(0);
let strong = new Int32Array(0);
let offset = new Int32Array(0);
let guided: Int32Array[] = [];

async function restore(frame: Frame, before: Uint16Array, data: Uint16Array, plane: number, pause?: Pause): Promise<Uint16Array> {
  const { header: h, sequence: s } = frame;
  const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
  const width = (h.width + subX) >> subX;
  const height = (h.height + subY) >> subY;
  const stride = frame.strides[plane];
  const size = h.restorationSizes[plane];
  const [across, down] = unitsOf(h, s, plane);
  if (!source.length) {
    source = new Int32Array(WIDE * TALL);
    between = new Int32Array(WIDE * TALL);
    strong = new Int32Array(WIDE * TALL);
    offset = new Int32Array(WIDE * TALL);
    guided = [new Int32Array(WIDE * TALL), new Int32Array(WIDE * TALL)];
  }
  const out = data.slice();
  for (let stripe = 0; ; stripe += 1) {
    const top = (-8 + stripe * 64) >> subY;
    const start = Math.max(0, top);
    if (start >= height) break;
    const bottom = top + (64 >> subY) - 1;
    const tall = Math.min(height, bottom + 1) - start;
    const units = frame.units[plane];
    const unitRow = Math.min(down - 1, Math.floor((start + (8 >> subY)) / size));
    for (let column = 0; column < across; column += 1) {
      const unit = units[unitRow * across + column];
      if (!unit.kind) continue;
      const left = column * size;
      const end = column === across - 1 ? width : left + size;
      // The last unit can be half as wide again; it is done in parts that fit.
      for (let x = left; x < end; x += 384) {
        const wide = Math.min(384, end - x);
        for (let line = -3; line < tall + 3; line += 1) {
          let y = Math.max(0, Math.min(height - 1, start + line));
          let from = data;
          if (y < top) {
            y = Math.max(top - 2, y);
            from = before;
          } else if (y > bottom) {
            y = Math.min(bottom + 2, y);
            from = before;
          }
          const to = (line + 3) * WIDE + 3;
          for (let index = -3; index < wide + 3; index += 1) source[to + index] = from[y * stride + Math.max(0, Math.min(width - 1, x + index))];
        }
        if (unit.kind === 1) wiener(unit, out, start * stride + x, stride, wide, tall, s.depth);
        else guide(unit, out, start * stride + x, stride, wide, tall, s.depth);
      }
    }
    if (!(stripe & 3)) await pause?.();
  }
  return out;
}

function wiener(unit: Unit, out: Uint16Array, start: number, stride: number, wide: number, tall: number, depth: number): void {
  const [v0, v1, v2, h0, h1, h2] = unit.values;
  const v3 = 128 - 2 * (v0 + v1 + v2);
  const h3 = 128 - 2 * (h0 + h1 + h2);
  const first = depth === 12 ? 5 : 3;
  const second = 14 - first;
  const least = -(1 << (depth + 6 - first));
  const most = (1 << (depth + 8 - first)) - 1 + least;
  const half = 1 << (first - 1);
  for (let line = 0; line < tall + 6; line += 1)
    for (let at = line * WIDE + 3, end = at + wide; at < end; at += 1) {
      const sum = h0 * (source[at - 3] + source[at + 3]) + h1 * (source[at - 2] + source[at + 2]) + h2 * (source[at - 1] + source[at + 1]) + h3 * source[at];
      const value = (sum + half) >> first;
      between[at] = value < least ? least : value > most ? most : value;
    }
  const top = (1 << depth) - 1;
  const round = 1 << (second - 1);
  for (let line = 0; line < tall; line += 1)
    for (let at = (line + 3) * WIDE + 3, end = at + wide, to = start + line * stride; at < end; at += 1, to += 1) {
      const sum =
        v0 * (between[at - 3 * WIDE] + between[at + 3 * WIDE]) + v1 * (between[at - 2 * WIDE] + between[at + 2 * WIDE]) + v2 * (between[at - WIDE] + between[at + WIDE]) + v3 * between[at];
      const value = (sum + round) >> second;
      out[to] = value < 0 ? 0 : value > top ? top : value;
    }
}

/** Average each sample with its surroundings, the more the flatter they are. */
function box(pass: number, reach: number, strength: number, wide: number, tall: number, depth: number, out: Int32Array): void {
  const n = (2 * reach + 1) * (2 * reach + 1);
  const scale = n * n * strength;
  const s = Math.floor((1048576 + (scale >> 1)) / scale);
  const share = Math.floor((4096 + (n >> 1)) / n);
  const shift = depth - 8;
  const half = (1 << shift) >> 1;
  const halfSquare = (1 << (2 * shift)) >> 1;
  const every = pass ? 1 : 2;
  for (let line = -1; line <= tall; line += every) {
    const row = (line + 3) * WIDE + 3;
    // Sums of columns, and then of the columns in reach.
    let a = 0;
    let b = 0;
    const column = (x: number, sign: number) => {
      for (let y = -reach; y <= reach; y += 1) {
        const value = source[row + x + y * WIDE];
        a += sign * value * value;
        b += sign * value;
      }
    };
    for (let x = -1 - reach; x < reach - 1; x += 1) column(x, 1);
    for (let x = -1; x <= wide; x += 1) {
      column(x + reach, 1);
      const square = (a + halfSquare) >> (2 * shift);
      const mean = (b + half) >> shift;
      const p = Math.max(0, square * n - mean * mean);
      const z = Math.floor((p * s + 524288) / 1048576);
      const amount = z >= 255 ? 256 : z === 0 ? 1 : Math.floor((z * 256 + (z >> 1)) / (z + 1));
      strong[row + x] = amount;
      offset[row + x] = ((256 - amount) * b * share + 2048) >>> 12;
      column(x - reach, -1);
    }
  }
  for (let line = 0; line < tall; line += 1) {
    const row = (line + 3) * WIDE + 3;
    for (let at = row, end = row + wide; at < end; at += 1) {
      let a: number;
      let b: number;
      let down = 9;
      if (pass) {
        const [up, below] = [at - WIDE, at + WIDE];
        a = 4 * (strong[at] + strong[at - 1] + strong[at + 1] + strong[up] + strong[below]) + 3 * (strong[up - 1] + strong[up + 1] + strong[below - 1] + strong[below + 1]);
        b = 4 * (offset[at] + offset[at - 1] + offset[at + 1] + offset[up] + offset[below]) + 3 * (offset[up - 1] + offset[up + 1] + offset[below - 1] + offset[below + 1]);
      } else if (line & 1) {
        a = 6 * strong[at] + 5 * (strong[at - 1] + strong[at + 1]);
        b = 6 * offset[at] + 5 * (offset[at - 1] + offset[at + 1]);
        down = 8;
      } else {
        const [up, below] = [at - WIDE, at + WIDE];
        a = 6 * (strong[up] + strong[below]) + 5 * (strong[up - 1] + strong[up + 1] + strong[below - 1] + strong[below + 1]);
        b = 6 * (offset[up] + offset[below]) + 5 * (offset[up - 1] + offset[up + 1] + offset[below - 1] + offset[below + 1]);
      }
      out[at] = (a * source[at] + b + (1 << (down - 1))) >> down;
    }
  }
}

function guide(unit: Unit, out: Uint16Array, start: number, stride: number, wide: number, tall: number, depth: number): void {
  const [reach0, strength0, reach1, strength1] = GUIDED[unit.set];
  if (reach0) box(0, reach0, strength0, wide, tall, depth, guided[0]);
  if (reach1) box(1, reach1, strength1, wide, tall, depth, guided[1]);
  const [w0, w1] = unit.values;
  const w2 = 128 - w0 - w1;
  const most = (1 << depth) - 1;
  for (let line = 0; line < tall; line += 1)
    for (let at = (line + 3) * WIDE + 3, end = at + wide, to = start + line * stride; at < end; at += 1, to += 1) {
      const u = source[at] << 4;
      const sum = w1 * u + w0 * (reach0 ? guided[0][at] : u) + w2 * (reach1 ? guided[1][at] : u);
      const value = (sum + 1024) >> 11;
      out[to] = value < 0 ? 0 : value > most ? most : value;
    }
}
