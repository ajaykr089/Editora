import type { Doc } from './ast.js';
import { Report } from './report.js';
import { writePdfDoc, type PdfOptions } from './write.js';

export interface PdfWriteResult {
  /** The PDF file. */
  data: Uint8Array;
  /** Number of pages. */
  pageCount: number;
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
  const { data, pageCount } = await writePdfDoc(doc, report, options);
  return { data, pageCount, warnings: report.warnings };
}

export type { Block, Doc, Inline, Mark } from './ast.js';
export type { FontFamilyFiles, FontOptions, StandardFamily } from './fonts.js';
export type { FontSource } from './embedded.js';
export { PdfFontError } from './sfnt.js';
export type { ImageBytes, ImageOptions, RasterizedImage } from './image.js';
export type { PageSize, PdfOptions } from './write.js';
