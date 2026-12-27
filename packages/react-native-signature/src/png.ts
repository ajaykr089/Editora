import type { Outline } from './outline';

/** A picture being painted: red, green, blue and alpha of each pixel, one byte each. */
export interface Canvas { width: number; height: number; data: Uint8Array }

/** Fills the shapes of one stroke with one color. How much of each pixel they cover is worked out exactly, so edges are smooth. */
export function paint(canvas: Canvas, { polygons, circles }: Outline, [red, green, blue, alpha]: readonly number[], scale: number, x0: number, y0: number): void {
  const { width, height, data } = canvas;
  const shapes = polygons.map((polygon) => polygon.map((value, i) => (value - (i % 2 ? y0 : x0)) * scale));
  for (const { x, y, r } of circles) {
    const [cx, cy, radius] = [(x - x0) * scale, (y - y0) * scale, r * scale];
    const sides = Math.max(12, Math.min(180, Math.ceil(5 * Math.sqrt(radius)) * 4));
    const shape: number[] = [];
    for (let i = 0; i < sides; i++) shape.push(cx + radius * Math.cos((i / sides) * 2 * Math.PI), cy + radius * Math.sin((i / sides) * 2 * Math.PI));
    shapes.push(shape);
  }
  let [top, bottom, left, right] = [height, 0, width, 0];
  for (const shape of shapes) {
    for (let i = 0; i < shape.length; i += 2) {
      left = Math.min(left, shape[i]);
      right = Math.max(right, shape[i]);
      top = Math.min(top, shape[i + 1]);
      bottom = Math.max(bottom, shape[i + 1]);
    }
  }
  left = Math.max(0, Math.floor(left));
  top = Math.max(0, Math.floor(top));
  right = Math.min(width, Math.ceil(right));
  bottom = Math.min(height, Math.ceil(bottom));
  if (left >= right || top >= bottom) return;
  const [wide, high] = [right - left, bottom - top];
  // For each pixel, how much more is covered than in the one before it.
  const row = wide + 2;
  const cover = new Float32Array(row * high);
  // In each row, where the ink begins and where nothing more comes.
  const first = new Int32Array(high).fill(wide);
  const last = new Int32Array(high);
  const inside = (ax: number, ay: number, bx: number, by: number) => {
    if (ay === by) return;
    const sign = ay < by ? 1 : -1;
    if (sign < 0) [ax, ay, bx, by] = [bx, by, ax, ay];
    const slope = (bx - ax) / (by - ay);
    const [from, to] = [Math.max(0, ay), Math.min(high, by)];
    for (let y = Math.floor(from); y < to; y++) {
      const [y1, y2] = [Math.max(y, from), Math.min(y + 1, to)];
      const part = (y2 - y1) * sign;
      if (!part) continue;
      let [x1, x2] = [ax + (y1 - ay) * slope, ax + (y2 - ay) * slope];
      if (x1 > x2) [x1, x2] = [x2, x1];
      const at = y * row;
      const start = Math.floor(x1);
      if (start < first[y]) first[y] = start;
      if (x2 + 1 > last[y]) last[y] = Math.ceil(x2) + 1;
      if (x2 <= start + 1) {
        const middle = (x1 + x2) / 2 - start;
        cover[at + start] += part * (1 - middle);
        cover[at + start + 1] += part * middle;
        if (start + 2 > last[y]) last[y] = start + 2;
        continue;
      }
      const each = 1 / (x2 - x1);
      let before = 0;
      for (let x = start; x < x2; x++) {
        // The area left of the line, in this pixel and those before it.
        const [l, r] = [Math.max(x, x1), Math.min(x + 1, x2)];
        const area = (r - l) * each * (x + 1 - (l + r) / 2) + Math.max(0, l - x1) * each;
        cover[at + x] += part * (area - before);
        before = area;
      }
      cover[at + Math.ceil(x2)] += part * (1 - before);
    }
  };
  // Beyond the sides a line only counts for its height.
  const line = (ax: number, ay: number, bx: number, by: number) => {
    const cuts = [0, 1];
    for (const side of [0, wide]) if (ax < side !== bx < side) cuts.push((side - ax) / (bx - ax));
    cuts.sort((a, b) => a - b);
    const within = (x: number) => Math.min(wide, Math.max(0, x));
    for (let i = 1; i < cuts.length; i++) {
      const [s, t] = [cuts[i - 1], cuts[i]];
      inside(within(ax + (bx - ax) * s), ay + (by - ay) * s, within(ax + (bx - ax) * t), ay + (by - ay) * t);
    }
  };
  for (const shape of shapes) {
    for (let i = 0, from = shape.length - 2; i < shape.length; from = i, i += 2) line(shape[from] - left, shape[from + 1] - top, shape[i] - left, shape[i + 1] - top);
  }
  for (let y = 0; y < high; y++) {
    let sum = 0;
    for (let x = first[y], end = Math.min(wide, last[y]); x < end; x++) {
      sum += cover[y * row + x];
      const over = Math.min(1, Math.abs(sum)) * alpha;
      if (over < 0.002) continue;
      const at = ((y + top) * width + x + left) * 4;
      if (over > 0.998 || !data[at + 3]) {
        data[at] = red;
        data[at + 1] = green;
        data[at + 2] = blue;
        data[at + 3] = over * 255 + 0.5;
        continue;
      }
      const under = (data[at + 3] / 255) * (1 - over);
      const all = over + under;
      data[at] = (red * over + data[at] * under) / all + 0.5;
      data[at + 1] = (green * over + data[at + 1] * under) / all + 0.5;
      data[at + 2] = (blue * over + data[at + 2] * under) / all + 0.5;
      data[at + 3] = all * 255 + 0.5;
    }
  }
}

const LENGTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];

/**
 * The rows of a picture as zlib data, each with the 0 in front that PNG wants. Looks for repeats only one pixel and one row
 * back, which is where a drawing has them, and goes by whole pixels: most are empty, and a phone has to be done in a moment.
 */
function deflate({ width, height, data }: Canvas): Uint8Array {
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const row = width * 4 + 1;
  let out = new Uint8Array(Math.max(1024, data.length >> 4));
  let size = 0;
  let bits = 0;
  let held = 0;
  const put = (value: number, count: number) => {
    bits |= value << held;
    held += count;
    while (held >= 8) {
      if (size === out.length) {
        const more = new Uint8Array(size * 2);
        more.set(out);
        out = more;
      }
      out[size++] = bits & 255;
      bits >>>= 8;
      held -= 8;
    }
  };
  // Codes are written from their first bit, all other numbers from their last.
  const code = (value: number, count: number) => {
    let turned = 0;
    for (let i = 0; i < count; i++) turned |= ((value >> i) & 1) << (count - 1 - i);
    put(turned, count);
  };
  const symbol = (value: number) => {
    if (value < 144) code(48 + value, 8);
    else if (value < 256) code(256 + value, 9);
    else if (value < 280) code(value - 256, 7);
    else code(value - 88, 8);
  };
  const distance = (back: number) => {
    if (back <= 4) return code(back - 1, 5);
    const extra = Math.floor(Math.log2(back - 1)) - 1;
    const half = ((back - 1) >> extra) & 1;
    code(2 * extra + 2 + half, 5);
    put(back - 1 - ((2 + half) << extra), extra);
  };
  /** The same bytes again as `back` bytes before. */
  const repeat = (count: number, back: number) => {
    while (count) {
      // No less than 3 may be left over.
      const now = count > 260 ? 258 : count > 258 ? count - 3 : count;
      let index = LENGTHS.length - 1;
      while (LENGTHS[index] > now) index--;
      symbol(257 + index);
      const extra = index < 8 || index === 28 ? 0 : (index >> 2) - 1;
      put(now - LENGTHS[index], extra);
      distance(back);
      count -= now;
    }
  };
  const above = row <= 32768;
  put(0x78, 8);
  put(0x01, 8);
  put(1, 1);
  put(1, 2);
  let [a, b] = [1, 0];
  for (let y = 0; y < height; y++) {
    const start = y * width;
    const end = start + width;
    // How many pixels from here are as in the row above.
    const likeAbove = (from: number) => {
      let to = from;
      while (to < end && pixels[to] === pixels[to - width]) to++;
      return to - from;
    };
    let same = above && y ? likeAbove(start) : 0;
    if (same === width) repeat(row, row);
    else {
      symbol(0);
      for (let i = start; i < end; ) {
        if (i > start && above && y) same = likeAbove(i);
        let run = i;
        if (i > start) while (run < end && pixels[run] === pixels[run - 1]) run++;
        run -= i;
        // At the edge of a line only how solid it is differs.
        const alike = (k: number, back: number) => data[k] === data[k - back] && data[k + 1] === data[k + 1 - back] && data[k + 2] === data[k + 2 - back];
        const most = Math.max(run, same);
        const next = i + most;
        let back = run >= same && i > start ? 4 : row - 1;
        let more = next < end && (back === 4 || (above && y > 0)) && alike(next * 4, back);
        if (!most && !more && back === 4 && above && y) {
          back = row - 1;
          more = alike(next * 4, back);
        }
        if (most || more) repeat(4 * most + (more ? 3 : 0), back === 4 ? 4 : row);
        if (next < end) {
          if (!more) for (let k = next * 4; k < next * 4 + 3; k++) symbol(data[k]);
          symbol(data[next * 4 + 3]);
        }
        i = next + 1;
      }
    }
    // The checksum. Empty pixels only count for their number.
    b += a;
    let empty = 0;
    for (let i = start, k = start * 4; i < end; i++, k += 4) {
      if (!pixels[i]) {
        empty++;
        continue;
      }
      b = (b + 4 * a * (empty + 1) + 4 * data[k] + 3 * data[k + 1] + 2 * data[k + 2] + data[k + 3]) % 65521;
      a = (a + data[k] + data[k + 1] + data[k + 2] + data[k + 3]) % 65521;
      empty = 0;
    }
    b = (b + 4 * a * empty) % 65521;
  }
  symbol(256);
  if (held) put(0, 8 - held);
  for (const byte of [b >> 8, b & 255, a >> 8, a & 255]) put(byte, 8);
  return out.subarray(0, size);
}

let table: Uint32Array | undefined;
function check(data: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let value = i;
      for (let k = 0; k < 8; k++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      table[i] = value >>> 0;
    }
  }
  let sum = 0xffffffff;
  for (let i = 0; i < data.length; i++) sum = table[(sum ^ data[i]) & 255] ^ (sum >>> 8);
  return (sum ^ 0xffffffff) >>> 0;
}

const word = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
function chunk(name: string, data: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(data.length + 12);
  out.set(word(data.length));
  for (let i = 0; i < 4; i++) out[4 + i] = name.charCodeAt(i);
  out.set(data, 8);
  out.set(word(check(out.subarray(4, data.length + 8))), data.length + 8);
  return out;
}

/** `perInch` tells other programs how large to show the picture. */
export function encode(canvas: Canvas, perInch: number): Uint8Array {
  const { width, height } = canvas;
  const perMeter = word(Math.round(perInch / 0.0254));
  const parts = [
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', [...word(width), ...word(height), 8, 6, 0, 0, 0]),
    chunk('pHYs', [...perMeter, ...perMeter, 1]),
    chunk('IDAT', deflate(canvas)),
    chunk('IEND', []),
  ];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function base64(bytes: Uint8Array): string {
  const parts: string[] = [];
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    out += LETTERS[a >> 2] + LETTERS[((a & 3) << 4) | ((b ?? 0) >> 4)] + (b === undefined ? '=' : LETTERS[((b & 15) << 2) | ((c ?? 0) >> 6)]) + (c === undefined ? '=' : LETTERS[c & 63]);
    if (out.length > 8192) {
      parts.push(out);
      out = '';
    }
  }
  return parts.join('') + out;
}
