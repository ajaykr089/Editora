import type { Doc } from './ast.js';
import { Report } from './report.js';
import { writePdfDoc, type PdfOptions } from './write.js';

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
  const { data, pageCount, pdfua } = await writePdfDoc(doc, report, options);
  return { data, pageCount, pdfua, warnings: report.warnings };
}

export type { Block, Doc, Inline, Mark } from './ast.js';
export type { FontFamilyFiles, FontOptions, StandardFamily } from './fonts.js';
export type { FontSource } from './embedded.js';
export { PdfFontError } from './sfnt.js';
/** The loader used when `loadImage` is not given: data: URLs, and http(s) URLs (relative ones against `baseUrl`). */
export { defaultLoader as defaultImageLoader } from './image.js';
export type { ImageBytes, ImageOptions, RasterizedImage } from './image.js';
export type { PageCorners, PageSize, PageText, PdfOptions } from './write.js';
