/**
 * A font file the app supplies, embedded in the PDF as a Type0 (composite)
 * font with Identity-H encoding: text is written as 2-byte glyph numbers, and
 * a ToUnicode map turns them back into characters for copying, searching and
 * screen readers. TrueType outlines are subset to the glyphs used, renumbered
 * from 0; CFF (OpenType .otf) fonts are embedded whole.
 */

import type { Deflate } from './compress.js';
import type { FontFace, Synthetic } from './fonts.js';
import type { Cluster } from './shape.js';
import { md5 } from './md5.js';
import { SfntFont, PdfFontError, type FontBytes } from './sfnt.js';
import { binary, name, num, type PdfFile, type Ref } from './serialize.js';

export type FontSource = FontBytes | { data: FontBytes; /** Font number in a .ttc collection (default 0). */ index?: number };

export function loadFont(source: FontSource): EmbeddedFace {
  const font = source instanceof Uint8Array || source instanceof ArrayBuffer ? new SfntFont(source) : new SfntFont(source.data, source.index ?? 0);
  // OS/2 fsType: 2 = restricted licence, 0x200 = bitmap embedding only.
  if ((font.fsType & 0x000f) === 0x0002 || font.fsType & 0x0200) {
    throw new PdfFontError(`The licence of the font ${font.postscriptName} does not allow embedding it in documents.`);
  }
  return new EmbeddedFace(font);
}

/** Which of the characters a font file has. Empty for one that cannot be used: damaged, or not to be embedded. */
export function fontCovers(source: FontSource, text: string): string {
  try {
    const face = loadFont(source);
    return Array.from(text).filter((char) => face.has(char)).join('');
  } catch (error) {
    if (error instanceof PdfFontError) return '';
    throw error;
  }
}

const hex4 = (value: number) => value.toString(16).padStart(4, '0').toUpperCase();

function utf16Hex(text: string): string {
  let out = '';
  for (let index = 0; index < text.length; index += 1) out += hex4(text.charCodeAt(index));
  return out;
}

/** What to take back after a trial. */
let undo: Array<() => void> | undefined;

/**
 * Draw something only to see whether it can be. The fonts do not take note of its letters, or they would be numbered in the
 * order in which the drawings of a document happen to load.
 */
export function trial(draw: () => void): void {
  undo = [];
  try {
    draw();
  } finally {
    for (const back of undo.reverse()) back();
    undo = undefined;
  }
}

export class EmbeddedFace implements FontFace {
  readonly baseName: string;
  readonly ascent: number;
  readonly descent: number;
  readonly base?: FontFace;
  readonly synthetic?: Synthetic;
  /** Glyphs are renumbered for the subset; whole fonts keep their numbers. */
  readonly whole: boolean;
  /** Original glyph number to the number used in the PDF. */
  private ids = new Map<number, number>();
  readonly order: number[] = [0];
  /** PDF glyph number to the text it stands for. */
  private unicode = new Map<number, string>();
  private scale: number;
  /** The character of each glyph that has one of its own. */
  private chars: Map<number, string> | undefined;

  constructor(readonly font: SfntFont) {
    // PostScript names are printable ASCII without delimiters or spaces.
    this.baseName = font.postscriptName.replace(/[^\x21-\x7e]|[[\](){}<>/%]/g, '') || 'Font';
    this.scale = 1000 / font.unitsPerEm;
    this.ascent = font.ascender * this.scale;
    this.descent = font.descender * this.scale;
    // CFF fonts are embedded whole; so are fonts whose licence forbids subsetting (fsType 0x100).
    this.whole = font.cff || (font.fsType & 0x0100) !== 0;
    this.ids.set(0, 0);
  }

  get bold(): boolean {
    return this.font.weight >= 600;
  }

  get italic(): boolean {
    return this.font.italicAngle !== 0;
  }

  has(char: string): boolean {
    return this.font.cmap.has(char.codePointAt(0)!);
  }

  width(text: string): number {
    let total = 0;
    for (const char of text) {
      const glyph = this.font.cmap.get(char.codePointAt(0)!);
      if (glyph !== undefined) total += this.font.advance(glyph) * this.scale;
    }
    return total;
  }

  encode(text: string): string {
    let out = '';
    for (const char of text) {
      const glyph = this.font.cmap.get(char.codePointAt(0)!);
      if (glyph === undefined) continue;
      const id = this.use(glyph);
      if (!this.unicode.has(id)) this.spell(id, char);
      out += String.fromCharCode(id >> 8, id & 0xff);
    }
    return out;
  }

  private spell(id: number, text: string): void {
    const before = this.unicode.get(id);
    this.unicode.set(id, text);
    undo?.push(() => (before === undefined ? this.unicode.delete(id) : this.unicode.set(id, before)));
  }

  /** The number a glyph has in the PDF, which will hold it. */
  private use(glyph: number): number {
    let id = this.ids.get(glyph);
    if (id === undefined) {
      id = this.whole ? glyph : this.order.length;
      this.ids.set(glyph, id);
      this.order.push(glyph);
      undo?.push(() => {
        this.order.pop();
        this.ids.delete(glyph);
      });
    }
    return id;
  }

  show(clusters: Cluster[], size: number): string {
    const ops: string[] = [];
    let run: string[] = [];
    let rise = 0;
    // Where the next glyph belongs, and where the PDF reader would put it: after the font's own (rounded) widths.
    let pen = 0;
    let reader = 0;
    const flush = () => {
      if (run.length) ops.push(`[${run.join('')}] TJ`);
      run = [];
    };
    for (const { text, glyphs } of clusters) {
      const ids = glyphs.map((glyph) => this.use(glyph.id));
      this.describe(text, glyphs.map((glyph) => glyph.id), ids);
      // Text that its glyphs do not spell out one by one is written next to them, for copying and screen readers.
      const spelled = ids.length === 1 && this.unicode.get(ids[0]) === text;
      if (!spelled) {
        flush();
        ops.push(`/Span <</ActualText <FEFF${utf16Hex(text)}>>> BDC`);
      }
      glyphs.forEach((glyph, index) => {
        if (Math.abs(glyph.dy - rise) > 0.5) {
          flush();
          ops.push(`${num((glyph.dy * size) / 1000)} Ts`);
          rise = glyph.dy;
        }
        const at = pen + glyph.dx;
        if (Math.abs(reader - at) > 0.5) {
          run.push(num(reader - at));
          reader = at;
        }
        run.push(`<${hex4(ids[index])}>`);
        reader += Math.round(this.font.advance(glyph.id) * this.scale);
        pen += glyph.advance;
      });
      if (!spelled) {
        flush();
        ops.push('EMC');
      }
    }
    flush();
    if (rise) ops.push('0 Ts');
    return ops.join(' ');
  }

  /** Give the glyphs of a cluster the text they stand for, as far as that can be said of each. */
  private describe(text: string, glyphs: number[], ids: number[]): void {
    if (ids.length === 1) {
      if (!this.unicode.has(ids[0])) this.unicode.set(ids[0], text);
      return;
    }
    if (!this.chars) {
      this.chars = new Map();
      for (const [code, glyph] of this.font.cmap) if (!this.chars.has(glyph)) this.chars.set(glyph, String.fromCodePoint(code));
    }
    let rest = text;
    const own = glyphs.map((glyph) => {
      const char = this.chars!.get(glyph);
      if (char && rest.includes(char)) rest = rest.replace(char, '');
      return char;
    });
    ids.forEach((id, index) => {
      if (this.unicode.has(id)) return;
      if (own[index]) this.spell(id, own[index]!);
      else {
        // Every glyph needs some text (PDF/UA): what the others do not cover, or a character that takes no space.
        this.spell(id, rest || '\u200b');
        rest = '';
      }
    });
  }

  async write(file: PdfFile, deflate?: Deflate): Promise<Ref> {
    const { font } = this;
    let program: Uint8Array;
    let widths: Array<[number, number]>;
    if (this.whole) {
      program = font.standalone();
      widths = Array.from(this.ids.keys()).sort((a, b) => a - b).map((glyph) => [glyph, font.advance(glyph)]);
    } else {
      const unicodes = new Map<number, number>();
      for (const [id, char] of this.unicode) {
        const code = char.codePointAt(0)!;
        if (char === String.fromCodePoint(code) && !unicodes.has(code)) unicodes.set(code, id);
      }
      let subset: ReturnType<SfntFont['subset']>;
      try {
        subset = font.subset(this.order, unicodes);
      } catch (error) {
        if (error instanceof PdfFontError) throw error;
        throw new PdfFontError(`The font file ${this.baseName} is damaged: its glyphs could not be read.`);
      }
      program = subset.data;
      widths = subset.order.map((glyph, id) => [id, font.advance(glyph)]);
    }
    // Subset fonts get a six-letter tag that depends on what they hold (ISO 32000-1 9.6.4).
    const digest = md5(`${this.baseName}:${this.order.join(',')}`);
    const prefix = this.whole ? '' : `${Array.from(digest.slice(0, 6), (char) => String.fromCharCode(65 + (char.charCodeAt(0) % 26))).join('')}+`;
    const fontName = `${prefix}${this.baseName}`;

    const programData = binary(program);
    const packed = (await deflate?.(programData)) ?? null;
    const fileDict = font.cff ? { Subtype: name('OpenType') } : { Length1: program.length };
    const fontFile = file.addStream(packed === null ? fileDict : { ...fileDict, Filter: name('FlateDecode') }, packed ?? programData);

    let flags = 4; // symbolic: the font has glyphs outside the standard Latin set
    if (font.fixedPitch) flags |= 1;
    if (this.italic) flags |= 64;
    const descriptor = file.add({
      Type: name('FontDescriptor'),
      FontName: name(fontName),
      Flags: flags,
      FontBBox: font.bbox.map((value) => Math.round(value * this.scale)),
      ItalicAngle: font.italicAngle,
      Ascent: Math.round(this.ascent),
      Descent: Math.round(this.descent),
      CapHeight: Math.round(font.capHeight * this.scale),
      StemV: this.bold ? 120 : 80,
      [font.cff ? 'FontFile3' : 'FontFile2']: fontFile,
    });

    const w: Array<number | number[]> = [];
    for (const [id, advance] of widths) {
      const last = w[w.length - 1];
      const previous = w[w.length - 2];
      const value = Math.round(advance * this.scale);
      if (Array.isArray(last) && typeof previous === 'number' && previous + last.length === id) last.push(value);
      else w.push(id, [value]);
    }
    const cidFont = file.add({
      Type: name('Font'),
      Subtype: name(font.cff ? 'CIDFontType0' : 'CIDFontType2'),
      BaseFont: name(fontName),
      CIDSystemInfo: { Registry: 'Adobe', Ordering: 'Identity', Supplement: 0 },
      FontDescriptor: descriptor,
      W: w,
      CIDToGIDMap: font.cff ? undefined : name('Identity'),
    });

    const cmap = toUnicode(this.unicode);
    const cmapPacked = (await deflate?.(cmap)) ?? null;
    const toUnicodeRef = file.addStream(cmapPacked === null ? {} : { Filter: name('FlateDecode') }, cmapPacked ?? cmap);
    return file.add({
      Type: name('Font'),
      Subtype: name('Type0'),
      BaseFont: name(fontName),
      Encoding: name('Identity-H'),
      DescendantFonts: [cidFont],
      ToUnicode: toUnicodeRef,
    });
  }
}

/** The ToUnicode CMap: each glyph number (of `digits` hex digits) to the character it was written for. */
export function toUnicode(unicode: Map<number, string>, digits: 2 | 4 = 4): string {
  const entries = Array.from(unicode).sort((a, b) => a[0] - b[0]);
  const blocks: string[] = [];
  for (let start = 0; start < entries.length; start += 100) {
    const chunk = entries.slice(start, start + 100);
    blocks.push(`${chunk.length} beginbfchar\n${chunk.map(([id, text]) => `<${hex4(id).slice(-digits)}> <${utf16Hex(text)}>`).join('\n')}\nendbfchar`);
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    digits === 2 ? '<00> <FF>' : '<0000> <FFFF>',
    'endcodespacerange',
    ...blocks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
}

