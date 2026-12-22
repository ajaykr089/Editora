import type { Doc } from './ast.js';
import { readDocxDoc, type ReadOptions } from './read.js';
import type { CommentThread } from './comments.js';
import type { PageLayout } from './layout.js';
import { Report } from './report.js';
import { writeDocxDoc, type WriteOptions } from './write.js';

export interface DocxReadResult {
  /** The document tree; give it to @editora/rich-text-convert (`from: 'ast'`) for any other format. */
  doc: Doc;
  /** Page size, margins, header and footer: `writeDocx(doc, { ...layout })` writes them again. */
  layout: PageLayout;
  /** Comment threads, in the shape `@editora/comments` takes. The text they are about is marked in `doc`. */
  comments: CommentThread[];
  /** What could not be carried over. */
  warnings: string[];
}

export interface DocxWriteResult {
  /** The .docx file. */
  data: Uint8Array;
  warnings: string[];
}

/**
 * Read a .docx file.
 *
 *   const { doc, warnings } = await readDocx(await file.arrayBuffer());
 *   const html = convert(doc, { from: 'ast', to: 'html' }).output;
 */
export async function readDocx(data: Uint8Array | ArrayBuffer, options: ReadOptions = {}): Promise<DocxReadResult> {
  const report = new Report();
  const { doc, layout, comments } = await readDocxDoc(data, report, options);
  return { doc, layout, comments, warnings: report.warnings };
}

/**
 * Write a .docx file from a document tree.
 *
 *   const doc = read(editor.getJSON(), 'tiptap');   // from @editora/rich-text-convert
 *   const { data } = await writeDocx(doc, { title: 'Report' });
 */
export async function writeDocx(doc: Doc, options: WriteOptions = {}): Promise<DocxWriteResult> {
  const report = new Report();
  const data = await writeDocxDoc(doc, report, options);
  return { data, warnings: report.warnings };
}

export { DocxError } from './zip.js';
export type { Align, Block, CommentRef, Doc, Inline, Mark, TextStyle } from './ast.js';
export type { DocxImage, ReadOptions } from './read.js';
export type { ImageBytes, RasterizedImage } from './media.js';
export type { CommentAuthor, CommentReply, CommentThread, CommentThreadInput } from './comments.js';
export type { PageCorners, PageLayout } from './layout.js';
export type { PageSize, WriteOptions } from './write.js';
