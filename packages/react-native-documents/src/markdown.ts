import { normalize, type Doc } from '../../rich-text-convert/src/ast';
import { writeHtml } from '../../rich-text-convert/src/formats/html';
import { readMarkdown, writeMarkdown } from '../../rich-text-convert/src/formats/markdown';
import { Report } from '../../rich-text-convert/src/report';
import { cleanDoc, toEditorHtml } from './output';
import { pause } from './pause';
import { fileName, forPeople, prepare } from './prepare';
import { TextEncoder } from './shims';
import { reading, type DocumentFile, type ExportOptions, type ImportedDocument } from './types';

/** What Markdown has no place for. */
function warnLooks(doc: Doc, report: Report): void {
  let style = false;
  let align = false;
  let size = false;
  let comments = false;
  const visit = (node: object) => {
    const { type, ...rest } = node as { type?: string; style?: object; align?: string; width?: unknown; comments?: unknown[] };
    if (type === 'text' && rest.style) style = true;
    if (type === 'text' && rest.comments?.length) comments = true;
    if (rest.align) align = true;
    if (type === 'image' && rest.width) size = true;
    for (const value of Object.values(rest)) for (const child of Array.isArray(value) ? value : []) if (child && typeof child === 'object') visit(child);
  };
  visit(doc);
  if (comments) report.warn('Comments are not in the Markdown file');
  if (style) report.warn('Text colors, sizes and fonts were not kept');
  if (align) report.warn('Alignment was not kept');
  if (size) report.warn('Image sizes were not kept');
}

/** The editor's HTML as Markdown text. */
export function toMarkdown(html: string): { markdown: string; title: string; warnings: string[] } {
  const { doc, title, warnings } = prepare(html, 'markdown');
  const report = new Report();
  warnLooks(doc, report);
  const markdown = writeMarkdown(doc, report);
  return { markdown, title, warnings: forPeople([...warnings, ...report.warnings]) };
}

/** A Markdown (.md) file from the editor's HTML. */
export async function exportMarkdown(html: string, options: ExportOptions = {}): Promise<DocumentFile> {
  await pause();
  const { markdown, title, warnings } = toMarkdown(html);
  return { name: fileName(options.fileName, title, 'md'), mimeType: 'text/markdown', data: new TextEncoder().encode(markdown), warnings };
}

/** Markdown text as HTML for the editor. */
export function importMarkdown(markdown: string): ImportedDocument {
  const report = new Report();
  const html = reading(() => toEditorHtml(writeHtml(cleanDoc(normalize(readMarkdown(markdown.replace(/^\ufeff/, ''), report))))));
  return { format: 'markdown', html, warnings: forPeople(report.warnings), comments: [] };
}
