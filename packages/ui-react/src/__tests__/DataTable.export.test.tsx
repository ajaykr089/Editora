import React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { DataTable, type DataTableElement } from '../components/DataTable';

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });

afterEach(() => { document.body.innerHTML = ''; });

describe('DataTable export through a ref', () => {
  it('gives the element with getExportData, toCsv and exportCsv', async () => {
    const ref = React.createRef<DataTableElement>();
    render(
      <DataTable ref={ref} sortable hiddenColumns={['email']}>
        <table>
          <thead><tr><th data-key="name">Name</th><th data-key="email">Email</th><th data-key="plan">Plan</th></tr></thead>
          <tbody>
            <tr><td>Kim</td><td>kim@x.io</td><td>Pro</td></tr>
            <tr><td>Ava</td><td>ava@x.io</td><td>Free, for now</td></tr>
          </tbody>
        </table>
      </DataTable>
    );
    await settle();
    expect(typeof ref.current?.exportCsv).toBe('function');
    expect(ref.current!.getExportData().keys).toEqual(['name', 'plan']);
    expect(ref.current!.toCsv()).toBe('Name,Plan\r\nKim,Pro\r\nAva,"Free, for now"');
  });

  it('shows footer totals from data-aggregate, with the aggregateLabel prop', async () => {
    const ref = React.createRef<DataTableElement>();
    const { container } = render(
      <DataTable ref={ref} aggregateLabel="Sum" filterQuery="o">
        <table>
          <thead><tr><th data-key="name">Name</th><th data-key="seats" data-aggregate="sum">Seats</th></tr></thead>
          <tbody>
            <tr><td>Kim</td><td>3</td></tr>
            <tr><td>Bo</td><td>4</td></tr>
            <tr><td>Joe</td><td>5</td></tr>
          </tbody>
        </table>
      </DataTable>
    );
    await settle();
    expect(container.querySelector('tfoot [data-aggregate-label]')?.textContent).toBe('Sum');
    expect(ref.current!.getAggregates().seats.value).toBe(9);
  });

  it('onCellEdit leaves the cell to React: the state update renders the value', async () => {
    const edits: any[] = [];
    function App() {
      const [rows, setRows] = React.useState([{ id: 'a', name: 'Kim', seats: '3' }]);
      return (
        <DataTable
          onCellEdit={(detail) => {
            edits.push(detail);
            setRows((current) => current.map((row) => (row.id === detail.rowId ? { ...row, [detail.key]: detail.value } : row)));
          }}
        >
          <table>
            <thead><tr><th data-key="name">Name</th><th data-key="seats" data-editable>Seats</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.id} data-id={row.id}><td>{row.name}</td><td>{row.seats}</td></tr>)}</tbody>
          </table>
        </DataTable>
      );
    }
    const { container } = render(<App />);
    await settle();
    const cell = container.querySelectorAll('tbody td')[1] as HTMLElement;
    await act(async () => { cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); });
    const input = cell.querySelector('input')!;
    input.value = '7';
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); });
    await settle();
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ rowId: 'a', key: 'seats', value: '7', previousValue: '3' });
    expect((container.querySelectorAll('tbody td')[1] as HTMLElement).textContent).toBe('7');
  });

  it('detail rows: onRowToggle and the row methods on the ref', async () => {
    const ref = React.createRef<DataTableElement>();
    const toggles: any[] = [];
    const { container } = render(
      <DataTable ref={ref} onRowToggle={(detail) => toggles.push(detail)}>
        <table>
          <thead><tr><th data-export="false"></th><th data-key="name">Name</th></tr></thead>
          <tbody>
            <tr data-id="k"><td><button data-row-toggle aria-label="Details for Kim">+</button></td><td>Kim</td></tr>
            <tr data-detail-row><td>Notes on Kim</td></tr>
          </tbody>
        </table>
      </DataTable>
    );
    await settle();
    const detail = container.querySelector('tr[data-detail-row]') as HTMLElement;
    expect(detail.hidden).toBe(true);
    await act(async () => { (container.querySelector('[data-row-toggle]') as HTMLButtonElement).click(); });
    expect(detail.hidden).toBe(false);
    expect(toggles).toEqual([{ rowIndex: 0, rowId: 'k', expanded: true }]);
    await act(async () => { ref.current!.collapseAllRows(); });
    expect(detail.hidden).toBe(true);
  });
});
