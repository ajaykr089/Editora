import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-data-table';
import type { UIDataTable } from '../components/ui-data-table';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The table re-reads its markup on the next animation frame. */
const frame = () => new Promise((resolve) => setTimeout(resolve, 40));

async function mount(head: string, body: string, attrs: Record<string, string> = {}, foot = '') {
  const el = document.createElement('ui-data-table') as UIDataTable;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>`;
  document.body.appendChild(el);
  await tick();
  return el;
}

const footCells = (el: Element) =>
  Array.from(el.querySelectorAll('tfoot tr[data-aggregate-row] > *')).map((cell) => `${cell.tagName.toLowerCase()}:${cell.textContent}`);

const HEAD = `<th data-key="name">Name</th><th data-key="qty" data-aggregate="sum">Qty</th><th data-key="price" data-aggregate="avg" data-aggregate-format="currency:EUR">Price</th><th data-key="score" data-aggregate="max">Score</th><th data-key="note" data-aggregate="count">Note</th>`;
const BODY = `
  <tr><td>Ada</td><td>2</td><td>€1,200.50</td><td>7</td><td>yes</td></tr>
  <tr><td>Lin</td><td>3</td><td data-value="99.5">about 100</td><td>(12)</td><td></td></tr>
  <tr><td>Mo</td><td>0.1</td><td>n/a</td><td>9</td><td>ok</td></tr>`;

afterEach(() => { document.body.innerHTML = ''; });

describe('ui-data-table footer totals', () => {
  it('adds a totals row: a label, then sum, average, max and count, formatted', async () => {
    const el = await mount(HEAD, BODY, { lang: 'en-US' });
    expect(footCells(el)).toEqual(['th:Total', 'td:5.1', 'td:€650.00', 'td:9', 'td:2']);
    expect(el.getAggregates()).toEqual({
      qty: { type: 'sum', value: 5.1, text: '5.1' },
      price: { type: 'avg', value: 650, text: '€650.00' },
      score: { type: 'max', value: 9, text: '9' },
      note: { type: 'count', value: 2, text: '2' },
    });
  });

  it('lines totals up as their columns: data-align is copied from the header', async () => {
    const el = await mount(
      '<th>Item</th><th data-align="end" data-aggregate="sum">Qty</th><th data-aggregate="max">Score</th>',
      '<tr><td>x</td><td data-align="end">2</td><td>3</td></tr>'
    );
    const [label, qty, score] = Array.from(el.querySelectorAll('tfoot tr[data-aggregate-row] > *'));
    expect(label.hasAttribute('data-align')).toBe(false);
    expect(qty.getAttribute('data-align')).toBe('end');
    expect(score.hasAttribute('data-align')).toBe(false);
  });

  it('reads negatives in brackets, comma decimals and data-value', async () => {
    const el = await mount(
      '<th>Item</th><th data-aggregate="sum">A</th><th data-aggregate="min">B</th>',
      '<tr><td>x</td><td>1.234,5</td><td>(12)</td></tr><tr><td>y</td><td>-0,5</td><td data-value="3">three</td></tr>'
    );
    expect(el.getAggregates().a.value).toBe(1234);
    expect(el.getAggregates().b.value).toBe(-12);
  });

  it('follows the filter, across pages', async () => {
    const el = await mount(HEAD, BODY, { 'page-size': '1', lang: 'en-US' });
    expect(el.getAggregates().qty.value).toBe(5.1);
    el.setAttribute('filter-query', 'Ada');
    await tick();
    expect(el.getAggregates().qty.value).toBe(2);
    expect(el.getAggregates().price.text).toBe('€1,200.50');
    el.setAttribute('filter-query', 'nobody');
    await tick();
    expect(el.getAggregates().qty).toEqual({ type: 'sum', value: null, text: '' });
    expect(el.getAggregates().note.value).toBe(0);
  });

  it('stays lined up with hidden and reordered columns', async () => {
    const el = await mount(HEAD, BODY, { 'hidden-columns': 'price', 'column-order': 'score,name,qty,price,note', lang: 'en-US' });
    await tick();
    const keys = Array.from(el.querySelectorAll('tfoot tr[data-aggregate-row] > *')).map((cell) => cell.getAttribute('data-key'));
    expect(keys).toEqual(['score', 'name', 'qty', 'price', 'note']);
    const priceCell = el.querySelector('tfoot [data-key="price"]') as HTMLElement;
    expect(priceCell.hidden).toBe(true);
    expect(footCells(el)[0]).toBe('td:9');
    expect(footCells(el)[1]).toBe('th:Total');
  });

  it('keeps the page own footer rows, takes a label, and goes away with the last total', async () => {
    const el = await mount(HEAD, BODY, { 'aggregate-label': 'Sum' }, '<tfoot><tr data-own><td colspan="5">Own footer</td></tr></tfoot>');
    expect(el.querySelector('tfoot [data-own]')).not.toBeNull();
    expect(footCells(el)[0]).toBe('th:Sum');
    el.setAttribute('aggregate-label', 'Totals');
    await frame();
    expect(footCells(el)[0]).toBe('th:Totals');
    el.querySelectorAll('th[data-aggregate]').forEach((th) => th.removeAttribute('data-aggregate'));
    await frame();
    expect(el.querySelector('tfoot tr[data-aggregate-row]')).toBeNull();
    expect(el.querySelector('tfoot [data-own]')).not.toBeNull();
  });

  it('does not export the totals row, and is not moved by sorting', async () => {
    const el = await mount(HEAD, BODY, { sortable: '' });
    (el.querySelectorAll('thead th')[1] as HTMLElement).click();
    expect(el.querySelector('tfoot tr[data-aggregate-row]')).not.toBeNull();
    expect(el.getExportData().rows).toHaveLength(3);
  });

  it('follows a header whose alignment changes after the first render, and settles', async () => {
    const el = await mount('<th>Name</th><th data-key="qty" data-aggregate="sum">Qty</th>', '<tr><td>a</td><td>2</td></tr>', { lang: 'en-US' });
    const total = () => el.querySelector('tfoot tr[data-aggregate-row] > :nth-child(2)')!;
    expect(total().hasAttribute('data-align')).toBe(false);

    let passes = 0;
    const original = (el as any)._syncStructure.bind(el);
    (el as any)._syncStructure = () => { passes += 1; original(); };
    el.querySelector('th[data-key="qty"]')!.setAttribute('data-align', 'end');
    await frame();
    await frame();
    await frame();
    expect(total().getAttribute('data-align')).toBe('end');
    expect(passes).toBeLessThanOrEqual(2); // its own write to the totals cell does not keep it busy

    el.querySelector('th[data-key="qty"]')!.removeAttribute('data-align');
    await frame();
    expect(total().hasAttribute('data-align')).toBe(false);
  });

  it('follows a header that gains a total, and settles after one pass', async () => {
    const el = await mount('<th>Name</th><th data-key="qty">Qty</th>', '<tr><td>a</td><td>2</td></tr><tr><td>b</td><td>5</td></tr>', { lang: 'en-US' });
    expect(el.querySelector('tfoot')).toBeNull();
    el.querySelector('th[data-key="qty"]')!.setAttribute('data-aggregate', 'sum');
    await frame();
    expect(el.getAggregates().qty.value).toBe(7);
    // Its own writes must not keep re-syncing: count passes over a few frames.
    let passes = 0;
    const original = (el as any)._syncStructure.bind(el);
    (el as any)._syncStructure = () => { passes += 1; original(); };
    el.querySelector('tbody td:last-child')!.setAttribute('data-value', '10');
    await frame();
    await frame();
    await frame();
    expect(el.getAggregates().qty.value).toBe(15);
    expect(passes).toBeLessThanOrEqual(2);
  });
});
