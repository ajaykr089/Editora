/**
 * Joining and combining letters. Arabic letters change shape with their
 * neighbours, and the letters of Hindi, Thai and other scripts stack and move
 * around each other; the rules are in the font, and HarfBuzz reads them. It is
 * not part of this package: the app passes the `harfbuzzjs` module, and it is
 * loaded only for documents that need it.
 */

import type { SfntFont } from './sfnt.js';

/** What is used of the `harfbuzzjs` module (version 1). */
export interface HarfBuzz {
  Blob: new (data: Uint8Array | ArrayBuffer) => object;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Face: new (blob: any, index?: number) => object;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Font: new (face: any) => object;
  Buffer: new () => HarfBuzzBuffer;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  shape: (font: any, buffer: any) => void;
  Direction: { LTR: number; RTL: number };
}

interface HarfBuzzBuffer {
  addText(text: string, offset?: number, length?: number): void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setDirection(direction: any): void;
  setScript(script: string): void;
  setLanguage(language: string): void;
  getGlyphInfos(): Array<{ codepoint: number; cluster: number }>;
  getGlyphPositions(): Array<{ xAdvance: number; xOffset: number; yOffset: number }>;
}

/** The module, a promise of it, or a function that loads it: `() => import('harfbuzzjs')`. */
export type ShaperSource = HarfBuzz | Promise<HarfBuzz> | (() => HarfBuzz | Promise<HarfBuzz>);

/** A glyph as placed by the font's rules, in thousandths of the font size. */
export interface Glyph {
  id: number;
  advance: number;
  dx: number;
  dy: number;
}

/** Letters that became one or more glyphs together, and cannot be told apart in them. */
export interface Cluster {
  text: string;
  glyphs: Glyph[];
}

export class Shaper {
  private fonts = new Map<SfntFont, object>();

  constructor(private hb: HarfBuzz, private language?: string) {}

  /**
   * `text` from `start` to `end` as glyphs, from left to right; the text around it decides how letters at its ends join.
   * Undefined when the font has no rules for the script.
   */
  shape(font: SfntFont, text: string, start: number, end: number, script: string, rtl: boolean): Cluster[] | undefined {
    if (!font.shapes(script)) return undefined;
    const { hb } = this;
    let loaded = this.fonts.get(font);
    if (!loaded) this.fonts.set(font, (loaded = new hb.Font(new hb.Face(new hb.Blob(font.bytes), font.index))));
    const buffer = new hb.Buffer();
    buffer.addText(text, start, end - start);
    buffer.setDirection(rtl ? hb.Direction.RTL : hb.Direction.LTR);
    buffer.setScript(script);
    if (this.language) buffer.setLanguage(this.language);
    hb.shape(loaded, buffer);
    const infos = buffer.getGlyphInfos();
    const positions = buffer.getGlyphPositions();
    const scale = 1000 / font.unitsPerEm;

    const starts = Array.from(new Set(infos.map((info) => info.cluster))).sort((a, b) => a - b);
    const ends = new Map(starts.map((at, index) => [at, starts[index + 1] ?? end]));
    const out: Cluster[] = [];
    let last = -1;
    infos.forEach((info, index) => {
      if (info.cluster !== last) out.push({ text: text.slice(info.cluster, ends.get(info.cluster)), glyphs: [] });
      last = info.cluster;
      const { xAdvance, xOffset, yOffset } = positions[index];
      out[out.length - 1].glyphs.push({ id: info.codepoint, advance: xAdvance * scale, dx: xOffset * scale, dy: yOffset * scale });
    });
    return out;
  }
}
