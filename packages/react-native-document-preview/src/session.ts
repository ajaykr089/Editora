import type { LoadedFile } from './load';
import type { Fit, FromPage, Look, PdfDetails, ToPage } from './protocol';
import { PreviewError } from './types';

/** Bytes sent at a time: enough to be quick, and little enough that the app stays free in between. */
const PART = 3 * 256 * 1024;

export interface SessionEvents {
  onOpen: (details: PdfDetails) => void;
  onPage: (page: number) => void;
  onZoom: (zoom: number) => void;
  onMatches: (found: { current: number; total: number; isDone: boolean }) => void;
  onPassword: (wasWrong: boolean) => void;
  onLink: (url: string) => void;
  onTap: () => void;
  onError: (error: PreviewError) => void;
  /** A file of PDF.js the document needs, as base64. */
  resource: (name: string) => string | undefined;
}

/** One document in the page of the WebView. It outlives that page: the phone may end it, and a new one goes on at the same place. */
export class PdfSession {
  page: number;
  details?: PdfDetails;
  private sent = 0;
  private password?: string;
  private search = { text: '', matchCase: false, wholeWords: false };
  private ended: number[] = [];
  private isClosed = false;
  private isReady = false;

  constructor(private file: LoadedFile, private look: Look, private fit: Fit, page: number, password: string | undefined, private post: (message: string) => void, private events: SessionEvents) {
    this.page = page;
    this.password = password;
  }

  private send(message: ToPage) {
    if (this.isReady && !this.isClosed) this.post(JSON.stringify(message));
  }
  close() {
    this.isClosed = true;
  }
  /** The page is gone. `false` when it is better not to start another one. */
  restarted(): boolean {
    this.isReady = false;
    const now = Date.now();
    // Now and then is the phone making room. Again and again is this document.
    this.ended = [...this.ended.filter((time) => now - time < 30000), now];
    if (this.ended.length <= 2) return true;
    this.fail('damaged', 'The document needs more memory than this phone has.');
    return false;
  }
  private fail(code: 'damaged' | 'outdated' | 'network', message: string, cause?: unknown) {
    if (this.isClosed) return;
    this.isClosed = true;
    this.events.onError(new PreviewError(message, code, { cause }));
  }

  receive(data: string) {
    if (this.isClosed) return;
    let message: FromPage;
    try {
      message = JSON.parse(data) as FromPage;
    } catch {
      return;
    }
    const { events } = this;
    switch (message?.type) {
      case 'ready':
        this.isReady = true;
        this.sent = 0;
        return this.send({ type: 'open', length: this.file.size, page: this.page, fit: this.fit, look: this.look, password: this.password });
      case 'more':
        return void this.sendPart();
      case 'open': {
        const { type, ...details } = message;
        this.details = details;
        if (this.search.text) this.send({ type: 'search', ...this.search });
        return events.onOpen(details);
      }
      case 'page':
        this.page = message.page;
        return events.onPage(message.page);
      case 'zoom':
        return events.onZoom(message.zoom);
      case 'matches':
        return events.onMatches({ current: message.current, total: message.total, isDone: message.isDone });
      case 'password':
        return events.onPassword(message.wasWrong);
      case 'resource':
        return this.send({ type: 'resource', id: message.id, data: events.resource(message.name) ?? null });
      case 'link':
        return events.onLink(message.url);
      case 'tap':
        return events.onTap();
      case 'error':
        return this.fail(message.code, message.code === 'outdated' ? 'The WebView of this phone is too old to show PDF files.' : 'This PDF file is damaged.', message.message);
    }
  }
  private async sendPart() {
    const from = this.sent;
    this.sent = Math.min(this.file.size, from + PART);
    const isLast = this.sent >= this.file.size;
    try {
      this.send({ type: 'part', data: await this.file.read(from, this.sent), isLast });
    } catch (error) {
      if (!this.file.isOver) this.fail('network', 'The file could not be read.', error);
    }
  }

  setLook(look: Look) {
    this.look = look;
    this.send({ type: 'look', look });
  }
  givePassword(value: string) {
    this.password = value;
    this.send({ type: 'password', value });
  }
  go(page: number) {
    if (Number.isFinite(page)) this.send({ type: 'go', page });
  }
  openOutline(index: number) {
    this.send({ type: 'outline', index });
  }
  zoom(to: { to?: number | Fit; by?: number }) {
    this.send({ type: 'zoom', ...to });
  }
  find(text: string, { matchCase = false, wholeWords = false }: { matchCase?: boolean; wholeWords?: boolean } = {}) {
    this.search = { text: text.trim(), matchCase, wholeWords };
    // Before the document is open it is asked for once it is.
    if (this.details) this.send({ type: 'search', ...this.search });
  }
  step(step: 1 | -1) {
    this.send({ type: 'match', step });
  }
}
