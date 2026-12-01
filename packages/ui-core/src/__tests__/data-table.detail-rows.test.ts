import { afterEach, describe, expect, it } from 'vitest';
import '../components/ui-data-table';
import type { UIDataTable } from '../components/ui-data-table';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const frame = () => new Promise((resolve) => setTimeout(resolve, 40));

async function mount(attrs: Record<string, string> = {}) {
  const el = document.createElement('ui-data-table') as UIDataTable;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  el.innerHTML = `<table>
    <thead><tr>
      <th data-key="toggle" data-export="false"><span class="sr">Details</span></th>
      <th data-key="name">Name</th>
      <th data-key="total" data-aggregate="sum" data-editable>Total</th>
      <th data-key="city">City</th>
    </tr></thead>
    <tbody>
      <tr data-id="b"><td><button data-row-toggle aria-label="Details for Bo">+</button></td><td>Bo</td><td>20</td><td>Oslo</td></tr>
      <tr data-detail-row><td><p>Bo's orders</p><button class="inside">Reorder</button></td></tr>
      <tr data-id="a" data-expanded="true"><td><button data-row-toggle aria-label="Details for Al">+</button></td><td>Al</td><td>10</td><td>Rome</td></tr>
      <tr data-detail-row><td>Al's orders</td></tr>
      <tr data-id="c"><td></td><td>Cy</td><td>5</td><td>Lima</td></tr>
    </tbody>
  </table>`;
  document.body.appendChild(el);
  await tick();
  const events: any[] = [];
  el.addEventListener('row-toggle', (event) => events.push((event as CustomEvent).detail));
  const details = () => Array.from(el.querySelectorAll<HTMLTableRowElement>('tbody tr[data-detail-row]'));
  const order = () => Array.from(el.querySelectorAll('tbody tr')).map((row) => (row.hasAttribute('data-detail-row') ? `detail:${row.textContent!.trim().split(' ')[0]}` : row.getAttribute('data-id')));
  return { el, events, details, order };
}

afterEach(() => { document.body.innerHTML = ''; });

describe('ui-data-table detail rows', () => {
  it('shows a detail row only for an expanded row, spanning the visible columns', async () => {
    const { el, details } = await mount();
    const [bo, al] = details();
    expect(bo.hidden).toBe(true);
    expect(al.hidden).toBe(false);
    expect(al.cells[0].colSpan).toBe(4);
    const toggle = el.querySelector('tr[data-id="b"] [data-row-toggle]')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(bo.id);
  });

  it('the row toggle opens and closes it, and says so', async () => {
    const { el, events, details } = await mount();
    const toggle = el.querySelector<HTMLButtonElement>('tr[data-id="b"] [data-row-toggle]')!;
    toggle.click();
    expect(details()[0].hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(events).toEqual([{ rowIndex: 0, rowId: 'b', expanded: true }]);
    toggle.click();
    expect(details()[0].hidden).toBe(true);
    expect(events.at(-1)).toEqual({ rowIndex: 0, rowId: 'b', expanded: false });
  });

  it('follows its row when sorting, and stays hidden with it when filtered or paged out', async () => {
    const { el, order, details } = await mount({ sortable: '' });
    (el.querySelectorAll('thead th')[1] as HTMLElement).click(); // by name
    expect(order()).toEqual(['a', 'detail:Al\'s', 'b', 'detail:Bo\'s', 'c']);
    el.setAttribute('filter-query', 'Bo');
    await tick();
    expect(details().find((row) => row.textContent!.includes('Al'))!.hidden).toBe(true);
    el.removeAttribute('filter-query');
    await tick();
    expect(details().find((row) => row.textContent!.includes('Al'))!.hidden).toBe(false);
    el.setAttribute('page-size', '1');
    el.setAttribute('page', '2');
    await frame();
    expect(details().find((row) => row.textContent!.includes('Al'))!.hidden).toBe(true);
  });

  it('is not a row of data: not exported, totalled, counted or editable', async () => {
    const { el } = await mount();
    expect(el.getExportData().rows.map((row) => row[0])).toEqual(['Bo', 'Al', 'Cy']);
    expect(el.getAggregates().total.value).toBe(35);
    expect(el.querySelectorAll('tr[data-detail-row] [data-editable-cell]')).toHaveLength(0);
    expect(el.querySelector('tbody tr[data-id="a"]')!.getAttribute('aria-rowindex')).toBe('2');
  });

  it('does not select or follow its row when clicked inside', async () => {
    const { el } = await mount({ selectable: '' });
    (el.querySelector('tr[data-id="a"] + tr[data-detail-row] td') as HTMLElement).click();
    el.querySelector<HTMLButtonElement>('.inside')!.click();
    expect(el.querySelector('tr[data-selected="true"]')).toBeNull();
    el.querySelector<HTMLButtonElement>('tr[data-id="a"] [data-row-toggle]')!.click();
    expect(el.querySelector('tr[data-selected="true"]')).toBeNull();
    // The row's own cells still select it.
    (el.querySelectorAll('tr[data-id="a"] td')[1] as HTMLElement).click();
    expect(el.querySelector('tr[data-selected="true"]')?.getAttribute('data-id')).toBe('a');
  });

  it('survives column reorder and hidden columns: its cell keeps its content and spans what is shown', async () => {
    const { el, details } = await mount({ 'column-order': 'city,name,total,toggle', 'hidden-columns': 'city' });
    await frame();
    const al = details()[1];
    expect(al.cells).toHaveLength(1);
    expect(al.cells[0].hidden).toBe(false);
    expect(al.cells[0].textContent).toBe("Al's orders");
    expect(al.cells[0].colSpan).toBe(3);
    expect(Array.from(el.querySelectorAll('tr[data-id="a"] td')).map((cell) => cell.textContent)).toEqual(['Rome', 'Al', '10', '+']);
  });

  it('toggleRow, expandAllRows and collapseAllRows work from code', async () => {
    const { el, details } = await mount();
    expect(el.toggleRow(0)).toBe(true);
    expect(details()[0].hidden).toBe(false);
    expect(el.toggleRow(2)).toBe(false); // Cy has no detail row
    el.collapseAllRows();
    expect(details().every((row) => row.hidden)).toBe(true);
    el.expandAllRows();
    expect(details().every((row) => !row.hidden)).toBe(true);
  });
});
