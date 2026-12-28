// What a file needs beyond the rows that are there: rows from a server, and details.
import { rawOf } from '../data';
import type { DataGridColumn } from '../types';
import type { Outline } from '../useDataGrid';
import { tableOf, type FileSource, type Table, type TableOptions } from './table';
import { GridFileError, type WorkOptions } from './work';

export interface DetailOptions<Row, Item = any> {
  /** The items of a row: `(order) => order.items`, or a promise of them. */
  rows: (row: Row) => readonly Item[] | null | undefined | Promise<readonly Item[] | null | undefined>;
  /** As for a grid. */
  columns: readonly DataGridColumn<Item>[];
  /** Columns of the grid that say on each line which row it belongs to, by id. Default: the first column. */
  by?: readonly string[];
  /** Excel: name of the sheet. Default `Details`. */
  sheet?: string;
}

export interface MoreOptions<Row> {
  /**
   * Rows from your server that are not there yet: from place `first` to the one before `end`, as `getRow` counts them, or
   * in a tree those below `parent`. Without it, all rows have to be loaded.
   */
  load?: (window: { first: number; end: number; parent?: Row }) => Promise<readonly Row[]>;
  /** How many rows `load` is asked for at once. Default 500. */
  loadSize?: number;
  /** One line for each item of a row. In Excel they are a sheet of their own; a CSV file has them in place of the rows. */
  details?: DetailOptions<Row>;
}

/** How many promises of details are open at the same time. */
const AT_ONCE = 8;

async function loadAll<Row>(source: FileSource<Row>, load: NonNullable<MoreOptions<Row>['load']>, size: number, told: (done: number) => void, check: () => void): Promise<Outline<Row> | undefined> {
  const server = 'server' in source ? source.server() : null;
  if (!server) return undefined;
  const { total, childCount, outline } = server;
  const below = new Map<Row, Row[]>();
  const list = async (count: number, parent: Row | undefined, tell?: boolean): Promise<Row[]> => {
    const rows: Row[] = [];
    while (rows.length < count) {
      const first = rows.length;
      const end = Math.min(count, first + size);
      const more = await load(parent === undefined ? { first, end } : { first, end, parent });
      check();
      if (more.length < end - first || more.slice(0, end - first).some((row) => row === undefined || row === null)) throw new GridFileError(`\`load\` was asked for the rows from ${first} to ${end} and gave ${more.length}.`, 'not-loaded');
      for (let at = 0; at < end - first; at++) rows.push(more[at]);
      if (childCount) {
        for (let at = first; at < end; at++) {
          const inside = childCount(rows[at]);
          if (inside) below.set(rows[at], await list(inside, rows[at]));
          if (tell) told((at + 1) / count);
        }
      } else if (tell) told(end / count);
    }
    return rows;
  };
  const top = await list(total, undefined, true);
  return outline((at) => top[at], (parent, at) => below.get(parent)?.[at]);
}

interface Line<Row> { row: Row; item: any }

/** The items of all rows as a table of their own. */
async function detailsOf<Row>(source: FileSource<Row>, rows: readonly Row[], { rows: itemsOf, columns, by }: DetailOptions<Row>, told: (done: number) => void, check: () => void): Promise<Table<Line<Row>>> {
  const all: readonly DataGridColumn<Row>[] = 'allColumns' in source ? source.allColumns.map((column) => column.source) : source.columns;
  const names = by ?? source.columns.slice(0, 1).map(({ id }) => id);
  const mine = names.map((id) => {
    const column = all.find((each) => each.id === id);
    if (!column) throw new Error(`@editora/react-native-data-grid: \`details.by\` has "${id}", and no column has this id.`);
    return column;
  });
  const lines: Line<Row>[] = [];
  for (let first = 0; first < rows.length; first += AT_ONCE) {
    const some = rows.slice(first, first + AT_ONCE);
    const found = some.map(itemsOf);
    // Waiting for nothing at each step would take longer than the work.
    const lists = found.some((each) => typeof (each as any)?.then === 'function') ? await Promise.all(found) : (found as (readonly unknown[] | null | undefined)[]);
    check();
    lists.forEach((items, at) => items?.forEach((item) => lines.push({ row: some[at], item })));
    if (first % 512 === 0) {
      told(first / rows.length);
      await new Promise<void>((next) => setTimeout(() => next(), 0));
      check();
    }
  }
  const from = <Of,>(column: DataGridColumn<Of>, part: 'row' | 'item'): DataGridColumn<Line<Row>> => {
    const { id, title = id, type, width, align, options, format, total, exportable } = column;
    return {
      id: `${part}.${id}`, title, type, width, align, options, exportable, pin: part === 'row' ? 'start' : undefined, wrap: column.wrap,
      value: (line) => rawOf(column, line[part] as Of),
      format: typeof format === 'function' ? (value, line) => format(value, line?.[part] as Of) : format,
      // A row of the grid stands on many lines here.
      total: part === 'row' ? undefined : typeof total === 'function' ? (some) => total(some.map((line) => line.item)) : total,
    };
  };
  const { locale, labels } = source;
  return tableOf<Line<Row>>({ columns: [...mine.map((column) => from(column, 'row')), ...columns.map((column) => from(column, 'item'))], rows: lines, locale, labels }, {});
}

/** The table and its details, once everything is there. */
export async function gather<Row>(source: FileSource<Row>, options: TableOptions<Row> & MoreOptions<Row> & WorkOptions): Promise<{ table: Table<Row>; details?: Table<any>; from: number }> {
  const { load, loadSize = 500, details, onProgress, signal, rows } = options;
  const check = () => { if (signal?.aborted) throw new GridFileError('stopped.', 'cancelled'); };
  // Loading takes most of the time.
  const loading = !!load && 'server' in source && source.remote && (rows === undefined || typeof rows === 'string');
  const until = loading ? 0.7 : 0;
  check();
  const outline = loading ? await loadAll(source, load, Math.max(1, Math.floor(loadSize)), (done) => onProgress?.(done * until), check) : undefined;
  const table = tableOf(source, options, outline);
  return { table, details: details && (await detailsOf(source, table.rows, details, (done) => onProgress?.(until + done * 0.1), check)), from: details ? until + 0.1 : until };
}

/** What is left of the way, for the writing. */
export const rest = ({ onProgress, signal }: WorkOptions, from: number): WorkOptions => ({ signal, onProgress: onProgress && ((done) => onProgress(from + done * (1 - from))) });
