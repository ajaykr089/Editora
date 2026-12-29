/**
 * A compressor of our own (DEFLATE, RFC 1951, in a zlib wrapper, RFC 1950) for `compress: 'stable'`. Every browser and
 * every Node version has a compressor that packs a little differently, and may change it; this one counts in whole numbers
 * only, so it gives the same bytes everywhere. It is loaded only when it is asked for.
 */

const WINDOW = 32768;
const MASK = WINDOW - 1;
const LONGEST = 258;
/** How many earlier places are tried (a quarter of them when there is a match already), when to stop looking, and from which length on the next byte is not tried as well. */
const TRIES = 128;
const LONG_ENOUGH = 128;
const NO_NEED = 32;
/** Literals and matches in a block; each block has codes of its own. */
const TOKENS = 32768;
const END = 256;

const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DISTANCE_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
/** The order in which the lengths of the codes for code lengths are written. */
const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** The first length or distance of each code. */
const firsts = (extra: number[], first: number) => {
  let next = first;
  return extra.map((bits) => {
    const now = next;
    next += 1 << bits;
    return now;
  });
};
const LENGTH_FIRST = firsts(LENGTH_EXTRA, 3);
LENGTH_FIRST[28] = LONGEST;
const DISTANCE_FIRST = firsts(DISTANCE_EXTRA, 1);
const LENGTH_CODE = new Uint8Array(LONGEST + 1);
LENGTH_FIRST.forEach((first, code) => LENGTH_CODE.fill(code, first));
/** The code of a distance: one entry each up to 256, then one for every 128. */
const DISTANCE_CODE = new Uint8Array(512);
for (let code = 0, distance = 1; distance <= WINDOW; distance += distance < 257 ? 1 : 128) {
  while (code < 29 && DISTANCE_FIRST[code + 1] <= distance) code += 1;
  DISTANCE_CODE[distance < 257 ? distance - 1 : 256 + ((distance - 1) >> 7)] = code;
}
const distanceCode = (distance: number) => DISTANCE_CODE[distance < 257 ? distance - 1 : 256 + ((distance - 1) >> 7)];

/** Four bytes as a place in a table. Matches of three are not looked for: they save little and hide longer ones. */
const HASH_BITS = 16;
const hashOf = (source: Uint8Array, at: number) =>
  Math.imul(source[at] | (source[at + 1] << 8) | (source[at + 2] << 16) | (source[at + 3] << 24), 0x9e3779b1) >>> (32 - HASH_BITS);

class Bits {
  bytes: Uint8Array;
  length = 0;
  private held = 0;
  private count = 0;
  constructor(size: number) {
    this.bytes = new Uint8Array(size);
  }
  byte(value: number): void {
    if (this.length === this.bytes.length) {
      const more = new Uint8Array(this.length * 2);
      more.set(this.bytes);
      this.bytes = more;
    }
    this.bytes[this.length++] = value;
  }
  /** Up to 16 bits, lowest first. */
  put(value: number, bits: number): void {
    this.held |= value << this.count;
    this.count += bits;
    while (this.count >= 8) {
      this.byte(this.held & 255);
      this.held >>>= 8;
      this.count -= 8;
    }
  }
  align(): void {
    if (this.count) this.put(0, 8 - this.count);
  }
}

/** Huffman code lengths of at most `most` bits for symbols used this often. */
function lengthsOf(counts: ArrayLike<number>, most: number): Uint8Array {
  const lengths = new Uint8Array(counts.length);
  const used: Array<[count: number, symbol: number]> = [];
  for (let symbol = 0; symbol < counts.length; symbol += 1) if (counts[symbol]) used.push([counts[symbol], symbol]);
  // Some readers want two codes, even where one or none is used.
  for (let symbol = 0; used.length < 2; symbol += 1) if (!counts[symbol]) used.push([1, symbol]);
  used.sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  // Join the two rarest until one tree is left. Joined ones come out in order, so two queues are enough.
  const leaves = used.length;
  const weights = used.map(([count]) => count);
  const parents: number[] = [];
  let leaf = 0;
  let node = leaves;
  const rarest = () => (leaf < leaves && (node >= weights.length || weights[leaf] <= weights[node]) ? leaf++ : node++);
  while (weights.length < 2 * leaves - 1) {
    const [a, b] = [rarest(), rarest()];
    parents[a] = parents[b] = weights.length;
    weights.push(weights[a] + weights[b]);
  }
  const depths = new Uint16Array(weights.length);
  /** How many codes have each length. */
  const many = new Array<number>(most + 1).fill(0);
  for (let index = weights.length - 2; index >= 0; index -= 1) {
    depths[index] = depths[parents[index]] + 1;
    if (index < leaves) many[Math.min(depths[index], most)] += 1;
  }

  // Codes cut down to the limit take more room than there is: lengthen shorter ones until all fit.
  let room = many.reduce((sum, count, length) => (length ? sum + count * 2 ** (most - length) : 0), 0);
  for (; room > 2 ** most; room -= 1) {
    let length = most - 1;
    while (!many[length]) length -= 1;
    many[length] -= 1;
    many[length + 1] += 2;
    many[most] -= 1;
  }
  let index = 0;
  for (let length = most; length > 0; length -= 1) for (let left = many[length]; left > 0; left -= 1) lengths[used[index++][1]] = length;
  return lengths;
}

/** The codes for these lengths, turned around, since a stream has their first bit first. */
function codesOf(lengths: Uint8Array): Uint16Array {
  const many = new Array<number>(17).fill(0);
  for (const length of lengths) if (length) many[length] += 1;
  const next = [0, 0];
  for (let length = 1; length < 16; length += 1) next[length + 1] = (next[length] + many[length]) << 1;
  return Uint16Array.from(lengths, (length) => {
    if (!length) return 0;
    let code = next[length]++;
    let turned = 0;
    for (let bit = 0; bit < length; bit += 1, code >>= 1) turned = (turned << 1) | (code & 1);
    return turned;
  });
}

interface Codes {
  lengths: Uint8Array;
  codes: Uint16Array;
}
const coded = (lengths: Uint8Array): Codes => ({ lengths, codes: codesOf(lengths) });
const FIXED = coded(Uint8Array.from({ length: 288 }, (_, symbol) => (symbol < 144 ? 8 : symbol < 256 ? 9 : symbol < 280 ? 7 : 8)));
const FIXED_DISTANCES = coded(new Uint8Array(30).fill(5));

/** Code lengths with their repeats taken together: [symbol, value of its extra bits]. */
function repeats(lengths: number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let at = 0; at < lengths.length; ) {
    const value = lengths[at];
    let run = 1;
    while (lengths[at + run] === value) run += 1;
    at += run;
    if (value) {
      out.push([value, 0]);
      run -= 1;
    }
    while (run >= 3) {
      const now = Math.min(run, value ? 6 : 138);
      out.push(value ? [16, now - 3] : now < 11 ? [17, now - 3] : [18, now - 11]);
      run -= now;
    }
    for (; run > 0; run -= 1) out.push([value, 0]);
  }
  return out;
}
const REPEAT_BITS = (symbol: number) => (symbol < 16 ? 0 : symbol === 16 ? 2 : symbol === 17 ? 3 : 7);

function writeBlock(out: Bits, tokens: Int32Array, count: number, counts: Uint32Array, distances: Uint32Array, source: Uint8Array, last: boolean): void {
  counts[END] = 1;
  const own = lengthsOf(counts, 15);
  const ownDistances = lengthsOf(distances, 15);
  let [symbols, places] = [286, 30];
  while (symbols > 257 && !own[symbols - 1]) symbols -= 1;
  while (places > 1 && !ownDistances[places - 1]) places -= 1;
  const packed = repeats([...own.subarray(0, symbols), ...ownDistances.subarray(0, places)]);
  const packedCounts = new Uint32Array(19);
  for (const [symbol] of packed) packedCounts[symbol] += 1;
  const packedLengths = lengthsOf(packedCounts, 7);
  let orders = 19;
  while (orders > 4 && !packedLengths[ORDER[orders - 1]]) orders -= 1;

  // Whichever is shortest: codes of its own, the fixed codes, or the bytes as they are.
  const cost = (lengths: Uint8Array, places: Uint8Array) => {
    let bits = 0;
    for (let symbol = 0; symbol < 286; symbol += 1) bits += counts[symbol] * (lengths[symbol] + (symbol > END ? LENGTH_EXTRA[symbol - 257] : 0));
    for (let place = 0; place < 30; place += 1) bits += distances[place] * (places[place] + DISTANCE_EXTRA[place]);
    return bits;
  };
  const ownCost = 14 + 3 * orders + packed.reduce((sum, [symbol]) => sum + packedLengths[symbol] + REPEAT_BITS(symbol), 0) + cost(own, ownDistances);
  const fixedCost = cost(FIXED.lengths, FIXED_DISTANCES.lengths);
  if (source.length && source.length * 8 + 40 * Math.ceil(source.length / 65535) < Math.min(ownCost, fixedCost)) {
    for (let at = 0; at < source.length; at += 65535) {
      const part = source.subarray(at, at + 65535);
      out.put(last && at + 65535 >= source.length ? 1 : 0, 3);
      out.align();
      out.put(part.length, 16);
      out.put(~part.length & 65535, 16);
      for (const byte of part) out.byte(byte);
    }
    return;
  }

  let [literals, far] = [FIXED, FIXED_DISTANCES];
  if (fixedCost <= ownCost) out.put(2 + (last ? 1 : 0), 3);
  else {
    [literals, far] = [coded(own), coded(ownDistances)];
    out.put(4 + (last ? 1 : 0), 3);
    out.put(symbols - 257, 5);
    out.put(places - 1, 5);
    out.put(orders - 4, 4);
    for (let index = 0; index < orders; index += 1) out.put(packedLengths[ORDER[index]], 3);
    const codes = codesOf(packedLengths);
    for (const [symbol, extra] of packed) {
      out.put(codes[symbol], packedLengths[symbol]);
      out.put(extra, REPEAT_BITS(symbol));
    }
  }
  for (let index = 0; index < count; index += 1) {
    const token = tokens[index];
    if (token < 256) {
      out.put(literals.codes[token], literals.lengths[token]);
      continue;
    }
    const [length, distance] = [token & 511, token >> 9];
    const code = LENGTH_CODE[length];
    out.put(literals.codes[257 + code], literals.lengths[257 + code]);
    out.put(length - LENGTH_FIRST[code], LENGTH_EXTRA[code]);
    const place = distanceCode(distance);
    out.put(far.codes[place], far.lengths[place]);
    out.put(distance - DISTANCE_FIRST[place], DISTANCE_EXTRA[place]);
  }
  out.put(literals.codes[END], literals.lengths[END]);
}

/** Compress, as zlib does. `pause` is called between blocks, so that a large picture does not hold up a page. */
export async function pack(source: Uint8Array, pause?: () => void | Promise<void>): Promise<Uint8Array> {
  const size = source.length;
  const out = new Bits(Math.max(64, size >> 2));
  out.byte(0x78);
  out.byte(0x9c);

  /** The last place where four bytes with this hash were, and for each place the one before it. */
  const heads = new Int32Array(1 << HASH_BITS).fill(-1);
  const before = new Int32Array(WINDOW);
  let hashed = 0;
  /** Take note of every place up to this one. */
  const note = (until: number) => {
    for (const end = Math.min(until, size - 3); hashed < end; hashed += 1) {
      const hash = hashOf(source, hashed);
      before[hashed & MASK] = heads[hash];
      heads[hash] = hashed;
    }
  };
  let found = 0;
  /** The longest match for what is at `at`, if it is longer than `least`; its distance goes to `found`. */
  const match = (at: number, least: number): number => {
    const most = Math.min(LONGEST, size - at);
    if (most < 4 || least >= most) return 0;
    note(at);
    let best = Math.max(3, least);
    let result = 0;
    let place = heads[hashOf(source, at)];
    for (let tries = least ? TRIES / 4 : TRIES; place >= 0 && at - place <= WINDOW && tries > 0; tries -= 1) {
      if (source[place + best] === source[at + best] && source[place + best - 1] === source[at + best - 1] && source[place] === source[at] && source[place + 1] === source[at + 1]) {
        let length = 2;
        while (length < most && source[place + length] === source[at + length]) length += 1;
        if (length > best) {
          best = result = length;
          found = at - place;
          if (length >= LONG_ENOUGH || length === most) break;
        }
      }
      const next = before[place & MASK];
      if (next >= place) break;
      place = next;
    }
    return result;
  };

  const tokens = new Int32Array(TOKENS);
  const counts = new Uint32Array(286);
  const distances = new Uint32Array(30);
  let count = 0;
  let start = 0;
  let at = 0;
  let length = match(0, 0);
  let distance = found;
  do {
    while (at < size && count < TOKENS) {
      if (length) {
        // A longer match from the next byte on is worth a literal.
        const better = length < NO_NEED ? match(at + 1, length) : 0;
        if (!better) {
          tokens[count++] = length | (distance << 9);
          counts[257 + LENGTH_CODE[length]] += 1;
          distances[distanceCode(distance)] += 1;
          at += length;
          length = match(at, 0);
          distance = found;
          continue;
        }
        length = better;
        distance = found;
      }
      const wasBetter = length > 0;
      tokens[count++] = source[at];
      counts[source[at]] += 1;
      at += 1;
      if (!wasBetter) {
        length = match(at, 0);
        distance = found;
      }
    }
    writeBlock(out, tokens, count, counts, distances, source.subarray(start, at), at >= size);
    count = 0;
    start = at;
    counts.fill(0);
    distances.fill(0);
    if (at < size) await pause?.();
  } while (at < size);
  out.align();

  let [low, high] = [1, 0];
  for (let index = 0; index < size; ) {
    for (const end = Math.min(size, index + 3800); index < end; index += 1) {
      low += source[index];
      high += low;
    }
    low %= 65521;
    high %= 65521;
  }
  for (const byte of [high >> 8, high & 255, low >> 8, low & 255]) out.byte(byte);
  return out.bytes.subarray(0, out.length);
}
