---
"@editora/ui-core": minor
"@editora/ui-react": minor
---

DataTable: export, footer totals, editing cells and detail rows.

- **Export:** `exportCsv(filename)` downloads what the table shows (column order, sort, filter, every page, no hidden columns) as a CSV file Excel opens as UTF-8; `toCsv()` returns the text and `getExportData()` the rows for an Excel library. Rows: filtered (default), all, selected or the current page. `data-export-value`, `data-export-label` and `data-export="false"` shape it, and cells that would run as spreadsheet formulas are defused (CSV injection).
- **Footer totals:** `data-aggregate="sum"` (or `avg`, `min`, `max`, `count`) on a column header adds a totals row over the rows that pass the filter, with `data-aggregate-format` (`currency:EUR`, `percent`, `integer`) formatted for the page's language and lined up as the column is (`data-align`); `getAggregates()` returns them; React `aggregateLabel`.
- **Editing cells:** `data-editable` on a header (`data-editor="number"` or `"select"` with `data-options`): double-click, or Enter / F2 on a focused cell; Enter keeps, Escape drops, Tab keeps and moves on; arrow keys move between editable cells, which share one Tab stop. A cancelable `cell-edit` event comes first; in React, `onCellEdit` leaves the cell to your data.
- **Detail rows:** a `<tr data-detail-row>` after a row, opened by a `data-row-toggle` button in it (`aria-expanded` and `aria-controls` are set for you); it follows its row through sorting, filtering and paging and is left out of selection, export, totals and editing. `toggleRow()`, `expandAllRows()`, `collapseAllRows()`, React `onRowToggle`.

ui-react now exports the DataTable types (`DataTableProps`, the event details, and `DataTableElement` for `useRef`). The DataTable size budget rises from 18.3 to 23.8 KB gzip for these features (22.1 KB measured).
