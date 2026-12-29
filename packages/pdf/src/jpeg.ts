/**
 * The pixels of JPEG photos, for SVG filters. In a PDF a JPEG goes in as it is; only a filter that changes its pixels has
 * to look inside. Baseline and progressive files, in grey, colour and for print.
 */

import type { Raster } from './image.js';
import { cos } from './steady.js';

const ORDER = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];

/** Codes of up to 16 bits, looked up by the next 16: the length in the high byte, the value in the low one. */
type Codes = Uint16Array;

interface Part {
  id: number;
  /** How many blocks across and down in each group of blocks. */
  across: number;
  down: number;
  quantities: Uint16Array | undefined;
  table: number;
  columns: number;
  rows: number;
  /** Blocks that hold some of the picture; a part on its own has only these. */
  own: [number, number];
  data: Int16Array;
  last: number;
  dc?: Codes;
  ac?: Codes;
}

/** Cosines of the inverse transform, without the digits browsers differ in. */
const COSINES = Float64Array.from({ length: 64 }, (_, index) => {
  const [place, wave] = [index >> 3, index & 7];
  return Math.fround((wave ? 0.5 : Math.SQRT1_2 / 2) * cos(((2 * place + 1) * wave * Math.PI) / 16));
});

export function readJpegPixels(bytes: Uint8Array, room: (width: number, height: number) => void): Raster {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const quantities: Uint16Array[] = [];
  const codes: Codes[][] = [[], []];
  let [width, height, interval, adobe] = [0, 0, 0, -1];
  let progressive = false;
  let parts: Part[] = [];
  let [most, tallest] = [1, 1];
  let at = 2;
  const cut = () => new Error('cut short');

  const scan = (chosen: Part[], from: number, to: number, high: number, low: number) => {
    let [held, count, runs] = [0, 0, 0];
    const bit = () => {
      if (!count) {
        // Past the end of the data there are only zeros, as in other programs.
        held = at < bytes.length ? bytes[at] : 0;
        if (held === 255 && bytes[at + 1] !== 0) held = 0;
        else at += held === 255 ? 2 : 1;
        count = 8;
      }
      count -= 1;
      return (held >> count) & 1;
    };
    const take = (bits: number) => {
      let value = 0;
      for (let index = 0; index < bits; index += 1) value = (value << 1) | bit();
      return value;
    };
    const signed = (bits: number) => {
      if (!bits) return 0;
      const value = take(bits);
      return value < 1 << (bits - 1) ? value - (1 << bits) + 1 : value;
    };
    const symbol = (table: Codes | undefined) => {
      if (!table) throw new Error('no codes');
      let code = 0;
      for (let length = 1; length <= 16; length += 1) {
        code = (code << 1) | bit();
        const entry = table[code << (16 - length)];
        if (entry >> 8 === length) return entry & 255;
      }
      return 0;
    };
    const block = (part: Part, start: number) => {
      const { data } = part;
      if (!progressive) {
        data[start] = part.last += signed(symbol(part.dc) & 15);
        for (let k = 1; k < 64; k += 1) {
          const value = symbol(part.ac);
          const [run, size] = [value >> 4, value & 15];
          if (!size) {
            if (run < 15) return;
            k += 15;
            continue;
          }
          k += run;
          if (k > 63) return;
          data[start + ORDER[k]] = signed(size);
        }
        return;
      }
      if (!from) {
        if (!high) data[start] = (part.last += signed(symbol(part.dc) & 15)) * (1 << low);
        else if (bit()) data[start] |= 1 << low;
        return;
      }
      if (!high) {
        if (runs) {
          runs -= 1;
          return;
        }
        for (let k = from; k <= to; k += 1) {
          const value = symbol(part.ac);
          const [run, size] = [value >> 4, value & 15];
          if (!size) {
            if (run < 15) {
              runs = (1 << run) - 1 + take(run);
              return;
            }
            k += 15;
            continue;
          }
          k += run;
          if (k > 63) return;
          data[start + ORDER[k]] = signed(size) * (1 << low);
        }
        return;
      }
      // One more bit for what is there already, and new ones in between.
      const one = 1 << low;
      const refine = (place: number) => {
        if (bit() && !(data[place] & one)) data[place] += data[place] < 0 ? -one : one;
      };
      let k = from;
      if (!runs) {
        for (; k <= to; k += 1) {
          const value = symbol(part.ac);
          let run = value >> 4;
          let fresh = 0;
          if (value & 15) fresh = bit() ? one : -one;
          else if (run < 15) {
            runs = (1 << run) + take(run);
            break;
          }
          for (; k <= to; k += 1) {
            const place = start + ORDER[k];
            if (data[place]) refine(place);
            else if (run === 0) {
              if (fresh) data[place] = fresh;
              break;
            } else run -= 1;
          }
        }
      }
      if (runs) {
        for (; k <= to; k += 1) if (data[start + ORDER[k]]) refine(start + ORDER[k]);
        runs -= 1;
      }
    };
    const alone = chosen.length === 1 ? chosen[0] : undefined;
    const [columns, rows] = alone ? alone.own : [Math.ceil(width / (8 * most)), Math.ceil(height / (8 * tallest))];
    for (let unit = 0; unit < columns * rows; unit += 1) {
      if (interval && unit && unit % interval === 0) {
        [count, runs] = [0, 0];
        for (const part of chosen) part.last = 0;
        // Look for the mark where the next stretch starts.
        while (at + 1 < bytes.length && !(bytes[at] === 255 && bytes[at + 1] !== 0 && bytes[at + 1] !== 255)) at += 1;
        if (bytes[at + 1] >= 0xd0 && bytes[at + 1] <= 0xd7) at += 2;
      }
      if (at >= bytes.length && !count) return;
      const [column, row] = [unit % columns, Math.floor(unit / columns)];
      if (alone) block(alone, (row * alone.columns + column) * 64);
      else for (const part of chosen) for (let v = 0; v < part.down; v += 1) for (let h = 0; h < part.across; h += 1) block(part, ((row * part.down + v) * part.columns + column * part.across + h) * 64);
    }
  };

  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 255 || bytes[at + 1] === 255 || !bytes[at + 1]) {
      at += 1;
      continue;
    }
    const marker = bytes[at + 1];
    if (marker === 0xd9) break;
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
      continue;
    }
    const end = at + 2 + view.getUint16(at + 2);
    let p = at + 4;
    at = end;
    if (marker === 0xdb) {
      while (p < end) {
        const info = bytes[p++];
        const table = (quantities[info & 3] = new Uint16Array(64));
        for (let k = 0; k < 64; k += 1) {
          table[ORDER[k]] = info >> 4 ? view.getUint16(p) : view.getUint8(p);
          p += info >> 4 ? 2 : 1;
        }
      }
    } else if (marker === 0xc4) {
      while (p + 17 <= end) {
        const info = bytes[p];
        const table = new Uint16Array(65536);
        let [code, value] = [0, p + 17];
        for (let length = 1; length <= 16; length += 1) {
          for (let left = bytes[p + length]; left > 0; left -= 1) {
            table.fill((length << 8) | bytes[value++], code << (16 - length), (code + 1) << (16 - length));
            code += 1;
          }
          code <<= 1;
        }
        codes[(info >> 4) & 1][info & 3] = table;
        p = value;
      }
    } else if (marker === 0xdd) interval = view.getUint16(p);
    else if (marker === 0xee && String.fromCharCode(...bytes.subarray(p, p + 5)) === 'Adobe') adobe = bytes[p + 11];
    else if (marker >= 0xc0 && marker <= 0xc2) {
      if (parts.length || bytes[p] !== 8) throw new Error('unsupported');
      progressive = marker === 0xc2;
      [height, width] = [view.getUint16(p + 1), view.getUint16(p + 3)];
      if (!width || !height) throw new Error('no size');
      room(width, height);
      const list = Array.from({ length: bytes[p + 5] }, (_, index) => p + 6 + index * 3);
      if (![1, 3, 4].includes(list.length)) throw new Error('unsupported');
      const share = (place: number) => [bytes[place + 1] >> 4, bytes[place + 1] & 15];
      most = Math.max(...list.map((place) => share(place)[0]));
      tallest = Math.max(...list.map((place) => share(place)[1]));
      if (!list.every((place) => share(place).every((value) => value >= 1 && value <= 4))) throw new Error('damaged');
      parts = list.map((place) => {
        const [across, down] = share(place);
        const [columns, rows] = [Math.ceil(width / (8 * most)) * across, Math.ceil(height / (8 * tallest)) * down];
        const own: [number, number] = [Math.ceil(Math.ceil((width * across) / most) / 8), Math.ceil(Math.ceil((height * down) / tallest) / 8)];
        return { id: bytes[place], across, down, table: bytes[place + 2] & 3, quantities: undefined, columns, rows, own, data: new Int16Array(columns * rows * 64), last: 0 };
      });
    } else if (marker > 0xc2 && marker < 0xd0 && marker !== 0xc8 && marker !== 0xcc) throw new Error('unsupported');
    else if (marker === 0xda) {
      const chosen: Part[] = [];
      for (let index = 0; index < bytes[p]; index += 1) {
        const part = parts.find(({ id }) => id === bytes[p + 1 + index * 2]);
        if (!part) throw new Error('damaged');
        const tables = bytes[p + 2 + index * 2];
        part.dc = codes[0][(tables >> 4) & 3];
        part.ac = codes[1][tables & 3];
        part.last = 0;
        // Tables may change between scans; the first ones are this part's.
        part.quantities ??= quantities[part.table];
        chosen.push(part);
      }
      p += 1 + bytes[p] * 2;
      if (chosen.length) scan(chosen, bytes[p], Math.min(63, bytes[p + 1]), bytes[p + 2] >> 4, bytes[p + 2] & 15);
    }
  }
  if (!parts.length || parts.some((part) => !part.quantities)) throw cut();

  const planes = parts.map(plane);
  const out = new Uint8Array(width * height * 4);
  const samples = parts.map((part, index) => upscaled(part, planes[index], width, height, most, tallest));
  const byte = (value: number) => (value < 0 ? 0 : value > 255 ? 255 : Math.round(value));
  const ids = parts.map((part) => part.id).join();
  const mixed = parts.length === 3 ? adobe !== 0 && ids !== '82,71,66' : parts.length === 4 && adobe === 2;
  for (let place = 0; place < width * height; place += 1) {
    let [r, g, b] = [samples[0][place], samples[0][place], samples[0][place]];
    if (parts.length > 1) {
      [g, b] = [samples[1][place], samples[2][place]];
      if (mixed) [r, g, b] = [r + 1.402 * (b - 128), r - 0.344136 * (g - 128) - 0.714136 * (b - 128), r + 1.772 * (g - 128)];
    }
    if (parts.length === 4) {
      // Print colours; programs that say who they are write them the other way around.
      const black = adobe >= 0 ? samples[3][place] / 255 : 1 - samples[3][place] / 255;
      [r, g, b] = [r, g, b].map((value) => (adobe >= 0 ? byte(value) : 255 - byte(value)) * black);
    }
    out[place * 4] = byte(r);
    out[place * 4 + 1] = byte(g);
    out[place * 4 + 2] = byte(b);
    out[place * 4 + 3] = 255;
  }
  return { width, height, data: out };
}

/** The samples of a part, from its waves. */
function plane({ data, quantities, columns, rows }: Part): Uint8Array {
  const out = new Uint8Array(columns * rows * 64);
  const [waves, half] = [new Float64Array(64), new Float64Array(64)];
  for (let block = 0; block < columns * rows; block += 1) {
    const from = block * 64;
    const place = Math.floor(block / columns) * columns * 64 + (block % columns) * 8;
    let flat = true;
    for (let k = 0; k < 64; k += 1) {
      waves[k] = data[from + k] * quantities![k];
      if (k && waves[k]) flat = false;
    }
    if (flat) {
      const value = Math.max(0, Math.min(255, Math.round(waves[0] / 8 + 128)));
      for (let y = 0; y < 8; y += 1) out.fill(value, place + y * columns * 8, place + y * columns * 8 + 8);
      continue;
    }
    for (let row = 0; row < 8; row += 1) {
      for (let x = 0; x < 8; x += 1) {
        let sum = 0;
        for (let u = 0; u < 8; u += 1) sum += waves[row * 8 + u] * COSINES[x * 8 + u];
        half[row * 8 + x] = sum;
      }
    }
    for (let x = 0; x < 8; x += 1) {
      for (let y = 0; y < 8; y += 1) {
        let sum = 0;
        for (let v = 0; v < 8; v += 1) sum += half[v * 8 + x] * COSINES[y * 8 + v];
        out[place + y * columns * 8 + x] = Math.max(0, Math.min(255, Math.round(sum + 128)));
      }
    }
  }
  return out;
}

/** Colours are often kept at half the size; between their places they change evenly. */
function upscaled({ across, down, columns, own }: Part, samples: Uint8Array, width: number, height: number, most: number, tallest: number): Float32Array | Uint8Array {
  const stride = columns * 8;
  const out = new Float32Array(width * height);
  if (across === most && down === tallest) {
    for (let y = 0; y < height; y += 1) out.set(samples.subarray(y * stride, y * stride + width), y * width);
    return out;
  }
  const [shareX, shareY] = [across / most, down / tallest];
  const [lastX, lastY] = [Math.min(own[0] * 8, Math.ceil(width * shareX)) - 1, Math.min(own[1] * 8, Math.ceil(height * shareY)) - 1];
  for (let y = 0; y < height; y += 1) {
    const sy = Math.max(0, Math.min(lastY, (y + 0.5) * shareY - 0.5));
    const top = Math.floor(sy);
    const below = Math.min(lastY, top + 1);
    for (let x = 0; x < width; x += 1) {
      const sx = Math.max(0, Math.min(lastX, (x + 0.5) * shareX - 0.5));
      const left = Math.floor(sx);
      const right = Math.min(lastX, left + 1);
      const [fx, fy] = [sx - left, sy - top];
      const a = samples[top * stride + left] * (1 - fx) + samples[top * stride + right] * fx;
      const b = samples[below * stride + left] * (1 - fx) + samples[below * stride + right] * fx;
      out[y * width + x] = a * (1 - fy) + b * fy;
    }
  }
  return out;
}
