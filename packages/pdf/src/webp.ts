/**
 * WebP pictures, read here so that they come out the same in every browser and in Node: VP8 (RFC 6386) for photos, VP8L
 * (RFC 9649) for drawings, and the opacity that goes with either. Of a moving picture, the first frame is read.
 */

import { fromBase64, ImageError, type Pause, type Raster } from './image.js';

const damaged = () => new ImageError('damaged');

// ---- lossless -----------------------------------------------------------------------

/** Bits of a lossless picture, lowest first. */
class Bits {
  private at = 0;
  private held = 0;
  private count = 0;
  constructor(private readonly bytes: Uint8Array) {}
  /** The next 24 bits or fewer, without taking them. */
  peek(): number {
    while (this.count <= 24) {
      this.held |= (this.bytes[this.at++] ?? 0) << this.count;
      this.count += 8;
    }
    return this.held;
  }
  skip(bits: number): void {
    this.held >>>= bits;
    this.count -= bits;
    // Bits beyond the end are zeros; a few are normal, more mean that the file was cut short.
    if (this.at > this.bytes.length + 8) throw damaged();
  }
  read(bits: number): number {
    if (!bits) return 0;
    const value = this.peek() & ((1 << bits) - 1);
    this.skip(bits);
    return value;
  }
}

const QUICK = 8;

/** A Huffman code: a table for codes of up to 8 bits, and the longer ones by their order. */
class Code {
  private readonly quick = new Int32Array(1 << QUICK).fill(-1);
  private readonly many = new Uint16Array(16);
  private readonly sorted: number[] = [];
  private readonly only?: number;
  constructor(lengths: ArrayLike<number>) {
    const used: number[] = [];
    for (let symbol = 0; symbol < lengths.length; symbol += 1) if (lengths[symbol]) used.push(symbol);
    if (!used.length) throw damaged();
    if (used.length === 1) {
      this.only = used[0];
      return;
    }
    used.sort((a, b) => lengths[a] - lengths[b] || a - b);
    this.sorted = used;
    let code = 0;
    let last = 0;
    for (const symbol of used) {
      const length = lengths[symbol];
      this.many[length] += 1;
      code <<= length - last;
      last = length;
      if (length <= QUICK) {
        let turned = 0;
        for (let bit = 0; bit < length; bit += 1) turned |= ((code >> bit) & 1) << (length - 1 - bit);
        for (let at = turned; at < 1 << QUICK; at += 1 << length) this.quick[at] = (symbol << 4) | length;
      }
      code += 1;
    }
    if (code !== 1 << last) throw damaged();
  }
  read(bits: Bits): number {
    if (this.only !== undefined) return this.only;
    const held = bits.peek();
    const quick = this.quick[held & ((1 << QUICK) - 1)];
    if (quick >= 0) {
      bits.skip(quick & 15);
      return quick >> 4;
    }
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length < 16; length += 1) {
      code |= (held >>> (length - 1)) & 1;
      const many = this.many[length];
      if (code - first < many) {
        bits.skip(length);
        return this.sorted[index + code - first];
      }
      index += many;
      first = (first + many) << 1;
      code <<= 1;
    }
    throw damaged();
  }
}

const LENGTH_ORDER = [17, 18, 0, 1, 2, 3, 4, 5, 16, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

function readCode(bits: Bits, size: number): Code {
  const lengths = new Uint8Array(size);
  if (bits.read(1)) {
    const two = bits.read(1);
    const first = bits.read(bits.read(1) ? 8 : 1);
    if (first < size) lengths[first] = 1;
    if (two) {
      const second = bits.read(8);
      if (second < size) lengths[second] = 1;
    }
    return new Code(lengths);
  }
  const own = new Uint8Array(19);
  for (let index = 0, count = bits.read(4) + 4; index < count; index += 1) own[LENGTH_ORDER[index]] = bits.read(3);
  const code = new Code(own);
  let left = bits.read(1) ? 2 + bits.read(2 + 2 * bits.read(3)) : size;
  if (left > size) throw damaged();
  let before = 8;
  for (let symbol = 0; symbol < size && left > 0; left -= 1) {
    const length = code.read(bits);
    if (length < 16) {
      lengths[symbol++] = length;
      if (length) before = length;
      continue;
    }
    const run = length === 16 ? 3 + bits.read(2) : length === 17 ? 3 + bits.read(3) : 11 + bits.read(7);
    if (symbol + run > size) throw damaged();
    lengths.fill(length === 16 ? before : 0, symbol, symbol + run);
    symbol += run;
  }
  return new Code(lengths);
}

const NEAR = fromBase64('GAcXGSgGJykWGiYqOAU3ORUbNjolK0gER0kUHDU7RkokLFhFSzQ8A1dZEx1WWiMtRExVWzM9aAJnaRIeZmoiLlRcQ01lazI+eAF3eVNdER9kbEJOdnohL3V7MT9jbVJeAHR8QU8QIGJuMHN9UV9Acn5hb1Bxf2Bw');
/** How many blocks of 2^bits it takes. */
const blocks = (size: number, bits: number) => (size + (1 << bits) - 1) >> bits;

/** Pixels as numbers, opacity first, before any transform is undone. */
function readPixels(bits: Bits, width: number, height: number, main: boolean): Int32Array {
  const cacheBits = bits.read(1) ? bits.read(4) : 0;
  if (cacheBits > 11) throw damaged();
  const cache = new Int32Array(cacheBits ? 1 << cacheBits : 0);
  let groupBits = 0;
  let groupOf: Int32Array | undefined;
  let groups = 1;
  if (main && bits.read(1)) {
    groupBits = bits.read(3) + 2;
    groupOf = readPixels(bits, blocks(width, groupBits), blocks(height, groupBits), false).map((pixel) => (pixel >>> 8) & 0xffff);
    groups = groupOf.reduce((most, group) => Math.max(most, group + 1), 1);
  }
  const codes: Code[][] = [];
  for (let group = 0; group < groups; group += 1) codes.push([280 + cache.length, 256, 256, 256, 40].map((size) => readCode(bits, size)));

  const out = new Int32Array(width * height);
  const across = blocks(width, groupBits);
  const prefixed = (symbol: number) => {
    if (symbol < 4) return symbol + 1;
    const extra = (symbol - 2) >> 1;
    return ((2 + (symbol & 1)) << extra) + bits.read(extra) + 1;
  };
  /** The colours up to here are in the cache. */
  let cached = 0;
  const remember = (until: number) => {
    if (cacheBits) for (; cached < until; cached += 1) cache[Math.imul(out[cached], 0x1e35a7bd) >>> (32 - cacheBits)] = out[cached];
  };
  for (let at = 0; at < out.length; ) {
    const [green, red, blue, alpha, far] = groupOf ? codes[groupOf[(Math.floor(at / width) >> groupBits) * across + ((at % width) >> groupBits)]] : codes[0];
    const symbol = green.read(bits);
    if (symbol < 256) {
      const r = red.read(bits);
      const b = blue.read(bits);
      out[at++] = (alpha.read(bits) << 24) | (r << 16) | (symbol << 8) | b;
    } else if (symbol < 280) {
      const length = prefixed(symbol - 256);
      const code = prefixed(far.read(bits));
      const near = NEAR[code - 1];
      const distance = code > 120 ? code - 120 : Math.max(1, (near >> 4) * width + 8 - (near & 15));
      if (distance > at || at + length > out.length) throw damaged();
      for (const end = at + length; at < end; at += 1) out[at] = out[at - distance];
    } else {
      remember(at);
      out[at++] = cache[symbol - 280];
    }
  }
  return out;
}

const average = (a: number, b: number) => (((a ^ b) & 0xfefefefe) >>> 1) + (a & b);
/** Add the four parts, each on its own. */
const plus = (a: number, b: number) => (((a & 0xff00ff00) + (b & 0xff00ff00)) & 0xff00ff00) | (((a & 0x00ff00ff) + (b & 0x00ff00ff)) & 0x00ff00ff);
const SHIFTS = [24, 16, 8, 0];
const clip = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : value);

function guess(mode: number, left: number, top: number, topLeft: number, topRight: number): number {
  switch (mode) {
    case 1: return left;
    case 2: return top;
    case 3: return topRight;
    case 4: return topLeft;
    case 5: return average(average(left, topRight), top);
    case 6: return average(left, topLeft);
    case 7: return average(left, top);
    case 8: return average(topLeft, top);
    case 9: return average(top, topRight);
    case 10: return average(average(left, topLeft), average(top, topRight));
    case 11: {
      let nearer = 0;
      for (const shift of SHIFTS) nearer += Math.abs(((left >>> shift) & 255) - ((topLeft >>> shift) & 255)) - Math.abs(((top >>> shift) & 255) - ((topLeft >>> shift) & 255));
      return nearer <= 0 ? top : left;
    }
    case 12: {
      let out = 0;
      for (const shift of SHIFTS) out |= clip(((left >>> shift) & 255) + ((top >>> shift) & 255) - ((topLeft >>> shift) & 255)) << shift;
      return out;
    }
    case 13: {
      const middle = average(left, top);
      let out = 0;
      for (const shift of SHIFTS) {
        const value = (middle >>> shift) & 255;
        out |= clip(value + Math.trunc((value - ((topLeft >>> shift) & 255)) / 2)) << shift;
      }
      return out;
    }
    default: return 0xff000000 | 0;
  }
}

const signed = (value: number) => (value << 24) >> 24;

/** The picture of a VP8L stream, after its header. */
function lossless(bits: Bits, width: number, height: number): Int32Array {
  const undo: Array<(pixels: Int32Array) => Int32Array> = [];
  const seen = new Set<number>();
  let wide = width;
  while (bits.read(1)) {
    const kind = bits.read(2);
    if (seen.has(kind)) throw damaged();
    seen.add(kind);
    const across = wide;
    if (kind === 2) {
      undo.push((pixels) => pixels.map((pixel) => plus(pixel, ((pixel >>> 8) & 255) * 0x10001)));
    } else if (kind === 3) {
      const size = bits.read(8) + 1;
      const table = readPixels(bits, size, 1, false);
      for (let index = 1; index < size; index += 1) table[index] = plus(table[index], table[index - 1]);
      const packed = size <= 2 ? 3 : size <= 4 ? 2 : size <= 16 ? 1 : 0;
      wide = blocks(across, packed);
      const from = wide;
      undo.push((pixels) => {
        const out = new Int32Array(across * height);
        const each = 8 >> packed;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < across; x += 1) {
            out[y * across + x] = table[(((pixels[y * from + (x >> packed)] >>> 8) & 255) >> ((x & ((1 << packed) - 1)) * each)) & ((1 << each) - 1)] ?? 0;
          }
        }
        return out;
      });
    } else {
      const size = bits.read(3) + 2;
      const row = blocks(across, size);
      const data = readPixels(bits, row, blocks(height, size), false);
      undo.push((pixels) => {
        for (let y = 0, at = 0; y < height; y += 1) {
          for (let x = 0; x < across; x += 1, at += 1) {
            const how = data[(y >> size) * row + (x >> size)];
            const pixel = pixels[at];
            if (kind === 0) {
              const first = !y && !x ? 0xff000000 | 0 : !y ? pixels[at - 1] : !x ? pixels[at - across] : undefined;
              pixels[at] = plus(pixel, first ?? guess((how >>> 8) & 15, pixels[at - 1], pixels[at - across], pixels[at - across - 1], pixels[at - across + 1]));
            } else {
              const green = signed(pixel >>> 8);
              const red = (pixel >>> 16) + ((signed(how) * green) >> 5);
              const blue = pixel + ((signed(how >>> 8) * green) >> 5) + ((signed(how >>> 16) * signed(red)) >> 5);
              pixels[at] = (pixel & 0xff00ff00) | ((red & 255) << 16) | (blue & 255);
            }
          }
        }
        return pixels;
      });
    }
  }
  return undo.reduceRight((pixels, step) => step(pixels), readPixels(bits, wide, height, true));
}

// ---- lossy --------------------------------------------------------------------------

/** [4 kinds of block][8 bands][3 neighbourhoods][11 questions]: how likely the answer is no. */
const LIKELY = fromBase64('gICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA/Yj+/+TbgICAgIC9gfL/49X/24CAgGp+4/zW0f//gICAAWL4/+zi//+AgIC1he7+3er/moCAgE6GyvfGtP/bgICAAbn5//P/gICAgIC4lvf/7OCAgICAgE1u2P/s5oCAgICAAWX7//H/gICAgICqi/H87NH//4CAgCV0xPPk////gICAAcz+//X/gICAgIDPoPr/7oCAgICAgGZn5//Tq4CAgICAAZj8//D/gICAgICxh/P/6uGAgICAgFCB0//C4ICAgICAAQH/gICAgICAgID2Af+AgICAgICAgP+AgICAgICAgICAxiPt38G7oqCRmz6DLcbdrLDcnfzdAUQvktCVp92i/9+AAZXx/93g//+AgIC4jer93tz/x4CAgFFjtfKwvvnK//+AAYHo/dbF8sT//4BjedL6ycb/yoCAgBdbo/Kqu/fS//+AAcj2/+r/gICAgIBtsvH/5/X//4CAgCyCyf3NwP//gICAAYTv+9vR/6WAgIBeiOH72r7//4CAgBZkrvW6of/HgICAAbb5/+jrgICAgIB8j/H/4+qAgICAgCNNtfvB0//NgICAAZ33/+zn//+AgIB5jev/4eP//4CAgC1jvPvD2f/ggICAAQH7/9X/gICAgIDLAfj//4CAgICAgIkBsf/g/4CAgICA/Qn4+8/Q/8CAgICvDeDzwbn5xv//gEkRq92hs+yn/+qAAV/3/dS3//+AgIDvWvT609H//4CAgJtNw/i8w///gICAARjv+9rb/82AgIDJM9v/xLqAgICAgEUuvu/J2v/kgICAAb/7//+AgICAgIDfpfn/1f+AgICAgI18+P//gICAgICAARD4//+AgICAgIC+JOb/7P+AgICAgJUB/4CAgICAgICAAeL/gICAgICAgID3wP+AgICAgICAgPCA/4CAgICAgICAAYb8//+AgICAgIDVPvr//4CAgICAgDdd/4CAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAyhjV67q/3KDwr/9+Jrboqbjkrv+7gD0uituXsvCq/9iAAXDm+se/95///4CmbeT809f/roCAgCdNouistPWy//+AATTc9sbH+dz//4B8Sr/zt8H63f//gBhHgtuaqvO2//+AAbbh+dvw/+CAgICVluL82M3/q4CAgBxsqvK3wv7f//+AAVHm/MzL/8CAgIB7ZtH3vMT/6YCAgBRfmfOkrf/LgICAAd74/9jVgICAgICor/b8683//4CAgC901//T1P//gICAAXns/dTW//+AgICNVNX8ycr/24CAgCpQoPCiuf/NgICAAQH/gICAgICAgID0Af+AgICAgICAgO4B/4CAgICAgICA');
const LIKELY_NEW = fromBase64('////////////////////////////////////////////sPb////////////f8fz///////////n9/f////////////T8///////////q/v7///////////3///////////////b+///////////v/f7///////////7//v////////////j+///////////7//7///////////////////////////3+///////////7/v7///////////7//v////////////79//7////////6//7//v////////7/////////////////////////////////////////////////////////2f/////////////h/PH9///+/////+r68fr9//3+//////7////////////f/v7//////////+79/v7///////////j+///////////5/v////////////////////////////3////////////3/v////////////////////////////3+///////////8//////////////////////////////7+///////////9//////////////////////////////79///////////6//////////////7/////////////////////////////////////////////////////////uvv6///////////q+/T+//////////v78/3+//7///////3+///////////s/f7///////////v9/f7+//////////7+///////////+/v7///////////////////////////7////////////+/v////////////7////////////////////////////+////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////+P/////////////6/vz+//////////j++f3///////////39///////////2/f3///////////z++/7+//////////78///////////4/v3///////////3//v7///////////v+///////////1+/7///////////39/v////////////v9///////////8/f7////////////+//////////////z////////////5//7//////////////v/////////////9///////////6///////////////////////////////////////////+////////////////////////////');
/** [mode above][mode to the left][9 questions]. */
const MODES = fromBase64('53gwWXNxeJhwmLNAfqp2LkZfr0WPUFVSSJtnODoKq9q9EQ2YchoRoyzDFQqteRhQwxo+LEBVkEcKJqvVkCIaqi43E4igIc5HPxQIcnLQDAniUSgLYLZUHRAkhrdZiWJlaqWUSLtkgp1vIEtQQmanY0o+KOqAKTUJsvGNGghrSisakkmmMRedQSZpoDM0H3OAaE8MG9n/VxEHV0RHLHIzD7oXLykObra3FRHCQi0ZZsW9FxIWWFiTliouLcTNK2G3dVUmI7M9JzXIVxoVK+irOCIzaHJmHV1NJxxVqzqlWmJAIhZ0zhciK6ZJazYgGjMBUSsfRBlqFkCrJOFyIhMVZoS8EEx8PhJOX1U5MjAzwWUjn9dvWS5vPJQfrNvkFRJvcHFNVbP/JnhyKCoBxPXRChltWCsdjKbVJSuaPT8em0MtRAHRZFAIK5oBMxpHjk5OEP+AIsWrKSgFZtO3BAHdMzIRqNHAFxlSih8kqxumJizlQ1c6qVJzGjuzPztatDumXUmaKCgVdI/RIievLw8QtyLfMS23LhEhtwZiDyC3OS4WGIABNhElQSBJcxyAF4DNKAMJczPAEgbfVyUJcztNQBUvaDcs2gk2NYLiQFpGzSgpFxo5NjlwuAUpJqbVHiIahZh0CiCGJxM13RpyIEn/HwlB6gIPAXZJSyAMM8D/oCszWB8jQ2ZVN7pVOBUXbzvNLSXANyZGfElmASJifWIqWGhVda9SX1Q1WYBkcWUtS097LzOAUasBOREFR2Y5NSkxJiENeTlJGgFVKQpDik1uWi9ycxUCCmb/phcGZR0QClWAZcQaORIKZmbVIhQrdRQPJKOARAEaZj1HJSI1H/PARTxHJkl3HN4lRC2AIgEvC/WrPhETRpJVNz5GJSslmmSjVaABPwlciBxAIMlVSw8JCUD/uHcQVgYcBUD/GfgBOAgRhIn/N3SAOg8UUoc5GnkopDIfiZqFGSPaM2csg4N7HwaeVihAh5TgLbeAFhoRg/CaDgHRLRAVW0DeBwHFOBUnmzyKF2bVUwwNNsD/RC8cVRpVVYCAIJKrEgsHP5CrBAT2IxsKkq6rDBqAvlAjY7RQfjYtVX4vV7AzKRQgZUuAi3aSdIBVOCkPsOxVJQk+Rx4Rd3b/ERKKZSY8ijdGKxqOkiQTHqv/YRsUii09PtsBUbxAICkUdZeOFBWjcBMMPcOAMAQY');
const DC_STEPS = fromBase64('BAUGBwgJCgoLDA0ODxARERITFBQVFRYWFxcYGRkaGxwdHh8gISIjJCUlJicoKSorLC0uLi8wMTIzNDU2Nzg5Ojs8PT4/QEFCQ0RFRkdISUpLTExNTk9QUVJTVFVWV1hZW11fYGJkZWZoamxucHJ0dnp8foCChIaIioyPkZSXmp0=');
const AC_STEPS = fromBase64('BAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQICAgICAgICAgICAgICAgICAgICAgICAgICAgICAwMDAwMDAwMDAwMDAwMDAwMDAwQEBAQEBAQEBAQEBAQEBQUGBAUFBQUFBQU=').reduce<number[]>((list, step) => [...list, (list[list.length - 1] ?? 0) + step], []);
const ZIGZAG = [0, 1, 4, 8, 5, 2, 3, 6, 9, 12, 13, 10, 7, 11, 14, 15];
const BANDS = [0, 1, 2, 3, 6, 4, 5, 6, 6, 6, 6, 6, 6, 6, 6, 7, 0];
const MORE = [[173, 148, 140], [176, 155, 140, 135], [180, 157, 141, 134, 130], [254, 254, 243, 230, 196, 177, 153, 140, 133, 130, 129]];
/** Which way the pixels of a block go on from their neighbours. */
const [DC, TM, VE, HE, RD, VR, LD, VL, HD, HU] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** The arithmetic decoder of VP8. */
class Bools {
  private value = 0;
  private range = 255;
  private count = 0;
  private at = 0;
  constructor(private readonly bytes: Uint8Array) {
    this.value = ((bytes[0] ?? 0) << 8) | (bytes[1] ?? 0);
    this.at = 2;
  }
  bit(likely: number): number {
    const split = 1 + (((this.range - 1) * likely) >> 8);
    const big = split << 8;
    let out = 0;
    if (this.value >= big) {
      out = 1;
      this.range -= split;
      this.value -= big;
    } else this.range = split;
    while (this.range < 128) {
      this.value <<= 1;
      this.range <<= 1;
      if (++this.count === 8) {
        this.count = 0;
        this.value |= this.bytes[this.at++] ?? 0;
      }
    }
    return out;
  }
  number(bits: number): number {
    let out = 0;
    for (; bits > 0; bits -= 1) out = (out << 1) | this.bit(128);
    return out;
  }
  signed(bits: number): number {
    const value = this.number(bits);
    return this.number(1) ? -value : value;
  }
  /** A signed number, or nothing. */
  maybe(bits: number): number {
    return this.number(1) ? this.signed(bits) : 0;
  }
}

interface Plane {
  /** Pixels in a row, with room for whole blocks. */
  stride: number;
  data: Uint8ClampedArray;
}

const mul1 = (value: number) => ((value * 20091) >> 16) + value;
const mul2 = (value: number) => (value * 35468) >> 16;

const MIDDLE = new Int32Array(16);
/** Add what 16 coefficients stand for to a block of 4 by 4. */
function addBlock(coefficients: Int32Array, from: number, { data, stride }: Plane, at: number): void {
  const middle = MIDDLE;
  for (let index = 0; index < 4; index += 1) {
    const [first, second, third, fourth] = [coefficients[from + index], coefficients[from + index + 4], coefficients[from + index + 8], coefficients[from + index + 12]];
    const [a, b, c, d] = [first + third, first - third, mul2(second) - mul1(fourth), mul1(second) + mul2(fourth)];
    middle[index] = a + d;
    middle[index + 4] = b + c;
    middle[index + 8] = b - c;
    middle[index + 12] = a - d;
  }
  for (let row = 0; row < 4; row += 1, at += stride) {
    const [first, second, third, fourth] = [middle[row * 4] + 4, middle[row * 4 + 1], middle[row * 4 + 2], middle[row * 4 + 3]];
    const [a, b, c, d] = [first + third, first - third, mul2(second) - mul1(fourth), mul1(second) + mul2(fourth)];
    data[at] += (a + d) >> 3;
    data[at + 1] += (b + c) >> 3;
    data[at + 2] += (b - c) >> 3;
    data[at + 3] += (a - d) >> 3;
  }
}

/** Fill a square from the pixels above and to the left of it. `above` and `beside` say whether there are any. */
function fillSquare({ data, stride }: Plane, at: number, size: number, mode: number, above: boolean, beside: boolean): void {
  const top = (x: number) => (above ? data[at - stride + x] : 127);
  const left = (y: number) => (beside ? data[at + y * stride - 1] : 129);
  if (mode === DC) {
    let sum = 0;
    for (let index = 0; index < size; index += 1) sum += (above ? top(index) : 0) + (beside ? left(index) : 0);
    const sides = size * (Number(above) + Number(beside));
    const value = sides ? Math.floor((sum + sides / 2) / sides) : 128;
    for (let y = 0; y < size; y += 1) data.fill(value, at + y * stride, at + y * stride + size);
    return;
  }
  const corner = !above ? 127 : beside ? data[at - stride - 1] : 129;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) data[at + y * stride + x] = mode === VE ? top(x) : mode === HE ? left(y) : left(y) + top(x) - corner;
  }
}

const avg2 = (a: number, b: number) => (a + b + 1) >> 1;
const avg3 = (a: number, b: number, c: number) => (a + 2 * b + c + 2) >> 2;

/** The same for 4 by 4; `t` is the eight pixels above and to the right, `l` the four to the left, `p` the one in the corner. */
function fillSmall({ data, stride }: Plane, at: number, mode: number, t: number[], l: number[], p: number): void {
  const put = (...values: number[]) => values.forEach((value, index) => (data[at + (index >> 2) * stride + (index & 3)] = value));
  /** Pixels that are the same along diagonals: `steps[x * across + y * down + first]`. */
  const along = (steps: number[], first: number, across: number, down: number) => put(...Array.from({ length: 16 }, (_, index) => steps[first + (index & 3) * across + (index >> 2) * down]));
  const [A, B, C, D, E, F, G, H] = t;
  const [I, J, K, L] = l;
  const edge = [L, K, J, I, p, A, B, C, D];
  const smooth = edge.slice(1, -1).map((value, index) => avg3(edge[index], value, edge[index + 2]));
  if (mode === DC) put(...new Array<number>(16).fill((A + B + C + D + I + J + K + L + 4) >> 3));
  else if (mode === TM) put(...Array.from({ length: 16 }, (_, index) => l[index >> 2] + t[index & 3] - p));
  else if (mode === VE) along([avg3(p, A, B), avg3(A, B, C), avg3(B, C, D), avg3(C, D, E)], 0, 1, 0);
  else if (mode === HE) along([avg3(p, I, J), avg3(I, J, K), avg3(J, K, L), avg3(K, L, L)], 0, 0, 1);
  else if (mode === RD) along(smooth, 3, 1, -1);
  else if (mode === LD) along([avg3(A, B, C), avg3(B, C, D), avg3(C, D, E), avg3(D, E, F), avg3(E, F, G), avg3(F, G, H), avg3(G, H, H)], 0, 1, 1);
  else if (mode === VR) {
    const [KJI, JIX, IXA, XAB, ABC, BCD] = smooth.slice(1);
    put(avg2(p, A), avg2(A, B), avg2(B, C), avg2(C, D), IXA, XAB, ABC, BCD, JIX, avg2(p, A), avg2(A, B), avg2(B, C), KJI, IXA, XAB, ABC);
  } else if (mode === VL) {
    const [ab, bc, cd, de] = [avg2(A, B), avg2(B, C), avg2(C, D), avg2(D, E)];
    const [abc, bcd, cde, def] = [avg3(A, B, C), avg3(B, C, D), avg3(C, D, E), avg3(D, E, F)];
    put(ab, bc, cd, de, abc, bcd, cde, def, bc, cd, de, avg3(E, F, G), bcd, cde, def, avg3(F, G, H));
  } else if (mode === HD) {
    const [LKJ, KJI, JIX, IXA, XAB, ABC] = smooth;
    const [ix, ji, kj] = [avg2(I, p), avg2(J, I), avg2(K, J)];
    put(ix, IXA, XAB, ABC, ji, JIX, ix, IXA, kj, KJI, ji, JIX, avg2(L, K), LKJ, kj, KJI);
  } else if (mode === HU) {
    const [jk, kl, jkl, kll] = [avg2(J, K), avg2(K, L), avg3(J, K, L), avg3(K, L, L)];
    put(avg2(I, J), avg3(I, J, K), jk, jkl, jk, jkl, kl, kll, kl, kll, L, L, L, L, L, L);
  }
}

const sclip1 = (value: number) => (value < -128 ? -128 : value > 127 ? 127 : value);
const sclip2 = (value: number) => (value < -16 ? -16 : value > 15 ? 15 : value);

/** Smooth an edge between blocks: `step` goes across it, `next` along it. */
function smoothEdge(data: Uint8ClampedArray, at: number, step: number, next: number, long: number, limit: number, inner: number, sharp: number, kind: 'simple' | 'outer' | 'inner'): void {
  const most = 2 * limit + 1;
  for (let index = 0; index < long; index += 1, at += next) {
    const p1 = data[at - 2 * step];
    const p0 = data[at - step];
    const q0 = data[at];
    const q1 = data[at + step];
    if (4 * Math.abs(p0 - q0) + Math.abs(p1 - q1) > most) continue;
    if (kind !== 'simple') {
      const p3 = data[at - 4 * step];
      const p2 = data[at - 3 * step];
      const q2 = data[at + 2 * step];
      const q3 = data[at + 3 * step];
      if (Math.abs(p3 - p2) > inner || Math.abs(p2 - p1) > inner || Math.abs(p1 - p0) > inner || Math.abs(q3 - q2) > inner || Math.abs(q2 - q1) > inner || Math.abs(q1 - q0) > inner) continue;
      if (Math.abs(p1 - p0) <= sharp && Math.abs(q1 - q0) <= sharp) {
        if (kind === 'outer') {
          const a = sclip1(3 * (q0 - p0) + sclip1(p1 - q1));
          const [near, middle, far] = [(27 * a + 63) >> 7, (18 * a + 63) >> 7, (9 * a + 63) >> 7];
          data[at - 3 * step] = p2 + far;
          data[at - 2 * step] = p1 + middle;
          data[at - step] = p0 + near;
          data[at] = q0 - near;
          data[at + step] = q1 - middle;
          data[at + 2 * step] = q2 - far;
        } else {
          const a = 3 * (q0 - p0);
          const [a1, a2] = [sclip2((a + 4) >> 3), sclip2((a + 3) >> 3)];
          const a3 = (a1 + 1) >> 1;
          data[at - 2 * step] = p1 + a3;
          data[at - step] = p0 + a2;
          data[at] = q0 - a1;
          data[at + step] = q1 - a3;
        }
        continue;
      }
    }
    const a = 3 * (q0 - p0) + sclip1(p1 - q1);
    data[at - step] = p0 + sclip2((a + 3) >> 3);
    data[at] = q0 - sclip2((a + 4) >> 3);
  }
}

/** Red, green and blue of a VP8 key frame. */
async function lossy(bytes: Uint8Array, width: number, height: number, put: (at: number, r: number, g: number, b: number) => void, pause?: Pause): Promise<void> {
  const first = (bytes[0] | (bytes[1] << 8) | (bytes[2] << 16)) >> 5;
  const head = new Bools(bytes.subarray(10, 10 + first));
  head.number(2);
  const segments = { on: head.number(1) === 1, map: false, absolute: false, steps: [0, 0, 0, 0], smooth: [0, 0, 0, 0], likely: [255, 255, 255] };
  if (segments.on) {
    segments.map = head.number(1) === 1;
    if (head.number(1)) {
      segments.absolute = head.number(1) === 1;
      segments.steps = segments.steps.map(() => head.maybe(7));
      segments.smooth = segments.smooth.map(() => head.maybe(6));
    }
    if (segments.map) segments.likely = segments.likely.map(() => (head.number(1) ? head.number(8) : 255));
  }
  const simple = head.number(1) === 1;
  const level = head.number(6);
  const sharpness = head.number(3);
  let [referenceShift, modeShift] = [0, 0];
  if (head.number(1) && head.number(1)) {
    [referenceShift] = [0, 0, 0, 0].map(() => head.maybe(6));
    [modeShift] = [0, 0, 0, 0].map(() => head.maybe(6));
  }
  const partitions = 1 << head.number(2);
  const base = head.number(7);
  const shifts = [0, 0, 0, 0, 0].map(() => head.maybe(4));
  const step = (table: ArrayLike<number>, value: number, most = 127) => table[Math.max(0, Math.min(most, value))];
  const steps = segments.steps.map((own) => {
    const q = segments.on ? own + (segments.absolute ? 0 : base) : base;
    return {
      y: [step(DC_STEPS, q + shifts[0]), step(AC_STEPS, q)],
      y2: [step(DC_STEPS, q + shifts[1]) * 2, Math.max(8, Math.floor((step(AC_STEPS, q + shifts[2]) * 155) / 100))],
      uv: [step(DC_STEPS, q + shifts[3], 117), step(AC_STEPS, q + shifts[4])],
    };
  });
  head.number(1);
  const likely = LIKELY.slice();
  for (let index = 0; index < likely.length; index += 1) if (head.bit(LIKELY_NEW[index])) likely[index] = head.number(8);
  const skips = head.number(1) ? head.number(8) : -1;

  const sizes = 10 + first;
  let start = sizes + 3 * (partitions - 1);
  const parts = Array.from({ length: partitions }, (_, index) => {
    const at = sizes + 3 * index;
    const size = index < partitions - 1 ? bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) : bytes.length;
    const part = new Bools(bytes.subarray(start, start + size));
    start += size;
    return part;
  });
  if (sizes + 3 * (partitions - 1) > bytes.length) throw damaged();

  const [across, down] = [blocks(width, 4), blocks(height, 4)];
  const plane = (size: number): Plane => ({ stride: across * size, data: new Uint8ClampedArray(across * size * down * size) });
  const [luma, ...chroma] = [plane(16), plane(8), plane(8)];
  const [modesAbove, modesBeside] = [new Uint8Array(across * 4), new Uint8Array(4)];
  /** Whether the blocks above and to the left have coefficients: four of luma, two each of the others, and the one of averages. */
  const [fullAbove, fullBeside] = [new Uint8Array(across * 9), new Uint8Array(9)];
  /** Per block of 16: how much to smooth, and whether inside too. */
  const smoothing = new Uint8Array(across * down * 2);

  const coefficients = new Int32Array(400);
  const read = (part: Bools, kind: number, nearby: number, [dc, ac]: number[], from: number, at: number): number => {
    const chance = (index: number, neighbours: number) => (kind * 8 + BANDS[index]) * 33 + neighbours * 11;
    let index = from;
    let p = chance(index, nearby);
    while (index < 16) {
      if (!part.bit(likely[p])) return index;
      while (!part.bit(likely[p + 1])) {
        index += 1;
        if (index === 16) return 16;
        p = chance(index, 0);
      }
      let value = 1;
      if (part.bit(likely[p + 2])) {
        if (!part.bit(likely[p + 3])) value = part.bit(likely[p + 4]) ? 3 + part.bit(likely[p + 5]) : 2;
        else if (!part.bit(likely[p + 6])) {
          if (!part.bit(likely[p + 7])) value = 5 + part.bit(159);
          else {
            value = 7 + 2 * part.bit(165);
            value += part.bit(145);
          }
        } else {
          const high = part.bit(likely[p + 8]);
          const more = 2 * high + part.bit(likely[p + 9 + high]);
          value = 0;
          for (const chance of MORE[more]) value = value * 2 + part.bit(chance);
          value += 3 + (8 << more);
        }
      }
      coefficients[at + ZIGZAG[index]] = (part.bit(128) ? -value : value) * (index ? ac : dc);
      index += 1;
      p = chance(index, value > 1 ? 2 : 1);
    }
    return 16;
  };

  for (let row = 0; row < down; row += 1) {
    if (pause && row % 8 === 7) await pause();
    const part = parts[row & (partitions - 1)];
    modesBeside.fill(DC);
    fullBeside.fill(0);
    for (let column = 0; column < across; column += 1) {
      const segment = segments.map ? (head.bit(segments.likely[0]) ? 2 + head.bit(segments.likely[2]) : head.bit(segments.likely[1])) : 0;
      const skip = skips >= 0 && head.bit(skips) === 1;
      const whole = head.bit(145) === 1;
      const modes = new Uint8Array(16);
      if (whole) {
        modes[0] = head.bit(156) ? (head.bit(128) ? TM : HE) : head.bit(163) ? VE : DC;
        modesAbove.fill(modes[0], column * 4, column * 4 + 4);
        modesBeside.fill(modes[0]);
      } else {
        for (let index = 0; index < 16; index += 1) {
          const [x, y] = [column * 4 + (index & 3), index >> 2];
          const p = (modesAbove[x] * 10 + modesBeside[y]) * 9;
          const ask = (question: number) => head.bit(MODES[p + question]) === 1;
          const mode = !ask(0) ? DC : !ask(1) ? TM : !ask(2) ? VE : !ask(3) ? (!ask(4) ? HE : !ask(5) ? RD : VR) : !ask(6) ? LD : !ask(7) ? VL : !ask(8) ? HD : HU;
          modes[index] = modesAbove[x] = modesBeside[y] = mode;
        }
      }
      const chromaMode = !head.bit(142) ? DC : !head.bit(114) ? VE : head.bit(183) ? TM : HE;

      coefficients.fill(0);
      const above = fullAbove.subarray(column * 9, column * 9 + 9);
      let any = false;
      if (skip) {
        for (const near of [above, fullBeside]) near.fill(0, 0, whole ? 9 : 8);
      } else {
        const { y, y2, uv } = steps[segment];
        if (whole) {
          const count = read(part, 1, above[8] + fullBeside[8], y2, 0, 384);
          above[8] = fullBeside[8] = count ? 1 : 0;
          const averages = coefficients.subarray(384);
          const middle = new Int32Array(16);
          for (let index = 0; index < 4; index += 1) {
            const [a, b] = [averages[index] + averages[index + 12], averages[index + 4] + averages[index + 8]];
            const [c, d] = [averages[index + 4] - averages[index + 8], averages[index] - averages[index + 12]];
            [middle[index], middle[index + 4], middle[index + 8], middle[index + 12]] = [a + b, d + c, a - b, d - c];
          }
          for (let index = 0; index < 4; index += 1) {
            const [first, second, third, fourth] = [middle[index * 4] + 3, middle[index * 4 + 1], middle[index * 4 + 2], middle[index * 4 + 3]];
            const [a, b, c, d] = [first + fourth, second + third, second - third, first - fourth];
            [(a + b) >> 3, (d + c) >> 3, (a - b) >> 3, (d - c) >> 3].forEach((value, place) => (coefficients[(index * 4 + place) * 16] = value));
          }
        }
        const from = whole ? 1 : 0;
        const one = (kind: number, x: number, y: number, step: number[], at: number, from = 0) => {
          const count = read(part, kind, above[x] + fullBeside[y], step, from, at);
          above[x] = fullBeside[y] = count > from ? 1 : 0;
          if (count > 1 || coefficients[at]) any = true;
        };
        for (let index = 0; index < 16; index += 1) one(whole ? 0 : 3, index & 3, index >> 2, y, index * 16, from);
        for (let index = 0; index < 8; index += 1) one(2, 4 + (index >> 2) * 2 + (index & 1), 4 + (index >> 2) * 2 + ((index >> 1) & 1), uv, 256 + index * 16);
      }

      // The pixels: what the neighbours suggest, and what the coefficients add.
      const at = row * 16 * luma.stride + column * 16;
      if (whole) fillSquare(luma, at, 16, modes[0], row > 0, column > 0);
      const { data, stride } = luma;
      const right = Array.from({ length: 4 }, (_, x) => (row ? data[at - stride + (column < across - 1 ? 16 + x : 15)] : 127));
      for (let index = 0; index < 16; index += 1) {
        const [x, y] = [index & 3, index >> 2];
        const place = at + y * 4 * stride + x * 4;
        if (!whole) {
          const top = Array.from({ length: 8 }, (_, more) => (x === 3 && more > 3 ? right[more - 4] : row || y ? data[place - stride + more] : 127));
          const left = [0, 1, 2, 3].map((more) => (column || x ? data[place + more * stride - 1] : 129));
          const corner = !row && !y ? 127 : column || x ? data[place - stride - 1] : 129;
          fillSmall(luma, place, modes[index], top, left, corner);
        }
        if (!skip) addBlock(coefficients, index * 16, luma, place);
      }
      chroma.forEach((one, which) => {
        const at = row * 8 * one.stride + column * 8;
        fillSquare(one, at, 8, chromaMode, row > 0, column > 0);
        if (!skip) for (let index = 0; index < 4; index += 1) addBlock(coefficients, 256 + (which * 4 + index) * 16, one, at + (index >> 1) * 4 * one.stride + (index & 1) * 4);
      });

      const own = segments.on ? segments.smooth[segment] + (segments.absolute ? 0 : level) : level;
      const place = (row * across + column) * 2;
      smoothing[place] = Math.max(0, Math.min(63, own + referenceShift + (whole ? 0 : modeShift)));
      smoothing[place + 1] = !whole || any ? 1 : 0;
    }
  }

  // Smooth the edges between blocks, over the whole picture.
  if (level) {
    for (let row = 0; row < down; row += 1) {
      if (pause && row % 16 === 15) await pause();
      for (let column = 0; column < across; column += 1) {
        const [amount, inside] = smoothing.subarray((row * across + column) * 2);
        if (!amount) continue;
        let inner = amount;
        if (sharpness) inner = Math.min(9 - sharpness, inner >> (sharpness > 4 ? 2 : 1));
        inner = Math.max(1, inner);
        const limit = 2 * amount + inner;
        const sharp = amount >= 40 ? 2 : amount >= 15 ? 1 : 0;
        const planes: Array<[Plane, number]> = simple ? [[luma, 16]] : [[luma, 16], [chroma[0], 8], [chroma[1], 8]];
        for (const [{ data, stride }, size] of planes) {
          const at = row * size * stride + column * size;
          for (const [step, next, edge] of [[1, stride, column], [stride, 1, row]]) {
            if (edge) smoothEdge(data, at, step, next, size, limit + 4, inner, sharp, simple ? 'simple' : 'outer');
            if (inside) for (let more = 4; more < size; more += 4) smoothEdge(data, at + more * step, step, next, size, limit, inner, sharp, simple ? 'simple' : 'inner');
          }
        }
      }
    }
  }

  // Colours: chroma has half the pixels, so each is mixed from its four nearest.
  const [u, v] = chroma.map((one) => one.data);
  const [lastX, lastY] = [((width + 1) >> 1) - 1, ((height + 1) >> 1) - 1];
  const color = (value: number) => (value & ~16383 ? (value < 0 ? 0 : 255) : value >> 6);
  for (let y = 0, at = 0; y < height; y += 1) {
    if (pause && y % 512 === 511) await pause();
    const near = (y >> 1) * chroma[0].stride;
    const far = Math.max(0, Math.min(lastY, (y >> 1) + (y & 1 ? 1 : -1))) * chroma[0].stride;
    for (let x = 0; x < width; x += 1, at += 1) {
      const a = x >> 1;
      const b = Math.max(0, Math.min(lastX, a + (x & 1 ? 1 : -1)));
      const bright = (luma.data[y * luma.stride + x] * 19077) >> 8;
      const blue = (9 * u[near + a] + 3 * (u[near + b] + u[far + a]) + u[far + b] + 8) >> 4;
      const red = (9 * v[near + a] + 3 * (v[near + b] + v[far + a]) + v[far + b] + 8) >> 4;
      put(at, color(bright + ((red * 26149) >> 8) - 14234), color(bright - ((blue * 6419) >> 8) - ((red * 13320) >> 8) + 8708), color(bright + ((blue * 33050) >> 8) - 17685));
    }
  }
}

/** Opacity that goes with a lossy picture. */
function readAlpha(bytes: Uint8Array, width: number, height: number): Uint8Array {
  const filter = (bytes[0] >> 2) & 3;
  const out = new Uint8Array(width * height);
  if (bytes[0] & 3) lossless(new Bits(bytes.subarray(1)), width, height).forEach((pixel, at) => (out[at] = pixel >>> 8));
  else out.set(bytes.subarray(1, 1 + out.length));
  if (filter) {
    for (let y = 0, at = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1, at += 1) {
        const [left, top] = [x ? out[at - 1] : 0, y ? out[at - width] : 0];
        out[at] += !y ? left : !x ? top : filter === 1 ? left : filter === 2 ? top : clip(left + top - out[at - width - 1]);
      }
    }
  }
  return out;
}

export async function readWebp(bytes: Uint8Array, room: (width: number, height: number) => void, pause?: Pause): Promise<Raster> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const three = (at: number) => view.getUint16(at, true) | (bytes[at + 2] << 16);
  let canvas: [number, number] | undefined;
  let exif: Uint8Array | undefined;
  let alpha: Uint8Array | undefined;
  let frame: { x: number; y: number } | undefined;
  let picture: { width: number; height: number; data: Uint8Array } | undefined;

  const walk = async (from: number, end: number): Promise<void> => {
    for (let at = from; at + 8 <= end; ) {
      const kind = String.fromCharCode(...bytes.subarray(at, at + 4));
      const size = view.getUint32(at + 4, true);
      const start = at + 8;
      const data = bytes.subarray(start, Math.min(end, start + size));
      if (kind === 'VP8X') canvas = [three(start + 4) + 1, three(start + 7) + 1];
      else if (kind === 'EXIF') exif = data;
      else if (kind === 'ANMF' && !picture) {
        frame = { x: three(start) * 2, y: three(start + 3) * 2 };
        await walk(start + 16, start + data.length);
      } else if (kind === 'ALPH') alpha = data;
      else if (kind === 'VP8L' && !picture) {
        if (data[0] !== 0x2f) throw damaged();
        const head = view.getUint32(start + 1, true);
        const [width, height] = [(head & 0x3fff) + 1, ((head >>> 14) & 0x3fff) + 1];
        room(width, height);
        const pixels = lossless(new Bits(data.subarray(5)), width, height);
        const out = new Uint8Array(pixels.length * 4);
        const opaque = !((head >>> 28) & 1);
        pixels.forEach((pixel, index) => {
          out[index * 4] = pixel >>> 16;
          out[index * 4 + 1] = pixel >>> 8;
          out[index * 4 + 2] = pixel;
          out[index * 4 + 3] = opaque ? 255 : pixel >>> 24;
        });
        picture = { width, height, data: out };
      } else if (kind === 'VP8 ' && !picture) {
        if (data.length < 11 || data[0] & 1 || data[3] !== 0x9d || data[4] !== 1 || data[5] !== 0x2a) throw damaged();
        const [width, height] = [view.getUint16(start + 6, true) & 0x3fff, view.getUint16(start + 8, true) & 0x3fff];
        if (!width || !height) throw damaged();
        room(width, height);
        const opacity = alpha && readAlpha(alpha, width, height);
        const out = new Uint8Array(width * height * 4);
        await lossy(data, width, height, (index, r, g, b) => {
          out[index * 4] = r;
          out[index * 4 + 1] = g;
          out[index * 4 + 2] = b;
          out[index * 4 + 3] = opacity ? opacity[index] : 255;
        }, pause);
        picture = { width, height, data: out };
      }
      at = start + size + (size & 1);
    }
  };
  await walk(12, Math.min(bytes.length, view.getUint32(4, true) + 8));
  if (!picture) throw damaged();
  if (frame && canvas && (canvas[0] !== picture.width || canvas[1] !== picture.height)) {
    // The first frame may be a part of the picture; around it there is nothing.
    const [width, height] = canvas;
    room(width, height);
    const out = new Uint8Array(width * height * 4);
    const wide = Math.min(picture.width, width - frame.x);
    for (let y = 0; y < Math.min(picture.height, height - frame.y) && wide > 0; y += 1) {
      out.set(picture.data.subarray(y * picture.width * 4, (y * picture.width + wide) * 4), ((y + frame.y) * width + frame.x) * 4);
    }
    picture = { width, height, data: out };
  }
  return { ...picture, exif };
}
