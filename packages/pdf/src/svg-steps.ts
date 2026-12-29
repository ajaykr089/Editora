/**
 * The steps of an SVG filter on pixels, for those that PDF has nothing for. Every input is a picture of the same place and
 * size, so a pixel of one lies on the same pixel of the others.
 */

import { BLENDS, mixAll, paint, canPaint, PaintError, smaller, WHOLE } from './painter.js';
import type { PdfImage, Raster } from './image.js';
import { decodePng, isBitmap, parsePng, readBitmapPixels, sniff } from './image.js';
import { changed, type Pixels } from './svg-noise.js';
import { clamp, type Box } from './svg-parse.js';
import type { RGB } from './text.js';
import { exp } from './steady.js';

export { canPaint, paint, PaintError };

const blank = ({ width, height }: Pixels, linear: boolean): Pixels => ({ width, height, data: new Float32Array(width * height * 4), linear });
const as = (pixels: Pixels, linear: boolean) => (pixels.linear === linear ? pixels : changed(pixels, linear, (a, b) => b.set(a)));

/** Colours multiplied by their opacity, and back: what is mixed from several places has to be. */
function multiplied(pixels: Pixels, linear: boolean): Pixels {
  const from = as(pixels, linear).data;
  const out = blank(pixels, linear);
  for (let at = 0; at < from.length; at += 4) {
    const alpha = from[at + 3];
    for (let part = 0; part < 3; part += 1) out.data[at + part] = from[at + part] * alpha;
    out.data[at + 3] = alpha;
  }
  return out;
}
function divided(pixels: Pixels): Pixels {
  const { data } = pixels;
  for (let at = 0; at < data.length; at += 4) {
    const alpha = clamp(data[at + 3]);
    for (let part = 0; part < 3; part += 1) data[at + part] = alpha > 1e-6 ? clamp(data[at + part] / alpha) : 0;
    data[at + 3] = alpha;
  }
  return pixels;
}

/** A blur, as browsers do it: three averages in a row come to one, however wide it is. */
export function blur(pixels: Pixels, x: number, y: number, linear: boolean): Pixels {
  const out = multiplied(pixels, linear);
  const { width, height, data } = out;
  const along = (size: number, long: number, others: number, step: number, next: number) => {
    if (size < 0.05) return;
    const line = new Float64Array(long);
    const small = size < 2;
    const reach = Math.ceil(size * 3);
    const weights = small ? Array.from({ length: 2 * reach + 1 }, (_, index) => Math.fround(exp(-((index - reach) * (index - reach)) / (2 * size * size)))) : [];
    const all = weights.reduce((sum, weight) => sum + weight, 0);
    const box = Math.floor((size * 3 * Math.sqrt(2 * Math.PI)) / 4 + 0.5);
    // An even box has no middle: twice half a pixel aside, and one that is wider.
    const rounds = box % 2 ? [[box, (box - 1) / 2], [box, (box - 1) / 2], [box, (box - 1) / 2]] : [[box, box / 2], [box, box / 2 - 1], [box + 1, box / 2]];
    for (let other = 0; other < others; other += 1) {
      for (let part = 0; part < 4; part += 1) {
        const start = other * next + part;
        if (small) {
          for (let at = 0; at < long; at += 1) line[at] = data[start + at * step];
          for (let at = 0; at < long; at += 1) {
            let sum = 0;
            for (let by = Math.max(-reach, -at); by <= Math.min(reach, long - 1 - at); by += 1) sum += line[at + by] * weights[by + reach];
            data[start + at * step] = sum / all;
          }
          continue;
        }
        for (const [wide, before] of rounds) {
          for (let at = 0; at < long; at += 1) line[at] = data[start + at * step];
          let sum = 0;
          for (let at = 0; at < Math.min(long, wide - before - 1); at += 1) sum += line[at];
          for (let at = 0; at < long; at += 1) {
            const [comes, goes] = [at + wide - before - 1, at - before - 1];
            if (comes < long) sum += line[comes];
            if (goes >= 0) sum -= line[goes];
            data[start + at * step] = sum / wide;
          }
        }
      }
    }
  };
  along(x, width, height, 4, width * 4);
  along(y, height, width, width * 4, 4);
  return divided(out);
}

/** The same picture a little aside. */
export function move(pixels: Pixels, dx: number, dy: number): Pixels {
  const from = multiplied(pixels, pixels.linear);
  const out = blank(pixels, pixels.linear);
  for (let y = 0; y < out.height; y += 1) for (let x = 0; x < out.width; x += 1) pick(from, x - dx, y - dy, out.data, (y * out.width + x) * 4);
  return divided(out);
}

/** The colour at a place between pixels. */
function pick({ width, height, data }: Pixels, x: number, y: number, out: Float32Array, at: number): void {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [fx, fy] = [x - left, y - top];
  for (let corner = 0; corner < 4; corner += 1) {
    const [u, v] = [left + (corner & 1), top + (corner >> 1)];
    const weight = (corner & 1 ? fx : 1 - fx) * (corner & 2 ? fy : 1 - fy);
    if (weight < 1e-6 || u < 0 || v < 0 || u >= width || v >= height) continue;
    for (let part = 0; part < 4; part += 1) out[at + part] += weight * data[(v * width + u) * 4 + part];
  }
}

/** Another picture of the same place, from one of a part of it with pixels of its own. */
export function placed(pixels: Pixels, area: Box, region: Box, width: number, height: number): Pixels {
  if (pixels.width === width && pixels.height === height && area.join() === region.join()) return pixels;
  const from = multiplied(pixels, pixels.linear);
  const out = blank({ ...pixels, width, height }, pixels.linear);
  const [sx, sy] = [(region[2] - region[0]) / width, (region[3] - region[1]) / height];
  for (let y = 0; y < height; y += 1) {
    const v = (region[1] + (y + 0.5) * sy - area[1]) / (area[3] - area[1]);
    if (v < 0 || v >= 1) continue;
    for (let x = 0; x < width; x += 1) {
      const u = (region[0] + (x + 0.5) * sx - area[0]) / (area[2] - area[0]);
      if (u < 0 || u >= 1) continue;
      pick(from, Math.max(0, Math.min(pixels.width - 1, u * pixels.width - 0.5)), Math.max(0, Math.min(pixels.height - 1, v * pixels.height - 0.5)), out.data, (y * width + x) * 4);
    }
  }
  return divided(out);
}

/** One colour, in a box given in pixels. */
export function flood(like: Pixels, color: RGB, opacity: number): Pixels {
  const out = blank(like, false);
  for (let at = 0; at < out.data.length; at += 4) out.data.set([...color, opacity], at);
  return out;
}

export function silhouette(pixels: Pixels, color: RGB, opacity = 1): Pixels {
  const out = blank(pixels, false);
  for (let at = 0; at < out.data.length; at += 4) out.data.set([...color, pixels.data[at + 3] * opacity], at);
  return out;
}

/** Nothing outside a box; its edges may lie between pixels. */
export function crop(pixels: Pixels, [left, top, right, bottom]: Box): Pixels {
  const out: Pixels = { ...pixels, data: pixels.data.slice() };
  const share = (at: number, from: number, to: number) => clamp(Math.min(at + 1, to) - Math.max(at, from));
  for (let y = 0; y < out.height; y += 1) {
    const tall = share(y, top, bottom);
    for (let x = 0; x < out.width; x += 1) {
      const left1 = tall * share(x, left, right);
      if (left1 < 1) out.data[(y * out.width + x) * 4 + 3] *= left1;
    }
  }
  return out;
}

/** Two pictures as one, pixel by pixel. Colours come multiplied by their opacity. */
function joined(above: Pixels, below: Pixels, linear: boolean, mix: (a: Float32Array, b: Float32Array, at: number, out: Float32Array) => void): Pixels {
  const [a, b] = [multiplied(above, linear), multiplied(below, linear)];
  const out = blank(above, linear);
  for (let at = 0; at < out.data.length; at += 4) mix(a.data, b.data, at, out.data);
  return divided(out);
}

/** `feComposite` and `feMerge`. */
export function composite(above: Pixels, below: Pixels, linear: boolean, operator = 'over', k: number[] = []): Pixels {
  return joined(above, below, linear, (a, b, at, out) => {
    const [fa, fb] = [a[at + 3], b[at + 3]];
    if (operator === 'arithmetic') {
      const alpha = clamp(k[0] * fa * fb + k[1] * fa + k[2] * fb + k[3]);
      for (let part = 0; part < 3; part += 1) out[at + part] = Math.min(alpha, Math.max(0, k[0] * a[at + part] * b[at + part] + k[1] * a[at + part] + k[2] * b[at + part] + k[3]));
      out[at + 3] = alpha;
      return;
    }
    const [ka, kb] = operator === 'in' ? [fb, 0] : operator === 'out' ? [1 - fb, 0] : operator === 'atop' ? [fb, 1 - fa] : operator === 'xor' ? [1 - fb, 1 - fa] : operator === 'lighter' ? [1, 1] : [1, 1 - fa];
    for (let part = 0; part < 4; part += 1) out[at + part] = Math.min(1, a[at + part] * ka + b[at + part] * kb);
  });
}

export function blend(above: Pixels, below: Pixels, linear: boolean, mode: string): Pixels {
  const one = BLENDS[mode];
  const whole = WHOLE.has(mode);
  if (mode === 'Normal' || (!one && !whole)) return composite(above, below, linear);
  const [s, d, mixed] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  return joined(above, below, linear, (a, b, at, out) => {
    const [fa, fb] = [a[at + 3], b[at + 3]];
    for (let part = 0; part < 3; part += 1) [s[part], d[part]] = [fa ? clamp(a[at + part] / fa) : 0, fb ? clamp(b[at + part] / fb) : 0];
    if (whole) mixAll(mode, d, s, mixed);
    else for (let part = 0; part < 3; part += 1) mixed[part] = one(d[part], s[part]);
    for (let part = 0; part < 3; part += 1) out[at + part] = a[at + part] * (1 - fb) + b[at + part] * (1 - fa) + fa * fb * mixed[part];
    out[at + 3] = fa + fb - fa * fb;
  });
}

/** Thicker or thinner: the most or the least there is as far around as `x` and `y` say. */
export function spread(pixels: Pixels, x: number, y: number, thinner: boolean, linear: boolean): Pixels {
  const out = multiplied(pixels, linear);
  const { width, height, data } = out;
  const along = (reach: number, long: number, others: number, step: number, next: number) => {
    if (reach < 1) return;
    const line = new Float32Array(long);
    // The places that may still be the most, best first: each is looked at twice at most.
    const queue = new Int32Array(long);
    const better = thinner ? (a: number, b: number) => a <= b : (a: number, b: number) => a >= b;
    for (let other = 0; other < others; other += 1) {
      for (let part = 0; part < 4; part += 1) {
        const start = other * next + part;
        for (let at = 0; at < long; at += 1) line[at] = data[start + at * step];
        let [head, tail, seen] = [0, 0, 0];
        for (let at = 0; at < long; at += 1) {
          for (; seen < Math.min(long, at + reach + 1); seen += 1) {
            while (tail > head && better(line[seen], line[queue[tail - 1]])) tail -= 1;
            queue[tail++] = seen;
          }
          while (queue[head] < at - reach) head += 1;
          // Outside the picture there is nothing.
          data[start + at * step] = thinner && (at < reach || at + reach >= long) ? 0 : line[queue[head]];
        }
      }
    }
  };
  along(Math.round(x), width, height, 4, width * 4);
  along(Math.round(y), height, width, width * 4, 4);
  return divided(out);
}

/** Every pixel shows what is a little aside, as far as two of the colours of the map say. */
export function displace(pixels: Pixels, map: Pixels, [x, y]: [number, number], [byX, byY]: [number, number], linear: boolean): Pixels {
  const from = multiplied(pixels, pixels.linear);
  const { data } = as(map, linear);
  const out = blank(pixels, pixels.linear);
  const value = (at: number, part: number) => (part < 0 ? 0 : (part === 3 || data[at + 3] ? data[at + part] : 0) - 0.5);
  for (let row = 0; row < out.height; row += 1) {
    for (let column = 0; column < out.width; column += 1) {
      const at = (row * out.width + column) * 4;
      pick(from, column + byX * value(at, x), row + byY * value(at, y), out.data, at);
    }
  }
  return divided(out);
}

/** A part of the picture over and over; the box is in pixels. */
export function tile(pixels: Pixels, [left, top, right, bottom]: Box): Pixels {
  const [wide, tall] = [right - left, bottom - top];
  if (!(wide > 0.5 && tall > 0.5)) return blank(pixels, pixels.linear);
  const from = multiplied(pixels, pixels.linear);
  const out = blank(pixels, pixels.linear);
  const within = (value: number, start: number, size: number, end: number) => Math.min(end - 1, start + (((value - start) % size) + size) % size);
  for (let y = 0; y < out.height; y += 1) {
    const v = Math.floor(within(y + 0.5, top, tall, out.height));
    for (let x = 0; x < out.width; x += 1) {
      const at = (y * out.width + x) * 4;
      const place = (v * out.width + Math.floor(within(x + 0.5, left, wide, out.width))) * 4;
      if (place >= 0) for (let part = 0; part < 4; part += 1) out.data[at + part] = from.data[place + part];
    }
  }
  return divided(out);
}

/** `feConvolveMatrix`: each pixel from those around it, `step` apart. */
export function convolve(pixels: Pixels, attrs: Record<string, string>, values: { order: number[]; kernel: number[] }, step: [number, number], linear: boolean): Pixels | undefined {
  const [columns, rows = columns] = values.order.length ? values.order : [3];
  const { kernel } = values;
  if (!(columns > 0 && rows > 0) || columns * rows > 400 || kernel.length !== columns * rows) return undefined;
  const number = (key: string, fallback: number) => (attrs[key] === undefined || !Number.isFinite(Number(attrs[key])) ? fallback : Number(attrs[key]));
  const divisor = number('divisor', 0) || kernel.reduce((sum, value) => sum + value, 0) || 1;
  const bias = number('bias', 0);
  const [targetX, targetY] = [number('targetX', Math.floor(columns / 2)), number('targetY', Math.floor(rows / 2))];
  const keep = attrs.preserveAlpha === 'true';
  const from = keep ? as(pixels, linear) : multiplied(pixels, linear);
  const { width, height, data } = from;
  const out = blank(pixels, linear);
  const edge = (value: number, size: number) => (value >= 0 && value < size ? value : attrs.edgeMode === 'none' ? -1 : attrs.edgeMode === 'wrap' ? ((value % size) + size) % size : Math.max(0, Math.min(size - 1, value)));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sums = [0, 0, 0, 0];
      for (let row = 0; row < rows; row += 1) {
        const v = edge(y + (row - targetY) * step[1], height);
        for (let column = 0; column < columns; column += 1) {
          const u = edge(x + (column - targetX) * step[0], width);
          const weight = kernel[rows * columns - 1 - row * columns - column];
          if (u < 0 || v < 0 || !weight) continue;
          for (let part = 0; part < 4; part += 1) sums[part] += weight * data[(v * width + u) * 4 + part];
        }
      }
      const at = (y * width + x) * 4;
      const alpha = keep ? data[at + 3] : clamp(sums[3] / divisor + bias);
      for (let part = 0; part < 3; part += 1) out.data[at + part] = keep ? clamp(sums[part] / divisor + bias) : Math.min(alpha, Math.max(0, sums[part] / divisor + bias * alpha));
      out.data[at + 3] = alpha;
    }
  }
  return keep ? out : divided(out);
}

/** More pixels than any page shows; larger pictures are made smaller. */
const MOST = 4_000_000;

/** Pixels in a JPEG that is still read: more than any camera's. */
const LARGEST = 120_000_000;

/** Read the pixels of a picture, for filters to use. Without them it cannot be painted. */
export async function readPixels(image: PdfImage): Promise<void> {
  const { bytes } = image;
  if (!bytes || image.pixels) return;
  try {
    const type = sniff(bytes);
    let raster: Raster | undefined;
    if (type === 'image/png') {
      const png = parsePng(bytes);
      const { color, alpha, palette } = await decodePng(png);
      const count = png.width * png.height;
      const data = new Uint8Array(count * 4);
      const parts = palette ? 1 : color.length / count;
      for (let at = 0; at < count; at += 1) {
        for (let part = 0; part < 3; part += 1) data[at * 4 + part] = palette ? palette[color[at] * 3 + part] : color[at * parts + (parts === 3 ? part : 0)];
        data[at * 4 + 3] = alpha ? alpha[at] : 255;
      }
      raster = { width: png.width, height: png.height, data };
    } else if (type === 'image/jpeg') {
      raster = (await import('./jpeg.js')).readJpegPixels(bytes, (width, height) => {
        if (width * height > LARGEST) throw new Error('too large');
      });
    } else if (isBitmap(type)) raster = await readBitmapPixels(bytes, type);
    if (!raster) return;
    const by = Math.ceil(Math.sqrt((raster.width * raster.height) / MOST));
    image.pixels = smaller(raster, by, by);
  } catch {
    // Damaged, or of a kind that is not read: the filter is left out, and said to be.
  }
}
