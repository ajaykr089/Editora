import type { ContentLabels } from '@editora/react-native-viewer';
import type { PreviewErrorCode } from './types';

/** Everything the preview says itself. */
export interface PreviewLabels {
  close: string;
  share: string;
  search: string;
  /** In the empty search field. */
  searchHint: string;
  matchCase: string;
  previous: string;
  next: string;
  /** What a search found: `2 / 7`. */
  matches: (current: number, total: number) => string;
  noMatches: string;
  contents: string;
  page: (page: number, pages: number) => string;
  goToPage: string;
  go: string;
  loading: string;
  /** Asks for the password of a PDF file. */
  password: string;
  wrongPassword: string;
  open: string;
  retry: string;
  errors: Record<PreviewErrorCode, string>;
  /** The rest of a very long text. */
  cut: string;
  /** Of a very wide table. */
  cutColumns: (shown: number, all: number) => string;
  size: (bytes: number) => string;
  /** For Word, Markdown and HTML files. */
  content?: Partial<ContentLabels>;
}
export const LABELS: PreviewLabels = {
  close: 'Close',
  share: 'Share',
  search: 'Search',
  searchHint: 'Search in document',
  matchCase: 'Match case',
  previous: 'Previous',
  next: 'Next',
  matches: (current, total) => `${current} of ${total}`,
  noMatches: 'Not found',
  contents: 'Contents',
  page: (page, pages) => `Page ${page} of ${pages}`,
  goToPage: 'Go to page',
  go: 'Go',
  loading: 'Loading',
  password: 'This file has a password',
  wrongPassword: 'That is not the password. Try again.',
  open: 'Open',
  retry: 'Try again',
  errors: {
    network: 'The file could not be loaded. Check the connection and try again.',
    http: 'The server could not send this file.',
    'too-large': 'This file is too large to show here.',
    unsupported: 'There is no preview for this kind of file.',
    protected: 'This file has a password and cannot be shown here.',
    damaged: 'This file is damaged and cannot be shown.',
    outdated: 'PDF files need a newer version of Android System WebView.',
  },
  cut: 'Only the first part of this file is shown.',
  cutColumns: (shown, all) => `The first ${shown} of ${all} columns are shown.`,
  size: (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`),
};
