import { isObject } from './rules';
import type { Answers, Field, FileAnswer, FormDefinition, LocationAnswer, SignatureAnswer } from './types';

/** For one field. More than anyone adds on a phone; protects a server from made-up answers. */
export const MOST_FILES = 100;
/** Room for the long addresses of cloud storages, but not for a picture written as text. */
const LONGEST = 8192;

const isSize = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const isWord = (value: unknown): value is string => typeof value === 'string' && value !== '' && value.length <= LONGEST;
/** Only what is known, and only when it is right. */
const pick = (from: Record<string, unknown>, names: string[], fits: (value: unknown) => boolean) => Object.fromEntries(names.filter((name) => fits(from[name])).map((name) => [name, from[name]]));

export function tidyFile(value: unknown): FileAnswer | undefined {
  if (!isObject(value) || !isWord(value.uri)) return undefined;
  const { uri, name } = value;
  return { uri, name: isWord(name) ? name : 'file', ...pick(value, ['type'], isWord), ...pick(value, ['size', 'width', 'height'], isSize) };
}

function tidySignature(value: unknown): SignatureAnswer | undefined {
  if (!isObject(value) || !isSize(value.width) || !isSize(value.height) || !Array.isArray(value.strokes)) return undefined;
  const strokes = value.strokes.map((stroke: unknown) => {
    // Four numbers for each point.
    if (!isObject(stroke) || !Array.isArray(stroke.points) || !stroke.points.length || stroke.points.length % 4 || !stroke.points.every((part: unknown) => Number.isFinite(part))) return undefined;
    return { points: stroke.points as number[], ...pick(stroke, ['color'], isWord), ...pick(stroke, ['opacity'], isSize), ...pick(stroke, ['part'], (part) => part === true) };
  });
  const typed = isObject(value.typed) && isWord(value.typed.text) && value.typed.text.trim() ? { text: value.typed.text, ...pick(value.typed, ['color'], isWord) } : undefined;
  if (strokes.includes(undefined) || (!strokes.length && !typed)) return undefined;
  return { width: value.width as number, height: value.height as number, strokes: strokes as SignatureAnswer['strokes'], ...(typed && { typed }) };
}

function tidyLocation(value: unknown): LocationAnswer | undefined {
  if (!isObject(value)) return undefined;
  const { latitude, longitude } = value;
  if (!(typeof latitude === 'number' && Math.abs(latitude) <= 90 && typeof longitude === 'number' && Math.abs(longitude) <= 180)) return undefined;
  return { latitude, longitude, ...pick(value, ['accuracy'], isSize), ...pick(value, ['at'], (at) => isWord(at) && !Number.isNaN(Date.parse(at as string))) };
}

/** Answers that are objects, without anything that does not belong to them. Others as they are. `undefined` when they do not fit. */
export function tidy(field: Field, value: unknown): unknown {
  if (field.type === 'signature') return tidySignature(value);
  if (field.type === 'location') return tidyLocation(value);
  if (field.type !== 'photo' && field.type !== 'file') return value;
  if (!Array.isArray(value) || value.length > MOST_FILES) return undefined;
  const files = value.map(tidyFile);
  return files.includes(undefined) ? undefined : files;
}

/** `image/*` or `application/pdf`. A phone does not always know the type, so none is not wrong. */
export const isType = (type: string | undefined, wanted: string[]) =>
  !type || type === 'application/octet-stream' || wanted.some((one) => (one.endsWith('/*') ? type.toLowerCase().startsWith(one.slice(0, -1).toLowerCase()) : one.toLowerCase() === type.toLowerCase()));

function mapFields(fields: Field[], answers: Answers, before: string, change: (file: FileAnswer, at: string) => FileAnswer): Answers {
  const made = { ...answers };
  for (const field of fields) {
    const value = answers[field.name] as unknown;
    if (!Object.prototype.hasOwnProperty.call(answers, field.name) || !Array.isArray(value)) continue;
    const at = (index: number) => `${before}${field.name}[${index}]`;
    if (field.type === 'photo' || field.type === 'file') made[field.name] = value.map((file, index) => (isObject(file) ? change(file as unknown as FileAnswer, at(index)) : file));
    if (field.type === 'list') made[field.name] = value.map((row, index) => (isObject(row) ? mapFields(field.fields, row as Answers, `${at(index)}.`, change) : row));
  }
  return made;
}

/** The same answers with each photo and file changed. `at` is its place, such as `parts[0].photos[1]`. */
export const mapFiles = (form: FormDefinition, answers: Answers, change: (file: FileAnswer, at: string) => FileAnswer): Answers =>
  mapFields(form.pages.flatMap((page) => page.fields) as Field[], answers, '', change);

/** All photos and files among the answers, in the order of the form. */
export function filesIn(form: FormDefinition, answers: Answers): Array<{ at: string; file: FileAnswer }> {
  const found: Array<{ at: string; file: FileAnswer }> = [];
  mapFiles(form, answers, (file, at) => { found.push({ at, file }); return file; });
  return found;
}
