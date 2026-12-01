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
      <th data-key="name">Name</th>
      <th data-key="qty" data-editable data-editor="number" data-aggregate="sum">Qty</th>
      <th data-key="status" data-editable data-editor="select" data-options="Open, Done">Status</th>
      <th data-key="note" data-editable>Note</th>
    </tr></thead>
    <tbody>
      <tr data-id="a" data-href="/a"><td>Ada</td><td>2</td><td>Open</td><td><strong>first</strong></td></tr>
      <tr data-id="b" data-href="/b"><td>Lin</td><td>3</td><td>Done</td><td data-editable="false">locked</td></tr>
    </tbody>
  </table>`;
  document.body.appendChild(el);
  await tick();
  const events: any[] = [];
  el.addEventListener('cell-edit', (event) => events.push((event as CustomEvent).detail));
  const cell = (row: number, col: number) => el.querySelectorAll('tbody tr')[row].querySelectorAll('td')[col] as HTMLTableCellElement;
  const key = (target: Element, name: string, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
  return { el, events, cell, key };
}

afterEach(() => { document.body.innerHTML = ''; });

describe('ui-data-table editing', () => {
  it('marks editable cells, with one Tab stop among them', async () => {
    const { el, cell } = await mount();
    const editable = Array.from(el.querySelectorAll('td[data-editable-cell]'));
    expect(editable).toEqual([cell(0, 1), cell(0, 2), cell(0, 3), cell(1, 1), cell(1, 2)]);
    expect(editable.map((c) => c.getAttribute('tabindex'))).toEqual(['0', '-1', '-1', '-1', '-1']);
    expect(cell(1, 3).hasAttribute('data-editable-cell')).toBe(false);
  });

  it('double-click edits; Enter keeps the value, fires cell-edit, and updates the text and totals', async () => {
    const { el, events, cell, key } = await mount();
    cell(0, 1).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const input = cell(0, 1).querySelector('input')!;
    expect(input.type).toBe('number');
    expect(input.value).toBe('2');
    expect(input.getAttribute('aria-label')).toBe('Qty');
    expect(document.activeElement).toBe(input);
    input.value = '10';
    key(input, 'Enter');
    expect(events).toEqual([{ rowIndex: 0, rowId: 'a', columnIndex: 1, key: 'qty', value: '10', previousValue: '2', row: { name: 'Ada', qty: '2', status: 'Open', note: 'first' } }]);
    expect(cell(0, 1).textContent).toBe('10');
    expect(document.activeElement).toBe(cell(0, 1));
    await frame();
    expect(el.getAggregates().qty.value).toBe(13);
  });

  it('Escape drops the edit, and an unchanged value fires nothing', async () => {
    const { events, cell, key } = await mount();
    cell(0, 3).focus();
    key(cell(0, 3), 'F2');
    const input = cell(0, 3).querySelector('input')!;
    input.value = 'changed';
    key(input, 'Escape');
    expect(cell(0, 3).innerHTML).toBe('<strong>first</strong>');
    key(cell(0, 3), 'Enter');
    key(cell(0, 3).querySelector('input')!, 'Enter');
    expect(events).toEqual([]);
  });

  it('keeps the markup around a single piece of text', async () => {
    const { cell, key } = await mount();
    key(cell(0, 3), 'Enter');
    const input = cell(0, 3).querySelector('input')!;
    input.value = 'second';
    key(input, 'Enter');
    expect(cell(0, 3).innerHTML).toBe('<strong>second</strong>');
  });

  it('a prevented cell-edit leaves the cell as it was (the app updates it itself)', async () => {
    const { el, cell, key } = await mount();
    el.addEventListener('cell-edit', (event) => event.preventDefault());
    key(cell(0, 1), 'Enter');
    const input = cell(0, 1).querySelector('input')!;
    input.value = '99';
    key(input, 'Enter');
    expect(cell(0, 1).textContent).toBe('2');
  });

  it('a select editor offers the column options', async () => {
    const { events, cell, key } = await mount();
    key(cell(0, 2), 'Enter');
    const select = cell(0, 2).querySelector('select')!;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(['Open', 'Done']);
    select.value = 'Done';
    key(select, 'Enter');
    expect(events.at(-1).value).toBe('Done');
    expect(cell(0, 2).textContent).toBe('Done');
  });

  it('Tab keeps the edit and moves to the next editable cell; arrows move between cells', async () => {
    const { el, cell, key } = await mount();
    key(cell(0, 3), 'Enter');
    const input = cell(0, 3).querySelector('input')!;
    input.value = 'x';
    key(input, 'Tab');
    expect(cell(0, 3).textContent).toBe('x');
    expect(document.activeElement).toBe(cell(1, 1));
    key(cell(1, 1), 'ArrowRight');
    expect(document.activeElement).toBe(cell(1, 2));
    key(cell(1, 2), 'ArrowUp');
    expect(document.activeElement).toBe(cell(0, 2));
    expect(Array.from(el.querySelectorAll('td[data-editable-cell][tabindex="0"]'))).toEqual([cell(0, 2)]);
  });

  it('clicking an editable cell neither selects the row nor follows its link', async () => {
    const { el, cell } = await mount({ selectable: '' });
    const navigations: string[] = [];
    el.addEventListener('navigate', (event) => {
      event.preventDefault();
      navigations.push((event as CustomEvent).detail.href);
    });
    cell(0, 1).click();
    expect(el.querySelector('tr[data-selected="true"]')).toBeNull();
    expect(navigations).toEqual([]);
    expect(document.activeElement).toBe(cell(0, 1));
    // The same row's other cells still work as before (selecting the row, or following its link).
    cell(0, 0).click();
    expect(navigations.length + el.querySelectorAll('tr[data-selected="true"]').length).toBeGreaterThan(0);
  });

  it('typing a space in the editor does not select the row', async () => {
    const { el, cell, key } = await mount({ selectable: '' });
    key(cell(0, 3), 'Enter');
    const input = cell(0, 3).querySelector('input')!;
    key(input, ' ');
    expect(el.querySelector('tr[data-selected="true"]')).toBeNull();
  });

  it('a filter waits for the edit to end, then sees the new value', async () => {
    const { el, cell, key } = await mount();
    key(cell(0, 3), 'Enter');
    el.setAttribute('filter-query', 'first');
    await frame();
    expect(cell(0, 3).querySelector('input')).not.toBeNull();
    const input = cell(0, 3).querySelector('input')!;
    input.value = 'renamed';
    key(input, 'Enter');
    await frame();
    expect((el.querySelector('tbody tr') as HTMLElement).hidden).toBe(true);
  });

  it('editCell starts an edit from code', async () => {
    const { el, cell } = await mount();
    expect(el.editCell(1, 'qty')).toBe(true);
    expect(cell(1, 1).querySelector('input')).not.toBeNull();
    expect(el.editCell(1, 'note')).toBe(false);
  });
});
