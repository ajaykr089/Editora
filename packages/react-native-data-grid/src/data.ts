// Values, sorting, filtering, search and totals. No React in here.
import type { ColumnFilter, DataGridColumn, Filters, SelectOption, SortRule } from './types';

export interface Words {
  yes: string;
  no: string;
}

export const rawOf = <Row>(column: DataGridColumn<Row>, row: Row): unknown =>
  column.value ? column.value(row) : (row as Record<string, unknown> | null | undefined)?.[column.id];

/** A copy of the row with another value in a column. */
export function withValue<Row>(column: DataGridColumn<Row>, row: Row, value: unknown): Row {
  if (column.setValue) return column.setValue(row, value);
  // Rows of a class stay rows of that class.
  const copy = Object.assign(Object.create(Object.getPrototypeOf(row)), row);
  copy[column.id] = value;
  return copy;
}

const empty = (value: unknown) => value === null || value === undefined || value === '' || (typeof value === 'number' && Number.isNaN(value));

export function optionsOf<Row>(column: DataGridColumn<Row>): SelectOption[] {
  return (column.options ?? []).map((option) => (typeof option === 'string' ? { value: option, label: option } : option));
}

/** Milliseconds, or null. A date without a time is that day where the phone is, not midnight in London. */
export function timeOf(value: unknown): number | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (day) {
    const date = new Date(+day[1], +day[2] - 1, +day[3]);
    // 30 February is no date, not 2 March.
    return date.getMonth() === +day[2] - 1 && date.getDate() === +day[3] ? date.getTime() : null;
  }
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

export function numberOf(value: unknown): number | null {
  if (typeof value === 'number') return Number.isNaN(value) ? null : value;
  if (typeof value !== 'string' || !value.trim()) return null;
  const number = Number(value);
  return Number.isNaN(number) ? null : number;
}

// eslint-disable-next-line no-control-regex
const ascii = /^[\u0000-\u007f]*$/;
const accents = /[\u0300-\u036f]/g;
/** For finding: without case and accents. */
export const plain = (text: string) => {
  const small = text.toLowerCase();
  // `normalize` is slow on phones, and most text does not need it.
  return ascii.test(small) ? small : small.normalize('NFD').replace(accents, '');
};
/** For sorting: also puts "Room 9" before "Room 10". */
const sortText = (text: string) => plain(text).replace(/\d+/g, (digits) => digits.replace(/^0+(?=\d)/, '').padStart(16, '0'));

export type Show<Row> = (row: Row) => string;

/** The function that writes a column's value. Formatters are slow to make, so there is one for the whole column. */
export function showOf<Row>(column: DataGridColumn<Row>, locale: string | undefined, words: Words): Show<Row> {
  const { type = 'text', format } = column;
  if (typeof format === 'function') return (row) => { const value = rawOf(column, row); return empty(value) ? '' : format(value, row); };
  if (type === 'number') {
    const options = format as Intl.NumberFormatOptions | undefined;
    const formatter = new Intl.NumberFormat(locale, options?.currency && !options.style ? { style: 'currency', ...options } : options);
    return (row) => { const value = rawOf(column, row); const number = numberOf(value); return number === null ? (empty(value) ? '' : String(value)) : formatter.format(number); };
  }
  if (type === 'date') {
    const formatter = new Intl.DateTimeFormat(locale, (format as Intl.DateTimeFormatOptions | undefined) ?? { year: 'numeric', month: 'short', day: 'numeric' });
    return (row) => { const value = rawOf(column, row); const time = timeOf(value); return time === null ? (empty(value) ? '' : String(value)) : formatter.format(time); };
  }
  if (type === 'boolean') return (row) => { const value = rawOf(column, row); return empty(value) ? '' : value ? words.yes : words.no; };
  if (type === 'select') {
    const labels = new Map(optionsOf(column).map(({ value, label }) => [value, label]));
    return (row) => { const value = rawOf(column, row); return empty(value) ? '' : labels.get(value as string) ?? String(value); };
  }
  return (row) => { const value = rawOf(column, row); return empty(value) ? '' : String(value); };
}

/** The value a column is sorted by; null is always last. */
function keyOf<Row>(column: DataGridColumn<Row>): (row: Row) => unknown {
  if (column.compare) return (row) => { const value = rawOf(column, row); return empty(value) ? null : value; };
  switch (column.type) {
    case 'number': return (row) => numberOf(rawOf(column, row));
    case 'date': return (row) => timeOf(rawOf(column, row));
    case 'boolean': return (row) => { const value = rawOf(column, row); return empty(value) ? null : value ? 1 : 0; };
    case 'select': {
      const places = new Map(optionsOf(column).map(({ value }, index) => [value, index]));
      return (row) => { const value = rawOf(column, row); return empty(value) ? null : places.get(value as string) ?? places.size; };
    }
    default: return (row) => { const value = rawOf(column, row); return empty(value) ? null : typeof value === 'number' ? value : sortText(String(value)); };
  }
}

function order(a: any, b: any): number {
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sorts places in `rows`. Rows that are equal keep their order. */
export function sortPlaces<Row>(places: number[], rows: readonly Row[], columns: readonly DataGridColumn<Row>[], rules: readonly SortRule[]): number[] {
  const steps = rules.flatMap(({ id, descending }) => {
    const column = columns.find((each) => each.id === id);
    if (!column) return [];
    const key = keyOf(column);
    const keys = new Map<number, unknown>();
    // Once per row, not once per comparison.
    for (const place of places) keys.set(place, key(rows[place]));
    return [{ keys, way: descending ? -1 : 1, compare: column.compare ?? order }];
  });
  if (!steps.length) return places;
  return places.slice().sort((a, b) => {
    for (const { keys, way, compare } of steps) {
      const x = keys.get(a);
      const y = keys.get(b);
      if (x === null || y === null) {
        if (x === y) continue;
        return x === null ? 1 : -1;
      }
      const found = compare(x, y) * way;
      if (found) return found;
    }
    return a - b;
  });
}

const DAY = 86400000;

/** Whether a filter does anything. */
export const isActive = (filter: ColumnFilter | undefined): filter is ColumnFilter =>
  !!filter && (!!filter.contains?.trim() || !empty(filter.min) || !empty(filter.max) || !!filter.is?.length);

export function passes<Row>(column: DataGridColumn<Row>, filter: ColumnFilter, show: Show<Row>): (row: Row) => boolean {
  const tests: ((row: Row) => boolean)[] = [];
  if (filter.contains?.trim()) {
    const wanted = plain(filter.contains.trim());
    tests.push((row) => plain(show(row)).includes(wanted));
  }
  if (!empty(filter.min) || !empty(filter.max)) {
    const date = column.type === 'date';
    const read = date ? timeOf : numberOf;
    const min = read(filter.min) ?? -Infinity;
    // The last day counts until it is over.
    const max = (read(filter.max) ?? Infinity) + (date && typeof filter.max === 'string' && filter.max.trim().length === 10 ? DAY - 1 : 0);
    tests.push((row) => { const value = read(rawOf(column, row)); return value !== null && value >= min && value <= max; });
  }
  if (filter.is?.length) {
    const wanted = new Set<unknown>(filter.is);
    tests.push((row) => { const value = rawOf(column, row); return wanted.has(column.type === 'boolean' && !empty(value) ? !!value : value); });
  }
  return (row) => tests.every((test) => test(row));
}

export interface View<Row> {
  columns: readonly DataGridColumn<Row>[];
  sort?: readonly SortRule[];
  filters?: Filters;
  search?: string;
  locale?: string;
  words?: Words;
}

const haystacks = new WeakMap<object, WeakMap<object, string>>();

/** What the search looks through: values as they are stored, choices by their label. Kept, so typing stays quick. */
function hayOf<Row>(columns: readonly DataGridColumn<Row>[], row: Row): string {
  let known = haystacks.get(columns);
  if (!known) haystacks.set(columns, (known = new WeakMap()));
  const old = known.get(row as object);
  if (old !== undefined) return old;
  const parts: string[] = [];
  for (const column of columns) {
    if (column.searchable === false || column.type === 'boolean') continue;
    const value = rawOf(column, row);
    if (empty(value)) continue;
    if (column.type === 'select') parts.push(optionsOf(column).find((option) => option.value === value)?.label ?? String(value));
    else parts.push(value instanceof Date ? (Number.isNaN(value.getTime()) ? '' : value.toISOString()) : String(value));
  }
  const hay = plain(parts.join('\n'));
  if (typeof row === 'object' && row !== null) known.set(row, hay);
  return hay;
}

/** The places in `rows` that pass the filters and the search, in the order of `sort`. */
export function arrange<Row>(rows: readonly Row[], { columns, sort = [], filters = {}, search = '', locale, words = { yes: 'Yes', no: 'No' } }: View<Row>): number[] {
  const tests = columns.flatMap((column) => {
    const filter = filters[column.id];
    return isActive(filter) ? [passes(column, filter, showOf(column, locale, words))] : [];
  });
  const wanted = plain(search).split(/\s+/).filter(Boolean);
  if (wanted.length) tests.push((row) => { const hay = hayOf(columns, row); return wanted.every((word) => hay.includes(word)); });
  const places: number[] = [];
  for (let place = 0; place < rows.length; place++) if (tests.every((test) => test(rows[place]))) places.push(place);
  return sortPlaces(places, rows, columns, sort);
}

/** The total itself: a number, milliseconds for dates, or what the app's function says. */
export function totalValue<Row>(column: DataGridColumn<Row>, rows: readonly Row[]): number | string | null {
  const { total } = column;
  if (!total) return null;
  if (typeof total === 'function') return total(rows);
  if (total === 'count') return rows.reduce((count, row) => count + (empty(rawOf(column, row)) ? 0 : 1), 0);
  const read = column.type === 'date' ? timeOf : numberOf;
  let count = 0;
  let sum = 0;
  let lost = 0;
  let min = Infinity;
  let max = -Infinity;
  for (const row of rows) {
    const value = read(rawOf(column, row));
    if (value === null) continue;
    count++;
    // Keeps what adding rounds away: 0.1 ten times is 1.
    const next = sum + value;
    lost += Math.abs(sum) >= Math.abs(value) ? sum - next + value : value - next + sum;
    sum = next;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (!count) return null;
  return total === 'sum' ? sum + lost : total === 'average' ? (sum + lost) / count : total === 'min' ? min : max;
}

/** The text in the totals row. */
export function totalOf<Row>(column: DataGridColumn<Row>, rows: readonly Row[], locale?: string): string {
  const { total } = column;
  const result = totalValue(column, rows);
  if (result === null || result === undefined || typeof result === 'string') return result ?? '';
  if (typeof total === 'function' || total === 'count') return new Intl.NumberFormat(locale).format(result);
  const words = { yes: '', no: '' };
  const type = column.type === 'date' ? 'date' : 'number';
  const short = total === 'average' && type === 'number' && !column.format ? { maximumFractionDigits: 2 } : column.format;
  return showOf({ id: 'total', type, format: typeof short === 'function' ? undefined : short, value: () => result }, locale, words)({});
}
