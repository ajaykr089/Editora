/**
 * Fonts. Without font files, text uses the standard fonts every PDF reader
 * has built in (Helvetica, Times, Courier), which cover WinAnsiEncoding:
 * Western European text plus typographic quotes, dashes, the euro sign and a
 * few more. Fonts the app passes (.ttf, .otf) are embedded and can replace
 * the body or code font, or fill in characters the others lack. Characters no
 * font has are replaced by "?" and listed in a warning.
 */

import { loadFont, type FontSource } from './embedded.js';
import { ascentDescent, helvetica, helveticaBold, times, timesBold, timesBoldItalic, timesItalic } from './metrics.js';
import { name, type PdfFile, type Ref } from './serialize.js';

export type StandardFamily = 'Helvetica' | 'Times' | 'Courier';

export interface FontStyle {
  bold?: boolean;
  italic?: boolean;
  /** Monospace (code). */
  mono?: boolean;
  /** Another standard family than the body's, for text with a font of its own. An embedded body font is used for all text. */
  family?: StandardFamily;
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

/** The options with what `load` gave added to the fallbacks. */
export async function withLoadedFonts(texts: Iterable<string>, body: StandardFamily | undefined, options: FontOptions | undefined): Promise<FontOptions | undefined> {
  if (!options?.load) return options;
  const probe = new FontSet(body, options);
  for (const text of texts) {
    probe.segments(text, {});
    if (options.code) probe.segments(text, { mono: true });
  }
  if (!probe.missing.size) return options;
  const chars = Array.from(probe.missing);
  const scripts = new Set(chars.map((char) => SCRIPT_TESTS.find(([, test]) => test.test(char))?.[0] ?? 'Other'));
  const loaded = await options.load({ scripts: Array.from(scripts), text: chars.join('') });
  if (!loaded) return options;
  return { ...options, fallback: [...(options.fallback ?? []), ...(Array.isArray(loaded) ? loaded : [loaded])] };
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
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff\u00ad]/;

/** Scripts whose letters change shape or combine (and so need a shaping engine), and scripts written right to left. */
const SCRIPTS: Array<[number, number, string, 'shape' | 'rtl' | 'both']> = [
  [0x0590, 0x05ff, 'Hebrew', 'rtl'], [0xfb1d, 0xfb4f, 'Hebrew', 'rtl'],
  [0x0600, 0x06ff, 'Arabic', 'both'], [0x0750, 0x077f, 'Arabic', 'both'], [0x08a0, 0x08ff, 'Arabic', 'both'],
  [0xfb50, 0xfdff, 'Arabic', 'both'], [0xfe70, 0xfeff, 'Arabic', 'both'],
  [0x0700, 0x074f, 'Syriac', 'both'], [0x0780, 0x07bf, 'Thaana', 'both'], [0x07c0, 0x07ff, 'N\u2019Ko', 'both'],
  [0x0900, 0x097f, 'Devanagari', 'shape'], [0x0980, 0x09ff, 'Bengali', 'shape'], [0x0a00, 0x0a7f, 'Gurmukhi', 'shape'],
  [0x0a80, 0x0aff, 'Gujarati', 'shape'], [0x0b00, 0x0b7f, 'Odia', 'shape'], [0x0b80, 0x0bff, 'Tamil', 'shape'],
  [0x0c00, 0x0c7f, 'Telugu', 'shape'], [0x0c80, 0x0cff, 'Kannada', 'shape'], [0x0d00, 0x0d7f, 'Malayalam', 'shape'],
  [0x0d80, 0x0dff, 'Sinhala', 'shape'], [0x0e00, 0x0e7f, 'Thai', 'shape'], [0x0e80, 0x0eff, 'Lao', 'shape'],
  [0x0f00, 0x0fff, 'Tibetan', 'shape'], [0x1000, 0x109f, 'Myanmar', 'shape'], [0x1780, 0x17ff, 'Khmer', 'shape'],
  [0x1800, 0x18af, 'Mongolian', 'shape'],
];

function scriptOf(code: number): (typeof SCRIPTS)[number] | undefined {
  if (code < 0x0590 || (code > 0x18af && code < 0xfb1d)) return undefined;
  return SCRIPTS.find(([first, last]) => code >= first && code <= last);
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

export interface Segment {
  face: FontFace;
  text: string;
}

/** Picks a face for each character of styled text, and remembers which characters no face had. */
export class FontSet {
  /** Characters replaced by "?". */
  readonly missing = new Set<string>();
  /** Scripts written that need shaping, and right-to-left scripts written. */
  readonly needsShaping = new Set<string>();
  readonly rightToLeft = new Set<string>();
  /** Fonts named in the document that something else was written in. */
  readonly replaced = new Set<string>();
  private families: ((family: StandardFamily) => Family) | undefined;
  private body: Family;
  private mono: Family;
  private fallbacks: Family[];
  /** The standard fonts, used for characters no other face has. */
  private lastBody: Family | undefined;
  private lastMono: Family | undefined;

  constructor(body: StandardFamily = 'Helvetica', options: FontOptions = {}) {
    const standard = new Map<string, FontFace>();
    const standardBody = standardFamily(body, standard);
    const standardMono = standardFamily('Courier', standard);
    this.body = options.body ? embeddedFamily(options.body) : standardBody;
    this.mono = options.code ? embeddedFamily(options.code) : standardMono;
    this.fallbacks = (options.fallback ?? []).map((entry) => embeddedFamily(isFamilyFiles(entry) ? entry : { regular: entry }));
    // With a font of its own the file has every font embedded; the standard ones cannot be.
    if (!options.body) this.families = (family) => standardFamily(family, standard);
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

  private chain(style: FontStyle): FontFace[] {
    const last = style.mono ? this.lastMono : this.lastBody;
    return [this.face(style), ...this.fallbacks.map((family) => family(style)), ...(last ? [last(style)] : [])];
  }

  /** Split text into runs of one face each. Characters no face has become "?". */
  segments(text: string, style: FontStyle): Segment[] {
    const chain = this.chain(style);
    const out: Segment[] = [];
    const push = (face: FontFace, char: string) => {
      const last = out[out.length - 1];
      if (last?.face === face) last.text += char;
      else out.push({ face, text: char });
    };
    for (let char of text.normalize('NFC')) {
      if (INVISIBLE.test(char)) continue;
      if (char === '\t') char = ' ';
      let face = chain.find((candidate) => candidate.has(char));
      if (!face && SUBSTITUTES[char]) {
        char = SUBSTITUTES[char];
        face = chain.find((candidate) => candidate.has(char));
      }
      if (!face) {
        this.missing.add(char);
        char = '?';
        face = chain.find((candidate) => candidate.has('?')) ?? chain[chain.length - 1];
      }
      const script = scriptOf(char.codePointAt(0)!);
      if (script) {
        if (script[3] !== 'rtl') this.needsShaping.add(script[2]);
        if (script[3] !== 'shape') this.rightToLeft.add(script[2]);
      }
      push(face, char);
    }
    return out;
  }
}
