/** Pixels made ready for the file. */

import type { Deflate } from './compress.js';
import { pixelImage, type PdfImage, type Raster } from './image.js';

/** An image of these pixels, in as few parts as they need: grey for greys, and opacity only where there is any. */
export function rasterImage({ width, height, data }: Raster): PdfImage {
  const count = width * height;
  let grey = true;
  let opaque = true;
  for (let at = 0; at < data.length; at += 4) {
    if (data[at + 3] !== 255) opaque = false;
    // What cannot be seen need not be kept, and packs to nothing.
    if (!data[at + 3]) data[at] = data[at + 1] = data[at + 2] = 0;
    if (data[at] !== data[at + 1] || data[at] !== data[at + 2]) grey = false;
  }
  const parts = grey ? 1 : 3;
  const color = new Uint8Array(count * parts);
  const alpha = opaque ? undefined : new Uint8Array(count);
  for (let at = 0; at < count; at += 1) {
    for (let part = 0; part < parts; part += 1) color[at * parts + part] = data[at * 4 + part];
    if (alpha) alpha[at] = data[at * 4 + 3];
  }
  return pixelImage(width, height, { color, alpha });
}

/** Rows as differences from their neighbours, as PNG has them: each row in whichever of the five ways has the smallest. */
function predicted(pixels: Uint8Array, stride: number, step: number): Uint8Array {
  const rows = pixels.length / stride;
  const out = new Uint8Array(rows * (stride + 1));
  const tries = [0, 1, 2, 3, 4].map(() => new Uint8Array(stride));
  const [none, lefts, ups, middles, nearests] = tries;
  const size = (difference: number) => (difference < 128 ? difference : 256 - difference);
  for (let row = 0; row < rows; row += 1) {
    const start = row * stride;
    const sums = [0, 0, 0, 0, 0];
    for (let at = 0; at < stride; at += 1) {
      const value = pixels[start + at];
      const left = at >= step ? pixels[start + at - step] : 0;
      const up = row ? pixels[start + at - stride] : 0;
      const corner = row && at >= step ? pixels[start + at - stride - step] : 0;
      const a = Math.abs(up - corner);
      const b = Math.abs(left - corner);
      const c = Math.abs(left + up - 2 * corner);
      none[at] = value;
      lefts[at] = value - left;
      ups[at] = value - up;
      middles[at] = value - ((left + up) >> 1);
      nearests[at] = value - (a <= b && a <= c ? left : b <= c ? up : corner);
      sums[0] += size(none[at]);
      sums[1] += size(lefts[at]);
      sums[2] += size(ups[at]);
      sums[3] += size(middles[at]);
      sums[4] += size(nearests[at]);
    }
    const kind = sums.indexOf(Math.min(...sums));
    out[row * (stride + 1)] = kind;
    out.set(tries[kind], row * (stride + 1) + 1);
  }
  return out;
}

/** These pixels as differences when they pack better so, as photos do and drawings do not: tried on a part of them. */
export async function asDifferences(pixels: Uint8Array, stride: number, step: number, deflate: Deflate): Promise<Uint8Array | undefined> {
  const rows = pixels.length / stride;
  const some = Math.min(rows, Math.max(1, Math.ceil(200_000 / stride)));
  const start = (rows - some) >> 1;
  const part = pixels.subarray(start * stride, (start + some) * stride);
  const [plain, differences] = [await deflate(part), await deflate(predicted(part, stride, step))];
  return plain !== null && differences !== null && differences.length < plain.length ? predicted(pixels, stride, step) : undefined;
}
