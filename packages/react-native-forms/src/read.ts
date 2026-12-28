import { isBound, parseTime } from './day';
import { MOST_FILES } from './files';
import { isObject, own } from './rules';
import { TEXTS } from './language';
import { isAddress, namesIn } from './options';
import type { Field, FormDefinition, FormPage, FormProblem } from './types';

/** A name with these would reach into JavaScript's own objects, or means something else in a condition. */
const TAKEN = ['__proto__', 'constructor', 'prototype', 'all', 'any', 'not'];
const NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;
const TYPES = ['text', 'number', 'yesno', 'choice', 'choices', 'date', 'time', 'rating', 'slider', 'list', 'result', 'note', 'picture', 'photo', 'file', 'signature', 'location'];
const TESTS = ['is', 'not', 'over', 'under', 'atLeast', 'atMost', 'oneOf', 'includes', 'answered'];
/** How deep lists, conditions and calculations may sit in each other. */
const DEEP = 20;
/** How many fields may hang on each other in one chain. Much longer ones would end in a stack overflow on a phone. */
const CHAIN = 500;

export class FormError extends Error {
  constructor(public problems: FormProblem[]) {
    super(`The form cannot be used:\n${problems.map(({ at, message }) => `- ${at || 'form'}: ${message}`).join('\n')}`);
    this.name = 'FormError';
  }
}

interface Names { fields: Map<string, Field>; outer?: Names }
interface Place { names: Names; at: string; needs: Set<Field | FormPage> }

const plain = (value: unknown) => ['string', 'number', 'boolean'].includes(typeof value);
const isText = (value: unknown) => typeof value === 'string' || (isObject(value) && Object.keys(value).length > 0 && Object.values(value).every((one) => typeof one === 'string'));
const isTexts = (value: unknown) => Array.isArray(value) && value.length > 0 && value.every((one) => typeof one === 'string' && one !== '');
const isCount = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** Looks through a form from outside. Gives all problems at once, each with its place. */
export function findProblems(form: unknown): FormProblem[] {
  const problems: FormProblem[] = [];
  const wrong = (at: string, message: string) => void problems.push({ at, message });
  /** What has to be known before a field or page can be shown or calculated. */
  const needs = new Map<Field | FormPage, Set<Field | FormPage>>();
  const places = new Map<Field | FormPage, string>();

  const look = (name: unknown, { names, at, needs: mine }: Place, list = false): Field | undefined => {
    if (typeof name !== 'string') return void wrong(at, 'needs the name of a field');
    for (let scope: Names | undefined = names; scope; scope = scope.outer) {
      const field = scope.fields.get(name);
      if (!field) continue;
      mine.add(field);
      if (field.type === 'note' || field.type === 'picture') wrong(at, `"${name}" is a ${field.type} and has no answer`);
      if (list && field.type !== 'list') wrong(at, `"${name}" is not a list`);
      return field;
    }
    wrong(at, `there is no field "${name}" here`);
  };

  const condition = (value: unknown, place: Place, deep = 0): void => {
    const { at } = place;
    if (!isObject(value)) return wrong(at, 'a condition is an object such as { "damaged": true }');
    if (deep > DEEP) return wrong(at, 'too deep');
    for (const [name, wanted] of Object.entries(value)) {
      const here = { ...place, at: `${at}.${name}` };
      if (name === 'all' || name === 'any') {
        if (!Array.isArray(wanted)) wrong(here.at, 'needs a list of conditions');
        else wanted.forEach((one, index) => condition(one, { ...here, at: `${here.at}[${index}]` }, deep + 1));
      } else if (name === 'not') condition(wanted, here, deep + 1);
      else {
        look(name, here);
        if (plain(wanted)) continue;
        if (!isObject(wanted)) wrong(here.at, 'needs a value or a test such as { "over": 5 }');
        else if (own(wanted, 'field')) look(wanted.field, here);
        else {
          for (const [test, by] of Object.entries(wanted)) {
            const there = { ...here, at: `${here.at}.${test}` };
            if (!TESTS.includes(test)) wrong(there.at, `there is no such test. There are: ${TESTS.join(', ')}`);
            else if (test === 'oneOf' ? !Array.isArray(by) || !by.every(plain) : test === 'answered' ? typeof by !== 'boolean' : test === 'includes' ? !plain(by) : !plain(by) && !(isObject(by) && own(by, 'field'))) wrong(there.at, 'this value does not fit');
            else if (isObject(by)) look(by.field, there);
          }
        }
      }
    }
  };

  const calculation = (value: unknown, place: Place, deep = 0): void => {
    const { at } = place;
    if (typeof value === 'number') return Number.isFinite(value) ? undefined : wrong(at, 'needs a number');
    if (typeof value === 'string') return void look(value, place);
    if (deep > DEEP) return wrong(at, 'too deep');
    const kinds = isObject(value) ? ['add', 'subtract', 'multiply', 'divide', 'least', 'most', 'round', 'sum', 'average', 'count', 'when'].filter((name) => own(value, name)) : [];
    if (!isObject(value) || kinds.length !== 1) return wrong(at, 'a calculation is a number, the name of a field, or one of add, subtract, multiply, divide, round, least, most, sum, average, count and when');
    const kind = kinds[0];
    const part = (name: string, inner = place) => calculation(value[name], { ...inner, at: `${at}.${name}` }, deep + 1);
    if (kind === 'round') {
      part('round');
      if (value.to !== undefined && !(isCount(value.to) && (value.to as number) <= 10)) wrong(`${at}.to`, 'needs a whole number from 0 to 10');
    } else if (kind === 'when') {
      condition(value.when, { ...place, at: `${at}.when` });
      part('then');
      if (value.else !== undefined) part('else');
    } else if (kind === 'sum' || kind === 'average' || kind === 'count') {
      const list = look(value[kind], { ...place, at: `${at}.${kind}` }, true);
      if (list?.type !== 'list') return;
      const inner = { ...place, names: { fields: inside.get(list)!, outer: place.names } };
      if (kind !== 'count') part('of', inner);
      if (value.where !== undefined) condition(value.where, { ...inner, at: `${at}.where` });
    } else {
      const parts = value[kind];
      const two = kind === 'subtract' || kind === 'divide';
      if (!Array.isArray(parts) || (two ? parts.length !== 2 : !parts.length)) wrong(`${at}.${kind}`, two ? 'needs exactly two parts' : 'needs a list of parts');
      else parts.forEach((one, index) => calculation(one, { ...place, at: `${at}.${kind}[${index}]` }, deep + 1));
    }
  };

  const inside = new Map<Field, Map<string, Field>>();
  /** First all names, as a condition may speak of a field further down. */
  const collect = (fields: unknown, at: string, names: Map<string, Field>, deep = 0) => {
    if (!Array.isArray(fields)) return wrong(at, 'needs a list of fields');
    if (deep > DEEP) return wrong(at, 'too deep');
    fields.forEach((field: unknown, index) => {
      const here = `${at}[${index}]`;
      if (!isObject(field)) return wrong(here, 'a field is an object');
      const { name, type } = field;
      if (typeof name !== 'string' || !NAME.test(name) || TAKEN.includes(name)) wrong(`${here}.name`, typeof name === 'string' ? `"${name}" cannot be used as a name` : 'a field needs a name');
      else if (names.has(name)) wrong(`${here}.name`, `there are two fields "${name}"`);
      else names.set(name, field as unknown as Field);
      if (typeof type !== 'string' || !TYPES.includes(type)) wrong(`${here}.type`, `there is no type "${String(type)}". There are: ${TYPES.join(', ')}`);
      places.set(field as unknown as Field, here);
      if (type === 'list') {
        const own = new Map<string, Field>();
        inside.set(field as unknown as Field, own);
        collect(field.fields, `${here}.fields`, own, deep + 1);
      }
    });
  };

  const check = (fields: unknown, names: Names, parent: Field | FormPage) => {
    if (!Array.isArray(fields)) return;
    for (const field of fields as Array<Record<string, unknown> & Field>) {
      const at = places.get(field);
      if (!at) continue;
      const mine = new Set<Field | FormPage>([parent]);
      needs.set(field, mine);
      const place = { names, at, needs: mine };
      /** Does not decide what others see, so it may point in a circle. */
      const aside = { names, at, needs: new Set<Field | FormPage>() };
      if (field.showIf !== undefined) condition(field.showIf, { ...place, at: `${at}.showIf` });
      for (const name of ['required', 'readOnly'] as const) {
        const value = field[name];
        if (value !== undefined && typeof value !== 'boolean') condition(value, { ...aside, at: `${at}.${name}` });
      }
      if (field.checks !== undefined) {
        if (!Array.isArray(field.checks)) wrong(`${at}.checks`, 'needs a list');
        else field.checks.forEach((one: unknown, index: number) => {
          const here = `${at}.checks[${index}]`;
          if (!isObject(one) || !isText(one.say)) return wrong(here, 'needs "if" and "say"');
          condition(one.if, { ...aside, at: `${here}.if` });
        });
      }
      for (const name of TEXTS) if (field[name] !== undefined && !isText(field[name])) wrong(`${at}.${name}`, 'needs a text, or one for each language such as { "en": "Yes", "de": "Ja" }');
      for (const name of ['minLength', 'maxLength', 'decimals', 'minRows', 'maxRows', 'minChoices', 'maxChoices']) if (field[name] !== undefined && !isCount(field[name])) wrong(`${at}.${name}`, 'needs a whole number');
      const { type } = field;
      const bound = type === 'date' ? isBound : type === 'time' ? (value: unknown) => typeof value === 'string' && !!parseTime(value) : (value: unknown) => Number.isFinite(value);
      const kind = type === 'date' ? 'a day such as "2027-01-31" or "today+14"' : type === 'time' ? 'a time such as "09:30"' : 'a number';
      for (const name of ['min', 'max']) if (field[name] !== undefined && !bound(field[name])) wrong(`${at}.${name}`, `needs ${kind}`);
      if (type === 'rating') {
        const [min, max] = [field.min ?? 1, field.max ?? 5];
        if (!(isCount(min) && isCount(max) && min < max && max <= 10)) wrong(at, 'a rating goes from one whole number to a higher one, at most 10');
        if (field.look !== undefined && !['stars', 'numbers'].includes(field.look)) wrong(`${at}.look`, 'can be stars or numbers');
      }
      if (type === 'slider' && !(Number.isFinite(field.min) && Number.isFinite(field.max) && field.min < field.max)) wrong(at, 'a slider needs "min" and a higher "max"');
      if (field.step !== undefined && !(Number.isFinite(field.step) && (field.step as number) > 0 && (type !== 'time' || (isCount(field.step) && (field.step as number) <= 60)))) wrong(`${at}.step`, type === 'time' ? 'needs minutes from 1 to 60' : 'needs a number over 0');
      if (type === 'picture') {
        if (typeof field.source !== 'string' || !/^(https?:\/\/|file:|data:image\/)/i.test(field.source)) wrong(`${at}.source`, 'needs an address with https:, file: or data:image/');
        if (field.description === undefined) wrong(`${at}.description`, 'needs a text for people who cannot see the picture');
        if (field.ratio !== undefined && !(Number.isFinite(field.ratio) && field.ratio > 0)) wrong(`${at}.ratio`, 'needs a number over 0');
      }
      if (type === 'photo' || type === 'file') {
        for (const name of ['min', 'max'] as const) if (field[name] !== undefined && !(isCount(field[name]) && (field[name] as number) <= MOST_FILES)) wrong(`${at}.${name}`, `needs a whole number up to ${MOST_FILES}`);
        if (type === 'photo' && field.from !== undefined && !['camera', 'gallery'].includes(field.from)) wrong(`${at}.from`, 'can be camera or gallery');
        if (type === 'file' && field.types !== undefined && !isTexts(field.types)) wrong(`${at}.types`, 'needs a list such as ["application/pdf", "image/*"]');
        if (type === 'file' && field.maxSize !== undefined && !(Number.isFinite(field.maxSize) && field.maxSize > 0)) wrong(`${at}.maxSize`, 'needs a number of megabytes over 0');
      }
      if (type === 'text' && field.scan !== undefined && typeof field.scan !== 'boolean' && !isTexts(field.scan)) wrong(`${at}.scan`, 'needs true or a list such as ["qr", "ean13"]');
      if (field.type === 'text' && field.format !== undefined && !['email', 'url', 'phone'].includes(field.format)) wrong(`${at}.format`, 'can be email, url or phone');
      if (field.type === 'choice' || field.type === 'choices') {
        const options: unknown = field.options;
        const values = Array.isArray(options) ? options.map((option: unknown) => (isObject(option) && isText(option.label) ? option.value : option)) : [];
        if (field.optionsFrom !== undefined) {
          if (options !== undefined) wrong(at, 'has both "options" and "optionsFrom"');
          const from: unknown = field.optionsFrom;
          if (!isObject(from) || !isAddress(from.url)) wrong(`${at}.optionsFrom`, 'needs a "url" with https:, and no answer before the first / of it');
          else {
            for (const name of ['path', 'value', 'label']) if (from[name] !== undefined && typeof from[name] !== 'string') wrong(`${at}.optionsFrom.${name}`, 'needs a text');
            for (const name of namesIn(from.url as string)) if (look(name, { ...place, at: `${at}.optionsFrom.url` })?.type.match(/^(list|photo|file|signature|location)$/)) wrong(`${at}.optionsFrom.url`, `the answer of "${name}" cannot be part of an address`);
          }
        } else if (!values.length || !values.every((value) => typeof value === 'string' || typeof value === 'number')) wrong(`${at}.options`, 'needs a list of texts or { "value", "label" }, or use "optionsFrom"');
        else if (new Set(values).size < values.length) wrong(`${at}.options`, 'has the same value twice');
      }
      if (field.type === 'result') calculation(field.value, { ...place, at: `${at}.value` });
      const fits = { text: 'string', number: 'number', yesno: 'boolean', rating: 'number', slider: 'number' }[type as string];
      if (field.default !== undefined && (fits ? typeof field.default !== fits : type === 'choices' ? !Array.isArray(field.default) : (type === 'date' || type === 'time') ? !bound(field.default) : ['photo', 'file', 'signature', 'location'].includes(type))) wrong(`${at}.default`, 'does not fit the type');
      if (field.type === 'list') check(field.fields, { fields: inside.get(field)!, outer: names }, field);
    }
  };

  if (!isObject(form) || !Array.isArray(form.pages)) return [{ at: 'pages', message: 'a form needs a list of pages' }];
  const all: Names = { fields: new Map() };
  const pages = form.pages.filter((page: unknown, index: number) => isObject(page) || wrong(`pages[${index}]`, 'a page is an object')) as FormPage[];
  if (!pages.length) wrong('pages', 'a form needs a page');
  if (form.title !== undefined && !isText(form.title)) wrong('title', 'needs a text');
  if (form.language !== undefined && typeof form.language !== 'string') wrong('language', 'needs a language such as "en"');
  pages.forEach((page, index) => { if (page.title !== undefined && !isText(page.title)) wrong(`pages[${index}].title`, 'needs a text'); });
  form.pages.forEach((page: unknown, index: number) => isObject(page) && collect(page.fields, `pages[${index}].fields`, all.fields));
  form.pages.forEach((page: unknown, index: number) => {
    if (!isObject(page)) return;
    const mine = new Set<Field | FormPage>();
    needs.set(page as unknown as FormPage, mine);
    places.set(page as unknown as FormPage, `pages[${index}]`);
    if (page.showIf !== undefined) condition(page.showIf, { names: all, at: `pages[${index}].showIf`, needs: mine });
    check(page.fields, all, page as unknown as FormPage);
  });
  if (!problems.length) circles(needs, (one, long) => wrong(places.get(one)!, long ? `depends on a chain of more than ${CHAIN} others` : 'depends on itself, directly or through others'));
  return problems;
}

/** Without recursion, as a chain can be as long as the form. */
function circles<T>(needs: Map<T, Set<T>>, found: (one: T, long: boolean) => void) {
  /** `0` while on the path, then how long the chain behind it is. */
  const done = new Map<T, number>();
  for (const start of needs.keys()) {
    if (done.has(start)) continue;
    done.set(start, 0);
    const path: Array<[T, Iterator<T>]> = [[start, needs.get(start)!.values()]];
    while (path.length) {
      const [one, rest] = path[path.length - 1];
      const next = rest.next();
      if (next.done) {
        const long = 1 + Math.max(0, ...[...(needs.get(one) ?? [])].map((other) => done.get(other)!));
        if (long > CHAIN) return found(one, true);
        done.set(one, long);
        path.pop();
      } else if (!done.has(next.value)) {
        done.set(next.value, 0);
        path.push([next.value, (needs.get(next.value) ?? new Set<T>()).values()]);
      } else if (!done.get(next.value)) return found(next.value, false);
    }
  }
}

/** Takes a form from outside, as a text or an object. Throws a `FormError` that names every problem. */
export function readForm(form: unknown): FormDefinition {
  let read = form;
  if (typeof form === 'string') {
    try {
      read = JSON.parse(form);
    } catch {
      throw new FormError([{ at: '', message: 'is not JSON' }]);
    }
  }
  const problems = findProblems(read);
  if (problems.length) throw new FormError(problems);
  return read as FormDefinition;
}
