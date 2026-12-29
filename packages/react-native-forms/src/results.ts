// Answers as files: a filled-in form as a page, and many answers as a table. Works without React Native, also on a server.
import { createForm, isStill, readForm, type FormEngine } from './engine';
import { tidy } from './files';
import { fits } from './fits';
import { asOption, knownOf, type KnownOptions } from './known';
import { inLanguage } from './language';
import { isAnswered, isObject, own } from './rules';
import { ANSWER_LABELS, filesOf, namesOf, sizeOf, textOf, writerFor, type AnswerLabels, type Writer } from './text';
import type { Answers, Choice, Field, FieldState, FileAnswer, FormDefinition, LocationAnswer, Option, SignatureAnswer } from './types';

export type { AnswerLabels, KnownOptions };

export interface ReadOptions {
  /** Such as `de-DE`: how numbers, dates and times are written, and which texts are taken of a form in several languages. */
  locale?: string;
  labels?: Partial<AnswerLabels>;
  /** Labels for `optionsFrom`, by the name of the field. Without them the value is written. */
  options?: KnownOptions;
}

// ---------- One filled-in form ----------

export interface AnswerLine {
  /** The place of the answer, such as `parts[0].count`. */
  at: string;
  label: string;
  type: Field['type'];
  /** As it was sent. */
  value: unknown;
  /** As people read it. `''` without an answer, and for lists. */
  text: string;
  /** Of a list: the lines of each row. */
  rows?: AnswerLine[][];
}
export interface AnswerPage { title?: string; lines: AnswerLine[] }

export interface PageOptions extends ReadOptions {
  /** Another calendar for dates, by its name in `Intl`, such as `persian`. */
  calendar?: string;
  /** Leaves out fields without an answer. */
  onlyAnswered?: boolean;
  /** Also the notes and pictures between the fields, for instance the terms somebody has signed. */
  notes?: boolean;
}

interface Reading extends PageOptions { form: Writer & { labels: AnswerLabels }; engine: FormEngine; known(name: string): readonly Option[] | undefined }

function readingOf(form: FormDefinition, answers: Answers, options: PageOptions): Reading {
  return {
    ...options, known: knownOf(options.options),
    engine: createForm(form, { answers, record: true, language: options.locale }),
    form: { ...writerFor(options.locale, options.calendar), labels: { ...ANSWER_LABELS, ...options.labels } },
  };
}

const labelOf = (field: Field) => field.label || ('description' in field ? field.description : '') || (isStill(field) ? '' : field.name);

function linesOf(ids: string[], reading: Reading, before = ''): AnswerLine[] {
  const { engine, form, known, notes, onlyAnswered } = reading;
  return ids.flatMap((id): AnswerLine[] => {
    const state: FieldState = engine.state(id);
    const { field, visible } = state;
    if (!visible) return [];
    const at = before + field.name;
    const base = { at, label: labelOf(field), type: field.type };
    if (isStill(field)) return notes ? [{ ...base, value: field.type === 'picture' ? field.source : undefined, text: field.type === 'note' ? field.text ?? '' : '' }] : [];
    if (field.type === 'list') {
      const rows = (state.rows ?? []).map((row, index) => linesOf(engine.fieldsOf(id, row), reading, `${at}[${index}].`));
      return onlyAnswered && !rows.length ? [] : [{ ...base, value: undefined, text: '', rows }];
    }
    const { value } = state;
    if (onlyAnswered && !isAnswered(value)) return [];
    return [{ ...base, value, text: textOf({ field, value, options: state.options ?? known(field.name) }, form) }];
  });
}

const pagesOf = (reading: Reading): AnswerPage[] =>
  reading.engine.pages().flatMap(({ title, visible, ids }) => {
    const lines = visible ? linesOf(ids, reading) : [];
    return lines.length ? [{ ...(title && { title }), lines }] : [];
  });

/** The answers of a form as texts, page by page, to build your own page out of them. */
export const readAnswers = (form: FormDefinition, answers: Answers, options: PageOptions = {}): AnswerPage[] => pagesOf(readingOf(form, answers, options));

export interface HtmlOptions extends PageOptions {
  /** Default: the one of the form. `false`: none. */
  title?: string | false;
  /** Lines at the top, such as `[['Sent', '29 December 2026'], ['By', 'Ana']]`. */
  about?: ReadonlyArray<readonly [label: string, text: string]>;
  /** Draws a signature: `(drawing) => toSvg(drawing, { trim: true })`, or `toPng`. Without it, it is the word "Signed". */
  signature?: (drawing: SignatureAnswer) => string | null | undefined;
  /**
   * The address of a photo, or nothing to write only its name. Default: the one in the answers. On a server, let only your
   * own addresses through, as answers can hold any.
   */
  photo?: (file: FileAnswer, at: string) => string | null | undefined;
  /** Default: as the language of `locale` is written. */
  rightToLeft?: boolean;
}

// Control characters are allowed in no document.
// eslint-disable-next-line no-control-regex
const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const escape = (text: string) => clean(text).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const lined = (text: string) => escape(text).replace(/\r\n?|\n/g, '<br>');
const RTL = /^(ar|arc|ckb|dv|fa|he|iw|ks|ku-arab|ps|sd|ug|ur|yi)(-|$)/i;
const PICTURE = /^(https?:\/\/|file:|content:|data:image\/)/i;

/** More columns than this do not fit beside each other on a page. */
const MOST_COLUMNS = 5;
const WIDTHS = [210, 430];
const LABEL = 'text-align:start;background-color:#f3f4f6';
const heading = (level: number, text: string) => `<h${Math.min(6, level)}>${lined(text)}</h${Math.min(6, level)}>`;
const table = (rows: string[]) => `<table><colgroup>${WIDTHS.map((width) => `<col style="width:${width}px">`).join('')}</colgroup><tbody>${rows.join('')}</tbody></table>`;
const row = (label: string, inside: string) => `<tr><th scope="row" style="${LABEL}">${lined(label)}</th><td>${inside}</td></tr>`;

/** Whether all rows fit into a table with a column for each question. */
const isFlat = (rows: AnswerLine[][]) =>
  new Set(rows.flat().map(({ at }) => nameIn(at))).size <= MOST_COLUMNS && rows.flat().every(({ type, text }) => !/^(list|photo|file|signature|note|picture)$/.test(type) && text.length <= 80);
const nameIn = (at: string) => at.slice(at.lastIndexOf('.') + 1);

/**
 * A filled-in form as HTML: give it to `exportPdf` of `@editora/react-native-documents` or `@editora/pdf`, or show, send
 * and print it. What people typed is escaped.
 */
export function answersHtml(form: FormDefinition, answers: Answers, options: HtmlOptions = {}): string {
  const { title, about, signature, photo = (file: FileAnswer) => file.uri, locale = '', rightToLeft = RTL.test(locale) } = options;
  const reading = readingOf(form, answers, options);
  const { labels } = reading.form;

  const picture = (address: string, description: string, style: string) => `<img src="${escape(address)}" alt="${escape(description)}" style="${style}">`;
  const drawn = ({ value, type, text, at }: AnswerLine): string => {
    // Nothing when it is the answer of an older form, where this was another kind of field.
    const signed = type === 'signature' ? (tidy({ type } as Field, value) as SignatureAnswer | undefined) : undefined;
    if (signed?.typed) return `<p><em>${lined(text)}</em></p>`;
    if (signed) {
      const made = signature?.(signed);
      const address = made?.trim().startsWith('<svg') ? `data:image/svg+xml,${encodeURIComponent(made)}` : made;
      if (address && PICTURE.test(address)) return `<p>${picture(address, labels.signed, 'height:72px')}</p>`;
    }
    const files = type === 'photo' || type === 'file' ? filesOf(value) : [];
    if (files.length) {
      const names: string[] = [];
      const photos = files.flatMap((file, index) => {
        const address = type === 'photo' ? photo(file, `${at}[${index}]`) : undefined;
        if (address && PICTURE.test(address)) return [picture(address, labels.photo(index + 1, files.length), files.length > 1 ? 'height:145px' : 'height:220px')];
        const name = lined([file.name, file.size !== undefined && `(${sizeOf(file.size, reading.form)})`].filter(Boolean).join(' '));
        names.push(type === 'file' && /^https?:\/\//i.test(file.uri) ? `<a href="${escape(file.uri)}">${name}</a>` : name);
        return [];
      });
      return [photos.length && `<p>${photos.join(' ')}</p>`, names.length && `<p>${names.join('<br>')}</p>`].filter(Boolean).join('');
    }
    return `<p>${text ? lined(text) : escape(labels.unanswered)}</p>`;
  };

  const block = (lines: AnswerLine[], level: number): string => {
    let html = '';
    let rows: string[] = [];
    const close = () => { if (rows.length) html += table(rows); rows = []; };
    for (const line of lines) {
      const { type, label, text, value } = line;
      if (type === 'note' || type === 'picture') {
        close();
        if (type === 'picture') html += `<p>${picture(String(value), label, 'width:400px')}</p>`;
        else html += (label ? heading(level, label) : '') + text.split(/\n{2,}/).filter(Boolean).map((part) => `<p>${lined(part)}</p>`).join('');
      } else if (type === 'photo' && filesOf(value).length > 1) {
        // Three beside each other, and as many pages as they need: a row of a table stays on one.
        close();
        html += heading(level, label) + drawn(line);
      } else if (!line.rows) rows.push(row(label, drawn(line)));
      else if (!line.rows.length) rows.push(row(label, `<p>${escape(labels.unanswered)}</p>`));
      else {
        close();
        html += heading(level, label);
        if (isFlat(line.rows)) {
          const columns = new Map(line.rows.flat().map((cell) => [nameIn(cell.at), cell]));
          const cells = (one: AnswerLine[]) => [...columns.keys()].map((name) => `<td>${lined(one.find(({ at }) => nameIn(at) === name)?.text ?? '')}</td>`).join('');
          html += `<table><thead><tr>${[...columns.values()].map((cell) => `<th scope="col" style="${LABEL}">${lined(cell.label)}</th>`).join('')}</tr></thead><tbody>${line.rows.map((one) => `<tr>${cells(one)}</tr>`).join('')}</tbody></table>`;
        } else line.rows.forEach((one, index) => { html += heading(level + 1, labels.row(label, index + 1)) + block(one, level + 2); });
      }
    }
    close();
    return html;
  };

  const name = title ?? reading.engine.form.title;
  const body = [
    name && heading(1, name),
    about?.length && table(about.map(([label, text]) => row(label, `<p>${lined(text)}</p>`))),
    ...pagesOf(reading).map((page) => (page.title ? heading(2, page.title) + block(page.lines, 3) : block(page.lines, 2))),
  ].filter(Boolean).join('\n');
  return rightToLeft ? `<div dir="rtl">${body}</div>` : body;
}

// ---------- Many answers ----------

/** A column of `@editora/react-native-data-grid`, or for a table of your own. */
export interface AnswerColumn<Row> {
  id: string;
  title: string;
  type: 'text' | 'number' | 'boolean' | 'date' | 'select';
  value: (row: Row) => unknown;
  options?: Option[];
  width?: number;
}
/** The rows of a list, such as the parts of all orders. `details` of the data grid takes it as it is. */
export interface AnswerList<Row> {
  title: string;
  rows: (row: Row) => ListRow[];
  columns: Array<AnswerColumn<ListRow>>;
}
export interface ListRow {
  /** Which one it is: `2`, or `2.1` in a list that is inside another one. */
  number: string;
  answers: Answers;
}
export interface AnswerTable<Row> {
  columns: Array<AnswerColumn<Row>>;
  rows: readonly Row[];
  /** By the name of the field. One inside another one is called `rooms.defects`. */
  lists: Record<string, AnswerList<Row>>;
}

export interface TableOptions<Row> extends ReadOptions {
  /** Where the answers are in what you have stored: `(order) => order.answers`. Default: they are the rows. */
  answers?: (row: Row) => Answers | null | undefined;
  /** A column with yes or no for each option of `choices`, to count and filter them. Default: one with all that were chosen. */
  splitChoices?: boolean;
  /** What is written for a photo or file. Default: its web address, or its name while it only lies on a phone. */
  file?: (file: FileAnswer) => string;
}

/** The fields of all versions of a form. What people read is of the first one that has the field. */
function merge(versions: Field[][], options: (name: string) => readonly Option[] | undefined): Field[] {
  const found = new Map<string, Field>();
  for (const field of versions.flat()) {
    const before = found.get(field.name);
    const mine = 'options' in field && field.options ? field.options.map(asOption) : [];
    if (!before) found.set(field.name, field.type === 'choice' || field.type === 'choices' ? { ...field, options: field.options ? mine : [...(options(field.name) ?? [])] } : field);
    else if (before.type === 'list' && field.type === 'list') found.set(field.name, { ...before, fields: merge([before.fields, field.fields], options) });
    else if ((before.type === 'choice' || before.type === 'choices') && mine.length) {
      const there = before.options as Option[];
      found.set(field.name, { ...before, options: [...there, ...mine.filter(({ value }) => !there.some((option) => option.value === value))] as Choice[] });
    }
  }
  return [...found.values()];
}

/**
 * Many answers as columns and rows for `<DataGrid>`, `csvFile` and `excelFile` of `@editora/react-native-data-grid`. Give
 * all versions of a form, the newest first, when there are answers to several.
 */
export function answersTable<Row = Answers>(form: FormDefinition | readonly FormDefinition[], rows: readonly Row[], options: TableOptions<Row> = {}): AnswerTable<Row> {
  const { locale, splitChoices, answers: answersOf = (row: Row) => row as unknown as Answers, file = (one: FileAnswer) => (/^https?:\/\//i.test(one.uri) ? one.uri : one.name) } = options;
  const labels = { ...ANSWER_LABELS, ...options.labels };
  const known = knownOf(options.options);
  const versions = (Array.isArray(form) ? form : [form]) as readonly FormDefinition[];
  const fields = merge(versions.map((one) => inLanguage(readForm(one), locale).pages.flatMap((page) => page.fields)), known);
  const lists: AnswerTable<Row>['lists'] = {};

  const columnsOf = <Item>(from: Field[], read: (item: Item) => unknown): Array<AnswerColumn<Item>> => from.flatMap((field): Array<AnswerColumn<Item>> => {
    if (isStill(field)) return [];
    const raw = (item: Item): unknown => {
      const all = read(item);
      return isObject(all) && own(all, field.name) ? all[field.name] : undefined;
    };
    /** What is there of an answer to an older form, where this was another kind of field, is still written. */
    const value = (change: (answer: any) => unknown = (answer) => answer) => (item: Item) => {
      const answer = raw(item);
      return !isAnswered(answer) ? undefined : fits(field, answer) ? change(answer) : textOf({ field, value: answer }, { ...plain, labels }) || undefined;
    };
    const base = { id: field.name, title: labelOf(field) };
    switch (field.type) {
      case 'number': case 'rating': case 'slider': case 'result': return [{ ...base, type: 'number', value: value() }];
      case 'yesno': return [{ ...base, type: 'boolean', value: (item) => { const answer = raw(item); return typeof answer === 'boolean' ? answer : undefined; } }];
      case 'date': return [{ ...base, type: 'date', value: value() }];
      case 'choice': return [{ ...base, type: 'select', options: field.options as Option[], value: value() }];
      case 'choices': {
        const all = field.options as Option[];
        if (!splitChoices || !all.length) return [{ ...base, type: 'text', value: value((answer) => namesOf(answer, all).join(', ')) }];
        return all.map((option) => ({ id: `${field.name}.${option.value}`, title: `${base.title}: ${option.label}`, type: 'boolean', value: (item) => { const answer = raw(item); return Array.isArray(answer) ? answer.includes(option.value) : undefined; } }));
      }
      // The number of rows. What is in them is a table of its own.
      case 'list': return [{ ...base, type: 'number', value: (item) => { const answer = raw(item); return Array.isArray(answer) ? answer.length : undefined; } }];
      case 'photo': case 'file': return [{ ...base, type: 'text', value: (item) => filesOf(raw(item)).map(file).join('\n') || undefined }];
      // Without the words around it, as maps and other programs read it.
      case 'location': return [{ ...base, type: 'text', value: value(({ latitude, longitude }: LocationAnswer) => `${latitude}, ${longitude}`) }];
      case 'signature': return [{ ...base, type: 'text', value: value((answer: SignatureAnswer) => answer.typed?.text ?? labels.signed) }];
      default: return [{ ...base, type: 'text', value: value() }];
    }
  });

  const listsOf = (from: Field[], before: string, read: (row: Row) => Array<{ number: string; answers: unknown }>) => {
    for (const field of from) {
      if (field.type !== 'list') continue;
      const inside = (row: Row): ListRow[] => read(row).flatMap(({ number, answers }) => {
        const there = isObject(answers) && own(answers, field.name) ? answers[field.name] : undefined;
        return Array.isArray(there) ? there.map((one, index) => ({ number: `${number && `${number}.`}${index + 1}`, answers: isObject(one) ? (one as Answers) : {} })) : [];
      });
      lists[before + field.name] = {
        title: labelOf(field), rows: inside,
        columns: [{ id: '#', title: '#', type: 'text', width: 60, value: ({ number }) => number }, ...columnsOf<ListRow>(field.fields, ({ answers }) => answers)],
      };
      listsOf(field.fields, `${before}${field.name}.`, inside);
    }
  };
  listsOf(fields, '', (row) => [{ number: '', answers: answersOf(row) }]);
  return { columns: columnsOf(fields, answersOf), rows, lists };
}

const plain: Writer = { write: String, writeDay: String, writeTime: String };
