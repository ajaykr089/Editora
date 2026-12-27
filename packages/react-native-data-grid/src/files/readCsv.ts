// Reading CSV from any program.
import { decodeAny } from './bytes';
import { FORMULA, PLAIN_NUMBER } from './csv';
import type { SheetData } from './rows';
import { GridFileError, run, runNow, type Work, type WorkOptions } from './work';

export interface ReadCsvOptions extends WorkOptions {
  /** Default: found out from the first lines. */
  delimiter?: string;
  /** In bytes. A larger file throws. Default 50 MB. */
  maxSize?: number;
}

/** Fields as RFC 4180 has them, and as others write them: quotes in the middle of a field are just quotes. */
function* parse(text: string, delimiter: string, most = Infinity): Work<string[][]> {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  let line = text.indexOf('\n');
  let feed = text.indexOf('\r');
  let cut = text.indexOf(delimiter);
  const next = (found: number, sign: string) => (found >= 0 && found < at ? text.indexOf(sign, at) : found);
  while (at < text.length || row.length) {
    let field = '';
    if (text.charCodeAt(at) === 34) {
      let from = at + 1;
      let end = text.indexOf('"', from);
      const parts: string[] = [];
      while (end >= 0 && text.charCodeAt(end + 1) === 34) {
        parts.push(text.slice(from, end + 1));
        from = end + 2;
        end = text.indexOf('"', from);
      }
      // A quote that never ends would swallow the rest of the file: then it is just a sign.
      if (end >= 0) {
        parts.push(text.slice(from, end));
        field = parts.join('');
        at = end + 1;
      }
    }
    line = next(line, '\n');
    feed = next(feed, '\r');
    cut = next(cut, delimiter);
    const over = line < 0 ? feed : feed < 0 ? line : Math.min(line, feed);
    const cell = cut >= 0 && (over < 0 || cut < over);
    const end = cell ? cut : over < 0 ? text.length : over;
    row.push(field + text.slice(at, end));
    at = end + (cell ? delimiter.length : 1);
    if (cell) continue;
    if (text[end] === '\r' && text[at] === '\n') at++;
    rows.push(row);
    row = [];
    if (rows.length >= most) return rows;
    if (rows.length % 32 === 0) yield at / text.length;
  }
  return rows;
}

/** The sign that cuts the first lines into the same number of fields, the most fields first. */
function delimiterOf(text: string): string {
  const start = text.slice(0, 65536);
  let best = ',';
  let most = 0;
  for (const sign of [',', ';', '\t', '|']) {
    if (!start.includes(sign)) continue;
    const rows = runNow(parse(start, sign, 21));
    // The last one may be cut off.
    if (rows.length > 1 && (rows.length > 20 || start.length < text.length)) rows.pop();
    const times = new Map<number, number>();
    for (const { length } of rows) times.set(length, (times.get(length) ?? 0) + 1);
    for (const [wide, count] of times) {
      const score = wide > 1 ? (count / rows.length) * 100 + Math.min(wide, 50) / 100 : 0;
      if (score > most) [best, most] = [sign, score];
    }
  }
  return best;
}

/** Reads CSV: text, or the bytes of a file in UTF-8, UTF-16 or Windows-1252. All cells are texts; `rowsFrom` makes rows of them. */
export async function readCsv(data: string | Uint8Array | ArrayBuffer, { delimiter, maxSize = 50 * 1024 * 1024, ...work }: ReadCsvOptions = {}): Promise<SheetData> {
  const size = typeof data === 'string' ? data.length : data.byteLength;
  if (size > maxSize) throw new GridFileError(`the file is larger than ${maxSize} bytes.`, 'too-large');
  return run((function* (): Work<SheetData> {
    let text = typeof data === 'string' ? data.replace(/^\ufeff/, '') : yield* decodeAny(data instanceof ArrayBuffer ? new Uint8Array(data) : data);
    // Excel's own note about the delimiter.
    const note = /^sep=(.)\r?\n/i.exec(text);
    if (note) text = text.slice(note[0].length);
    const sign = delimiter ?? note?.[1] ?? delimiterOf(text);
    const rows = yield* parse(text, sign);
    let line = 0;
    for (const row of rows) {
      row.forEach((field, at) => {
        // The sign that keeps a spreadsheet from running a text as a formula.
        if (field.charCodeAt(0) === 39 && FORMULA.test(field.slice(1)) && !PLAIN_NUMBER.test(field.slice(1))) row[at] = field.slice(1);
      });
      if (++line % 64 === 0) yield 0.99;
    }
    return { rows, delimiter: sign };
  })(), work);
}
