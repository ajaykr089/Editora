/**
 * Unpacks Brotli (RFC 7932), for WOFF2 fonts where the browser cannot. Written from the specification; section numbers
 * are its own. Loaded only then: the word list Brotli has built in is larger than all the code here.
 */

import { TRANSFORMS, WORDS } from './brotli-words.js';

const damaged = () => new Error('The Brotli data is damaged.');

class Bits {
  private at = 0;
  private held = 0;
  private count = 0;
  constructor(private readonly bytes: Uint8Array) {}

  /** Up to 24 bits, the first read lowest. */
  read(bits: number): number {
    while (this.count < bits) {
      if (this.at >= this.bytes.length) throw damaged();
      this.held |= this.bytes[this.at++] << this.count;
      this.count += 8;
    }
    const value = this.held & ((1 << bits) - 1);
    this.held >>>= bits;
    this.count -= bits;
    return value;
  }

  /** The next eight bits without taking them; past the end they are zero. */
  peek8(): number {
    if (this.count < 8 && this.at < this.bytes.length) {
      this.held |= this.bytes[this.at++] << this.count;
      this.count += 8;
    }
    return this.held & 0xff;
  }

  /** Whole bytes, from the next byte on. */
  take(length: number): Uint8Array {
    this.read(this.count & 7);
    this.at -= this.count >> 3;
    this.held = 0;
    this.count = 0;
    if (this.at + length > this.bytes.length) throw damaged();
    this.at += length;
    return this.bytes.subarray(this.at - length, this.at);
  }
}

/** A canonical prefix code: codes of up to eight bits are looked up, longer ones are walked. */
class Code {
  private readonly counts = new Uint16Array(16);
  private readonly symbols: Uint16Array;
  /** For each next eight bits: the symbol and its length, or 0xffff. */
  private readonly quick = new Uint16Array(256).fill(0xffff);

  constructor(lengths: Uint8Array | number[]) {
    for (const length of lengths) this.counts[length] += 1;
    this.counts[0] = 0;
    const starts = new Uint16Array(17);
    for (let length = 1; length <= 15; length += 1) starts[length + 1] = starts[length] + this.counts[length];
    this.symbols = new Uint16Array(starts[16]);
    lengths.forEach((length: number, symbol: number) => {
      if (length) this.symbols[starts[length]++] = symbol;
    });
    // A code with one symbol takes no bits.
    if (this.symbols.length === 1) {
      this.quick.fill(this.symbols[0] << 4);
      return;
    }
    let code = 0;
    let index = 0;
    for (let length = 1; length <= 8; length += 1) {
      for (let left = this.counts[length]; left > 0; left -= 1) {
        let reversed = 0;
        for (let bit = 0; bit < length; bit += 1) reversed |= ((code >> bit) & 1) << (length - 1 - bit);
        for (let slot = reversed; slot < 256; slot += 1 << length) this.quick[slot] = (this.symbols[index] << 4) | length;
        code += 1;
        index += 1;
      }
      code <<= 1;
    }
  }

  next(bits: Bits): number {
    const found = this.quick[bits.peek8()];
    if (found !== 0xffff) {
      bits.read(found & 15);
      return found >> 4;
    }
    let code = 0;
    let first = 0;
    let index = 0;
    for (let length = 1; length <= 15; length += 1) {
      code |= bits.read(1);
      const count = this.counts[length];
      if (code - first < count) return this.symbols[index + code - first];
      index += count;
      first = (first + count) << 1;
      code <<= 1;
    }
    throw damaged();
  }
}

const LENGTH_ORDER = [1, 2, 3, 4, 0, 5, 17, 6, 16, 7, 8, 9, 10, 11, 12, 13, 14, 15];

/** Section 3.4 and 3.5. */
function readCode(bits: Bits, alphabet: number): Code {
  const skip = bits.read(2);
  const lengths = new Uint8Array(alphabet);
  if (skip === 1) {
    const count = bits.read(2) + 1;
    const width = 32 - Math.clz32(alphabet - 1);
    const symbols = Array.from({ length: count }, () => bits.read(width));
    if (symbols.some((symbol) => symbol >= alphabet) || new Set(symbols).size < count) throw damaged();
    const shape = [[1], [1, 1], [1, 2, 2], [2, 2, 2, 2]][count - 1];
    (count === 4 && bits.read(1) ? [1, 2, 3, 3] : shape).forEach((length, index) => {
      lengths[symbols[index]] = length;
    });
    return new Code(lengths);
  }
  const outer = new Uint8Array(18);
  let space = 32;
  let used = 0;
  for (let index = skip; index < 18 && space > 0; index += 1) {
    // A small fixed code: 00, 01 and 10 are 0, 4 and 3; 011 is 2, 0111 is 1 and 1111 is 5.
    let length = [0, 4, 3, -1][bits.read(2)];
    if (length < 0) length = bits.read(1) ? (bits.read(1) ? 5 : 1) : 2;
    outer[LENGTH_ORDER[index]] = length;
    if (length) {
      space -= 32 >> length;
      used += 1;
    }
  }
  if (used !== 1 && space !== 0) throw damaged();
  const code = new Code(outer);
  let symbol = 0;
  let previous = 8;
  let repeated = 0;
  let repeating = -1;
  space = 32768;
  while (symbol < alphabet && space > 0) {
    const value = code.next(bits);
    if (value < 16) {
      repeated = 0;
      repeating = -1;
      lengths[symbol++] = value;
      if (value) {
        previous = value;
        space -= 32768 >> value;
      }
      continue;
    }
    const extra = value - 14;
    if (repeating !== value) repeated = 0;
    repeating = value;
    const before = repeated;
    repeated = (before ? (before - 2) << extra : 0) + bits.read(extra) + 3;
    const added = repeated - before;
    if (symbol + added > alphabet) throw damaged();
    if (value === 16) {
      lengths.fill(previous, symbol, symbol + added);
      space -= added * (32768 >> previous);
    }
    symbol += added;
  }
  if (space !== 0) throw damaged();
  return new Code(lengths);
}

/** Numbers written as a code for a range and extra bits: each range starts where the one before ends. */
function ranges(first: number, extra: number[]): Array<[number, number]> {
  let start = first;
  return extra.map((bits) => {
    start += 1 << bits;
    return [start - (1 << bits), bits];
  });
}
const BLOCK_LENGTHS = ranges(1, [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 7, 8, 9, 10, 11, 12, 13, 24]);
const INSERTS = ranges(0, [0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8, 9, 10, 12, 14, 24]);
const COPIES = ranges(2, [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8, 9, 10, 24]);
/** For each 64 insert-and-copy codes: the first insert and copy range. */
const CELLS = [[0, 0], [0, 8], [0, 0], [0, 8], [8, 0], [8, 8], [0, 16], [16, 0], [8, 16], [16, 8], [16, 16]];
/** Section 4: distances near the last ones used. */
const NEAR = [[0, 0], [1, 0], [2, 0], [3, 0], [0, -1], [0, 1], [0, -2], [0, 2], [0, -3], [0, 3], [1, -1], [1, 1], [1, -2], [1, 2], [1, -3], [1, 3]];

const spread = (runs: number[][]) => Uint8Array.from(runs.flatMap(([value, count]) => new Array<number>(count).fill(value)));
/** Section 7.1: what the last byte, and the one before it, say about the next. */
const LAST = Uint8Array.from([
  ...spread([[0, 9], [4, 2], [0, 2], [4, 1], [0, 18]]),
  ...[8, 12, 16, 12, 12, 20, 12, 16, 24, 28, 12, 12, 32, 12, 36, 12, 44, 44, 44, 44, 44, 44, 44, 44, 44, 44, 32, 32, 24, 40, 28, 12],
  ...[12, 48, 52, 52, 52, 48, 52, 52, 52, 48, 52, 52, 52, 52, 52, 48, 52, 52, 52, 52, 52, 48, 52, 52, 52, 52, 52, 24, 12, 28, 12, 12],
  ...[12, 56, 60, 60, 60, 56, 60, 60, 60, 56, 60, 60, 60, 60, 60, 56, 60, 60, 60, 60, 60, 56, 60, 60, 60, 60, 60, 24, 12, 28, 12, 0],
  ...Array.from({ length: 64 }, (_, index) => index & 1),
  ...Array.from({ length: 64 }, (_, index) => 2 + (index & 1)),
]);
const BEFORE = spread([[0, 33], [1, 15], [2, 10], [1, 7], [2, 26], [1, 6], [3, 26], [1, 4], [0, 97], [2, 32]]);
const SIGNED = spread([[0, 1], [1, 15], [2, 48], [3, 64], [4, 64], [5, 48], [6, 15], [7, 1]]);
const CONTEXTS = [
  (last: number) => last & 63,
  (last: number) => last >> 2,
  (last: number, before: number) => LAST[last] | BEFORE[before],
  (last: number, before: number) => (SIGNED[last] << 3) | SIGNED[before],
];

/** 1 to 256. */
function readCount(bits: Bits): number {
  if (!bits.read(1)) return 1;
  const width = bits.read(3);
  return (1 << width) + bits.read(width) + 1;
}

/** Section 6: literals, commands and distances each take turns between block types. */
class Blocks {
  readonly types: number;
  type = 0;
  private previous = 1;
  private left = 1 << 24;
  private readonly codes?: [Code, Code];

  constructor(private readonly bits: Bits) {
    this.types = readCount(bits);
    if (this.types < 2) return;
    this.codes = [readCode(bits, this.types + 2), readCode(bits, 26)];
    this.left = this.length();
  }

  private length(): number {
    const [start, extra] = BLOCK_LENGTHS[this.codes![1].next(this.bits)];
    return start + this.bits.read(extra);
  }

  /** The type of the next element. */
  next(): number {
    if (this.left === 0) {
      if (!this.codes) throw damaged();
      const code = this.codes[0].next(this.bits);
      const type = code === 0 ? this.previous : code === 1 ? (this.type + 1) % this.types : code - 2;
      this.previous = this.type;
      this.type = type;
      this.left = this.length();
    }
    this.left -= 1;
    return this.type;
  }
}

/** Section 7.3: which prefix code each context uses. */
function readContextMap(bits: Bits, size: number): { codes: number; map: Uint8Array } {
  const codes = readCount(bits);
  const map = new Uint8Array(size);
  if (codes < 2) return { codes, map };
  const longest = bits.read(1) ? bits.read(4) + 1 : 0;
  const code = readCode(bits, codes + longest);
  for (let at = 0; at < size; ) {
    const value = code.next(bits);
    if (value > longest) map[at++] = value - longest;
    else at += value ? (1 << value) + bits.read(value) : 1;
    if (at > size) throw damaged();
  }
  if (bits.read(1)) {
    const front = Array.from({ length: 256 }, (_, index) => index);
    map.forEach((place, at) => {
      const [value] = front.splice(place, 1);
      front.unshift(value);
      map[at] = value;
    });
  }
  return { codes, map };
}

/** Appendix A: the built-in words, by length, and how many bits of a reference pick one. */
const WORD_BITS = [0, 0, 0, 0, 10, 10, 11, 11, 10, 10, 10, 10, 10, 9, 9, 8, 7, 7, 8, 7, 7, 6, 6, 5, 5];
let words: Uint8Array | undefined;
function dictionary(): Uint8Array {
  if (!words) {
    const packed = new Uint8Array((WORDS.length / 4) * 3);
    const digits = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (let from = 0, to = 0; from < WORDS.length; from += 4, to += 3) {
      const four = [0, 1, 2, 3].reduce((sum, index) => sum * 64 + Math.max(0, digits.indexOf(WORDS[from + index])), 0);
      packed.set([four >> 16, (four >> 8) & 255, four & 255], to);
    }
    words = unpackBrotli(packed, 122_784);
  }
  return words;
}

/** Appendix B: a word, changed the way the reference says. */
function wordFor(length: number, reference: number): Uint8Array {
  const width = WORD_BITS[length];
  const transform = width ? TRANSFORMS[reference >> width] : undefined;
  if (!transform) throw damaged();
  let start = (reference & ((1 << width) - 1)) * length;
  for (let shorter = 0; shorter < length; shorter += 1) if (WORD_BITS[shorter]) start += shorter << WORD_BITS[shorter];
  const [prefix, change, suffix] = transform;
  let word = dictionary().slice(start, start + length);
  if (change >= 12) word = word.subarray(change - 11);
  else if (change >= 10) {
    // Capitals: the first letter, or all.
    for (let at = 0; at < word.length; ) {
      const byte = word[at];
      if (byte < 0xc0) {
        if (byte >= 97 && byte <= 122) word[at] ^= 32;
        at += 1;
      } else {
        const size = byte < 0xe0 ? 2 : 3;
        if (at + size <= word.length) word[at + size - 1] ^= size === 2 ? 32 : 5;
        at += size;
      }
      if (change === 10) break;
    }
  } else word = word.subarray(0, Math.max(0, length - change));
  const out = new Uint8Array(prefix.length + word.length + suffix.length);
  for (let index = 0; index < prefix.length; index += 1) out[index] = prefix.charCodeAt(index);
  out.set(word, prefix.length);
  for (let index = 0; index < suffix.length; index += 1) out[prefix.length + word.length + index] = suffix.charCodeAt(index);
  return out;
}

function windowSize(bits: Bits): number {
  if (!bits.read(1)) return 16;
  const high = bits.read(3);
  if (high) return 17 + high;
  const low = bits.read(3);
  if (low === 1) throw damaged();
  return low ? 8 + low : 17;
}

/** Throws when the data is damaged, or unpacks to more than `most` bytes. */
export function unpackBrotli(data: Uint8Array, most: number): Uint8Array {
  const bits = new Bits(data);
  const reach = (1 << windowSize(bits)) - 16;
  let out = new Uint8Array(Math.min(most, Math.max(1024, data.length * 4)));
  let at = 0;
  const room = (length: number) => {
    if (at + length > most) throw damaged();
    if (at + length <= out.length) return;
    const larger = new Uint8Array(Math.min(most, Math.max(at + length, out.length * 2)));
    larger.set(out.subarray(0, at));
    out = larger;
  };
  /** The last four distances, the latest first. */
  const recent = [4, 11, 15, 16];

  for (let last = false; !last; ) {
    last = bits.read(1) === 1;
    if (last && bits.read(1)) break;
    const nibbles = bits.read(2) + 4;
    if (nibbles === 7) {
      // Not data: skipped.
      if (bits.read(1)) throw damaged();
      const size = bits.read(2);
      let length = 0;
      for (let index = 0; index < size; index += 1) length += bits.read(8) * 256 ** index;
      bits.take(size ? length + 1 : 0);
      continue;
    }
    let left = 1;
    for (let index = 0; index < nibbles; index += 1) left += bits.read(4) * 16 ** index;
    room(left);
    if (!last && bits.read(1)) {
      out.set(bits.take(left), at);
      at += left;
      continue;
    }

    const literals = new Blocks(bits);
    const commands = new Blocks(bits);
    const distances = new Blocks(bits);
    const postfix = bits.read(2);
    const direct = bits.read(4) << postfix;
    const modes = Array.from({ length: literals.types }, () => CONTEXTS[bits.read(2)]);
    const literalMap = readContextMap(bits, 64 * literals.types);
    const distanceMap = readContextMap(bits, 4 * distances.types);
    const codes = (count: number, alphabet: number) => Array.from({ length: count }, () => readCode(bits, alphabet));
    const literalCodes = codes(literalMap.codes, 256);
    const commandCodes = codes(commands.types, 704);
    const distanceCodes = codes(distanceMap.codes, 16 + direct + (48 << postfix));
    const end = at + left;

    while (at < end) {
      const command = commandCodes[commands.next()].next(bits);
      const [insertCell, copyCell] = CELLS[command >> 6];
      const [insertStart, insertExtra] = INSERTS[insertCell + ((command >> 3) & 7)];
      const [copyStart, copyExtra] = COPIES[copyCell + (command & 7)];
      const insert = insertStart + bits.read(insertExtra);
      const copy = copyStart + bits.read(copyExtra);
      if (at + insert > end) throw damaged();
      for (let index = 0; index < insert; index += 1) {
        const type = literals.next();
        const context = modes[type](at ? out[at - 1] : 0, at > 1 ? out[at - 2] : 0);
        out[at++] = literalCodes[literalMap.map[type * 64 + context]].next(bits);
      }
      if (at === end) break;

      let code = 0;
      if (command >= 128) {
        const type = distances.next();
        code = distanceCodes[distanceMap.map[type * 4 + Math.min(copy, 5) - 2]].next(bits);
      }
      let distance: number;
      if (code < 16) distance = recent[NEAR[code][0]] + NEAR[code][1];
      else if (code < 16 + direct) distance = code - 15;
      else {
        const rest = code - direct - 16;
        const width = 1 + (rest >> (postfix + 1));
        const start = (2 + ((rest >> postfix) & 1)) * 2 ** width - 4;
        distance = (start + bits.read(width)) * 2 ** postfix + (rest & ((1 << postfix) - 1)) + direct + 1;
      }
      if (distance <= 0) throw damaged();
      const farthest = Math.min(reach, at);
      if (distance > farthest) {
        const word = wordFor(copy, distance - farthest - 1);
        if (at + word.length > end) throw damaged();
        out.set(word, at);
        at += word.length;
        continue;
      }
      if (code) {
        recent.unshift(distance);
        recent.length = 4;
      }
      if (at + copy > end) throw damaged();
      if (distance >= copy) out.copyWithin(at, at - distance, at - distance + copy);
      else for (let index = 0; index < copy; index += 1) out[at + index] = out[at + index - distance];
      at += copy;
    }
  }
  return out.subarray(0, at);
}
