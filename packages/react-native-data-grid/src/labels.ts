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
  /** `{column}`, `{value}`, `{count}` */
  group: string;
  groupBy: string;
  openAll: string;
  closeAll: string;
  /** `{row}` is the row's first text. */
  openRow: string;
  closeRow: string;
  views: string;
  viewName: string;
  saveView: string;
  /** `{view}` */
  removeView: string;

  copy: string;
  cut: string;
  paste: string;
  clearCells: string;
  fillDown: string;
  fillAcross: string;
  wholeRow: string;
  wholeColumn: string;
  edit: string;
  undo: string;
  redo: string;
  cellMenu: string;
  /** `{rows}`, `{columns}` */
  cellsSelected: string;
  /** `{count}` */
  copied: string;
  copyFailed: string;
  pasteFailed: string;
  nothingToPaste: string;
  tooMany: string;
  notLoaded: string;
  /** `{count}` */
  cellsSkipped: string;
  readOnly: string;
  /** `{count}` */
  noRoom: string;
  /** `{reason}` */
  notSaved: string;
  /** `{reason}` */
  notChanged: string;
  invalid: string;
  invalidChoice: string;
  required: string;
  noValue: string;
  previousMonth: string;
  nextMonth: string;
  date: string;
  rangeStart: string;
  rangeEnd: string;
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
  group: '{column}: {value}, rows: {count}',
  groupBy: 'Group by this column',
  openAll: 'Open all',
  closeAll: 'Close all',
  openRow: 'Open {row}',
  closeRow: 'Close {row}',
  views: 'Views',
  viewName: 'Name of the view',
  saveView: 'Save',
  removeView: 'Remove {view}',

  copy: 'Copy',
  cut: 'Cut',
  paste: 'Paste',
  clearCells: 'Clear cells',
  fillDown: 'Fill down',
  fillAcross: 'Fill across',
  wholeRow: 'Select the whole row',
  wholeColumn: 'Select the whole column',
  edit: 'Edit',
  undo: 'Undo',
  redo: 'Redo',
  cellMenu: 'Cell options',
  cellsSelected: '{rows} × {columns} cells',
  copied: 'Copied cells: {count}',
  copyFailed: 'Could not copy',
  pasteFailed: 'Could not paste',
  nothingToPaste: 'Nothing to paste',
  tooMany: 'Too many cells at once',
  notLoaded: 'Some of these rows are not loaded yet',
  cellsSkipped: 'Cells left as they were: {count}',
  readOnly: 'This cell cannot be changed',
  noRoom: 'Rows that did not fit: {count}',
  notSaved: 'Not saved: {reason}',
  notChanged: 'Not changed: {reason}',
  invalid: 'This does not fit here',
  invalidChoice: 'This is not one of the choices',
  required: 'This cannot be empty',
  noValue: 'Empty',
  previousMonth: 'Previous month',
  nextMonth: 'Next month',
  date: 'Date',
  rangeStart: 'Start of the selection',
  rangeEnd: 'End of the selection',
};

export const fill = (label: string, values: Record<string, string | number>) => label.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
