import type { Doc } from './ast.js';
import { Report } from './report.js';
import { writePdfDoc, type PdfOptions, type UnreadableText } from './write.js';

export interface PdfWriteResult {
  /** The PDF file. */
  data: Uint8Array;
  /** Number of pages. */
  pageCount: number;
  /**
   * Whether the file declares PDF/UA-1 (accessible PDF) conformance. It does when every font is embedded (pass
   * `fonts.body`), the document has a title, and every image has alt text.
   */
  pdfua: boolean;
  /** Whether the file declares PDF/A-2a (archive) conformance: asked for with `pdfa`, and possible. */
  pdfa: boolean;
  /** Characters and scripts that cannot be read in this file: ask before handing it over when any list has entries. */
  unreadable: UnreadableText;
  /** What could not be carried over. */
  warnings: string[];
}

/**
 * Write a PDF from a document tree. The text is real text: it can be selected,
 * searched and copied.
 *
 *   const doc = read(editor.getHTML(), 'html');   // from @editora/rich-text-convert
 *   const { data } = await writePdf(doc, { title: 'Report', page: 'a4' });
 */
export async function writePdf(doc: Doc, options: PdfOptions = {}): Promise<PdfWriteResult> {
  const report = new Report();
  const { data, pageCount, pdfua, pdfa, unreadable } = await writePdfDoc(doc, report, options);
  return { data, pageCount, pdfua, pdfa, unreadable, warnings: report.warnings };
}

export type { Align, Block, Doc, Inline, Mark, TextStyle } from './ast.js';
export type { FontFamilyFiles, FontOptions, MissingText, StandardFamily } from './fonts.js';
export type { HarfBuzz, ShaperSource } from './shape.js';
export type { Hyphenation, HyphenationPatterns } from './hyphenate.js';
export type { FontSource } from './embedded.js';
export { fontCovers } from './embedded.js';
export { PdfFontError } from './sfnt.js';
/** The loader used when `loadImage` is not given: data: URLs, and http(s) URLs (relative ones against `baseUrl`). */
export { defaultLoader as defaultImageLoader } from './image.js';
export type { ImageBytes, ImageOptions, RasterizedImage } from './image.js';
export type { PageCorners, PageSize, PageText, PdfOptions, UnreadableText } from './write.js';
