import type { ReactNode } from 'react';

export type ColumnType = 'text' | 'number' | 'date' | 'boolean' | 'select';
export type Pin = 'start' | 'end';
export type TotalKind = 'sum' | 'average' | 'min' | 'max' | 'count';

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface DataGridColumn<Row> {
  id: string;
  /** Default: the id. */
  title?: string;
  /** Default 140. Grows with the text size of the phone. */
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  /** Keeps the column on screen at the side where a line starts or ends. */
  pin?: Pin;
  /** Default: numbers at the end, yes and no in the center, everything else at the start. */
  align?: 'start' | 'center' | 'end';
  /** How values are shown, sorted and filtered. Default `text`. */
  type?: ColumnType;
  /** Default: the row's property with the column's id. Dates: a `Date`, an ISO text or milliseconds. */
  value?: (row: Row) => unknown;
  /** Options of `Intl.NumberFormat` or `Intl.DateTimeFormat`, or a function. */
  format?: Intl.NumberFormatOptions | Intl.DateTimeFormatOptions | ((value: any, row: Row) => string);
  /** The choices of a `select` column, in the order they sort. */
  options?: readonly (string | SelectOption)[];
  /** Draws the cell instead of its text. Screen readers still get the text. */
  renderCell?: (row: Row, rowIndex: number) => ReactNode;
  /** `renderCell` has buttons of its own. Screen readers then go into the cell instead of reading its text. */
  interactive?: boolean;
  /** Style of a cell's text, such as a color for negative numbers. Keep the objects: new ones are slower. */
  cellStyle?: (row: Row) => object | undefined;
  /** Shown in the totals row. A function gets every row that passes the filters. */
  total?: TotalKind | ((rows: readonly Row[]) => string | number | null);
  /** Order of two values, instead of the order of the type. Empty values are always last. */
  compare?: (a: any, b: any) => number;
  /** `false` turns it off for this column. */
  sortable?: boolean;
  filterable?: boolean;
  searchable?: boolean;
  resizable?: boolean;
  /** `false`: people cannot group by it. */
  groupable?: boolean;
  /** What rows are put together by, instead of the text of the cell: the month of a date, say. */
  groupText?: (row: Row) => string;
  /** Long texts go on in the next line, and the row gets taller. A number is the most lines a cell has. */
  wrap?: boolean | number;
  /** How many columns the cell takes, itself included. It ends where pinned columns begin or end. */
  span?: (row: Row) => number;
  /** Cells below each other with the same text are drawn as one. A function decides for two rows. */
  mergeRows?: boolean | ((above: Row, below: Row) => boolean);
  /** `false` leaves it out of CSV and Excel files, such as a column of buttons. */
  exportable?: boolean;
  /** `false`: people cannot hide it. */
  hideable?: boolean;

  /** People can change the cells. A function decides for each row. The grid needs `onChange` for it. */
  editable?: boolean | ((row: Row) => boolean);
  /** For a column with `value`: a copy of the row with another value. Without it, the property with the column's id is set. */
  setValue?: (row: Row, value: any) => Row;
  /** What a typed or pasted text means, instead of the reading by type. `undefined`: nothing this column can use. */
  parse?: (text: string, row: Row) => unknown;
  /** Why a value cannot be saved, or nothing. Asked for typed, pasted and filled values. */
  validate?: (value: any, row: Row) => string | null | undefined | false;
  /** The cell cannot be empty. */
  required?: boolean;
  /** For the text field: `keyboardType`, `autoCapitalize`, `maxLength` and other properties of `TextInput`. */
  input?: Readonly<Record<string, unknown>>;
}

/** One cell that got another value. */
export interface CellChange {
  rowKey: RowKey;
  columnId: string;
  before: unknown;
  after: unknown;
}
export type ChangeSource = 'edit' | 'paste' | 'cut' | 'clear' | 'fill' | 'undo' | 'redo';

export interface GridClipboard {
  read: () => Promise<string>;
  write: (text: string) => Promise<unknown>;
}

/** A cell: the place of its row among those shown, and the id of its column. */
export interface CellSpot {
  row: number;
  column: string;
}

export interface SortRule {
  id: string;
  descending?: boolean;
}

/**
 * What a column lets through. Plain data, so it can be stored or sent to a server.
 * `contains` for text, `min` and `max` for numbers and dates (dates as `YYYY-MM-DD`, both included), `is` for choices.
 */
export interface ColumnFilter {
  contains?: string;
  min?: number | string;
  max?: number | string;
  is?: readonly (string | number | boolean)[];
}
export type Filters = Readonly<Record<string, ColumnFilter>>;

/** What people changed about the columns. Plain data, so it can be stored. */
export interface ColumnLayout {
  order?: readonly string[];
  widths?: Readonly<Record<string, number>>;
  hidden?: readonly string[];
  pins?: Readonly<Record<string, Pin | 'none'>>;
}

export type RowKey = string | number;

/** What is open. Plain data, so it can be stored. */
export interface ExpandedState {
  /** Whether groups are open that are not in `otherGroups`. Default `true`. */
  groups?: boolean;
  otherGroups?: readonly string[];
  /** Whether rows with rows below them are open that are not in `otherRows`. Default `false`. */
  rows?: boolean;
  otherRows?: readonly RowKey[];
  /** Rows whose detail is open. */
  details?: readonly RowKey[];
}

/** Colors for cells with certain values. Plain data, so it can be stored. */
export type ColorRule = { column: string } & (
  | {
      /** Like a filter: `{ max: 0 }`, `{ is: ['Late'] }`, `{ contains: 'urgent' }`. */
      when: ColumnFilter;
      background?: string;
      /** Default: black or white, whichever can be read on `background`. */
      color?: string;
      bold?: boolean;
      /** The whole row, not only the cell. */
      row?: boolean;
    }
  /** From the smallest value to the largest: two colors, or three. */
  | { scale: readonly [string, string] | readonly [string, string, string]; min?: number | string; max?: number | string }
  /** A bar behind the number, as long as the number is large. */
  | { bar: string; min?: number | string; max?: number | string }
);

/** How people look at the rows. Plain data, so it can be stored. */
export interface GridView {
  sort?: readonly SortRule[];
  filters?: Filters;
  search?: string;
  layout?: ColumnLayout;
  groupBy?: readonly string[];
}
export interface SavedView extends GridView {
  name: string;
}
