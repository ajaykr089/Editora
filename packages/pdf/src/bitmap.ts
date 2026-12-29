/** GIF and BMP pictures, read here so that they come out the same in every browser and in Node. */

import { ImageError, type Raster } from './image.js';

const damaged = () => new ImageError('damaged');

/** The first frame, on a canvas of the picture's size. */
export function readGif(bytes: Uint8Array, room: (width: number, height: number) => void): Raster {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const short = (at: number) => view.getUint16(at, true);
  let [width, height] = [short(6), short(8)];
  const table = (flags: number, at: number) => (flags & 0x80 ? bytes.subarray(at, at + 3 * (2 << (flags & 7))) : undefined);
  const shared = table(bytes[10], 13);
  let at = 13 + (shared?.length ?? 0);
  let clear = -1;
  const skip = () => {
    while (bytes[at]) at += bytes[at] + 1;
    at += 1;
  };
  while (bytes[at] === 0x21) {
    // An extension; one of them says which colour is no colour.
    if (bytes[at + 1] === 0xf9) clear = bytes[at + 3] & 1 ? bytes[at + 6] : -1;
    at += 2;
    skip();
  }
  if (bytes[at] !== 0x2c) throw damaged();
  const [left, top, wide, tall] = [short(at + 1), short(at + 3), short(at + 5), short(at + 7)];
  const flags = bytes[at + 9];
  // Some files give no size, or one that is too small for the frame.
  width = Math.max(width, left + wide);
  height = Math.max(height, top + tall);
  if (!wide || !tall) throw damaged();
  room(width, height);
  const colors = table(flags, at + 10) ?? shared;
  if (!colors) throw damaged();
  at += 10 + (flags & 0x80 ? colors.length : 0);

  const smallest = bytes[at++];
  if (smallest < 1 || smallest > 11) throw damaged();
  const pixels = new Uint8Array(wide * tall);
  const empty = new Uint8Array(pixels.length).fill(1);
  const [reset, end] = [1 << smallest, (1 << smallest) + 1];
  const [before, last, first, long] = [new Uint16Array(4096), new Uint8Array(4096), new Uint8Array(4096), new Uint16Array(4096)];
  for (let code = 0; code < reset; code += 1) {
    last[code] = first[code] = code;
    long[code] = 1;
  }
  let [size, next, previous, held, count, done] = [smallest + 1, end + 1, -1, 0, 0, 0];
  reading: for (let block = bytes[at++]; block && at < bytes.length; block = bytes[at++]) {
    for (const stop = Math.min(bytes.length, at + block); at < stop; at += 1) {
      held |= bytes[at] << count;
      count += 8;
      while (count >= size) {
        const code = held & ((1 << size) - 1);
        held >>>= size;
        count -= size;
        if (code === end) break reading;
        if (code === reset) {
          [size, next, previous] = [smallest + 1, end + 1, -1];
          continue;
        }
        if (code > next || (code === next && previous < 0)) break reading;
        if (previous >= 0 && next < 4096) {
          before[next] = previous;
          first[next] = first[previous];
          last[next] = first[code === next ? previous : code];
          long[next] = long[previous] + 1;
          next += 1;
          if (next === 1 << size && size < 12) size += 1;
        }
        // Written from its end to its start.
        for (let place = done + long[code] - 1, one = code; place >= done; place -= 1, one = before[one]) {
          if (place < pixels.length) {
            pixels[place] = last[one];
            empty[place] = 0;
          }
        }
        done += long[code];
        previous = code;
        if (done >= pixels.length) break reading;
      }
    }
  }
  if (!done) throw damaged();

  const data = new Uint8Array(width * height * 4);
  const rows: number[] = [];
  if (flags & 0x40) for (const [from, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let row = from; row < tall; row += step) rows.push(row);
  for (let y = 0; y < tall; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      const from = y * wide + x;
      const color = pixels[from];
      if (color === clear || empty[from]) continue;
      const to = ((top + (rows[y] ?? y)) * width + left + x) * 4;
      for (let part = 0; part < 3; part += 1) data[to + part] = colors[color * 3 + part] ?? 0;
      data[to + 3] = 255;
    }
  }
  return { width, height, data };
}

export function readBmp(bytes: Uint8Array, room: (width: number, height: number) => void): Raster {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const header = view.getUint32(14, true);
  const old = header === 12;
  const width = old ? view.getUint16(18, true) : view.getInt32(18, true);
  const tall = old ? view.getInt16(20, true) : view.getInt32(22, true);
  const height = Math.abs(tall);
  const depth = view.getUint16(old ? 24 : 28, true);
  const packing = old ? 0 : view.getUint32(30, true);
  if (width <= 0 || !height) throw damaged();
  // JPEG and PNG inside a BMP are for printers only.
  if (![1, 4, 8, 16, 24, 32].includes(depth) || ![0, 1, 2, 3, 6].includes(packing)) throw new ImageError('unsupported:image/bmp');
  room(width, height);
  const start = view.getUint32(10, true);
  const data = new Uint8Array(width * height * 4);
  /** Rows start at the bottom, unless the height is negative. */
  const row = (y: number) => (tall < 0 ? y : height - 1 - y) * width * 4;

  const masks = packing === 3 || packing === 6;
  const palette = 14 + header + (masks && header === 40 ? (packing === 6 ? 16 : 12) : 0);
  const each = old ? 3 : 4;
  const colors = depth <= 8 ? bytes.subarray(palette, Math.min(palette + each * ((old ? 0 : view.getUint32(46, true)) || 1 << depth), start > palette ? start : bytes.length)) : undefined;
  const show = (to: number, color: number) => {
    for (let part = 0; part < 3; part += 1) data[to + part] = colors![color * each + 2 - part] ?? 0;
    data[to + 3] = 255;
  };

  if (packing === 1 || packing === 2) {
    // Runs of a colour. What they jump over stays empty.
    const half = packing === 2;
    let [x, y, at] = [0, 0, start];
    const put = (color: number) => {
      if (x < width && y < height) show(row(y) + x * 4, color);
      x += 1;
    };
    while (at + 1 < bytes.length && y < height) {
      const [count, value] = [bytes[at], bytes[at + 1]];
      at += 2;
      if (count) for (let index = 0; index < count; index += 1) put(half ? (index & 1 ? value & 15 : value >> 4) : value);
      else if (value === 0) [x, y] = [0, y + 1];
      else if (value === 1) break;
      else if (value === 2) {
        x += bytes[at] ?? 0;
        y += bytes[at + 1] ?? 0;
        at += 2;
      } else {
        for (let index = 0; index < value; index += 1) put(half ? (index & 1 ? bytes[at + (index >> 1)] & 15 : bytes[at + (index >> 1)] >> 4) : bytes[at + index]);
        const used = half ? (value + 1) >> 1 : value;
        at += used + (used & 1);
      }
    }
    return { width, height, data };
  }

  const stride = Math.floor((width * depth + 31) / 32) * 4;
  if (start + stride * (height - 1) + Math.ceil((width * depth) / 8) > bytes.length) throw damaged();
  /** Where red, green, blue and opacity are in a pixel. */
  let parts = depth === 16 ? [0x7c00, 0x3e0, 0x1f, 0] : [0xff0000, 0xff00, 0xff, 0];
  if (masks) parts = [54, 58, 62, 66].map((at, index) => (index < 3 || packing === 6 || header >= 56 ? view.getUint32(at, true) : 0));
  const scales = parts.map((mask) => {
    let shift = 0;
    while (mask && !((mask >>> shift) & 1)) shift += 1;
    return { shift, most: mask >>> shift };
  });
  for (let y = 0; y < height; y += 1) {
    const from = start + y * stride;
    const to = row(y);
    for (let x = 0; x < width; x += 1) {
      const out = to + x * 4;
      if (colors) show(out, (bytes[from + ((x * depth) >> 3)] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1));
      else if (depth === 24) {
        [data[out], data[out + 1], data[out + 2], data[out + 3]] = [bytes[from + x * 3 + 2], bytes[from + x * 3 + 1], bytes[from + x * 3], 255];
      } else {
        const pixel = depth === 16 ? view.getUint16(from + x * 2, true) : view.getUint32(from + x * 4, true);
        scales.forEach(({ shift, most }, part) => (data[out + part] = most ? Math.round((((pixel >>> shift) & most) * 255) / most) : part === 3 ? 255 : 0));
      }
    }
  }
  return { width, height, data };
}
