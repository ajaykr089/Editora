/**
 * Web fonts. WOFF is a TrueType or OpenType file with each table zlib-compressed; WOFF2 compresses the file as a whole
 * with Brotli, after rearranging the outlines, which have to be put back (W3C WOFF File Format 2.0, section 5).
 */

import { PdfFontError } from './sfnt.js';

export type Brotli = (data: Uint8Array) => Uint8Array | ArrayBuffer | Promise<Uint8Array | ArrayBuffer>;

interface Table {
  tag: string;
  data: Uint8Array;
}

const KNOWN_TAGS = 'cmap head hhea hmtx maxp name OS/2 post cvt  fpgm glyf loca prep CFF  VORG EBDT EBLC gasp hdmx kern LTSH PCLT VDMX vhea vmtx BASE GDEF GPOS GSUB EBSC JSTF MATH CBDT CBLC COLR CPAL SVG  sbix acnt avar bdat bloc bsln cvar fdsc feat fmtx fvar gvar hsty just lcar mort morx opbd prop trak Zapf Silf Glat Gloc Feat Sill';
/** No real font is larger; damaged sizes must not ask for all memory. */
const MOST_BYTES = 200_000_000;

const damaged = () => new PdfFontError('The web font is damaged.');

async function unzip(data: Uint8Array, format: string): Promise<Uint8Array> {
  const stream = new DecompressionStream(format as CompressionFormat);
  const writer = stream.writable.getWriter();
  writer.write(data as Uint8Array<ArrayBuffer>).then(() => writer.close()).catch(() => undefined);
  const reader = stream.readable.getReader();
  const out = new Writer();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out.bytes.slice(0, out.length);
    if (out.length + value.length > MOST_BYTES) throw damaged();
    out.add(value);
  }
}

async function unbrotli(data: Uint8Array, own: Brotli | undefined): Promise<Uint8Array> {
  if (own) {
    const out = await own(data);
    return out instanceof Uint8Array ? out : new Uint8Array(out);
  }
  // Browsers and runtimes are adding it to DecompressionStream; Node has long had it elsewhere.
  let native = false;
  try {
    new DecompressionStream('brotli' as CompressionFormat);
    native = true;
  } catch {
    // Not there.
  }
  if (native) return unzip(data, 'brotli');
  const node = (globalThis as { process?: { getBuiltinModule?: (id: string) => { brotliDecompressSync?: (data: Uint8Array) => Uint8Array } | undefined } }).process?.getBuiltinModule?.('node:zlib');
  if (node?.brotliDecompressSync) return new Uint8Array(node.brotliDecompressSync(data));
  throw new PdfFontError('This browser cannot unpack WOFF2 fonts: pass a Brotli decoder as fonts.brotli, or the .woff, .ttf or .otf file.');
}

/** The TrueType or OpenType file inside a web font. */
export async function unpackFont(bytes: Uint8Array, brotli?: Brotli): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (view.getUint32(8) > bytes.length || view.getUint32(16) > MOST_BYTES) throw damaged();
    return view.getUint32(0) === 0x774f4646 ? await readWoff(bytes, view) : await readWoff2(bytes, view, brotli);
  } catch (error) {
    if (error instanceof PdfFontError) throw error;
    throw damaged();
  }
}

async function readWoff(bytes: Uint8Array, view: DataView): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new PdfFontError('This browser cannot unpack WOFF fonts; pass the .ttf or .otf file.');
  const tables = await Promise.all(
    Array.from({ length: view.getUint16(12) }, async (_, index): Promise<Table> => {
      const at = 44 + index * 20;
      const [offset, packed, size] = [view.getUint32(at + 4), view.getUint32(at + 8), view.getUint32(at + 12)];
      if (offset + packed > bytes.length) throw damaged();
      const data = bytes.subarray(offset, offset + packed);
      const table = packed < size ? await unzip(data, 'deflate') : data;
      if (table.length !== size) throw damaged();
      return { tag: String.fromCharCode(...bytes.subarray(at, at + 4)), data: table };
    }),
  );
  return assemble(view.getUint32(4), tables);
}

/** Reads one of the streams numbers are kept in. */
class Reader {
  at = 0;
  readonly view: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  u8(): number {
    this.at += 1;
    return this.view.getUint8(this.at - 1);
  }

  u16(): number {
    this.at += 2;
    return this.view.getUint16(this.at - 2);
  }

  i16(): number {
    this.at += 2;
    return this.view.getInt16(this.at - 2);
  }

  u32(): number {
    this.at += 4;
    return this.view.getUint32(this.at - 4);
  }

  take(length: number): Uint8Array {
    if (length < 0 || this.at + length > this.bytes.length) throw damaged();
    this.at += length;
    return this.bytes.subarray(this.at - length, this.at);
  }

  /** UIntBase128: seven bits a byte. */
  base128(): number {
    let value = 0;
    for (let index = 0; index < 5; index += 1) {
      const byte = this.u8();
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw damaged();
  }

  /** 255UInt16: small numbers in one byte. */
  short(): number {
    const code = this.u8();
    if (code === 253) return this.u16();
    if (code === 255) return this.u8() + 253;
    if (code === 254) return this.u8() + 506;
    return code;
  }
}

async function readWoff2(bytes: Uint8Array, view: DataView, brotli?: Brotli): Promise<Uint8Array> {
  const flavor = view.getUint32(4);
  if (flavor === 0x74746366) throw new PdfFontError('Font collections in WOFF2 are not supported; pass the .ttc file.');
  const known = KNOWN_TAGS.match(/.{4} ?/g)!.map((tag) => tag.slice(0, 4));
  const directory = new Reader(bytes);
  directory.at = 48;
  const entries = Array.from({ length: view.getUint16(12) }, () => {
    const flags = directory.u8();
    const tag = (flags & 63) === 63 ? String.fromCharCode(...directory.take(4)) : known[flags & 63];
    const version = flags >> 6;
    const size = directory.base128();
    // For outlines, version 3 is the plain form; for everything else, 0 is.
    const changed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    return { tag, size, changed, stored: changed ? directory.base128() : size };
  });
  if (entries.reduce((total, entry) => total + Math.max(entry.size, entry.stored), 0) > MOST_BYTES) throw damaged();
  const all = new Reader(await unbrotli(directory.take(view.getUint32(20)), brotli));
  const tables: Table[] = entries.map(({ tag, stored }) => ({ tag, data: all.take(stored) }));
  const find = (tag: string) => tables.find((table) => table.tag === tag);
  const changed = (tag: string) => entries.some((entry) => entry.tag === tag && entry.changed);

  let leftEdges: number[] | undefined;
  if (changed('glyf')) {
    const loca = find('loca');
    const outlines = rebuildOutlines(find('glyf')!.data);
    if (!loca) throw damaged();
    find('glyf')!.data = outlines.glyf;
    loca.data = outlines.loca;
    leftEdges = outlines.leftEdges;
  }
  if (changed('hmtx')) {
    const metrics = find('hhea');
    if (!metrics || !leftEdges) throw damaged();
    const count = new DataView(metrics.data.buffer, metrics.data.byteOffset).getUint16(34);
    find('hmtx')!.data = rebuildWidths(find('hmtx')!.data, count, leftEdges);
  }
  return assemble(flavor, tables);
}

/** Widths whose left side bearings were left out because they are the left edges of the outlines. */
function rebuildWidths(data: Uint8Array, count: number, leftEdges: number[]): Uint8Array {
  const input = new Reader(data);
  const flags = input.u8();
  const widths = Array.from({ length: count }, () => input.u16());
  const bearings = leftEdges.map((edge, glyph) => ((glyph < count ? flags & 1 : flags & 2) ? edge : input.i16()));
  const out = new DataView(new ArrayBuffer(count * 4 + (leftEdges.length - count) * 2));
  bearings.forEach((bearing, glyph) => {
    if (glyph < count) out.setUint16(glyph * 4, widths[glyph]);
    out.setInt16(glyph < count ? glyph * 4 + 2 : count * 4 + (glyph - count) * 2, bearing);
  });
  return new Uint8Array(out.buffer);
}

/** Grows as it is written. */
class Writer {
  bytes = new Uint8Array(65_536);
  length = 0;

  private room(size: number): void {
    if (this.length + size <= this.bytes.length) return;
    const larger = new Uint8Array(Math.max(this.bytes.length * 2, this.length + size));
    larger.set(this.bytes.subarray(0, this.length));
    this.bytes = larger;
  }

  u8(value: number): void {
    this.room(1);
    this.bytes[this.length] = value;
    this.length += 1;
  }

  u16(value: number): void {
    this.u8((value >> 8) & 0xff);
    this.u8(value & 0xff);
  }

  add(data: Uint8Array): void {
    this.room(data.length);
    this.bytes.set(data, this.length);
    this.length += data.length;
  }
}

/** Glyph outlines from the seven streams they were taken apart into. */
function rebuildOutlines(data: Uint8Array): { glyf: Uint8Array; loca: Uint8Array; leftEdges: number[] } {
  const header = new Reader(data);
  header.u16();
  const options = header.u16();
  const glyphs = header.u16();
  const long = header.u16() !== 0;
  const sizes = Array.from({ length: 7 }, () => header.u32());
  const [contours, points, flags, coordinates, composites, boxes, instructions] = sizes.map((size) => new Reader(header.take(size)));
  const overlaps = options & 1 ? header.take((glyphs + 7) >> 3) : undefined;
  const boxed = boxes.take(((glyphs + 31) >> 5) * 4);
  const out = new Writer();
  const offsets: number[] = [];
  const leftEdges: number[] = [];
  const has = (bits: Uint8Array, glyph: number) => (bits[glyph >> 3] & (0x80 >> (glyph & 7))) !== 0;

  for (let glyph = 0; glyph < glyphs; glyph += 1) {
    offsets.push(out.length);
    const count = contours.i16();
    if (count === 0) {
      leftEdges.push(0);
      continue;
    }
    const start = out.length;
    out.u16(count);
    if (count < 0) {
      // Made of other glyphs: kept as it was, with its box and instructions elsewhere.
      out.add(boxes.take(8));
      const from = composites.at;
      let more = true;
      let instructed = false;
      while (more) {
        const kind = composites.u16();
        composites.u16();
        composites.take((kind & 1 ? 4 : 2) + (kind & 8 ? 2 : kind & 0x40 ? 4 : kind & 0x80 ? 8 : 0));
        more = (kind & 0x20) !== 0;
        instructed ||= (kind & 0x100) !== 0;
      }
      out.add(composites.bytes.subarray(from, composites.at));
      if (instructed) {
        const size = coordinates.short();
        out.u16(size);
        out.add(instructions.take(size));
      }
    } else {
      const ends: number[] = [];
      let total = 0;
      for (let contour = 0; contour < count; contour += 1) {
        total += points.short();
        ends.push(total - 1);
      }
      const outline = readPoints(flags, coordinates, total);
      const size = coordinates.short();
      if (has(boxed, glyph)) out.add(boxes.take(8));
      else {
        const edges = [Infinity, Infinity, -Infinity, -Infinity];
        for (const { x, y } of outline) {
          edges[0] = Math.min(edges[0], x);
          edges[1] = Math.min(edges[1], y);
          edges[2] = Math.max(edges[2], x);
          edges[3] = Math.max(edges[3], y);
        }
        edges.forEach((edge) => out.u16(Number.isFinite(edge) ? edge : 0));
      }
      ends.forEach((end) => out.u16(end));
      out.u16(size);
      out.add(instructions.take(size));
      writePoints(out, outline, overlaps !== undefined && has(overlaps, glyph));
    }
    leftEdges.push(((out.bytes[start + 2] << 8) | out.bytes[start + 3]) << 16 >> 16);
    while (out.length % 4) out.u8(0);
  }
  offsets.push(out.length);
  const loca = new DataView(new ArrayBuffer(offsets.length * (long ? 4 : 2)));
  offsets.forEach((offset, index) => (long ? loca.setUint32(index * 4, offset) : loca.setUint16(index * 2, offset / 2)));
  return { glyf: out.bytes.slice(0, out.length), loca: new Uint8Array(loca.buffer), leftEdges };
}

interface Point {
  x: number;
  y: number;
  on: boolean;
}

/** Each point is a flag that says how many bits its step takes, and those bits (section 5.2). */
function readPoints(flags: Reader, data: Reader, count: number): Point[] {
  const out: Point[] = [];
  let [x, y] = [0, 0];
  const signed = (flag: number, value: number) => (flag & 1 ? value : -value);
  for (let index = 0; index < count; index += 1) {
    const byte = flags.u8();
    const flag = byte & 0x7f;
    let [dx, dy] = [0, 0];
    if (flag < 10) dy = signed(flag, ((flag & 14) << 7) + data.u8());
    else if (flag < 20) dx = signed(flag, (((flag - 10) & 14) << 7) + data.u8());
    else if (flag < 84) {
      const from = flag - 20;
      const both = data.u8();
      dx = signed(flag, 1 + (from & 0x30) + (both >> 4));
      dy = signed(flag >> 1, 1 + ((from & 0x0c) << 2) + (both & 0x0f));
    } else if (flag < 120) {
      const from = flag - 84;
      dx = signed(flag, 1 + (Math.floor(from / 12) << 8) + data.u8());
      dy = signed(flag >> 1, 1 + (((from % 12) >> 2) << 8) + data.u8());
    } else if (flag < 124) {
      const [first, middle, last] = [data.u8(), data.u8(), data.u8()];
      dx = signed(flag, (first << 4) + (middle >> 4));
      dy = signed(flag >> 1, ((middle & 0x0f) << 8) + last);
    } else {
      dx = signed(flag, data.u16());
      dy = signed(flag >> 1, data.u16());
    }
    x += dx;
    y += dy;
    out.push({ x, y, on: !(byte & 0x80) });
  }
  return out;
}

/** Points as a glyf table has them: flags, then the steps in x, then in y. */
function writePoints(out: Writer, points: Point[], overlaps: boolean): void {
  const steps = points.map((point, index) => ({ dx: point.x - (points[index - 1]?.x ?? 0), dy: point.y - (points[index - 1]?.y ?? 0) }));
  const flags = points.map((point, index) => {
    const { dx, dy } = steps[index];
    const part = (step: number, short: number, same: number) => (step === 0 ? same : Math.abs(step) < 256 ? short | (step > 0 ? same : 0) : 0);
    return (point.on ? 1 : 0) | part(dx, 2, 16) | part(dy, 4, 32) | (overlaps && index === 0 ? 64 : 0);
  });
  for (let index = 0; index < flags.length; ) {
    let run = 1;
    while (run < 256 && flags[index + run] === flags[index]) run += 1;
    out.u8(run > 1 ? flags[index] | 8 : flags[index]);
    if (run > 1) out.u8(run - 1);
    index += run;
  }
  for (const key of ['dx', 'dy'] as const) {
    for (const step of steps) {
      if (step[key] === 0) continue;
      if (Math.abs(step[key]) < 256) out.u8(Math.abs(step[key]));
      else out.u16(step[key]);
    }
  }
}

/** Tables as a font file. CFF fonts go into the PDF as they are here, so its checksums are right. */
function assemble(flavor: number, tables: Table[]): Uint8Array {
  const sorted = tables.slice().sort((a, b) => (a.tag < b.tag ? -1 : 1));
  const start = 12 + sorted.length * 16;
  const out = new Uint8Array(sorted.reduce((total, { data }) => total + ((data.length + 3) & ~3), start));
  const view = new DataView(out.buffer);
  const power = 2 ** Math.floor(Math.log2(Math.max(1, sorted.length)));
  view.setUint32(0, flavor);
  view.setUint16(4, sorted.length);
  view.setUint16(6, power * 16);
  view.setUint16(8, Math.log2(power));
  view.setUint16(10, sorted.length * 16 - power * 16);
  let offset = start;
  sorted.forEach(({ tag, data }, index) => {
    const at = 12 + index * 16;
    out.set(Array.from(tag, (char) => char.charCodeAt(0)), at);
    view.setUint32(at + 4, checksum(data));
    view.setUint32(at + 8, offset);
    view.setUint32(at + 12, data.length);
    out.set(data, offset);
    offset += (data.length + 3) & ~3;
  });
  return out;
}

function checksum(data: Uint8Array): number {
  let sum = 0;
  for (let index = 0; index < data.length; index += 4) sum = (sum + ((data[index] << 24) | ((data[index + 1] ?? 0) << 16) | ((data[index + 2] ?? 0) << 8) | (data[index + 3] ?? 0))) >>> 0;
  return sum;
}
