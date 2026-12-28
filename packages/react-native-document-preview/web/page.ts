// The page inside the WebView: PDF.js and its viewer, told what to do by the app.
import { AnnotationMode, getDocument, GlobalWorkerOptions, type PDFDocumentLoadingTask, type PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { EventBus, LinkTarget, PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/legacy/web/pdf_viewer.mjs';
import { fromBase64 } from '../src/base64';
import type { Fit, FromPage, Look, OutlineItem, ResourceKind, ToPage } from '../src/protocol';

declare const ReactNativeWebView: { postMessage(message: string): void };
const tell = (message: FromPage) => ReactNativeWebView.postMessage(JSON.stringify(message));
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const container = document.getElementById('container') as HTMLDivElement;
const root = document.documentElement;
const eventBus = new EventBus();
const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.NONE,
  // Many files say how large a place is to be shown. People chose that themselves.
  ignoreDestinationZoom: true });
const findController = new PDFFindController({ eventBus, linkService });
// A word is found where one can read on around it, not at the edge or behind a bar.
findController.scrollMatchIntoView = function (this: { _scrollMatches: boolean; _selected: { matchIdx: number; pageIdx: number } }, { element, pageIndex, matchIndex }: { element?: HTMLElement; pageIndex?: number; matchIndex?: number }) {
  if (!this._scrollMatches || !element || matchIndex !== this._selected.matchIdx || pageIndex !== this._selected.pageIdx) return;
  this._scrollMatches = false;
  element.scrollIntoView({ block: 'center', inline: 'center' });
} as typeof findController.scrollMatchIntoView;
const viewer = new PDFViewer({
  container,
  eventBus,
  linkService,
  findController,
  // What people wrote into a form is shown, but not changed: there is no way to save it.
  annotationMode: AnnotationMode.ENABLE,
  // A phone ends the page when its pictures need too much memory. Zoomed in, the part in view is drawn sharply by itself.
  maxCanvasPixels: 5242880,
  // A page is shown once it is drawn. PDF.js would show a slow one from a second canvas, copy the drawing over and empty the first at
  // once, and WebKit now and then loses that copy: the page stays blank. Drawing it in view (0) needs no copy either, but takes longer.
  minDurationToUpdateCanvas: Infinity,
  removePageBorders: true,
  supportsPinchToZoom: false,
} as ConstructorParameters<typeof PDFViewer>[0]);
linkService.setViewer(viewer);

// Only this document's own files come from the app. `null` says there is none, and PDF.js goes on without it.
const asked = new Map<number, (data: string | null) => void>();
let askedLast = 0;
class AppFiles {
  async fetch({ kind, filename }: { kind: ResourceKind; filename: string }): Promise<Uint8Array> {
    const data = await new Promise<string | null>((resolve) => {
      asked.set((askedLast += 1), resolve);
      tell({ type: 'resource', id: askedLast, kind, name: filename });
    });
    if (data === null) throw new Error(`No ${filename}`);
    return fromBase64(data);
  }
}

let task: PDFDocumentLoadingTask | undefined;
let pdf: PDFDocumentProxy | undefined;
let file = new Uint8Array(0);
let filled = 0;
let start: Extract<ToPage, { type: 'open' }>;
let givePassword: ((value: string) => void) | undefined;
let destinations: Array<{ dest: unknown; url?: string }> = [];
let look: Look;
let wantedText = '';

/** The scale at which the widest page is as wide as the view. Zoom counts from there. */
let base = 1;
const isFitted = () => typeof viewer.currentScaleValue === 'string' && /^page-/.test(viewer.currentScaleValue);
const zoomNow = () => viewer.currentScale / base;
function measure() {
  const page = viewer.getPageView(viewer.currentPageNumber - 1) as { width: number; scale: number } | undefined;
  if (page?.width) base = (container.clientWidth / page.width) * viewer.currentScale;
}
const lowest = () => {
  const page = viewer.getPageView(viewer.currentPageNumber - 1) as { height: number } | undefined;
  // A whole page can always be seen.
  return page?.height ? Math.min(1, ((container.clientHeight / page.height) * viewer.currentScale) / base) : 1;
};
function zoomTo(zoom: number, origin?: [number, number]) {
  measure();
  const next = clamp(zoom, lowest(), look.maxZoom) * base;
  viewer.updateScale({ scaleFactor: next / viewer.currentScale, drawingDelay: 300, origin: origin ?? [container.clientWidth / 2, container.clientHeight / 2] } as Parameters<PDFViewer['updateScale']>[0]);
}
const fitTo = (fit: Fit) => {
  viewer.currentScaleValue = fit === 'page' ? 'page-fit' : 'page-width';
};

/** Below the bar at the top, not behind it. */
function go(page: number) {
  viewer.currentPageNumber = clamp(Math.round(page) || 1, 1, viewer.pagesCount);
  const view = viewer.getPageView(viewer.currentPageNumber - 1) as { div: HTMLElement };
  container.scrollTop = view.div.offsetTop - look.insets.top;
}
function paint(next: Look) {
  look = next;
  root.style.setProperty('--behind', next.background);
  root.style.setProperty('--top', `${next.insets.top}px`);
  root.style.setProperty('--bottom', `${next.insets.bottom}px`);
  root.classList.toggle('dark', next.isDark);
}

/** The table of contents as one list, in the order of the document. */
async function readOutline(document: PDFDocumentProxy): Promise<OutlineItem[]> {
  type Node = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number];
  const list: Array<OutlineItem & { dest: unknown }> = [];
  const add = (nodes: Node[] | null | undefined, level: number) => nodes?.forEach((node) => {
    // Some files have an outline of thousands of figures. Nobody reads that far.
    if (list.length >= 2000) return;
    const title = node.title.replace(/\s+/g, ' ').trim();
    if (title) {
      list.push({ title, level, dest: node.dest });
      destinations.push({ dest: node.dest, url: node.url ?? undefined });
    }
    add(node.items, level + 1);
  });
  destinations = [];
  add(await document.getOutline(), 0);
  await Promise.all(list.map(async (item) => {
    try {
      const target = typeof item.dest === 'string' ? await document.getDestination(item.dest) : (item.dest as unknown[] | null);
      const page = target?.[0];
      if (typeof page === 'number') item.page = page + 1;
      else if (page) item.page = (await document.getPageIndex(page as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1;
    } catch {
      // It points to a page that is not there.
    }
  }));
  return list.map(({ title, level, page }) => ({ title, level, page }));
}
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

async function open() {
  task = getDocument({
    data: file,
    password: start.password,
    // They only have to be set for PDF.js to ask for what is in them.
    cMapUrl: 'app/',
    // It also becomes the address of a font for phones without Helvetica. This one holds nothing, and the phone's own font is used.
    standardFontDataUrl: 'data:font/ttf,/',
    wasmUrl: 'app/',
    BinaryDataFactory: AppFiles,
    useWorkerFetch: false,
    useSystemFonts: true,
    // A program in the document never runs.
    enableXfa: false,
    isEvalSupported: false,
    verbosity: 0,
  } as Parameters<typeof getDocument>[0]);
  file = new Uint8Array(0);
  let asks = 0;
  // An empty password is a wrong one, not a reason to stop.
  task.onPassword = (give: (value: string) => void) => {
    givePassword = give;
    tell({ type: 'password', wasWrong: (asks += 1) > 1 || !!start.password });
  };
  const document = await task.promise;
  pdf = document;
  const [outline, details] = await Promise.all([
    readOutline(document).catch(() => []),
    document.getMetadata().then(({ info }) => info as Record<string, unknown>, () => ({}) as Record<string, unknown>),
  ]);
  const initial = new Promise<void>((resolve) => eventBus.on('pagesinit', () => resolve(), { once: true }));
  viewer.setDocument(document);
  linkService.setDocument(document, null);
  // The viewer itself sets up the search. Doing it here too would forget what was asked for in between.
  await initial;
  fitTo(start.fit);
  measure();
  go(start.page);
  tell({ type: 'open', pages: document.numPages, title: text(details.Title), author: text(details.Author), outline });
  tell({ type: 'page', page: viewer.currentPageNumber });
}
const failed = (error: unknown) => {
  const { name = '', message = String(error) } = (error ?? {}) as Error;
  tell({ type: 'error', code: name === 'TypeError' || name === 'ReferenceError' ? 'outdated' : 'damaged', message });
};

const find = (type: '' | 'again', isBackwards = false) =>
  eventBus.dispatch('find', { source: window, type, query: wantedText, caseSensitive: search.matchCase, entireWord: search.wholeWords, highlightAll: true, findPrevious: isBackwards, matchDiacritics: false });
let search = { matchCase: false, wholeWords: false };
let countOf = { current: 0, total: 0 };
let isSearching = false;
const tellMatches = () => tell({ type: 'matches', ...countOf, isDone: !isSearching });
eventBus.on('updatefindmatchescount', ({ matchesCount }: { matchesCount: { current: number; total: number } }) => {
  countOf = { ...matchesCount };
  if (countOf.total) isSearching = false;
  tellMatches();
});
// 0 found, 1 not found, 2 back at the start, 3 still looking.
eventBus.on('updatefindcontrolstate', ({ state, matchesCount }: { state: number; matchesCount: { current: number; total: number } }) => {
  // Found on a page, and not counted yet.
  isSearching = state === 3 || (state === 0 && !matchesCount.total);
  countOf = state === 3 ? countOf : { ...matchesCount };
  tellMatches();
});
eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => pdf && tell({ type: 'page', page: pageNumber }));
let told = 0;
eventBus.on('scalechanging', () => requestAnimationFrame(() => {
  if (isFitted()) measure();
  const zoom = Math.round(zoomNow() * 100) / 100;
  if (zoom !== told) tell({ type: 'zoom', zoom: (told = zoom) });
}));

function receive(message: ToPage) {
  switch (message.type) {
    case 'open':
      start = message;
      file = new Uint8Array(message.length);
      filled = 0;
      paint(message.look);
      return tell({ type: 'more' });
    case 'part': {
      const bytes = fromBase64(message.data);
      file.set(bytes.subarray(0, file.length - filled), filled);
      filled += bytes.length;
      if (!message.isLast) return tell({ type: 'more' });
      return void open().catch(failed);
    }
    case 'password':
      return givePassword?.(message.value);
    case 'resource':
      asked.get(message.id)?.(message.data);
      return void asked.delete(message.id);
    case 'go':
      if (pdf) go(message.page);
      return;
    case 'outline': {
      const item = destinations[message.index];
      if (item?.dest) void linkService.goToDestination(item.dest as string);
      else if (item?.url) tell({ type: 'link', url: item.url });
      return;
    }
    case 'zoom':
      if (!pdf) return;
      if (typeof message.to === 'string') return fitTo(message.to);
      return zoomTo(message.to ?? zoomNow() * (message.by ?? 1));
    case 'search': {
      const isNew = message.text !== wantedText || message.matchCase !== search.matchCase || message.wholeWords !== search.wholeWords;
      search = message;
      wantedText = message.text;
      if (wantedText) return void find(isNew ? '' : 'again');
      eventBus.dispatch('findbarclose', { source: window });
      countOf = { current: 0, total: 0 };
      isSearching = false;
      return tellMatches();
    }
    case 'match':
      if (wantedText) find('again', message.step < 0);
      return;
    case 'look':
      return paint(message.look);
  }
}
const hear = (event: Event) => {
  try {
    receive(JSON.parse(String((event as MessageEvent).data)));
  } catch (error) {
    failed(error);
  }
};
// Android says it on the document, an iPhone on the window.
window.addEventListener('message', hear);
document.addEventListener('message', hear);

// Links open in the app's way, and the page itself never goes anywhere.
document.addEventListener('click', (event) => {
  const link = (event.target as Element).closest?.('a');
  if (!link) return;
  const address = link.getAttribute('href') ?? '';
  // One to another place in the document is handled by the viewer.
  if (link.classList.contains('internalLink') || address.startsWith('#') || !address) return;
  event.preventDefault();
  event.stopPropagation();
  tell({ type: 'link', url: link.href });
}, true);

// Two fingers zoom around their middle, and move the page along.
let fingers: { apart: number; x: number; y: number } | null = null;
let tapped: { x: number; y: number; time: number } | null = null;
let lastTap: { x: number; y: number; time: number } | null = null;
let tapTimer = 0;
const middle = ({ touches: [a, b] }: TouchEvent) => ({ apart: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
container.addEventListener('touchstart', (event) => {
  const { clientX: x, clientY: y } = event.touches[0];
  tapped = event.touches.length === 1 ? { x, y, time: event.timeStamp } : null;
  if (event.touches.length !== 2 || !pdf) return;
  event.preventDefault();
  measure();
  fingers = middle(event);
}, { passive: false });
let frame = 0;
/** Where the fingers are now. A busy phone draws less often than they move. */
let moved: NonNullable<typeof fingers> | null = null;
function follow() {
  cancelAnimationFrame(frame);
  frame = 0;
  const next = moved;
  moved = null;
  if (!fingers || !next) return;
  const zoom = clamp(zoomNow() * (next.apart / fingers.apart), lowest(), look.maxZoom);
  const scaleFactor = zoom / zoomNow();
  const pan = [fingers.x - next.x, fingers.y - next.y];
  // The viewer rounds the scale, so small steps wait until they add up.
  if (Math.abs(viewer.currentScale * scaleFactor - viewer.currentScale) >= 0.01) {
    viewer.updateScale({ scaleFactor, drawingDelay: 300, origin: [fingers.x, fingers.y], pan } as Parameters<PDFViewer['updateScale']>[0]);
    fingers = next;
  } else {
    container.scrollLeft += pan[0];
    container.scrollTop += pan[1];
    fingers = { ...next, apart: fingers.apart };
  }
}
container.addEventListener('touchmove', (event) => {
  if (tapped && Math.hypot(event.touches[0].clientX - tapped.x, event.touches[0].clientY - tapped.y) > 10) tapped = null;
  if (!fingers) return;
  event.preventDefault();
  if (event.touches.length !== 2) return;
  moved = middle(event);
  frame = frame || requestAnimationFrame(follow);
}, { passive: false });
const lift = (event: TouchEvent) => {
  if (event.touches.length < 2) {
    follow();
    fingers = null;
  }
  if (event.type !== 'touchend' || event.touches.length || !tapped || event.timeStamp - tapped.time > 300) return;
  const { x, y } = tapped;
  tapped = null;
  if ((event.target as Element).closest?.('a') || document.getSelection()?.isCollapsed === false) return;
  if (lastTap && event.timeStamp - lastTap.time < 300 && Math.hypot(x - lastTap.x, y - lastTap.y) < 40) {
    lastTap = null;
    clearTimeout(tapTimer);
    event.preventDefault();
    if (zoomNow() > 1.1) fitTo('width');
    else zoomTo(2, [x, y]);
    return;
  }
  lastTap = { x, y, time: event.timeStamp };
  tapTimer = window.setTimeout(() => tell({ type: 'tap' }), 300);
};
container.addEventListener('touchend', lift, { passive: false });
container.addEventListener('touchcancel', lift);

// The phone was turned.
let width = container.clientWidth;
new ResizeObserver(() => {
  if (!pdf || container.clientWidth === width) return;
  width = container.clientWidth;
  if (isFitted()) viewer.currentScaleValue = String(viewer.currentScaleValue);
  else measure();
  viewer.update();
}).observe(container);

const code = document.getElementById('worker')!.textContent!;
const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
worker.addEventListener('error', (event) => {
  if (!pdf) tell({ type: 'error', code: 'outdated', message: event.message || 'The worker did not start.' });
});
GlobalWorkerOptions.workerPort = worker;
(window as unknown as { isUp: boolean }).isUp = true;
tell({ type: 'ready' });
