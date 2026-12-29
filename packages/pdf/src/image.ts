/**
 * Images: loading, reading JPEG and PNG, and writing them as image XObjects.
 *
 * - JPEG is embedded as it is (DCTDecode); the EXIF orientation of phone
 *   photos is applied when drawing, as browsers do.
 * - PNG without transparency is embedded as it is too: PDF's Flate filter has
 *   PNG's row predictors built in. PNGs with an alpha channel, palette
 *   transparency or interlacing are decoded, and their alpha becomes a soft
 *   mask.
 * - SVG is drawn as vectors (svg.ts).
 * - GIF, BMP and WebP are read here too (bitmap.ts, webp.ts) where there is no
 *   browser to do it, or where it has to come out the same in all of them.
 * - AVIF goes through `rasterizeImage`, which in a browser draws it to a canvas.
 */

import type { Deflate } from './compress.js';
import type { Canvas } from './render.js';
import { binary, Hex, name, type PdfDict, type PdfFile, type Ref } from './serialize.js';

export type ImageBytes = Uint8Array | ArrayBuffer;

/** Result of `rasterizeImage`: PNG or JPEG bytes, and optionally the size to show it at, in CSS pixels. */
export type RasterizedImage = ImageBytes | { data: ImageBytes; width?: number; height?: number };

export interface ImageOptions {
  /**
   * Load an image's bytes. Default: `data:` URLs are decoded and http(s) URLs (and relative ones, with `baseUrl`)
   * are fetched. Return undefined to leave the image out (its alt text is written instead).
   */
  loadImage?: (src: string) => Promise<ImageBytes | undefined>;
  /**
   * Turn an image into PNG or JPEG. GIF, WebP and BMP come here first when you pass this (to make photos smaller, say).
   * The default in browsers draws them on a canvas; elsewhere, and with `compress: 'stable'`, they are read by this
   * package. AVIF is not: where there is no canvas it needs this, or is written as its alt text. SVG is drawn as vectors, and only comes here when it has parts that cannot be.
   */
  rasterizeImage?: (data: Uint8Array, type: string) => Promise<RasterizedImage | undefined>;
}

/** An image ready to draw: its size in points and how to write it. */
export interface PdfImage {
  /** Size to draw at by default (CSS pixels at 96 per inch), after orientation. */
  width: number;
  height: number;
  /** EXIF orientation, 1-8. */
  orientation: number;
  /** Its colours are for print; PDF/A would need a profile for them. */
  cmyk?: boolean;
  write(file: PdfFile, deflate?: Deflate): Promise<Ref>;
  /** Vector images: draw it on the page, instead of writing it as an image. */
  draw?(canvas: Canvas, x: number, top: number, width: number, height: number): void;
}

export class ImageError extends Error {}

/** Lets a page draw during long work. */
export type Pause = () => void | Promise<void>;

/** Pixels as red, green, blue and opacity. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
  exif?: Uint8Array;
}

const MAX_PIXELS = 50_000_000;

// ---- loading ----------------------------------------------------------------------

const BASE64 = new Int16Array(128).fill(-1);
'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.split('').forEach((char, index) => (BASE64[char.charCodeAt(0)] = index));
BASE64['-'.charCodeAt(0)] = 62;
BASE64['_'.charCodeAt(0)] = 63;

export function fromBase64(value: string): Uint8Array {
  const out = new Uint8Array(Math.ceil((value.length * 3) / 4));
  let bits = 0;
  let buffer = 0;
  let length = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    const digit = code < 128 ? BASE64[code] : -1;
    if (digit < 0) continue;
    buffer = ((buffer << 6) | digit) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[length++] = (buffer >> bits) & 0xff;
    }
  }
  return out.subarray(0, length);
}

export function defaultLoader(baseUrl: string | undefined): (src: string) => Promise<ImageBytes | undefined> {
  return async (src) => {
    const data = /^data:([^,]*?),(.*)$/s.exec(src);
    if (data) {
      if (/;base64$/i.test(data[1])) return fromBase64(data[2]);
      return new TextEncoder().encode(decodeURIComponent(data[2]));
    }
    let url: URL;
    try {
      url = baseUrl ? new URL(src, baseUrl) : new URL(src);
    } catch {
      return undefined;
    }
    if (!/^https?:$/.test(url.protocol) || typeof fetch !== 'function') return undefined;
    const signal = typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(20_000) : undefined;
    const response = await fetch(url.href, signal ? { signal } : undefined);
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
  };
}

export function sniff(bytes: Uint8Array): string | undefined {
  const ascii = (start: number, text: string) => Array.from(text).every((char, index) => bytes[start + index] === char.charCodeAt(0));
  if (bytes[0] === 0x89 && ascii(1, 'PNG')) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 'GIF8')) return 'image/gif';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp';
  if (ascii(0, 'BM')) return 'image/bmp';
  if (ascii(4, 'ftypavif') || ascii(4, 'ftypavis')) return 'image/avif';
  // Comments, a document type and more may stand before the drawing.
  const head = new TextDecoder().decode(bytes.subarray(0, 4096));
  if (/^\ufeff?(?:\s|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\]\s*)?>)*<(?:\w+:)?svg[\s>]/i.test(head)) return 'image/svg+xml';
  return undefined;
}

/** Draw an image on a canvas and read it back as PNG (browsers only). */
export async function canvasRasterize(data: Uint8Array, type: string): Promise<RasterizedImage | undefined> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined;
  const url = URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // SVGs without a size have no natural size in some browsers; 300x150 is the CSS default.
    const width = image.naturalWidth || 300;
    const height = image.naturalHeight || 150;
    // Vector images are drawn at twice their size so they stay sharp when zoomed.
    const scale = type === 'image/svg+xml' ? 2 : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? { data: new Uint8Array(await blob.arrayBuffer()), width, height } : undefined;
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Read an image file. Throws ImageError for files that cannot be used. */
export async function readImage(bytes: Uint8Array, size?: { width?: number; height?: number }, pause?: Pause): Promise<PdfImage> {
  const type = sniff(bytes);
  const image = type === 'image/jpeg' ? readJpeg(bytes) : type === 'image/png' ? await readPng(bytes) : isBitmap(type) ? await readBitmap(bytes, type, pause) : undefined;
  if (!image) throw new ImageError(`unsupported:${type ?? 'unknown'}`);
  // Rasterized images say what size to show them at (CSS pixels), which may differ from their pixel size.
  if (size?.width && size.height) {
    image.width = size.width * 0.75;
    image.height = size.height * 0.75;
  }
  return image;
}

/** Formats that are read to their pixels. */
export const isBitmap = (type: string | undefined): boolean => type === 'image/gif' || type === 'image/bmp' || type === 'image/webp';

async function readBitmap(bytes: Uint8Array, type?: string, pause?: Pause): Promise<PdfImage> {
  const room = (width: number, height: number) => {
    if (width * height > MAX_PIXELS) throw new ImageError('too-large');
  };
  let raster: Raster;
  try {
    if (type === 'image/webp') raster = await (await import('./webp.js')).readWebp(bytes, room, pause);
    else {
      const { readBmp, readGif } = await import('./bitmap.js');
      raster = (type === 'image/gif' ? readGif : readBmp)(bytes, room);
    }
  } catch (error) {
    // Reading past the end of a file that was cut short.
    throw error instanceof ImageError ? error : new ImageError('damaged');
  }
  const image = rasterImage(raster);
  if (raster.exif) {
    // Some programs start it as a JPEG does.
    const start = String.fromCharCode(...raster.exif.subarray(0, 4)) === 'Exif' ? 6 : 0;
    image.orientation = exifOrientation(raster.exif, start, raster.exif.length);
    if (image.orientation >= 5) [image.width, image.height] = [image.height, image.width];
  }
  return image;
}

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

/** Whether these pixels pack better as differences, as photos do and drawings do not: tried on a part of them. */
async function betterPredicted(pixels: Uint8Array, stride: number, step: number, deflate: Deflate): Promise<boolean> {
  const rows = pixels.length / stride;
  const some = Math.min(rows, Math.max(1, Math.ceil(200_000 / stride)));
  const start = (rows - some) >> 1;
  const part = pixels.subarray(start * stride, (start + some) * stride);
  const [plain, differences] = [await deflate(part), await deflate(predicted(part, stride, step))];
  return plain !== null && differences !== null && differences.length < plain.length;
}

// ---- JPEG ---------------------------------------------------------------------------

function readJpeg(bytes: Uint8Array): PdfImage {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  let width = 0;
  let height = 0;
  let components = 0;
  let precision = 8;
  let adobe = false;
  let orientation = 1;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) throw new ImageError('damaged');
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      at += 2;
      continue;
    }
    const length = view.getUint16(at + 2);
    const start = at + 4;
    if (start + length - 2 > bytes.length) throw new ImageError('damaged');
    if (marker === 0xe1 && length > 16 && String.fromCharCode(...bytes.subarray(start, start + 4)) === 'Exif') orientation = exifOrientation(bytes, start + 6, start + length - 2);
    if (marker === 0xee && String.fromCharCode(...bytes.subarray(start, start + 5)) === 'Adobe') adobe = true;
    // Start of frame: every SOFn except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      precision = bytes[start];
      height = view.getUint16(start + 1);
      width = view.getUint16(start + 3);
      components = bytes[start + 5];
      break;
    }
    if (marker === 0xda || marker === 0xd9) break;
    at = start + length - 2;
  }
  if (!width || !height) throw new ImageError('damaged');
  if (precision !== 8 || ![1, 3, 4].includes(components)) throw new ImageError('unsupported:image/jpeg');
  const swap = orientation >= 5;
  const px = 0.75;
  return {
    width: (swap ? height : width) * px,
    height: (swap ? width : height) * px,
    orientation,
    cmyk: components === 4,
    async write(file) {
      const dict: PdfDict = {
        Type: name('XObject'),
        Subtype: name('Image'),
        Width: width,
        Height: height,
        ColorSpace: name(components === 1 ? 'DeviceGray' : components === 3 ? 'DeviceRGB' : 'DeviceCMYK'),
        BitsPerComponent: 8,
        Filter: name('DCTDecode'),
        // Photoshop writes CMYK JPEGs inverted, and says so with an Adobe marker.
        Decode: components === 4 && adobe ? [1, 0, 1, 0, 1, 0, 1, 0] : undefined,
      };
      return file.addStream(dict, binary(bytes));
    },
  };
}

function exifOrientation(bytes: Uint8Array, tiff: number, end: number): number {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset + tiff, end - tiff);
    const little = view.getUint16(0) === 0x4949;
    const ifd = view.getUint32(4, little);
    const count = view.getUint16(ifd, little);
    for (let entry = 0; entry < count; entry += 1) {
      const at = ifd + 2 + entry * 12;
      if (view.getUint16(at, little) === 0x0112) {
        const value = view.getUint16(at + 8, little);
        return value >= 1 && value <= 8 ? value : 1;
      }
    }
  } catch {
    // No usable EXIF data: leave the image as stored.
  }
  return 1;
}

// ---- PNG ----------------------------------------------------------------------------

async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new ImageError('no-decompression');
  const stream = new DecompressionStream('deflate');
  const writer = stream.writable.getWriter();
  writer.write(data as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => undefined);
  const reader = stream.readable.getReader();
  const out = new Uint8Array(limit);
  let length = 0;
  for (;;) {
    let result: ReadableStreamReadResult<Uint8Array>;
    try {
      result = await reader.read();
    } catch {
      // Data cut short: keep what arrived, as browsers do.
      break;
    }
    if (result.done) break;
    const room = Math.min(result.value.length, limit - length);
    out.set(result.value.subarray(0, room), length);
    length += room;
    if (length >= limit) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  return out;
}

interface PngHeader {
  width: number;
  height: number;
  depth: number;
  colorType: number;
  interlace: number;
  palette?: Uint8Array;
  transparency?: Uint8Array;
  data: Uint8Array;
}

function parsePng(bytes: Uint8Array): PngHeader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 8;
  const header: Partial<PngHeader> = {};
  const idat: Uint8Array[] = [];
  while (at + 8 <= bytes.length) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const start = at + 8;
    if (start + length > bytes.length) {
      if (type === 'IDAT') idat.push(bytes.subarray(start));
      break;
    }
    const chunk = bytes.subarray(start, start + length);
    if (type === 'IHDR') {
      header.width = view.getUint32(start);
      header.height = view.getUint32(start + 4);
      header.depth = chunk[8];
      header.colorType = chunk[9];
      header.interlace = chunk[12];
    } else if (type === 'PLTE') header.palette = chunk;
    else if (type === 'tRNS') header.transparency = chunk;
    else if (type === 'IDAT') idat.push(chunk);
    else if (type === 'IEND') break;
    at = start + length + 4;
  }
  const { width, height, depth, colorType } = header;
  if (!width || !height || !idat.length) throw new ImageError('damaged');
  const valid: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
  if (!valid[colorType!]?.includes(depth!)) throw new ImageError('damaged');
  if (colorType === 3 && !header.palette) throw new ImageError('damaged');
  const data = new Uint8Array(idat.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of idat) {
    data.set(part, offset);
    offset += part.length;
  }
  return { ...(header as PngHeader), data };
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

function paletteSpace(palette: Uint8Array): PdfDict[string] {
  const entries = Math.min(256, Math.floor(palette.length / 3));
  return [name('Indexed'), name('DeviceRGB'), entries - 1, new Hex(binary(palette.subarray(0, entries * 3)))];
}

async function readPng(bytes: Uint8Array): Promise<PdfImage> {
  const png = parsePng(bytes);
  const { width, height, depth, colorType } = png;
  if (width * height > MAX_PIXELS) throw new ImageError('too-large');
  const base = { width: width * 0.75, height: height * 0.75, orientation: 1 };
  const colors = colorType === 2 || colorType === 6 ? 3 : 1;

  // No alpha and no interlacing: the compressed rows go into the PDF as they are.
  const keyed = png.transparency && (colorType === 0 || colorType === 2);
  if (!png.interlace && (colorType === 0 || colorType === 2 || (colorType === 3 && !png.transparency))) {
    return {
      ...base,
      async write(file) {
        const dict: PdfDict = {
          Type: name('XObject'),
          Subtype: name('Image'),
          Width: width,
          Height: height,
          ColorSpace: colorType === 3 ? paletteSpace(png.palette!) : name(colors === 3 ? 'DeviceRGB' : 'DeviceGray'),
          BitsPerComponent: depth,
          Filter: name('FlateDecode'),
          DecodeParms: { Predictor: 15, Colors: colors, BitsPerComponent: depth, Columns: width },
        };
        if (keyed) {
          // tRNS for gray and RGB is one colour that is fully transparent: a colour-key mask.
          const view = new DataView(png.transparency!.buffer, png.transparency!.byteOffset, png.transparency!.byteLength);
          const key = Array.from({ length: colors }, (_, index) => (png.transparency!.length >= (index + 1) * 2 ? view.getUint16(index * 2) : 0));
          dict.Mask = key.flatMap((value) => [value, value]);
        }
        return file.addStream(dict, binary(png.data));
      },
    };
  }

  return pixelImage(width, height, await decodePng(png));
}

/** An image of these pixels: grey, RGB or palette numbers, and how opaque each is. */
export function pixelImage(width: number, height: number, { color, alpha, palette }: { color: Uint8Array; alpha?: Uint8Array; palette?: Uint8Array }): PdfImage {
  return {
    width: width * 0.75,
    height: height * 0.75,
    orientation: 1,
    async write(file, deflate) {
      const pack = async (data: Uint8Array): Promise<[PdfDict, string]> => {
        const parts = data.length / (width * height);
        const differences = deflate && !palette && (await betterPredicted(data, width * parts, parts, deflate));
        const packed = (await deflate?.(differences ? predicted(data, width * parts, parts) : data)) ?? null;
        if (packed === null) return [{}, binary(data)];
        return [{ Filter: name('FlateDecode'), DecodeParms: differences ? { Predictor: 15, Colors: parts, BitsPerComponent: 8, Columns: width } : undefined }, packed];
      };
      let smask: Ref | undefined;
      if (alpha) {
        const [filter, data] = await pack(alpha);
        smask = file.addStream({ Type: name('XObject'), Subtype: name('Image'), Width: width, Height: height, ColorSpace: name('DeviceGray'), BitsPerComponent: 8, ...filter }, data);
      }
      const [filter, data] = await pack(color);
      return file.addStream(
        {
          Type: name('XObject'),
          Subtype: name('Image'),
          Width: width,
          Height: height,
          ColorSpace: palette ? paletteSpace(palette) : name(color.length === width * height ? 'DeviceGray' : 'DeviceRGB'),
          BitsPerComponent: 8,
          SMask: smask,
          ...filter,
        },
        data,
      );
    },
  };
}

const ADAM7: Array<[number, number, number, number]> = [
  [0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2],
];

/** Decode PNG rows to 8-bit samples: colour (gray, RGB, or palette indices) and, if any pixel is not opaque, alpha. */
async function decodePng(png: PngHeader): Promise<{ color: Uint8Array; alpha?: Uint8Array; palette?: Uint8Array }> {
  const { width, height, depth, colorType } = png;
  const channels = CHANNELS[colorType];
  const bitsPerPixel = channels * depth;
  const bytesPerPixel = Math.max(1, bitsPerPixel >> 3);
  const passes = png.interlace ? ADAM7 : [[0, 0, 1, 1] as [number, number, number, number]];
  const sizes = passes.map(([x0, y0, dx, dy]) => [Math.ceil((width - x0) / dx), Math.ceil((height - y0) / dy)] as const);
  const total = sizes.reduce((sum, [w, h]) => sum + (w && h ? h * (1 + Math.ceil((w * bitsPerPixel) / 8)) : 0), 0);
  const raw = await inflate(png.data, total);

  const keepPalette = colorType === 3 && !png.transparency;
  const outColors = colorType === 2 || colorType === 6 || (colorType === 3 && !keepPalette) ? 3 : 1;
  const color = new Uint8Array(width * height * outColors);
  const alpha = new Uint8Array(width * height).fill(255);
  let translucent = false;
  const keyed = png.transparency && (colorType === 0 || colorType === 2) ? new DataView(png.transparency.buffer, png.transparency.byteOffset, png.transparency.byteLength) : undefined;
  const max = (1 << depth) - 1;

  let offset = 0;
  passes.forEach(([x0, y0, dx, dy], pass) => {
    const [passWidth, passHeight] = sizes[pass];
    if (!passWidth || !passHeight) return;
    const stride = Math.ceil((passWidth * bitsPerPixel) / 8);
    let previous = new Uint8Array(stride);
    for (let row = 0; row < passHeight; row += 1) {
      const filter = raw[offset];
      const line = raw.slice(offset + 1, offset + 1 + stride);
      offset += 1 + stride;
      unfilter(filter, line, previous, bytesPerPixel);
      previous = line;
      const y = y0 + row * dy;
      for (let column = 0; column < passWidth; column += 1) {
        const x = x0 + column * dx;
        const pixel = y * width + x;
        const sample = (channel: number): number => {
          const index = column * channels + channel;
          if (depth === 8) return line[index];
          if (depth === 16) return (line[index * 2] << 8) | line[index * 2 + 1];
          const bit = index * depth;
          return (line[bit >> 3] >> (8 - depth - (bit & 7))) & max;
        };
        const to8 = (value: number) => (depth === 16 ? value >> 8 : depth < 8 ? Math.round((value * 255) / max) : value);
        if (colorType === 3) {
          const index = sample(0);
          if (keepPalette) color[pixel] = index;
          else {
            color.set(png.palette!.subarray(index * 3, index * 3 + 3), pixel * 3);
            const a = index < png.transparency!.length ? png.transparency![index] : 255;
            alpha[pixel] = a;
            if (a !== 255) translucent = true;
          }
          continue;
        }
        const gray = colorType === 0 || colorType === 4;
        const values = gray ? [sample(0)] : [sample(0), sample(1), sample(2)];
        values.forEach((value, channel) => (color[pixel * outColors + channel] = to8(value)));
        let a = 255;
        if (colorType === 4) a = to8(sample(1));
        else if (colorType === 6) a = to8(sample(3));
        else if (keyed && values.every((value, channel) => value === keyed.getUint16(channel * 2))) a = 0;
        alpha[pixel] = a;
        if (a !== 255) translucent = true;
      }
    }
  });
  return { color, alpha: translucent ? alpha : undefined, palette: keepPalette ? png.palette : undefined };
}

function unfilter(filter: number, line: Uint8Array, previous: Uint8Array, bpp: number): void {
  for (let index = 0; index < line.length; index += 1) {
    const left = index >= bpp ? line[index - bpp] : 0;
    const up = previous[index];
    const upLeft = index >= bpp ? previous[index - bpp] : 0;
    let add = 0;
    if (filter === 1) add = left;
    else if (filter === 2) add = up;
    else if (filter === 3) add = (left + up) >> 1;
    else if (filter === 4) {
      const p = left + up - upLeft;
      const pa = Math.abs(p - left);
      const pb = Math.abs(p - up);
      const pc = Math.abs(p - upLeft);
      add = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
    }
    line[index] = (line[index] + add) & 0xff;
  }
}

/** The matrix that draws an image with EXIF `orientation` into the box x, y (bottom), w, h. */
export function orientationMatrix(orientation: number, x: number, y: number, w: number, h: number): number[] {
  switch (orientation) {
    case 2: return [-w, 0, 0, h, x + w, y];
    case 3: return [-w, 0, 0, -h, x + w, y + h];
    case 4: return [w, 0, 0, -h, x, y + h];
    case 5: return [0, -h, -w, 0, x + w, y + h];
    case 6: return [0, -h, w, 0, x, y + h];
    case 7: return [0, h, w, 0, x, y];
    case 8: return [0, h, -w, 0, x + w, y];
    default: return [w, 0, 0, h, x, y];
  }
}
