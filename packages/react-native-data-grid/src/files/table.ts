// What goes into a file, from a grid or from rows and columns.
import { rawOf, showOf, timeOf } from '../data';
import { LABELS, type DataGridLabels } from '../labels';
import type { DataGridColumn } from '../types';
import type { DataGridState } from '../useDataGrid';
import { isEmpty } from '../values';
import { GridFileError } from './work';

/** A finished file: give it to `shareFile`, or send it to your server. */
export interface GridFile {
  name: string;
  mimeType: string;
  data: Uint8Array;
}

/** A grid from `useDataGrid`, or rows and columns. */
export type FileSource<Row> =
  | DataGridState<Row>
  | { columns: readonly DataGridColumn<Row>[]; rows: readonly Row[]; locale?: string; labels?: Partial<DataGridLabels> };

export interface TableOptions<Row> {
  /** Of the file, without its ending. Default `table`. */
  name?: string;
  /**
   * Of a grid: `shown` (default) has the rows that pass the filters, in the order of the grid, `selected` only the selected
   * ones of these. A list of your own is needed when the rows come from your server.
   */
  rows?: 'shown' | 'selected' | readonly Row[];
  /** Of a grid: `visible` (default) or `all` columns. */
  columns?: 'visible' | 'all';
  /** A row with the totals at the end. */
  totals?: boolean;
}

export interface FileColumn<Row> {
  source: DataGridColumn<Row>;
  title: string;
  width: number;
  pinned: boolean;
  align: 'start' | 'center' | 'end';
  text: (row: Row) => string;
  /** A total the app gave as text. */
  total?: string;
}

export interface Table<Row> {
  columns: FileColumn<Row>[];
  rows: readonly Row[];
  locale?: string;
  labels: DataGridLabels;
}

const NOT_LOADED = 'some rows are not loaded. Pass them all as `rows` in the options.';

export function tableOf<Row>(source: FileSource<Row>, { rows: wanted = 'shown', columns: which = 'visible', totals }: TableOptions<Row>): Table<Row> {
  const { locale } = source;
  const labels: DataGridLabels = { ...LABELS, ...source.labels };
  const kept = <Column extends { source: DataGridColumn<Row> }>(columns: readonly Column[]) => columns.filter(({ source: column }) => column.exportable !== false);
  if (!('rowAt' in source)) {
    const words = { yes: labels.yes, no: labels.no };
    return {
      locale, labels,
      rows: typeof wanted === 'string' ? source.rows : wanted,
      columns: kept(source.columns.map((column) => ({
        source: column, title: column.title ?? column.id, width: column.width ?? 140, pinned: column.pin === 'start',
        align: column.align ?? (column.type === 'number' ? 'end' : column.type === 'boolean' ? 'center' : 'start'), text: showOf(column, locale, words),
      }))),
    };
  }
  let rows: readonly Row[];
  if (typeof wanted === 'string') {
    const list: Row[] = [];
    // Also the rows in closed groups: closing one is no filter.
    const all = source.allRows();
    for (let index = 0; index < (all ? all.length : source.count); index++) {
      const row = all ? all[index].row : source.rowAt(index);
      // A file that lacks rows and does not say so is worse than none.
      if (row === undefined) throw new GridFileError(NOT_LOADED, 'not-loaded');
      if (wanted === 'shown' || source.selected.has(all ? all[index].key : source.keyAt(index)!)) list.push(row);
    }
    rows = list;
  } else rows = wanted;
  return {
    locale, labels, rows,
    columns: kept(which === 'all' ? source.allColumns : source.columns).map(({ source: column, id, title, width, pin, align, text }) => ({
      source: column, title, width, pinned: pin === 'start', align, text,
      total: totals && !column.total ? source.totalText(id) || undefined : undefined,
    })),
  };
}

/** Whether a date column shows a time, a day, or both. */
export function partsOf({ format }: DataGridColumn<any>): { day: boolean; time: boolean } {
  const { hour, minute, second, timeStyle, dayPeriod, ...rest } = (typeof format === 'object' ? format : {}) as Record<string, unknown>;
  const time = !!(hour || minute || second || timeStyle || dayPeriod);
  return { time, day: !time || !!(rest.dateStyle || rest.day || rest.month || rest.year || rest.weekday) };
}

/** What a cell holds for other programs. Dates are `Date`. */
export function valueOf<Row>({ source, text }: FileColumn<Row>, row: Row): string | number | boolean | Date | null {
  const value = rawOf(source, row);
  if (isEmpty(value)) return null;
  switch (source.type) {
    case 'number': {
      const number = typeof value === 'string' && value.trim() ? Number(value) : value;
      return typeof number === 'number' && Number.isFinite(number) ? number : String(value);
    }
    case 'date': {
      const time = timeOf(value);
      return time === null ? String(value) : new Date(time);
    }
    case 'boolean':
      return !!value;
    default:
      // The text people see: of a choice, of a format of your own, and of objects, which have none.
      return typeof source.format === 'function' || source.type === 'select' ? text(row) : value instanceof Date ? value.toISOString() : typeof value === 'object' ? text(row) : String(value);
  }
}

const two = (value: number) => String(value).padStart(2, '0');
export const clock = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;

/** A name every phone and computer can store. */
export function fileName(name: string | undefined, ending: string): string {
  const base = (name ?? 'table').replace(new RegExp(`\\.${ending}$`, 'i'), '');
  // eslint-disable-next-line no-control-regex
  const clean = base.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, '-').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 100);
  return `${clean || 'table'}.${ending}`;
}
