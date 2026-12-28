import { normalize, type Block, type Doc, type Inline } from './ast';
import { readEditorJs, writeEditorJs, type EditorJsData, type EditorJsWriteOptions } from './formats/editorjs';
import { readHtml, writeHtml } from './formats/html';
import { readLexical, writeLexical, type LexicalState, type LexicalWriteOptions } from './formats/lexical';
import { readMarkdown, writeMarkdown } from './formats/markdown';
import { readPortableText, writePortableText, type PTBlock } from './formats/portable-text';
import { readProseMirror, writeProseMirror, type PMNode, type TiptapWriteOptions } from './formats/prosemirror';
import { readSlate, writeSlate, type SlateNode } from './formats/slate';
import { Report } from './report';

export type Format = 'html' | 'markdown' | 'tiptap' | 'prosemirror' | 'lexical' | 'slate' | 'plate' | 'portable-text' | 'editorjs' | 'ast';

export const FORMATS: Format[] = ['html', 'markdown', 'tiptap', 'prosemirror', 'lexical', 'slate', 'plate', 'portable-text', 'editorjs', 'ast'];

/** Formats that are text; the rest are JSON values. */
const TEXT_FORMATS = new Set<Format>(['html', 'markdown']);

export interface WriteOptions {
  /** Lexical: write image nodes / horizontal rules. */
  lexical?: LexicalWriteOptions;
  /** Editor.js: the list block format. */
  editorjs?: EditorJsWriteOptions;
  /** Tiptap: write text colours, sizes and fonts. */
  tiptap?: TiptapWriteOptions;
}

export interface ConvertOptions extends WriteOptions {
  /** The input format. Detected from the input when left out. */
  from?: Format;
  to: Format;
}

export interface ConvertResult<T = unknown> {
  output: T;
  /** Everything that could not be carried over, or was changed to fit the target. */
  warnings: string[];
}

const PLATE_TYPES = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'lic', 'blockquote', 'code_block', 'hr', 'img', 'td', 'th', 'tr']);
const SNAKE_PM = /"type":"(bullet_list|ordered_list|list_item|code_block|horizontal_rule|hard_break)"/;

/** Guess the format of a value: a string is HTML or Markdown, JSON is recognised by its shape. */
export function detectFormat(input: unknown): Format {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (/^[[{]/.test(trimmed)) {
      try {
        return detectFormat(JSON.parse(trimmed));
      } catch {
        // Not JSON: fall through to text.
      }
    }
    return /^<[a-z!]/i.test(trimmed) ? 'html' : 'markdown';
  }
  if (Array.isArray(input)) {
    const first = input.find((node) => node && typeof node === 'object');
    if (!first) return 'slate';
    if (typeof first._type === 'string') return 'portable-text';
    return input.some((node) => node && PLATE_TYPES.has(node.type)) ? 'plate' : 'slate';
  }
  if (input && typeof input === 'object') {
    const value = input as Record<string, unknown>;
    if (value.root && typeof value.root === 'object') return 'lexical';
    if (Array.isArray(value.blocks)) return 'editorjs';
    if (value.type === 'doc' && Array.isArray(value.children)) return 'ast';
    if (value.type === 'doc') return SNAKE_PM.test(JSON.stringify(value)) ? 'prosemirror' : 'tiptap';
  }
  throw new Error('Could not detect the input format; pass `from`.');
}

/** Read any supported format into the shared document tree. */
export function read(input: unknown, from: Format = detectFormat(input), report = new Report()): Doc {
  if (!FORMATS.includes(from)) throw new Error(`Unknown format "${from}". Use one of: ${FORMATS.join(', ')}.`);
  const value = !TEXT_FORMATS.has(from) && typeof input === 'string' ? JSON.parse(input) : input;
  if (TEXT_FORMATS.has(from) && typeof value !== 'string') throw new Error(`Expected a string of ${from}.`);
  switch (from) {
    case 'html':
      return normalize(readHtml(value as string, report));
    case 'markdown':
      return normalize(readMarkdown(value as string, report));
    case 'tiptap':
    case 'prosemirror':
      return normalize(readProseMirror(value as PMNode, report));
    case 'lexical':
      return normalize(readLexical(value as LexicalState, report));
    case 'slate':
    case 'plate':
      return normalize(readSlate(value as SlateNode[], report));
    case 'portable-text':
      return normalize(readPortableText(value as PTBlock[], report));
    case 'editorjs':
      return normalize(readEditorJs(value as EditorJsData, report));
    case 'ast':
      if ((value as Doc)?.type !== 'doc') throw new Error('Expected a document tree with type "doc".');
      return normalize(value as Doc);
  }
}

/** Say once what a format has no place for: text colours, sizes and fonts, and paragraph alignment. */
function warnFormatting(doc: Doc, to: Format, options: WriteOptions, report: Report): void {
  if (to === 'html' || to === 'ast') return;
  const seen = { comment: false, style: false, align: false, image: false, link: false, layout: false, numbering: false, formula: false };
  const inlines = (nodes: Inline[]) => {
    for (const node of nodes) {
      if (node.type === 'text' && node.comments?.length) seen.comment = true;
      if (node.type === 'text' && node.style && !(to === 'tiptap' && !node.style.color && !node.style.size && !node.style.font && node.marks?.includes('highlight'))) seen.style = true;
      if (node.type === 'text' && node.formula && /<(?:mfrac|msqrt|mroot|mtable)\b/.test(node.formula.mathml)) seen.formula = true;
      if (node.type === 'image') image(node);
    }
  };
  const image = (node: { width?: unknown; height?: unknown; link?: unknown }) => {
    if (node.link) seen.link = true;
    if (node.width || node.height) seen.image = true;
  };
  const visit = (blocks: Block[]) => {
    for (const block of blocks) {
      if ('align' in block && block.align) seen.align = true;
      if ('indent' in block || 'firstLine' in block || 'lineHeight' in block) seen.layout = true;
      if (block.type === 'list' && block.numbering) seen.numbering = true;
      if (block.type === 'paragraph' || block.type === 'heading') inlines(block.children);
      else if (block.type === 'image') image(block);
      else if (block.type === 'blockquote') visit(block.children);
      else if (block.type === 'list') block.items.forEach((item) => visit(item.children));
      else if (block.type === 'table') block.rows.forEach((row) => row.cells.forEach((cell) => visit(cell.children)));
    }
  };
  visit(doc.children);
  if (seen.comment) report.warn('The marks that show which text a comment is about were not kept');
  if (seen.formula) report.warn('Fractions, roots and matrices in formulas were written on one line');
  if (seen.layout) report.warn('Indents and line heights were not kept');
  if (seen.numbering) report.warn('Lists with letters or roman numerals were numbered');
  if (seen.link) report.warn('Links on images were not kept');
  if (to === 'lexical' || to === 'slate' || to === 'plate') return;
  if (seen.style && !(to === 'tiptap' && options.tiptap?.textStyle)) report.warn(`Text colours, sizes and fonts were not kept${to === 'tiptap' ? ' (pass tiptap: { textStyle: true } if your editor has the TextStyle extensions)' : ''}`);
  if (to === 'tiptap' || to === 'prosemirror') return;
  if (seen.align) report.warn('Alignment was not kept');
  if (seen.image) report.warn('Image sizes were not kept');
}

/** Write the shared document tree to any supported format. */
export function write(doc: Doc, to: Format, options: WriteOptions = {}, report = new Report()): unknown {
  warnFormatting(doc, to, options, report);
  switch (to) {
    case 'html':
      return writeHtml(doc);
    case 'markdown':
      return writeMarkdown(doc, report);
    case 'tiptap':
    case 'prosemirror':
      return writeProseMirror(doc, report, to, options.tiptap);
    case 'lexical':
      return writeLexical(doc, report, options.lexical);
    case 'slate':
    case 'plate':
      return writeSlate(doc, report, to);
    case 'portable-text':
      return writePortableText(doc, report);
    case 'editorjs':
      return writeEditorJs(doc, report, options.editorjs);
    case 'ast':
      return doc;
    default:
      throw new Error(`Unknown format "${String(to)}". Use one of: ${FORMATS.join(', ')}.`);
  }
}

/**
 * Convert rich text from one format to another.
 *
 *   const { output, warnings } = convert(tiptapJson, { to: 'lexical' });
 */
export function convert<T = unknown>(input: unknown, options: ConvertOptions): ConvertResult<T> {
  const report = new Report();
  const doc = read(input, options.from ?? detectFormat(input), report);
  const output = write(doc, options.to, options, report) as T;
  return { output, warnings: report.warnings };
}

export { Report } from './report';
export { normalize } from './ast';
export type { Align, Block, BlockLayout, CommentRef, Doc, Formula, Inline, ListNumbering, Mark, TextStyle } from './ast';
export type { EditorJsData, EditorJsWriteOptions } from './formats/editorjs';
export type { LexicalState, LexicalWriteOptions } from './formats/lexical';
export type { PTBlock } from './formats/portable-text';
export type { PMNode, TiptapWriteOptions } from './formats/prosemirror';
export type { SlateNode } from './formats/slate';
