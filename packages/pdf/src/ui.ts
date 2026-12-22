/**
 * Ready-made PDF export for any editor: download a PDF (or open it in a new
 * tab) and see a short report of anything that could not go into it.
 * Framework-free; styles are injected once and can be themed with CSS custom
 * properties (--pdf-ui-*), or left out with `injectStyles: false`.
 */
import type { Doc } from './ast.js';
import { writePdf, type PdfWriteResult } from './index.js';
import type { PdfOptions } from './write.js';

export interface PdfUiLabels {
  making: (name: string) => string;
  saved: (name: string) => string;
  opened: (name: string) => string;
  failed: (name: string) => string;
  allKept: string;
  changed: (count: number) => string;
  /** One line for limits of the fonts or scripts that do not lose content. */
  textNotes: (items: string[]) => string;
  /** Fonts of the document that the PDF does not have. */
  fonts: (names: string) => string;
  onlyAdjusted: string;
  popupBlocked: string;
  dismiss: string;
  details: string;
}

export const defaultLabels: PdfUiLabels = {
  making: (name) => `Making ${name}…`,
  saved: (name) => `Saved ${name}`,
  opened: (name) => `Opened ${name}`,
  failed: (name) => `Could not make ${name}`,
  allKept: 'Everything came through.',
  changed: (count) => (count === 1 ? '1 thing could not be kept:' : `${count} things could not be kept:`),
  textNotes: (items) => `Text written as is: ${items.join(', ')}.`,
  fonts: (names) => `Text in ${names} uses the closest standard font.`,
  onlyAdjusted: 'All content came through.',
  popupBlocked: 'The browser blocked the new tab. Allow pop-ups for this page, or download the PDF instead.',
  dismiss: 'Dismiss',
  details: 'What changed',
};

export const pdfUiCss = `
.pdf-ui-stack{position:fixed;right:16px;bottom:16px;z-index:2147483001;display:flex;flex-direction:column;gap:8px;width:min(380px,calc(100vw - 32px));pointer-events:none}
.pdf-ui-card{pointer-events:auto;box-sizing:border-box;padding:14px 16px;border-radius:var(--pdf-ui-radius,10px);border:1px solid var(--pdf-ui-border,#d0d7de);
  background:var(--pdf-ui-surface,#fff);color:var(--pdf-ui-text,#1f2328);box-shadow:0 8px 28px rgb(0 0 0/.14);font:14px/1.45 var(--pdf-ui-font,system-ui,-apple-system,"Segoe UI",sans-serif);
  animation:pdf-ui-in .16s ease-out}
.pdf-ui-card header{display:flex;align-items:flex-start;gap:10px}
.pdf-ui-card h2{margin:0;font-size:14px;font-weight:600;line-height:1.4;flex:1;overflow-wrap:anywhere}
.pdf-ui-icon{flex:none;width:18px;height:18px;margin-top:1px}
.pdf-ui-card[data-kind="success"] .pdf-ui-icon{color:var(--pdf-ui-success,#1a7f37)}
.pdf-ui-card[data-kind="warning"] .pdf-ui-icon{color:var(--pdf-ui-warning,#9a6700)}
.pdf-ui-card[data-kind="error"] .pdf-ui-icon{color:var(--pdf-ui-error,#cf222e)}
.pdf-ui-card[data-kind="busy"] .pdf-ui-icon{color:var(--pdf-ui-accent,#0b57d0);animation:pdf-ui-spin .8s linear infinite}
.pdf-ui-card p{margin:6px 0 0 28px;color:var(--pdf-ui-muted,#59636e)}
.pdf-ui-card ul{margin:6px 0 0 28px;padding:0 0 0 16px;color:var(--pdf-ui-text,#1f2328);max-height:180px;overflow:auto}
.pdf-ui-card li{margin:2px 0}
.pdf-ui-card .pdf-ui-note{font-size:13px;margin-top:6px}
.pdf-ui-close{flex:none;appearance:none;border:0;background:transparent;color:var(--pdf-ui-muted,#59636e);width:28px;height:28px;margin:-5px -6px 0 0;border-radius:6px;cursor:pointer;font:inherit;line-height:1}
.pdf-ui-close:hover{background:var(--pdf-ui-hover,#f3f4f6);color:var(--pdf-ui-text,#1f2328)}
.pdf-ui-close:focus-visible{outline:2px solid var(--pdf-ui-accent,#0b57d0);outline-offset:1px}
@keyframes pdf-ui-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes pdf-ui-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.pdf-ui-card,.pdf-ui-card[data-kind="busy"] .pdf-ui-icon{animation:none}}
@media (max-width:480px){.pdf-ui-stack{right:8px;left:8px;bottom:8px;width:auto}}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .pdf-ui-card{
  --pdf-ui-surface:#1f2428;--pdf-ui-text:#e6edf3;--pdf-ui-muted:#9198a1;--pdf-ui-border:#3d444d;--pdf-ui-hover:#2d333b;--pdf-ui-success:#3fb950;--pdf-ui-warning:#d29922;--pdf-ui-error:#f85149;--pdf-ui-accent:#4493f8}}
[data-theme="dark"] .pdf-ui-card{
  --pdf-ui-surface:#1f2428;--pdf-ui-text:#e6edf3;--pdf-ui-muted:#9198a1;--pdf-ui-border:#3d444d;--pdf-ui-hover:#2d333b;--pdf-ui-success:#3fb950;--pdf-ui-warning:#d29922;--pdf-ui-error:#f85149;--pdf-ui-accent:#4493f8}
`;

const ICONS = {
  success: '<path d="M20 6 9 17l-5-5"/>',
  warning: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  error: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
  busy: '<path d="M21 12a9 9 0 1 1-6.2-8.6"/>',
};
const icon = (name: keyof typeof ICONS) => `<svg class="pdf-ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

function injectStyles(enabled = true): void {
  if (!enabled || typeof document === 'undefined' || document.getElementById('editora-pdf-ui')) return;
  const style = document.createElement('style');
  style.id = 'editora-pdf-ui';
  style.textContent = pdfUiCss;
  document.head.append(style);
}

function stack(): HTMLElement {
  let element = document.querySelector<HTMLElement>('.pdf-ui-stack');
  if (!element) {
    element = document.createElement('div');
    element.className = 'pdf-ui-stack';
    document.body.append(element);
  }
  return element;
}

export interface ReportCard {
  /** Replace the card's content (for example from "Making…" to the result). */
  update(report: ReportContent): void;
  close(): void;
}

export interface ReportContent {
  kind: 'success' | 'warning' | 'error' | 'busy';
  title: string;
  message?: string;
  items?: string[];
  /** Short lines after the list, in a quieter style. */
  notes?: string[];
}

/**
 * Show a report card in the corner of the page. Success cards close themselves
 * after a few seconds; warnings and errors stay until dismissed (Escape or the
 * close button). Screen readers hear the title and message.
 */
export function showPdfReport(content: ReportContent, options: { labels?: Partial<PdfUiLabels>; injectStyles?: boolean } = {}): ReportCard {
  injectStyles(options.injectStyles);
  const labels = { ...defaultLabels, ...options.labels };
  const card = document.createElement('section');
  card.className = 'pdf-ui-card';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const close = () => {
    clearTimeout(timer);
    card.removeEventListener('keydown', onKey);
    card.remove();
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
  };
  card.addEventListener('keydown', onKey);
  const render = (report: ReportContent) => {
    clearTimeout(timer);
    card.dataset.kind = report.kind;
    // Errors interrupt; everything else waits for a pause.
    card.setAttribute('role', report.kind === 'error' ? 'alert' : 'status');
    card.setAttribute('aria-live', report.kind === 'error' ? 'assertive' : 'polite');
    card.setAttribute('aria-label', report.title);
    card.replaceChildren();
    const header = document.createElement('header');
    header.innerHTML = icon(report.kind);
    const title = document.createElement('h2');
    title.textContent = report.title;
    header.append(title);
    if (report.kind !== 'busy') {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pdf-ui-close';
      button.setAttribute('aria-label', labels.dismiss);
      button.textContent = '✕';
      button.addEventListener('click', close);
      header.append(button);
    }
    card.append(header);
    if (report.message) card.append(Object.assign(document.createElement('p'), { textContent: report.message }));
    if (report.items?.length) {
      const list = document.createElement('ul');
      list.setAttribute('aria-label', labels.details);
      for (const item of report.items) list.append(Object.assign(document.createElement('li'), { textContent: item }));
      card.append(list);
    }
    for (const note of report.notes ?? []) card.append(Object.assign(document.createElement('p'), { className: 'pdf-ui-note', textContent: note }));
    if (report.kind === 'success') timer = setTimeout(close, report.notes?.length ? 8000 : 4000);
  };
  render(content);
  stack().append(card);
  return { update: render, close };
}

// Warnings that say how text was written, not that content is missing.
const TEXT_NOTES: Array<[RegExp, string]> = [
  [/^Text in (.+) needs shaping/, 'letters of $1 not joined'],
  [/^Right-to-left text \((.+)\) was written left to right/, '$1 left to right'],
];

/** Group warnings for people: real losses as a list, the limits of text shaping as one line. */
export function summarizeWarnings(warnings: string[], labels: PdfUiLabels = defaultLabels): Pick<ReportContent, 'kind' | 'message' | 'items' | 'notes'> {
  const text: string[] = [];
  const fonts: string[] = [];
  const lost: string[] = [];
  for (const warning of warnings) {
    const note = TEXT_NOTES.map(([pattern, line]) => [pattern.exec(warning), line] as const).find(([match]) => match);
    const font = /^Text in (.+) was written in (?:the body font|the closest standard font)$/.exec(warning);
    if (font) fonts.push(font[1]);
    else if (note) text.push(note[1].replace('$1', note[0]![1]));
    else lost.push(warning);
  }
  const notes = [...(text.length ? [labels.textNotes(text)] : []), ...fonts.map((names) => labels.fonts(names))];
  if (lost.length) return { kind: 'warning', message: labels.changed(lost.length), items: lost, notes };
  return { kind: 'success', message: notes.length ? labels.onlyAdjusted : labels.allKept, notes };
}

export interface PdfUiOptions extends PdfOptions {
  /** Show the report card (default true). */
  report?: boolean;
  labels?: Partial<PdfUiLabels>;
  injectStyles?: boolean;
}

const fileName = (name: string) => (/\.pdf$/i.test(name) ? name : `${name}.pdf`);

async function make(doc: Doc, name: string, options: PdfUiOptions, done: (data: Uint8Array) => string): Promise<PdfWriteResult> {
  const labels = { ...defaultLabels, ...options.labels };
  // Loading images can take a moment; say something is happening.
  const card = options.report !== false ? showPdfReport({ kind: 'busy', title: labels.making(name) }, { labels, injectStyles: options.injectStyles }) : undefined;
  try {
    const result = await writePdf(doc, options);
    const title = done(result.data);
    card?.update({ title, ...summarizeWarnings(result.warnings, labels) });
    return result;
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    card?.update({ kind: 'error', title: labels.failed(name), message: err.message });
    throw err;
  }
}

const blobUrl = (data: Uint8Array) => URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }));

/**
 * Write a PDF and hand it to the browser as a download, with a report card.
 *
 *   await downloadPdf(read(editor.getContent(), 'html'), 'report.pdf', { title: 'Report' });
 */
export async function downloadPdf(doc: Doc, filename: string, options: PdfUiOptions = {}): Promise<PdfWriteResult> {
  const labels = { ...defaultLabels, ...options.labels };
  const name = fileName(filename);
  return make(doc, name, options, (data) => {
    const url = blobUrl(data);
    const link = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return labels.saved(name);
  });
}

/**
 * Write a PDF and open it in a new tab, in the browser's PDF viewer. Call it
 * straight from a click: the tab is opened before the PDF is made, so pop-up
 * blockers allow it.
 */
export async function openPdf(doc: Doc, options: PdfUiOptions & { name?: string } = {}): Promise<PdfWriteResult> {
  const labels = { ...defaultLabels, ...options.labels };
  const name = fileName(options.name ?? options.title ?? 'document');
  const tab = window.open('', '_blank');
  try {
    return await make(doc, name, options, (data) => {
      const url = blobUrl(data);
      if (!tab) throw new Error(labels.popupBlocked);
      tab.location.href = url;
      // The tab keeps the PDF; the URL can go once it has loaded.
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      return labels.opened(name);
    });
  } catch (error) {
    tab?.close();
    throw error;
  }
}
