/**
 * The noise of `feTurbulence`, worked out point by point as the SVG specification has it, so that paper, marble and
 * grain look here as they do in browsers. Noise has no shapes, so this is the one filter that is a picture in the file.
 */

import { pixelImage, type PdfImage } from './image.js';
import { clamp, numbers, type Box } from './svg-parse.js';

/** Pixels that only filters see: red, green, blue and opacity, from 0 to 1, not multiplied. */
export interface Pixels {
  width: number;
  height: number;
  data: Float32Array;
  /** The numbers are amounts of light, not the steps of a screen. */
  linear: boolean;
}

/** Enough for a page; noise cannot be packed, so every pixel shows in the size of the file. */
const MOST_PIXELS = 250_000;
const SIZE = 256;

export const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
export const fromLinear = (value: number) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055);

/** The tables of the specification's own program, with its random numbers. */
function tables(start: number): { lattice: Uint16Array; slopes: Float64Array } {
  let seed = start <= 0 ? -(start % 2147483646) + 1 : Math.min(start, 2147483646);
  const random = () => {
    seed = 16807 * (seed % 127773) - 2836 * Math.floor(seed / 127773);
    if (seed <= 0) seed += 2147483647;
    return seed;
  };
  const lattice = new Uint16Array(2 * SIZE + 2);
  const slopes = new Float64Array(4 * 2 * (2 * SIZE + 2));
  for (let channel = 0; channel < 4; channel += 1) {
    for (let index = 0; index < SIZE; index += 1) {
      lattice[index] = index;
      const x = ((random() % (2 * SIZE)) - SIZE) / SIZE;
      const y = ((random() % (2 * SIZE)) - SIZE) / SIZE;
      const long = Math.sqrt(x * x + y * y) || 1;
      slopes[(index * 4 + channel) * 2] = x / long;
      slopes[(index * 4 + channel) * 2 + 1] = y / long;
    }
  }
  for (let index = SIZE - 1; index > 0; index -= 1) {
    const other = random() % SIZE;
    [lattice[index], lattice[other]] = [lattice[other], lattice[index]];
  }
  for (let index = 0; index < SIZE + 2; index += 1) {
    lattice[SIZE + index] = lattice[index];
    for (let part = 0; part < 8; part += 1) slopes[(SIZE + index) * 8 + part] = slopes[index * 8 + part];
  }
  return { lattice, slopes };
}

/** `density` is how many pixels there are to a unit of the drawing, `most` how many there may be. */
export function turbulence(attrs: Record<string, string>, area: Box, density: number, linear: boolean, most = MOST_PIXELS): Pixels {
  const [wide, tall] = [area[2] - area[0], area[3] - area[1]];
  const scale = Math.min(density, Math.sqrt(Math.min(MOST_PIXELS, most) / (wide * tall)));
  const [width, height] = [Math.max(1, Math.round(wide * scale)), Math.max(1, Math.round(tall * scale))];
  const data = new Float32Array(width * height * 4);
  const given = numbers(attrs.baseFrequency);
  let fx = Math.max(0, given[0] ?? 0);
  let fy = Math.max(0, given[1] ?? given[0] ?? 0);
  const fractal = attrs.type === 'fractalNoise';
  // After eight, an octave changes no colour any more.
  const octaves = Math.max(0, Math.min(9, Math.floor(Number(attrs.numOctaves ?? 1)) || 0));
  const seed = Number(attrs.seed ?? 0) || 0;
  const { lattice, slopes } = tables(seed < 0 ? Math.ceil(seed) : Math.floor(seed));
  const stitch = attrs.stitchTiles === 'stitch';
  if (stitch) {
    // Whole waves fit the area, so that tiles of it join.
    const fit = (frequency: number, long: number) => {
      if (!frequency) return 0;
      const [low, high] = [Math.floor(long * frequency) / long, Math.ceil(long * frequency) / long];
      return low && frequency / low < high / frequency ? low : high;
    };
    [fx, fy] = [fit(fx, wide), fit(fy, tall)];
  }
  const sums = new Float64Array(4);
  const curve = (t: number) => t * t * (3 - 2 * t);
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      let x = (area[0] + ((column + 0.5) * wide) / width) * fx;
      let y = (area[1] + ((row + 0.5) * tall) / height) * fy;
      let share = 1;
      let [wrapWide, wrapTall] = [Math.floor(wide * fx + 0.5), Math.floor(tall * fy + 0.5)];
      let [wrapX, wrapY] = [Math.floor(area[0] * fx) + 4096 + wrapWide, Math.floor(area[1] * fy) + 4096 + wrapTall];
      sums.fill(0);
      for (let octave = 0; octave < octaves; octave += 1) {
        let [x0, y0] = [Math.floor(x) + 4096, Math.floor(y) + 4096];
        const [rx, ry] = [x - Math.floor(x), y - Math.floor(y)];
        let [x1, y1] = [x0 + 1, y0 + 1];
        if (stitch) {
          if (x0 >= wrapX) x0 -= wrapWide;
          if (x1 >= wrapX) x1 -= wrapWide;
          if (y0 >= wrapY) y0 -= wrapTall;
          if (y1 >= wrapY) y1 -= wrapTall;
        }
        const [i, j] = [lattice[x0 & 255], lattice[x1 & 255]];
        const corners = [lattice[i + (y0 & 255)], lattice[j + (y0 & 255)], lattice[i + (y1 & 255)], lattice[j + (y1 & 255)]];
        const [sx, sy] = [curve(rx), curve(ry)];
        for (let channel = 0; channel < 4; channel += 1) {
          const at = (corner: number, dx: number, dy: number) => dx * slopes[(corners[corner] * 4 + channel) * 2] + dy * slopes[(corners[corner] * 4 + channel) * 2 + 1];
          const [a, b] = [at(0, rx, ry), at(2, rx, ry - 1)];
          const top = a + sx * (at(1, rx - 1, ry) - a);
          const bottom = b + sx * (at(3, rx - 1, ry - 1) - b);
          const noise = top + sy * (bottom - top);
          sums[channel] += (fractal ? noise : Math.abs(noise)) * share;
        }
        x *= 2;
        y *= 2;
        share /= 2;
        wrapWide *= 2;
        wrapTall *= 2;
        wrapX = 2 * wrapX - 4096;
        wrapY = 2 * wrapY - 4096;
      }
      for (let channel = 0; channel < 4; channel += 1) data[(row * width + column) * 4 + channel] = clamp(fractal ? (sums[channel] + 1) / 2 : sums[channel]);
    }
  }
  return { width, height, data, linear };
}

/** Change every pixel, with colours as amounts of light or as the steps of a screen. */
export function changed({ width, height, data, linear }: Pixels, asLight: boolean, change: (from: Float64Array, to: Float64Array) => void): Pixels {
  const out = new Float32Array(data.length);
  const [from, to] = [new Float64Array(4), new Float64Array(4)];
  const turn = linear === asLight ? (value: number) => value : asLight ? toLinear : fromLinear;
  for (let at = 0; at < data.length; at += 4) {
    for (let channel = 0; channel < 4; channel += 1) from[channel] = channel < 3 ? turn(data[at + channel]) : data[at + 3];
    change(from, to);
    for (let channel = 0; channel < 4; channel += 1) out[at + channel] = clamp(to[channel]);
  }
  return { width, height, data: out, linear: asLight };
}

export function imageOf({ width, height, data, linear }: Pixels): PdfImage {
  const count = width * height;
  const color = new Uint8Array(count * 3);
  const alpha = new Uint8Array(count);
  let grey = true;
  let opaque = true;
  for (let at = 0; at < count; at += 1) {
    for (let channel = 0; channel < 3; channel += 1) {
      const value = data[at * 4 + channel];
      color[at * 3 + channel] = Math.round(255 * (linear ? fromLinear(value) : value));
    }
    alpha[at] = Math.round(255 * data[at * 4 + 3]);
    // What cannot be seen need not be kept, and packs to nothing.
    if (!alpha[at]) color.fill(0, at * 3, at * 3 + 3);
    grey &&= color[at * 3] === color[at * 3 + 1] && color[at * 3] === color[at * 3 + 2];
    opaque &&= alpha[at] === 255;
  }
  return pixelImage(width, height, { color: grey ? color.filter((_, index) => index % 3 === 0) : color, alpha: opaque ? undefined : alpha });
}
