// ZIP files with their compression, as much as Excel files need. React Native has no CompressionStream.
import { Bytes, decode, encodeInto, utf8 } from './bytes';
import { GridFileError, runNow, type Work } from './work';

const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const FARS = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const FAR_BITS = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

const CRC = Uint32Array.from({ length: 256 }, (_, byte) => {
  let code = byte;
  for (let bit = 0; bit < 8; bit++) code = code & 1 ? 0xedb88320 ^ (code >>> 1) : code >>> 1;
  return code;
});

const turned = (code: number, bits: number) => {
  let result = 0;
  for (let bit = 0; bit < bits; bit++) result |= ((code >> bit) & 1) << (bits - 1 - bit);
  return result;
};

/** Lengths of the fixed codes that every reader knows. */
const FIXED = Uint8Array.from({ length: 288 }, (_, sign) => (sign < 144 ? 8 : sign < 256 ? 9 : sign < 280 ? 7 : 8));
const FIXED_CODES = Uint16Array.from({ length: 288 }, (_, sign) => turned(sign < 144 ? 0x30 + sign : sign < 256 ? 0x190 + sign - 144 : sign < 280 ? sign - 256 : 0xc0 + sign - 280, FIXED[sign]));
const placeIn = (table: number[], size: number) => {
  const places = new Uint8Array(size);
  table.forEach((from, place) => places.fill(place, from, table[place + 1] ?? size));
  return places;
};
const LENGTH_PLACES = placeIn(LENGTHS, 259);
const NEAR_PLACES = placeIn(FARS, 32769);
const FAR_CODES = Uint8Array.from({ length: 30 }, (_, place) => turned(place, 5));

const WINDOW = 32768;
const NEW = 65536;
/** Earlier places that are compared: more is smaller and slower. */
const TRIES = 4;

/** Compresses what is written to it. */
class Deflater {
  readonly out = new Bytes(NEW);
  crc = -1;
  size = 0;
  private input = new Uint8Array(WINDOW + NEW);
  private have = 0;
  private from = 0;
  /** The place of `input[0]` in the whole file. */
  private base = 0;
  /** The last place of three bytes, plus one. */
  private head = new Int32Array(WINDOW);
  private before = new Int32Array(WINDOW);
  private bits = 0;
  private held = 0;

  write(text: string) {
    // In pieces that fit for sure, and never through the middle of a pair.
    for (let at = 0; at < text.length; ) {
      let end = Math.min(text.length, at + 16384);
      if (end < text.length && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800) end--;
      const part = at === 0 && end === text.length ? text : text.slice(at, end);
      if (this.have + part.length * 3 > this.input.length) this.pack(false);
      this.have = encodeInto(part, this.input, this.have);
      at = end;
    }
  }

  finish() {
    this.pack(true);
    if (this.held) this.put(0, 8 - this.held);
    return this.out;
  }

  private put(value: number, count: number) {
    this.bits |= value << this.held;
    this.held += count;
    while (this.held >= 8) {
      this.out.data[this.out.length++] = this.bits & 255;
      this.bits >>>= 8;
      this.held -= 8;
    }
  }

  private pack(last: boolean) {
    const { input, have, head, before, base } = this;
    this.out.room(((have - this.from) * 9) / 8 + 16);
    this.put(last ? 3 : 2, 3);
    let crc = this.crc;
    for (let at = this.from; at < have; at++) crc = CRC[(crc ^ input[at]) & 255] ^ (crc >>> 8);
    this.crc = crc;
    this.size += have - this.from;
    for (let at = this.from; at < have; ) {
      let length = 0;
      let far = 0;
      if (at + 2 < have) {
        const place = base + at;
        const sum = ((input[at] << 10) ^ (input[at + 1] << 5) ^ input[at + 2]) & (WINDOW - 1);
        let found = head[sum] - 1;
        before[place & (WINDOW - 1)] = head[sum];
        head[sum] = place + 1;
        const most = Math.min(258, have - at);
        for (let tries = TRIES; tries && found >= base && place - found <= WINDOW; tries--) {
          const old = found - base;
          if (input[old + length] === input[at + length]) {
            let same = 0;
            while (same < most && input[old + same] === input[at + same]) same++;
            if (same > length) {
              length = same;
              far = place - found;
              if (same === most) break;
            }
          }
          const next = before[found & (WINDOW - 1)] - 1;
          if (next >= found) break;
          found = next;
        }
      }
      if (length < 3) {
        this.put(FIXED_CODES[input[at]], FIXED[input[at]]);
        at++;
        continue;
      }
      const size = LENGTH_PLACES[length];
      this.put(FIXED_CODES[257 + size], FIXED[257 + size]);
      if (LENGTH_BITS[size]) this.put(length - LENGTHS[size], LENGTH_BITS[size]);
      const way = NEAR_PLACES[far];
      this.put(FAR_CODES[way], 5);
      if (FAR_BITS[way]) this.put(far - FARS[way], FAR_BITS[way]);
      const end = at + length;
      // Not every place in a repeat is worth remembering: tables repeat all the time.
      for (at++; at < end; at++) {
        if (at + 2 >= have || (length > 8 && at < end - 2)) continue;
        const sum = ((input[at] << 10) ^ (input[at + 1] << 5) ^ input[at + 2]) & (WINDOW - 1);
        before[(base + at) & (WINDOW - 1)] = head[sum];
        head[sum] = base + at + 1;
      }
    }
    this.put(0, 7);
    // The last 32 KB stay: what comes may repeat them.
    const gone = Math.max(0, have - WINDOW);
    input.copyWithin(0, gone, have);
    this.base += gone;
    this.have = this.from = have - gone;
  }
}

const numbers = (...pairs: [value: number, bytes: number][]) => {
  const out = new Uint8Array(pairs.reduce((sum, [, size]) => sum + size, 0));
  let at = 0;
  for (const [value, size] of pairs) for (let byte = 0; byte < size; byte++) out[at++] = (value / 2 ** (8 * byte)) & 255;
  return out;
};

/** Writes a ZIP, one file after the other. */
export class ZipWriter {
  private out = new Bytes(NEW);
  private list = new Bytes();
  private count = 0;
  private now: { name: Uint8Array; deflater: Deflater } | null = null;

  begin(name: string) {
    this.end();
    this.now = { name: utf8(name), deflater: new Deflater() };
  }

  write(text: string) {
    this.now!.deflater.write(text);
  }

  file(name: string, text: string) {
    this.begin(name);
    this.write(text);
  }

  private end() {
    if (!this.now) return;
    const { name, deflater } = this.now;
    this.now = null;
    const packed = deflater.finish();
    // 1 January 1980, the first day a ZIP knows: the same data gives the same file.
    const about: [number, number][] = [[20, 2], [0x0800, 2], [8, 2], [0, 2], [33, 2], [(deflater.crc ^ -1) >>> 0, 4], [packed.length, 4], [deflater.size, 4], [name.length, 2], [0, 2]];
    this.list.add(numbers([0x02014b50, 4], [20, 2], ...about, [0, 2], [0, 2], [0, 2], [0, 4], [this.out.length, 4]));
    this.list.add(name);
    this.out.add(numbers([0x04034b50, 4], ...about));
    this.out.add(name);
    this.out.add(packed.data.subarray(0, packed.length));
    this.count++;
  }

  finish(): Uint8Array {
    this.end();
    const from = this.out.length;
    this.out.add(this.list.data.subarray(0, this.list.length));
    this.out.add(numbers([0x06054b50, 4], [0, 4], [this.count, 2], [this.count, 2], [this.list.length, 4], [from, 4], [0, 2]));
    return this.out.whole();
  }
}

const damaged = () => new GridFileError('the file is damaged or not complete.', 'damaged');

/** For each next `bits` bits: the sign times 16, plus how many bits it takes. */
function tableOf(sizes: Uint8Array): { table: Uint16Array; bits: number } {
  const counts = new Uint16Array(16);
  for (const size of sizes) counts[size]++;
  counts[0] = 0;
  let bits = 15;
  while (bits > 1 && !counts[bits]) bits--;
  const next = new Uint16Array(17);
  for (let size = 1; size < 16; size++) next[size + 1] = (next[size] + counts[size]) << 1;
  const table = new Uint16Array(1 << bits);
  sizes.forEach((size, sign) => {
    if (!size) return;
    const code = next[size]++;
    if (code >= 1 << size) throw damaged();
    for (let at = turned(code, size); at < table.length; at += 1 << size) table[at] = (sign << 4) | size;
  });
  return { table, bits };
}

const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
let fixed: { signs: ReturnType<typeof tableOf>; fars: ReturnType<typeof tableOf> } | undefined;

/** Opens compressed bytes that become exactly `size` bytes. */
export function* inflate(input: Uint8Array, size: number): Work<Uint8Array> {
  const out = new Uint8Array(size);
  let at = 0;
  let have = 0;
  let bits = 0;
  let held = 0;
  const need = (count: number) => {
    while (held < count) {
      if (at > input.length + 4) throw damaged();
      bits |= (input[at++] ?? 0) << held;
      held += 8;
    }
  };
  const take = (count: number) => {
    if (!count) return 0;
    need(count);
    const value = bits & ((1 << count) - 1);
    bits >>>= count;
    held -= count;
    return value;
  };
  const sign = ({ table, bits: most }: ReturnType<typeof tableOf>) => {
    need(most);
    const found = table[bits & ((1 << most) - 1)];
    if (!found) throw damaged();
    bits >>>= found & 15;
    held -= found & 15;
    return found >> 4;
  };
  for (let last = 0; !last; ) {
    last = take(1);
    const kind = take(2);
    if (kind === 3) throw damaged();
    if (kind === 0) {
      take(held & 7);
      const length = take(16);
      take(16);
      // Whole bytes that were already taken.
      at -= held >> 3;
      bits = held = 0;
      if (at + length > input.length || have + length > size) throw damaged();
      out.set(input.subarray(at, at + length), have);
      at += length;
      have += length;
      yield have / size;
      continue;
    }
    let tables = fixed;
    if (kind === 1) tables = fixed ??= { signs: tableOf(FIXED), fars: tableOf(new Uint8Array(32).fill(5)) };
    else {
      const signs = take(5) + 257;
      const fars = take(5) + 1;
      const codes = take(4) + 4;
      const small = new Uint8Array(19);
      for (let index = 0; index < codes; index++) small[ORDER[index]] = take(3);
      const by = tableOf(small);
      const sizes = new Uint8Array(signs + fars);
      for (let index = 0; index < sizes.length; ) {
        const code = sign(by);
        if (code < 16) {
          sizes[index++] = code;
          continue;
        }
        const value = code === 16 ? sizes[index - 1] : 0;
        const times = code === 16 ? 3 + take(2) : code === 17 ? 3 + take(3) : 11 + take(7);
        if (value === undefined || index + times > sizes.length) throw damaged();
        sizes.fill(value, index, (index += times));
      }
      tables = { signs: tableOf(sizes.subarray(0, signs)), fars: tableOf(sizes.subarray(signs)) };
    }
    const { signs, fars } = tables!;
    for (let pause = have + NEW; ; ) {
      const code = sign(signs);
      if (code < 256) {
        if (have >= size) throw damaged();
        out[have++] = code;
      } else if (code === 256) break;
      else {
        const place = code - 257;
        if (place > 28) throw damaged();
        const length = LENGTHS[place] + take(LENGTH_BITS[place]);
        const way = sign(fars);
        if (way > 29) throw damaged();
        const far = FARS[way] + take(FAR_BITS[way]);
        if (far > have || have + length > size) throw damaged();
        for (let end = have + length; have < end; have++) out[have] = out[have - far];
      }
      if (have >= pause) {
        pause = have + NEW;
        yield have / size;
      }
    }
  }
  if (have !== size) throw damaged();
  return out;
}

export interface Zip {
  has: (name: string) => boolean;
  /** The text of a file in it. */
  text: (name: string) => Work<string | undefined>;
  names: string[];
}

/** Opens a ZIP. Nothing is unpacked before it is asked for. */
export function openZip(data: Uint8Array, maxUnpacked: number): Zip {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let end = data.length - 22;
  while (end >= 0 && end > data.length - 65558 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || view.getUint32(end, true) !== 0x06054b50) throw data[0] === 0x50 && data[1] === 0x4b ? damaged() : new GridFileError('this is no Excel file.', 'not-excel');
  const files = new Map<string, { method: number; from: number; packed: number; size: number }>();
  const names: string[] = [];
  let left = maxUnpacked;
  try {
    let at = view.getUint32(end + 16, true);
    for (let count = view.getUint16(end + 10, true); count; count--) {
      if (view.getUint32(at, true) !== 0x02014b50) throw damaged();
      const name = runNow(decode(data.subarray(at + 46, at + 46 + view.getUint16(at + 28, true)), true))!;
      const local = view.getUint32(at + 42, true);
      const packed = view.getUint32(at + 20, true);
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (from + packed > data.length) throw damaged();
      names.push(name);
      // Programs do not agree on capitals.
      files.set(name.toLowerCase(), { method: view.getUint16(at + 10, true), from, packed, size: view.getUint32(at + 24, true) });
      at += 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
    }
  } catch {
    throw damaged();
  }
  return {
    names,
    has: (name) => files.has(name.toLowerCase()),
    *text(name) {
      const file = files.get(name.toLowerCase());
      if (!file) return undefined;
      // A few KB can say that they become gigabytes.
      if (file.size > left) throw new GridFileError('the file is too large when it is unpacked.', 'too-large');
      left -= file.size;
      const packed = data.subarray(file.from, file.from + file.packed);
      if (file.method !== 0 && file.method !== 8) throw damaged();
      const bytes = file.method ? yield* inflate(packed, file.size) : packed;
      return (yield* decode(bytes, true))!;
    },
  };
}
