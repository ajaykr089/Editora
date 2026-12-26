import { normalize } from '../../rich-text-convert/src/ast';
import { readBlocks, writeHtml } from '../../rich-text-convert/src/formats/html';
import { Report } from '../../rich-text-convert/src/report';
import { asBytes } from './bytes';
import { parseHtml } from './html';
import { exportMarkdown, importMarkdown } from './markdown';
import { cleanDoc, toEditorHtml } from './output';
import { pause } from './pause';
import { exportPdf } from './pdf';
import { forPeople } from './prepare';
import { TextDecoder } from './shims';
import { DocumentError, MAX_SIZE, NOT_READABLE, reading, tooLarge, type Bytes, type DocumentFile, type ExportOptions, type ImportedDocument, type ImportFormat, type ImportOptions, type PdfExportOptions, type PdfFile, type WordExportOptions } from './types';
import { exportWord, importWord } from './word';

export type ExportFormat = 'word' | 'pdf' | 'markdown';

/** A file from the editor's HTML, in the format a person picked. */
export function exportDocument(html: string, format: 'pdf', options?: PdfExportOptions): Promise<PdfFile>;
export function exportDocument(html: string, format: 'word', options?: WordExportOptions): Promise<DocumentFile>;
export function exportDocument(html: string, format: 'markdown', options?: ExportOptions): Promise<DocumentFile>;
export function exportDocument(html: string, format: ExportFormat, options?: WordExportOptions & PdfExportOptions): Promise<DocumentFile>;
export function exportDocument(html: string, format: ExportFormat, options: object = {}): Promise<DocumentFile> {
  if (format === 'word') return exportWord(html, options);
  if (format === 'pdf') return exportPdf(html, options);
  if (format === 'markdown') return exportMarkdown(html, options);
  return Promise.reject(new TypeError(`Unknown format "${String(format)}". Use word, pdf or markdown.`));
}

/** A file to read: its bytes, or its text. The name and type help to tell what it is. */
export interface FileToImport {
  data: Bytes | string;
  name?: string;
  mimeType?: string | null;
}

const starts = (bytes: Uint8Array, ...values: number[]) => values.every((value, index) => bytes[index] === value);

function decode(bytes: Uint8Array): string {
  const little = starts(bytes, 0xff, 0xfe);
  if (little || starts(bytes, 0xfe, 0xff)) {
    // UTF-16, as older Windows programs save text.
    const units: string[] = [];
    for (let at = 2; at + 1 < bytes.length; at += 2) units.push(String.fromCharCode(little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]));
    return units.join('');
  }
  if (bytes.subarray(0, 4096).includes(0)) throw new DocumentError(NOT_READABLE, 'unsupported');
  const text = new TextDecoder().decode(bytes);
  // Not UTF-8 anywhere: text saved by an older Windows program.
  return text.includes('\ufffd') && !/[^\u0000-\u007f\ufffd]/.test(text) ? fromWindows(bytes) : text;
}

/** What Windows-1252 has where Latin-1 has control characters. */
const WINDOWS = '\u20ac\ufffd\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\ufffd\u017d\ufffd\ufffd\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\ufffd\u017e\u0178';

function fromWindows(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += 4000) {
    parts.push(Array.from(bytes.subarray(start, start + 4000), (byte) => (byte >= 0x80 && byte < 0xa0 ? WINDOWS[byte - 0x80] : String.fromCharCode(byte))).join(''));
  }
  return parts.join('');
}

function textFormat(text: string, name: string, mimeType: string): Exclude<ImportFormat, 'word'> {
  if (/\.(md|markdown|mdown|mkd)$/i.test(name) || /markdown/i.test(mimeType)) return 'markdown';
  if (/\.x?html?$/i.test(name) || /html/i.test(mimeType)) return 'html';
  // Many phones call a Markdown file plain text, but only its name says that it is not.
  if (/\.(txt|text)$/i.test(name)) return 'text';
  return /^\s*(<!doctype html|<html[\s>]|<(p|h[1-6]|div|ul|ol|table|blockquote)[\s>])/i.test(text) ? 'html' : 'text';
}

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function importText(text: string): ImportedDocument {
  const paragraphs = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map((part) => part.replace(/^\n+|\n+$/g, '')).filter((part) => part.trim());
  return { format: 'text', html: paragraphs.map((part) => `<p>${escape(part).replace(/\n/g, '<br>')}</p>`).join('') || '<p><br></p>', warnings: [], comments: [] };
}

function importHtml(text: string): ImportedDocument {
  const report = new Report();
  const html = reading(() => toEditorHtml(writeHtml(cleanDoc(normalize({ type: 'doc', children: readBlocks(parseHtml(text).children, report) })))));
  return { format: 'html', html, warnings: forPeople(report.warnings), comments: [] };
}

/** Reads a Word, Markdown, HTML or text file into HTML for the editor. Throws a `DocumentError` for any other. */
export async function importDocument(file: FileToImport, options: ImportOptions = {}): Promise<ImportedDocument> {
  const { format, ...word } = options;
  const name = file.name ?? '';
  let text: string;
  if (typeof file.data === 'string') text = file.data;
  else {
    const bytes = asBytes(file.data);
    // By its name a Word file, whatever is in it: an empty or damaged one must not become an empty document.
    const zip = starts(bytes, 0x50, 0x4b) || /\.do[ct][xm]$/i.test(name) || /wordprocessingml/i.test(file.mimeType ?? '');
    // Old and password-protected Word files: the reader says which.
    if (format === 'word' || (!format && (zip || starts(bytes, 0xd0, 0xcf, 0x11, 0xe0)))) return importWord(bytes, word);
    if (!format && starts(bytes, 0x25, 0x50, 0x44, 0x46)) throw new DocumentError('PDF files cannot be imported. Choose a Word, Markdown, HTML or text file.', 'unsupported');
    const limit = options.maxSize ?? MAX_SIZE;
    if (bytes.length > limit) throw tooLarge(limit);
    if (!format && starts(bytes, 0x7b, 0x5c, 0x72, 0x74, 0x66)) throw new DocumentError('RTF files cannot be imported. Save it as a Word (.docx) file first.', 'unsupported');
    text = decode(bytes);
  }
  if (format === 'word') throw new TypeError('A Word file is read from its bytes, not from text.');
  await pause();
  const kind = format ?? textFormat(text, name, file.mimeType ?? '');
  return kind === 'markdown' ? importMarkdown(text) : kind === 'html' ? importHtml(text) : importText(text);
}

export { exportWord, importWord } from './word';
export { exportPdf } from './pdf';
export { exportMarkdown, importMarkdown, toMarkdown } from './markdown';
export { fromBase64, toBase64 } from './bytes';
export { DocumentError } from './types';
export type {
  Bytes, CommentReply, CommentThread, CommentThreadInput, ConvertedImage, DocumentErrorCode, DocumentFile, ExportOptions, FontFamily, FontFile, ImageOptions,
  ImportedDocument, ImportedImage, ImportFormat, ImportOptions, PageCorners, PageLayout, PageOptions, PdfExportOptions, PdfFile, PdfFonts, WordExportOptions, WordImportOptions,
} from './types';
