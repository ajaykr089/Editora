/** The messages between the native side and the PDF page inside the WebView. Both sides import this file. */
export interface OutlineItem {
  title: string;
  /** 0 for a chapter, 1 for a section in it, and so on. */
  level: number;
  /** The page it starts on, from 1. Missing when the document does not say. */
  page?: number;
}
/** `width`: a page is as wide as the view. `page`: a whole page is in view. */
export type Fit = 'width' | 'page';
export interface Look {
  /** Behind the pages. */
  background: string;
  /** Light text on dark pages. */
  isDark: boolean;
  /** How much the largest zoom enlarges a page that is as wide as the view. */
  maxZoom: number;
  /** Room at the top and the bottom, for bars that lie over the document. */
  insets: { top: number; bottom: number };
}
export interface PdfDetails {
  pages: number;
  title?: string;
  author?: string;
  outline: OutlineItem[];
}
/** The small files of PDF.js that only some documents need. */
export type ResourceKind = 'cMapUrl' | 'standardFontDataUrl' | 'wasmUrl';

export type ToPage =
  | { type: 'open'; length: number; page: number; fit: Fit; look: Look; password?: string }
  /** A part of the file, as base64. The page asks for the next one with `more`. */
  | { type: 'part'; data: string; isLast: boolean }
  | { type: 'password'; value: string }
  | { type: 'resource'; id: number; data: string | null }
  | { type: 'go'; page: number }
  | { type: 'outline'; index: number }
  | { type: 'zoom'; to?: number | Fit; by?: number }
  | { type: 'search'; text: string; matchCase: boolean; wholeWords: boolean }
  | { type: 'match'; step: 1 | -1 }
  | { type: 'look'; look: Look };

export type FromPage =
  | { type: 'ready' }
  | { type: 'more' }
  | { type: 'password'; wasWrong: boolean }
  | ({ type: 'open' } & PdfDetails)
  | { type: 'page'; page: number }
  | { type: 'zoom'; zoom: number }
  | { type: 'matches'; current: number; total: number; isDone: boolean }
  | { type: 'link'; url: string }
  | { type: 'resource'; id: number; kind: ResourceKind; name: string }
  | { type: 'tap' }
  | { type: 'error'; code: 'damaged' | 'outdated'; message: string };
