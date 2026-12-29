/**
 * Still pictures in AV1, the coding inside AVIF files: the first frame of a stream, which has to stand on its own. Written
 * from the AV1 bitstream specification (Alliance for Open Media, version 1.0.0), with whole numbers only, so that every
 * browser and Node give the same picture.
 *
 * Predictions are in av1-predict.ts, transforms in av1-transform.ts, and what is done to the finished picture in
 * av1-filters.ts. The rare parts, film grain and weighted quantisers, are loaded when a picture has them (av1-extra.ts).
 */

import { ImageError, type Pause } from './image.js';
import { chromaFromLuma, DC, predict, SMOOTH_BOTH, type Around } from './av1-predict.js';
import { AC_STEPS, AT, DC_STEPS, probabilities } from './av1-tables.js';
import { COSINE, HADAMARD, IDENTITY, SINE, transform } from './av1-transform.js';

const damaged = () => new ImageError('damaged');
const unsupported = () => new ImageError('unsupported:image/avif');

// ---- headers ------------------------------------------------------------------------

/** Bits, highest first. */
class Bits {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}
  read(count: number): number {
    let value = 0;
    for (let index = 0; index < count; index += 1) {
      const byte = this.bytes[this.at >> 3];
      if (byte === undefined) throw damaged();
      value = value * 2 + ((byte >> (7 - (this.at & 7))) & 1);
      this.at += 1;
    }
    return value;
  }
  flag(): boolean {
    return this.read(1) === 1;
  }
  signed(count: number): number {
    const value = this.read(count);
    return value >= 2 ** (count - 1) ? value - 2 ** count : value;
  }
  /** One of `count` values, in as few bits as they need. */
  below(count: number): number {
    const size = 32 - Math.clz32(count);
    const short = (1 << size) - count;
    const value = this.read(size - 1);
    return value < short ? value : value * 2 - short + this.read(1);
  }
  variable(): void {
    let zeros = 0;
    while (!this.flag()) if ((zeros += 1) >= 32) return;
    this.read(zeros);
  }
  align(): void {
    this.at = (this.at + 7) & ~7;
  }
}

export interface Sequence {
  still: boolean;
  reduced: boolean;
  /** Which layers belong to the picture; 0 is all. */
  layers: number;
  /** Bits of things that are read past. */
  timing: boolean;
  equalInterval: boolean;
  removalBits: number;
  presentBits: number;
  models: { layers: number; present: boolean }[];
  widthBits: number;
  heightBits: number;
  width: number;
  height: number;
  frameIds: boolean;
  frameIdBits: number;
  large: boolean;
  filterIntra: boolean;
  filterEdges: boolean;
  screen: number;
  integerMotion: number;
  orderBits: number;
  superres: boolean;
  cdef: boolean;
  restoration: boolean;
  depth: number;
  mono: boolean;
  primaries: number;
  transfer: number;
  matrix: number;
  full: boolean;
  subX: number;
  subY: number;
  /** Where chroma samples lie: 1 beside the first of two rows' middle, 2 on the first luma sample. */
  position: number;
  separateChroma: boolean;
  grain: boolean;
}

export function readSequence(bytes: Uint8Array): Sequence {
  const bits = new Bits(bytes);
  const profile = bits.read(3);
  if (profile > 2) throw unsupported();
  const still = bits.flag();
  const reduced = bits.flag();
  const s = { still, reduced, layers: 0, timing: false, equalInterval: false, removalBits: 0, presentBits: 0, models: [] } as unknown as Sequence;
  if (reduced) bits.read(5);
  else {
    let model = 0;
    if (bits.flag()) {
      bits.read(32);
      bits.read(32);
      s.equalInterval = bits.flag();
      if (s.equalInterval) bits.variable();
      s.timing = bits.flag();
      if (s.timing) {
        model = bits.read(5) + 1;
        bits.read(32);
        s.removalBits = bits.read(5) + 1;
        s.presentBits = bits.read(5) + 1;
      }
    }
    const delay = bits.flag();
    const points = bits.read(5) + 1;
    for (let point = 0; point < points; point += 1) {
      const layers = bits.read(12);
      if (!point) s.layers = layers;
      if (bits.read(5) > 7) bits.read(1);
      const present = s.timing && bits.flag();
      if (present) {
        bits.read(model);
        bits.read(model);
        bits.read(1);
      }
      s.models.push({ layers, present });
      if (delay && bits.flag()) bits.read(4);
    }
  }
  s.widthBits = bits.read(4) + 1;
  s.heightBits = bits.read(4) + 1;
  s.width = bits.read(s.widthBits) + 1;
  s.height = bits.read(s.heightBits) + 1;
  s.frameIds = !reduced && bits.flag();
  s.frameIdBits = s.frameIds ? bits.read(4) + 2 + bits.read(3) + 1 : 0;
  s.large = bits.flag();
  s.filterIntra = bits.flag();
  s.filterEdges = bits.flag();
  s.screen = 2;
  s.integerMotion = 2;
  s.orderBits = 0;
  if (!reduced) {
    // Four tools between frames, and then two more that need the order of frames.
    bits.read(4);
    const order = bits.flag();
    if (order) bits.read(2);
    s.screen = bits.flag() ? 2 : bits.read(1);
    if (s.screen > 0) s.integerMotion = bits.flag() ? 2 : bits.read(1);
    if (order) s.orderBits = bits.read(3) + 1;
  }
  s.superres = bits.flag();
  s.cdef = bits.flag();
  s.restoration = bits.flag();
  const high = bits.flag();
  s.depth = profile === 2 && high ? (bits.flag() ? 12 : 10) : high ? 10 : 8;
  s.mono = profile !== 1 && bits.flag();
  const described = bits.flag();
  s.primaries = described ? bits.read(8) : 2;
  s.transfer = described ? bits.read(8) : 2;
  s.matrix = described ? bits.read(8) : 2;
  s.position = 0;
  s.separateChroma = false;
  if (s.mono) {
    s.full = bits.flag();
    s.subX = 1;
    s.subY = 1;
  } else {
    if (s.primaries === 1 && s.transfer === 13 && s.matrix === 0) {
      s.full = true;
      s.subX = 0;
      s.subY = 0;
    } else {
      s.full = bits.flag();
      if (profile === 0) s.subX = s.subY = 1;
      else if (profile === 1) s.subX = s.subY = 0;
      else if (s.depth === 12) {
        s.subX = bits.read(1);
        s.subY = s.subX ? bits.read(1) : 0;
      } else {
        s.subX = 1;
        s.subY = 0;
      }
      if (s.subX && s.subY) s.position = bits.read(2);
    }
    s.separateChroma = bits.flag();
  }
  s.grain = bits.flag();
  return s;
}

/** Film grain to add to the finished picture. */
export interface Grain {
  seed: number;
  /** Pairs of a brightness and how strong the grain is there, for Y, U and V. */
  points: [number, number][][];
  fromLuma: boolean;
  scaling: number;
  lag: number;
  weights: number[][];
  shift: number;
  scaleShift: number;
  /** For U and V: how much of the chroma, how much of the luma, and what to add. */
  mix: [number, number, number][];
  overlap: boolean;
  restricted: boolean;
}

const LARGEST = 1;
const SELECT = 2;

export interface Header {
  codedWidth: number;
  width: number;
  height: number;
  /** The width was made smaller by 8 / this; 8 is not at all. */
  denominator: number;
  columns: number;
  rows: number;
  still: boolean;
  steady: boolean;
  screen: boolean;
  copies: boolean;
  tileColumns: number[];
  tileRows: number[];
  tileBits: number;
  tileSizeBytes: number;
  quantiser: number;
  /** What to add for the average and the rest, of Y, U and V. */
  deltas: [number, number][];
  matrices: number[] | undefined;
  /** For every segment its eight features. */
  segments: (number | undefined)[][] | undefined;
  segmentFirst: boolean;
  lastSegment: number;
  deltaQuantiser: number;
  deltaLoop: number;
  deltaLoops: boolean;
  lossless: boolean[];
  allLossless: boolean;
  loop: number[];
  sharpness: number;
  loopDelta: number;
  cdefDamping: number;
  cdefBits: number;
  /** Per set: strengths of luma, then of chroma. */
  cdef: [number, number, number, number][] | undefined;
  restoration: number[];
  restorationSizes: number[];
  transforms: number;
  reducedTransforms: boolean;
  grain: Grain | undefined;
}

const log2 = (size: number, target: number): number => {
  let k = 0;
  while (size << k < target) k += 1;
  return k;
};

const FEATURE_BITS = [8, 6, 6, 6, 6, 3, 0, 0];
const FEATURE_MOST = [255, 63, 63, 63, 63, 7, 0, 0];

function readHeader(bits: Bits, s: Sequence, temporal: number, spatial: number, room: (width: number, height: number) => void): Header {
  const h = { still: s.still } as Header;
  let shown = true;
  if (!s.reduced) {
    if (bits.flag()) throw damaged();
    const type = bits.read(2);
    // Only a key frame stands on its own.
    if (type !== 0) throw unsupported();
    shown = bits.flag();
    if (shown && s.timing && !s.equalInterval) bits.read(s.presentBits);
    if (!shown) {
      bits.read(1);
      bits.read(1);
    }
  }
  h.steady = bits.flag();
  h.screen = s.screen === 2 ? bits.flag() : s.screen === 1;
  if (h.screen && s.integerMotion === 2) bits.read(1);
  if (s.frameIds) bits.read(s.frameIdBits);
  const ownSize = !s.reduced && bits.flag();
  bits.read(s.orderBits);
  if (s.timing && bits.flag())
    for (const { layers, present } of s.models)
      if (present && (!layers || ((layers >> temporal) & 1 && (layers >> (spatial + 8)) & 1))) bits.read(s.removalBits);
  if (!shown) {
    const refresh = bits.read(8);
    if (refresh !== 255 && s.orderBits) for (let index = 0; index < 8; index += 1) bits.read(s.orderBits);
  }
  h.width = ownSize ? bits.read(s.widthBits) + 1 : s.width;
  h.height = ownSize ? bits.read(s.heightBits) + 1 : s.height;
  room(h.width, h.height);
  h.denominator = s.superres && bits.flag() ? bits.read(3) + 9 : 8;
  // Pictures are never made narrower than 16 samples for coding.
  h.codedWidth = Math.max(Math.floor((h.width * 8 + (h.denominator >> 1)) / h.denominator), Math.min(16, h.width));
  h.columns = 2 * ((h.codedWidth + 7) >> 3);
  h.rows = 2 * ((h.height + 7) >> 3);
  if (bits.flag()) bits.read(32);
  h.copies = h.screen && h.width === h.codedWidth && bits.flag();
  if (!s.reduced && !h.steady) bits.read(1);

  // Tiles.
  const shift = s.large ? 5 : 4;
  const across = (h.columns + (1 << shift) - 1) >> shift;
  const down = (h.rows + (1 << shift) - 1) >> shift;
  const widest = 4096 >> (shift + 2);
  const biggest = (4096 * 2304) >> (2 * (shift + 2));
  const least = log2(widest, across);
  const leastTiles = Math.max(least, log2(biggest, across * down));
  h.tileColumns = [];
  h.tileRows = [];
  let bitsAcross: number;
  let bitsDown: number;
  if (bits.flag()) {
    const spread = (count: number, from: number, most: number, starts: number[], end: number): number => {
      let k = from;
      while (k < most && bits.flag()) k += 1;
      const size = (count + (1 << k) - 1) >> k;
      for (let start = 0; start < count; start += size) starts.push(start << shift);
      starts.push(end);
      return k;
    };
    bitsAcross = spread(across, least, log2(1, Math.min(across, 64)), h.tileColumns, h.columns);
    bitsDown = spread(down, Math.max(leastTiles - bitsAcross, 0), log2(1, Math.min(down, 64)), h.tileRows, h.rows);
  } else {
    let wide = 0;
    const each = (count: number, most: number, starts: number[], end: number): number => {
      for (let start = 0; start < count; ) {
        starts.push(start << shift);
        const size = bits.below(Math.min(count - start, most)) + 1;
        wide = Math.max(wide, size);
        start += size;
      }
      starts.push(end);
      if (starts.length > 65) throw damaged();
      return log2(1, starts.length - 1);
    };
    bitsAcross = each(across, widest, h.tileColumns, h.columns);
    const area = leastTiles > 0 ? (across * down) >> (leastTiles + 1) : across * down;
    bitsDown = each(down, Math.max(Math.floor(area / wide), 1), h.tileRows, h.rows);
  }
  h.tileBits = bitsAcross + bitsDown;
  h.tileSizeBytes = 0;
  if (h.tileBits) {
    bits.read(h.tileBits);
    h.tileSizeBytes = bits.read(2) + 1;
  }

  // Quantisers.
  h.quantiser = bits.read(8);
  const delta = () => (bits.flag() ? bits.signed(7) : 0);
  h.deltas = [[delta(), 0]];
  if (!s.mono) {
    const apart = s.separateChroma && bits.flag();
    const u: [number, number] = [delta(), delta()];
    h.deltas.push(u, apart ? [delta(), delta()] : u);
  }
  if (bits.flag()) {
    const y = bits.read(4);
    const u = bits.read(4);
    h.matrices = [y, u, s.separateChroma ? bits.read(4) : u];
  }

  h.segmentFirst = false;
  h.lastSegment = 0;
  if (bits.flag()) {
    h.segments = Array.from({ length: 8 }, (_, segment) =>
      FEATURE_BITS.map((size, feature) => {
        if (!bits.flag()) return undefined;
        h.lastSegment = segment;
        if (feature >= 5) h.segmentFirst = true;
        const most = FEATURE_MOST[feature];
        const value = feature < 5 ? bits.signed(size + 1) : bits.read(size);
        return Math.max(feature < 5 ? -most : 0, Math.min(most, value));
      }),
    );
  }
  h.deltaQuantiser = h.quantiser > 0 && bits.flag() ? bits.read(2) : -1;
  h.deltaLoop = -1;
  h.deltaLoops = false;
  if (h.deltaQuantiser >= 0 && !h.copies && bits.flag()) {
    h.deltaLoop = bits.read(2);
    h.deltaLoops = bits.flag();
  }
  const plain = h.deltas.every(([dc, ac]) => !dc && !ac);
  h.lossless = Array.from({ length: 8 }, (_, segment) => plain && Math.max(0, Math.min(255, h.quantiser + (h.segments?.[segment][0] ?? 0))) === 0);
  const coded = h.lossless.every(Boolean);
  h.allLossless = coded && h.width === h.codedWidth;

  // What is done to the finished picture.
  h.loop = [0, 0, 0, 0];
  h.sharpness = 0;
  h.loopDelta = 0;
  if (!coded && !h.copies) {
    h.loop[0] = bits.read(6);
    h.loop[1] = bits.read(6);
    if (!s.mono && (h.loop[0] || h.loop[1])) {
      h.loop[2] = bits.read(6);
      h.loop[3] = bits.read(6);
    }
    h.sharpness = bits.read(3);
    if (bits.flag()) {
      h.loopDelta = 1;
      if (bits.flag())
        for (let index = 0; index < 10; index += 1)
          if (bits.flag()) {
            const value = bits.signed(7);
            if (!index) h.loopDelta = value;
          }
    }
  }
  h.cdefBits = 0;
  if (!coded && !h.copies && s.cdef) {
    h.cdefDamping = bits.read(2) + 3;
    h.cdefBits = bits.read(2);
    const second = () => {
      const value = bits.read(2);
      return value === 3 ? 4 : value;
    };
    h.cdef = Array.from({ length: 1 << h.cdefBits }, () => [bits.read(4), second(), s.mono ? 0 : bits.read(4), s.mono ? 0 : second()]);
  }
  h.restoration = [0, 0, 0];
  h.restorationSizes = [0, 0, 0];
  if (!h.allLossless && !h.copies && s.restoration) {
    for (let plane = 0; plane < (s.mono ? 1 : 3); plane += 1) h.restoration[plane] = [0, 3, 1, 2][bits.read(2)];
    if (h.restoration.some(Boolean)) {
      let units = bits.read(1);
      if (s.large) units += 1;
      else if (units) units += bits.read(1);
      const size = 256 >> (2 - units);
      const smaller = s.subX && s.subY && (h.restoration[1] || h.restoration[2]) ? bits.read(1) : 0;
      h.restorationSizes = [size, size >> smaller, size >> smaller];
    }
  }
  h.transforms = coded ? 0 : bits.flag() ? SELECT : LARGEST;
  h.reducedTransforms = bits.flag();
  if (s.grain && bits.flag()) h.grain = readGrain(bits, s);
  return h;
}

function readGrain(bits: Bits, s: Sequence): Grain {
  const list = <T>(count: number, make: () => T): T[] => Array.from({ length: count }, make);
  const point = (): [number, number] => [bits.read(8), bits.read(8)];
  const seed = bits.read(16);
  const luma = list(bits.read(4), point);
  const fromLuma = !s.mono && bits.flag();
  const none = s.mono || fromLuma || (s.subX === 1 && s.subY === 1 && !luma.length);
  const u = none ? [] : list(bits.read(4), point);
  const v = none ? [] : list(bits.read(4), point);
  const scaling = bits.read(2) + 8;
  const lag = bits.read(2);
  const count = 2 * lag * (lag + 1);
  const weight = () => bits.read(8) - 128;
  const chroma = count + (luma.length ? 1 : 0);
  const weights = [
    luma.length ? list(count, weight) : [],
    fromLuma || u.length ? list(chroma, weight) : [],
    fromLuma || v.length ? list(chroma, weight) : [],
  ];
  const shift = bits.read(2) + 6;
  const scaleShift = bits.read(2);
  const mix = (used: number): [number, number, number] => (used ? [bits.read(8) - 128, bits.read(8) - 128, bits.read(9) - 256] : [0, 0, 0]);
  const mixes = [mix(u.length), mix(v.length)];
  // Points have to rise.
  for (const points of [luma, u, v]) if (points.some(([x], index) => index > 0 && x <= points[index - 1][0])) throw damaged();
  return { seed, points: [luma, u, v], fromLuma, scaling, lag, weights, shift, scaleShift, mix: mixes, overlap: bits.flag(), restricted: bits.flag() };
}

// ---- blocks -------------------------------------------------------------------------

/** Sizes of blocks, as powers of two of 4 samples, and of transforms, as powers of two. */
const BLOCK_W = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 0, 2, 1, 3, 2, 4];
const BLOCK_H = [0, 1, 0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 4, 5, 4, 5, 2, 0, 3, 1, 4, 2];
const TX_W = [2, 3, 4, 5, 6, 2, 3, 3, 4, 4, 5, 5, 6, 2, 4, 3, 5, 4, 6];
const TX_H = [2, 3, 4, 5, 6, 3, 2, 4, 3, 5, 4, 6, 5, 4, 2, 5, 3, 6, 4];
const TX_LESS = [0, 0, 1, 2, 3, 0, 0, 1, 1, 2, 2, 3, 3, 5, 6, 7, 8, 9, 10];
const TX_DEPTH = [0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 4, 4, 2, 2, 3, 3, 4, 4];
const TX_SHIFT = [0, 1, 2, 2, 2, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2];
const DEQUANT_SHIFT = [0, 0, 0, 1, 2, 0, 0, 0, 0, 1, 1, 2, 2, 0, 0, 0, 0, 1, 1];
const find = (wide: number[], high: number[], w: number, h: number): number => wide.findIndex((value, index) => value === w && high[index] === h);
/** The block, and the transform, of a size. */
const BLOCKS = Array.from({ length: 36 }, (_, index) => find(BLOCK_W, BLOCK_H, index % 6, (index / 6) | 0));
const TRANSFORMS = Array.from({ length: 49 }, (_, index) => find(TX_W, TX_H, index % 7, (index / 7) | 0));
/** The largest transform of a block. */
const TX_OF = BLOCK_W.map((w, block) => TRANSFORMS[Math.min(6, w + 2) + 7 * Math.min(6, BLOCK_H[block] + 2)]);
/** Blocks of these sizes are put together by their power of two: 8, 16, 32, 64 and 128 square. */
const SQUARE = [0, 3, 6, 9, 12, 15];

/** Which transform goes over columns and over rows, for each of the sixteen pairs. */
const COLUMN_KIND = [COSINE, SINE, COSINE, SINE, SINE, COSINE, SINE, SINE, SINE, IDENTITY, COSINE, IDENTITY, SINE, IDENTITY, SINE, IDENTITY];
const ROW_KIND = [COSINE, COSINE, SINE, SINE, COSINE, SINE, SINE, SINE, SINE, IDENTITY, IDENTITY, COSINE, IDENTITY, SINE, IDENTITY, SINE];
const UPSIDE_DOWN = [0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const MIRRORED = [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1];
/** 0: both ways; 1: along rows; 2: along columns. */
const CLASS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 2, 1, 2, 1];
const IDENTITIES = 9;

const INTRA_KINDS = [
  [9, 0, 10, 11, 3, 1, 2],
  [9, 0, 3, 1, 2],
];
const COPY_KINDS = [
  [9, 10, 11, 12, 13, 14, 15, 0, 1, 2, 4, 5, 3, 6, 7, 8],
  [9, 10, 11, 0, 1, 2, 4, 5, 3, 6, 7, 8],
  [9, 0],
];
/** The transform of chroma, by how it was predicted. */
const KIND_OF_MODE = [0, 1, 2, 0, 3, 1, 2, 2, 1, 3, 1, 2, 3, 0];
const FILTER_MODE = [0, 1, 2, 6, 0];
const MODE_CONTEXT = [0, 1, 2, 3, 4, 4, 4, 4, 3, 0, 1, 2, 0];
const COLOR_CONTEXT = [0, 0, 0, 0, 0, 4, 3, 2, 1];
const FROM_LUMA = 13;

/** The order of coefficients, and what is known beforehand about each place. */
interface Scan {
  /** Place in the block, as row × 32 + column. */
  place: Uint16Array;
  /** Place among the levels, which have a border of four. */
  level: Uint16Array;
  /** What to add to the context of its size, and of what is beyond. */
  base: Uint8Array;
  range: Uint8Array;
  width: number;
}
const scans: (Scan | undefined)[] = [];

function scanOf(size: number, kind: number): Scan {
  const cls = CLASS[kind];
  const found = scans[size * 3 + cls];
  if (found) return found;
  const [w, h] = [1 << Math.min(5, TX_W[size]), 1 << Math.min(5, TX_H[size])];
  const [wide, tall] = [TX_W[size] > TX_H[size], TX_W[size] < TX_H[size]];
  const order: [number, number][] = [];
  if (cls === 2) for (let row = 0; row < h; row += 1) for (let column = 0; column < w; column += 1) order.push([row, column]);
  else if (cls === 1) for (let column = 0; column < w; column += 1) for (let row = 0; row < h; row += 1) order.push([row, column]);
  else
    for (let sum = 0; sum < w + h - 1; sum += 1) {
      const line: [number, number][] = [];
      for (let row = Math.max(0, sum - w + 1); row <= Math.min(h - 1, sum); row += 1) line.push([row, sum - row]);
      // Squares go up and down in turn, others always from their long side.
      if (w > h || (w === h && !(sum & 1))) line.reverse();
      order.push(...line);
    }
  const near = (row: number, column: number): number => {
    const sum = row + column;
    if (!sum) return 0;
    if (wide && column < 2) return 16;
    if (tall && row < 2) return 11;
    if (!wide && !tall && sum < 2) return 1;
    return sum < 4 ? 6 : 21;
  };
  const made: Scan = {
    place: Uint16Array.from(order, ([row, column]) => row * 32 + column),
    level: Uint16Array.from(order, ([row, column]) => row * (w + 4) + column),
    base: Uint8Array.from(order, ([row, column]) => (cls ? 26 + 5 * Math.min(2, cls === 2 ? row : column) : near(row, column))),
    range: Uint8Array.from(order, ([row, column]) => (!(row + column) ? 0 : (cls === 2 ? !row : cls === 1 ? !column : row < 2 && column < 2) ? 7 : 14)),
    width: w,
  };
  scans[size * 3 + cls] = made;
  return made;
}

/** Restoration of one unit: 0 none, 1 Wiener, 2 self-guided, and its numbers. */
export interface Unit {
  kind: number;
  set: number;
  values: number[];
}

export interface Frame {
  sequence: Sequence;
  header: Header;
  width: number;
  height: number;
  planes: Uint16Array[];
  strides: number[];
  heights: number[];
  /** By 4 × 4 samples of luma. */
  miStride: number;
  skipped: Uint8Array;
  /** Size of the transform at each 4 × 4 samples of luma, and of chroma. */
  sizes: Uint8Array[];
  /** How strongly edges are smoothed, for luma across and down, U and V; one number each where it is the same everywhere. */
  levels: Uint8Array[] | undefined;
  /** Which strengths each 64 × 64 samples use, or -1. */
  cdef: Int8Array;
  units: Unit[][];
}

const unitCount = (size: number, total: number): number => Math.max(1, Math.floor((total + (size >> 1)) / size));
export const unitsOf = (h: Header, s: Sequence, plane: number): [number, number] => {
  const size = h.restorationSizes[plane];
  const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
  return [unitCount(size, (h.width + subX) >> subX), unitCount(size, (h.height + subY) >> subY)];
};

/** How strongly the four kinds of edges are smoothed. */
export function loopLevels(h: Header, segment: number, changes: ArrayLike<number>): number[] {
  return h.loop.map((level, kind) => {
    const clamp = (value: number) => Math.max(0, Math.min(63, value));
    let value = clamp(level + changes[h.deltaLoops ? kind : 0]);
    const feature = h.segments?.[segment][1 + kind];
    if (feature !== undefined) value = clamp(value + feature);
    return h.loopDelta ? clamp(value + h.loopDelta * (1 << (value >> 5))) : value;
  });
}

class Tiles {
  readonly frame: Frame;
  private readonly s: Sequence;
  private readonly h: Header;
  private readonly count: number;

  // By 4 × 4 samples of the whole picture.
  private readonly blocks: Uint8Array;
  private readonly modes: Uint8Array;
  private readonly chromaModes: Uint8Array;
  private readonly copied: Uint8Array;
  private readonly segments: Uint8Array;
  private readonly inner: Uint8Array;
  private readonly palettes: Uint8Array[];
  private readonly motion: Int16Array;
  private readonly kinds: Uint8Array;
  private readonly aboveColors: Uint16Array[];
  private readonly leftColors = [new Uint16Array(32 * 8), new Uint16Array(32 * 8)];

  /** Levels and signs of the coefficients above and to the left, for each plane. */
  private readonly aboveLevels: Uint8Array[];
  private readonly leftLevels = [new Uint8Array(64), new Uint8Array(64), new Uint8Array(64)];
  /** Which 4 × 4 samples of this superblock are done, with a border of one. */
  private readonly done = [new Uint8Array(35 * 35), new Uint8Array(35 * 35), new Uint8Array(35 * 35)];

  // The symbols of the tile.
  private bytes: Uint8Array = new Uint8Array(0);
  private from = 0;
  private window = 0;
  private spareBits = 0;
  private range = 0;
  private cdf: Uint16Array = new Uint16Array(0);

  // The tile.
  private rowStart = 0;
  private rowEnd = 0;
  private columnStart = 0;
  private columnEnd = 0;
  private current = 0;
  private readonly loopChanges = new Int8Array(4);
  private readDeltas = false;
  private lastWiener: number[][] = [];
  private lastGuided: number[][] = [];

  // The block.
  private row = 0;
  private column = 0;
  private block = 0;
  private hasAbove = false;
  private hasLeft = false;
  private hasAboveChroma = false;
  private hasLeftChroma = false;
  private hasChroma = false;
  private skip = 0;
  private segment = 0;
  private lossless = false;
  private copy = false;
  private mode = 0;
  private chromaMode = 0;
  private turn = 0;
  private chromaTurn = 0;
  private filter = -1;
  private alpha = [0, 0];
  private size = 0;
  private lumaEndX = 0;
  private lumaEndY = 0;
  private smooth = [false, false];
  private readonly colors = [new Uint16Array(8), new Uint16Array(8), new Uint16Array(8)];
  private readonly paletteSize = [0, 0];
  private readonly maps = [new Uint8Array(64 * 64), new Uint8Array(64 * 64)];
  private readonly steps = new Int32Array(6);
  private stepsFor = -1;

  private readonly levels = new Uint16Array(36 * 37);
  private readonly work = new Int32Array(64 * 64);
  private readonly turned = new Int32Array(64 * 64);
  private readonly around: Around = { left: false, above: false, aboveRight: false, belowLeft: false, lastX: 0, lastY: 0, turn: 0, filter: -1, edges: false, smooth: false };

  constructor(
    s: Sequence,
    h: Header,
    private readonly weights: ((level: number, type: number, w: number, h: number) => Uint8Array) | undefined,
  ) {
    this.s = s;
    this.h = h;
    this.count = s.mono ? 1 : 3;
    // Blocks may reach beyond the picture.
    const columns = (h.columns + 31) & ~31;
    const rows = (h.rows + 31) & ~31;
    const cells = columns * rows;
    const planes: Uint16Array[] = [];
    const strides: number[] = [];
    const heights: number[] = [];
    for (let plane = 0; plane < this.count; plane += 1) {
      const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
      // Predictions may be larger than what is left of the picture, but by less than a transform.
      strides.push(((h.columns * 4) >> subX) + 64);
      heights.push(((h.rows * 4) >> subY) + 64);
      planes.push(new Uint16Array(strides[plane] * heights[plane]));
    }
    this.blocks = new Uint8Array(cells).fill(255);
    this.modes = new Uint8Array(cells);
    this.chromaModes = new Uint8Array(s.mono ? 0 : cells);
    this.copied = new Uint8Array(h.copies ? cells : 0);
    this.segments = new Uint8Array(h.segments ? cells : 0);
    this.inner = new Uint8Array(cells);
    this.palettes = [new Uint8Array(h.screen ? cells : 0), new Uint8Array(h.screen ? cells : 0)];
    this.motion = new Int16Array(h.copies ? cells * 2 : 0);
    this.kinds = new Uint8Array(h.copies ? cells : 0);
    this.aboveColors = [new Uint16Array(h.screen ? columns * 8 : 0), new Uint16Array(h.screen ? columns * 8 : 0)];
    this.aboveLevels = [0, 1, 2].map(() => new Uint8Array(columns + 32));
    const wanted = h.deltaLoop >= 0 || (h.segments?.some((features) => features.slice(1, 5).some((value) => value !== undefined)) ?? false);
    this.frame = {
      sequence: s,
      header: h,
      width: h.width,
      height: h.height,
      planes,
      strides,
      heights,
      miStride: columns,
      skipped: new Uint8Array(cells),
      sizes: [new Uint8Array(cells), new Uint8Array(s.mono ? 0 : cells)],
      levels: wanted ? [0, 1, 2, 3].map(() => new Uint8Array(cells)) : undefined,
      cdef: new Int8Array((columns >> 4) * (rows >> 4)).fill(-1),
      units: h.restoration.map((kind, plane) => {
        if (!kind) return [];
        const [wide, tall] = unitsOf(h, s, plane);
        return Array.from({ length: wide * tall }, () => ({ kind: 0, set: 0, values: [] }));
      }),
    };
  }

  // ---- symbols ----------------------------------------------------------------------

  private open(bytes: Uint8Array): void {
    if (!bytes.length) throw damaged();
    this.bytes = bytes;
    this.from = 2;
    this.window = 0xffff ^ ((bytes[0] << 8) | (bytes[1] ?? 0));
    this.spareBits = 1;
    this.range = 0x8000;
  }

  private shift(range: number): void {
    const bits = Math.clz32(range) - 16;
    this.range = range << bits;
    this.spareBits -= bits;
    if (this.spareBits < 0) {
      const { from, bytes } = this;
      const next = from + 1 < bytes.length ? (bytes[from] << 8) | bytes[from + 1] : from < bytes.length ? bytes[from] << 8 : 0;
      this.from = from + 2;
      // Beyond the end there are zeros; a file cut short would go on for long with them.
      if (from > bytes.length + 64) throw damaged();
      this.window = (this.window << 16) | (0xffff ^ next);
      this.spareBits += 16;
    }
  }

  /** The next symbol, of `values`, by the table at `at`, which learns from it. */
  private symbol(at: number, values: number): number {
    const { cdf, range, spareBits } = this;
    const value = this.window >>> spareBits;
    const scale = range >> 8;
    let last = range;
    let low = 0;
    let symbol = 0;
    for (; ; symbol += 1) {
      low = ((scale * (cdf[at + symbol] >> 6)) >> 1) + 4 * (values - symbol - 1);
      if (value >= low) break;
      last = low;
    }
    this.window -= low << spareBits;
    this.shift(last - low);
    if (!this.h.steady) {
      const counter = at + values;
      const seen = cdf[counter];
      const rate = 3 + (seen > 15 ? 1 : 0) + (seen > 31 ? 1 : 0) + (values > 3 ? 2 : 1);
      for (let index = 0; index < values - 1; index += 1) {
        const old = cdf[at + index];
        cdf[at + index] = index < symbol ? old + ((32768 - old) >> rate) : old - (old >> rate);
      }
      if (seen < 32) cdf[counter] = seen + 1;
    }
    return symbol;
  }

  /** The next yes or no, with a chance of `high` in 32768 that it is yes. */
  private chance(high: number): number {
    const { range, spareBits } = this;
    const low = (((range >> 8) * (high >> 6)) >> 1) + 4;
    if (this.window >>> spareBits >= low) {
      this.window -= low << spareBits;
      this.shift(range - low);
      return 0;
    }
    this.shift(low);
    return 1;
  }

  private bits(count: number): number {
    let value = 0;
    for (let index = 0; index < count; index += 1) value = value * 2 + this.chance(16384);
    return value;
  }

  private below(count: number): number {
    const size = 32 - Math.clz32(count);
    const short = (1 << size) - count;
    const value = this.bits(size - 1);
    return value < short ? value : value * 2 - short + this.bits(1);
  }

  // ---- a tile -----------------------------------------------------------------------

  async tile(number: number, bytes: Uint8Array, pause?: Pause): Promise<void> {
    const { h, s } = this;
    const across = h.tileColumns.length - 1;
    const [tileRow, tileColumn] = [(number / across) | 0, number % across];
    this.rowStart = h.tileRows[tileRow];
    this.rowEnd = h.tileRows[tileRow + 1];
    this.columnStart = h.tileColumns[tileColumn];
    this.columnEnd = h.tileColumns[tileColumn + 1];
    this.current = h.quantiser;
    this.stepsFor = -1;
    this.cdf = probabilities(h.quantiser);
    this.open(bytes);
    for (const levels of this.aboveLevels) levels.fill(0, this.columnStart, this.columnEnd + 32);
    this.loopChanges.fill(0);
    this.lastWiener = Array.from({ length: 6 }, () => [3, -7, 15]);
    this.lastGuided = [0, 1, 2].map(() => [-32, 31]);
    const step = s.large ? 32 : 16;
    for (let row = this.rowStart; row < this.rowEnd; row += step) {
      for (const levels of this.leftLevels) levels.fill(0);
      for (let column = this.columnStart; column < this.columnEnd; column += step) {
        this.readDeltas = h.deltaQuantiser >= 0;
        this.clearDone(row, column, step);
        if (h.restoration.some(Boolean)) this.readUnits(row, column, step);
        this.partition(row, column, s.large ? 5 : 4);
      }
      await pause?.();
    }
  }

  private clearDone(row: number, column: number, step: number): void {
    for (let plane = 0; plane < this.count; plane += 1) {
      const [subX, subY] = plane ? [this.s.subX, this.s.subY] : [0, 0];
      const done = this.done[plane];
      done.fill(0);
      const wide = Math.min((this.columnEnd - column) >> subX, (step >> subX) + 1);
      const tall = Math.min((this.rowEnd - row) >> subY, step >> subY);
      done.fill(1, 0, wide + 1);
      for (let index = 1; index <= tall; index += 1) done[index * 35] = 1;
    }
  }

  private inside(row: number, column: number): boolean {
    return column >= this.columnStart && column < this.columnEnd && row >= this.rowStart && row < this.rowEnd;
  }

  /** `log` is the size of the square as a power of two of 4 samples. */
  private partition(r: number, c: number, log: number): void {
    const { h } = this;
    if (r >= h.rows || c >= h.columns) return;
    const half = (1 << log) >> 1;
    const quarter = half >> 1;
    const block = SQUARE[log];
    let kind = 0;
    if (log) {
      const hasRows = r + half < h.rows;
      const hasColumns = c + half < h.columns;
      const stride = this.frame.miStride;
      const above = r > this.rowStart && BLOCK_W[this.blocks[(r - 1) * stride + c]] < log ? 1 : 0;
      const left = c > this.columnStart && BLOCK_H[this.blocks[r * stride + c - 1]] < log ? 2 : 0;
      const context = left + above;
      const at = log === 1 ? AT.part8 + context * 5 : log === 5 ? AT.part128 + context * 9 : AT.part16 + ((log - 2) * 4 + context) * 11;
      if (hasRows && hasColumns) kind = this.symbol(at, log === 1 ? 4 : log === 5 ? 8 : 10);
      else if (hasRows || hasColumns) {
        // The chance of all the ways that divide the side that sticks out.
        const { cdf } = this;
        const part = (value: number) => (value ? cdf[at + value - 1] : 32768) - cdf[at + value];
        const ways = hasColumns ? [2, 3, 4, 6, 7] : [1, 3, 4, 5, 6];
        if (log === 1) ways.length = 2;
        else if (log < 5) ways.push(hasColumns ? 9 : 8);
        let sum = 0;
        for (const way of ways) sum += part(way);
        kind = this.chance(sum) ? 3 : hasColumns ? 1 : 2;
      } else kind = 3;
    }
    const wide = BLOCKS[log + 6 * (log - 1)];
    const tall = BLOCKS[log - 1 + 6 * log];
    const small = SQUARE[log - 1];
    switch (kind) {
      case 0:
        this.decode(r, c, block);
        break;
      case 1:
        this.decode(r, c, wide);
        if (r + half < h.rows) this.decode(r + half, c, wide);
        break;
      case 2:
        this.decode(r, c, tall);
        if (c + half < h.columns) this.decode(r, c + half, tall);
        break;
      case 3:
        this.partition(r, c, log - 1);
        this.partition(r, c + half, log - 1);
        this.partition(r + half, c, log - 1);
        this.partition(r + half, c + half, log - 1);
        break;
      case 4:
        this.decode(r, c, small);
        this.decode(r, c + half, small);
        this.decode(r + half, c, wide);
        break;
      case 5:
        this.decode(r, c, wide);
        this.decode(r + half, c, small);
        this.decode(r + half, c + half, small);
        break;
      case 6:
        this.decode(r, c, small);
        this.decode(r + half, c, small);
        this.decode(r, c + half, tall);
        break;
      case 7:
        this.decode(r, c, tall);
        this.decode(r, c + half, small);
        this.decode(r + half, c + half, small);
        break;
      case 8:
        for (let index = 0; index < 4; index += 1) if (r + quarter * index < h.rows) this.decode(r + quarter * index, c, BLOCKS[log + 6 * (log - 2)]);
        break;
      default:
        for (let index = 0; index < 4; index += 1) if (c + quarter * index < h.columns) this.decode(r, c + quarter * index, BLOCKS[log - 2 + 6 * log]);
    }
  }

  // ---- a block ----------------------------------------------------------------------

  private decode(r: number, c: number, block: number): void {
    const { s, h, frame } = this;
    const stride = frame.miStride;
    const wide = 1 << BLOCK_W[block];
    const tall = 1 << BLOCK_H[block];
    this.row = r;
    this.column = c;
    this.block = block;
    this.hasChroma = !s.mono && !(tall === 1 && s.subY && !(r & 1)) && !(wide === 1 && s.subX && !(c & 1));
    // With half as many columns of chroma but all its rows, tall blocks have no place.
    if (s.subX > s.subY && tall > wide) throw damaged();
    this.hasAbove = r > this.rowStart;
    this.hasLeft = c > this.columnStart;
    this.hasAboveChroma = this.hasChroma && (s.subY && tall === 1 ? r - 2 >= this.rowStart : this.hasAbove);
    this.hasLeftChroma = this.hasChroma && (s.subX && wide === 1 ? c - 2 >= this.columnStart : this.hasLeft);
    const at = r * stride + c;

    // How it is predicted.
    this.skip = 0;
    if (h.segmentFirst) this.readSegment(at);
    if (h.segmentFirst && h.segments?.[this.segment][6] !== undefined) this.skip = 1;
    else {
      const context = (this.hasAbove ? frame.skipped[at - stride] : 0) + (this.hasLeft ? frame.skipped[at - 1] : 0);
      this.skip = this.symbol(AT.skip + context * 3, 2);
    }
    if (!h.segmentFirst) this.readSegment(at);
    this.lossless = h.lossless[this.segment];
    if (h.cdef && !this.skip) this.readCdef(r, c, wide, tall);
    if (this.readDeltas) this.readChanges();
    this.readDeltas = false;
    this.paletteSize[0] = 0;
    this.paletteSize[1] = 0;
    this.filter = -1;
    this.turn = 0;
    this.chromaTurn = 0;
    this.copy = h.copies && this.symbol(AT.intrabc, 2) === 1;
    if (this.copy) {
      this.mode = DC;
      this.chromaMode = DC;
      this.findSource(at, wide, tall);
    } else this.readModes(at);
    if (this.paletteSize[0]) this.readMap(0);
    if (this.paletteSize[1]) this.readMap(1);
    this.readSizes(at, wide, tall);

    if (this.skip) {
      for (let plane = 0; plane < (this.hasChroma ? 3 : 1); plane += 1) {
        const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
        this.aboveLevels[plane].fill(0, c >> subX, (c + wide) >> subX);
        this.leftLevels[plane].fill(0, (r & 31) >> subY, ((r & 31) + tall) >> subY);
      }
    }
    const lastColumn = Math.min(c + wide, stride);
    const lastRow = Math.min(r + tall, h.rows);
    const { blocks, modes, chromaModes } = this;
    const levels = frame.levels && loopLevels(h, this.segment, this.loopChanges);
    for (let row = r; row < lastRow; row += 1) {
      const start = row * stride + c;
      const end = row * stride + lastColumn;
      blocks.fill(block, start, end);
      modes.fill(this.mode, start, end);
      if (this.hasChroma) chromaModes.fill(this.chromaMode, start, end);
      if (this.skip) frame.skipped.fill(1, start, end);
      if (h.segments) this.segments.fill(this.segment, start, end);
      if (h.copies && this.copy) {
        this.copied.fill(1, start, end);
        for (let cell = start; cell < end; cell += 1) {
          this.motion[cell * 2] = this.motion[at * 2];
          this.motion[cell * 2 + 1] = this.motion[at * 2 + 1];
        }
      }
      if (h.screen) for (const plane of [0, 1]) this.palettes[plane].fill(this.paletteSize[plane], start, end);
      if (levels) for (let kind = 0; kind < 4; kind += 1) frame.levels![kind].fill(levels[kind], start, end);
    }
    if (h.screen)
      for (const plane of [0, 1])
        if (this.paletteSize[plane]) {
          for (let column = c; column < lastColumn; column += 1) this.aboveColors[plane].set(this.colors[plane], column * 8);
          for (let row = r; row < r + tall; row += 1) this.leftColors[plane].set(this.colors[plane], (row & 31) * 8);
        }
    if (this.copy) this.copyBlock(at, wide, tall);
    else if (s.filterEdges) {
      this.smooth[0] = (this.hasAbove && this.isSmooth(modes, at - stride)) || (this.hasLeft && this.isSmooth(modes, at - 1));
      if (this.hasChroma) {
        const right = s.subX && !(c & 1) ? 1 : 0;
        const below = s.subY && !(r & 1) ? 1 : 0;
        const up = s.subY && r & 1 ? 2 : 1;
        const back = s.subX && c & 1 ? 2 : 1;
        this.smooth[1] =
          (this.hasAboveChroma && this.isSmooth(chromaModes, at - up * stride + right)) || (this.hasLeftChroma && this.isSmooth(chromaModes, at + below * stride - back));
      }
    }
    this.residual(wide, tall);
  }

  private isSmooth(modes: Uint8Array, at: number): boolean {
    return modes[at] >= SMOOTH_BOTH && modes[at] <= SMOOTH_BOTH + 2;
  }

  private readSegment(at: number): void {
    const { h, segments } = this;
    this.segment = 0;
    if (!h.segments) return;
    const stride = this.frame.miStride;
    const both = this.hasAbove && this.hasLeft ? segments[at - stride - 1] : -1;
    const above = this.hasAbove ? segments[at - stride] : -1;
    const left = this.hasLeft ? segments[at - 1] : -1;
    const guess = above < 0 ? Math.max(0, left) : left < 0 || both === above ? above : left;
    if (this.skip) {
      this.segment = guess;
      return;
    }
    const context = both < 0 ? 0 : both === above && both === left ? 2 : both === above || both === left || above === left ? 1 : 0;
    const read = this.symbol(AT.segment + context * 9, 8);
    // Numbers near the guess are short.
    const count = h.lastSegment + 1;
    let value: number;
    if (!guess) value = read;
    else if (guess >= count - 1) value = count - read - 1;
    else {
      const low = 2 * guess < count;
      if (read <= 2 * (low ? guess : count - guess - 1)) value = read & 1 ? guess + ((read + 1) >> 1) : guess - (read >> 1);
      else value = low ? read : count - (read + 1);
    }
    this.segment = Math.max(0, Math.min(h.lastSegment, value));
  }

  private readCdef(r: number, c: number, wide: number, tall: number): void {
    const { cdef, miStride } = this.frame;
    const across = miStride >> 4;
    const at = (r >> 4) * across + (c >> 4);
    if (cdef[at] >= 0) return;
    const value = this.bits(this.h.cdefBits);
    for (let row = 0; row < tall; row += 16) for (let column = 0; column < wide; column += 16) if (at + (row >> 4) * across + (column >> 4) < cdef.length) cdef[at + (row >> 4) * across + (column >> 4)] = value;
  }

  private readChange(at: number): number {
    let value = this.symbol(at, 4);
    if (value === 3) {
      const size = this.bits(3) + 1;
      value = this.bits(size) + (1 << size) + 1;
    }
    return value && this.bits(1) ? -value : value;
  }

  private readChanges(): void {
    const { h } = this;
    if (this.skip && this.block === (this.s.large ? 15 : 12)) return;
    const change = this.readChange(AT.deltaQ);
    if (change) this.current = Math.max(1, Math.min(255, this.current + change * (1 << h.deltaQuantiser)));
    if (h.deltaLoop < 0) return;
    const count = h.deltaLoops ? (this.s.mono ? 2 : 4) : 1;
    for (let kind = 0; kind < count; kind += 1) {
      const step = this.readChange(AT.deltaLf + (h.deltaLoops ? kind + 1 : 0) * 5);
      this.loopChanges[kind] = Math.max(-63, Math.min(63, this.loopChanges[kind] + step * (1 << h.deltaLoop)));
    }
  }

  private readModes(at: number): void {
    const { s, h, block, modes } = this;
    const stride = this.frame.miStride;
    const above = this.hasAbove ? MODE_CONTEXT[modes[at - stride]] : 0;
    const left = this.hasLeft ? MODE_CONTEXT[modes[at - 1]] : 0;
    this.mode = this.symbol(AT.frameY + (above * 5 + left) * 14, 13);
    const turns = block >= 3;
    if (turns && this.mode >= 1 && this.mode <= 8) this.turn = (this.symbol(AT.angle + (this.mode - 1) * 8, 7) - 3) * 3;
    const [w, t] = [BLOCK_W[block], BLOCK_H[block]];
    if (this.hasChroma) {
      const allowed = this.lossless ? Math.max(0, w - s.subX) + Math.max(0, t - s.subY) === 0 : Math.max(w, t) <= 3;
      this.chromaMode = allowed ? this.symbol(AT.uvCfl + this.mode * 15, 14) : this.symbol(AT.uvPlain + this.mode * 14, 13);
      if (this.chromaMode === FROM_LUMA) {
        const signs = this.symbol(AT.cflSign, 8) + 1;
        const u = (signs / 3) | 0;
        const v = signs % 3;
        this.alpha[0] = u ? (1 + this.symbol(AT.cflAlpha + ((u - 1) * 3 + v) * 17, 16)) * (u === 1 ? -1 : 1) : 0;
        this.alpha[1] = v ? (1 + this.symbol(AT.cflAlpha + ((v - 1) * 3 + u) * 17, 16)) * (v === 1 ? -1 : 1) : 0;
      }
      if (turns && this.chromaMode >= 1 && this.chromaMode <= 8) this.chromaTurn = (this.symbol(AT.angle + (this.chromaMode - 1) * 8, 7) - 3) * 3;
    }
    if (h.screen && block >= 3 && w <= 4 && t <= 4) this.readPalettes(at, w + t - 2);
    if (s.filterIntra && this.mode === DC && !this.paletteSize[0] && Math.max(w, t) <= 3 && this.symbol(AT.useFilter + block * 3, 2)) this.filter = this.symbol(AT.filterMode, 5);
  }

  // ---- palettes ---------------------------------------------------------------------

  /** Colours of the blocks above and to the left, in order. */
  private cached(plane: number, at: number): number[] {
    const stride = this.frame.miStride;
    const above = this.row & 15 && this.hasAbove ? this.palettes[plane][at - stride] : 0;
    const left = this.hasLeft ? this.palettes[plane][at - 1] : 0;
    const all = [
      ...this.aboveColors[plane].subarray(this.column * 8, this.column * 8 + above),
      ...this.leftColors[plane].subarray((this.row & 31) * 8, (this.row & 31) * 8 + left),
    ];
    return [...new Set(all)].sort((a, b) => a - b);
  }

  private readColors(plane: number, at: number, count: number): void {
    const { depth } = this.s;
    const most = (1 << depth) - 1;
    const colors: number[] = [];
    for (const color of this.cached(plane, at)) {
      if (colors.length === count) break;
      if (this.bits(1)) colors.push(color);
    }
    if (colors.length < count) {
      colors.push(this.bits(depth));
      if (colors.length < count) {
        let size = depth - 3 + this.bits(2);
        while (colors.length < count) {
          const color = Math.min(most, colors[colors.length - 1] + this.bits(size) + (plane ? 0 : 1));
          colors.push(color);
          const left = most + 1 - color - (plane ? 0 : 1);
          size = Math.min(size, left < 2 ? 0 : 32 - Math.clz32(left - 1));
        }
      }
    }
    colors.sort((a, b) => a - b);
    this.colors[plane].set(colors);
  }

  private readPalettes(at: number, context: number): void {
    const { palettes, paletteSize } = this;
    const { depth } = this.s;
    const stride = this.frame.miStride;
    if (this.mode === DC) {
      const near = (this.hasAbove && palettes[0][at - stride] ? 1 : 0) + (this.hasLeft && palettes[0][at - 1] ? 1 : 0);
      if (this.symbol(AT.paletteY + (context * 3 + near) * 3, 2)) {
        paletteSize[0] = this.symbol(AT.paletteYSize + context * 8, 7) + 2;
        this.readColors(0, at, paletteSize[0]);
      }
    }
    if (!this.hasChroma || this.chromaMode !== DC || !this.symbol(AT.paletteUv + (paletteSize[0] ? 3 : 0), 2)) return;
    const count = this.symbol(AT.paletteUvSize + context * 8, 7) + 2;
    paletteSize[1] = count;
    this.readColors(1, at, count);
    const v = this.colors[2];
    if (this.bits(1)) {
      const size = depth - 4 + this.bits(2);
      const whole = 1 << depth;
      v[0] = this.bits(depth);
      for (let index = 1; index < count; index += 1) {
        const step = this.bits(size);
        v[index] = (v[index - 1] + (step && this.bits(1) ? -step : step) + whole) % whole;
      }
    } else for (let index = 0; index < count; index += 1) v[index] = this.bits(depth);
  }

  private readMap(which: number): void {
    const { s, h, block } = this;
    const map = this.maps[which];
    const count = this.paletteSize[which];
    let wide = 4 << BLOCK_W[block];
    let tall = 4 << BLOCK_H[block];
    let seenX = Math.min(wide, (h.columns - this.column) * 4);
    let seenY = Math.min(tall, (h.rows - this.row) * 4);
    if (which) {
      wide >>= s.subX;
      seenX >>= s.subX;
      tall >>= s.subY;
      seenY >>= s.subY;
      if (wide < 4) {
        wide += 2;
        seenX += 2;
      }
      if (tall < 4) {
        tall += 2;
        seenY += 2;
      }
    }
    const start = AT[`color${count}` as 'color2'] + which * 5 * (count + 1);
    map[0] = this.below(count);
    const order = [0, 0, 0];
    for (let sum = 1; sum < seenX + seenY - 1; sum += 1)
      for (let x = Math.min(sum, seenX - 1); x >= Math.max(0, sum - seenY + 1); x -= 1) {
        const y = sum - x;
        const at = y * 64 + x;
        // The colours nearby come first, the most frequent of them before the others.
        const left = x ? map[at - 1] : -1;
        const above = y ? map[at - 64] : -1;
        const corner = x && y ? map[at - 65] : -1;
        let known = 0;
        let context: number;
        if (left < 0 || above < 0) {
          order[0] = left < 0 ? above : left;
          known = 1;
          context = 0;
        } else if (left === above) {
          order[0] = left;
          known = 1;
          if (corner === left) context = 4;
          else {
            order[1] = corner;
            known = 2;
            context = 3;
          }
        } else if (corner === left || corner === above) {
          order[0] = corner;
          order[1] = corner === left ? above : left;
          known = 2;
          context = 2;
        } else {
          order[0] = Math.min(left, above);
          order[1] = Math.max(left, above);
          order[2] = corner;
          known = 3;
          context = 1;
        }
        let index = this.symbol(start + context * (count + 1), count);
        if (index < known) index = order[index];
        else {
          // The rest, in their own order.
          let color = 0;
          let rest = index - known;
          for (; ; color += 1) {
            if (color === order[0] || (known > 1 && color === order[1]) || (known > 2 && color === order[2])) continue;
            if (!rest) break;
            rest -= 1;
          }
          index = color;
        }
        map[at] = index;
      }
    for (let y = 0; y < seenY; y += 1) map.fill(map[y * 64 + seenX - 1], y * 64 + seenX, y * 64 + wide);
    for (let y = seenY; y < tall; y += 1) map.copyWithin(y * 64, (seenY - 1) * 64, (seenY - 1) * 64 + wide);
  }

  // ---- transform sizes --------------------------------------------------------------

  private widthAbove(row: number, column: number): number {
    const at = (row - 1) * this.frame.miStride + column;
    if (row === this.row) {
      if (!this.hasAbove) return 64;
      if (this.h.copies && this.frame.skipped[at] && this.copied[at]) return 4 << BLOCK_W[this.blocks[at]];
    }
    return 1 << TX_W[this.inner[at]];
  }

  private heightLeft(row: number, column: number): number {
    const at = row * this.frame.miStride + column - 1;
    if (column === this.column) {
      if (!this.hasLeft) return 64;
      if (this.h.copies && this.frame.skipped[at] && this.copied[at]) return 4 << BLOCK_H[this.blocks[at]];
    }
    return 1 << TX_H[this.inner[at]];
  }

  private readSizes(at: number, wide: number, tall: number): void {
    const { h, block, inner } = this;
    const stride = this.frame.miStride;
    const largest = TX_OF[block];
    if (h.transforms === SELECT && block > 0 && this.copy && !this.skip && !this.lossless) {
      const [w, t] = [1 << (TX_W[largest] - 2), 1 << (TX_H[largest] - 2)];
      for (let row = this.row; row < this.row + tall; row += t) for (let column = this.column; column < this.column + wide; column += w) this.readTree(row, column, largest, 0);
      return;
    }
    this.size = this.lossless ? 0 : largest;
    if (!this.lossless && block > 0 && h.transforms === SELECT && (!this.skip || !this.copy)) {
      const width = (from: number, side: number[]): number => (h.copies && this.copied[from] ? 4 << side[this.blocks[from]] : 0);
      const above = this.hasAbove ? width(at - stride, BLOCK_W) || this.widthAbove(this.row, this.column) : 0;
      const left = this.hasLeft ? width(at - 1, BLOCK_H) || this.heightLeft(this.row, this.column) : 0;
      const context = (above >= 1 << TX_W[largest] ? 1 : 0) + (left >= 1 << TX_H[largest] ? 1 : 0);
      const depth = TX_DEPTH[block];
      const steps = depth > 1 ? this.symbol(AT.tx16 + ((depth - 2) * 3 + context) * 4, 3) : this.symbol(AT.tx8 + context * 3, 2);
      for (let step = 0; step < steps; step += 1) this.size = TX_LESS[this.size];
    }
    const end = Math.min(this.row + tall, h.rows);
    for (let start = at, row = this.row; row < end; row += 1, start += stride) inner.fill(this.size, start, start + wide);
  }

  private readTree(row: number, column: number, size: number, depth: number): void {
    const { h, block } = this;
    if (row >= h.rows || column >= h.columns) return;
    const wide = 1 << (TX_W[size] - 2);
    const tall = 1 << (TX_H[size] - 2);
    if (size > 0 && depth < 2) {
      const above = this.widthAbove(row, column) < 1 << TX_W[size] ? 1 : 0;
      const left = this.heightLeft(row, column) < 1 << TX_H[size] ? 1 : 0;
      const largest = Math.min(4, Math.max(BLOCK_W[block], BLOCK_H[block]));
      const up = Math.max(TX_W[size], TX_H[size]) - 2;
      if (this.symbol(AT.split + ((up !== largest ? 3 : 0) + (4 - largest) * 6 + above + left) * 3, 2)) {
        const less = TX_LESS[size];
        const [w, t] = [1 << (TX_W[less] - 2), 1 << (TX_H[less] - 2)];
        for (let y = 0; y < tall; y += t) for (let x = 0; x < wide; x += w) this.readTree(row + y, column + x, less, depth + 1);
        return;
      }
    }
    const stride = this.frame.miStride;
    for (let y = row; y < Math.min(row + tall, h.rows); y += 1) this.inner.fill(size, y * stride + column, y * stride + column + wide);
    this.size = size;
  }

  // ---- blocks copied from elsewhere in the picture ----------------------------------

  private findSource(at: number, wide: number, tall: number): void {
    const { h, row, column, copied, motion, blocks } = this;
    const stride = this.frame.miStride;
    const list: { y: number; x: number; weight: number }[] = [];
    const add = (r: number, c: number, weight: number) => {
      const from = r * stride + c;
      if (!copied[from]) return;
      const [y, x] = [motion[from * 2], motion[from * 2 + 1]];
      const same = list.find((entry) => entry.y === y && entry.x === x);
      if (same) same.weight += weight;
      else if (list.length < 8) list.push({ y, x, weight });
    };
    const alongRow = (up: number) => {
      const end = Math.min(wide, h.columns - column, 16);
      let shift = 0;
      let from = up;
      if (up < -1) {
        from += row & 1;
        shift = 1 - (column & 1);
      }
      for (let index = 0; index < end; ) {
        const [r, c] = [row + from, column + shift + index];
        if (!this.inside(r, c)) break;
        let length = Math.min(wide, 1 << BLOCK_W[blocks[r * stride + c]]);
        if (from < -1) length = Math.max(2, length);
        if (wide >= 16) length = Math.max(4, length);
        add(r, c, length * 2);
        index += length;
      }
    };
    const alongColumn = (back: number) => {
      const end = Math.min(tall, h.rows - row, 16);
      let shift = 0;
      let from = back;
      if (back < -1) {
        from += column & 1;
        shift = 1 - (row & 1);
      }
      for (let index = 0; index < end; ) {
        const [r, c] = [row + shift + index, column + from];
        if (!this.inside(r, c)) break;
        let length = Math.min(tall, 1 << BLOCK_H[blocks[r * stride + c]]);
        if (from < -1) length = Math.max(2, length);
        if (tall >= 16) length = Math.max(4, length);
        add(r, c, length * 2);
        index += length;
      }
    };
    const point = (r: number, c: number) => {
      if (this.inside(r, c) && blocks[r * stride + c] !== 255) add(r, c, 4);
    };
    alongRow(-1);
    alongColumn(-1);
    if (Math.max(wide, tall) <= 16) point(row - 1, column + wide);
    const nearest = list.length;
    for (const entry of list) entry.weight += 640;
    point(row - 1, column - 1);
    alongRow(-3);
    alongColumn(-3);
    if (tall > 1) alongRow(-5);
    if (wide > 1) alongColumn(-5);
    const sorted = [...list.slice(0, nearest).sort((a, b) => b.weight - a.weight), ...list.slice(nearest).sort((a, b) => b.weight - a.weight)];
    const clamp = (value: number, before: number, after: number, size: number) => Math.max(-before * 32 - 128 - size * 32, Math.min(after * 32 + 128 + size * 32, value));
    let y = 0;
    let x = 0;
    for (const entry of sorted.slice(0, 2)) {
      y = clamp(entry.y, row, h.rows - tall - row, tall);
      x = clamp(entry.x, column, h.columns - wide - column, wide);
      if (y || x) break;
    }
    if (!y && !x) {
      const block = this.s.large ? 32 : 16;
      if (row - block < this.rowStart) x = -(block * 4 + 256) * 8;
      else y = -block * 32;
    }
    const joint = this.symbol(AT.mvJoint, 4);
    if (joint >= 2) y += this.readMotion(0);
    if (joint & 1) x += this.readMotion(1);
    // It has to come from what is already there of this tile.
    const top = row * 4 + (y >> 3);
    const left = column * 4 + (x >> 3);
    const size = this.s.large ? 5 : 4;
    const superRow = (top + tall * 4 - 1) >> (size + 2);
    const mine = row >> size;
    if (
      y & 7 ||
      x & 7 ||
      top < this.rowStart * 4 ||
      left < this.columnStart * 4 ||
      left + wide * 4 > this.columnEnd * 4 ||
      superRow > mine ||
      (superRow === mine && left + wide * 4 > (column >> 4) * 64)
    )
      throw damaged();
    motion[at * 2] = y;
    motion[at * 2 + 1] = x;
  }

  private readMotion(axis: number): number {
    const sign = this.symbol(AT.mvSign + axis * 3, 2);
    const size = this.symbol(AT.mvClass + axis * 12, 11);
    let whole = 0;
    if (!size) whole = this.symbol(AT.mvClass0 + axis * 3, 2);
    else {
      for (let bit = 0; bit < size; bit += 1) whole |= this.symbol(AT.mvBit + (axis * 10 + bit) * 3, 2) << bit;
      whole += 2 << (size - 1);
    }
    const value = (whole + 1) * 8;
    return sign ? -value : value;
  }

  private copyBlock(at: number, wide: number, tall: number): void {
    const { s, h, frame } = this;
    const [y, x] = [this.motion[at * 2] >> 3, this.motion[at * 2 + 1] >> 3];
    for (let plane = 0; plane < (this.hasChroma ? 3 : 1); plane += 1) {
      const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
      const data = frame.planes[plane];
      const stride = frame.strides[plane];
      const toX = (this.column >> subX) * 4;
      const toY = (this.row >> subY) * 4;
      // Chroma may come from between two samples.
      const right = subX && x & 1 ? 1 : 0;
      const down = subY && y & 1 ? stride : 0;
      const w = Math.min(Math.max(4, (wide * 4) >> subX), ((h.columns * 4) >> subX) - toX);
      const t = Math.min(Math.max(4, (tall * 4) >> subY), ((h.rows * 4) >> subY) - toY);
      const fromX = toX + (x >> subX);
      const fromY = toY + (y >> subY);
      if (fromX < 0 || fromY < 0) throw damaged();
      for (let line = 0; line < t; line += 1) {
        const from = (fromY + line) * stride + fromX;
        const to = (toY + line) * stride + toX;
        if (!right && !down) data.copyWithin(to, from, from + w);
        else if (right && down) for (let index = 0; index < w; index += 1) data[to + index] = (data[from + index] + data[from + index + 1] + data[from + index + stride] + data[from + index + stride + 1] + 2) >> 2;
        else for (let index = 0; index < w; index += 1) data[to + index] = (data[from + index] + data[from + index + right + down] + 1) >> 1;
      }
    }
  }

  // ---- what is left after prediction ------------------------------------------------

  private residual(wide: number, tall: number): void {
    const { s, row, column } = this;
    const [subX, subY] = [s.subX, s.subY];
    const chromaSize = this.lossless || !this.hasChroma ? 0 : TRANSFORMS[Math.max(2, Math.min(5, BLOCK_W[this.block] + 2 - subX)) + 7 * Math.max(2, Math.min(5, BLOCK_H[this.block] + 2 - subY))];
    for (let y = 0; y < tall; y += 16)
      for (let x = 0; x < wide; x += 16) {
        const w = Math.min(16, wide - x);
        const t = Math.min(16, tall - y);
        if (this.copy && !this.lossless) this.tree(column + x, row + y, w, t);
        else {
          const [stepX, stepY] = [1 << (TX_W[this.size] - 2), 1 << (TX_H[this.size] - 2)];
          for (let dy = 0; dy < t; dy += stepY) for (let dx = 0; dx < w; dx += stepX) this.unit(0, column + x + dx, row + y + dy, this.size, x + dx > 0, y + dy > 0);
        }
        if (!this.hasChroma) continue;
        const [stepX, stepY] = [1 << (TX_W[chromaSize] - 2), 1 << (TX_H[chromaSize] - 2)];
        const [chromaW, chromaT] = [Math.max(1, w >> subX), Math.max(1, t >> subY)];
        const [startX, startY] = [x >> subX, y >> subY];
        for (let plane = 1; plane < 3; plane += 1)
          for (let dy = 0; dy < chromaT; dy += stepY)
            for (let dx = 0; dx < chromaW; dx += stepX) this.unit(plane, (column >> subX) + startX + dx, (row >> subY) + startY + dy, chromaSize, startX + dx > 0, startY + dy > 0);
      }
  }

  private tree(x: number, y: number, w: number, t: number): void {
    if (x >= this.h.columns || y >= this.h.rows) return;
    const size = this.inner[y * this.frame.miStride + x];
    if (w <= 1 << (TX_W[size] - 2) && t <= 1 << (TX_H[size] - 2)) {
      this.unit(0, x, y, TRANSFORMS[33 - Math.clz32(w) + 7 * (33 - Math.clz32(t))], false, false);
      return;
    }
    const [halfW, halfT] = [w >= t ? w >> 1 : w, t >= w ? t >> 1 : t];
    for (let dy = 0; dy < t; dy += halfT) for (let dx = 0; dx < w; dx += halfW) this.tree(x + dx, y + dy, halfW, halfT);
  }

  /** One transform of a plane, `x` and `y` in 4 samples of that plane. */
  private unit(plane: number, x: number, y: number, size: number, innerX: boolean, innerY: boolean): void {
    const { s, h, frame } = this;
    const subX = plane ? s.subX : 0;
    const subY = plane ? s.subY : 0;
    const endX = h.columns >> subX;
    const endY = h.rows >> subY;
    if (x >= endX || y >= endY) return;
    const log2W = TX_W[size];
    const log2H = TX_H[size];
    const wide = 1 << (log2W - 2);
    const tall = 1 << (log2H - 2);
    const mask = s.large ? 31 : 15;
    const cellX = (((x << subX) & mask) >> subX) + 1;
    const cellY = (((y << subY) & mask) >> subY) + 1;
    const done = this.done[plane];
    const data = frame.planes[plane];
    const stride = frame.strides[plane];
    if (!this.copy) {
      if (this.paletteSize[plane ? 1 : 0]) {
        const map = this.maps[plane ? 1 : 0];
        const colors = this.colors[plane];
        const fromX = (x - (this.column >> subX)) * 4;
        const fromY = (y - (this.row >> subY)) * 4;
        for (let line = 0; line < tall * 4; line += 1) {
          const to = (y * 4 + line) * stride + x * 4;
          const from = (fromY + line) * 64 + fromX;
          for (let index = 0; index < wide * 4; index += 1) data[to + index] = colors[map[from + index]];
        }
      } else {
        const { around } = this;
        const fromLuma = plane > 0 && this.chromaMode === FROM_LUMA;
        around.left = innerX || (plane ? this.hasLeftChroma : this.hasLeft);
        around.above = innerY || (plane ? this.hasAboveChroma : this.hasAbove);
        around.aboveRight = done[(cellY - 1) * 35 + cellX + wide] === 1;
        around.belowLeft = done[(cellY + tall) * 35 + cellX - 1] === 1;
        around.lastX = endX * 4 - 1;
        around.lastY = endY * 4 - 1;
        around.turn = plane ? this.chromaTurn : this.turn;
        around.filter = plane ? -1 : this.filter;
        around.edges = s.filterEdges;
        around.smooth = this.smooth[plane ? 1 : 0];
        predict(data, stride, x * 4, y * 4, log2W, log2H, plane ? (fromLuma ? DC : this.chromaMode) : this.mode, s.depth, around);
        if (fromLuma)
          chromaFromLuma(frame.planes[0], frame.strides[0], data, stride, x * 4, y * 4, log2W, log2H, subX, subY, this.lumaEndX, this.lumaEndY, this.alpha[plane - 1], s.depth);
      }
      if (!plane) {
        this.lumaEndX = (x + wide) * 4;
        this.lumaEndY = (y + tall) * 4;
      }
    }
    if (!this.skip) this.coefficients(plane, x, y, size, wide, tall, endX, endY);
    for (let line = cellY; line < cellY + tall; line += 1) done.fill(1, line * 35 + cellX, line * 35 + cellX + wide);
    if (plane < 2) {
      const sizes = frame.sizes[plane];
      const right = Math.min(x + wide, endX);
      for (let line = y; line < Math.min(y + tall, endY); line += 1) sizes.fill(size, line * frame.miStride + x, line * frame.miStride + right);
    }
  }

  /** How each coefficient of this block is scaled: for every plane its average and the rest. */
  private setSteps(): void {
    const { h, s } = this;
    const change = h.segments?.[this.segment][0];
    let index = h.deltaQuantiser >= 0 ? this.current : h.quantiser;
    if (change !== undefined) index = Math.max(0, Math.min(255, index + change));
    if (index === this.stepsFor) return;
    this.stepsFor = index;
    const table = (s.depth - 8) >> 1;
    const clamp = (value: number) => Math.max(0, Math.min(255, value));
    h.deltas.forEach(([dc, ac], plane) => {
      this.steps[plane * 2] = DC_STEPS[table][clamp(index + dc)];
      this.steps[plane * 2 + 1] = AC_STEPS[table][clamp(index + ac)];
    });
  }

  private kindOf(plane: number, x: number, y: number, size: number, wide: number, tall: number): number {
    const { h } = this;
    const up = Math.max(TX_W[size], TX_H[size]);
    const square = Math.min(TX_W[size], TX_H[size]);
    // Which kinds there are to choose from: 0 is only one.
    let set = 0;
    if (up <= 5) {
      if (this.copy) set = h.reducedTransforms || up === 5 ? 3 : square === 4 ? 2 : 1;
      else set = up === 5 ? 0 : h.reducedTransforms || square === 4 ? 2 : 1;
    }
    if (plane) {
      if (this.lossless || up > 5) return 0;
      const kind = this.copy ? this.kinds[Math.max(this.row, y << this.s.subY) * this.frame.miStride + Math.max(this.column, x << this.s.subX)] : KIND_OF_MODE[this.chromaMode];
      if (!set) return 0;
      return (this.copy ? COPY_KINDS : INTRA_KINDS)[set - 1].includes(kind) ? kind : 0;
    }
    const change = h.segments?.[this.segment][0] ?? 0;
    let kind = 0;
    if (set && Math.max(0, Math.min(255, h.quantiser + change)) > 0) {
      if (this.copy) {
        const at = set === 1 ? AT.interTx1 + (square - 2) * 17 : set === 2 ? AT.interTx2 : AT.interTx3 + (square - 2) * 3;
        kind = COPY_KINDS[set - 1][this.symbol(at, [16, 12, 2][set - 1])];
      } else {
        const mode = this.filter >= 0 ? FILTER_MODE[this.filter] : this.mode;
        kind = set === 1 ? INTRA_KINDS[0][this.symbol(AT.intraTx1 + ((square - 2) * 13 + mode) * 8, 7)] : INTRA_KINDS[1][this.symbol(AT.intraTx2 + ((square - 2) * 13 + mode) * 6, 5)];
      }
    }
    if (h.copies && this.copy) this.setKinds(x, y, wide, tall, kind);
    return kind;
  }

  private setKinds(x: number, y: number, wide: number, tall: number, kind: number): void {
    const stride = this.frame.miStride;
    for (let line = y; line < Math.min(y + tall, this.h.rows); line += 1) this.kinds.fill(kind, line * stride + x, line * stride + x + wide);
  }

  private coefficients(plane: number, x: number, y: number, size: number, wide: number, tall: number, endX: number, endY: number): void {
    const { s, levels, work, h } = this;
    const above = this.aboveLevels[plane];
    const left = this.leftLevels[plane];
    const lineY = y & ((plane && s.subY ? 16 : 32) - 1);
    const log2W = TX_W[size];
    const log2H = TX_H[size];
    const type = plane ? 1 : 0;
    const sizeContext = (Math.min(log2W, log2H) + Math.max(log2W, log2H) - 3) >> 1;

    // What the neighbours have: the lower six bits are how much, the others the sign of the average.
    let top = 0;
    let side = 0;
    let anyTop = 0;
    let anySide = 0;
    let signs = 0;
    for (let index = 0; index < wide; index += 1) {
      const value = above[x + index];
      if ((value & 63) > top) top = value & 63;
      anyTop |= value;
      signs += value >> 6 === 2 ? 1 : value >> 6 === 1 ? -1 : 0;
    }
    for (let index = 0; index < tall; index += 1) {
      const value = left[lineY + index];
      if ((value & 63) > side) side = value & 63;
      anySide |= value;
      signs += value >> 6 === 2 ? 1 : value >> 6 === 1 ? -1 : 0;
    }
    let context: number;
    if (plane) {
      const more = Math.max(0, BLOCK_W[this.block] - s.subX) + Math.max(0, BLOCK_H[this.block] - s.subY) > log2W + log2H - 4;
      context = 7 + (anyTop ? 1 : 0) + (anySide ? 1 : 0) + (more ? 3 : 0);
    } else if (BLOCK_W[this.block] + 2 === log2W && BLOCK_H[this.block] + 2 === log2H) context = 0;
    else if (!top && !side) context = 1;
    else if (!top || !side) context = Math.max(top, side) > 3 ? 3 : 2;
    else context = Math.max(top, side) <= 3 ? 4 : Math.min(top, side) <= 3 ? 5 : 6;

    let sum = 0;
    let sign = 0;
    if (this.symbol(AT.allZero + (sizeContext * 13 + context) * 3, 2)) {
      if (!plane && this.copy) this.setKinds(x, y, wide, tall, 0);
    } else {
      const kind = this.kindOf(plane, x, y, size, wide, tall);
      const scan = scanOf(size, kind);
      const cls = CLASS[kind];

      // How many there are.
      const many = Math.min(log2W, 5) + Math.min(log2H, 5) - 4;
      const line = type * 2 + (cls ? 1 : 0);
      let point: number;
      if (many === 0) point = this.symbol(AT.eob16 + line * 6, 5);
      else if (many === 1) point = this.symbol(AT.eob32 + line * 7, 6);
      else if (many === 2) point = this.symbol(AT.eob64 + line * 8, 7);
      else if (many === 3) point = this.symbol(AT.eob128 + line * 9, 8);
      else if (many === 4) point = this.symbol(AT.eob256 + line * 10, 9);
      else if (many === 5) point = this.symbol(AT.eob512 + type * 11, 10);
      else point = this.symbol(AT.eob1024 + type * 12, 11);
      let end = point < 1 ? 1 : (1 << (point - 1)) + 1;
      if (point >= 2) {
        if (this.symbol(AT.eobExtra + ((sizeContext * 2 + type) * 9 + point - 2) * 3, 2)) end += 1 << (point - 2);
        end += point > 2 ? this.bits(point - 2) : 0;
      }

      // How large they are, from the last to the first. A level has its first three values in the bits above seven.
      const line2 = scan.width + 4;
      const { level: places, base, range } = scan;
      const baseAt = AT.base + (sizeContext * 2 + type) * 42 * 5;
      const rangeAt = AT.range + (Math.min(3, sizeContext) * 2 + type) * 21 * 5;
      const total = 1 << (many + 4);
      for (let index = end - 1; index >= 0; index -= 1) {
        const at = places[index];
        let level: number;
        if (index === end - 1) {
          const near = !index ? 0 : index <= total >> 3 ? 1 : index <= total >> 2 ? 2 : 3;
          level = this.symbol(AT.baseEob + ((sizeContext * 2 + type) * 4 + near) * 4, 3) + 1;
        } else {
          let seen = levels[at + 1] + levels[at + line2];
          if (cls === 0) seen += levels[at + line2 + 1] + levels[at + 2] + levels[at + 2 * line2];
          else if (cls === 1) seen += levels[at + 2] + levels[at + 3] + levels[at + 4];
          else seen += levels[at + 2 * line2] + levels[at + 3 * line2] + levels[at + 4 * line2];
          const near = !index && !cls ? 0 : Math.min(4, ((seen >> 7) + 1) >> 1) + base[index];
          level = this.symbol(baseAt + near * 5, 4);
        }
        if (level > 2) {
          const seen = (levels[at + 1] & 127) + (levels[at + line2] & 127) + (levels[at + (cls === 0 ? line2 + 1 : cls === 1 ? 2 : 2 * line2)] & 127);
          const table = rangeAt + (Math.min(6, (seen + 1) >> 1) + range[index]) * 5;
          for (let round = 0; round < 4; round += 1) {
            const more = this.symbol(table, 4);
            level += more;
            if (more < 3) break;
          }
        }
        levels[at] = level > 3 ? 384 + level : level * 129;
      }

      // Their signs, and what is beyond.
      this.setSteps();
      const down = DEQUANT_SHIFT[size];
      const dc = this.steps[plane * 2];
      const ac = this.steps[plane * 2 + 1];
      const most = 2 ** (7 + s.depth);
      const matrix = h.matrices && kind < IDENTITIES && !this.lossless && h.matrices[plane] < 15 ? this.weights!(h.matrices[plane], type, scan.width, 1 << Math.min(5, log2H)) : undefined;
      const { place } = scan;
      let rows = 0;
      let columns = 0;
      for (let index = 0; index < end; index += 1) {
        const at = places[index];
        let level = levels[at] & 127;
        if (!level) continue;
        levels[at] = 0;
        let minus: number;
        if (!index) {
          minus = this.symbol(AT.dcSign + (type * 3 + (signs < 0 ? 1 : signs > 0 ? 2 : 0)) * 3, 2);
          sign = minus ? 1 : 2;
        } else minus = this.chance(16384);
        if (level > 14) {
          let length = 1;
          while (!this.chance(16384)) if ((length += 1) > 32) throw damaged();
          let more = 1;
          for (let bit = 1; bit < length; bit += 1) more = more * 2 + this.chance(16384);
          level = (more + 14) % 0x100000;
        }
        sum += level;
        const cell = place[index];
        const row = cell >> 5;
        const column = cell & 31;
        let step = index ? ac : dc;
        if (matrix) step = (step * matrix[row * scan.width + column] + 16) >> 5;
        let value = ((level * step) % 0x1000000) >> down;
        if (minus) value = value > most ? -most : -value;
        else if (value >= most) value = most - 1;
        if (row >= rows) rows = row + 1;
        if (column >= columns) columns = column + 1;
        work[column * 32 + row] = value;
      }
      if (rows) this.reconstruct(plane, x * 4, y * 4, size, kind, rows, columns);
      sum = Math.min(63, sum);
    }
    const value = sum | (sign << 6);
    // Beyond the picture there is nothing.
    const right = Math.min(x + wide, endX);
    above.fill(value, x, right);
    if (right < x + wide) above.fill(0, right, x + wide);
    const lowest = Math.min(tall, endY - y);
    left.fill(value, lineY, lineY + lowest);
    if (lowest < tall) left.fill(0, lineY + lowest, lineY + tall);
  }

  private reconstruct(plane: number, x: number, y: number, size: number, kind: number, rows: number, columns: number): void {
    const { work, turned, s } = this;
    const log2W = TX_W[size];
    const log2H = TX_H[size];
    const w = 1 << log2W;
    const t = 1 << log2H;
    const data = this.frame.planes[plane];
    const stride = this.frame.strides[plane];
    const most = (1 << s.depth) - 1;
    const shift = this.lossless ? 0 : TX_SHIFT[size];
    const room = Math.max(s.depth + 6, 16);
    const oblong = Math.abs(log2W - log2H) === 1;
    const scale = (value: number) => Math.floor((value * 2896 + 2048) / 4096);
    const start = y * stride + x;

    if (rows === 1 && columns === 1 && !kind && !this.lossless) {
      // Only an average.
      let value = work[0];
      work[0] = 0;
      if (oblong) value = scale(value);
      value = (scale(value) + ((1 << shift) >> 1)) >> shift;
      const limit = 2 ** (room - 1);
      value = (scale(Math.max(-limit, Math.min(limit - 1, value))) + 8) >> 4;
      for (let line = 0, at = start; line < t; line += 1, at += stride)
        for (let index = at; index < at + w; index += 1) {
          const sum = data[index] + value;
          data[index] = sum < 0 ? 0 : sum > most ? most : sum;
        }
      return;
    }

    if (oblong) for (let place = 0; place < columns; place += 1) for (let at = place * 32; at < place * 32 + rows; at += 1) work[at] = scale(work[at]);
    const deep = s.depth === 12;
    transform(this.lossless ? HADAMARD : ROW_KIND[kind], log2W, work, 32, rows, columns, s.depth + 8, deep, 2);
    const limit = 2 ** (room - 1);
    const half = (1 << shift) >> 1;
    for (let row = 0; row < rows; row += 1)
      for (let column = 0, from = row, to = row * 64; column < w; column += 1, from += 32, to += 1) {
        const value = (work[from] + half) >> shift;
        turned[to] = value < -limit ? -limit : value >= limit ? limit - 1 : value;
      }
    for (let row = rows; row < t; row += 1) turned.fill(0, row * 64, row * 64 + w);
    work.fill(0, 0, w * 32);
    transform(this.lossless ? HADAMARD : COLUMN_KIND[kind], log2H, turned, 64, w, rows, room, deep, 0);
    const flipped = MIRRORED[kind];
    for (let row = 0; row < t; row += 1) {
      const from = row * 64;
      const to = start + (UPSIDE_DOWN[kind] ? t - 1 - row : row) * stride;
      for (let column = 0; column < w; column += 1) {
        const at = to + (flipped ? w - 1 - column : column);
        const value = data[at] + (this.lossless ? turned[from + column] : (turned[from + column] + 8) >> 4);
        data[at] = value < 0 ? 0 : value > most ? most : value;
      }
    }
  }

  // ---- restoration ------------------------------------------------------------------

  private readUnits(r: number, c: number, step: number): void {
    const { h, s } = this;
    for (let plane = 0; plane < this.count; plane += 1) {
      const kind = h.restoration[plane];
      if (!kind) continue;
      const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
      const size = h.restorationSizes[plane];
      const [across, down] = unitsOf(h, s, plane);
      const tall = 4 >> subY;
      const wide = (4 >> subX) * h.denominator;
      const line = size * 8;
      const firstRow = Math.floor((r * tall + size - 1) / size);
      const lastRow = Math.min(down, Math.floor(((r + step) * tall + size - 1) / size));
      const firstColumn = Math.floor((c * wide + line - 1) / line);
      const lastColumn = Math.min(across, Math.floor(((c + step) * wide + line - 1) / line));
      for (let row = firstRow; row < lastRow; row += 1)
        for (let column = firstColumn; column < lastColumn; column += 1) this.readUnit(plane, kind, this.frame.units[plane][row * across + column]);
    }
  }

  private readUnit(plane: number, kind: number, unit: Unit): void {
    if (kind === 1) unit.kind = this.symbol(AT.wiener, 2);
    else if (kind === 2) unit.kind = this.symbol(AT.sgrproj, 2) * 2;
    else unit.kind = this.symbol(AT.restoration, 3);
    if (unit.kind === 1)
      for (const pass of [0, 1]) {
        const last = this.lastWiener[plane * 2 + pass];
        const values = [0, 0, 0];
        for (let index = plane ? 1 : 0; index < 3; index += 1) {
          const least = [-5, -23, -17][index];
          values[index] = this.near(least, [10, 8, 46][index] + 1, index + 1, last[index]);
          last[index] = values[index];
        }
        unit.values.push(...values);
      }
    else if (unit.kind === 2) {
      unit.set = this.bits(4);
      const last = this.lastGuided[plane];
      for (const pass of [0, 1]) {
        const [least, most] = [
          [-96, 31],
          [-32, 95],
        ][pass];
        let value = 0;
        if (pass ? unit.set < 14 : unit.set < 10 || unit.set > 13) value = this.near(least, most + 1, 4, last[pass]);
        else if (pass) value = Math.max(least, Math.min(most, 128 - last[0]));
        last[pass] = value;
        unit.values.push(value);
      }
    }
  }

  /** A number from `low` to below `high`, near the last one. */
  private near(low: number, high: number, k: number, last: number): number {
    const count = high - low;
    const from = last - low;
    let value: number;
    for (let round = 0, base = 0; ; round += 1) {
      const size = round ? k + round - 1 : k;
      const step = 1 << size;
      if (count <= base + 3 * step) {
        value = this.below(count - base) + base;
        break;
      }
      if (!this.bits(1)) {
        value = this.bits(size) + base;
        break;
      }
      base += step;
    }
    const around = (middle: number) => (value > 2 * middle ? value : value & 1 ? middle - ((value + 1) >> 1) : middle + (value >> 1));
    return low + (from * 2 <= count ? around(from) : count - 1 - around(count - 1 - from));
  }
}

// ---- the stream ---------------------------------------------------------------------

/** Decode the picture of a stream. `room` throws when a picture is too large. */
export async function decodeAv1(data: Uint8Array, room: (width: number, height: number) => void, pause?: Pause): Promise<Frame> {
  let sequence: Sequence | undefined;
  let tiles: Tiles | undefined;
  let next = 0;
  let count = 0;
  let done = false;
  for (let at = 0; at < data.length; ) {
    const head = data[at];
    if (head & 0x80) throw damaged();
    const type = (head >> 3) & 15;
    let from = at + 1;
    let layer = 0;
    if (head & 4) layer = data[from++];
    let size = data.length - from;
    if (head & 2) {
      size = 0;
      for (let index = 0; ; index += 1) {
        const byte = data[from++];
        if (byte === undefined || index > 7) throw damaged();
        size += (byte & 127) * 2 ** (7 * index);
        if (byte < 128) break;
      }
    }
    if (from + size > data.length) throw damaged();
    const body = data.subarray(from, from + size);
    at = from + size;
    const temporal = layer >> 5;
    const spatial = (layer >> 3) & 3;
    if (type !== 1 && type !== 2 && head & 4 && sequence?.layers && !((sequence.layers >> temporal) & 1 && (sequence.layers >> (spatial + 8)) & 1)) continue;
    if (type === 1) sequence ??= readSequence(body);
    let group: Bits | undefined;
    // A second frame would improve on the first, with tools for moving pictures.
    if ((type === 3 || type === 6) && done) throw unsupported();
    if ((type === 3 || type === 6) && !tiles) {
      if (!sequence) throw damaged();
      // A picture in layers gets better with each; the last needs more than still pictures.
      if (sequence.layers >> 9) throw unsupported();
      const bits = new Bits(body);
      const header = readHeader(bits, sequence, temporal, spatial, room);
      const weights = header.matrices && (await import('./av1-extra.js')).weights;
      tiles = new Tiles(sequence, header, weights);
      count = (header.tileColumns.length - 1) * (header.tileRows.length - 1);
      if (type === 6) {
        bits.align();
        group = bits;
      }
    } else if (type === 4) group = new Bits(body);
    if (!group || !tiles || done) continue;
    const { header } = tiles.frame;
    let last = count - 1;
    if (count > 1 && group.flag()) {
      if (group.read(header.tileBits) !== next) throw damaged();
      last = group.read(header.tileBits);
    }
    group.align();
    let start = group.at >> 3;
    if (last < next || last >= count) throw damaged();
    for (; next <= last; next += 1) {
      let length = body.length - start;
      if (next < last) {
        length = 1;
        for (let index = 0; index < header.tileSizeBytes; index += 1) length += (body[start + index] ?? 0) * 2 ** (8 * index);
        start += header.tileSizeBytes;
      }
      if (length <= 0 || start + length > body.length) throw damaged();
      await tiles.tile(next, body.subarray(start, start + length), pause);
      start += length;
    }
    done = next === count;
  }
  if (!done || !tiles) throw damaged();
  const { frame } = tiles;
  await (await import('./av1-filters.js')).finish(frame, pause);
  if (frame.header.grain) (await import('./av1-extra.js')).addGrain(frame, frame.header.grain);
  return frame;
}
