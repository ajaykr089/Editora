// Writing Excel files (.xlsx).
import { showOf, totalValue } from '../data';
import type { DataGridColumn } from '../types';
import { parse } from '../color';
import { latin } from '../values';
import { fileName, partsOf, valueOf, type FileColumn, type FileSource, type GridFile, type Table, type TableOptions } from './table';
import { gather, rest as restOf, type MoreOptions } from './more';
import { GridFileError, run, type Work, type WorkOptions } from './work';
import { ZipWriter } from './zip';

export interface ExcelOptions<Row> extends TableOptions<Row> {
  /** Name of the sheet. Default: the name of the file. */
  sheet?: string;
  /** The totals as formulas that follow when someone filters or changes the file. Default `true`, if a column has a total. */
  totals?: boolean;
  /** The arrows for sorting and filtering in the titles. Default `true`, and `false` with groups or a tree: sorting would mix them up. */
  filter?: boolean;
  /** The titles of groups with their totals, and signs at the side to close groups and rows of a tree. Default `true`. */
  groups?: boolean;
  /** The colors of `rules`. Default `true`. */
  colors?: boolean;
  /** Cells drawn as one are one in the file. Excel cannot sort such a sheet. Default `false`. */
  merged?: boolean;
  /** The sheet begins at the right. Pass `I18nManager.isRTL`. */
  rightToLeft?: boolean;
  /** Number formats of Excel by column id, such as `{ total: '#,##0.00' }`. They replace the ones made from `format`. */
  formats?: Readonly<Record<string, string>>;
}

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
/** The most a cell can hold. */
const LONGEST = 32767;

/** Text for XML. Signs that XML cannot hold would make the whole file unreadable. */
const plainXml = /^[\u0020\u0021\u0023-\u0025\u0027-\u003b\u003d\u003f-\u005e\u0060-\ud7ff]*$/;
export function xml(text: string): string {
  if (plainXml.test(text)) return text;
  return text
    // Excel reads _x0041_ as a sign of that number, so a text that has it says that it means itself.
    .replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udfff]/gu, '')
    .replace(/\r\n?/g, '\n').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** 0 is A, 26 is AA. */
export function letters(column: number): string {
  let name = '';
  for (let rest = column + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

const DAY = 86400000;
/** The number Excel has for a date, which knows no time zones: the time on the wall. `null`: before 1900, which it cannot hold. */
export function serialOf(date: Date): number | null {
  const wall = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
  const days = (wall - Date.UTC(1899, 11, 30)) / DAY;
  if (days < 2 || date.getFullYear() > 9999 || date.getFullYear() < 1900) return null;
  // Excel believes that there was a 29 February 1900.
  return days < 61 ? days - 1 : days;
}

interface NumberStyle {
  most: number;
  /** Decimals that are always there. */
  least: number;
  percent: boolean;
  code: (decimals: number) => string;
}

const GENERAL: NumberStyle = { most: 0, least: 0, percent: false, code: () => 'General' };

/** Reads the way a column writes numbers from what it makes of a few of them: not every phone tells the parts of a format. */
export function numberStyle(column: DataGridColumn<any>, locale?: string): NumberStyle {
  if (typeof column.format === 'function') return GENERAL;
  const show = showOf<{ value: number }>({ id: 'n', type: 'number', format: column.format, value: ({ value }) => value }, locale, { yes: '', no: '' });
  const text = (value: number) => latin(show({ value })).replace(/[\u200e\u200f\u061c]/g, '').replace(/\u066a/g, '%');
  const digits = (value: number) => text(value).replace(/\D/g, '');
  const large = text(1234567);
  const found = /\d[\d.,\s\u00a0\u202f'’]*\d/.exec(large);
  // 0.01 is 1% there, and 0.01 or 0 everywhere else.
  const percent = digits(0.01).startsWith('1');
  const start = percent ? '123456700' : '1234567';
  // Shortened, rounded to a few digits, or in other digits: no format of Excel is like it.
  if (!found || !digits(1234567).startsWith(start) || !digits(1).startsWith(percent ? '100' : '1')) return GENERAL;
  const whole = percent ? 3 : 1;
  const least = digits(1).length - whole;
  const most = Math.max(least, digits(1.23456789012345).length - whole);
  const quoted = (part: string) => part.replace(/"/g, '').split(percent ? /(%)/ : /(?!)/).map((each) => (each === '%' && percent ? each : each && `"${each}"`)).join('');
  const before = quoted(large.slice(0, found.index));
  const after = quoted(large.slice(found.index + found[0].length));
  const grouped = !found[0].startsWith('1234567') ? '#,##0' : '0';
  const accounting = text(-1).includes('(');
  return {
    least, most, percent,
    code: (decimals) => {
      const one = `${before}${grouped}${decimals ? `.${'0'.repeat(decimals)}` : ''}${after}`;
      return accounting ? `${one};(${one})` : one;
    },
  };
}

function dateCode(column: DataGridColumn<any>): number | string {
  const { day, time } = partsOf(column);
  // 14, 20 and 22 are the short forms of the reader's own language.
  if (time) return day ? 22 : 20;
  const { dateStyle, day: ofMonth, weekday, month, year } = (typeof column.format === 'object' ? column.format : {}) as Record<string, unknown>;
  if (dateStyle || ofMonth || weekday || (!month && !year)) return 14;
  return month && year ? 'mmm yyyy' : month ? 'mmmm' : 'yyyy';
}

/** Names of sheets have at most 31 signs, and some are not allowed. */
export function sheetName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f[\]:*?/\\]+/g, ' ').replace(/^['\s]+|['\s]+$/g, '').slice(0, 31).replace(/['\s\ud800-\udbff]+$/, '');
  return !clean || /^history$/i.test(clean) ? 'Sheet1' : clean;
}

/** Without rows that someone hid. Closing a group in Excel hides rows too, and there the others are needed: 100 less. */
const SUBTOTALS = { sum: 109, average: 101, min: 105, max: 104, count: 103 };
/** Excel has eight levels, the outermost included. */
const DEEPEST = 7;
const argb = (color: string) => `FF${parse(color).map((part) => part.toString(16).padStart(2, '0')).join('')}`.toUpperCase();

/** The styles of the cells: number format, bold, side and line. Each different one once. */
class Styles {
  private formats: string[] = [];
  private cells: { format: () => number | string; strong?: 'title' | 'total' | 'group'; side?: string; wrap?: boolean; indent?: number; fill?: string; color?: string; bold?: boolean }[] = [{ format: () => 0 }];

  add(cell: Styles['cells'][number]): number {
    return this.cells.push(cell) - 1;
  }

  toXml(): string {
    const id = (format: number | string) => {
      if (typeof format === 'number') return format;
      if (format === 'General') return 0;
      if (!this.formats.includes(format)) this.formats.push(format);
      // The first number that is free for formats of a file.
      return 164 + this.formats.indexOf(format);
    };
    const font = (bold?: boolean, color?: string) => `<font>${bold ? '<b/>' : ''}<sz val="11"/>${color ? `<color rgb="${argb(color)}"/>` : ''}<name val="Calibri"/><family val="2"/></font>`;
    const solid = (color: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${argb(color)}"/><bgColor indexed="64"/></patternFill></fill>`;
    const fonts = [font(), font(true)];
    const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', solid('#f0f1f3')];
    const placeIn = (list: string[], text: string) => (list.includes(text) ? list.indexOf(text) : list.push(text) - 1);
    const cells = this.cells.map(({ format, strong, side, wrap, indent, fill, color, bold }) => {
      const number = id(format());
      const place = `${side || indent ? ` horizontal="${side ?? 'left'}"` : ''}${wrap ? ' vertical="top" wrapText="1"' : ''}${indent ? ` indent="${indent}"` : ''}`;
      const look = strong === 'group' ? 'fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"' : strong === 'title' ? 'fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"' : strong ? 'fontId="1" fillId="0" borderId="2" applyFont="1" applyBorder="1"' : `fontId="${placeIn(fonts, font(bold, color))}" fillId="${fill ? placeIn(fills, solid(fill)) : 0}" borderId="0"${bold || color ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}`;
      return `<xf numFmtId="${number}" ${look} xfId="0"${number ? ' applyNumberFormat="1"' : ''}${place ? ` applyAlignment="1"><alignment${place}/></xf>` : '/>'}`;
    });
    const line = (side: string) => `<border><left/><right/>${side === 'top' ? '<top style="thin"><color auto="1"/></top>' : '<top/>'}${side === 'bottom' ? '<bottom style="thin"><color auto="1"/></bottom>' : '<bottom/>'}<diagonal/></border>`;
    return `${HEAD}<styleSheet xmlns="${MAIN}">${
      this.formats.length ? `<numFmts count="${this.formats.length}">${this.formats.map((format, index) => `<numFmt numFmtId="${164 + index}" formatCode="${xml(format)}"/>`).join('')}</numFmts>` : ''
    }<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="3">${line('')}${line('bottom')}${line('top')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${cells.length}">${cells.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

/** Lines of rows without titles of groups between them. */
function areasOf(groups: Table<unknown>['groups'], rows: number, lineOf: (row: number) => number): [number, number][] {
  const starts = [...new Set([0, ...groups.map(({ from }) => from)])];
  return starts.flatMap((from, index): [number, number][] => { const end = starts[index + 1] ?? rows; return end > from ? [[lineOf(from), lineOf(end - 1)]] : []; });
}

/** Bars are the one color that Excel has to draw itself. */
function barsOf<Row>(bars: Table<Row>['bars'], columns: readonly FileColumn<Row>[], areas: readonly [number, number][]): string {
  if (!areas.length) return '';
  return bars.map(({ columnId, low, high, color }, index) => {
    const at = columns.findIndex(({ source }) => source.id === columnId);
    if (at < 0) return '';
    const end = (value: number) => (columns[at].source.type === 'date' ? serialOf(new Date(value)) ?? 0 : value);
    const where = areas.map(([from, to]) => `${letters(at)}${from}:${letters(at)}${to}`).join(' ');
    return `<conditionalFormatting sqref="${where}"><cfRule type="dataBar" priority="${index + 1}"><dataBar minLength="0" maxLength="100"><cfvo type="num" val="${end(low)}"/><cfvo type="num" val="${end(high)}"/><color rgb="${argb(color)}"/></dataBar></cfRule></conditionalFormatting>`;
  }).join('');
}

/** Cells drawn as one. No two areas may share a cell: Excel would call the file damaged. */
function mergesOf<Row>(columns: readonly FileColumn<Row>[], rows: readonly Row[], lineOf: (row: number) => number): string {
  const taken = new Set<string>();
  const areas: string[] = [];
  rows.forEach((row, index) => {
    for (let at = 0; at < columns.length; at++) {
      let to = Math.min(columns.length, at + Math.max(1, Math.floor(columns[at].source.span?.(row) ?? 1) || 1)) - 1;
      // Pinned columns are a part of their own.
      while (to > at && columns[to].pinned !== columns[at].pinned) to--;
      if (to === at) continue;
      areas.push(`${letters(at)}${lineOf(index)}:${letters(to)}${lineOf(index)}`);
      for (let each = at; each <= to; each++) taken.add(`${index}/${each}`);
      at = to;
    }
  });
  columns.forEach(({ source: { mergeRows }, text }, at) => {
    if (!mergeRows) return;
    const alike = (above: Row, below: Row) => (typeof mergeRows === 'function' ? mergeRows(above, below) : text(above) !== '' && text(above) === text(below));
    let first = 0;
    for (let index = 1; index <= rows.length; index++) {
      if (index < rows.length && !taken.has(`${index - 1}/${at}`) && !taken.has(`${index}/${at}`) && lineOf(index) === lineOf(index - 1) + 1 && alike(rows[index - 1], rows[index])) continue;
      if (index - first > 1) areas.push(`${letters(at)}${lineOf(first)}:${letters(at)}${lineOf(index - 1)}`);
      first = index;
    }
  });
  return areas.length ? `<mergeCells count="${areas.length}">${areas.map((area) => `<mergeCell ref="${area}"/>`).join('')}</mergeCells>` : '';
}

/** Work that is one part of the way. */
function* part<T>(work: Work<T>, from: number, size: number): Work<T> {
  let step = work.next();
  while (!step.done) {
    yield from + step.value * size;
    step = work.next();
  }
  return step.value;
}

/** What the sheets of a file share. */
interface Book {
  zip: ZipWriter;
  styles: Styles;
  text: (value: string) => number;
}
interface Written {
  title: string;
  /** The cells with arrows, if there are any. */
  filtered?: string;
}

function* writeSheet<Row>({ zip, styles, text }: Book, number: number, title: string, { columns, rows, locale, labels, ...more }: Table<Row>, { totals = true, groups: grouped = true, colors = true, merged = false, rightToLeft = false, formats = {}, ...rest }: ExcelOptions<Row>): Work<Written> {
  const groups = grouped ? more.groups : [];
  const depths = grouped ? more.depths : undefined;
  const { filter = !groups.length && !depths && !merged } = rest;
  const painters = colors ? more.painters : undefined;
  const bars = colors ? more.bars : [];
  // The sides of texts in a sheet from right to left.
  const begin = rightToLeft ? 'right' : 'left';
  if (!columns.length) throw new GridFileError('there are no columns to write.', 'no-sheet');
  if (rows.length + groups.length > 1048574 || columns.length > 16384) throw new GridFileError('Excel holds 1,048,576 rows and 16,384 columns at most.', 'too-large');
  const side = ({ align }: FileColumn<Row>) => (align === 'center' ? 'center' : (align === 'start') === rightToLeft ? 'right' : 'left');
  const looks = columns.map((column) => {
    const { source } = column;
    const { type = 'text' } = source;
    const own = formats[source.id];
    const style = type === 'number' ? numberStyle(source, locale) : GENERAL;
    const look = { style, seen: style.least, cell: 0, title: 0, total: 0, group: 0, letters: '', plain: {} as Parameters<Styles['add']>[0] };
    // Known when all numbers were seen: a format with places that may be empty shows "12." for 12.
    const format = () => own ?? (type === 'date' ? dateCode(source) : type === 'number' ? style.code(look.seen) : 0);
    // Excel puts numbers and dates at one side and texts at the other by itself.
    const usual = type === 'number' ? 'end' : type === 'boolean' ? 'center' : type === 'date' ? '' : 'start';
    look.plain = { format, side: column.align === usual && !rightToLeft ? undefined : side(column), wrap: !!column.source.wrap };
    look.cell = styles.add(look.plain);
    look.title = styles.add({ format: () => 0, strong: 'title', side: side(column) });
    const sum = source.total;
    const added = {
      side: side(column),
      format: sum === 'count' || typeof sum === 'function' ? () => (sum === 'count' ? 3 : 0) : sum === 'average' && !own && type === 'number' ? () => style.code(Math.max(look.seen, Math.min(2, style.most))) : format,
    };
    look.total = styles.add({ ...added, strong: 'total' });
    look.group = groups.length ? styles.add({ ...added, strong: 'group' }) : 0;
    return look;
  });
  looks.forEach((look, at) => (look.letters = letters(at)));

  // Each color and each depth once.
  const special = new Map<string, number>();
  const lookOf = (at: number, row: Row, depth: number): number => {
    const whole = painters?.row?.(row)?.style;
    const own = painters?.cell(columns[at].source.id)?.(row)?.style;
    if (!whole && !own && !depth) return looks[at].cell;
    const { backgroundColor: fill, color, fontWeight } = { ...whole, ...own };
    const key = `${at}/${depth}/${fill}/${color}/${fontWeight}`;
    let look = special.get(key);
    if (look === undefined) special.set(key, (look = fill || color || fontWeight || depth ? styles.add({ ...looks[at].plain, ...(depth && { side: looks[at].plain.side ?? begin, indent: depth }), fill, color, bold: !!fontWeight }) : looks[at].cell));
    return look;
  };

  const cell = (at: number, line: number, look: number, value: ReturnType<typeof valueOf>, formula?: string): string => {
    const start = `<c r="${looks[at].letters}${line}" s="${look}"`;
    const f = formula ? `<f>${xml(formula)}</f>` : '';
    if (value === null || value === '') return f ? `${start}>${f}</c>` : look === looks[at].cell ? '' : `${start}/>`;
    if (typeof value === 'string' && f) return `${start} t="str">${f}<v>${xml(value)}</v></c>`;
    if (typeof value === 'number') return `${start}>${f}<v>${value}</v></c>`;
    if (typeof value === 'boolean') return `${start} t="b">${f}<v>${value ? 1 : 0}</v></c>`;
    if (typeof value === 'string') return `${start} t="s"><v>${text(value.length > LONGEST ? value.slice(0, LONGEST) : value)}</v></c>`;
    const serial = serialOf(value);
    if (serial === null) return `${start} t="s"><v>${text(value.toISOString().slice(0, 10))}</v></c>`;
    return `${start}>${f}<v>${serial}</v></c>`;
  };

  const end = letters(columns.length - 1);
  const last = rows.length + groups.length + 1;
  /** How many titles of groups come before a row that is written. */
  const titlesTo = (row: number) => {
    let low = 0;
    let high = groups.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (groups[middle].from <= row) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const lineOf = (row: number) => row + 2 + titlesTo(row);
  const deepest = Math.min(DEEPEST, groups.length ? groups.reduce((most, { depth }) => Math.max(most, depth + 1), 0) : (depths ?? []).reduce((most, depth) => Math.max(most, depth), 0));
  const pinned = columns.findIndex(({ pinned: is }) => !is);
  const still = pinned < 0 ? 0 : pinned;

  // The totals first, to know whether there is such a row.
  const totalsOf = (some: readonly Row[], given: (column: FileColumn<Row>) => string | undefined) => columns.map((column) => {
    if (!totals) return null;
    const value = some.length ? totalValue(column.source, some) : null;
    return value === null || value === undefined ? given(column) ?? null : value;
  });
  const shown = totalsOf(rows, ({ total }) => total);
  /** Totals of some lines, as formulas where Excel has one. */
  const totalCells = (line: number, values: ReturnType<typeof totalsOf>, look: 'total' | 'group', from: number, to: number, first: (value: ReturnType<typeof valueOf>) => string) =>
    columns.map(({ source: { total, type } }, at) => {
      let value: ReturnType<typeof valueOf> = values[at];
      if (look === 'group' && !at) return first(value);
      const counts = typeof total === 'string' && value !== null && value !== '' && (total === 'count' || type === 'number' || type === 'date');
      const kind = SUBTOTALS[total as keyof typeof SUBTOTALS] - (deepest ? 100 : 0);
      const formula = counts ? `SUBTOTAL(${kind},${looks[at].letters}${from}:${looks[at].letters}${to})` : undefined;
      if (type === 'date' && typeof total === 'string' && total !== 'count' && typeof value === 'number') value = new Date(value);
      if (value === null && !at) return first(value);
      return cell(at, line, looks[at][look], value, formula);
    }).join('');
  const sums = shown.some((value) => value !== null && value !== '');

  zip.begin(`xl/worksheets/sheet${number}.xml`);
  const corner = `${letters(still)}2`;
  const pane = still ? 'bottomRight' : 'bottomLeft';
  zip.write(`${HEAD}<worksheet xmlns="${MAIN}"><sheetPr>${deepest ? '<outlinePr summaryBelow="0"/>' : ''}<pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${end}${last + (sums ? 1 : 0)}"/><sheetViews><sheetView${rightToLeft ? ' rightToLeft="1"' : ''}${number === 1 ? ' tabSelected="1"' : ''} workbookViewId="0"><pane${still ? ` xSplit="${still}"` : ''} ySplit="1" topLeftCell="${corner}" activePane="${pane}" state="frozen"/><selection pane="${pane}" activeCell="${corner}" sqref="${corner}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"${deepest ? ` outlineLevelRow="${deepest}"` : ''}/><cols>${
    columns.map(({ width }, at) => `<col min="${at + 1}" max="${at + 1}" width="${Math.max(4, Math.min(255, Math.round((width / 7) * 100) / 100))}" customWidth="1"/>`).join('')
  }</cols><sheetData>`);
  zip.write(`<row r="1">${columns.map((column, at) => cell(at, 1, looks[at].title, column.title)).join('')}</row>`);
  let part = '';
  const titleLooks: number[] = [];
  let next = 0;
  for (let index = 0; index < rows.length; index++) {
    for (; next < groups.length && groups[next].from === index; next++) {
      const { text: name, depth, from, end: until, total } = groups[next];
      const line = from + 2 + next;
      const [first, to] = [lineOf(from), lineOf(until - 1)];
      const some = rows.slice(from, until);
      part += `<row r="${line}"${depth ? ` outlineLevel="${Math.min(DEEPEST, depth)}"` : ''}>${totalCells(line, totalsOf(some, ({ source }) => total(source.id) || undefined), 'group', line + 1, to, () => {
        const short = name.length > 200 ? `${name.slice(0, 200)}…` : name;
        const quoted = short.replace(/"/g, '""');
        // The number follows a filter, counted where no cell is empty. Excel leaves cells with SUBTOTAL out of other totals, so this one is in every title.
        const full = columns.findIndex((column) => some.every((row) => { const value = valueOf(column, row); return value !== null && value !== ''; }));
        const area = (at: number) => `${looks[at].letters}${first}:${looks[at].letters}${to}`;
        const formula = full < 0 ? `"${quoted} (${some.length})"&LEFT(SUBTOTAL(3,${area(0)}),0)` : `"${quoted} ("&SUBTOTAL(3,${area(full)})&")"`;
        titleLooks[depth] ??= styles.add({ format: () => 0, strong: 'group', side: begin, indent: Math.min(15, depth) });
        return cell(0, line, titleLooks[depth], `${short} (${some.length})`, formula);
      })}</row>`;
    }
    const line = lineOf(index);
    const level = groups.length ? deepest : Math.min(DEEPEST, depths?.[index] ?? 0);
    part += `<row r="${line}"${level ? ` outlineLevel="${level}"` : ''}>`;
    for (let at = 0; at < columns.length; at++) {
      const look = looks[at];
      const value = valueOf(columns[at], rows[index]);
      if (typeof value === 'number' && look.seen < look.style.most && !(Number.isInteger(value) && !look.style.percent)) {
        const decimals = (String(+(look.style.percent ? value * 100 : value).toFixed(look.style.most)).split('.')[1] ?? '').length;
        if (decimals > look.seen) look.seen = decimals;
      }
      part += cell(at, line, painters || depths ? lookOf(at, rows[index], at ? 0 : Math.min(15, depths?.[index] ?? 0)) : look.cell, value);
    }
    part += '</row>';
    if (part.length > 16384) {
      zip.write(part);
      part = '';
      yield index / rows.length;
    }
  }
  if (sums) {
    const line = last + 1;
    part += `<row r="${line}">${totalCells(line, shown, 'total', 2, last, () => cell(0, line, looks[0].total, labels.total))}</row>`;
  }
  zip.write(`${part}</sheetData>${filter ? `<autoFilter ref="A1:${end}${last}"/>` : ''}${merged ? mergesOf(columns, rows, lineOf) : ''}${barsOf(bars, columns, areasOf(groups, rows.length, lineOf))}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`);
  return { title, filtered: filter ? `$A$1:$${end}$${last}` : undefined };
}

function* write<Row>(table: Table<Row>, details: Table<any> | undefined, { name, sheet = name?.replace(/\.xlsx$/i, '') ?? 'Sheet1', ...options }: ExcelOptions<Row>, detailSheet = 'Details'): Work<Uint8Array> {
  const zip = new ZipWriter();
  const strings = new Map<string, number>();
  let used = 0;
  const text = (value: string) => {
    used++;
    let at = strings.get(value);
    if (at === undefined) strings.set(value, (at = strings.size));
    return at;
  };
  const book: Book = { zip, styles: new Styles(), text };
  const numbers = details ? [1, 2] : [1];
  zip.file('[Content_Types].xml', `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${MIME}.main+xml"/>${numbers.map((number) => `<Override PartName="/xl/worksheets/sheet${number}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`);
  zip.file('_rels/.rels', `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);

  const first = sheetName(sheet);
  const share = 0.9 / numbers.length;
  const sheets = [yield* part(writeSheet(book, 1, first, table, options), 0, share)];
  if (details) {
    // No two sheets may have the same name, in capitals or not.
    let second = sheetName(detailSheet);
    if (second.toLowerCase() === first.toLowerCase()) second = `${second.slice(0, 29).trim()} 2`;
    const { totals, rightToLeft, formats } = options;
    sheets.push(yield* part(writeSheet(book, 2, second, details, { totals, rightToLeft, formats: Object.fromEntries(Object.entries(formats ?? {}).flatMap(([id, code]) => [[`row.${id}`, code], [`item.${id}`, code]])) }), share, share));
  }
  zip.file('xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${sheets.map(({ title }, at) => `<sheet name="${xml(title)}" sheetId="${at + 1}" r:id="rId${at + 1}"/>`).join('')}</sheets><definedNames>${sheets.map(({ title, filtered }, at) => {
    const inFormula = xml(`'${title.replace(/'/g, "''")}'`);
    return `${filtered ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${at}" hidden="1">${inFormula}!${filtered}</definedName>` : ''}<definedName name="_xlnm.Print_Titles" localSheetId="${at}">${inFormula}!$1:$1</definedName>`;
  }).join('')}</definedNames></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${numbers.map((number) => `<Relationship Id="rId${number}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${number}.xml"/>`).join('')}<Relationship Id="rId${numbers.length + 1}" Type="${OFFICE}/styles" Target="styles.xml"/><Relationship Id="rId${numbers.length + 2}" Type="${OFFICE}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);
  yield 0.9;

  zip.begin('xl/sharedStrings.xml');
  let written = `${HEAD}<sst xmlns="${MAIN}" count="${used}" uniqueCount="${strings.size}">`;
  let done = 0;
  for (const value of strings.keys()) {
    written += `<si><t${/^\s|\s$|[\r\n]/.test(value) ? ' xml:space="preserve"' : ''}>${xml(value)}</t></si>`;
    done++;
    if (written.length > 16384) {
      zip.write(written);
      written = '';
      yield 0.9 + (done / strings.size) * 0.09;
    }
  }
  zip.write(`${written}</sst>`);
  zip.file('xl/styles.xml', book.styles.toXml());
  return zip.finish();
}

/**
 * The table as an Excel file: numbers, dates and yes and no as such, with the formats and widths of the grid, the title and
 * the pinned columns in place while people scroll, and totals.
 */
export async function excelFile<Row>(source: FileSource<Row>, options: ExcelOptions<Row> & MoreOptions<Row> & WorkOptions = {}): Promise<GridFile> {
  const { table, details, from } = await gather(source, { totals: true, ...options });
  return { name: fileName(options.name, 'xlsx'), mimeType: MIME, data: await run(write(table, details, options, options.details?.sheet), restOf(options, from)) };
}
