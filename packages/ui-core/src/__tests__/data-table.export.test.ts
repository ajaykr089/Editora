import { afterEach, describe, expect, it, vi } from 'vitest';
import '../components/ui-data-table';
import type { UIDataTable } from '../components/ui-data-table';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

async function mount(attrs: Record<string, string> = {}) {
  const el = document.createElement('ui-data-table') as UIDataTable;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = `<table>
    <thead><tr>
      <th><input type="checkbox" data-select-all aria-label="Select all"></th>
      <th data-key="name">Name</th>
      <th data-key="amount" data-export-label="Amount (EUR)">Amount</th>
      <th data-key="note">Note</th>
      <th data-export="false">Actions</th>
    </tr></thead>
    <tbody>
      <tr data-id="a"><td><input type="checkbox" data-row-select aria-label="Select Ada"></td><td>Ada</td><td data-export-value="1200.5">€1,200.50</td><td>says "hi", twice</td><td><button>Edit</button></td></tr>
      <tr data-id="b"><td><input type="checkbox" data-row-select aria-label="Select Lin"></td><td>Lin</td><td>-12</td><td>=HYPERLINK("http://x")</td><td><button>Edit</button></td></tr>
      <tr data-id="c"><td><input type="checkbox" data-row-select aria-label="Select Mo"></td><td>Mo</td><td>30</td><td>two
lines</td><td><button>Edit</button></td></tr>
    </tbody>
  </table>`;
  document.body.appendChild(el);
  await tick();
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('ui-data-table export', () => {
  it('exports what is shown: no selection or actions column, export labels and values', async () => {
    const el = await mount();
    expect(el.getExportData()).toEqual({
      keys: ['name', 'amount', 'note'],
      headers: ['Name', 'Amount (EUR)', 'Note'],
      rows: [
        ['Ada', '1200.5', 'says "hi", twice'],
        ['Lin', '-12', '=HYPERLINK("http://x")'],
        ['Mo', '30', 'two lines'],
      ],
    });
  });

  it('writes RFC 4180 CSV, and defuses formulas but not negative numbers', async () => {
    const el = await mount();
    expect(el.toCsv()).toBe(
      'Name,Amount (EUR),Note\r\n' +
        'Ada,1200.5,"says ""hi"", twice"\r\n' +
        `Lin,-12,"'=HYPERLINK(""http://x"")"\r\n` +
        'Mo,30,two lines',
    );
    expect(el.toCsv({ escapeFormulas: false, header: false, delimiter: ';' }).split('\r\n')[1]).toBe('Lin;-12;"=HYPERLINK(""http://x"")"');
  });

  it('follows the sort order, the filter and the hidden columns', async () => {
    const el = await mount({ sortable: '', 'filter-query': 'a', 'hidden-columns': 'note' });
    await tick();
    // "a" matches Ada and Lin? Lin has no "a": Ada and the amount column only.
    const filtered = el.getExportData();
    expect(filtered.keys).toEqual(['name', 'amount']);
    expect(filtered.rows.map((row) => row[0])).toEqual(['Ada']);
    expect(el.getExportData({ rows: 'all' }).rows.map((row) => row[0])).toEqual(['Ada', 'Lin', 'Mo']);
    expect(el.getExportData({ columns: 'all' }).keys).toEqual(['name', 'amount', 'note']);

    el.removeAttribute('filter-query');
    await tick();
    (el.querySelectorAll('th')[1] as HTMLElement).click(); // name asc
    (el.querySelectorAll('th')[1] as HTMLElement).click(); // name desc
    expect(el.getExportData().rows.map((row) => row[0])).toEqual(['Mo', 'Lin', 'Ada']);
  });

  it('exports the selected rows or the current page', async () => {
    const el = await mount({ selectable: '', 'page-size': '2' });
    await tick();
    expect(el.getExportData({ rows: 'page' }).rows.map((row) => row[0])).toEqual(['Ada', 'Lin']);
    el.querySelectorAll<HTMLInputElement>('[data-row-select]')[1].click();
    expect(el.getExportData({ rows: 'selected' }).rows.map((row) => row[0])).toEqual(['Lin']);
  });

  it('downloads a CSV file that Excel reads as UTF-8', async () => {
    const el = await mount();
    const blobs: Blob[] = [];
    const createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob);
      return 'blob:test';
    });
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    });
    expect(el.exportCsv('report')).toBe(true);
    expect(clicks).toEqual(['report.csv']);
    // jsdom's Blob has no text() or arrayBuffer(): read it the old way. Decoding text drops the byte order mark (as
    // the encoding standard says), so check the raw bytes for it.
    const bytes = await new Promise<Uint8Array>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
      reader.readAsArrayBuffer(blobs[0]);
    });
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes.slice(3))).toBe(el.toCsv());
    expect(blobs[0].type).toBe('text/csv;charset=utf-8');
  });
});
