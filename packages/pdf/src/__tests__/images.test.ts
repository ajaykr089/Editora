import { deflateSync, inflateSync } from 'node:zlib';
import type { Block, Doc, Inline } from '../ast.js';
import { orientationMatrix } from '../image.js';
import { writePdf, type PdfOptions } from '../index.js';
import { parsePdf } from './parse.js';

const doc = (...children: Block[]): Doc => ({ type: 'doc', children });
// Alt text by default: images without it get a warning (screen readers cannot describe them).
const image = (src: string, alt = 'picture'): Block => ({ type: 'image', src, ...(alt ? { alt } : {}) });
const p = (...children: Inline[]): Block => ({ type: 'paragraph', children });

// ---- building test images ---------------------------------------------------------

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

interface PngSpec {
  width: number;
  height: number;
  colorType: 0 | 2 | 3 | 4 | 6;
  depth: number;
  interlace?: boolean;
  palette?: number[];
  transparency?: number[];
  /** Samples of a pixel, at the PNG's bit depth. */
  pixel: (x: number, y: number) => number[];
}

const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const ADAM7 = [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]];

/** A PNG file, with each row using the next of the five filters, so the decoder meets all of them. */
function png(spec: PngSpec): Buffer {
  const channels = CHANNELS[spec.colorType];
  const bpp = Math.max(1, (channels * spec.depth) >> 3);
  const passes = spec.interlace ? ADAM7 : [[0, 0, 1, 1]];
  const rows: Buffer[] = [];
  let filter = 0;
  for (const [x0, y0, dx, dy] of passes) {
    const width = Math.ceil((spec.width - x0) / dx);
    const height = Math.ceil((spec.height - y0) / dy);
    if (!width || !height) continue;
    const stride = Math.ceil((width * channels * spec.depth) / 8);
    let previous = Buffer.alloc(stride);
    for (let row = 0; row < height; row += 1) {
      const raw = Buffer.alloc(stride);
      for (let column = 0; column < width; column += 1) {
        spec.pixel(x0 + column * dx, y0 + row * dy).forEach((value, channel) => {
          const index = column * channels + channel;
          if (spec.depth === 8) raw[index] = value;
          else if (spec.depth === 16) raw.writeUInt16BE(value, index * 2);
          else {
            const bit = index * spec.depth;
            raw[bit >> 3] |= value << (8 - spec.depth - (bit & 7));
          }
        });
      }
      const out = Buffer.alloc(stride + 1);
      out[0] = filter;
      for (let index = 0; index < stride; index += 1) {
        const left = index >= bpp ? raw[index - bpp] : 0;
        const up = previous[index];
        const upLeft = index >= bpp ? previous[index - bpp] : 0;
        const paeth = () => {
          const p = left + up - upLeft;
          const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
          return pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
        };
        const predict = [0, left, up, (left + up) >> 1, paeth()][filter];
        out[index + 1] = (raw[index] - predict) & 0xff;
      }
      rows.push(out);
      previous = raw;
      filter = (filter + 1) % 5;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(spec.width, 0);
  header.writeUInt32BE(spec.height, 4);
  header[8] = spec.depth;
  header[9] = spec.colorType;
  header[12] = spec.interlace ? 1 : 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    ...(spec.palette ? [chunk('PLTE', Buffer.from(spec.palette))] : []),
    ...(spec.transparency ? [chunk('tRNS', Buffer.from(spec.transparency))] : []),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Just enough JPEG for the reader: SOI, optional extra segments, a frame header, EOI. */
function jpeg(width: number, height: number, components: number, extra: Buffer[] = [], precision = 8): Buffer {
  const sof = Buffer.alloc(2 + 8 + components * 3);
  sof.writeUInt16BE(0xffc0, 0);
  sof.writeUInt16BE(8 + components * 3, 2);
  sof[4] = precision;
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = components;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), ...extra, sof, Buffer.from([0xff, 0xd9])]);
}

function exif(orientation: number): Buffer {
  const tiff = Buffer.alloc(8 + 2 + 12 + 4);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(0x0112, 10);
  tiff.writeUInt16BE(3, 12);
  tiff.writeUInt32BE(1, 14);
  tiff.writeUInt16BE(orientation, 18);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const head = Buffer.alloc(4);
  head.writeUInt16BE(0xffe1, 0);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

const adobe = Buffer.concat([Buffer.from([0xff, 0xee, 0x00, 0x0e]), Buffer.from('Adobe', 'latin1'), Buffer.alloc(7)]);

// ---- reading the PDF back -----------------------------------------------------------

async function write(files: Record<string, Uint8Array>, blocks: Block[], options: PdfOptions = {}) {
  const result = await writePdf(doc(...blocks), { compress: false, loadImage: async (src) => files[src], ...options });
  const pdf = parsePdf(result.data);
  const xobjects = Array.from(pdf.objects.entries())
    .filter(([, body]) => body.includes('/Subtype /Image'))
    .map(([id, body]) => ({ id, dict: body.slice(0, body.indexOf('\nstream\n')), data: Buffer.from(pdf.streams.get(id)!, 'latin1') }));
  const main = xobjects.filter((object) => !xobjects.some((other) => other.dict.includes(`/SMask ${object.id} 0 R`)));
  const mask = (object: (typeof xobjects)[number]) => {
    const ref = /\/SMask (\d+) 0 R/.exec(object.dict);
    return ref ? xobjects.find((other) => other.id === Number(ref[1])) : undefined;
  };
  return { ...result, pdf, images: main, mask };
}

const draws = (content: string) => Array.from(content.matchAll(/q ([-\d. ]+) cm \/Im\d+ Do Q/g), (match) => match[1].split(' ').map(Number));

describe('JPEG', () => {
  it('embeds the file as it is, in its colour space, at 96 pixels per inch', async () => {
    for (const [components, space] of [[1, 'DeviceGray'], [3, 'DeviceRGB'], [4, 'DeviceCMYK']] as const) {
      const file = jpeg(64, 32, components);
      const { images, pdf, warnings } = await write({ 'a.jpg': file }, [image('a.jpg')]);
      expect(warnings).toEqual([]);
      expect(images).toHaveLength(1);
      expect(images[0].dict).toContain(`/ColorSpace /${space}`);
      expect(images[0].dict).toContain('/Filter /DCTDecode');
      expect(images[0].dict).not.toContain('/Decode ');
      expect(images[0].data.equals(file)).toBe(true);
      // 64 x 32 px at 96 per inch is 48 x 24 pt.
      const [[w, , , h, x]] = draws(pdf.pages[0].content);
      expect([w, h, x]).toEqual([48, 24, 72]);
    }
  });

  it('undoes the inversion of Adobe CMYK JPEGs', async () => {
    const { images } = await write({ 'a.jpg': jpeg(8, 8, 4, [adobe]) }, [image('a.jpg')]);
    expect(images[0].dict).toContain('/Decode [1 0 1 0 1 0 1 0]');
  });

  it('turns photos the way their EXIF orientation says', async () => {
    const { pdf } = await write({ 'a.jpg': jpeg(80, 40, 3, [exif(6)]) }, [image('a.jpg')]);
    // Shown 40 px wide and 80 tall (30 x 60 pt), drawn turned a quarter clockwise.
    const [[a, b, c, d, e, f]] = draws(pdf.pages[0].content);
    expect([a, b, c, d, e]).toEqual([0, -60, 30, 0, 72]);
    expect(f).toBeCloseTo(792 - 72 - 8.25 * 0 - 0, -2); // the top of the image box, from the bottom of the page
  });

  it('maps the image\'s top-left corner where each orientation puts it', () => {
    // [x, y] of the stored image's top-left corner (u = 0, v = 1) in a 10 x 20 box at 0, 0.
    const corner = (orientation: number) => {
      const [, , c, d, e, f] = orientationMatrix(orientation, 0, 0, 10, 20);
      return [c + e, d + f];
    };
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(corner)).toEqual([[0, 20], [10, 20], [10, 0], [0, 0], [0, 20], [10, 20], [10, 0], [0, 0]]);
  });

  it('writes the alt text for JPEGs it cannot use', async () => {
    const { pdf, warnings } = await write({ a: jpeg(8, 8, 3, [], 12), b: Buffer.from([0xff, 0xd8, 0xff, 0x00]) }, [image('a', 'twelve bit'), image('b', 'damaged')]);
    expect(pdf.pages[0].text.split('\n')).toEqual(['[twelve bit]', '[damaged]']);
    expect(warnings).toEqual(['Images in a format PDF cannot hold were written as their alt text', 'Images that could not be read (damaged files) were written as their alt text']);
  });
});

describe('PNG', () => {
  const gradient = (x: number, y: number, max: number) => ((x * 7 + y * 13) % (max + 1));

  it('embeds PNGs without transparency as they are, with the PNG predictor', async () => {
    const cases: Array<[PngSpec['colorType'], number, string]> = [
      [0, 1, 'DeviceGray'], [0, 2, 'DeviceGray'], [0, 4, 'DeviceGray'], [0, 8, 'DeviceGray'], [0, 16, 'DeviceGray'], [2, 8, 'DeviceRGB'], [2, 16, 'DeviceRGB'], [3, 4, 'Indexed'],
    ];
    for (const [colorType, depth, space] of cases) {
      const max = 2 ** depth - 1;
      const file = png({
        width: 9, height: 5, colorType, depth,
        palette: colorType === 3 ? Array.from({ length: 16 * 3 }, (_, index) => index * 5) : undefined,
        pixel: (x, y) => Array.from({ length: CHANNELS[colorType] }, (_, channel) => gradient(x + channel, y, colorType === 3 ? 15 : max)),
      });
      const { images } = await write({ 'a.png': file }, [image('a.png')]);
      expect(images[0].dict).toContain(space === 'Indexed' ? '/ColorSpace [/Indexed /DeviceRGB 15 <' : `/ColorSpace /${space}`);
      expect(images[0].dict).toContain(`/BitsPerComponent ${depth}/Filter /FlateDecode/DecodeParms <</Predictor 15/Colors ${colorType === 2 ? 3 : 1}/BitsPerComponent ${depth}/Columns 9>>`);
      expect(images[0].dict).not.toContain('SMask');
      // The rows are the PNG's own, filters and all (the test reader inflates Flate streams).
      const idat = file.subarray(file.indexOf('IDAT') + 4, file.indexOf('IEND') - 8);
      expect(images[0].data.equals(inflateSync(idat))).toBe(true);
    }
  });

  it('turns tRNS of gray and RGB PNGs into a colour-key mask', async () => {
    const file = png({ width: 4, height: 4, colorType: 2, depth: 8, transparency: [0, 1, 0, 2, 0, 3], pixel: (x) => [x, 2, 3] });
    const { images } = await write({ 'a.png': file }, [image('a.png')]);
    expect(images[0].dict).toContain('/Mask [1 1 2 2 3 3]');
  });

  const decoded = async (spec: PngSpec) => {
    const { images, mask } = await write({ 'a.png': png(spec) }, [image('a.png')]);
    return { dict: images[0].dict, color: images[0].data, alpha: mask(images[0])?.data };
  };

  it('decodes PNGs with an alpha channel into colour and a soft mask, at 8 bits', async () => {
    const rgba = await decoded({ width: 7, height: 6, colorType: 6, depth: 8, pixel: (x, y) => [x * 30, y * 40, 200, (x + y) * 20] });
    expect(rgba.dict).toContain('/ColorSpace /DeviceRGB/BitsPerComponent 8/SMask');
    for (let y = 0; y < 6; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        expect(Array.from(rgba.color.subarray((y * 7 + x) * 3, (y * 7 + x) * 3 + 3))).toEqual([x * 30, y * 40, 200]);
        expect(rgba.alpha![y * 7 + x]).toBe((x + y) * 20);
      }
    }
    const wide = await decoded({ width: 3, height: 2, colorType: 4, depth: 16, pixel: (x) => [x * 0x1234, 0x8000] });
    expect(Array.from(wide.color)).toEqual([0x00, 0x12, 0x24, 0x00, 0x12, 0x24]);
    expect(Array.from(wide.alpha!)).toEqual([0x80, 0x80, 0x80, 0x80, 0x80, 0x80]);
  });

  it('decodes palette transparency into RGB and a soft mask', async () => {
    const result = await decoded({
      width: 5, height: 1, colorType: 3, depth: 2, palette: [255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9], transparency: [0, 128], pixel: (x) => [x % 4],
    });
    expect(Array.from(result.color)).toEqual([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9, 255, 0, 0]);
    expect(Array.from(result.alpha!)).toEqual([0, 128, 255, 255, 0]);
  });

  it('decodes interlaced PNGs', async () => {
    const result = await decoded({ width: 11, height: 9, colorType: 0, depth: 4, interlace: true, pixel: (x, y) => [(x + y * 3) % 16] });
    // No transparency: no soft mask, and 4-bit gray scaled to 8 bits.
    expect(result.alpha).toBeUndefined();
    for (let y = 0; y < 9; y += 1) for (let x = 0; x < 11; x += 1) expect(result.color[y * 11 + x]).toBe(((x + y * 3) % 16) * 17);
    const rgb = await decoded({ width: 10, height: 10, colorType: 2, depth: 8, interlace: true, pixel: (x, y) => [x, y, x + y] });
    expect(Array.from(rgb.color.subarray(3 * 55, 3 * 55 + 3))).toEqual([5, 5, 10]);
  });

  it('leaves out the soft mask when every pixel is opaque', async () => {
    const result = await decoded({ width: 3, height: 3, colorType: 6, depth: 8, pixel: () => [1, 2, 3, 255] });
    expect(result.alpha).toBeUndefined();
    expect(result.dict).not.toContain('SMask');
  });

  it('refuses images over 50 megapixels without decoding them', async () => {
    const file = png({ width: 1, height: 1, colorType: 6, depth: 8, pixel: () => [0, 0, 0, 0] });
    file.writeUInt32BE(10000, 16);
    file.writeUInt32BE(10000, 20);
    const { warnings } = await write({ 'a.png': file }, [image('a.png', 'huge')]);
    expect(warnings).toEqual(['Images over 50 megapixels were written as their alt text']);
  });

  it('compresses decoded images', async () => {
    const file = png({ width: 64, height: 64, colorType: 6, depth: 8, pixel: (x) => [x, x, x, 100] });
    const result = await writePdf(doc(image('a.png')), { loadImage: async () => file });
    const dicts = Array.from(parsePdf(result.data).objects.values()).filter((body) => body.includes('/Subtype /Image'));
    expect(dicts).toHaveLength(2);
    for (const body of dicts) expect(body).toContain('/Filter /FlateDecode');
    const stream = Array.from(parsePdf(result.data).streams.values()).find((data) => data.length === 64 * 64 * 3);
    expect(stream).toBeDefined();
  });
});

describe('placing images', () => {
  const big = png({ width: 2000, height: 500, colorType: 0, depth: 8, pixel: () => [128] });
  const tall = png({ width: 300, height: 4000, colorType: 0, depth: 8, pixel: () => [128] });

  it('scales images down to the text width and the page height, never up', async () => {
    const { pdf } = await write({ big, tall, small: png({ width: 40, height: 20, colorType: 0, depth: 8, pixel: () => [0] }) }, [image('big'), image('tall'), image('small')]);
    const all = pdf.pages.flatMap((page) => draws(page.content));
    expect(all[0][0]).toBeCloseTo(468);
    expect(all[0][3]).toBeCloseTo(117);
    expect(all[1][3]).toBeCloseTo(648);
    expect(all[2].slice(0, 4)).toEqual([30, 0, 0, 15]);
  });

  it('writes an image used twice once', async () => {
    const file = png({ width: 4, height: 4, colorType: 0, depth: 8, pixel: () => [0] });
    const { images, pdf } = await write({ 'a.png': file }, [image('a.png'), p({ type: 'text', text: 'and ' }, { type: 'image', src: 'a.png' })]);
    expect(images).toHaveLength(1);
    expect(draws(pdf.pages[0].content)).toHaveLength(2);
  });

  it('puts images inside text on the baseline, making the line taller', async () => {
    const file = png({ width: 40, height: 80, colorType: 0, depth: 8, pixel: () => [0] });
    const { pdf } = await write({ i: file }, [p({ type: 'text', text: 'before ' }, { type: 'image', src: 'i', alt: 'icon' }, { type: 'text', text: ' after' })]);
    const content = pdf.pages[0].content;
    const [[w, , , h, x, y]] = draws(content);
    expect([w, h]).toEqual([30, 60]);
    const baseline = Number(/<[0-9a-f]+> Tj/.exec(content) && /1 0 0 1 [\d.]+ ([\d.]+) Tm/.exec(content)![1]);
    expect(y).toBeCloseTo(baseline);
    expect(x).toBeGreaterThan(72);
    expect(content).toMatch(/\/Figure <<\/MCID \d+>> BDC\nq /);
    expect(pdf.pages[0].text.replace(/\n/g, '')).toBe('before  after');
  });

  it('breaks lines before and after an image when it does not fit', async () => {
    const file = png({ width: 600, height: 20, colorType: 0, depth: 8, pixel: () => [0] });
    const { pdf } = await write({ i: file }, [p({ type: 'text', text: 'word' }, { type: 'image', src: 'i' }, { type: 'text', text: 'next' })]);
    const content = pdf.pages[0].content;
    const ys = Array.from(content.matchAll(/1 0 0 1 [\d.]+ ([\d.]+) Tm/g), (match) => Number(match[1]));
    const [[, , , , , imageY]] = draws(content);
    expect(ys[0]).toBeGreaterThan(imageY);
    expect(ys[1]).toBeLessThan(imageY);
  });
});

describe('loading images', () => {
  const small = png({ width: 2, height: 2, colorType: 0, depth: 8, pixel: () => [0] });

  it('decodes data: URLs', async () => {
    const svg = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    const result = await writePdf(doc(image(`data:image/png;base64,${small.toString('base64')}`), image(`data:image/svg+xml,${svg}`, 'vector')));
    expect(parsePdf(result.data).text).toContain('/Subtype /Image');
    expect(result.warnings).toEqual(['SVG images need rasterizeImage to go into a PDF; their alt text was written instead']);
  });

  it('fetches http(s) URLs, and relative ones against baseUrl', async () => {
    const original = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (url: string) => {
      asked.push(url);
      return new Response(url.endsWith('gone.png') ? null : new Uint8Array(small), { status: url.endsWith('gone.png') ? 404 : 200 });
    }) as typeof fetch;
    try {
      const result = await writePdf(doc(image('https://cdn.example/a.png'), image('/img/b.png'), image('gone.png', 'gone')), { baseUrl: 'https://example.com/docs/' });
      expect(asked.sort()).toEqual(['https://cdn.example/a.png', 'https://example.com/docs/gone.png', 'https://example.com/img/b.png']);
      expect(result.warnings).toEqual(['Images that could not be loaded were written as their alt text']);
      const none = await writePdf(doc(image('file:///etc/passwd'), image('relative.png')));
      expect(asked).toHaveLength(3);
      expect(none.warnings).toEqual(['Images that could not be loaded were written as their alt text (2 times)']);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('treats a loadImage that throws like a missing image', async () => {
    const result = await writePdf(doc(image('x', 'alt')), { loadImage: async () => { throw new Error('offline'); } });
    expect(parsePdf(result.data).pages[0].text).toBe('[alt]');
    expect(result.warnings).toEqual(['Images that could not be loaded were written as their alt text']);
  });

  it('passes other formats through rasterizeImage, shown at the size it returns', async () => {
    const gif = Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1');
    const seen: string[] = [];
    const result = await write({ g: gif }, [image('g')], {
      rasterizeImage: async (_data, type) => {
        seen.push(type);
        return { data: png({ width: 20, height: 20, colorType: 0, depth: 8, pixel: () => [0] }), width: 100, height: 50 };
      },
    });
    expect(seen).toEqual(['image/gif']);
    expect(result.warnings).toEqual([]);
    expect(draws(result.pdf.pages[0].content)[0].slice(0, 4)).toEqual([75, 0, 0, 37.5]);
  });
});
