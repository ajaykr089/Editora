import { convert, read, type Doc } from '@editora/rich-text-convert';
import { readDocx, writeDocx, type PageLayout, type ReadOptions } from '@editora/docx';
import { summarizeWarnings as summarizeWord } from '@editora/docx/ui';
import { writePdf, type UnreadableText } from '@editora/pdf';
import { summarizeWarnings as summarizePdf } from '@editora/pdf/ui';
import type { CommentThread } from '../../comments/src/types';
import { sanitizeHtml } from '../../shared/sanitizeHtml';
import { getApiHeaders, getApiUrl, getDocumentManagerConfig, type DocumentManagerConfig } from './constants';
import { prepareForExport, type PreparedDocument } from './prepare';

const WORD_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface MadeFile {
  blob: Blob;
  warnings: string[];
  /** A server was asked and failed, so the file was made here. */
  serverFailed?: boolean;
  /** Text the PDF cannot show. */
  unreadable?: UnreadableText;
}

export interface MakeOptions {
  config?: DocumentManagerConfig;
  /** The element the document is in. */
  editor?: HTMLElement;
  comments?: CommentThread[];
}

function languageOf(editor?: HTMLElement): string | undefined {
  return editor?.closest('[lang]')?.getAttribute('lang') || document.documentElement.lang || undefined;
}

async function optionsFor<T extends object>(source: T | ((editor: HTMLElement) => T | Promise<T>) | undefined, editor?: HTMLElement): Promise<Partial<T>> {
  return (typeof source === 'function' ? await source(editor ?? document.body) : source) ?? {};
}

function parse(prepared: PreparedDocument): Doc {
  return read(prepared.html, 'html');
}

/** The server's answer, or an error that says what went wrong. */
async function askServer(url: string, html: string, filename: string, config: DocumentManagerConfig): Promise<Blob> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: WORD_TYPE, ...getApiHeaders(config) },
    body: JSON.stringify({ htmlContent: html, filename }),
  });
  if (!response.ok) throw new Error(`The server answered ${response.status} ${response.statusText}`.trim());
  const blob = await response.blob();
  if (!blob.size) throw new Error('The server sent an empty file');
  return blob;
}

/** Make a Word file, on the configured server or in the browser. */
export async function makeWord(prepared: PreparedDocument, filename: string, { config = getDocumentManagerConfig(), editor, comments }: MakeOptions = {}): Promise<MadeFile> {
  const url = getApiUrl('exportWord', config);
  const inBrowser = config.useClientSideFallback !== false;
  let serverFailed = false;
  if (url) {
    try {
      return { blob: await askServer(url, prepared.html, filename, config), warnings: prepared.warnings };
    } catch (error) {
      if (!inBrowser) throw new Error(`The Word file could not be made via API: ${error instanceof Error ? error.message : error}`);
      console.warn('[document-manager] the server could not make the Word file; making it in the browser', error);
      serverFailed = true;
    }
  } else if (!inBrowser) {
    throw new Error('The Word file cannot be made: no API is configured, and making it in the browser is turned off.');
  }
  const options = await optionsFor(config.word, editor);
  const { data, warnings } = await writeDocx(parse(prepared), { page: 'a4', title: prepared.title || undefined, lang: languageOf(editor), comments, ...options });
  return { blob: new Blob([data as Uint8Array<ArrayBuffer>], { type: WORD_TYPE }), warnings: [...prepared.warnings, ...warnings], serverFailed };
}

/** Make a PDF with real text, headings and links. */
export async function makePdf(prepared: PreparedDocument, { config = getDocumentManagerConfig(), editor }: MakeOptions = {}): Promise<MadeFile> {
  const options = await optionsFor(config.pdf, editor);
  const { data, warnings, unreadable } = await writePdf(parse(prepared), {
    page: 'a4',
    title: prepared.title || undefined,
    lang: languageOf(editor),
    baseUrl: document.baseURI,
    ...options,
  });
  return { blob: new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), warnings: [...prepared.warnings, ...warnings], unreadable };
}

/** Hand a file to the browser as a download. */
export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Not at once: Safari and Firefox start the download after the click has returned.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface ReadWordFile {
  html: string;
  layout: PageLayout;
  comments: CommentThread[];
  warnings: string[];
}

function fileBytes(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('The file could not be read.'));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Read a Word file into HTML that is safe to put in the editor. `taken` are ids of comments the document has already:
 * every Word file numbers its comments from 0, so a second import would otherwise replace the first one's.
 */
export async function importFromWord(file: File, options?: ReadOptions, taken: ReadonlySet<string> = new Set()): Promise<ReadWordFile> {
  const { doc, layout, comments, warnings } = await readDocx(await fileBytes(file), options);
  let html = convert<string>(doc, { from: 'ast', to: 'html' }).output;
  let threads = comments as CommentThread[];
  if (threads.some((thread) => taken.has(thread.id))) {
    const suffix = `-${Date.now().toString(36)}`;
    threads = threads.map((thread) => ({ ...thread, id: thread.id + suffix, ...(thread.anchorId ? { anchorId: thread.anchorId + suffix } : {}) }));
    const holder = new DOMParser().parseFromString(html, 'text/html');
    holder.querySelectorAll('[data-comment-id]').forEach((mark) => {
      mark.setAttribute('data-comment-id', mark.getAttribute('data-comment-id') + suffix);
      if (mark.id) mark.id += suffix;
    });
    html = holder.body.innerHTML;
  }
  return { html: sanitizeHtml(html).trim() || '<p><br></p>', layout, comments: threads, warnings };
}

// Losses of looks that this plugin finds, next to the ones the file writers report.
const LOOKS = /^(?:Paragraph indents were|Line spacing was) not kept$/;

// The file writers' warnings also tell a developer which option helps: no use to the person reading the card.
const forPeople = (warning: string) => warning.replace(/;\s*pass .*$|\s*\(pass [^)]*\)/, '');

/** Warnings for people: real losses in a list, and what is only about looks in a line below it. */
export function summarize(warnings: string[], format: 'word' | 'pdf'): { items: string[]; notes: string[] } {
  const { items, notes } = (format === 'word' ? summarizeWord : summarizePdf)(warnings.filter((warning) => !LOOKS.test(warning)).map(forPeople));
  return { items: items ?? [], notes: [...(notes ?? []), ...warnings.filter((warning) => LOOKS.test(warning)).map((warning) => `${warning}.`)] };
}

// The standard PDF fonts hold Western letters only, so these are what is usually missing.
const SCRIPTS = [
  'Arabic', 'Hebrew', 'Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Thai', 'Lao', 'Khmer',
  'Myanmar', 'Cyrillic', 'Greek', 'Armenian', 'Georgian', 'Ethiopic', 'Hangul', 'Hiragana', 'Katakana', 'Han',
].map((name) => [name === 'Han' ? 'Chinese characters' : name, new RegExp(`\\p{Script=${name}}`, 'u')] as const);

/** The scripts of the text a PDF cannot show, and single characters that belong to none of them, such as symbols. */
export function describeUnreadable({ missing, unshaped, reversed }: UnreadableText): string {
  const names = new Set([...unshaped, ...reversed]);
  const others: string[] = [];
  for (const character of missing) {
    const script = SCRIPTS.find(([, pattern]) => pattern.test(character));
    if (script) names.add(script[0]);
    // Marks and joiners cannot be read on their own.
    else if (!/^[\p{M}\p{C}\p{Z}]+$/u.test(character)) others.push(character);
  }
  const shown = others.slice(0, 12).join(' ') + (others.length > 12 ? ' …' : '');
  return [...names, shown].filter(Boolean).join(', ') || missing.map((character) => `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}`).slice(0, 12).join(' ');
}

/** Make a Word file from HTML and download it. */
export async function exportToWord(html: string, filename = 'document.docx', options: MakeOptions = {}): Promise<MadeFile> {
  const made = await makeWord(prepareForExport(html, 'word'), filename, options);
  download(made.blob, filename);
  return made;
}

export { prepareForExport, sanitizeHtml };
