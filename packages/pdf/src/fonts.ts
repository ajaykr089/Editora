/**
 * Fonts. Without font files, text uses the standard fonts every PDF reader
 * has built in (Helvetica, Times, Courier), which cover WinAnsiEncoding:
 * Western European text plus typographic quotes, dashes, the euro sign and a
 * few more. Fonts the app passes (.ttf, .otf) are embedded and can replace
 * the body or code font, or fill in characters the others lack. Characters no
 * font has are replaced by "?" and listed in a warning.
 */

import { isMirrored, reversed } from './bidi.js';
import { deflate } from './compress.js';
import { EmbeddedFace, loadFont, toUnicode, type FontSource } from './embedded.js';
import { ascentDescent, helvetica, helveticaBold, times, timesBold, timesBoldItalic, timesItalic } from './metrics.js';
import { name, type PdfFile, type Ref } from './serialize.js';
import type { Brotli } from './woff.js';
import { SYMBOL } from './symbol.js';
import { Shaper, type Cluster, type ShaperSource } from './shape.js';

export type StandardFamily = 'Helvetica' | 'Times' | 'Courier';

export interface FontStyle {
  bold?: boolean;
  italic?: boolean;
  /** Monospace (code). */
  mono?: boolean;
  /** Another standard family than the body's, for text with a font of its own. An embedded body font is used for all text. */
  family?: StandardFamily;
  /** Part of a formula. */
  math?: boolean;
}

/** Bold or italic drawn from an upright, regular font, for families without those files. */
export interface Synthetic {
  bold?: boolean;
  italic?: boolean;
}

/** One font as the layout uses it. */
export interface FontFace {
  /** The PostScript name, e.g. `Helvetica-Bold`. */
  readonly baseName: string;
  /** Height above and below the baseline, in thousandths of the font size. */
  readonly ascent: number;
  readonly descent: number;
  /** For synthetic styles: the font actually written, and what to fake. */
  readonly base?: FontFace;
  readonly synthetic?: Synthetic;
  has(char: string): boolean;
  /** Width in thousandths of the font size. Only for text `has` accepts. */
  width(text: string): number;
  /** The bytes a text operator shows for this text, as a binary string. */
  encode(text: string): string;
  /** The operators that show shaped text. Embedded fonts only. */
  show?(clusters: Cluster[], size: number): string;
  /** Write the font's objects. Called once, after all pages are drawn, so a face can keep only what was used. */
  write(file: PdfFile, compress: boolean): Promise<Ref>;
}

/** Font files for one family. Missing bold and italic files are drawn from the regular one. */
export interface FontFamilyFiles {
  regular: FontSource;
  bold?: FontSource;
  italic?: FontSource;
  boldItalic?: FontSource;
}

export interface FontOptions {
  /** Replaces the standard body font. */
  body?: FontFamilyFiles;
  /** Replaces Courier for code. */
  code?: FontFamilyFiles;
  /** Tried in order for characters the body or code font lacks (other scripts, symbols). */
  fallback?: Array<FontSource | FontFamilyFiles>;
  /**
   * Asked for more fallback fonts when the document has characters none of the fonts above can show, and only then: a
   * font for Chinese is megabytes, and most documents do not need it.
   */
  load?: (missing: MissingText) => MaybePromise<Array<FontSource | FontFamilyFiles> | FontSource | FontFamilyFiles | undefined>;
  /**
   * The `harfbuzzjs` package, which joins and combines the letters of Arabic, Hindi, Thai and other scripts that need
   * it: `() => import('harfbuzzjs')`. Loaded only when the document has such text.
   */
  shaper?: ShaperSource;
  /**
   * Unpacks Brotli, for WOFF2 fonts in browsers whose DecompressionStream cannot: `(data) => decompress(data)` from a
   * package such as `brotli`. Not needed in Node, nor for the other formats.
   */
  brotli?: Brotli;
}

type MaybePromise<T> = T | Promise<T>;

/** What the fonts at hand cannot show. */
export interface MissingText {
  /** Unicode script names, such as `Han`, `Hiragana`, `Devanagari`; `Other` for symbols and scripts not known here. */
  scripts: string[];
  /** The characters themselves, once each. */
  text: string;
}

const SCRIPT_NAMES = [
  'Han', 'Hiragana', 'Katakana', 'Hangul', 'Cyrillic', 'Greek', 'Latin', 'Hebrew', 'Arabic', 'Devanagari', 'Bengali', 'Gurmukhi',
  'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Thai', 'Lao', 'Khmer', 'Myanmar', 'Tibetan',
  'Georgian', 'Armenian', 'Ethiopic',
];
const SCRIPT_TESTS = SCRIPT_NAMES.map((script) => [script, new RegExp(`\\p{Script=${script}}`, 'u')] as const);

const isWebFont = (bytes: Uint8Array) => bytes[0] === 0x77 && bytes[1] === 0x4f && bytes[2] === 0x46 && (bytes[3] === 0x46 || bytes[3] === 0x32);

/** The options with web fonts (WOFF, WOFF2) unpacked. */
async function unpacked(options: FontOptions): Promise<FontOptions> {
  const font = async (source: FontSource): Promise<FontSource> => {
    const data = source instanceof Uint8Array || source instanceof ArrayBuffer ? source : source.data;
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    return isWebFont(bytes) ? (await import('./woff.js')).unpackFont(bytes, options.brotli) : source;
  };
  const family = async (files: FontFamilyFiles): Promise<FontFamilyFiles> => {
    const out = { ...files };
    for (const key of ['regular', 'bold', 'italic', 'boldItalic'] as const) {
      const source = files[key];
      if (source) out[key] = await font(source);
    }
    return out;
  };
  return {
    ...options,
    ...(options.body ? { body: await family(options.body) } : {}),
    ...(options.code ? { code: await family(options.code) } : {}),
    ...(options.fallback ? { fallback: await Promise.all(options.fallback.map((entry) => (isFamilyFiles(entry) ? family(entry) : font(entry)))) } : {}),
  };
}

/** The options ready to use: web fonts unpacked, and what `load` gave added to the fallbacks. */
export async function withLoadedFonts(texts: Iterable<string>, body: StandardFamily | undefined, given: FontOptions | undefined): Promise<FontOptions | undefined> {
  const options = given && (await unpacked(given));
  if (!options?.load) return options;
  const probe = new FontSet(body, options);
  for (const text of texts) {
    probe.segments(text, {});
    if (options.code) probe.segments(text, { mono: true });
  }
  const chars = [...probe.missing, ...probe.borrowed];
  if (!chars.length) return options;
  const scripts = new Set(chars.map((char) => SCRIPT_TESTS.find(([, test]) => test.test(char))?.[0] ?? 'Other'));
  const loaded = await options.load({ scripts: Array.from(scripts), text: chars.join('') });
  if (!loaded) return options;
  const { fallback } = await unpacked({ brotli: options.brotli, fallback: Array.isArray(loaded) ? loaded : [loaded] });
  return { ...options, fallback: [...(options.fallback ?? []), ...fallback!] };
}

// WinAnsiEncoding (Windows-1252) codes 0x80-0x9F; the rest match Latin-1. Zeros are unused codes.
const HIGH = [
  0x20ac, 0, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0, 0x017d, 0,
  0, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0, 0x017e, 0x0178,
];
const WIN_ANSI = new Map<number, number>();
for (let code = 0x20; code <= 0x7e; code += 1) WIN_ANSI.set(code, code);
for (let code = 0xa0; code <= 0xff; code += 1) WIN_ANSI.set(code, code);
HIGH.forEach((unicode, index) => unicode && WIN_ANSI.set(unicode, 0x80 + index));

const FACES: Record<StandardFamily, [string, string, string, string]> = {
  Helvetica: ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'],
  Times: ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic'],
  Courier: ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique'],
};

const WIDTHS: Record<string, number[] | undefined> = {
  Helvetica: helvetica,
  'Helvetica-Bold': helveticaBold,
  'Helvetica-Oblique': helvetica,
  'Helvetica-BoldOblique': helveticaBold,
  'Times-Roman': times,
  'Times-Bold': timesBold,
  'Times-Italic': timesItalic,
  'Times-BoldItalic': timesBoldItalic,
};

export class StandardFace implements FontFace {
  readonly ascent: number;
  readonly descent: number;
  private widths: number[] | undefined;

  constructor(readonly baseName: string) {
    [this.ascent, this.descent] = ascentDescent[baseName];
    this.widths = WIDTHS[baseName];
  }

  has(char: string): boolean {
    return WIN_ANSI.has(char.codePointAt(0)!);
  }

  width(text: string): number {
    let total = 0;
    for (const char of text) {
      const code = WIN_ANSI.get(char.codePointAt(0)!);
      if (code === undefined) continue;
      total += this.widths ? this.widths[code - 32] : 600;
    }
    return total;
  }

  encode(text: string): string {
    let out = '';
    for (const char of text) {
      const code = WIN_ANSI.get(char.codePointAt(0)!);
      if (code !== undefined) out += String.fromCharCode(code);
    }
    return out;
  }

  async write(file: PdfFile): Promise<Ref> {
    return file.add({ Type: name('Font'), Subtype: name('Type1'), BaseFont: name(this.baseName), Encoding: name('WinAnsiEncoding') });
  }
}

/** Greek and mathematical signs, beside the standard text fonts. */
export class SymbolFace implements FontFace {
  readonly baseName = 'Symbol';
  readonly ascent = 718;
  readonly descent = -207;

  has(char: string): boolean {
    return SYMBOL.has(char);
  }

  width(text: string): number {
    return Array.from(text).reduce((total, char) => total + (SYMBOL.get(char)?.[1] ?? 0), 0);
  }

  encode(text: string): string {
    return Array.from(text, (char) => String.fromCharCode(...(SYMBOL.has(char) ? [SYMBOL.get(char)![0]] : []))).join('');
  }

  async write(file: PdfFile, compress: boolean): Promise<Ref> {
    const cmap = toUnicode(new Map(Array.from(SYMBOL, ([char, [code]]) => [code, char])), 2);
    const packed = compress ? await deflate(cmap) : null;
    const unicode = file.addStream(packed === null ? {} : { Filter: name('FlateDecode') }, packed ?? cmap);
    // Its own encoding: the codes in the table are the font's.
    return file.add({ Type: name('Font'), Subtype: name('Type1'), BaseFont: name('Symbol'), ToUnicode: unicode });
  }
}

/** A face drawn with faked bold or italic; writing and encoding go to the real face. */
class SyntheticFace implements FontFace {
  readonly baseName: string;
  readonly ascent: number;
  readonly descent: number;

  constructor(readonly base: FontFace, readonly synthetic: Synthetic) {
    this.baseName = base.baseName;
    this.ascent = base.ascent;
    this.descent = base.descent;
  }

  has(char: string): boolean {
    return this.base.has(char);
  }

  width(text: string): number {
    return this.base.width(text);
  }

  encode(text: string): string {
    return this.base.encode(text);
  }

  show(clusters: Cluster[], size: number): string {
    return this.base.show!(clusters, size);
  }

  write(file: PdfFile, compress: boolean): Promise<Ref> {
    return this.base.write(file, compress);
  }
}

/** Four styles of a family. */
type Family = (style: FontStyle) => FontFace;

function standardFamily(family: StandardFamily, cache: Map<string, FontFace>): Family {
  return (style) => {
    const baseName = FACES[family][(style.bold ? 1 : 0) + (style.italic ? 2 : 0)];
    let face = cache.get(baseName);
    if (!face) cache.set(baseName, (face = new StandardFace(baseName)));
    return face;
  };
}

function embeddedFamily(files: FontFamilyFiles): Family {
  const regular = loadFont(files.regular);
  const bold = files.bold ? loadFont(files.bold) : undefined;
  const italic = files.italic ? loadFont(files.italic) : undefined;
  const boldItalic = files.boldItalic ? loadFont(files.boldItalic) : undefined;
  const synthetic = new Map<string, FontFace>();
  const fake = (base: FontFace, fakeBold: boolean, fakeItalic: boolean): FontFace => {
    if (!fakeBold && !fakeItalic) return base;
    const key = `${base.baseName}:${fakeBold}:${fakeItalic}`;
    let face = synthetic.get(key);
    if (!face) synthetic.set(key, (face = new SyntheticFace(base, { bold: fakeBold, italic: fakeItalic })));
    return face;
  };
  return (style) => {
    if (style.bold && style.italic) {
      if (boldItalic) return boldItalic;
      if (bold) return fake(bold, false, true);
      if (italic) return fake(italic, true, false);
      return fake(regular, true, true);
    }
    if (style.bold) return bold ?? fake(regular, true, false);
    if (style.italic) return italic ?? fake(regular, false, true);
    return regular;
  };
}

const isFamilyFiles = (value: FontSource | FontFamilyFiles): value is FontFamilyFiles =>
  typeof value === 'object' && !(value instanceof Uint8Array) && !(value instanceof ArrayBuffer) && 'regular' in value;

/** Characters the standard fonts lack, shown as a close equivalent instead of "?". */
const SUBSTITUTES: Record<string, string> = {
  '\u2002': ' ', '\u2003': ' ', '\u2004': ' ', '\u2005': ' ', '\u2006': ' ', '\u2007': ' ', '\u2008': ' ',
  '\u2009': ' ', '\u200a': ' ', '\u202f': ' ', '\u205f': ' ', '\u3000': ' ',
  '\u2010': '-', '\u2011': '-', '\u2012': '\u2013', '\u2015': '\u2014', '\u2212': '-',
  '\u2032': "'", '\u2033': '"', '\u2024': '.', '\u2027': '\u00b7', '\u2044': '/',
};
/** Characters that take no space and are dropped. */
const INVISIBLE = /[\u200b-\u200f\u2028-\u202e\u2060-\u206f\u061c\ufeff\u00ad]/;
/** The two that say whether the letters beside them join. */
const JOINER = /[\u200c\u200d]/;
const JOINERS = /[\u200c\u200d]/g;

/** Scripts whose letters change shape, combine or carry marks that the font has rules for. */
const SCRIPTS: Array<[number, number, string]> = [
  [0x0590, 0x05ff, 'Hebrew'], [0xfb1d, 0xfb4f, 'Hebrew'],
  [0x0600, 0x06ff, 'Arabic'], [0x0750, 0x077f, 'Arabic'], [0x08a0, 0x08ff, 'Arabic'],
  [0xfb50, 0xfdff, 'Arabic'], [0xfe70, 0xfeff, 'Arabic'],
  [0x0700, 0x074f, 'Syriac'], [0x0780, 0x07bf, 'Thaana'], [0x07c0, 0x07ff, 'N\u2019Ko'],
  [0x0900, 0x097f, 'Devanagari'], [0x0980, 0x09ff, 'Bengali'], [0x0a00, 0x0a7f, 'Gurmukhi'],
  [0x0a80, 0x0aff, 'Gujarati'], [0x0b00, 0x0b7f, 'Odia'], [0x0b80, 0x0bff, 'Tamil'],
  [0x0c00, 0x0c7f, 'Telugu'], [0x0c80, 0x0cff, 'Kannada'], [0x0d00, 0x0d7f, 'Malayalam'],
  [0x0d80, 0x0dff, 'Sinhala'], [0x0e00, 0x0e7f, 'Thai'], [0x0e80, 0x0eff, 'Lao'],
  [0x0f00, 0x0fff, 'Tibetan'], [0x1000, 0x109f, 'Myanmar'], [0x1780, 0x17ff, 'Khmer'],
  [0x1800, 0x18af, 'Mongolian'],
];

function scriptOf(code: number): string | undefined {
  // The danda ends sentences in many Indic scripts.
  if (code < 0x0590 || (code > 0x18af && code < 0xfb1d) || code === 0x0964 || code === 0x0965) return undefined;
  return SCRIPTS.find(([first, last]) => code >= first && code <= last)?.[2];
}

/** Fonts that look the same as a standard one, line for line. */
const SAME_AS_STANDARD = /^(?:arial|helvetica(?: neue)?|times(?: new roman)?|courier(?: new)?|sans-serif|serif|monospace)$/i;
const MONOSPACE = /mono|courier|consol|menlo|monaco|typewriter|fira code|source code/i;
const SERIF = /times|georgia|garamond|cambria|palatino|baskerville|bookman|book antiqua|didot|bodoni|caslon|century|constantia|merriweather|playfair|lora|(?:^|[^-\w])serif|roman/i;

/** The standard family closest to a named font. */
function closestFamily(font: string): StandardFamily {
  if (MONOSPACE.test(font)) return 'Courier';
  return SERIF.test(font.replace(/sans[- ]serif/gi, '')) ? 'Times' : 'Helvetica';
}

/** ISO 15924 names of the scripts above, as OpenType uses them. */
const SCRIPT_TAGS: Record<string, string> = {
  Hebrew: 'Hebr', Arabic: 'Arab', Syriac: 'Syrc', Thaana: 'Thaa', 'N\u2019Ko': 'Nkoo', Devanagari: 'Deva', Bengali: 'Beng', Gurmukhi: 'Guru',
  Gujarati: 'Gujr', Odia: 'Orya', Tamil: 'Taml', Telugu: 'Telu', Kannada: 'Knda', Malayalam: 'Mlym', Sinhala: 'Sinh', Thai: 'Thai',
  Lao: 'Laoo', Tibetan: 'Tibt', Myanmar: 'Mymr', Khmer: 'Khmr', Mongolian: 'Mong',
};
const LETTER = /\p{L}/u;
const MARK = /\p{M}/u;
const BRACKETS = /[()[\]{}<>\u00ab\u00bb\u2039\u203a\u2264\u2265\u2045\u2046\u207d\u207e\u208d\u208e\u2329\u232a\u27e6-\u27eb\u3008-\u3011]|[^()[\]{}<>\u00ab\u00bb\u2039\u203a\u2264\u2265\u2045\u2046\u207d\u207e\u208d\u208e\u2329\u232a\u27e6-\u27eb\u3008-\u3011]+/g;
const COMPLEX = /[\u0590-\u18af\ufb1d-\ufdff\ufe70-\ufeff]/;

/** The shaper for these texts, or undefined when none of them needs one. */
export async function loadShaper(texts: Iterable<string>, source: ShaperSource | undefined, language?: string): Promise<Shaper | undefined> {
  if (!source) return undefined;
  for (const text of texts) if (COMPLEX.test(text)) return new Shaper(await (typeof source === 'function' ? source() : source), language);
  return undefined;
}

export interface Segment {
  face: FontFace;
  text: string;
  /** Set for text in a script with shaping rules. */
  script?: string;
}

/** A segment with its width in thousandths of the font size. Right-to-left text without `clusters` is in the order it is drawn. */
export interface ShapedSegment extends Segment {
  units: number;
  clusters?: Cluster[];
  /** What the text says, where it is drawn with other characters: the other bracket, in right-to-left text. */
  says?: string;
}

/** Picks a face for each character of styled text, and remembers which characters no face had. */
export class FontSet {
  /** Characters replaced by "?". */
  readonly missing = new Set<string>();
  /** Greek and signs that only the Symbol font has; a font that matches the text better may be loaded for them. */
  readonly borrowed = new Set<string>();
  /** Scripts whose letters should have joined or combined, and did not. */
  readonly needsShaping = new Set<string>();
  /** Fonts named in the document that something else was written in. */
  readonly replaced = new Set<string>();
  private families: ((family: StandardFamily) => Family) | undefined;
  private body: Family;
  private mono: Family;
  private fallbacks: Family[];
  /** The standard fonts, used for characters no other face has. */
  private lastBody: Family | undefined;
  private lastMono: Family | undefined;
  /** Greek and mathematical signs, for files that use the standard fonts anyway. */
  private symbol: FontFace | undefined;

  constructor(body: StandardFamily = 'Helvetica', options: FontOptions = {}, private shaper?: Shaper) {
    const standard = new Map<string, FontFace>();
    const standardBody = standardFamily(body, standard);
    const standardMono = standardFamily('Courier', standard);
    this.body = options.body ? embeddedFamily(options.body) : standardBody;
    this.mono = options.code ? embeddedFamily(options.code) : standardMono;
    this.fallbacks = (options.fallback ?? []).map((entry) => embeddedFamily(isFamilyFiles(entry) ? entry : { regular: entry }));
    // With a font of its own the file has every font embedded; the standard ones cannot be.
    if (!options.body) {
      this.families = (family) => standardFamily(family, standard);
      this.symbol = new SymbolFace();
    }
    if (options.body) this.lastBody = standardBody;
    if (options.code) this.lastMono = standardMono;
  }

  /** The main face for a style. */
  face(style: FontStyle): FontFace {
    if (!style.mono && style.family && this.families) return this.families(style.family)(style);
    return (style.mono ? this.mono : this.body)(style);
  }

  /** The family to write a named font in. */
  familyFor(font: string): StandardFamily | undefined {
    if (!this.families) {
      this.replaced.add(font);
      return undefined;
    }
    if (!SAME_AS_STANDARD.test(font.trim())) this.replaced.add(font);
    return closestFamily(font);
  }

  /** The style closest to a CSS font list, for text in drawings. */
  like(family: string): Pick<FontStyle, 'family' | 'mono'> {
    const closest = closestFamily(family.split(',')[0]);
    // Courier cannot be put in the file: with a body font but none for code, drawings use the body font.
    if (closest === 'Courier') return this.families || this.lastMono ? { mono: true } : {};
    return family && this.families ? { family: closest } : {};
  }

  private chain(style: FontStyle): FontFace[] {
    const last = style.mono ? this.lastMono : this.lastBody;
    // Letters the code font lacks, such as Arabic in a comment, are written in the body font before giving up.
    return [this.face(style), ...this.fallbacks.map((family) => family(style)), ...(style.mono ? [this.body(style)] : []), ...(last ? [last(style)] : [])];
  }

  /**
   * Text measured and shaped, in reading order. `before` and `after` are the letters around it in the same word, which
   * it may join with.
   */
  shape(text: string, style: FontStyle, rtl = false, before = '', after = ''): ShapedSegment[] {
    const segments = this.segments(text, style);
    const whole = before + segments.map((segment) => segment.text).join('') + after;
    let at = before.length;
    return segments.flatMap((segment): ShapedSegment[] => {
      const start = at;
      at += segment.text.length;
      if (segment.script) {
        const face = segment.face.base ?? segment.face;
        const clusters = face instanceof EmbeddedFace ? this.shaper?.shape(face.font, whole, start, at, SCRIPT_TAGS[segment.script], rtl) : undefined;
        if (clusters) return [{ ...segment, clusters, units: clusters.reduce((sum, cluster) => cluster.glyphs.reduce((total, glyph) => total + glyph.advance, sum), 0) }];
        // Hebrew letters stand alone; only its vowel points need placing.
        if (segment.script !== 'Hebrew' || MARK.test(segment.text)) this.needsShaping.add(segment.script);
      }
      const plain = segment.text.replace(JOINERS, '');
      if (!rtl) return [{ ...segment, text: plain, units: segment.face.width(plain) }];
      // Brackets on their own, as they are drawn with the opposite one.
      return (plain.match(BRACKETS) ?? []).map((piece) => {
        const shown = reversed(piece);
        return { ...segment, text: shown, units: segment.face.width(shown), ...(isMirrored(piece) ? { says: piece } : {}) };
      });
    });
  }

  /** Whether some font has this character. */
  shows(char: string, style: FontStyle): boolean {
    return this.chain(style).some((face) => face.has(char));
  }

  /** Split text into runs of one face and script each. Characters no face has become "?". */
  segments(text: string, style: FontStyle): Segment[] {
    const chain = this.chain(style);
    // In a formula a minus is a minus, not the hyphen that stands in for it in text.
    if (style.math && this.symbol) chain.push(this.symbol);
    const out: Segment[] = [];
    const push = (face: FontFace, char: string, script: string | undefined) => {
      const last = out[out.length - 1];
      if (last?.face === face && last.script === script) last.text += char;
      else out.push(script ? { face, text: char, script } : { face, text: char });
    };
    for (let char of text.normalize('NFC')) {
      const run = out[out.length - 1];
      if (INVISIBLE.test(char)) {
        if (run?.script && JOINER.test(char)) run.text += char;
        continue;
      }
      if (char === '\t') char = ' ';
      // A mark is drawn on its letter, so in the same font when that has it.
      let face = run && MARK.test(char) && run.face.has(char) ? run.face : chain.find((candidate) => candidate.has(char));
      if (!face && SUBSTITUTES[char]) {
        char = SUBSTITUTES[char];
        face = chain.find((candidate) => candidate.has(char));
      }
      if (!face && this.symbol?.has(char)) {
        face = this.symbol;
        this.borrowed.add(char);
      }
      if (!face) {
        this.missing.add(char);
        char = '?';
        face = chain.find((candidate) => candidate.has('?')) ?? chain[chain.length - 1];
      }
      // Digits, punctuation and marks go with the text before them.
      const script = scriptOf(char.codePointAt(0)!) ?? (LETTER.test(char) || run?.face !== face ? undefined : run.script);
      push(face, char, script);
    }
    return out;
  }
}
