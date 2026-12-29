/**
 * The noise of `feTurbulence`, worked out point by point as the SVG specification has it, so that paper, marble and
 * grain look here as they do in browsers. Noise has no shapes, so this is the one filter that is a picture in the file.
 */

import type { PdfImage } from './image.js';
import { rasterImage } from './raster.js';
import { clamp, numbers, type Box } from './svg-parse.js';
import type { RGB } from './text.js';
import { cos, exp, pow, sin } from './steady.js';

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

/** Without the last digits, which are not the same in every browser for powers, sines and the like. */
const steady = Math.fround;
export const toLinear = (value: number) => (value <= 0.04045 ? value / 12.92 : steady(pow((value + 0.055) / 1.055, 2.4)));
export const fromLinear = (value: number) => (value <= 0.0031308 ? value * 12.92 : steady(1.055 * pow(value, 1 / 2.4) - 0.055));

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

/** A Gaussian blur; `x` and `y` are in pixels. Colours count by how opaque they are. */
export function blurred({ width, height, data, linear }: Pixels, x: number, y: number, asLight: boolean): Pixels {
  let from = changed({ width, height, data, linear }, asLight, (a, b) => {
    for (let channel = 0; channel < 3; channel += 1) b[channel] = a[channel] * a[3];
    b[3] = a[3];
  }).data;
  const along = (size: number, step: number, long: number) => {
    if (size < 0.1) return;
    const reach = Math.min(Math.ceil(size * 3), 200);
    const weights = Array.from({ length: 2 * reach + 1 }, (_, index) => steady(exp(-((index - reach) * (index - reach)) / (2 * size * size))));
    const all = weights.reduce((sum, weight) => sum + weight, 0);
    const out = new Float32Array(from.length);
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      const place = step === 1 ? pixel % width : Math.floor(pixel / width);
      for (let index = Math.max(-reach, -place); index <= Math.min(reach, long - 1 - place); index += 1) {
        const at = (pixel + index * step) * 4;
        for (let channel = 0; channel < 4; channel += 1) out[pixel * 4 + channel] += (from[at + channel] * weights[index + reach]) / all;
      }
    }
    from = out;
  };
  along(x, 1, width);
  along(y, width, height);
  for (let at = 0; at < from.length; at += 4) for (let channel = 0; channel < 3; channel += 1) from[at + channel] = from[at + 3] ? Math.min(1, from[at + channel] / from[at + 3]) : 0;
  return { width, height, data: from, linear: asLight };
}

export interface Light {
  /** `feDistantLight`, `fePointLight` or `feSpotLight`, with its numbers. */
  kind: string;
  attrs: Record<string, string>;
  color: RGB;
  /** How much height full opacity stands for. */
  height: number;
  strength: number;
  /** For a shine rather than an even light: how sharp it is. */
  shine?: number;
}

/** Light on a surface whose height is the opacity of the pixels, as `feDiffuseLighting` and `feSpecularLighting` have it. */
export function lit({ width, height, data }: Pixels, area: Box, light: Light, asLight: boolean, [apartX, apartY]: [number, number] = [1, 1]): Pixels {
  const out = new Float32Array(data.length);
  const number = (key: string, fallback = 0) => {
    const value = Number(light.attrs[key] ?? fallback);
    return Number.isFinite(value) ? value : fallback;
  };
  const color = asLight ? light.color.map(toLinear) : light.color;
  const unit = (x: number, y: number, z: number) => {
    const long = Math.sqrt(x * x + y * y + z * z) || 1;
    return [x / long, y / long, z / long];
  };
  const [turn, up] = [(number('azimuth') * Math.PI) / 180, (number('elevation') * Math.PI) / 180];
  const far = [cos(turn) * cos(up), sin(turn) * cos(up), sin(up)].map(steady);
  const [px, py, pz] = [number('x'), number('y'), number('z')];
  const aim = unit(number('pointsAtX') - px, number('pointsAtY') - py, number('pointsAtZ') - pz);
  const cone = light.attrs.limitingConeAngle === undefined ? -1 : steady(cos((Math.abs(number('limitingConeAngle')) * Math.PI) / 180));
  const [stepX, stepY] = [(area[2] - area[0]) / width, (area[3] - area[1]) / height];
  const at = (x: number, y: number) => data[(Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))) * 4 + 3];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [a, b, c, d, e, f, g, h] = [at(x - apartX, y - apartY), at(x, y - apartY), at(x + apartX, y - apartY), at(x - apartX, y), at(x + apartX, y), at(x - apartX, y + apartY), at(x, y + apartY), at(x + apartX, y + apartY)];
      const [nx, ny, nz] = unit((-light.height * (c + 2 * e + h - a - 2 * d - f)) / (4 * stepX * apartX), (-light.height * (f + 2 * g + h - a - 2 * b - c)) / (4 * stepY * apartY), 1);
      let [lx, ly, lz] = far;
      let power = 1;
      if (light.kind !== 'feDistantLight') {
        [lx, ly, lz] = unit(px - area[0] - (x + 0.5) * stepX, py - area[1] - (y + 0.5) * stepY, pz - light.height * at(x, y));
        if (light.kind === 'feSpotLight') {
          const straight = -(lx * aim[0] + ly * aim[1] + lz * aim[2]);
          power = straight <= 0 || straight < cone ? 0 : steady(pow(straight, number('specularExponent', 1)));
        }
      }
      const pixel = (y * width + x) * 4;
      if (light.shine === undefined) {
        const share = light.strength * Math.max(0, nx * lx + ny * ly + nz * lz) * power;
        for (let channel = 0; channel < 3; channel += 1) out[pixel + channel] = clamp(share * color[channel]);
        out[pixel + 3] = 1;
      } else {
        const [hx, hy, hz] = unit(lx, ly, lz + 1);
        const share = light.strength * steady(pow(Math.max(0, nx * hx + ny * hy + nz * hz), light.shine)) * power;
        const parts = color.map((part) => clamp(share * part));
        // As bright as it is opaque, so that it can be laid over a drawing.
        const opacity = Math.max(...parts);
        for (let channel = 0; channel < 3; channel += 1) out[pixel + channel] = opacity ? parts[channel] / opacity : 0;
        out[pixel + 3] = opacity;
      }
    }
  }
  return { width, height, data: out, linear: asLight };
}

/** One of the parts of a pixel, by its letter. */
export const partOf = (letter: string | undefined) => Math.max(-1, 'RGBA'.indexOf(letter ?? 'A'));

export function imageOf({ width, height, data, linear }: Pixels): PdfImage {
  const out = new Uint8Array(width * height * 4);
  for (let at = 0; at < out.length; at += 1) out[at] = Math.round(255 * (linear && (at & 3) < 3 ? fromLinear(data[at]) : data[at]));
  return rasterImage({ width, height, data: out });
}
