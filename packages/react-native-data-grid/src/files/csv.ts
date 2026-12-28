// Writing CSV.
import { dayText, decimalOf } from '../values';
import { totalValue } from '../data';
import { Bytes, utf8 } from './bytes';
import { clock, fileName, partsOf, tableOf, valueOf, type FileColumn, type FileSource, type GridFile, type Table, type TableOptions } from './table';
import { gather, rest, type MoreOptions } from './more';
import { run, runNow, type Work, type WorkOptions } from './work';

export interface CsvOptions<Row> extends TableOptions<Row> {
  /** The first line: the titles of the columns (default), their ids, or none. */
  header?: 'titles' | 'ids' | false;
  /** Default `,`. */
  delimiter?: string;
  /** Default `.`. */
  decimal?: '.' | ',';
  /**
   * Semicolons and decimal commas where people write 1,5. Excel opens such a file right with a double tap there, but it is
   * another file on each phone: for your own programs leave it out.
   */
  local?: boolean;
  /**
   * Puts `'` before a text that begins with `=`, `+`, `-` or `@`, so that a spreadsheet does not run it as a formula.
   * Default `true`. Reading the file with `readCsv` takes it away again.
   */
  escapeFormulas?: boolean;
}

export const FORMULA = /^[=+\-@\t\r]/;
export const PLAIN_NUMBER = /^[-+]?(\d[\d.,]*|[.,]\d+)(e[-+]?\d+)?%?$/i;

function* lines<Row>({ columns, rows, locale, labels }: Table<Row>, { header = 'titles', local, totals, escapeFormulas = true, ...signs }: CsvOptions<Row>): Work<string[]> {
  const { decimal = local ? decimalOf(locale) : '.' } = signs;
  const { delimiter = decimal === ',' ? ';' : ',' } = signs;
  const special = (text: string) => text.includes('"') || text.includes(delimiter) || text.includes('\n') || text.includes('\r');
  const field = (text: string, safe?: boolean) => {
    const guarded = !safe && escapeFormulas && FORMULA.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text;
    return special(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
  };
  const numberText = (value: number) => (decimal === ',' ? String(value).replace('.', ',') : String(value));
  const dates = columns.map(({ source }) => partsOf(source));
  const cell = (column: FileColumn<Row>, at: number, value: ReturnType<typeof valueOf>) => {
    if (value === null) return '';
    if (typeof value === 'number') return field(numberText(value), true);
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    if (typeof value === 'string') return field(value);
    const { day, time } = dates[at];
    return [day && dayText(value), time && clock(value)].filter(Boolean).join(' ');
  };
  const parts: string[] = [];
  let part = '';
  const add = (fields: string[]) => {
    // A line of one empty cell would be read as no line.
    part += fields.length === 1 && !fields[0] ? '""\r\n' : `${fields.join(delimiter)}\r\n`;
    if (part.length > 32768) {
      parts.push(part);
      part = '';
    }
  };
  if (header) add(columns.map(({ title, source }) => field(header === 'ids' ? source.id : title)));
  for (let index = 0; index < rows.length; index++) {
    add(columns.map((column, at) => cell(column, at, valueOf(column, rows[index]))));
    if (index % 8 === 7) yield index / rows.length;
  }
  if (totals) {
    const sums = columns.map((column, at) => {
      const value = totalValue(column.source, rows);
      if (value === null || value === undefined) return field(column.total ?? '');
      return cell(column, at, column.source.type === 'date' && typeof value === 'number' && column.source.total !== 'count' && typeof column.source.total !== 'function' ? new Date(value) : value);
    });
    if (sums.some(Boolean)) add(sums[0] ? sums : [field(labels.total), ...sums.slice(1)]);
  }
  parts.push(part);
  return parts;
}

/** The table as CSV text, at once. For more than a few thousand rows use `csvFile`, which lets the app draw in between. */
export const toCsv = <Row>(source: FileSource<Row>, options: CsvOptions<Row> = {}): string => runNow(lines(tableOf(source, options), options)).join('');

/** The table as a CSV file. It begins with a mark that tells Excel to read it as UTF-8. */
export const csvFile = async <Row>(source: FileSource<Row>, options: CsvOptions<Row> & MoreOptions<Row> & WorkOptions = {}): Promise<GridFile> => {
  const { table: rows, details, from } = await gather(source, options);
  // A CSV file is one table: the rows, or their details.
  const table: Table<any> = details ?? rows;
  return run((function* (): Work<GridFile> {
    const parts = yield* lines(table, options as CsvOptions<any>);
    const out = new Bytes(parts.length * 33000 + 3);
    out.add(Uint8Array.of(0xef, 0xbb, 0xbf));
    for (const part of parts) {
      out.add(utf8(part));
      yield 0.99;
    }
    return { name: fileName(options.name, 'csv'), mimeType: 'text/csv', data: out.whole() };
  })(), rest(options, from));
};
