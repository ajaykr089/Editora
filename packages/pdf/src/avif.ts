/**
 * Read AVIF to pixels: the file around the pictures (ISO/IEC 23008-12), their colours and opacity. The pictures
 * themselves are read by av1.ts. Everything comes out as sRGB, as a browser's canvas gives it: wider colours are brought
 * into it, and those brighter than white (HDR) are toned down.
 */

import { decodeAv1, type Frame } from './av1.js';
import { ImageError, type Pause, type Raster } from './image.js';
import { exp, pow } from './steady.js';

const damaged = () => new ImageError('damaged');
const unsupported = () => new ImageError('unsupported:image/avif');

// ---- the file -----------------------------------------------------------------------

class Reader {
  at: number;
  constructor(
    readonly bytes: Uint8Array,
    start = 0,
    readonly end = bytes.length,
  ) {
    this.at = start;
  }
  number(size: number): number {
    let value = 0;
    if (this.at + size > this.end) throw damaged();
    for (let index = 0; index < size; index += 1) value = value * 256 + this.bytes[this.at++];
    return value;
  }
  signed(): number {
    return this.number(4) | 0;
  }
  kind(): string {
    return String.fromCharCode(this.number(1), this.number(1), this.number(1), this.number(1));
  }
  text(): string {
    let out = '';
    while (this.at < this.end) {
      const code = this.bytes[this.at++];
      if (!code) break;
      out += String.fromCharCode(code);
    }
    return out;
  }
  /** The boxes in here, one after the other. */
  *boxes(): Generator<[string, Reader]> {
    while (this.end - this.at >= 8) {
      const start = this.at;
      let size = this.number(4);
      const kind = this.kind();
      if (size === 1) size = this.number(8);
      else if (size === 0) size = this.end - start;
      if (size < this.at - start || start + size > this.end) throw damaged();
      yield [kind, new Reader(this.bytes, this.at, start + size)];
      this.at = start + size;
    }
  }
}

interface Property {
  kind: string;
  body: Reader;
}

interface Item {
  id: number;
  type: string;
  properties: Property[];
  extents: [number, number][];
  /** Its data is in the box of descriptions, not in the file. */
  inside: boolean;
  /** Other items it is about, by how. */
  to: Map<string, number[]>;
}

const UNDERSTOOD = new Set(['ispe', 'av1C', 'colr', 'pixi', 'irot', 'imir', 'clap', 'auxC', 'pasp', 'a1lx', 'clli', 'mdcv', 'cclv', 'amve']);

function readItems(bytes: Uint8Array): { main: number; items: Map<number, Item>; inside: Uint8Array } {
  const items = new Map<number, Item>();
  const item = (id: number): Item => {
    let found = items.get(id);
    if (!found) items.set(id, (found = { id, type: '', properties: [], extents: [], inside: false, to: new Map() }));
    return found;
  };
  let main = -1;
  let inside = new Uint8Array(0);
  let meta: Reader | undefined;
  for (const [kind, body] of new Reader(bytes).boxes())
    if (kind === 'meta') {
      meta = body;
      break;
    }
  if (!meta) throw unsupported();
  meta.number(4);
  for (const [kind, box] of meta.boxes()) {
    if (kind === 'idat') inside = box.bytes.subarray(box.at, box.end) as Uint8Array<ArrayBuffer>;
    if (!['pitm', 'iinf', 'iloc', 'iref', 'iprp'].includes(kind)) continue;
    if (kind === 'iprp') {
      const properties: Property[] = [];
      for (const [name, part] of box.boxes()) {
        if (name === 'ipco') for (const [type, body] of part.boxes()) properties.push({ kind: type, body });
        if (name !== 'ipma') continue;
        const version = part.number(1);
        const wide = part.number(3) & 1;
        for (let left = part.number(4); left; left -= 1) {
          const about = item(part.number(version ? 4 : 2));
          for (let count = part.number(1); count; count -= 1) {
            const value = part.number(wide ? 2 : 1);
            const mask = wide ? 0x7fff : 0x7f;
            const property = properties[(value & mask) - 1];
            if (!property) continue;
            // Something has to be done with it that is not known here.
            if (value > mask && !UNDERSTOOD.has(property.kind)) about.type = 'none';
            about.properties.push(property);
          }
        }
      }
      continue;
    }
    const version = box.number(1);
    box.number(3);
    if (kind === 'pitm') main = box.number(version ? 4 : 2);
    else if (kind === 'iinf') {
      box.number(version ? 4 : 2);
      for (const [name, part] of box.boxes()) {
        if (name !== 'infe') continue;
        const form = part.number(1);
        part.number(3);
        if (form < 2) continue;
        const about = item(part.number(form > 2 ? 4 : 2));
        const locked = part.number(2);
        const type = part.kind();
        about.type = locked || about.type ? 'none' : type;
      }
    } else if (kind === 'iloc') {
      const sizes = box.number(2);
      const [offset, length, base, index] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, version ? sizes & 15 : 0];
      for (let left = box.number(version > 1 ? 4 : 2); left; left -= 1) {
        const about = item(box.number(version > 1 ? 4 : 2));
        const method = version ? box.number(2) & 15 : 0;
        if (box.number(2) || method > 1) about.type = 'none';
        about.inside = method === 1;
        const start = box.number(base);
        for (let count = box.number(2); count; count -= 1) {
          box.number(index);
          about.extents.push([start + box.number(offset), box.number(length)]);
        }
      }
    } else
      for (const [name, part] of box.boxes()) {
        const size = version ? 4 : 2;
        const from = item(part.number(size));
        const list = from.to.get(name) ?? [];
        for (let count = part.number(2); count; count -= 1) list.push(part.number(size));
        from.to.set(name, list);
      }
  }
  return { main, items, inside };
}

function dataOf(item: Item, bytes: Uint8Array, inside: Uint8Array): Uint8Array {
  const from = item.inside ? inside : bytes;
  const parts = item.extents.map(([start, length]) => {
    const end = length ? start + length : from.length;
    if (end > from.length || start > end) throw damaged();
    return from.subarray(start, end);
  });
  if (parts.length === 1) return parts[0];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const property = (item: Item, kind: string): Reader | undefined => {
  const body = item.properties.find((entry) => entry.kind === kind)?.body;
  return body && new Reader(body.bytes, body.at, body.end);
};

// ---- pictures -----------------------------------------------------------------------

/** Samples of a picture, put together from its tiles if it has them. */
type Picture = Pick<Frame, 'sequence' | 'width' | 'height' | 'planes' | 'strides'>;

type Room = (width: number, height: number) => void;

export async function readAvif(bytes: Uint8Array, room: Room, pause?: Pause): Promise<Raster> {
  const { main, items, inside } = readItems(bytes);
  const read = async (item: Item | undefined): Promise<Picture> => {
    if (item?.type === 'av01') return decodeAv1(dataOf(item, bytes, inside), room, pause);
    if (item?.type !== 'grid') throw item && item.type ? unsupported() : damaged();
    const head = new Reader(dataOf(item, bytes, inside));
    head.number(1);
    const size = head.number(1) & 1 ? 4 : 2;
    const rows = head.number(1) + 1;
    const columns = head.number(1) + 1;
    const width = head.number(size);
    const height = head.number(size);
    room(width, height);
    const tiles = item.to.get('dimg') ?? [];
    if (tiles.length !== rows * columns || !width || !height) throw damaged();
    let out: Picture | undefined;
    for (let index = 0; index < tiles.length; index += 1) {
      const tile = items.get(tiles[index]);
      if (tile?.type !== 'av01') throw unsupported();
      const part = await read(tile);
      const { sequence: s } = part;
      if (!out) {
        if (part.width * columns < width || part.height * rows < height) throw damaged();
        const strides = part.planes.map((_, plane) => (plane ? (width + s.subX) >> s.subX : width));
        out = { sequence: s, width, height, strides, planes: strides.map((stride, plane) => new Uint16Array(stride * (plane ? (height + s.subY) >> s.subY : height))) };
        tileSize = [part.width, part.height];
      }
      const same = out.sequence;
      if (s.depth !== same.depth || s.mono !== same.mono || s.subX !== same.subX || s.subY !== same.subY || part.width !== tileSize[0] || part.height !== tileSize[1]) throw damaged();
      const [x, y] = [(index % columns) * part.width, Math.floor(index / columns) * part.height];
      if (x >= width || y >= height) continue;
      for (let plane = 0; plane < part.planes.length; plane += 1) {
        const [subX, subY] = plane ? [s.subX, s.subY] : [0, 0];
        const wide = (Math.min(part.width, width - x) + subX) >> subX;
        const tall = (Math.min(part.height, height - y) + subY) >> subY;
        const to = (y >> subY) * out.strides[plane] + (x >> subX);
        for (let line = 0; line < tall; line += 1) {
          const from = line * part.strides[plane];
          out.planes[plane].set(part.planes[plane].subarray(from, from + wide), to + line * out.strides[plane]);
        }
      }
    }
    return out!;
  };
  let tileSize = [0, 0];

  const item = items.get(main);
  if (!item) throw damaged();
  const picture = await read(item);
  const data = await toRgb(picture, item, pause);
  const { width, height } = picture;
  for (const other of items.values()) {
    if (!other.to.get('auxl')?.includes(main)) continue;
    const about = property(other, 'auxC');
    about?.number(4);
    if (!/^urn:mpeg:(mpegB:cicp:systems:auxiliary:alpha|hevc:2015:auxid:1)$/.test(about?.text() ?? '')) continue;
    const alpha = await read(other);
    addAlpha(data, width, height, alpha, item.to.get('prem')?.includes(other.id) ?? false);
    break;
  }
  return arrange({ width, height, data }, item);
}

function addAlpha(data: Uint8Array, width: number, height: number, alpha: Picture, multiplied: boolean): void {
  const { depth, full } = alpha.sequence;
  const [low, span] = full ? [0, 2 ** depth - 1] : [16 << (depth - 8), 219 << (depth - 8)];
  for (let y = 0; y < height; y += 1) {
    const from = Math.floor((y * alpha.height) / height) * alpha.strides[0];
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const value = Math.max(0, Math.min(255, Math.floor(((alpha.planes[0][from + Math.floor((x * alpha.width) / width)] - low) * 255) / span + 0.5)));
      data[at + 3] = value;
      if (multiplied && value && value < 255) for (let index = at; index < at + 3; index += 1) data[index] = Math.min(255, Math.floor((data[index] * 255) / value + 0.5));
    }
  }
}

/** Cut, turn and mirror it as the file says. */
function arrange(raster: Raster, item: Item): Raster {
  let out = raster;
  const move = (width: number, height: number, from: (x: number, y: number) => number) => {
    const data = new Uint8Array(width * height * 4);
    const source = new Uint32Array(out.data.buffer, out.data.byteOffset, out.data.length >> 2);
    const target = new Uint32Array(data.buffer);
    for (let y = 0, at = 0; y < height; y += 1) for (let x = 0; x < width; x += 1, at += 1) target[at] = source[from(x, y)];
    out = { width, height, data };
  };
  for (const { kind, body } of item.properties) {
    const read = new Reader(body.bytes, body.at, body.end);
    const { width: w, height: h } = out;
    if (kind === 'clap') {
      const [wide, tall] = [read.signed() / read.signed(), read.signed() / read.signed()].map(Math.floor);
      const [dx, dy] = [read.signed() / read.signed(), read.signed() / read.signed()];
      const left = Math.floor(dx + (w - wide) / 2);
      const top = Math.floor(dy + (h - tall) / 2);
      if (wide > 0 && tall > 0 && left >= 0 && top >= 0 && left + wide <= w && top + tall <= h) move(wide, tall, (x, y) => (top + y) * w + left + x);
    } else if (kind === 'irot') {
      const turns = read.number(1) & 3;
      if (turns === 1) move(h, w, (x, y) => x * w + w - 1 - y);
      else if (turns === 2) move(w, h, (x, y) => (h - 1 - y) * w + w - 1 - x);
      else if (turns === 3) move(h, w, (x, y) => (h - 1 - x) * w + y);
    } else if (kind === 'imir') move(w, h, read.number(1) & 1 ? (x, y) => y * w + w - 1 - x : (x, y) => (h - 1 - y) * w + x);
  }
  return out;
}

// ---- colours ------------------------------------------------------------------------

/** How much of red and of blue there is in the brightness, by the number of the matrix. */
const SHARES: Record<number, [number, number]> = { 1: [0.2126, 0.0722], 4: [0.3, 0.11], 7: [0.212, 0.087], 9: [0.2627, 0.0593], 10: [0.2627, 0.0593] };

/** From wider primaries to those of sRGB, both linear. */
const P3 = [1.224940176281, -0.224940176281, 0, -0.04205695471, 1.04205695471, 0, -0.01963755459, -0.078636045551, 1.098273600141];
const BT2020 = [1.660491002108, -0.587641138789, -0.07284986332, -0.124550474522, 1.132899897126, -0.008349422604, -0.018150763355, -0.100578898008, 1.118729661363];
/** From the space profiles are described in, XYZ at 5000 K. */
const FROM_XYZ = [3.1341864, -1.6172090, -0.4906941, -0.9787485, 1.9161301, 0.0334334, 0.0719639, -0.2289939, 1.4057537];

type Curve = (value: number) => number;
const fromSrgb: Curve = (value) => (value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4));
const toSrgb: Curve = (value) => (value <= 0.0031308 ? value * 12.92 : 1.055 * pow(value, 1 / 2.4) - 0.055);

/** White is at 203 nits, and the brightest that is expected at 1000. */
const PEAK = 1000 / 203;
const fromPq: Curve = (value) => {
  const root = pow(value, 1 / 78.84375);
  return (pow(Math.max(root - 0.8359375, 0) / (18.8515625 - 18.6875 * root), 1 / 0.1593017578125) * 10000) / 203;
};
const fromHlg: Curve = (value) => (value <= 0.5 ? (value * value) / 3 : (exp((value - 0.55991073) / 0.17883277) + 0.28466892) / 12);

interface Colours {
  matrix: number;
  full: boolean;
  /** From these primaries to those of sRGB, unless they are the same. */
  mix?: number[];
  curve?: Curve;
  hdr?: 'pq' | 'hlg';
}

function coloursOf(picture: Picture, item: Item): Colours {
  let { primaries, transfer, matrix, full } = picture.sequence;
  let profile: Reader | undefined;
  for (const { kind, body } of item.properties) {
    if (kind !== 'colr') continue;
    const read = new Reader(body.bytes, body.at, body.end);
    const type = read.kind();
    if (type === 'nclx') {
      primaries = read.number(2);
      transfer = read.number(2);
      matrix = read.number(2);
      full = read.number(1) > 127;
    } else if (type === 'prof' || type === 'rICC') profile = new Reader(read.bytes, read.at, read.end);
  }
  const out: Colours = { matrix, full };
  if (matrix === 12) out.matrix = primaries === 9 ? 9 : primaries === 12 ? 12 : 1;
  if (profile) {
    const known = readProfile(profile);
    if (known) Object.assign(out, known);
    return out;
  }
  if (primaries === 9) out.mix = BT2020;
  else if (primaries === 11 || primaries === 12) out.mix = P3;
  if (transfer === 16) out.hdr = 'pq';
  else if (transfer === 18) out.hdr = 'hlg';
  else if (transfer === 8) out.curve = (value) => value;
  else if (transfer === 4) out.curve = (value) => pow(value, 2.2);
  else if (transfer === 5) out.curve = (value) => pow(value, 2.8);
  return out;
}

/** The primaries and the curve of a profile for a screen; others are taken as sRGB. */
function readProfile(profile: Reader): Partial<Colours> | undefined {
  const { bytes, at: start, end } = profile;
  try {
    if (new Reader(bytes, start + 16, end).kind() !== 'RGB ') return undefined;
    const tags = new Map<string, number>();
    const list = new Reader(bytes, start + 128, end);
    for (let left = Math.min(100, list.number(4)); left; left -= 1) {
      tags.set(list.kind(), start + list.number(4));
      list.number(4);
    }
    const columns = ['rXYZ', 'gXYZ', 'bXYZ'].map((name) => {
      const read = new Reader(bytes, tags.get(name)! + 8, end);
      return [read.signed() / 65536, read.signed() / 65536, read.signed() / 65536];
    });
    const mix = [0, 1, 2].flatMap((row) => columns.map((column) => column[0] * FROM_XYZ[row * 3] + column[1] * FROM_XYZ[row * 3 + 1] + column[2] * FROM_XYZ[row * 3 + 2]));
    const out: Partial<Colours> = {};
    if (mix.some((value, index) => Math.abs(value - (index % 4 ? 0 : 1)) > 0.01)) out.mix = mix;
    const curve = new Reader(bytes, tags.get('rTRC')!, end);
    if (curve.kind() === 'curv') {
      curve.number(4);
      const count = curve.number(4);
      const power = count === 1 ? curve.number(2) / 256 : 1;
      if (count < 2) out.curve = (value) => pow(value, power);
    }
    return out;
  } catch {
    return undefined;
  }
}

async function toRgb(picture: Picture, item: Item, pause?: Pause): Promise<Uint8Array> {
  const { width, height, planes, strides, sequence: s } = picture;
  const colours = coloursOf(picture, item);
  const { matrix, full } = colours;
  if (matrix > 12 || matrix === 11) throw unsupported();
  const out = new Uint8Array(width * height * 4);
  const half = 1 << (s.depth - 1);
  const most = 2 ** s.depth - 1;
  const [low, span, chroma] = full ? [0, most, most] : [16 << (s.depth - 8), 219 << (s.depth - 8), 224 << (s.depth - 8)];
  const [red, blue] = SHARES[matrix] ?? (matrix === 12 ? [0.2289745640697488, 0.0792869140937449] : [0.299, 0.114]);
  const green = 1 - red - blue;
  // Numbers are 0 to 255 from here on.
  const scale = 255 / span;
  const identity = matrix === 0 && !s.subX;
  const [rv, bu] = [(2 * (1 - red) * 255) / chroma, (2 * (1 - blue) * 255) / chroma];
  const [gu, gv] = [(bu * blue) / green, (rv * red) / green];
  const managed = colours.mix || colours.curve || colours.hdr ? manage(colours) : undefined;
  const rows = [new Float64Array(width), new Float64Array(width)];
  const wide = (width + s.subX) >> s.subX;
  const tall = (height + s.subY) >> s.subY;
  for (let y = 0; y < height; y += 1) {
    if (!s.mono)
      for (const which of [0, 1]) {
        // Between chroma samples, by how near they are.
        const data = planes[which + 1];
        const stride = strides[which + 1];
        const row = rows[which];
        const line = y >> s.subY;
        const near = line * stride;
        const far = s.subY ? Math.max(0, Math.min(tall - 1, line + (y & 1 ? 1 : -1))) * stride : near;
        if (!s.subX) for (let x = 0; x < width; x += 1) row[x] = data[near + x];
        else
          for (let x = 0; x < width; x += 1) {
            const at = x >> 1;
            const other = Math.max(0, Math.min(wide - 1, at + (x & 1 ? 1 : -1)));
            row[x] = (9 * data[near + at] + 3 * data[near + other] + 3 * data[far + at] + data[far + other]) / 16;
          }
      }
    const [us, vs] = rows;
    const luma = planes[0];
    for (let x = 0, from = y * strides[0], at = y * width * 4; x < width; x += 1, at += 4) {
      const bright = (luma[from + x] - low) * scale;
      let r = bright;
      let g = bright;
      let b = bright;
      if (!s.mono) {
        const u = us[x] - half;
        const v = vs[x] - half;
        if (identity) {
          b = (us[x] - low) * scale;
          r = (vs[x] - low) * scale;
        } else if (matrix === 8) {
          const [cg, co] = [(u * 255) / chroma, (v * 255) / chroma];
          g = bright + cg;
          r = bright - cg + co;
          b = bright - cg - co;
        } else {
          r = bright + rv * v;
          g = bright - gu * u - gv * v;
          b = bright + bu * u;
        }
      }
      if (managed) managed(r, g, b, out, at);
      else {
        out[at] = r <= 0 ? 0 : r >= 255 ? 255 : (r + 0.5) | 0;
        out[at + 1] = g <= 0 ? 0 : g >= 255 ? 255 : (g + 0.5) | 0;
        out[at + 2] = b <= 0 ? 0 : b >= 255 ? 255 : (b + 0.5) | 0;
      }
      out[at + 3] = 255;
    }
    if ((y & 255) === 255) await pause?.();
  }
  return out;
}

/** Bring colours of another kind into sRGB. */
function manage({ mix, curve, hdr }: Colours): (r: number, g: number, b: number, out: Uint8Array, at: number) => void {
  const linear = Float64Array.from({ length: 4096 }, (_, index) => (hdr === 'pq' ? fromPq : hdr === 'hlg' ? fromHlg : (curve ?? fromSrgb))(index / 4095));
  const encoded = Uint8Array.from({ length: 16385 }, (_, index) => Math.floor(toSrgb((index / 16384) * (index / 16384)) * 255 + 0.5));
  const at12 = (value: number) => linear[value <= 0 ? 0 : value >= 255 ? 4095 : (value * (4095 / 255) + 0.5) | 0];
  // Evenly spaced by the square root, so that dark colours have as many steps as light ones.
  const encode = (value: number) => encoded[value <= 0 ? 0 : value >= 1 ? 16384 : (Math.sqrt(value) * 16384 + 0.5) | 0];
  const KNEE = 0.7;
  const top = (PEAK - KNEE) / (1 - KNEE);
  return (r8, g8, b8, out, at) => {
    let r = at12(r8);
    let g = at12(g8);
    let b = at12(b8);
    if (hdr === 'hlg') {
      const light = 0.2627 * r + 0.678 * g + 0.0593 * b;
      const gain = pow(light, 0.2) * PEAK;
      r *= gain;
      g *= gain;
      b *= gain;
    }
    if (mix) [r, g, b] = [mix[0] * r + mix[1] * g + mix[2] * b, mix[3] * r + mix[4] * g + mix[5] * b, mix[6] * r + mix[7] * g + mix[8] * b];
    if (hdr) {
      // What is brighter than most is pressed together, so that it is not cut off at white.
      const most = Math.max(r, g, b);
      if (most > KNEE) {
        const over = (most - KNEE) / (1 - KNEE);
        const gain = (KNEE + ((1 - KNEE) * over * (1 + over / (top * top))) / (1 + over)) / most;
        r *= gain;
        g *= gain;
        b *= gain;
      }
    }
    out[at] = encode(r);
    out[at + 1] = encode(g);
    out[at + 2] = encode(b);
  };
}
