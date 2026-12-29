/** Predictions of AV1 from the samples around a block. */

import { FILTER_TAPS, SLOPES, SMOOTH } from './av1-tables.js';

export const DC = 0;
const VERTICAL = 1;
const HORIZONTAL = 2;
export const SMOOTH_BOTH = 9;
const SMOOTH_DOWN = 10;
const SMOOTH_ACROSS = 11;

const ANGLES = [0, 90, 180, 45, 135, 113, 157, 203, 67];

/** Where the edges start in their arrays; the corner is one before, and doubling them takes one more. */
const EDGE = 16;
const above = new Int32Array(EDGE + 288);
const left = new Int32Array(EDGE + 288);
const spare = new Int32Array(300);

const KERNELS = [
  [0, 4, 8],
  [0, 5, 6],
  [2, 4, 4],
];

function strength(size: number, smooth: boolean, turn: number): number {
  const d = Math.abs(turn);
  if (smooth) {
    if (size <= 8) return d >= 64 ? 2 : d >= 40 ? 1 : 0;
    if (size <= 16) return d >= 48 ? 2 : d >= 20 ? 1 : 0;
    if (size <= 24) return d >= 4 ? 3 : 0;
    return 3;
  }
  if (size <= 8) return d >= 56 ? 1 : 0;
  if (size <= 16) return d >= 40 ? 1 : 0;
  if (size <= 24) return d >= 32 ? 3 : d >= 16 ? 2 : d >= 8 ? 1 : 0;
  if (size <= 32) return d >= 32 ? 3 : d >= 4 ? 2 : 1;
  return 3;
}

const doubles = (size: number, smooth: boolean, turn: number): boolean => {
  const d = Math.abs(turn);
  return d > 0 && d < 40 && size <= (smooth ? 8 : 16);
};

function soften(edge: Int32Array, count: number, amount: number): void {
  if (!amount) return;
  const [far, near, middle] = KERNELS[amount - 1];
  for (let index = 0; index < count; index += 1) spare[index] = edge[EDGE - 1 + index];
  const last = count - 1;
  for (let index = 1; index < count; index += 1) {
    const next = index < last ? index + 1 : last;
    const after = index + 2 < count ? index + 2 : last;
    const before = index > 1 ? index - 2 : 0;
    edge[EDGE - 1 + index] = (far * (spare[before] + spare[after]) + near * (spare[index - 1] + spare[next]) + middle * spare[index] + 8) >> 4;
  }
}

function double(edge: Int32Array, count: number, most: number): void {
  spare[0] = edge[EDGE - 1];
  for (let index = -1; index < count; index += 1) spare[index + 2] = edge[EDGE + index];
  spare[count + 2] = edge[EDGE + count - 1];
  edge[EDGE - 2] = spare[0];
  for (let index = 0; index < count; index += 1) {
    const value = (9 * (spare[index + 1] + spare[index + 2]) - spare[index] - spare[index + 3] + 8) >> 4;
    edge[EDGE + 2 * index - 1] = value < 0 ? 0 : value > most ? most : value;
    edge[EDGE + 2 * index] = spare[index + 2];
  }
}

/** What a block knows about its surroundings. */
export interface Around {
  left: boolean;
  above: boolean;
  aboveRight: boolean;
  belowLeft: boolean;
  /** The last sample across and down that exists in the plane. */
  lastX: number;
  lastY: number;
  /** Degrees to add to the direction. */
  turn: number;
  /** Which of the five kinds of filter prediction, or -1. */
  filter: number;
  /** Whether edges are filtered, and whether a neighbour was predicted smoothly. */
  edges: boolean;
  smooth: boolean;
}

/** Predict a block of `w` by `h` samples at `x`, `y`. */
export function predict(plane: Uint16Array, stride: number, x: number, y: number, log2W: number, log2H: number, mode: number, depth: number, around: Around): void {
  const w = 1 << log2W;
  const h = 1 << log2H;
  const start = y * stride + x;
  const most = (1 << depth) - 1;
  const directional = mode >= VERTICAL && mode <= 8;
  const angle = directional ? ANGLES[mode] + around.turn : 0;

  // The edges.
  const across = directional && angle < 90 ? w + h : w;
  const down = directional && angle > 180 ? w + h : h;
  if (around.above) {
    const row = start - stride;
    const last = Math.min(around.lastX, x + (around.aboveRight ? 2 * w : w) - 1) - x;
    const count = Math.min(across, last + 1);
    for (let index = 0; index < count; index += 1) above[EDGE + index] = plane[row + index];
    if (count < across) above.fill(plane[row + last], EDGE + count, EDGE + across);
  } else above.fill(around.left ? plane[start - 1] : (1 << (depth - 1)) - 1, EDGE, EDGE + across);
  if (around.left) {
    const last = Math.min(around.lastY, y + (around.belowLeft ? 2 * h : h) - 1) - y;
    const count = Math.min(down, last + 1);
    for (let index = 0, at = start - 1; index < count; index += 1, at += stride) left[EDGE + index] = plane[at];
    if (count < down) left.fill(plane[start - 1 + last * stride], EDGE + count, EDGE + down);
  } else left.fill(around.above ? plane[start - stride] : (1 << (depth - 1)) + 1, EDGE, EDGE + down);
  const corner = around.above ? plane[start - stride - (around.left ? 1 : 0)] : around.left ? plane[start - 1] : 1 << (depth - 1);
  above[EDGE - 1] = corner;
  left[EDGE - 1] = corner;

  if (around.filter >= 0) {
    const taps = around.filter * 56;
    for (let row = 0; row < h; row += 2)
      for (let column = 0; column < w; column += 4) {
        const at = start + row * stride + column;
        const up = at - stride;
        const p0 = row ? (column ? plane[up - 1] : left[EDGE + row - 1]) : above[EDGE + column - 1];
        const p1 = row ? plane[up] : above[EDGE + column];
        const p2 = row ? plane[up + 1] : above[EDGE + column + 1];
        const p3 = row ? plane[up + 2] : above[EDGE + column + 2];
        const p4 = row ? plane[up + 3] : above[EDGE + column + 3];
        const p5 = column ? plane[at - 1] : left[EDGE + row];
        const p6 = column ? plane[at + stride - 1] : left[EDGE + row + 1];
        for (let sample = 0; sample < 8; sample += 1) {
          const t = taps + sample * 7;
          const sum =
            FILTER_TAPS[t] * p0 + FILTER_TAPS[t + 1] * p1 + FILTER_TAPS[t + 2] * p2 + FILTER_TAPS[t + 3] * p3 + FILTER_TAPS[t + 4] * p4 + FILTER_TAPS[t + 5] * p5 + FILTER_TAPS[t + 6] * p6;
          // Halves round away from zero, but below zero all is zero.
          const value = sum < 0 ? 0 : (sum + 8) >> 4;
          plane[at + (sample >> 2) * stride + (sample & 3)] = value > most ? most : value;
        }
      }
    return;
  }

  if (mode === DC) {
    let value: number;
    let sum = 0;
    if (around.above) for (let index = 0; index < w; index += 1) sum += above[EDGE + index];
    if (around.left) for (let index = 0; index < h; index += 1) sum += left[EDGE + index];
    if (around.above && around.left) value = Math.floor((sum + ((w + h) >> 1)) / (w + h));
    else if (around.above) value = (sum + (w >> 1)) >> log2W;
    else if (around.left) value = (sum + (h >> 1)) >> log2H;
    else value = 1 << (depth - 1);
    for (let row = 0, at = start; row < h; row += 1, at += stride) plane.fill(value, at, at + w);
    return;
  }

  if (directional) {
    let doubleAbove = 0;
    let doubleLeft = 0;
    if (around.edges && angle !== 90 && angle !== 180) {
      if (angle > 90 && angle < 180 && w + h >= 24) {
        const value = (left[EDGE] * 5 + above[EDGE - 1] * 6 + above[EDGE] * 5 + 8) >> 4;
        above[EDGE - 1] = value;
        left[EDGE - 1] = value;
      }
      if (around.above) soften(above, Math.min(w, around.lastX - x + 1) + (angle < 90 ? h : 0) + 1, strength(w + h, around.smooth, angle - 90));
      if (around.left) soften(left, Math.min(h, around.lastY - y + 1) + (angle > 180 ? w : 0) + 1, strength(w + h, around.smooth, angle - 180));
      if (doubles(w + h, around.smooth, angle - 90)) {
        doubleAbove = 1;
        double(above, across, most);
      }
      if (doubles(w + h, around.smooth, angle - 180)) {
        doubleLeft = 1;
        double(left, down, most);
      }
    }
    if (angle === 90) for (let row = 0, at = start; row < h; row += 1, at += stride) for (let column = 0; column < w; column += 1) plane[at + column] = above[EDGE + column];
    else if (angle === 180) for (let row = 0, at = start; row < h; row += 1, at += stride) plane.fill(left[EDGE + row], at, at + w);
    else if (angle < 90) {
      const slope = SLOPES[(angle / 3) | 0];
      const end = (w + h - 1) << doubleAbove;
      const step = 1 << doubleAbove;
      for (let row = 0, at = start; row < h; row += 1, at += stride) {
        const move = (row + 1) * slope;
        const part = ((move << doubleAbove) >> 1) & 31;
        let from = move >> (6 - doubleAbove);
        for (let column = 0; column < w; column += 1, from += step)
          plane[at + column] = from < end ? (above[EDGE + from] * (32 - part) + above[EDGE + from + 1] * part + 16) >> 5 : above[EDGE + end];
      }
    } else if (angle > 180) {
      const slope = SLOPES[((270 - angle) / 3) | 0];
      const step = 1 << doubleLeft;
      for (let column = 0; column < w; column += 1) {
        const move = (column + 1) * slope;
        const part = ((move << doubleLeft) >> 1) & 31;
        let from = EDGE + (move >> (6 - doubleLeft));
        for (let row = 0, at = start + column; row < h; row += 1, at += stride, from += step) plane[at] = (left[from] * (32 - part) + left[from + 1] * part + 16) >> 5;
      }
    } else {
      const dx = SLOPES[((180 - angle) / 3) | 0];
      const dy = SLOPES[((angle - 90) / 3) | 0];
      const limit = -(1 << doubleAbove);
      for (let row = 0, at = start; row < h; row += 1, at += stride)
        for (let column = 0; column < w; column += 1) {
          let move = (column << 6) - (row + 1) * dx;
          let from = move >> (6 - doubleAbove);
          let edge = above;
          let part: number;
          if (from >= limit) part = ((move << doubleAbove) >> 1) & 31;
          else {
            move = (row << 6) - (column + 1) * dy;
            from = move >> (6 - doubleLeft);
            part = ((move << doubleLeft) >> 1) & 31;
            edge = left;
          }
          plane[at + column] = (edge[EDGE + from] * (32 - part) + edge[EDGE + from + 1] * part + 16) >> 5;
        }
    }
    return;
  }

  if (mode === SMOOTH_BOTH || mode === SMOOTH_DOWN || mode === SMOOTH_ACROSS) {
    const wide = SMOOTH[log2W];
    const tall = SMOOTH[log2H];
    const right = above[EDGE + w - 1];
    const bottom = left[EDGE + h - 1];
    for (let row = 0, at = start; row < h; row += 1, at += stride) {
      const side = left[EDGE + row];
      const down = tall[row];
      const base = (256 - down) * bottom;
      for (let column = 0; column < w; column += 1) {
        const over = wide[column];
        if (mode === SMOOTH_BOTH) plane[at + column] = (down * above[EDGE + column] + base + over * side + (256 - over) * right + 256) >> 9;
        else if (mode === SMOOTH_DOWN) plane[at + column] = (down * above[EDGE + column] + base + 128) >> 8;
        else plane[at + column] = (over * side + (256 - over) * right + 128) >> 8;
      }
    }
    return;
  }

  // Whichever of the three neighbours is nearest to left + above - corner.
  for (let row = 0, at = start; row < h; row += 1, at += stride) {
    const side = left[EDGE + row];
    for (let column = 0; column < w; column += 1) {
      const top = above[EDGE + column];
      const toLeft = Math.abs(top - corner);
      const toTop = Math.abs(side - corner);
      const toCorner = Math.abs(top + side - corner - corner);
      plane[at + column] = toLeft <= toTop && toLeft <= toCorner ? side : toTop <= toCorner ? top : corner;
    }
  }
}

/** Add the detail of the luma to a chroma block that has its average predicted. */
export function chromaFromLuma(
  luma: Uint16Array,
  lumaStride: number,
  plane: Uint16Array,
  stride: number,
  x: number,
  y: number,
  log2W: number,
  log2H: number,
  subX: number,
  subY: number,
  endX: number,
  endY: number,
  alpha: number,
  depth: number,
): void {
  const w = 1 << log2W;
  const h = 1 << log2H;
  const most = (1 << depth) - 1;
  let sum = 0;
  for (let row = 0; row < h; row += 1) {
    const from = Math.min((y + row) << subY, endY - (1 << subY)) * lumaStride;
    for (let column = 0; column < w; column += 1) {
      const at = from + Math.min((x + column) << subX, endX - (1 << subX));
      let value = luma[at];
      if (subX) value += luma[at + 1];
      if (subY) value += luma[at + lumaStride] + (subX ? luma[at + lumaStride + 1] : 0);
      value <<= 3 - subX - subY;
      cfl[row * w + column] = value;
      sum += value;
    }
  }
  const average = (sum + (1 << (log2W + log2H - 1))) >> (log2W + log2H);
  for (let row = 0; row < h; row += 1)
    for (let column = 0, at = (y + row) * stride + x; column < w; column += 1, at += 1) {
      const scaled = alpha * (cfl[row * w + column] - average);
      const value = plane[at] + (scaled < 0 ? -((32 - scaled) >> 6) : (scaled + 32) >> 6);
      plane[at] = value < 0 ? 0 : value > most ? most : value;
    }
}
const cfl = new Int32Array(32 * 32);
