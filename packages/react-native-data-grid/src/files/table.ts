// What goes into a file, from a grid or from rows and columns.
import { rawOf, showOf, timeOf } from '../data';
import { LABELS, type DataGridLabels } from '../labels';
import { mix } from '../color';
import { paintersOf, rangesOf, type Painters } from '../rules';
import type { GroupNode } from '../structure';
import type { ColorRule, DataGridColumn } from '../types';
import type { DataGridState, Outline } from '../useDataGrid';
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
  | { columns: readonly DataGridColumn<Row>[]; rows: readonly Row[]; rules?: readonly ColorRule[]; locale?: string; labels?: Partial<DataGridLabels> };

export interface TableOptions<Row> {
  /** Of the file, without its ending. Default `table`. */
  name?: string;
  /**
   * Of a grid: `shown` (default) has the rows that pass the filters, in the order of the grid, `selected` only the selected
   * ones of these. Rows from your server have to be there already, or be loaded with `load`.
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

/** A group in a file. */
export interface FileGroup {
  text: string;
  depth: number;
  /** Its rows, as places in `rows`: from this one to the one before `end`. */
  from: number;
  end: number;
  /** Text of a total that the app gave, by column id. */
  total: (columnId: string) => string;
}
export interface FileBar {
  columnId: string;
  low: number;
  high: number;
  color: string;
}

export interface Table<Row> {
  columns: FileColumn<Row>[];
  rows: readonly Row[];
  groups: readonly FileGroup[];
  /** Of a tree: how deep each row is. */
  depths?: readonly number[];
  painters?: Painters<Row>;
  bars: readonly FileBar[];
  locale?: string;
  labels: DataGridLabels;
}

const NOT_LOADED = 'some rows are not loaded. Pass them all as `rows` in the options.';

export function tableOf<Row>(source: FileSource<Row>, { rows: wanted = 'shown', columns: which = 'visible', totals }: TableOptions<Row>, loaded?: Outline<Row>): Table<Row> {
  const { locale } = source;
  const labels: DataGridLabels = { ...LABELS, ...source.labels };
  const kept = <Column extends { source: DataGridColumn<Row> }>(columns: readonly Column[]) => columns.filter(({ source: column }) => column.exportable !== false);
  const words = { yes: labels.yes, no: labels.no };
  /** Colors on white paper, from the same rows as in the grid. */
  const colors = (columns: readonly DataGridColumn<Row>[], all: readonly Row[]) => {
    const rules = source.rules ?? [];
    if (!rules.length) return { bars: [] };
    const ranges = rangesOf(rules, columns, all);
    return {
      painters: paintersOf(rules, columns, ranges, { locale, words, background: '#ffffff' }),
      bars: rules.flatMap((rule, index): FileBar[] => {
        const range = ranges[index];
        const first = rules.findIndex((other) => 'bar' in other && other.column === rule.column) === index;
        return 'bar' in rule && range && first ? [{ columnId: rule.column, low: range[0], high: range[1], color: mix('#ffffff', rule.bar, 0.35) }] : [];
      }),
    };
  };
  if (!('rowAt' in source)) {
    const rows = typeof wanted === 'string' ? source.rows : wanted;
    return {
      locale, labels, rows, groups: [], ...colors(source.columns, rows),
      columns: kept(source.columns.map((column) => ({
        source: column, title: column.title ?? column.id, width: column.width ?? 140, pinned: column.pin === 'start',
        align: column.align ?? (column.type === 'number' ? 'end' : column.type === 'boolean' ? 'center' : 'start'), text: showOf(column, locale, words),
      }))),
    };
  }
  let rows: readonly Row[];
  let all: readonly Row[];
  let groups: FileGroup[] = [];
  let depths: readonly number[] | undefined;
  let some = false;
  if (typeof wanted === 'string') {
    // Also the rows in closed groups: closing one is no filter.
    const outline = loaded ?? source.outline();
    // A file that lacks rows and does not say so is worse than none.
    if (outline.rows.includes(undefined)) throw new GridFileError(NOT_LOADED, 'not-loaded');
    all = outline.rows as readonly Row[];
    const chosen = wanted === 'shown' ? null : outline.chosen();
    /** How many rows of the file come before a place. */
    const before = chosen && [0];
    chosen?.forEach((is, at) => before!.push(before![at] + (is ? 1 : 0)));
    const at = (place: number) => (before ? before[place] : place);
    const mine = <Item>(list: readonly Item[]) => (chosen ? list.filter((_, index) => chosen[index]) : list);
    rows = mine(all);
    some = rows.length < all.length;
    depths = outline.depths && mine(outline.depths);
    groups = outline.groups.flatMap(({ id, text, depth, from, end }: GroupNode) =>
      at(end) > at(from) ? [{ text: text || labels.noValue, depth, from: at(from), end: at(end), total: (column: string) => (some ? '' : source.groupText(id, column)) }] : []);
  } else rows = all = wanted;
  return {
    locale, labels, rows, groups, depths, ...colors(source.allColumns.map(({ source: column }) => column), all),
    columns: kept(which === 'all' ? source.allColumns : source.columns).map(({ source: column, id, title, width, pin, align, text }) => ({
      source: column, title, width, pinned: pin === 'start', align, text,
      // What the app gave is for all rows, so it does not belong below some of them.
      total: totals && !column.total && !some ? source.totalText(id) || undefined : undefined,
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
