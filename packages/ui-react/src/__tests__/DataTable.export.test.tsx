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
});
