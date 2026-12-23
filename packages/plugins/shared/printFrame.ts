import { createStyleElement } from './injectedStyles';
import { deepActiveElement } from './shadowSelection';

const PRINT_CSS = `
  body { margin: 0; font: 11pt/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; color: #000; background: #fff; }
  img { max-width: 100%; height: auto; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #999; padding: 4pt 6pt; text-align: start; vertical-align: top; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 0.9em ui-monospace, Menlo, Consolas, monospace; }
  blockquote { margin: 0 0 1em; padding-inline-start: 1em; border-inline-start: 3px solid #bbb; }
  h1, h2, h3, h4, h5, h6 { break-after: avoid; }
  img, tr, figure { break-inside: avoid; }
  .rte-page-break, [data-type="page-break"] { break-after: page; }
`;

/** Long enough for a slow image, short enough that a broken one does not stop the printing. */
const IMAGE_WAIT = 5000;

export interface PrintOptions {
  title?: string;
  lang?: string;
  dir?: string;
  /** Added after the print styles. */
  css?: string;
  /** `<style>` and `<link>` elements of this page to use there too. */
  styles?: Element[];
}

/**
 * Open the browser's print dialog for a document of its own, where the person can also choose "Save as PDF".
 * `html` must be safe already: it is shown in a frame of this page.
 */
export async function printHtml(html: string, options: PrintOptions = {}): Promise<void> {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0;visibility:hidden;';
  document.body.appendChild(frame);
  const page = frame.contentDocument;
  const view = frame.contentWindow;
  if (!page || !view) {
    frame.remove();
    throw new Error('The browser did not open a page to print.');
  }
  page.title = options.title || document.title;
  if (options.lang) page.documentElement.lang = options.lang;
  const style = createStyleElement();
  style.textContent = PRINT_CSS + (options.css ?? '');
  page.head.appendChild(page.adoptNode(style));
  const sheets = (options.styles ?? []).map((sheet) => page.head.appendChild(page.importNode(sheet, true)));
  if (options.dir) page.body.dir = options.dir;
  page.body.innerHTML = html;

  const waitFor = [
    ...Array.from(page.images).filter((image) => !image.complete),
    ...sheets.filter((sheet) => sheet instanceof (view as any).HTMLLinkElement),
  ];
  const loading = waitFor
    .map((image) => new Promise<void>((done) => ['load', 'error'].forEach((type) => image.addEventListener(type, () => done(), { once: true }))));
  const ready = Promise.all(loading).then(() => page.fonts?.ready);
  await Promise.race([ready, new Promise((done) => window.setTimeout(done, IMAGE_WAIT))]);

  // Browsers differ in when print() returns: the frame has to stay until the dialog is closed.
  let gone = false;
  const remove = () => {
    if (gone) return;
    gone = true;
    window.setTimeout(() => frame.remove(), 1000);
  };
  view.addEventListener('afterprint', remove, { once: true });
  window.setTimeout(remove, 10 * 60 * 1000);
  // The dialog names a saved file after the page's own title in some browsers.
  const title = document.title;
  const focused = deepActiveElement();
  if (options.title) document.title = options.title;
  try {
    view.focus();
    view.print();
  } finally {
    document.title = title;
    focused?.focus({ preventScroll: true });
  }
}
