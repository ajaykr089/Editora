// @vitest-environment jsdom
import type { Doc } from '../ast.js';
import { downloadPdf, openPdf, showPdfReport, summarizeWarnings } from '../ui.js';

const doc: Doc = { type: 'doc', children: [{ type: 'heading', level: 1, children: [{ type: 'text', text: 'Report' }] }, { type: 'paragraph', children: [{ type: 'text', text: 'Body' }] }] };
const cards = () => [...document.querySelectorAll<HTMLElement>('.pdf-ui-card')];

let clicked: Array<{ href: string; download: string }>;
let created: Blob[];
beforeEach(() => {
  clicked = [];
  created = [];
  URL.createObjectURL = vi.fn((blob: Blob) => {
    created.push(blob);
    return `blob:test/${created.length}`;
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ href: this.href, download: this.download });
  });
});

afterEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
  vi.restoreAllMocks();
});

describe('summarizeWarnings', () => {
  it('lists what was lost, and sums up how text was written in one line', () => {
    expect(
      summarizeWarnings([
        'Images that could not be loaded were written as their alt text (2 times)',
        'Text in Devanagari, Arabic needs shaping, which is not supported yet: letters may not join or combine correctly',
        'Right-to-left text (Arabic) was written left to right',
      ]),
    ).toEqual({
      kind: 'warning',
      message: '1 thing could not be kept:',
      items: ['Images that could not be loaded were written as their alt text (2 times)'],
      notes: ['Text written as is: letters of Devanagari, Arabic not joined, Arabic left to right.'],
    });
    expect(summarizeWarnings(['Right-to-left text (Hebrew) was written left to right'])).toEqual({ kind: 'success', message: 'All content came through.', notes: ['Text written as is: Hebrew left to right.'] });
    expect(summarizeWarnings(['Text in Georgia was written in the closest standard font'])).toMatchObject({ kind: 'success', notes: ['Text in Georgia uses the closest standard font.'] });
    expect(summarizeWarnings([])).toEqual({ kind: 'success', message: 'Everything came through.', notes: [] });
  });
});

describe('downloadPdf', () => {
  it('downloads the PDF under the given name and reports success', async () => {
    const result = await downloadPdf(doc, 'Quarterly report');
    expect(clicked).toEqual([{ href: 'blob:test/1', download: 'Quarterly report.pdf' }]);
    expect(created[0].type).toBe('application/pdf');
    expect(result.pageCount).toBe(1);
    const [card] = cards();
    expect(card.dataset.kind).toBe('success');
    expect(card.getAttribute('role')).toBe('status');
    expect(card.querySelector('h2')!.textContent).toBe('Saved Quarterly report.pdf');
    expect(document.getElementById('editora-pdf-ui')).not.toBeNull();
  });

  it('shows what could not be kept, and keeps that card until it is dismissed', async () => {
    vi.useFakeTimers();
    try {
      const withImage: Doc = { type: 'doc', children: [{ type: 'image', src: 'missing.png', alt: 'chart' }] };
      await downloadPdf(withImage, 'a.pdf', { loadImage: async () => undefined });
      const [card] = cards();
      expect(card.dataset.kind).toBe('warning');
      expect([...card.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['Images that could not be loaded were written as their alt text']);
      vi.advanceTimersByTime(20000);
      expect(cards()).toHaveLength(1);
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(cards()).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('turns errors into an alert, and still rejects', async () => {
    await expect(downloadPdf(doc, 'x', { fontSize: -1 })).rejects.toThrow(/fontSize/);
    const [card] = cards();
    expect(card.dataset.kind).toBe('error');
    expect(card.getAttribute('role')).toBe('alert');
    expect(card.querySelector('h2')!.textContent).toBe('Could not make x.pdf');
    expect(clicked).toEqual([]);
  });

  it('can leave out the card and the styles, and use other words', async () => {
    await downloadPdf(doc, 'a', { report: false, injectStyles: false });
    expect(cards()).toHaveLength(0);
    expect(document.getElementById('editora-pdf-ui')).toBeNull();
    await downloadPdf(doc, 'b', { labels: { saved: (name) => `Gespeichert: ${name}` } });
    expect(cards()[0].querySelector('h2')!.textContent).toBe('Gespeichert: b.pdf');
  });
});

describe('openPdf', () => {
  it('opens the tab first, then sends it the PDF', async () => {
    const tab = { location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    await openPdf(doc, { title: 'Report' });
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.location.href).toBe('blob:test/1');
    expect(cards()[0].querySelector('h2')!.textContent).toBe('Opened Report.pdf');
  });

  it('says so when the browser blocks the tab', async () => {
    vi.spyOn(window, 'open').mockReturnValue(null);
    await expect(openPdf(doc)).rejects.toThrow(/blocked the new tab/);
    expect(cards()[0].dataset.kind).toBe('error');
  });
});

describe('showPdfReport', () => {
  it('can be updated from busy to done, and closed with its button', () => {
    const card = showPdfReport({ kind: 'busy', title: 'Working' });
    expect(cards()[0].querySelector('.pdf-ui-close')).toBeNull();
    card.update({ kind: 'warning', title: 'Done', items: ['one'] });
    const button = cards()[0].querySelector<HTMLButtonElement>('.pdf-ui-close')!;
    expect(button.getAttribute('aria-label')).toBe('Dismiss');
    button.click();
    expect(cards()).toHaveLength(0);
  });
});
