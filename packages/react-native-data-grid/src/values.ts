// Values as people type and paste them, and as other programs get them. No React in here.
import { optionsOf, rawOf, timeOf } from './data';
import type { DataGridLabels } from './labels';
import type { DataGridColumn } from './types';

export const isEmpty = (value: unknown) => value === null || value === undefined || value === '' || (typeof value === 'number' && Number.isNaN(value));

/** Whether a change would change anything. */
export const alikeValues = (a: unknown, b: unknown) =>
  Object.is(a, b) || (isEmpty(a) && isEmpty(b)) || (a instanceof Date && b instanceof Date && a.getTime() === b.getTime());

/** The sign before the decimals where the phone is. Formatters are slow to make, so it is remembered. */
const decimals = new Map<string | undefined, '.' | ','>();
export function decimalOf(locale?: string): '.' | ',' {
  let sign = decimals.get(locale);
  if (!sign) decimals.set(locale, (sign = /[,\u066b]/.test(new Intl.NumberFormat(locale).format(1.5)) ? ',' : '.'));
  return sign;
}

/**
 * "1,5" and "1 200" are numbers too. `undefined`: nothing written, `null`: no number.
 * With `decimal`, "1.234" is read as it is written there; without it, by what is more likely.
 */
export function readNumber(text: string, decimal?: '.' | ','): number | null | undefined {
  const plain = text.replace(/[\s\u00a0\u202f'’]/g, '');
  if (!plain) return undefined;
  const comma = plain.lastIndexOf(',');
  const dot = plain.lastIndexOf('.');
  let clean = plain;
  if (comma >= 0 && dot >= 0) clean = comma > dot ? plain.replace(/\./g, '').replace(',', '.') : plain.replace(/,/g, '');
  else if (comma >= 0) clean = plain.indexOf(',') === comma && (decimal === ',' || !/^-?[1-9]\d{0,2},\d{3}$/.test(plain)) ? plain.replace(',', '.') : plain.replace(/,/g, '');
  else if (decimal === ',' && /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(plain)) clean = plain.replace(/\./g, '');
  const number = Number(clean);
  return /^[-+]?[\d.]+(e[-+]?\d+)?$/i.test(clean) && /\d/.test(clean) && Number.isFinite(number) ? number : null;
}

/** Digits of Arabic and Persian as the ones computers read. */
export const latin = (text: string) =>
  text.replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x660)).replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/\u066b/g, ',').replace(/\u066c/g, ' ');

/** A number as spreadsheets write it: "€1,200.50", "(12)" for -12, "15%" for 0.15. */
export function readAmount(text: string, decimal?: '.' | ','): number | null | undefined {
  let rest = latin(text).replace(/[\u200e\u200f\u061c]/g, '').replace(/\u2212/g, '-').trim();
  const below = /^\((.*)\)$/.exec(rest);
  if (below) rest = below[1];
  const percent = /%/.test(rest);
  rest = rest.replace(/[$€£¥₹₽₩₺₫₪฿₴₦%]/g, '').trim().replace(/^(-?)\s*[A-Z]{3}\b|\b[A-Z]{3}$/g, '$1').trim();
  const number = readNumber(rest, decimal);
  if (number === undefined) return text.trim() ? null : undefined;
  if (number === null) return null;
  const value = below ? -number : number;
  // 15 / 100 and not 15 * 0.01, which is 0.15000000000000002 for some.
  return percent ? value / 100 : value;
}

const two = (value: number) => String(value).padStart(2, '0');
export const dayText = (date: Date) => `${String(date.getFullYear()).padStart(4, '0')}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text) && timeOf(text) !== null;

const orders = new Map<string | undefined, string>();
/** "mdy", "dmy" or "ymd": the way short dates are written. */
function orderOf(locale?: string): string {
  let order = orders.get(locale);
  if (order) return order;
  const text = latin(new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(2033, 10, 22)));
  const at = [['y', '33'], ['m', '11'], ['d', '22']].map(([part, digits]) => [part, text.indexOf(digits)] as const);
  // Another calendar shows none of these numbers.
  order = at.some(([, place]) => place < 0) ? 'dmy' : at.sort((a, b) => a[1] - b[1]).map(([part]) => part).join('');
  orders.set(locale, order);
  return order;
}

/** `YYYY-MM-DD` of a date that was typed or came from another program; `undefined`: nothing written, `null`: no date. */
export function readDay(text: string, locale?: string, known?: string): string | null | undefined {
  const clean = latin(text).replace(/[\u200e\u200f]/g, '').trim();
  if (!clean) return undefined;
  const parts = /^(\d{1,4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,4})\.?(?:[T\s].*)?$/.exec(clean);
  if (parts) {
    const numbers = parts.slice(1, 4);
    const usual = known ?? orderOf(locale);
    const order = numbers[0].length > 2 ? 'ymd' : usual === 'ymd' && numbers[2].length > 2 ? 'dmy' : usual;
    const of = (part: string) => numbers[order.indexOf(part)];
    const year = of('y').length <= 2 ? (+of('y') < 70 ? 2000 : 1900) + +of('y') : +of('y');
    const day = `${String(year).padStart(4, '0')}-${two(+of('m'))}-${two(+of('d'))}`;
    return isDay(day) ? day : null;
  }
  // "3 Jan 2026", but not "5": Date.parse makes a date of nearly everything.
  if (!/[a-z]{3}/i.test(clean) || !/\d{4}/.test(clean)) return null;
  const time = Date.parse(clean);
  return Number.isNaN(time) ? null : dayText(new Date(time));
}

/** A day the way the app keeps its dates: as `like`, which has the time too when it is the old value of the cell. */
export function dayLike(day: string, like: unknown, own: boolean): unknown {
  const time = timeOf(like);
  if (time === null || (typeof like === 'string' && like.trim().length <= 10)) return day;
  const old = new Date(time);
  const [year, month, date] = day.split('-').map(Number);
  const next = own ? new Date(year, month - 1, date, old.getHours(), old.getMinutes(), old.getSeconds(), old.getMilliseconds()) : new Date(year, month - 1, date);
  if (like instanceof Date) return next;
  if (typeof like === 'number') return next.getTime();
  const text = String(like).trim();
  if (/^\d{4}-\d{2}-\d{2}T/.test(text) && !/(Z|[-+]\d{2}:?\d{2})$/i.test(text)) return day + (own ? text.slice(10) : 'T00:00:00');
  return next.toISOString();
}

export type Read = { value: unknown } | { error: string };

interface Reading {
  locale?: string;
  labels: DataGridLabels;
  /** Any value of the column, to see how the app keeps dates. */
  sample: () => unknown;
  /** How a whole file writes its numbers and dates, if that is known. */
  decimal?: '.' | ',';
  order?: 'dmy' | 'mdy';
}

const YES = ['true', '1', 'x', '✓'];
const NO = ['false', '0', '✗'];

/** What a text means in a column. */
export function readCell<Row>(column: DataGridColumn<Row>, row: Row, text: string, { locale, labels, sample, decimal = decimalOf(locale), order }: Reading): Read {
  if (column.parse) {
    const value = column.parse(text, row);
    return value === undefined ? { error: labels.invalid } : { value };
  }
  const old = rawOf(column, row);
  const clean = text.trim();
  if (!clean && column.type && column.type !== 'text') return { value: null };
  switch (column.type) {
    case 'number': {
      const value = readAmount(clean, decimal);
      return value === null || value === undefined ? { error: labels.invalidNumber } : { value };
    }
    case 'date': {
      const day = readDay(clean, locale, order);
      if (!day) return { error: labels.invalidDate };
      const own = !isEmpty(old);
      return { value: dayLike(day, own ? old : sample(), own) };
    }
    case 'boolean': {
      const word = clean.toLowerCase();
      if (word === labels.yes.toLowerCase() || YES.includes(word)) return { value: true };
      return word === labels.no.toLowerCase() || NO.includes(word) ? { value: false } : { error: labels.invalid };
    }
    case 'select': {
      const options = optionsOf(column);
      const word = clean.toLowerCase();
      const found = options.find(({ label }) => label === clean) ?? options.find(({ value }) => String(value) === clean) ?? options.find(({ label }) => label.toLowerCase() === word);
      return found ? { value: found.value } : { error: labels.invalidChoice };
    }
    default:
      return { value: text || (typeof old === 'string' ? '' : null) };
  }
}

/** Why a value cannot be in a cell, or `undefined`. */
export function refusal<Row>(column: DataGridColumn<Row>, row: Row, value: unknown, labels: DataGridLabels): string | undefined {
  if (column.required && isEmpty(value)) return labels.required;
  return column.validate?.(value, row) || undefined;
}

/** The text of a cell in its field, and for other programs: whole numbers with all decimals, and dates every program reads. */
export function plainText<Row>(column: DataGridColumn<Row>, row: Row, locale?: string): string {
  const value = rawOf(column, row);
  if (isEmpty(value)) return '';
  if (column.type === 'number' && typeof value === 'number') return String(value).replace('.', decimalOf(locale));
  if (column.type === 'date') { const time = timeOf(value); return time === null ? String(value) : dayText(new Date(time)); }
  if (column.type === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (column.type === 'select') return optionsOf(column).find((option) => option.value === value)?.label ?? String(value);
  return value instanceof Date ? value.toISOString() : String(value);
}

/** Text as spreadsheets copy it: tabs between cells, a line for each row. */
export const toTable = (cells: readonly (readonly string[])[]) =>
  cells.map((line) => line.map((text) => (/[\t\n\r]|^"/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)).join('\t')).join('\n');

const QUOTED = /"([^"]*(?:""[^"]*)*)"(?=[\t\n]|$)/y;
const quote = (text: string, at: number) => {
  QUOTED.lastIndex = at;
  return QUOTED.exec(text);
};

export function fromTable(text: string): string[][] {
  const whole = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  const lines: string[][] = [[]];
  let at = 0;
  while (at <= whole.length) {
    const line = lines[lines.length - 1];
    // Only a quote that is also closed before the next cell: `"hello` is a text that begins with a quote.
    const quoted = whole[at] === '"' ? quote(whole, at) : null;
    if (quoted) {
      line.push(quoted[1].replace(/""/g, '"'));
      at += quoted[0].length;
    } else {
      let end = at;
      while (end < whole.length && whole[end] !== '\t' && whole[end] !== '\n') end++;
      line.push(whole.slice(at, end));
      at = end;
    }
    if (whole[at] === '\n') lines.push([]);
    else if (whole[at] !== '\t') break;
    at++;
  }
  const wide = lines.reduce((most, line) => Math.max(most, line.length), 0);
  return lines.map((line) => [...line, ...Array.from({ length: wide - line.length }, () => '')]);
}
