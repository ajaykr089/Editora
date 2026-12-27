/** Words the grid shows or a screen reader says. What stands in braces is filled in. */
export interface DataGridLabels {
  yes: string;
  no: string;
  search: string;
  clearSearch: string;
  columns: string;
  /** `{count}` */
  activeFilters: string;
  loading: string;
  empty: string;
  nothingFound: string;
  clearFilters: string;
  error: string;
  retry: string;
  moreFailed: string;
  close: string;
  back: string;
  sortAscending: string;
  sortDescending: string;
  sortAlso: string;
  sortNone: string;
  /** `{column}` */
  sortedAscending: string;
  sortedDescending: string;
  filtered: string;
  filter: string;
  contains: string;
  from: string;
  to: string;
  /** The way a date is typed: year, month, day. */
  datePattern: string;
  today: string;
  last7Days: string;
  last30Days: string;
  thisYear: string;
  invalidNumber: string;
  invalidDate: string;
  apply: string;
  clear: string;
  pin: string;
  pinStart: string;
  pinEnd: string;
  pinNone: string;
  moveBack: string;
  moveOn: string;
  narrower: string;
  wider: string;
  hide: string;
  resetColumns: string;
  /** `{column}` */
  columnMenu: string;
  selectAll: string;
  /** `{row}` is the row's first text. */
  selectRow: string;
  total: string;
  emptyCell: string;
  /** `{column}`, `{value}`, `{row}`, `{count}` */
  cell: string;
  /** `{count}` */
  rowsFound: string;
}

export const LABELS: DataGridLabels = {
  yes: 'Yes',
  no: 'No',
  search: 'Search',
  clearSearch: 'Clear search',
  columns: 'Columns',
  activeFilters: 'filters on: {count}',
  loading: 'Loading',
  empty: 'No rows',
  nothingFound: 'Nothing found',
  clearFilters: 'Clear search and filters',
  error: 'Could not load',
  retry: 'Try again',
  moreFailed: 'Could not load more',
  close: 'Close',
  back: 'Back',
  sortAscending: 'Sort ascending',
  sortDescending: 'Sort descending',
  sortAlso: 'Also sort by this column',
  sortNone: 'Do not sort',
  sortedAscending: '{column}, sorted ascending',
  sortedDescending: '{column}, sorted descending',
  filtered: 'filtered',
  filter: 'Filter',
  contains: 'Contains',
  from: 'From',
  to: 'To',
  datePattern: 'YYYY-MM-DD',
  today: 'Today',
  last7Days: 'Last 7 days',
  last30Days: 'Last 30 days',
  thisYear: 'This year',
  invalidNumber: 'This is not a number',
  invalidDate: 'Write a date like 2026-03-31',
  apply: 'Apply',
  clear: 'Clear',
  pin: 'Pin column',
  pinStart: 'Pin at the start',
  pinEnd: 'Pin at the end',
  pinNone: 'Not pinned',
  moveBack: 'Move earlier',
  moveOn: 'Move later',
  narrower: 'Narrower',
  wider: 'Wider',
  hide: 'Hide column',
  resetColumns: 'Reset columns',
  columnMenu: 'Options for {column}',
  selectAll: 'Select all rows',
  selectRow: 'Select {row}',
  total: 'Total',
  emptyCell: 'empty',
  cell: '{column}: {value}. Row {row} of {count}',
  rowsFound: 'Rows found: {count}',
};

export const fill = (label: string, values: Record<string, string | number>) => label.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
