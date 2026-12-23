import React from 'react';

import '@editora/ui-core/data-table';
import {
  createUIElement,
  useForwardedHostRef,
  useIsomorphicLayoutEffect,
  useNavigateBridge,
  type ComponentNavigateDetail
} from './_internals';
import { useNavigationContext } from './NavigationProvider';

export type DataTableSortDirection = 'asc' | 'desc';
export type DataTableState = 'idle' | 'loading' | 'error' | 'success';

export type DataTableSortChangeDetail = {
  columnIndex: number;
  key: string;
  direction: DataTableSortDirection;
  page: number;
};

export type DataTableRowSelectDetail = {
  index: number;
  selected: boolean;
  indices: number[];
  rows: Record<string, string>[];
  /** `data-id` of each selected row (rows without one are left out). */
  ids: string[];
  /** `data-id` of the row that was clicked. */
  id?: string;
  page: number;
};

export type DataTablePageChangeDetail = {
  page: number;
  count: number;
  pageSize: number;
  total: number;
  start: number;
  end: number;
};

export type DataTableFilterChangeDetail = {
  query: string;
  filters: string;
  total: number;
  filtered: number;
  page: number;
  count: number;
};

export type DataTableColumnResizeDetail = {
  columnIndex: number;
  key: string;
  width: number;
};

export type DataTableVirtualRangeChangeDetail = {
  start: number;
  end: number;
  visible: number;
  total: number;
};

export type DataTableColumnOrderChangeDetail = {
  sourceIndex: number;
  targetIndex: number;
  order: string;
  keys: string[];
};

export type DataTableFilterRule = {
  column: string | number;
  op?:
    | 'contains'
    | 'equals'
    | 'neq'
    | 'startsWith'
    | 'endsWith'
    | 'in'
    | 'gt'
    | 'gte'
    | 'lt'
    | 'lte'
    | 'between'
    | 'empty'
    | 'notEmpty';
  value?: string | number | Array<string | number>;
};

export type DataTableBulkClearDetail = {
  count: number;
  page: number;
};

/** A row link (`<tr data-href>`) being followed. `row` maps column keys to cell text. */
export type DataTableRowNavigateDetail = ComponentNavigateDetail<{ rowId?: string; row: Record<string, string> }>;

/** Which rows an export takes: those passing the filter (default), all, the selected ones, or the current page. */
export type DataTableExportRows = 'filtered' | 'all' | 'selected' | 'page';

export type DataTableExportOptions = {
  rows?: DataTableExportRows;
  /** `'visible'` (default) leaves out hidden columns; `'all'` includes them. */
  columns?: 'visible' | 'all';
};

export type DataTableCsvOptions = DataTableExportOptions & {
  /** Include the header row. Default true. */
  header?: boolean;
  /** Field separator. Default `','`. */
  delimiter?: string;
  /** Prefix cells that would run as spreadsheet formulas with `'` (CSV injection). Default true. */
  escapeFormulas?: boolean;
};

export type DataTableExportData = {
  keys: string[];
  headers: string[];
  rows: string[][];
};

/** An edit kept in a cell of a column with `data-editable` on its header. */
export type DataTableCellEditDetail = {
  rowIndex: number;
  /** The row's `data-id` (or `data-row-id`, or `id`). */
  rowId?: string;
  columnIndex: number;
  /** The column's key (`data-key`, else from the header text). */
  key: string;
  value: string;
  previousValue: string;
  /** The row's values before the edit, by column key. */
  row: Record<string, string>;
};

/** A row's detail row (`<tr data-detail-row>` after it) was opened or closed. */
export type DataTableRowToggleDetail = {
  rowIndex: number;
  rowId?: string;
  expanded: boolean;
};

/** A footer total: set with `data-aggregate` on a column's header. */
export type DataTableAggregate = 'sum' | 'avg' | 'min' | 'max' | 'count';

export type DataTableAggregateValue = {
  type: DataTableAggregate;
  /** The total, or null when no row has a number in the column. */
  value: number | null;
  /** The total as shown in the footer. */
  text: string;
};

/** What `ref` gives you: the element, with methods to export what the table shows. Use `useRef<DataTableElement>(null)`. */
export interface DataTableElement extends HTMLElement {
  /** The table as data (column order, sort and filter as shown), for an Excel library or your own exporter. */
  getExportData(options?: DataTableExportOptions): DataTableExportData;
  /** The table as CSV text. */
  toCsv(options?: DataTableCsvOptions): string;
  /** Downloads the table as a CSV file that Excel opens as UTF-8. False where there is no browser. */
  exportCsv(filename?: string, options?: DataTableCsvOptions): boolean;
  /** The footer totals by column key, for the rows that pass the filter. */
  getAggregates(): Record<string, DataTableAggregateValue>;
  /** Starts editing a cell from code. False when that cell is not editable. */
  editCell(rowIndex: number, column: string | number): boolean;
  /** Opens or closes a row's detail row (toggles when `open` is left out). False when the row has none. */
  toggleRow(rowIndex: number, open?: boolean): boolean;
  expandAllRows(): void;
  collapseAllRows(): void;
}

export type DataTableProps = React.HTMLAttributes<HTMLElement> & {
  children?: React.ReactNode;
  sortable?: boolean;
  selectable?: boolean;
  multiSelect?: boolean;
  shape?: 'default' | 'square' | 'soft';
  variant?: 'default' | 'flat' | 'contrast';
  elevation?: 'default' | 'none' | 'low' | 'high';
  striped?: boolean;
  hover?: boolean;
  compact?: boolean;
  /**
   * `auto`: columns take the width their content needs instead of an equal share (the default,
   * `fixed`). Ignored with resizable columns or virtualized rows, which need fixed widths.
   */
  layout?: 'fixed' | 'auto';
  bordered?: boolean;
  stickyHeader?: boolean;
  stickyFooter?: boolean;
  loading?: boolean;
  state?: DataTableState;
  stateText?: string;
  headless?: boolean;
  hideSummary?: boolean;
  emptyText?: string;
  page?: number;
  pageSize?: number;
  paginationId?: string;
  filterQuery?: string;
  filterColumn?: string | number;
  filterRules?: DataTableFilterRule[];
  columnOrder?: string;
  pinColumns?: string | { left?: Array<string | number>; right?: Array<string | number> };
  draggableColumns?: boolean;
  resizableColumns?: boolean;
  bulkActionsLabel?: string;
  /** Text in the footer totals row's label cell (columns with `data-aggregate` on their header). Default `'Total'`. */
  aggregateLabel?: string;
  bulkClearLabel?: string;
  virtualize?: boolean;
  rowHeight?: number;
  overscan?: number;
  /**
   * The rows passed in are the current page, already sorted and filtered by the server: the table
   * shows them as they are and still reports sort, filter and page changes for you to fetch the
   * next set. Use with `totalRows`.
   */
  serverSide?: boolean;
  /** With `serverSide`: the number of rows in the whole result, for the summary and paging. */
  totalRows?: number;
  /**
   * With `virtualize`, `serverSide` and `totalRows`: where in the whole the first of the rows passed in is (0-based).
   * The table makes room for the rows that are not there, and `onVirtualRangeChange` says which to pass in as it is
   * scrolled. `useVirtualRows` does this for rows held in memory.
   */
  rowOffset?: number;
  /** Columns to hide, by key (`data-key` or header text) or 0-based index. */
  hiddenColumns?: Array<string | number>;
  /**
   * Runs before a row link (`<tr data-href>`) is followed. Call `detail.preventDefault()` to route it
   * yourself; a surrounding NavigationProvider does this for every component at once.
   */
  onNavigate?: (detail: DataTableRowNavigateDetail) => void;
  onSortChange?: (detail: DataTableSortChangeDetail) => void;
  onRowSelect?: (detail: DataTableRowSelectDetail) => void;
  onPageChange?: (detail: DataTablePageChangeDetail) => void;
  onFilterChange?: (detail: DataTableFilterChangeDetail) => void;
  onColumnResize?: (detail: DataTableColumnResizeDetail) => void;
  onVirtualRangeChange?: (detail: DataTableVirtualRangeChangeDetail) => void;
  onColumnOrderChange?: (detail: DataTableColumnOrderChangeDetail) => void;
  /**
   * An edit was kept in a cell of a column with `data-editable`. With this handler the table leaves the cell to
   * React: update your data and the new value renders. Without it, the table writes the value into the cell.
   */
  onCellEdit?: (detail: DataTableCellEditDetail) => void;
  /** A row's detail row was opened or closed (its `[data-row-toggle]`, or `toggleRow()`). */
  onRowToggle?: (detail: DataTableRowToggleDetail) => void;
  onBulkClear?: (detail: DataTableBulkClearDetail) => void;
};

export const DataTable = React.forwardRef<HTMLElement, DataTableProps>(function DataTable(props, forwardedRef) {
  const {
    sortable,
    selectable,
    multiSelect,
    shape,
    variant,
    elevation,
    striped,
    hover,
    compact,
    layout,
    bordered,
    stickyHeader,
    stickyFooter,
    loading,
    state,
    stateText,
    headless,
    hideSummary,
    emptyText,
    page,
    pageSize,
    paginationId,
    filterQuery,
    filterColumn,
    filterRules,
    columnOrder,
    pinColumns,
    draggableColumns,
    resizableColumns,
    bulkActionsLabel,
    aggregateLabel,
    bulkClearLabel,
    virtualize,
    rowHeight,
    overscan,
    serverSide,
    totalRows,
    rowOffset,
    hiddenColumns,
    onNavigate,
    onSortChange,
    onRowSelect,
    onPageChange,
    onFilterChange,
    onColumnResize,
    onVirtualRangeChange,
    onColumnOrderChange,
    onCellEdit,
    onRowToggle,
    onBulkClear,
    children,
    ...rest
  } = props;

  const ref = useForwardedHostRef<HTMLElement>(forwardedRef);
  useNavigateBridge(ref, onNavigate, useNavigationContext());

  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onSortHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableSortChangeDetail>).detail;
      if (detail) onSortChange?.(detail);
    };

    const onRowHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableRowSelectDetail>).detail;
      if (detail) onRowSelect?.(detail);
    };

    const onPageHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTablePageChangeDetail>).detail;
      if (detail) onPageChange?.(detail);
    };

    const onFilterHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableFilterChangeDetail>).detail;
      if (detail) onFilterChange?.(detail);
    };

    const onColumnResizeHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableColumnResizeDetail>).detail;
      if (detail) onColumnResize?.(detail);
    };

    const onVirtualRangeHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableVirtualRangeChangeDetail>).detail;
      if (detail) onVirtualRangeChange?.(detail);
    };

    const onColumnOrderHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableColumnOrderChangeDetail>).detail;
      if (detail) onColumnOrderChange?.(detail);
    };

    const onCellEditHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableCellEditDetail>).detail;
      if (!detail || !onCellEdit) return;
      // React owns the cells: the app's data decides what they show.
      event.preventDefault();
      onCellEdit(detail);
    };

    const onRowToggleHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableRowToggleDetail>).detail;
      if (detail) onRowToggle?.(detail);
    };

    const onBulkClearHandler = (event: Event) => {
      const detail = (event as CustomEvent<DataTableBulkClearDetail>).detail;
      if (detail) onBulkClear?.(detail);
    };

    el.addEventListener('sort-change', onSortHandler as EventListener);
    el.addEventListener('row-select', onRowHandler as EventListener);
    el.addEventListener('page-change', onPageHandler as EventListener);
    el.addEventListener('filter-change', onFilterHandler as EventListener);
    el.addEventListener('column-resize', onColumnResizeHandler as EventListener);
    el.addEventListener('virtual-range-change', onVirtualRangeHandler as EventListener);
    el.addEventListener('column-order-change', onColumnOrderHandler as EventListener);
    el.addEventListener('bulk-clear', onBulkClearHandler as EventListener);
    el.addEventListener('cell-edit', onCellEditHandler as EventListener);
    el.addEventListener('row-toggle', onRowToggleHandler as EventListener);
    return () => {
      el.removeEventListener('row-toggle', onRowToggleHandler as EventListener);
      el.removeEventListener('cell-edit', onCellEditHandler as EventListener);
      el.removeEventListener('sort-change', onSortHandler as EventListener);
      el.removeEventListener('row-select', onRowHandler as EventListener);
      el.removeEventListener('page-change', onPageHandler as EventListener);
      el.removeEventListener('filter-change', onFilterHandler as EventListener);
      el.removeEventListener('column-resize', onColumnResizeHandler as EventListener);
      el.removeEventListener('virtual-range-change', onVirtualRangeHandler as EventListener);
      el.removeEventListener('column-order-change', onColumnOrderHandler as EventListener);
      el.removeEventListener('bulk-clear', onBulkClearHandler as EventListener);
    };
  }, [
    onSortChange,
    onRowSelect,
    onPageChange,
    onFilterChange,
    onColumnResize,
    onVirtualRangeChange,
    onColumnOrderChange,
    onBulkClear,
    onCellEdit,
    onRowToggle
  ]);

  const filtersAttr =
    filterRules && filterRules.length
      ? (() => {
          try {
            return JSON.stringify(filterRules);
          } catch {
            return undefined;
          }
        })()
      : undefined;

  const pinColumnsAttr =
    typeof pinColumns === 'string'
      ? pinColumns.trim() || undefined
      : pinColumns && typeof pinColumns === 'object'
        ? (() => {
            try {
              return JSON.stringify(pinColumns);
            } catch {
              return undefined;
            }
          })()
        : undefined;

  return createUIElement(
    'ui-data-table',
    {
      ref,
      ...rest,
      ...(sortable ? { sortable: '' } : {}),
      ...(selectable ? { selectable: '' } : {}),
      ...(multiSelect ? { 'multi-select': '' } : {}),
      ...(shape && shape !== 'default' ? { shape } : {}),
      ...(variant && variant !== 'default' ? { variant } : {}),
      ...(elevation && elevation !== 'default' ? { elevation } : {}),
      ...(striped ? { striped: '' } : {}),
      ...(hover ? { hover: '' } : {}),
      ...(compact ? { compact: '' } : {}),
      ...(layout === 'auto' ? { layout: 'auto' } : {}),
      ...(bordered ? { bordered: '' } : {}),
      ...(stickyHeader ? { 'sticky-header': '' } : {}),
      ...(stickyFooter ? { 'sticky-footer': '' } : {}),
      ...(loading ? { loading: '' } : {}),
      ...(state && state !== 'idle' ? { state } : {}),
      ...(stateText ? { 'state-text': stateText } : {}),
      ...(headless ? { headless: '' } : {}),
      ...(hideSummary ? { 'hide-summary': '' } : {}),
      ...(emptyText ? { 'empty-text': emptyText } : {}),
      ...(typeof page === 'number' && Number.isFinite(page) ? { page: String(page) } : {}),
      ...(typeof pageSize === 'number' && Number.isFinite(pageSize) ? { 'page-size': String(pageSize) } : {}),
      ...(paginationId ? { 'pagination-id': paginationId } : {}),
      ...(typeof filterQuery === 'string' ? { 'filter-query': filterQuery } : {}),
      ...(typeof filterColumn === 'number' && Number.isFinite(filterColumn)
        ? { 'filter-column': String(filterColumn) }
        : typeof filterColumn === 'string' && filterColumn.trim()
          ? { 'filter-column': filterColumn }
          : {}),
      ...(filtersAttr ? { filters: filtersAttr } : {}),
      ...(columnOrder ? { 'column-order': columnOrder } : {}),
      ...(pinColumnsAttr ? { 'pin-columns': pinColumnsAttr } : {}),
      ...(draggableColumns ? { 'draggable-columns': '' } : {}),
      ...(resizableColumns ? { 'resizable-columns': '' } : {}),
      ...(bulkActionsLabel ? { 'bulk-actions-label': bulkActionsLabel } : {}),
      ...(aggregateLabel !== undefined ? { 'aggregate-label': aggregateLabel } : {}),
      ...(bulkClearLabel ? { 'bulk-clear-label': bulkClearLabel } : {}),
      ...(virtualize ? { virtualize: '' } : {}),
      ...(typeof rowHeight === 'number' && Number.isFinite(rowHeight) ? { 'row-height': String(rowHeight) } : {}),
      ...(typeof overscan === 'number' && Number.isFinite(overscan) ? { overscan: String(overscan) } : {}),
      ...(serverSide ? { 'server-side': '' } : {}),
      ...(typeof totalRows === 'number' && Number.isFinite(totalRows) ? { 'total-rows': String(totalRows) } : {}),
      ...(typeof rowOffset === 'number' && Number.isFinite(rowOffset) ? { 'row-offset': String(rowOffset) } : {}),
      ...(hiddenColumns && hiddenColumns.length ? { 'hidden-columns': hiddenColumns.map(String).join(',') } : {})
    },
    children
  );
});

DataTable.displayName = 'DataTable';

export type UseVirtualRowsOptions = {
  /** The height of every row in pixels. Default 44. */
  rowHeight?: number;
  /** Rows kept ready above and below the ones on screen. Default 6. */
  overscan?: number;
};

/**
 * Only the rows on screen are rendered: for tables of tens of thousands of rows. Sort and filter the data before passing
 * it in, and give each `<tr>` a `key`, and a `data-id` if rows can be selected.
 *
 * ```tsx
 * const { visibleRows, tableProps } = useVirtualRows(orders);
 * <DataTable {...tableProps}><table>…<tbody>{visibleRows.map((order) => <tr key={order.id}>…</tr>)}</tbody></table></DataTable>
 * ```
 */
export function useVirtualRows<T>(rows: readonly T[], { rowHeight = 44, overscan = 6 }: UseVirtualRowsOptions = {}) {
  const [range, setRange] = React.useState({ start: 0, end: 20 + overscan });
  const onVirtualRangeChange = React.useCallback(({ start, end }: DataTableVirtualRangeChangeDetail) => {
    setRange((last) => (last.start === start && last.end === end + 1 ? last : { start, end: end + 1 }));
  }, []);
  // After a filter there may be fewer rows than where the last range began.
  const rowOffset = Math.min(range.start, Math.max(0, rows.length - 1));
  return {
    visibleRows: rows.slice(rowOffset, Math.max(range.end, rowOffset + 1)),
    rowOffset,
    tableProps: {
      virtualize: true,
      serverSide: true,
      totalRows: rows.length,
      rowOffset,
      rowHeight,
      overscan,
      onVirtualRangeChange
    }
  };
}

export default DataTable;
