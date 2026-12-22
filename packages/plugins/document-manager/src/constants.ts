import type { PageLayout, ReadOptions, WriteOptions } from '@editora/docx';
import type { PdfOptions } from '@editora/pdf';
import type { CommentThread } from '../../comments/src/types';
import { PartialApiConfig, getGlobalApiConfig, getGlobalApiHeaders, buildApiUrl } from '../../src/shared-config';

/** What a Word file held, for `onImport`. */
export interface ImportedWordFile {
  file: File;
  /** The HTML that is now in the editor. */
  html: string;
  /** Page size, margins, header and footer. They have no place in the editor: give them back in `word` to write them again. */
  layout: PageLayout;
  comments: CommentThread[];
  /** What could not be kept, in plain sentences. */
  warnings: string[];
  editor: HTMLElement;
}

/** A finished file, for `onExport`. */
export interface ExportedFile {
  format: 'word' | 'pdf';
  filename: string;
  /** What could not be kept, in plain sentences. */
  warnings: string[];
  editor: HTMLElement;
}

/** The words on the message cards. `{name}` is the file's name, `{count}` a number, `{list}` a list. */
export interface DocumentManagerLabels {
  reading: string;
  making: string;
  imported: string;
  saved: string;
  importFailed: string;
  exportFailed: string;
  loadFailed: string;
  readOnly: string;
  editorGone: string;
  noEditor: string;
  allKept: string;
  onlyLooks: string;
  lostOne: string;
  lostMany: string;
  replaced: string;
  undo: string;
  undone: string;
  dismiss: string;
  serverFailed: string;
  unreadableTitle: string;
  unreadableText: string;
  unreadableHelp: string;
  print: string;
  downloadAnyway: string;
}

export const DEFAULT_LABELS: DocumentManagerLabels = {
  reading: 'Reading {name}…',
  making: 'Making {name}…',
  imported: 'Imported {name}',
  saved: 'Saved {name}',
  importFailed: 'Could not import {name}',
  exportFailed: 'Could not make {name}',
  loadFailed: 'Part of the editor could not be loaded. Check your connection and try again.',
  readOnly: 'This document is read-only now, so nothing was changed.',
  editorGone: 'The editor was closed before the file was read.',
  noEditor: 'Click in the editor first, then try again.',
  allKept: 'Everything came through.',
  onlyLooks: 'All of the content came through.',
  lostOne: '1 thing could not be kept:',
  lostMany: '{count} things could not be kept:',
  replaced: 'It replaced the document that was here.',
  undo: 'Undo import',
  undone: 'The document from before the import is back.',
  dismiss: 'Dismiss',
  serverFailed: 'The server could not make the file, so it was made in this browser.',
  unreadableTitle: 'Some text cannot be read in {name}',
  unreadableText: 'The PDF has no font for some of the characters, or cannot join the letters of their script: {list}.',
  unreadableHelp: 'Your browser can write them: choose Print, then “Save as PDF”.',
  print: 'Print…',
  downloadAnyway: 'Download anyway',
};

type OrMade<T> = T | ((editor: HTMLElement) => T | Promise<T>);

/**
 * Document Manager Plugin Configuration
 *
 * Files are read and made in the browser. Only Word export can be handed to a server of yours, with `apiUrl`.
 * Give the options to `DocumentManagerPlugin(options)` for one editor, or to `setDocumentManagerConfig()` for all.
 */
export interface DocumentManagerConfig extends PartialApiConfig {
  /** API endpoints relative to the base URL */
  apiEndpoints: {
    exportWord: string;
  };
  /**
   * Make the Word file in the browser when the server fails (the person is told), or when there is none.
   * @default true
   */
  useClientSideFallback?: boolean;
  /** Name of the downloaded file, without its extension. Default: the document's first heading, or "document". */
  fileName?: string | ((editor: HTMLElement) => string);
  /** Options of `writeDocx` (@editora/docx): page size, margins, header, footer, title… Default page: A4. */
  word?: OrMade<WriteOptions>;
  /** Options of `writePdf` (@editora/pdf): the same, and `fonts` for scripts the standard fonts lack. Default page: A4. */
  pdf?: OrMade<PdfOptions>;
  /** Options of `readDocx` (@editora/docx): where images go, tracked changes, charts… */
  wordImport?: ReadOptions;
  /** Called when a Word file is in the editor. */
  onImport?: (result: ImportedWordFile) => void;
  /** Called when a file has been handed to the browser as a download. */
  onExport?: (result: ExportedFile) => void;
  labels?: Partial<DocumentManagerLabels>;
}

export const DEFAULT_CONFIG: DocumentManagerConfig = {
  apiEndpoints: {
    exportWord: '/documents/export-word'
  },
  headers: {},
  useClientSideFallback: true
};

let globalConfig: DocumentManagerConfig = { ...DEFAULT_CONFIG };

/**
 * Set the options of every editor's document manager. An editor's own options come first.
 *
 * @example
 * ```typescript
 * import { setDocumentManagerConfig } from '@editora/document-manager';
 *
 * setDocumentManagerConfig({
 *   word: { page: 'letter', footer: 'Page {page} of {pages}' },
 *   pdf: { page: 'letter', pageNumbers: true },
 * });
 * ```
 */
export function setDocumentManagerConfig(config: Partial<DocumentManagerConfig>): void {
  globalConfig = { ...globalConfig, ...config };
}

/** The options every editor's document manager starts from. */
export function getDocumentManagerConfig(): DocumentManagerConfig {
  return { ...globalConfig };
}

/**
 * Get the full API URL for a specific endpoint
 * @returns Full URL for the endpoint, or an empty string when no API is configured
 */
export function getApiUrl(endpoint: keyof DocumentManagerConfig['apiEndpoints'], config: DocumentManagerConfig = globalConfig): string {
  // `??`, not `||`: an empty apiUrl set on the plugin means "no API" and must not fall back to the global one.
  const apiUrl = config.apiUrl ?? getGlobalApiConfig().apiUrl;
  return buildApiUrl(apiUrl, config.apiEndpoints[endpoint]);
}

/** Headers for API requests: the global ones, and the plugin's own over them. */
export function getApiHeaders(config: DocumentManagerConfig = globalConfig): Record<string, string> {
  return { ...getGlobalApiHeaders(), ...(config.headers || {}) };
}
