---
title: DataTable
description: Rich table wrapper for pagination, filtering, selection, virtualization, and enterprise data workflows.
sidebar_label: DataTable
---

# DataTable

`DataTable` wraps `ui-data-table`. Like `Table`, it expects real HTML table markup as `children`. The React wrapper adds the event and attribute bridge for sorting, paging, filtering, virtualization, and selection.

## Basic Usage

```tsx live
function UsersTable() {
  return (
    <ThemeProvider>
      <DataTable sortable striped hover page={1} pageSize={6}>
        <table>
          <thead>
            <tr>
              <th data-key="name">Name</th>
              <th data-key="email">Email</th>
              <th data-key="status">Status</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Ava Johnson</td>
              <td>ava@acme.com</td>
              <td><Badge tone="success" variant="soft">Active</Badge></td>
            </tr>
          </tbody>
        </table>
      </DataTable>
    </ThemeProvider>
  );
}
```

## Core Props

| Prop | Type | Description |
|------|------|-------------|
| `sortable` | `boolean` | Enable sorting |
| `selectable` | `boolean` | Enable row selection |
| `multiSelect` | `boolean` | Allow multi-select |
| `shape` | `'default' \| 'square' \| 'soft'` | Surface shape |
| `variant` | `'default' \| 'flat' \| 'contrast'` | Surface variant |
| `elevation` | `'default' \| 'none' \| 'low' \| 'high'` | Elevation token |
| `striped` | `boolean` | Zebra-strip rows |
| `hover` | `boolean` | Hover feedback |
| `compact` | `boolean` | Compact density |
| `bordered` | `boolean` | Stronger borders |
| `stickyHeader` | `boolean` | Sticky header |
| `stickyFooter` | `boolean` | Sticky footer |
| `loading` | `boolean` | Loading flag |
| `state` | `'idle' \| 'loading' \| 'error' \| 'success'` | Visual state |
| `stateText` | `string` | State label |
| `headless` | `boolean` | Remove default styling |
| `hideSummary` | `boolean` | Hide summary footer |
| `emptyText` | `string` | Empty-state copy |
| `page` | `number` | Current page |
| `pageSize` | `number` | Page size |
| `paginationId` | `string` | Pagination target id |
| `filterQuery` | `string` | Global search query |
| `filterColumn` | `string \| number` | Focus a single filter column |
| `filterRules` | `DataTableFilterRule[]` | Structured filters |
| `columnOrder` | `string` | Column order serialization |
| `pinColumns` | `string \| { left?: Array<string \| number>; right?: Array<string \| number> }` | Pinned columns |
| `draggableColumns` | `boolean` | Drag-reorder headers |
| `resizableColumns` | `boolean` | Resize columns |
| `bulkActionsLabel` | `string` | Bulk action label |
| `bulkClearLabel` | `string` | Bulk clear label |
| `virtualize` | `boolean` | Lay out and paint only the rows on screen; the others stay in the page, hidden |
| `rowOffset` | `number` | With `virtualize`, `serverSide` and `totalRows`: where the first row passed in is in the whole. See [Very long tables](#very-long-tables) |
| `rowHeight` | `number` | Virtual row height |
| `overscan` | `number` | Virtual overscan window |
| `serverSide` | `boolean` | The rows are the current page, sorted and filtered by your server (see below) |
| `totalRows` | `number` | With `serverSide`: rows in the whole result, for the summary and paging |
| `hiddenColumns` | `Array<string \| number>` | Columns to hide, by key or 0-based index |

## Events

| Prop | Detail |
|------|--------|
| `onSortChange` | `columnIndex`, `key`, `direction`, `page` |
| `onRowSelect` | `index`, `selected`, `indices`, `rows`, `page` |
| `onPageChange` | `page`, `count`, `pageSize`, `total`, `start`, `end` |
| `onFilterChange` | `query`, `filters`, `total`, `filtered`, `page`, `count` |
| `onColumnResize` | `columnIndex`, `key`, `width` |
| `onVirtualRangeChange` | `start`, `end`, `visible`, `total` |
| `onColumnOrderChange` | `sourceIndex`, `targetIndex`, `order`, `keys` |
| `onBulkClear` | `count`, `page` |
| `onCellEdit` | `rowIndex`, `rowId`, `columnIndex`, `key`, `value`, `previousValue`, `row`: an edit was kept (see [Editing cells](#editing-cells)) |
| `onRowToggle` | `rowIndex`, `rowId`, `expanded`: a detail row was opened or closed |
| `onNavigate` | `href`, `rowId`, `row`, `preventDefault()`: a row link is being followed |

## Paginated + Selectable

```tsx
<DataTable
  sortable
  selectable
  multiSelect
  page={page}
  pageSize={6}
  paginationId="users-pagination"
  onPageChange={(detail) => setPage(detail.page)}
  onRowSelect={(detail) => setSelected(detail.indices)}
>
  <table>{/* thead / tbody / tfoot */}</table>
</DataTable>
```

## Server-driven data

With `serverSide`, the table shows the rows you give it as the current page and never sorts, filters or slices them itself. It still reports `onSortChange`, `onFilterChange` and `onPageChange`, so you fetch the next page and render it; `totalRows` drives the summary ("Showing 21-40 of 312") and the pagination.

```tsx
const [query, setQuery] = React.useState({ page: 1, sort: 'name', direction: 'asc' as 'asc' | 'desc' });
const { rows, total, loading, error } = usePeople(query); // your fetching hook

<DataTable
  serverSide
  sortable
  totalRows={total}
  page={query.page}
  pageSize={20}
  paginationId="people-pagination"
  state={error ? 'error' : loading ? 'loading' : 'idle'}
  onSortChange={({ key, direction }) => setQuery((q) => ({ ...q, page: 1, sort: key, direction }))}
  onPageChange={({ page }) => setQuery((q) => ({ ...q, page }))}
>
  <table>
    <thead>
      <tr><th data-key="name">Name</th><th data-key="email">Email</th></tr>
    </thead>
    <tbody>
      {rows.map((person) => (
        <tr key={person.id} data-id={person.id} data-href={`/people/${person.id}`}>
          <td><a href={`/people/${person.id}`}>{person.name}</a></td>
          <td>{person.email}</td>
        </tr>
      ))}
    </tbody>
  </table>
</DataTable>
```

## Row links

Give a row `data-href` and clicking anywhere on it (except on a button or link inside it) follows the link; the row is reachable with Tab and Enter follows it too. Ctrl/⌘/Shift-click and middle-click open a new tab. The link goes through the same `navigate` contract as Sidebar and Breadcrumb, so a surrounding `NavigationProvider` routes it with your router, or `onNavigate` can take it over. In a `selectable` table a click selects the row, so link rows there follow their link with Enter only. Keep a real link in the row's main cell as well: screen readers announce rows as rows, not links.

## Column visibility

`hiddenColumns={['email', 3]}` hides those columns (by `data-key`, header text or index) in the header, body and footer; pair it with a menu of checkboxes to let people choose.

## Export to CSV

Export what the table shows: the column order, sort and filter as on screen, every page, without hidden columns. The ref is the element, with these methods:

```tsx
import { DataTable, type DataTableElement } from '@editora/ui-react';

const table = useRef<DataTableElement>(null);

<Button onClick={() => table.current?.exportCsv('orders.csv')}>Export CSV</Button>
<DataTable ref={table} sortable>…</DataTable>
```

- `exportCsv(filename, options)` downloads a file that Excel opens as UTF-8 (accents and non-Latin text intact).
- `toCsv(options)` returns the text; `getExportData(options)` returns `{ keys, headers, rows }` for an Excel library such as SheetJS, or your own format.
- `rows`: `'filtered'` (default), `'all'`, `'selected'` or `'page'`. `columns`: `'visible'` (default) or `'all'`. CSV also takes `delimiter` (`';'` for Excel in locales with decimal commas) and `header: false`.
- A cell's `data-export-value` is exported instead of its text (a raw number next to a formatted price); a header's `data-export-label` renames its column. Columns with `data-export="false"` (actions) and the row-checkbox column are left out.
- Cells that start with `=`, `+`, `-` or `@` are prefixed with `'` so a spreadsheet does not run them as formulas (CSV injection). Plain numbers like `-12.5` are left alone; `escapeFormulas: false` turns this off.

## Footer totals

`data-aggregate` on a column's header adds a totals row to the footer, computed over the rows that pass the filter, on every page:

```html
<th data-key="qty" data-aggregate="sum">Qty</th>
<th data-key="price" data-aggregate="avg" data-aggregate-format="currency:EUR">Price</th>
```

- `sum`, `avg`, `min`, `max` or `count` (non-empty cells).
- Numbers come from a cell's `data-value`, else its text (`€1,200.50`, `(12)`, `1.234,5` and `45%` all read as numbers).
- `data-aggregate-format`: `number` (default), `integer`, `percent` or `currency:XXX`, formatted for the page's `lang`; `data-aggregate-decimals="2"` fixes the decimals.
- The label cell says "Total" (`aggregateLabel` to change it). Your own footer rows stay; `stickyFooter` keeps the totals in view.
- A total lines up as its column does: `data-align="end"` on the header right-aligns it too.
- `ref.current.getAggregates()` returns the totals by column key. With `serverSide`, the totals cover the rows the table holds; show totals from your server in your own footer row instead.

## Editing cells

`data-editable` on a column's header makes its cells editable:

```html
<th data-key="qty" data-editable data-editor="number">Qty</th>
<th data-key="status" data-editable data-editor="select" data-options="Open, Done">Status</th>
<th data-key="note" data-editable>Note</th>
```

- Double-click a cell, or reach it with Tab (editable cells share one Tab stop; arrow keys move between them) and press Enter or F2.
- Enter keeps the edit, Escape drops it, Tab keeps it and moves to the next editable cell, and clicking elsewhere keeps it.
- `data-editor`: `text` (default), `number` or `select` with `data-options`. `data-editable="false"` on a cell keeps that one read-only.
- Clicking an editable cell does not select its row or follow the row's link.
- In React, handle `onCellEdit`: update your data and the new value renders (the table leaves the cell to React). Without the handler, and in plain HTML, the table writes the value into the cell; listen for the cancelable `cell-edit` event and call `preventDefault()` to reject a value.
- `ref.current.editCell(rowIndex, column)` starts an edit from code.

## Detail rows

A `<tr data-detail-row>` right after a row holds more about it, shown when the row is opened by a `data-row-toggle` button in the row:

```tsx
<tr data-id={order.id}>
  <td><button type="button" data-row-toggle aria-label={`Details for ${order.number}`}>▸</button></td>
  <td>{order.number}</td>
  <td>{order.total}</td>
</tr>
<tr data-detail-row>
  <td>{order.lines.map((line) => <div key={line.id}>{line.name}</div>)}</td>
</tr>
```

- The table sets the toggle's `aria-expanded` and `aria-controls`, spans the detail cell across the visible columns, and keeps the detail row under its row when sorting, filtering and paging.
- `data-expanded="true"` on a row starts it open. `ref.current.toggleRow(index, open?)`, `expandAllRows()` and `collapseAllRows()` work from code; `onRowToggle` reports each change.
- A detail row is not a row of data: it is not selected, exported, totalled or edited, and clicks inside it do not select or follow its row.
- Detail rows are not supported with `virtualize` (row heights must be equal there).

## Very long tables

`virtualize` alone hides the rows that are off screen but keeps them in the page, which is fine for a few thousand. For tens of thousands, `useVirtualRows` renders only the ones on screen:

```tsx
import { DataTable, useVirtualRows } from '@editora/ui-react';

const { visibleRows, tableProps } = useVirtualRows(orders);

<DataTable {...tableProps} selectable multiSelect onRowSelect={({ ids }) => setSelected(ids)}>
  <table>
    <thead><tr><th data-key="number">Order</th><th data-key="total">Total</th></tr></thead>
    <tbody>
      {visibleRows.map((order) => (
        <tr key={order.id} data-id={order.id}><td>{order.number}</td><td>{order.total}</td></tr>
      ))}
    </tbody>
  </table>
</DataTable>
```

- The table does not have the other rows, so sort and filter `orders` yourself; `onSortChange` says which column was clicked.
- Selection is kept by `data-id` while rows scroll away and back. A select-all checkbox covers only the rows in the page.
- Every row must be `rowHeight` pixels tall (44 by default). The browser's find-in-page sees only the rows on screen.
- Loading from a server? Pass `virtualize`, `serverSide`, `totalRows` and `rowOffset`, and fetch in `onVirtualRangeChange`.

## Notes

- Use header `th[data-key]` values so sort and order-change events carry stable keys.
- Use `Table` when you only need lightweight sorting/selection without paging or filters.
