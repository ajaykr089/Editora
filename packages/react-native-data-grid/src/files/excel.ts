// Writing Excel files (.xlsx).
import { showOf, totalValue } from '../data';
import type { DataGridColumn } from '../types';
import { latin } from '../values';
import { fileName, partsOf, tableOf, valueOf, type FileColumn, type FileSource, type GridFile, type Table, type TableOptions } from './table';
import { GridFileError, run, type Work, type WorkOptions } from './work';
import { ZipWriter } from './zip';

export interface ExcelOptions<Row> extends TableOptions<Row> {
  /** Name of the sheet. Default: the name of the file. */
  sheet?: string;
  /** The totals as formulas that follow when someone filters or changes the file. Default `true`, if a column has a total. */
  totals?: boolean;
  /** The arrows for sorting and filtering in the titles. Default `true`. */
  filter?: boolean;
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

const SUBTOTALS = { sum: 109, average: 101, min: 105, max: 104, count: 103 };

/** The styles of the cells: number format, bold, side and line. Each different one once. */
class Styles {
  private formats: string[] = [];
  private cells: { format: () => number | string; strong?: 'title' | 'total'; side?: string; wrap?: boolean }[] = [{ format: () => 0 }];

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
    const cells = this.cells.map(({ format, strong, side, wrap }) => {
      const number = id(format());
      const look = strong === 'title' ? 'fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"' : strong ? 'fontId="1" fillId="0" borderId="2" applyFont="1" applyBorder="1"' : 'fontId="0" fillId="0" borderId="0"';
      return `<xf numFmtId="${number}" ${look} xfId="0"${number ? ' applyNumberFormat="1"' : ''}${side || wrap ? ` applyAlignment="1"><alignment${side ? ` horizontal="${side}"` : ''}${wrap ? ' vertical="top" wrapText="1"' : ''}/></xf>` : '/>'}`;
    });
    const line = (side: string) => `<border><left/><right/>${side === 'top' ? '<top style="thin"><color auto="1"/></top>' : '<top/>'}${side === 'bottom' ? '<bottom style="thin"><color auto="1"/></bottom>' : '<bottom/>'}<diagonal/></border>`;
    const font = (bold: string) => `<font>${bold}<sz val="11"/><name val="Calibri"/><family val="2"/></font>`;
    return `${HEAD}<styleSheet xmlns="${MAIN}">${
      this.formats.length ? `<numFmts count="${this.formats.length}">${this.formats.map((format, index) => `<numFmt numFmtId="${164 + index}" formatCode="${xml(format)}"/>`).join('')}</numFmts>` : ''
    }<fonts count="2">${font('')}${font('<b/>')}</fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F1F3"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="3">${line('')}${line('bottom')}${line('top')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${cells.length}">${cells.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

function* write<Row>({ columns, rows, locale, labels }: Table<Row>, { name, sheet = name?.replace(/\.xlsx$/i, '') ?? 'Sheet1', totals = true, filter = true, rightToLeft = false, formats = {} }: ExcelOptions<Row>): Work<Uint8Array> {
  if (!columns.length) throw new GridFileError('there are no columns to write.', 'no-sheet');
  if (rows.length > 1048574 || columns.length > 16384) throw new GridFileError('Excel holds 1,048,576 rows and 16,384 columns at most.', 'too-large');
  const styles = new Styles();
  const strings = new Map<string, number>();
  let used = 0;
  const text = (value: string) => {
    used++;
    let at = strings.get(value);
    if (at === undefined) strings.set(value, (at = strings.size));
    return at;
  };
  const side = ({ align }: FileColumn<Row>) => (align === 'center' ? 'center' : (align === 'start') === rightToLeft ? 'right' : 'left');
  const looks = columns.map((column) => {
    const { source } = column;
    const { type = 'text' } = source;
    const own = formats[source.id];
    const style = type === 'number' ? numberStyle(source, locale) : GENERAL;
    const look = { style, seen: style.least, cell: 0, title: 0, total: 0, letters: '' };
    // Known when all numbers were seen: a format with places that may be empty shows "12." for 12.
    const format = () => own ?? (type === 'date' ? dateCode(source) : type === 'number' ? style.code(look.seen) : 0);
    // Excel puts numbers and dates at one side and texts at the other by itself.
    const usual = type === 'number' ? 'end' : type === 'boolean' ? 'center' : type === 'date' ? '' : 'start';
    look.cell = styles.add({ format, side: column.align === usual && !rightToLeft ? undefined : side(column), wrap: !!column.source.wrap });
    look.title = styles.add({ format: () => 0, strong: 'title', side: side(column) });
    const sum = source.total;
    look.total = styles.add({
      strong: 'total', side: side(column),
      format: sum === 'count' || typeof sum === 'function' ? () => (sum === 'count' ? 3 : 0) : sum === 'average' && !own && type === 'number' ? () => style.code(Math.max(look.seen, Math.min(2, style.most))) : format,
    });
    return look;
  });
  looks.forEach((look, at) => (look.letters = letters(at)));

  const cell = (at: number, line: number, look: number, value: ReturnType<typeof valueOf>, formula?: string): string => {
    const start = `<c r="${looks[at].letters}${line}" s="${look}"`;
    const f = formula ? `<f>${formula}</f>` : '';
    if (value === null || value === '') return f ? `${start}>${f}</c>` : '';
    if (typeof value === 'number') return `${start}>${f}<v>${value}</v></c>`;
    if (typeof value === 'boolean') return `${start} t="b">${f}<v>${value ? 1 : 0}</v></c>`;
    if (typeof value === 'string') return `${start} t="s"><v>${text(value.length > LONGEST ? value.slice(0, LONGEST) : value)}</v></c>`;
    const serial = serialOf(value);
    if (serial === null) return `${start} t="s"><v>${text(value.toISOString().slice(0, 10))}</v></c>`;
    return `${start}>${f}<v>${serial}</v></c>`;
  };

  const end = letters(columns.length - 1);
  const last = rows.length + 1;
  const pinned = columns.findIndex(({ pinned: is }) => !is);
  const still = pinned < 0 ? 0 : pinned;
  const title = sheetName(sheet);
  const inFormula = xml(`'${title.replace(/'/g, "''")}'`);

  // The totals first, to know whether there is such a row.
  const shown = columns.map(({ source, total }) => {
    if (!totals) return null;
    const value = rows.length ? totalValue(source, rows) : null;
    return value === null || value === undefined ? total ?? null : value;
  });
  const sums = shown.some((value) => value !== null && value !== '');

  const zip = new ZipWriter();
  zip.file('[Content_Types].xml', `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${MIME}.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`);
  zip.file('_rels/.rels', `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file('xl/workbook.xml', `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets><sheet name="${xml(title)}" sheetId="1" r:id="rId1"/></sheets><definedNames>${
    filter ? `<definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${inFormula}!$A$1:$${end}$${last}</definedName>` : ''
  }<definedName name="_xlnm.Print_Titles" localSheetId="0">${inFormula}!$1:$1</definedName></definedNames></workbook>`);
  zip.file('xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/><Relationship Id="rId3" Type="${OFFICE}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`);

  zip.begin('xl/worksheets/sheet1.xml');
  const corner = `${letters(still)}2`;
  const pane = still ? 'bottomRight' : 'bottomLeft';
  zip.write(`${HEAD}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${end}${last + (sums ? 1 : 0)}"/><sheetViews><sheetView${rightToLeft ? ' rightToLeft="1"' : ''} tabSelected="1" workbookViewId="0"><pane${still ? ` xSplit="${still}"` : ''} ySplit="1" topLeftCell="${corner}" activePane="${pane}" state="frozen"/><selection pane="${pane}" activeCell="${corner}" sqref="${corner}"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${
    columns.map(({ width }, at) => `<col min="${at + 1}" max="${at + 1}" width="${Math.max(4, Math.min(255, Math.round((width / 7) * 100) / 100))}" customWidth="1"/>`).join('')
  }</cols><sheetData>`);
  zip.write(`<row r="1">${columns.map((column, at) => cell(at, 1, looks[at].title, column.title)).join('')}</row>`);
  let part = '';
  for (let index = 0; index < rows.length; index++) {
    const line = index + 2;
    part += `<row r="${line}">`;
    for (let at = 0; at < columns.length; at++) {
      const look = looks[at];
      const value = valueOf(columns[at], rows[index]);
      if (typeof value === 'number' && look.seen < look.style.most && !(Number.isInteger(value) && !look.style.percent)) {
        const decimals = (String(+(look.style.percent ? value * 100 : value).toFixed(look.style.most)).split('.')[1] ?? '').length;
        if (decimals > look.seen) look.seen = decimals;
      }
      part += cell(at, line, look.cell, value);
    }
    part += '</row>';
    if (part.length > 16384) {
      zip.write(part);
      part = '';
      yield (index / rows.length) * 0.9;
    }
  }
  if (sums) {
    const line = last + 1;
    part += `<row r="${line}">`;
    columns.forEach(({ source: { total, type } }, at) => {
      let value: ReturnType<typeof valueOf> = shown[at];
      const counts = typeof total === 'string' && value !== null && (total === 'count' || type === 'number' || type === 'date');
      const formula = counts ? `SUBTOTAL(${SUBTOTALS[total as keyof typeof SUBTOTALS]},${looks[at].letters}2:${looks[at].letters}${last})` : undefined;
      if (type === 'date' && typeof total === 'string' && total !== 'count' && typeof value === 'number') value = new Date(value);
      part += cell(at, line, looks[at].total, value === null && !at ? labels.total : value, formula);
    });
    part += '</row>';
  }
  zip.write(`${part}</sheetData>${filter ? `<autoFilter ref="A1:${end}${last}"/>` : ''}<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToHeight="0"/></worksheet>`);
  yield 0.9;

  zip.begin('xl/sharedStrings.xml');
  part = `${HEAD}<sst xmlns="${MAIN}" count="${used}" uniqueCount="${strings.size}">`;
  let done = 0;
  for (const value of strings.keys()) {
    part += `<si><t${/^\s|\s$|[\r\n]/.test(value) ? ' xml:space="preserve"' : ''}>${xml(value)}</t></si>`;
    done++;
    if (part.length > 16384) {
      zip.write(part);
      part = '';
      yield 0.9 + (done / strings.size) * 0.09;
    }
  }
  zip.write(`${part}</sst>`);
  zip.file('xl/styles.xml', styles.toXml());
  return zip.finish();
}

/**
 * The table as an Excel file: numbers, dates and yes and no as such, with the formats and widths of the grid, the title and
 * the pinned columns in place while people scroll, and totals.
 */
export async function excelFile<Row>(source: FileSource<Row>, options: ExcelOptions<Row> & WorkOptions = {}): Promise<GridFile> {
  const table = tableOf(source, { totals: true, ...options });
  return { name: fileName(options.name, 'xlsx'), mimeType: MIME, data: await run(write(table, options), options) };
}
