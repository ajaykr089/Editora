// Answers as people read them. No React in here: also for files that a server makes.
import { format } from './calendar';
import type { FormLabels } from './context';
import { dateOf, parseDay, parseTime } from './day';
import { fits } from './fits';
import { pointOf, writeNumber } from './numbers';
import { isObject } from './rules';
import type { Field, FileAnswer, LocationAnswer, Option, SignatureAnswer } from './types';

export type AnswerLabels = Pick<FormLabels, 'yes' | 'no' | 'unanswered' | 'row' | 'rated' | 'within' | 'signed' | 'photo'>;
export const ANSWER_LABELS: AnswerLabels = {
  yes: 'Yes', no: 'No', unanswered: 'No answer', row: (list, number) => `${list} ${number}`, rated: (value, highest) => `${value} of ${highest}`,
  within: (meters) => `± ${meters} m`, signed: 'Signed', photo: (number, count) => `Photo ${number} of ${count}`,
};

export interface Writer {
  write(value: unknown): string;
  writeDay(value: string): string;
  writeTime(value: string): string;
}

export function writerFor(locale?: string, calendar?: string): Writer & { point: string } {
  const point = pointOf(locale);
  return {
    point,
    write: (value) => writeNumber(value, point),
    writeDay: (value) => { const read = parseDay(value); return read ? format(dateOf(read), locale, { calendar, day: 'numeric', month: 'long', year: 'numeric' }) : value; },
    writeTime: (value) => { const read = parseTime(value); return read ? format(dateOf({ year: 2023, month: 1, day: 1 }, ...read), locale, { hour: 'numeric', minute: '2-digit' }) : value; },
  };
}

/** Five digits are about a meter. */
export const placeText = ({ latitude, longitude, accuracy }: LocationAnswer, { write, labels }: Writer & { labels: AnswerLabels }) => {
  const round = (value: number) => write(Math.round(value * 1e5) / 1e5);
  return [`${round(latitude)}; ${round(longitude)}`, accuracy !== undefined && labels.within(write(accuracy))].filter(Boolean).join(' ');
};

export const sizeOf = (bytes: number, { write }: Pick<Writer, 'write'>) => (bytes < 1024 * 1024 ? `${write(Math.max(1, Math.round(bytes / 1024)))} KB` : `${write(Math.round(bytes / 1024 / 102.4) / 10)} MB`);

/** What people call the chosen options, in the order of the options. One that is gone stays as it was sent. */
export function namesOf(value: unknown, options: readonly Option[] = []): string[] {
  const chosen = Array.isArray(value) ? value : [value];
  return [
    ...options.filter((option) => chosen.includes(option.value)).map((option) => option.label),
    ...chosen.filter((one) => !options.some((option) => option.value === one)).map(String),
  ];
}

/** The files of an answer. Also with the whole picture as its address, as nobody has to be protected from what is stored already. */
export const filesOf = (value: unknown): FileAnswer[] =>
  (Array.isArray(value) ? value : []).filter((file) => isObject(file) && typeof file.uri === 'string').map((file) => ({ ...file, name: typeof file.name === 'string' ? file.name : 'file' }));

export interface Read { field: Field; value: unknown; options?: readonly Option[] }

/** An answer as people read it. `''` when there is none. */
export function textOf({ field, value, options }: Read, form: Writer & { labels: AnswerLabels }): string {
  const { labels } = form;
  if (value === undefined || value === null) return '';
  const files = field.type === 'photo' || field.type === 'file' ? filesOf(value) : [];
  if (files.length) return files.map((file) => file.name).join(', ');
  // Of an older form, where this field was another one.
  if (!fits(field, value)) return Array.isArray(value) ? value.filter((one) => !isObject(one)).join(', ') : isObject(value) ? '' : String(value);
  switch (field.type) {
    case 'yesno': return value ? labels.yes : labels.no;
    case 'choice': case 'choices': return namesOf(value, options).join(', ');
    case 'location': return placeText(value as LocationAnswer, form);
    case 'date': return form.writeDay(value as string);
    case 'time': return form.writeTime(value as string);
    case 'rating': return labels.rated(form.write(value), form.write(field.max ?? 5));
    case 'signature': return (value as SignatureAnswer).typed?.text ?? labels.signed;
    case 'list': return '';
    default: return typeof value === 'number' ? form.write(value) : String(value);
  }
}
