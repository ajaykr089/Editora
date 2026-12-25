/**
 * Reading TrueType and OpenType font files (.ttf, .otf, and one font of a
 * .ttc collection), and writing a TrueType subset that holds only the glyphs
 * a document uses. OpenType fonts with CFF outlines are embedded whole.
 */

export type FontBytes = Uint8Array | ArrayBuffer;

/** Thrown for font files that cannot be used, with a message fit to show. */
export class PdfFontError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfFontError';
  }
}

interface TableRecord {
  offset: number;
  length: number;
}

const tag = (view: DataView, offset: number) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

/** OpenType names that are not the ISO name in lower case. */
const OLD_SCRIPT_TAGS: Record<string, string> = { Laoo: 'lao ', Nkoo: 'nko ' };
const NEW_SCRIPT_TAGS: Record<string, string> = {
  Beng: 'bng', Deva: 'dev', Gujr: 'gjr', Guru: 'gur', Knda: 'knd', Mlym: 'mlm', Orya: 'ory', Taml: 'tml', Telu: 'tel', Mymr: 'mym',
};

export class SfntFont {
  readonly bytes: Uint8Array;
  readonly view: DataView;
  readonly tables = new Map<string, TableRecord>();
  readonly cff: boolean;
  readonly unitsPerEm: number;
  readonly numGlyphs: number;
  readonly numberOfHMetrics: number;
  readonly indexToLocFormat: number;
  readonly ascender: number;
  readonly descender: number;
  readonly capHeight: number;
  readonly bbox: [number, number, number, number];
  readonly italicAngle: number;
  readonly fixedPitch: boolean;
  readonly weight: number;
  readonly fsType: number;
  readonly postscriptName: string;
  readonly cmap: Map<number, number>;

  constructor(data: FontBytes, readonly index = 0) {
    // A plain Uint8Array view: a Node Buffer's slice() shares memory instead of copying, and subsets edit copies.
    this.bytes = data instanceof Uint8Array ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    try {
      if (this.bytes.length < 12) throw new PdfFontError('The font file is empty or cut short.');
      let start = 0;
      const signature = tag(this.view, 0);
      if (signature === 'wOFF' || signature === 'wOF2') throw new PdfFontError('WOFF and WOFF2 fonts cannot be embedded; pass the .ttf or .otf file.');
      if (signature === 'ttcf') {
        const count = this.view.getUint32(8);
        if (index < 0 || index >= count) throw new PdfFontError(`The font collection has ${count} fonts; index ${index} does not exist.`);
        start = this.view.getUint32(12 + index * 4);
      }
      const version = tag(this.view, start);
      if (version !== '\0\x01\0\0' && version !== 'OTTO' && version !== 'true') throw new PdfFontError('This is not a TrueType or OpenType font file.');
      const count = this.view.getUint16(start + 4);
      for (let entry = 0; entry < count; entry += 1) {
        const at = start + 12 + entry * 16;
        const record = { offset: this.view.getUint32(at + 8), length: this.view.getUint32(at + 12) };
        if (record.offset + record.length > this.bytes.length) throw new PdfFontError('The font file is damaged: a table lies outside the file.');
        this.tables.set(tag(this.view, at), record);
      }
      for (const required of ['head', 'hhea', 'maxp', 'hmtx', 'cmap']) {
        if (!this.tables.has(required)) throw new PdfFontError(`The font file has no "${required}" table.`);
      }
      this.cff = this.tables.has('CFF ') || this.tables.has('CFF2');
      if (!this.cff && !(this.tables.has('glyf') && this.tables.has('loca'))) throw new PdfFontError('The font file has no glyph outlines.');

      const head = this.table('head');
      this.unitsPerEm = this.view.getUint16(head + 18);
      if (!this.unitsPerEm) throw new PdfFontError('The font file is damaged: unitsPerEm is 0.');
      this.bbox = [this.view.getInt16(head + 36), this.view.getInt16(head + 38), this.view.getInt16(head + 40), this.view.getInt16(head + 42)];
      this.indexToLocFormat = this.view.getInt16(head + 50);
      const hhea = this.table('hhea');
      this.ascender = this.view.getInt16(hhea + 4);
      this.descender = this.view.getInt16(hhea + 6);
      this.numberOfHMetrics = this.view.getUint16(hhea + 34);
      this.numGlyphs = this.view.getUint16(this.table('maxp') + 4);
      if (!this.numGlyphs || !this.numberOfHMetrics || this.numberOfHMetrics > this.numGlyphs) throw new PdfFontError('The font file is damaged: bad horizontal metrics.');
      if (this.tables.get('hmtx')!.length < this.numberOfHMetrics * 4 + (this.numGlyphs - this.numberOfHMetrics) * 2) {
        throw new PdfFontError('The font file is damaged: the horizontal metrics are cut short.');
      }
      if (!this.cff && this.tables.get('loca')!.length < (this.numGlyphs + 1) * (this.indexToLocFormat ? 4 : 2)) {
        throw new PdfFontError('The font file is damaged: the glyph index is cut short.');
      }

      const os2 = this.tables.get('OS/2');
      this.weight = os2 ? this.view.getUint16(os2.offset + 4) : 400;
      this.fsType = os2 ? this.view.getUint16(os2.offset + 8) : 0;
      const os2Version = os2 ? this.view.getUint16(os2.offset) : 0;
      this.capHeight = os2 && os2Version >= 2 && os2.length >= 90 ? this.view.getInt16(os2.offset + 88) : Math.round(this.ascender * 0.7);
      const post = this.tables.get('post');
      this.italicAngle = post ? this.view.getInt32(post.offset + 4) / 65536 : 0;
      this.fixedPitch = post ? this.view.getUint32(post.offset + 12) !== 0 : false;
      this.postscriptName = this.readName(6) ?? this.readName(4)?.replace(/\s+/g, '') ?? 'Font';
      this.cmap = this.readCmap();
    } catch (error) {
      if (error instanceof PdfFontError) throw error;
      throw new PdfFontError('The font file is damaged and could not be read.');
    }
  }

  table(name: string): number {
    const record = this.tables.get(name);
    if (!record) throw new PdfFontError(`The font file has no "${name}" table.`);
    return record.offset;
  }

  private layoutScripts: Set<string> | undefined;

  /** Whether the font has rules for a script (its ISO 15924 name): how its letters join, combine and carry marks. */
  shapes(script: string): boolean {
    if (!this.layoutScripts) {
      this.layoutScripts = new Set();
      for (const name of ['GSUB', 'GPOS']) {
        const record = this.tables.get(name);
        if (!record || record.length < 10) continue;
        const list = record.offset + this.view.getUint16(record.offset + 4);
        const count = list + 2 <= this.bytes.length ? this.view.getUint16(list) : 0;
        for (let index = 0; index < count && list + 8 + index * 6 <= this.bytes.length; index += 1) this.layoutScripts.add(tag(this.view, list + 2 + index * 6));
      }
    }
    const old = OLD_SCRIPT_TAGS[script] ?? script.toLowerCase();
    // The newer rules of Indic scripts have tags such as dev2 and dev3. DFLT is for scripts not listed.
    const newer = NEW_SCRIPT_TAGS[script];
    return this.layoutScripts.has(old) || (!!newer && (this.layoutScripts.has(`${newer}2`) || this.layoutScripts.has(`${newer}3`))) || (this.layoutScripts.size === 1 && this.layoutScripts.has('DFLT'));
  }

  private readName(id: number): string | undefined {
    const record = this.tables.get('name');
    if (!record) return undefined;
    const base = record.offset;
    const count = this.view.getUint16(base + 2);
    const strings = base + this.view.getUint16(base + 4);
    let mac: string | undefined;
    for (let entry = 0; entry < count; entry += 1) {
      const at = base + 6 + entry * 12;
      const platform = this.view.getUint16(at);
      const nameId = this.view.getUint16(at + 6);
      if (nameId !== id) continue;
      const length = this.view.getUint16(at + 8);
      const offset = strings + this.view.getUint16(at + 10);
      if (platform === 3 || platform === 0) {
        let out = '';
        for (let char = 0; char + 1 < length; char += 2) out += String.fromCharCode(this.view.getUint16(offset + char));
        return out;
      }
      if (platform === 1 && mac === undefined) {
        mac = '';
        for (let char = 0; char < length; char += 1) mac += String.fromCharCode(this.view.getUint8(offset + char));
      }
    }
    return mac;
  }

  private readCmap(): Map<number, number> {
    const base = this.table('cmap');
    const count = this.view.getUint16(base + 2);
    const subtables: Array<{ platform: number; encoding: number; offset: number; format: number }> = [];
    for (let entry = 0; entry < count; entry += 1) {
      const at = base + 4 + entry * 8;
      const offset = base + this.view.getUint32(at + 4);
      subtables.push({ platform: this.view.getUint16(at), encoding: this.view.getUint16(at + 2), offset, format: this.view.getUint16(offset) });
    }
    // Full Unicode first, then the Basic Multilingual Plane, then symbol fonts.
    const rank = (table: (typeof subtables)[number]) => {
      if (table.format === 12 && (table.platform === 3 || table.platform === 0)) return 0;
      if (table.format === 4 && table.platform === 3 && table.encoding === 1) return 1;
      if (table.format === 4 && table.platform === 0) return 2;
      if (table.format === 4 && table.platform === 3 && table.encoding === 0) return 3;
      return 9;
    };
    const best = subtables.filter((table) => rank(table) < 9).sort((a, b) => rank(a) - rank(b))[0];
    if (!best) throw new PdfFontError('The font file has no Unicode character map.');
    const map = new Map<number, number>();
    const { view } = this;
    if (best.format === 12) {
      const groups = view.getUint32(best.offset + 12);
      for (let group = 0; group < groups; group += 1) {
        const at = best.offset + 16 + group * 12;
        const first = view.getUint32(at);
        const last = Math.min(view.getUint32(at + 4), 0x10ffff);
        const glyph = view.getUint32(at + 8);
        for (let code = first; code <= last; code += 1) if (glyph + code - first < this.numGlyphs) map.set(code, glyph + code - first);
      }
    } else {
      const segments = view.getUint16(best.offset + 6) / 2;
      const ends = best.offset + 14;
      const starts = ends + segments * 2 + 2;
      const deltas = starts + segments * 2;
      const ranges = deltas + segments * 2;
      for (let segment = 0; segment < segments; segment += 1) {
        const start = view.getUint16(starts + segment * 2);
        const end = view.getUint16(ends + segment * 2);
        const delta = view.getInt16(deltas + segment * 2);
        const rangeOffset = view.getUint16(ranges + segment * 2);
        for (let code = start; code <= end && code !== 0xffff; code += 1) {
          let glyph: number;
          if (rangeOffset === 0) glyph = (code + delta) & 0xffff;
          else {
            const at = ranges + segment * 2 + rangeOffset + (code - start) * 2;
            if (at + 2 > this.bytes.length) continue;
            glyph = view.getUint16(at);
            if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
          }
          if (glyph && glyph < this.numGlyphs) {
            // Symbol fonts map their characters to U+F0xx; also offer them at the plain code.
            map.set(code, glyph);
            if (best.encoding === 0 && best.platform === 3 && code >= 0xf000 && code <= 0xf0ff && !map.has(code - 0xf000)) map.set(code - 0xf000, glyph);
          }
        }
      }
    }
    return map;
  }

  advance(glyph: number): number {
    const hmtx = this.table('hmtx');
    return this.view.getUint16(hmtx + Math.min(glyph, this.numberOfHMetrics - 1) * 4);
  }

  private leftSideBearing(glyph: number): number {
    const hmtx = this.table('hmtx');
    if (glyph < this.numberOfHMetrics) return this.view.getInt16(hmtx + glyph * 4 + 2);
    return this.view.getInt16(hmtx + this.numberOfHMetrics * 4 + (glyph - this.numberOfHMetrics) * 2);
  }

  /** The outline bytes of a glyph (TrueType outlines only). */
  glyph(glyph: number): Uint8Array {
    const loca = this.table('loca');
    const glyf = this.table('glyf');
    const at = (index: number) => (this.indexToLocFormat ? this.view.getUint32(loca + index * 4) : this.view.getUint16(loca + index * 2) * 2);
    const start = at(glyph);
    const end = at(glyph + 1);
    if (end <= start) return new Uint8Array(0);
    if (glyf + end > this.bytes.length) throw new PdfFontError('The font file is damaged: a glyph lies outside the file.');
    return this.bytes.subarray(glyf + start, glyf + end);
  }

  /** Glyphs a composite glyph is built from. */
  components(outline: Uint8Array): Array<{ glyph: number; at: number }> {
    if (outline.length < 10) return [];
    const view = new DataView(outline.buffer, outline.byteOffset, outline.byteLength);
    if (view.getInt16(0) >= 0) return [];
    const out: Array<{ glyph: number; at: number }> = [];
    let at = 10;
    for (;;) {
      if (at + 4 > outline.length) break;
      const flags = view.getUint16(at);
      out.push({ glyph: view.getUint16(at + 2), at: at + 2 });
      at += 4 + (flags & 0x0001 ? 4 : 2);
      if (flags & 0x0008) at += 2;
      else if (flags & 0x0040) at += 4;
      else if (flags & 0x0080) at += 8;
      if (!(flags & 0x0020)) break;
    }
    return out;
  }

  /**
   * A TrueType font with only the given glyphs, numbered in that order (the
   * first must be glyph 0, the missing-glyph shape). Glyphs that composite
   * glyphs use are added at the end. Returns the font and the full glyph order.
   */
  subset(order: number[], unicodes: Map<number, number>): { data: Uint8Array; order: number[] } {
    const glyphs = order.slice();
    const index = new Map(glyphs.map((glyph, position) => [glyph, position]));
    const outlines: Uint8Array[] = [];
    for (let position = 0; position < glyphs.length; position += 1) {
      const outline = this.glyph(glyphs[position]).slice();
      for (const component of this.components(outline)) {
        if (!index.has(component.glyph)) {
          index.set(component.glyph, glyphs.length);
          glyphs.push(component.glyph);
        }
        new DataView(outline.buffer).setUint16(component.at, index.get(component.glyph)!);
      }
      outlines.push(outline);
    }

    const glyf = concat(outlines.map((outline) => pad(outline)));
    const loca = new DataView(new ArrayBuffer((glyphs.length + 1) * 4));
    let offset = 0;
    outlines.forEach((outline, position) => {
      loca.setUint32(position * 4, offset);
      offset += pad(outline).length;
    });
    loca.setUint32(glyphs.length * 4, offset);

    const hmtx = new DataView(new ArrayBuffer(glyphs.length * 4));
    glyphs.forEach((glyph, position) => {
      hmtx.setUint16(position * 4, this.advance(glyph));
      hmtx.setInt16(position * 4 + 2, this.leftSideBearing(glyph));
    });

    const copy = (name: string) => {
      const record = this.tables.get(name);
      return record ? this.bytes.slice(record.offset, record.offset + record.length) : undefined;
    };
    const head = copy('head')!;
    const headView = new DataView(head.buffer);
    headView.setUint32(8, 0);
    headView.setInt16(50, 1);
    const hhea = copy('hhea')!;
    new DataView(hhea.buffer).setUint16(34, glyphs.length);
    const maxp = copy('maxp')!;
    new DataView(maxp.buffer).setUint16(4, glyphs.length);
    // post format 3: no glyph names.
    const post = copy('post');
    if (post && post.length >= 32) new DataView(post.buffer).setUint32(0, 0x00030000);

    const tables: Array<[string, Uint8Array]> = [
      ['cmap', cmapTable(unicodes)],
      ['glyf', glyf],
      ['head', head],
      ['hhea', hhea],
      ['hmtx', new Uint8Array(hmtx.buffer)],
      ['loca', new Uint8Array(loca.buffer)],
      ['maxp', maxp],
    ];
    for (const name of ['cvt ', 'fpgm', 'prep', 'OS/2']) {
      const table = copy(name);
      if (table) tables.push([name, table]);
    }
    if (post && post.length >= 32) tables.push(['post', post.slice(0, 32)]);
    const data = writeSfnt(tables, 0x00010000);
    // head.checkSumAdjustment makes the whole file sum to 0xB1B0AFBA.
    const headAt = tableOffset(data, 'head');
    new DataView(data.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(data)) >>> 0);
    return { data, order: glyphs };
  }

  /** The font as a standalone file (one font out of a collection, or the file itself). */
  standalone(): Uint8Array {
    const tables = Array.from(this.tables, ([name, record]): [string, Uint8Array] => [name, this.bytes.slice(record.offset, record.offset + record.length)]);
    return writeSfnt(tables, this.cff ? 0x4f54544f : 0x00010000);
  }
}

function pad(bytes: Uint8Array): Uint8Array {
  if (bytes.length % 4 === 0) return bytes;
  const out = new Uint8Array(bytes.length + 4 - (bytes.length % 4));
  out.set(bytes);
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function checksum(bytes: Uint8Array): number {
  const padded = pad(bytes);
  const view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
  let sum = 0;
  for (let at = 0; at < padded.length; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
  return sum;
}

function tableOffset(data: Uint8Array, name: string): number {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint16(4);
  for (let entry = 0; entry < count; entry += 1) if (tag(view, 12 + entry * 16) === name) return view.getUint32(12 + entry * 16 + 8);
  return -1;
}

function writeSfnt(tables: Array<[string, Uint8Array]>, version: number): Uint8Array {
  tables.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const count = tables.length;
  const power = 2 ** Math.floor(Math.log2(count));
  const header = new DataView(new ArrayBuffer(12 + count * 16));
  header.setUint32(0, version);
  header.setUint16(4, count);
  header.setUint16(6, power * 16);
  header.setUint16(8, Math.log2(power));
  header.setUint16(10, count * 16 - power * 16);
  let offset = 12 + count * 16;
  tables.forEach(([name, data], entry) => {
    const at = 12 + entry * 16;
    for (let char = 0; char < 4; char += 1) header.setUint8(at + char, name.charCodeAt(char));
    header.setUint32(at + 4, checksum(data));
    header.setUint32(at + 8, offset);
    header.setUint32(at + 12, data.length);
    offset += pad(data).length;
  });
  return concat([new Uint8Array(header.buffer), ...tables.map(([, data]) => pad(data))]);
}

/** A format 4 cmap (Windows Unicode BMP) for the subset: some viewers look for one. */
function cmapTable(unicodes: Map<number, number>): Uint8Array {
  const pairs = Array.from(unicodes).filter(([code]) => code < 0xffff).sort((a, b) => a[0] - b[0]);
  const segments = pairs.length + 1;
  const length = 16 + segments * 8;
  const view = new DataView(new ArrayBuffer(12 + length));
  view.setUint16(0, 0);
  view.setUint16(2, 1);
  view.setUint16(4, 3);
  view.setUint16(6, 1);
  view.setUint32(8, 12);
  const base = 12;
  view.setUint16(base, 4);
  view.setUint16(base + 2, length);
  view.setUint16(base + 6, segments * 2);
  const power = 2 ** Math.floor(Math.log2(segments));
  view.setUint16(base + 8, power * 2);
  view.setUint16(base + 10, Math.log2(power));
  view.setUint16(base + 12, segments * 2 - power * 2);
  const ends = base + 14;
  const starts = ends + segments * 2 + 2;
  const deltas = starts + segments * 2;
  pairs.forEach(([code, glyph], segment) => {
    view.setUint16(ends + segment * 2, code);
    view.setUint16(starts + segment * 2, code);
    view.setUint16(deltas + segment * 2, (glyph - code) & 0xffff);
  });
  const last = segments - 1;
  view.setUint16(ends + last * 2, 0xffff);
  view.setUint16(starts + last * 2, 0xffff);
  view.setUint16(deltas + last * 2, 1);
  return new Uint8Array(view.buffer);
}
