import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeAv1 } from '../av1.js';
import { readAvif } from '../avif.js';
import { sniff } from '../image.js';
import { writePdf } from '../index.js';

/**
 * AV1 streams, and the hash of the samples dav1d finds in them. The first ones are drawings encoded with libaom; those with
 * commas in their names are random headers and random data, which use every tool there is.
 */
const streams: Record<string, { data: string; sha256: string }> = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/avif.json'), 'utf8'));
const stream = (name: string) => new Uint8Array(Buffer.from(streams[name].data, 'base64'));

// ---- a file around them ---------------------------------------------------------------

const u = (value: number, size: number) => Array.from({ length: size }, (_, index) => Math.floor(value / 256 ** (size - 1 - index)) & 255);
const text = (value: string) => Array.from(Buffer.from(value));
const box = (kind: string, ...parts: ArrayLike<number>[]) => {
  const body = parts.flatMap((part) => Array.from(part));
  return [...u(body.length + 8, 4), ...text(kind), ...body];
};
interface Item {
  type?: string;
  data: ArrayLike<number>;
  properties?: number[][];
  to?: Record<string, number[]>;
  inside?: boolean;
}
/** Items are numbered from 1; the first one is the picture. */
function file(items: Item[], brand = 'avif'): Uint8Array {
  const make = (start: number) => {
    const properties = items.flatMap((item) => item.properties ?? []);
    let at = start;
    let inner = 0;
    let next = 0;
    const places = items.map(({ data, inside }, index) => {
      const place = inside ? inner : at;
      if (inside) inner += data.length;
      else at += data.length;
      return [...u(index + 1, 2), ...u(inside ? 1 : 0, 2), 0, 0, ...u(1, 2), ...u(place, 4), ...u(data.length, 4)];
    });
    return [
      ...box('ftyp', text(brand), u(0, 4), text(brand === 'avif' ? 'mif1' : 'avif')),
      ...box(
        'meta',
        u(0, 4),
        box('pitm', u(0, 4), u(1, 2)),
        box('iloc', u(2 ** 24, 4), [0x44, 0], u(items.length, 2), places.flat()),
        box('iinf', u(0, 4), u(items.length, 2), items.flatMap(({ type = 'av01' }, index) => box('infe', u(2 * 2 ** 24, 4), u(index + 1, 2), u(0, 2), text(type), [0]))),
        box('iref', u(0, 4), items.flatMap(({ to = {} }, index) => Object.entries(to).flatMap(([kind, list]) => box(kind, u(index + 1, 2), u(list.length, 2), list.flatMap((id) => u(id, 2)))))),
        box('iprp', box('ipco', properties.flat()), box('ipma', u(0, 4), u(items.length, 4), items.flatMap(({ properties: own = [] }, index) => [...u(index + 1, 2), own.length, ...own.map(() => (next += 1) | 0x80)]))),
        box('idat', items.flatMap(({ data, inside }) => (inside ? Array.from(data) : []))),
      ),
    ];
  };
  const head = make(0).length + 8;
  const body = items.flatMap(({ data, inside }) => (inside ? [] : Array.from(data)));
  return Uint8Array.from([...make(head), ...box('mdat', body)]);
}
const open = (bytes: Uint8Array, room: (width: number, height: number) => void = () => {}) => readAvif(bytes, room);
const nclx = (primaries: number, transfer: number, matrix: number, full = true) => box('colr', text('nclx'), u(primaries, 2), u(transfer, 2), u(matrix, 2), [full ? 128 : 0]);
const pixel = ({ data, width }: { data: Uint8Array; width: number }, x: number, y: number) => Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4));
const doc = (...srcs: string[]) => ({ type: 'doc' as const, children: srcs.map((src) => ({ type: 'paragraph' as const, children: [{ type: 'image' as const, src, alt: src }] })) });

describe('AV1 pictures', () => {
  it.each(Object.keys(streams))('%s has the samples other programs find in it', async (name) => {
    const { planes, strides, width, height, sequence: s } = await decodeAv1(stream(name), () => {});
    const hash = createHash('sha256');
    planes.forEach((data, plane) => {
      const wide = plane ? (width + s.subX) >> s.subX : width;
      const tall = plane ? (height + s.subY) >> s.subY : height;
      for (let y = 0; y < tall; y += 1) hash.update(Buffer.from(data.slice(y * strides[plane], y * strides[plane] + wide).buffer));
    });
    expect(hash.digest('hex')).toBe(streams[name].sha256);
  });

  it('never hang or break on damaged data', async () => {
    let state = 7;
    const random = () => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return state / 0x80000000;
    };
    const names = Object.keys(streams);
    for (let round = 0; round < 400; round += 1) {
      let data = stream(names[round % names.length]);
      if (random() < 0.3) data = data.slice(0, Math.floor(random() * data.length));
      for (let change = Math.floor(random() * 4); change >= 0; change -= 1) data[Math.floor(random() ** 3 * data.length)] = random() * 256;
      const result = await decodeAv1(data, (width, height) => {
        if (width * height > 1e5) throw new Error('large');
      }).catch((error: Error) => error.message);
      if (typeof result === 'string') expect(result).toMatch(/^(damaged|large|unsupported:image\/avif)$/);
    }
  });

  it('are left to others when they get better with every layer', async () => {
    const once = stream('grey');
    await expect(decodeAv1(Uint8Array.from([...once, ...once]), () => {})).rejects.toThrow('unsupported');
  });
});

describe('AVIF files', () => {
  it('are known by any of their brands', () => {
    expect(sniff(file([{ data: [] }]))).toBe('image/avif');
    expect(sniff(file([{ data: [] }], 'mif1'))).toBe('image/avif');
    expect(sniff(Uint8Array.from(box('ftyp', text('heic'), u(0, 4), text('mif1heic'))))).toBeUndefined();
  });

  it('are turned, mirrored and cut as they say', async () => {
    const plain = await open(file([{ data: stream('photo') }]));
    const { width: w, height: h } = plain;
    expect([w, h]).toEqual([131, 99]);
    const at = async (x: number, y: number, ...properties: number[][]) => {
      const out = await open(file([{ data: stream('photo'), properties }]));
      return [out.width, out.height, ...pixel(out, x, y)];
    };
    expect(await at(4, 9, box('irot', [1]))).toEqual([h, w, ...pixel(plain, w - 10, 4)]);
    expect(await at(4, 9, box('irot', [2]))).toEqual([w, h, ...pixel(plain, w - 5, h - 10)]);
    expect(await at(4, 9, box('irot', [3]))).toEqual([h, w, ...pixel(plain, 9, h - 5)]);
    expect(await at(4, 9, box('imir', [0]))).toEqual([w, h, ...pixel(plain, 4, h - 10)]);
    expect(await at(4, 9, box('imir', [1]))).toEqual([w, h, ...pixel(plain, w - 5, 9)]);
    const cut = box('clap', ...[31, 1, 19, 1, 0, 1, 0, 1].map((value) => u(value, 4)));
    expect(await at(0, 0, cut)).toEqual([31, 19, ...pixel(plain, 50, 40)]);
    expect(await at(0, 0, cut, box('irot', [1]))).toEqual([19, 31, ...pixel(plain, 80, 40)]);
    // Cut outside the picture: as if it were not there.
    expect((await at(0, 0, box('clap', ...[500, 1, 19, 1, 0, 1, 0, 1].map((value) => u(value, 4))))).slice(0, 2)).toEqual([w, h]);
  });

  it('are put together from tiles, and have their opacity', async () => {
    const alpha = box('auxC', u(0, 4), text('urn:mpeg:mpegB:cicp:systems:auxiliary:alpha'), [0]);
    const single = await open(file([{ data: stream('grey') }]));
    const grid = [0, 0, 1, 1, ...u(70, 2), ...u(100, 2)];
    const tile = { data: stream('grey') };
    const out = await open(file([{ type: 'grid', data: grid, inside: true, to: { dimg: [2, 3, 4, 5] } }, tile, tile, tile, tile]));
    expect([out.width, out.height]).toEqual([70, 100]);
    expect(pixel(out, 45, 70)).toEqual(pixel(single, 5, 6));
    const clear = await open(file([{ data: stream('grey') }, { data: stream('grey'), properties: [alpha], to: { auxl: [1] } }]));
    const [value] = pixel(single, 30, 50);
    expect(pixel(clear, 30, 50)).toEqual([value, value, value, value]);
    // Its colours were made darker by its opacity before.
    const multiplied = await open(file([{ data: stream('grey'), to: { prem: [2] } }, { data: stream('grey'), properties: [alpha], to: { auxl: [1] } }]));
    expect(pixel(multiplied, 30, 50)).toEqual([255, 255, 255, value]);
    await expect(open(file([{ type: 'grid', data: grid, inside: true, to: { dimg: [2, 3] } }, tile, tile]))).rejects.toThrow('damaged');
  });

  it('have their colours brought into sRGB', async () => {
    const color = async (...properties: number[][]) => pixel(await open(file([{ data: stream('lossless'), properties }])), 12, 9).slice(0, 3);
    const profile = (columns: number[], curve: number[]) => {
      const fixed = (value: number) => u(Math.round(value * 65536) >>> 0, 4);
      const tags = ['rXYZ', 'gXYZ', 'bXYZ', 'rTRC'];
      const list = tags.flatMap((tag, index) => [...text(tag), ...u(132 + 48 + index * 20, 4), ...u(20, 4)]);
      const xyz = [0, 1, 2].flatMap((index) => [...text('XYZ '), ...u(0, 4), ...columns.slice(index * 3, index * 3 + 3).flatMap(fixed)]);
      return box('colr', text('prof'), u(0, 16), text('RGB '), u(0, 108), u(4, 4), list, xyz, text('curv'), u(0, 4), u(curve.length, 4), curve.flatMap((value) => u(value, 2)), u(0, 8));
    };
    const plain = await color(nclx(1, 13, 6));
    expect(await color(nclx(2, 2, 2))).toEqual(plain);
    const p3 = [0.51512, 0.2412, -0.00105, 0.29198, 0.69225, 0.04189, 0.1571, 0.06657, 0.78407];
    const srgb = [0.43607, 0.22249, 0.01392, 0.38515, 0.71687, 0.09708, 0.14307, 0.06061, 0.7141];
    expect(await color(nclx(1, 13, 6), profile(srgb, [0, 0, 0]))).toEqual(plain);
    expect(await color(nclx(1, 13, 6), box('colr', text('prof'), u(0, 40)))).toEqual(plain);
    const wide = await color(nclx(12, 13, 6));
    const described = await color(nclx(1, 13, 6), profile(p3, [0, 0, 0]));
    // Further from grey than they would be as sRGB, and the same however they are described.
    const range = (values: number[]) => Math.max(...values) - Math.min(...values);
    expect(range(wide)).toBeGreaterThan(range(plain));
    wide.forEach((value, index) => expect(Math.abs(value - described[index])).toBeLessThanOrEqual(1));
    expect(await color(nclx(1, 4, 6))).not.toEqual(plain);
    const grey = async (transfer: number) => pixel(await open(file([{ data: stream('grey'), properties: [nclx(9, transfer, 9)] }])), 30, 50);
    const [value] = pixel(await open(file([{ data: stream('grey') }])), 30, 50);
    for (const transfer of [16, 18]) {
      const [r, g, b] = await grey(transfer);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(1);
      expect(r).toBeGreaterThan(value);
      expect(r).toBeLessThan(255);
    }
  });

  it('go into the PDF without a browser, the same with every compression', async () => {
    const pictures: Record<string, Uint8Array> = { photo: file([{ data: stream('photo') }]), screen: file([{ data: stream('screen') }]) };
    for (const compress of [true, 'stable'] as const) {
      const { warnings, data } = await writePdf(doc('photo', 'screen'), { compress, loadImage: async (src) => pictures[src] });
      expect(warnings).toEqual([]);
      expect(Buffer.from(data).toString('latin1')).toMatch(/\/Width 131\b/);
    }
  });

  it('say why when they cannot', async () => {
    const warn = async (bytes: Uint8Array) => (await writePdf(doc('x'), { loadImage: async () => bytes })).warnings;
    const damaged = ['Images that could not be read (damaged files) were written as their alt text'];
    const good = file([{ data: stream('photo') }]);
    expect(await warn(good.slice(0, 60))).toEqual(damaged);
    expect(await warn(good.slice(0, good.length - 300))).toEqual(damaged);
    const unknown = ['Images in a format PDF cannot hold were written as their alt text'];
    expect(await warn(file([{ type: 'hvc1', data: stream('photo') }]))).toEqual(unknown);
    expect(await warn(file([{ data: stream('photo'), properties: [box('lsel', [0, 1])] }]))).toEqual(unknown);
    expect(await warn(file([{ type: 'grid', data: [0, 1, 0, 0, ...u(90000, 4), ...u(90000, 4)], to: { dimg: [2] } }, { data: stream('photo') }]))).toEqual(['Images over 50 megapixels were written as their alt text']);
  });

  it('never hang or break when damaged', async () => {
    const alpha = box('auxC', u(0, 4), text('urn:mpeg:mpegB:cicp:systems:auxiliary:alpha'), [0]);
    const good = file([{ data: stream('grey'), properties: [nclx(9, 16, 9), box('irot', [1])], to: { prem: [2] } }, { data: stream('grey'), properties: [alpha], to: { auxl: [1] } }]);
    let state = 5;
    const random = () => {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      return state / 0x80000000;
    };
    for (let round = 0; round < 600; round += 1) {
      const data = good.slice(0, random() < 0.2 ? Math.floor(random() * good.length) : good.length);
      for (let change = Math.floor(random() * 3); change >= 0; change -= 1) data[Math.floor(random() * Math.min(700, data.length))] = random() * 256;
      const result = await open(data, (width, height) => {
        if (width * height > 1e5) throw new Error('large');
      }).catch((error: Error) => error.message);
      if (typeof result === 'string') expect(result).toMatch(/^(damaged|large|unsupported:image\/avif)$/);
    }
  });
});
