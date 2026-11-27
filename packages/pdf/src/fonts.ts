/**
 * Fonts. Phase 1 has the standard 14 fonts every PDF reader has built in
 * (Helvetica, Times, Courier), which cover WinAnsiEncoding: Western European
 * text plus typographic quotes, dashes, the euro sign and a few more. Other
 * characters are replaced by "?" and listed in a warning.
 */

import { ascentDescent, helvetica, helveticaBold, times, timesBold, timesBoldItalic, timesItalic } from './metrics.js';
import { name, type PdfFile, type Ref } from './serialize.js';

export type StandardFamily = 'Helvetica' | 'Times' | 'Courier';

export interface FontStyle {
  bold?: boolean;
  italic?: boolean;
  /** Monospace (code). */
  mono?: boolean;
}

/** One font as the layout uses it. */
export interface FontFace {
  /** The PostScript name, e.g. `Helvetica-Bold`. */
  readonly baseName: string;
  /** Height above and below the baseline, in thousandths of the font size. */
  readonly ascent: number;
  readonly descent: number;
  has(char: string): boolean;
  /** Width in thousandths of the font size. Only for text `has` accepts. */
  width(text: string): number;
  /** The bytes a text operator shows for this text, as a binary string. */
  encode(text: string): string;
  /** Write the font's objects. Called once, after layout, so a face can keep only what was used. */
  write(file: PdfFile): Ref;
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

  write(file: PdfFile): Ref {
    return file.add({ Type: name('Font'), Subtype: name('Type1'), BaseFont: name(this.baseName), Encoding: name('WinAnsiEncoding') });
  }
}

/** Characters the standard fonts lack, shown as a close equivalent instead of "?". */
const SUBSTITUTES: Record<string, string> = {
  '\u00a0': ' ', '\u2002': ' ', '\u2003': ' ', '\u2004': ' ', '\u2005': ' ', '\u2006': ' ', '\u2007': ' ', '\u2008': ' ',
  '\u2009': ' ', '\u200a': ' ', '\u202f': ' ', '\u205f': ' ', '\u3000': ' ',
  '\u2010': '-', '\u2011': '-', '\u2012': '\u2013', '\u2015': '\u2014', '\u2212': '-',
  '\u2032': "'", '\u2033': '"', '\u2024': '.', '\u2027': '\u00b7', '\u2044': '/',
};
/** Characters that take no space and are dropped. */
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff\u00ad]/;

export interface Segment {
  face: FontFace;
  text: string;
}

/** Picks a face for each character of styled text, and remembers which characters no face had. */
export class FontSet {
  private faces = new Map<string, FontFace>();
  /** Characters replaced by "?". */
  readonly missing = new Set<string>();

  constructor(private body: StandardFamily = 'Helvetica', private mono: StandardFamily = 'Courier') {}

  face(style: FontStyle): FontFace {
    const names = FACES[style.mono ? this.mono : this.body];
    const baseName = names[(style.bold ? 1 : 0) + (style.italic ? 2 : 0)];
    let face = this.faces.get(baseName);
    if (!face) this.faces.set(baseName, (face = new StandardFace(baseName)));
    return face;
  }

  /** Split text into runs of one face each. Unknown characters become "?". */
  segments(text: string, style: FontStyle): Segment[] {
    const face = this.face(style);
    let out = '';
    for (const char of text.normalize('NFC')) {
      if (INVISIBLE.test(char)) continue;
      if (face.has(char)) out += char;
      else if (SUBSTITUTES[char]) out += SUBSTITUTES[char];
      else if (char === '\t') out += ' ';
      else {
        this.missing.add(char);
        out += '?';
      }
    }
    return out ? [{ face, text: out }] : [];
  }

  /** Faces in the order they were first used, so resource names are stable. */
  used(): FontFace[] {
    return Array.from(this.faces.values());
  }
}
