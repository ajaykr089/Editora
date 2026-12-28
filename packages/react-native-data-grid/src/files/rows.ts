// From the cells of a file to rows of the app.
import { plain, rawOf, withValue } from '../data';
import { LABELS, type DataGridLabels } from '../labels';
import type { DataGridColumn } from '../types';
import { dayLike, dayText, isEmpty, latin, readCell, refusal, type Read } from '../values';
import { dateOf } from './serial';
import { run, type Work, type WorkOptions } from './work';

export type FileValue = string | number | boolean | Date | null;

/** The cells of a file, as `readCsv` and `readExcel` give them. */
export interface SheetData {
  rows: FileValue[][];
  /** Of a CSV file. */
  delimiter?: string;
}

export interface RowsOptions<Row> extends WorkOptions {
  /** The line of the titles, 0 for the first one. Default: found among the first 20. `false`: there are none, the columns stand in your order. */
  header?: number | false;
  /** Other titles a column may have in the file, by its id: `{ customer: ['Client', 'Kunde'] }`. */
  titles?: Readonly<Record<string, readonly string[]>>;
  /** What a new row has besides the file, such as its key: `() => ({ id: newId() })`. */
  newRow?: (index: number) => Partial<Row>;
  /** Rows you have already: new dates are stored in the same way as theirs. */
  like?: readonly Row[];
  /** For dates and numbers that can be read in two ways, and that the file does not make clear. Default: the phone's. */
  locale?: string;
  /** The words for what is wrong. */
  labels?: Partial<DataGridLabels>;
}

/** A cell that does not fit in its column. Its row is there without it. */
export interface FileProblem {
  /** Place in `rows`. */
  index: number;
  /** Line in the file, 1 for the first one. */
  line: number;
  columnId: string;
  /** What the file has. */
  text: string;
  reason: string;
}

export interface FileRows<Row> {
  rows: Row[];
  problems: FileProblem[];
  /** Ids of columns that the file does not have. */
  missing: string[];
  /** Titles in the file that no column has. */
  unknown: string[];
}

const nothing = (value: FileValue | undefined) => value === null || value === undefined || (typeof value === 'string' && !value.trim());
const nameOf = (text: unknown) => plain(String(text ?? '')).replace(/[\s_-]+/g, ' ').trim();

/** Which place in the file belongs to each column, or -1. */
function match<Row>(titles: readonly FileValue[], columns: readonly DataGridColumn<Row>[], others: RowsOptions<Row>['titles'] = {}): number[] {
  const names = titles.map(nameOf);
  const taken = new Set<number>();
  const find = (name: string) => names.findIndex((each, at) => !!each && each === name && !taken.has(at));
  const places = columns.map(({ title, id }) => {
    const at = find(nameOf(title ?? id));
    if (at >= 0) taken.add(at);
    return at;
  });
  // The column's own title goes first: it may be another one's id.
  return places.map((place, index) => {
    if (place >= 0) return place;
    const { id } = columns[index];
    for (const name of [id, ...(others[id] ?? [])]) {
      const at = find(nameOf(name));
      if (at < 0) continue;
      taken.add(at);
      return at;
    }
    return -1;
  });
}

/** How the file writes numbers and dates, from the cells that can only be read in one way. */
function* habits<Row>(rows: readonly FileValue[][], from: number, columns: readonly DataGridColumn<Row>[], places: readonly number[]): Work<{ decimal?: '.' | ','; order?: 'dmy' | 'mdy' }> {
  let comma = 0;
  let dot = 0;
  let days = 0;
  let months = 0;
  for (let index = from; index < rows.length; index++) {
    columns.forEach(({ type }, at) => {
      const value = rows[index][places[at]];
      if (typeof value !== 'string' || (type !== 'number' && type !== 'date')) return;
      if (type === 'date') {
        const parts = /^\s*(\d{1,2})[-./\s]+(\d{1,2})[-./\s]+\d{2,4}/.exec(latin(value));
        if (!parts) return;
        if (+parts[1] > 12) days++;
        if (+parts[2] > 12) months++;
        return;
      }
      const digits = latin(value).replace(/[^\d.,]/g, '');
      if (/\.\d{3},\d|^\d*,(\d{1,2}|\d{4,})$|^(0|\d{4,}),\d+$|\d\.\d{3}\.\d{3}/.test(digits)) comma++;
      else if (/,\d{3}\.\d|^\d*\.(\d{1,2}|\d{4,})$|^(0|\d{4,})\.\d+$|\d,\d{3},\d{3}/.test(digits)) dot++;
    });
    if (index % 64 === 0) yield 0;
  }
  return { decimal: comma > dot ? ',' : dot > comma ? '.' : undefined, order: days > months ? 'dmy' : months > days ? 'mdy' : undefined };
}

/** A moment the way the app keeps its dates. */
function momentLike(date: Date, like: unknown): unknown {
  const midnight = !(date.getHours() || date.getMinutes() || date.getSeconds() || date.getMilliseconds());
  if (midnight) return dayLike(dayText(date), like, false);
  if (typeof like === 'number') return date.getTime();
  if (typeof like === 'string') {
    if (like.trim().length <= 10) return dayText(date);
    // "2026-02-03T10:00:00", the time on the wall.
    if (!/(Z|[-+]\d{2}:?\d{2})$/i.test(like.trim())) return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  }
  return like instanceof Date ? date : date.toISOString();
}

const MOMENT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

/**
 * Makes rows of the cells in a file. Its columns are found by their titles, in any order. Each value is read by the type of
 * the column and checked as if someone had typed it; what does not fit is left out of the row and listed in `problems`.
 */
export async function rowsFrom<Row>({ rows, delimiter }: SheetData, columns: readonly DataGridColumn<Row>[], { header, titles, newRow, like = [], locale, labels: words, ...work }: RowsOptions<Row> = {}): Promise<FileRows<Row>> {
  const labels = { ...LABELS, ...words };
  // A column that is worked out from others has nowhere to put a value.
  const usable = columns.filter(({ value, setValue, exportable }) => exportable !== false && (!value || setValue));
  const top = columns.filter(({ exportable }) => exportable !== false);
  let places = usable.map((column) => top.indexOf(column));
  let first = 0;
  let unknown: string[] = [];
  if (header !== false) {
    let most = 0;
    for (let line = header ?? 0; line < (header === undefined ? Math.min(rows.length, 20) : header + 1); line++) {
      const found = match(rows[line] ?? [], usable, titles);
      const count = found.filter((place) => place >= 0).length;
      if (count <= most) continue;
      [most, places, first] = [count, found, line + 1];
    }
    if (!most) places = usable.map(() => -1);
    const known = new Set(match(rows[first - 1] ?? [], top, titles));
    unknown = (rows[Math.max(0, first - 1)] ?? []).flatMap((title, at) => (nothing(title) || known.has(at) ? [] : [String(title)]));
  }
  const wide = rows.reduce((width, row) => Math.max(width, row.length), 0);
  places = places.map((place) => (place < wide ? place : -1));
  const result: FileRows<Row> = { rows: [], problems: [], unknown, missing: usable.flatMap(({ id }, at) => (places[at] < 0 ? [id] : [])) };
  if (result.missing.length === usable.length) return result;

  const samples = usable.map((column) => {
    if (column.type !== 'date') return undefined;
    for (const row of like.slice(0, 1000)) if (!isEmpty(rawOf(column, row))) return rawOf(column, row);
    return undefined;
  });
  return run((function* (): Work<FileRows<Row>> {
    const seen = yield* habits(rows, first, usable, places);
    // With commas between the cells, a decimal comma would have to be in quotes: hardly any program does it.
    const decimal = seen.decimal ?? (delimiter === ',' ? '.' : delimiter === ';' ? ',' : undefined);
    const read = (column: DataGridColumn<Row>, row: Row, at: number, value: FileValue): Read => {
      const { type = 'text' } = column;
      if (!column.parse) {
        if (type === 'number' && typeof value === 'number') return { value };
        if (type === 'boolean' && typeof value === 'boolean') return { value };
        if (type === 'date') {
          const date = value instanceof Date ? value : typeof value === 'number' ? dateOf(value) : typeof value === 'string' && MOMENT.test(value) ? new Date(value.replace(' ', 'T')) : null;
          if (date && !Number.isNaN(date.getTime())) return { value: momentLike(date, samples[at]) };
        }
      }
      const text = value instanceof Date ? dayText(value) : typeof value === 'boolean' ? (value ? 'TRUE' : 'FALSE') : typeof value === 'number' && type === 'number' ? String(value) : String(value ?? '');
      return readCell(column, row, text, { locale, labels, decimal, order: seen.order, sample: () => samples[at] });
    };
    for (let line = first; line < rows.length; line++) {
      const cells = rows[line];
      if (line % 16 === 0) yield (line - first) / (rows.length - first);
      if (places.every((place) => nothing(cells[place]))) continue;
      const index = result.rows.length;
      let row = { ...newRow?.(index) } as Row;
      usable.forEach((column, at) => {
        if (places[at] < 0) return;
        const value = cells[places[at]] ?? null;
        const empty = nothing(value);
        if (empty && !column.required) {
          if ((column.type ?? 'text') !== 'text') row = withValue(column, row, null);
          else row = withValue(column, row, '');
          return;
        }
        const found = empty ? { value: null } : read(column, row, at, value);
        const reason = 'error' in found ? found.error : refusal(column, row, found.value, labels);
        if (reason === undefined) row = withValue(column, row, (found as { value: unknown }).value);
        else result.problems.push({ index, line: line + 1, columnId: column.id, text: value instanceof Date ? dayText(value) : String(value ?? ''), reason });
      });
      result.rows.push(row);
    }
    return result;
  })(), work);
}
