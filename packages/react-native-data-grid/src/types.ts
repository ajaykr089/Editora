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
  /** `false`: people cannot hide it. */
  hideable?: boolean;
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
