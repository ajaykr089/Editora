// Reading the values of Excel files.
import type { FileValue, SheetData } from './rows';
import { dateOf } from './serial';
import { GridFileError, run, type Work, type WorkOptions } from './work';
import { openZip, type Zip } from './zip';

export interface ReadExcelOptions extends WorkOptions {
  /** Name of the sheet, or its place. Default: the first one that is not hidden. */
  sheet?: string | number;
  /** Of the file in bytes. Default 50 MB. */
  maxSize?: number;
  /** Of what is in it, when it is unpacked. Default 200 MB. */
  maxUnpacked?: number;
}

/** Something in the file that is not in `rows`. */
export type LeftOutKind = 'formulas' | 'totals' | 'errors' | 'merged' | 'pictures' | 'comments' | 'links' | 'rules' | 'sheets' | 'macros';
export interface LeftOut {
  kind: LeftOutKind;
  count: number;
}

export interface ExcelData extends SheetData {
  /** Name of the sheet that was read. */
  sheet: string;
  /** Names of all sheets, hidden ones too. */
  sheets: string[];
  /**
   * What was not taken over. `formulas`: their last results are there. `totals`: rows with subtotals, which are no data.
   * `errors`: cells such as #DIV/0!, now empty. `merged`: the value is in the first cell. `pictures`: also charts.
   * `rules`: colors by value, and checks. `sheets`: the others.
   */
  leftOut: LeftOut[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plainText = (text: string) =>
  text.includes('&') ? text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (whole, hex?: string, digits?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = hex ? parseInt(hex, 16) : Number(digits);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  }) : text;
/** Excel writes signs that XML cannot hold as _x0007_. */
const cellText = (text: string) => plainText(text).replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

const attributes = new Map<string, RegExp>();
function attribute(tag: string, name: string): string | undefined {
  let pattern = attributes.get(name);
  if (!pattern) attributes.set(name, (pattern = new RegExp(`\\s(?:[\\w.-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)));
  const found = pattern.exec(tag);
  return found ? plainText(found[1] ?? found[2]) : undefined;
}

/** Walks through the tags of a file, without a tree: a sheet has hundreds of thousands of them. */
class Tags {
  /** Without prefix. */
  name = '';
  closing = false;
  /** `<a/>` */
  single = false;
  /** With the attributes. */
  tag = '';
  at = 0;
  constructor(readonly xml: string) {}

  next(): boolean {
    const { xml } = this;
    for (;;) {
      const from = xml.indexOf('<', this.at);
      if (from < 0) return false;
      const sign = xml.charCodeAt(from + 1);
      if (sign === 33 || sign === 63) {
        // Comments and declarations. CDATA is read by `text`.
        const [end, size] = xml.startsWith('<!--', from) ? ['-->', 3] : xml.startsWith('<![CDATA[', from) ? [']]>', 3] : ['>', 1];
        const to = xml.indexOf(end as string, from + 2);
        if (to < 0) return false;
        this.at = to + (size as number);
        continue;
      }
      let to = xml.indexOf('>', from);
      // A > can stand in the value of an attribute.
      while (to >= 0 && xml.slice(from, to).split('"').length % 2 === 0) to = xml.indexOf('>', to + 1);
      if (to < 0) return false;
      this.closing = sign === 47;
      this.single = xml.charCodeAt(to - 1) === 47;
      this.tag = xml.slice(from, to);
      const [, name] = /^<\/?(?:[^\s:/>]+:)?([^\s/>]+)/.exec(this.tag) ?? ['', ''];
      this.name = name;
      this.at = to + 1;
      return true;
    }
  }

  /** The text up to the next tag. */
  text(): string {
    const { xml, at } = this;
    if (this.single) return '';
    if (xml.startsWith('<![CDATA[', at)) return xml.slice(at + 9, xml.indexOf(']]>', at)).replace(/&/g, '&amp;');
    const to = xml.indexOf('<', at);
    return to < 0 ? '' : xml.slice(at, to);
  }
}

/** Whether a number with this format is a date: it has a letter for a part of one, outside of quotes and brackets. */
export function isDateFormat(format: string): boolean {
  const code = format.replace(/"[^"]*"|\\.|[_*]./g, '').replace(/\[(?!(?:h+|m+|s+)\])[^\]]*\]/gi, '').split(';')[0];
  return !/general/i.test(code) && /[ymdhs]/i.test(code);
}
const DATE_IDS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

/** The styles whose numbers are dates. */
function dateStyles(xml: string | undefined): Set<number> {
  const found = new Set<number>();
  if (!xml) return found;
  const formats = new Map<number, string>();
  const tags = new Tags(xml);
  let inside = false;
  let style = 0;
  while (tags.next()) {
    if (tags.name === 'numFmt' && !tags.closing) formats.set(Number(attribute(tags.tag, 'numFmtId')), attribute(tags.tag, 'formatCode') ?? '');
    if (tags.name === 'cellXfs') inside = !tags.closing;
    else if (inside && tags.name === 'xf' && !tags.closing) {
      const id = Number(attribute(tags.tag, 'numFmtId') ?? 0);
      const own = formats.get(id);
      if (own === undefined ? DATE_IDS.has(id) : isDateFormat(own)) found.add(style);
      style++;
    }
  }
  return found;
}

function* readStrings(xml: string | undefined): Work<string[]> {
  const list: string[] = [];
  if (!xml) return list;
  const tags = new Tags(xml);
  let text = '';
  // Readings above Japanese signs are no part of the text.
  let aside = false;
  while (tags.next()) {
    if (tags.name === 'si') {
      if (tags.closing || tags.single) {
        list.push(cellText(text));
        text = '';
        if (list.length % 64 === 0) yield 0.4;
      }
    } else if (tags.name === 'rPh') aside = !tags.closing && !tags.single;
    else if (tags.name === 't' && !tags.closing && !aside) text += tags.text();
  }
  return list;
}

/** Files that belong to one, by id. */
function* relations(zip: Zip, name: string): Work<{ id: string; type: string; target: string }[]> {
  const cut = name.lastIndexOf('/') + 1;
  const xml = yield* zip.text(`${name.slice(0, cut)}_rels/${name.slice(cut)}.rels`);
  const list: { id: string; type: string; target: string }[] = [];
  if (!xml) return list;
  const tags = new Tags(xml);
  while (tags.next()) {
    if (tags.name !== 'Relationship' || tags.closing) continue;
    const target = attribute(tags.tag, 'Target') ?? '';
    const path: string[] = target.startsWith('/') ? [] : name.slice(0, cut).split('/').filter(Boolean);
    for (const part of target.split('/')) {
      if (part === '..') path.pop();
      else if (part && part !== '.') path.push(part);
    }
    // The last word of an address; the two kinds of the format have different ones.
    list.push({ id: attribute(tags.tag, 'Id') ?? '', type: (attribute(tags.tag, 'Type') ?? '').split('/').pop()!, target: path.join('/') });
  }
  return list;
}

/** More than a phone can show, and what a few bytes can ask for: a value in the last cell of a sheet. */
const MOST = 5000000;

function* read(data: Uint8Array, { sheet, maxUnpacked = 200 * 1024 * 1024 }: ReadExcelOptions): Work<ExcelData> {
  if (data[0] === 0xd0 && data[1] === 0xcf && data[2] === 0x11 && data[3] === 0xe0) throw new GridFileError('this is a file of Excel 97-2003 (.xls), or it has a password. Save it as .xlsx without one.', 'old-or-locked');
  const zip = openZip(data, maxUnpacked);
  const book = (yield* relations(zip, '')).find(({ type }) => type === 'officeDocument')?.target ?? 'xl/workbook.xml';
  const workbook = /\.xml$/i.test(book) ? yield* zip.text(book) : undefined;
  if (!workbook) throw new GridFileError('this is no Excel file.', 'not-excel');
  const parts = yield* relations(zip, book);
  const sheets: { name: string; hidden: boolean; path: string }[] = [];
  const all: string[] = [];
  let shift = 0;
  const tags = new Tags(workbook);
  while (tags.next()) {
    if (tags.closing) continue;
    if (tags.name === 'workbookPr' && /^(1|true)$/.test(attribute(tags.tag, 'date1904') ?? '')) shift = 1462;
    if (tags.name !== 'sheet') continue;
    const id = /\s[\w.-]+:id\s*=\s*["']([^"']*)/.exec(tags.tag)?.[1];
    const part = parts.find((each) => each.id === id);
    const name = attribute(tags.tag, 'name') ?? '';
    // Sheets with only a chart have no cells.
    if (!part || part.type !== 'worksheet') continue;
    all.push(name);
    sheets.push({ name, path: part.target, hidden: /hidden/i.test(attribute(tags.tag, 'state') ?? '') });
  }
  const chosen = typeof sheet === 'number' ? sheets[sheet] : sheet === undefined ? sheets.find(({ hidden }) => !hidden) ?? sheets[0] : sheets.find(({ name }) => name.toLowerCase() === sheet.toLowerCase());
  if (!chosen) throw new GridFileError(sheets.length ? `there is no sheet "${sheet}".` : 'the file has no sheets.', 'no-sheet');
  const pathOf = (type: string) => parts.find((part) => part.type === type)?.target ?? '';
  const dates = dateStyles(yield* zip.text(pathOf('styles')));
  const strings = yield* readStrings(yield* zip.text(pathOf('sharedStrings')));
  const xml = yield* zip.text(chosen.path);
  if (xml === undefined) throw new GridFileError('the file is damaged or not complete.', 'damaged');

  const left = new Map<LeftOutKind, number>();
  const leave = (kind: LeftOutKind, count = 1) => void (count && left.set(kind, (left.get(kind) ?? 0) + count));
  const rows: FileValue[][] = [];
  let line = -1;
  let column = -1;
  let wide = 0;
  let total = false;
  let filled = 0;
  const cells = new Tags(xml);
  let row: FileValue[] = [];
  const keep = () => {
    if (total) leave('totals');
    else if (row.length) {
      if ((line + 1) * Math.max(wide, row.length) > MOST) throw new GridFileError('the sheet has too many cells.', 'too-large');
      while (rows.length < line) rows.push([]);
      rows[line] = row;
      wide = Math.max(wide, row.length);
    }
    row = [];
    total = false;
    column = -1;
  };
  while (cells.next()) {
    const { name, closing } = cells;
    if (name === 'row') {
      if (closing) keep();
      else {
        const at = Number(attribute(cells.tag, 'r') ?? line + 2) - 1;
        if (!(at > line) || at >= 1048576) throw new GridFileError('the file is damaged or not complete.', 'damaged');
        line = at;
        if (line % 16 === 0) yield 0.4 + (cells.at / xml.length) * 0.6;
      }
      continue;
    }
    if (closing) continue;
    if (name === 'c') {
      const place = attribute(cells.tag, 'r');
      column = place ? 0 : column + 2;
      for (let at = 0; place && at < place.length; at++) {
        const code = place.charCodeAt(at) & 95;
        if (code < 65 || code > 90) break;
        column = column * 26 + code - 64;
      }
      column--;
      if (column < 0 || column >= 16384 || line < 0) throw new GridFileError('the file is damaged or not complete.', 'damaged');
      if (cells.single) continue;
      const kind = attribute(cells.tag, 't') ?? 'n';
      const dated = kind === 'n' && dates.has(Number(attribute(cells.tag, 's') ?? 0));
      let text = '';
      let has = false;
      let aside = false;
      while (cells.next() && !(cells.name === 'c' && cells.closing)) {
        if (cells.name === 'rPh') aside = !cells.closing && !cells.single;
        if (cells.closing) continue;
        if (cells.name === 'f') {
          leave('formulas');
          // Also in the title of a group: "Rome ("&SUBTOTAL(…)&")".
          if (/\bSUBTOTAL\s*\(/i.test(cells.text().replace(/"[^"]*"/g, ''))) total = true;
        } else if (cells.name === 'v' || (cells.name === 't' && kind === 'inlineStr' && !aside)) {
          text += cells.text();
          has = true;
        }
      }
      if (!has) continue;
      let value: FileValue;
      if (kind === 's') value = strings[Number(text)] ?? null;
      else if (kind === 'str' || kind === 'inlineStr') value = cellText(text);
      else if (kind === 'b') value = text.trim() === '1' || /true/i.test(text);
      else if (kind === 'e') {
        leave('errors');
        value = null;
      } else if (kind === 'd') {
        const date = new Date(/T/.test(text) ? text : `${text}T00:00:00`);
        value = Number.isNaN(date.getTime()) ? text : date;
      } else {
        const number = Number(text);
        value = !text.trim() || Number.isNaN(number) ? null : number;
        // Only a time has no day: "09:30".
        if (dated && value !== null) value = number >= 0 && number < 1 ? new Date(Math.round(number * 86400000)).toISOString().slice(11, 16) : dateOf(number + shift) ?? number;
      }
      if (value === null || value === '') continue;
      while (row.length < column) row.push(null);
      row[column] = value;
      if (++filled > MOST) throw new GridFileError('the sheet has too many cells.', 'too-large');
    } else if (name === 'mergeCell') leave('merged');
    else if (name === 'hyperlink') leave('links');
    else if (name === 'conditionalFormatting' || name === 'dataValidation') leave('rules');
  }
  for (const { type, target } of yield* relations(zip, chosen.path)) {
    if (type === 'comments') leave('comments', ((yield* zip.text(target)) ?? '').split(/<(?:[\w.-]+:)?comment\s/).length - 1);
    if (type === 'drawing') leave('pictures', ((yield* zip.text(target)) ?? '').split(/<(?:[\w.-]+:)?(?:twoCellAnchor|oneCellAnchor|absoluteAnchor)[\s>]/).length - 1);
  }
  leave('sheets', sheets.length - 1);
  if (zip.names.some((name) => /vbaProject\.bin$/i.test(name))) leave('macros');
  // The formulas in rows of totals went with them.
  return { rows, sheet: chosen.name, sheets: all, leftOut: [...left].map(([kind, count]) => ({ kind, count })) };
}

/** Reads the values of one sheet of an Excel file (.xlsx, .xlsm), and says what it left out. `rowsFrom` makes rows of them. */
export async function readExcel(data: Uint8Array | ArrayBuffer, options: ReadExcelOptions = {}): Promise<ExcelData> {
  const { maxSize = 50 * 1024 * 1024 } = options;
  if (data.byteLength > maxSize) throw new GridFileError(`the file is larger than ${maxSize} bytes.`, 'too-large');
  return run(read(data instanceof ArrayBuffer ? new Uint8Array(data) : data, options), options);
}
