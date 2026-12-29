import { parseDay } from './day';
import { Cannot, NEVER, parse, toCalculation, toCondition, type Known, type Tree, type Where } from './expression';
import { MOST_FILES } from './files';
import { findProblems, FormError } from './read';
import { isObject, own } from './rules';
import type { Answer, Answers, Condition, Field, FormDefinition, FormPage, Option, Text } from './types';

export interface SurveyProblem {
  /** Where in the SurveyJS form, for instance `pages[0].elements[2].visibleIf`. */
  at: string;
  message: string;
  /**
   * `question`: it is not in the form, and gives no answer. `rule`: a condition, a check or a calculation is missing, so
   * more can be answered than there. `detail`: it looks or reads a little different.
   */
  lost: 'question' | 'rule' | 'detail';
}

export interface SurveyForm {
  form: FormDefinition;
  /** All that is not taken over, in the order of the form. */
  problems: SurveyProblem[];
  /** Answers as SurveyJS has them, with its names and shapes. */
  toSurvey(answers: Answers): Record<string, unknown>;
  /** Answers of SurveyJS, to begin with or to show. */
  fromSurvey(data: unknown): Answers;
}

type Json = Record<string, unknown>;
type Loose = Record<string, any>;

/** Where an answer of ours sits in theirs. A question of theirs can be several fields here. */
interface Step { name: string; path: string[]; field: Field; inner?: Step[] }

/** Names of theirs in one place: the form, or the rows of a list. */
interface Names { taken: Set<string>; fields: Map<string, Known>; steps: Step[]; outer?: Names; list?: string }

/** What the parts of a question share. */
interface Around { at: string; names: Names; shown: Rule[]; still: Rule[]; readOnly: boolean; path: string[]; /** `{row.name}` of a matrix. */ row?: Map<string, Known> }
interface Rule { at: string; text: string; opposite?: boolean }

const TAKEN = ['__proto__', 'constructor', 'prototype', 'all', 'any', 'not'];
const DEEP = 10;
/** A matrix becomes a field for each cell. */
const MOST_CELLS = 300;
const MIMES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', mp4: 'video/mp4', zip: 'application/zip' };
const CHOICES = ['dropdown', 'radiogroup', 'buttongroup', 'checkbox', 'tagbox', 'imagepicker'];
const SEVERAL = ['checkbox', 'tagbox'];

const isValue = (value: unknown): value is string | number => (typeof value === 'string' && value !== '') || (typeof value === 'number' && Number.isFinite(value));
const numberOf = (value: unknown) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? (Number.isFinite(Number(value)) ? Number(value) : undefined) : undefined);
const countOf = (value: unknown) => { const number = numberOf(value); return number !== undefined && Number.isInteger(number) && number >= 0 ? number : undefined; };
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/** JSON can hold anything where a word is meant, also an object with a `toString` of its own. */
const wordOf = (value: unknown, usual = ''): string => (value === undefined || value === null ? usual : typeof value === 'object' ? 'object' : String(value));
const low = (value: unknown) => wordOf(value).toLowerCase();

/** Sets it also for a name that means something to JavaScript. */
const put = (thing: Json, name: string, value: unknown) => { Object.defineProperty(thing, name, { value, enumerable: true, configurable: true, writable: true }); };

/** What is read of an element. Everything that is left over in the end is named in the list of problems. */
function reader(json: Json) {
  const read = new Set<string>();
  return {
    get: (name: string): unknown => { read.add(name); return own(json, name) && json[name] !== null ? json[name] : undefined; },
    is: (name: string): boolean => { read.add(name); return own(json, name) && json[name] === true; },
    /** `false`, an empty text and an empty list mean the same as nothing. */
    rest: () => Object.keys(json).filter((name) => { const value = json[name]; return !read.has(name) && value !== undefined && value !== null && value !== false && value !== '' && !(Array.isArray(value) && !value.length); }),
  };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const withoutTags = (html: string) => html
  .replace(/<(script|style)\b[^>]*>[\s\S]*?(<\/\1\s*>|$)/gi, '')
  .replace(/<br\b[^>]*>|<\/(p|div|li|h[1-6]|tr)\s*>/gi, '\n')
  .replace(/<[^>]*>/g, '')
  .replace(/&(#\d{1,7}|#x[\da-f]{1,6}|[a-z]+);/gi, (all, name: string) => {
    if (name[0] !== '#') return own(ENTITIES, name.toLowerCase()) ? ENTITIES[name.toLowerCase()] : all;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  })
  .replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

/**
 * Turns a form of SurveyJS, as an object or a text, into one of ours. Never throws because of something it does not know:
 * that is in `problems`. Look at them before you use the form, at least at those with `lost: 'question'` and `'rule'`.
 */
export function readSurvey(survey: unknown): SurveyForm {
  let json = survey;
  if (typeof survey === 'string') { try { json = JSON.parse(survey); } catch { throw new FormError([{ at: '', message: 'is not JSON' }]); } }
  if (!isObject(json)) throw new FormError([{ at: '', message: 'is not a SurveyJS form' }]);

  const problems: SurveyProblem[] = [];
  const miss = (lost: SurveyProblem['lost'], at: string, message: string) => { if (!problems.some((one) => one.at === at && one.message === message)) problems.push({ at, message, lost }); };
  /** What needs the names of all questions, so it comes last. */
  const later: Array<() => void> = [];
  const placeOf = new Map<object, string>();
  const main = reader(json);
  const language = typeof main.get('locale') === 'string' && main.get('locale') ? (main.get('locale') as string) : 'en';
  const top: Names = { taken: new Set(), fields: new Map(), steps: [] };
  const calculated = new Map<string, Tree | string>();
  const longest = countOf(main.get('maxTextLength'));

  const textOf = (value: unknown, at: string, change = (text: string) => text): Text | undefined => {
    let made: Text | undefined;
    if (typeof value === 'string') made = change(value);
    else if (isObject(value)) {
      const texts = Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '');
      const usual = texts.find(([name]) => name === 'default')?.[1];
      const others = texts.filter(([name]) => name !== 'default').map(([name, text]) => [name, change(text)]);
      made = others.length ? Object.fromEntries([...(usual !== undefined ? [[language, change(usual)]] : []), ...others]) : usual === undefined ? undefined : change(usual);
    }
    if (made === undefined || made === '') return undefined;
    if (Object.values(typeof made === 'string' ? [made] : made).some((text) => /\{[^{}]+\}/.test(text))) miss('detail', at, 'Answers are not put into texts, so {…} is shown as it is.');
    return made;
  };

  const nameFor = (wanted: string, { taken }: Names): string => {
    let name = wanted.replace(/[^A-Za-z0-9_-]+/g, '_') || '_';
    if (!/^[A-Za-z_]/.test(name)) name = `_${name}`;
    if (TAKEN.includes(name)) name = `${name}_`;
    let free = name;
    for (let count = 2; taken.has(free); count++) free = `${name}_${count}`;
    taken.add(free);
    return free;
  };

  /** Names as their expressions see them. */
  const whereFor = ({ names, row, at }: Pick<Around, 'names' | 'row' | 'at'>): Where => ({
    find: (given) => {
      const wanted = given.replace(/^#/, '');
      const inside = /^(panel|row|item)\.(.+)$/i.exec(wanted);
      const look = (fields: Map<string, Known>, name: string) => fields.get(name) ?? [...fields].find(([one]) => low(one) === low(name))?.[1];
      if (inside && (row || names.outer)) {
        const found = (row && look(row, inside[2])) ?? look(names.fields, inside[2]);
        if (found) return found;
      }
      if (calculated.has(wanted)) {
        const value = calculated.get(wanted)!;
        const tree = typeof value === 'string' ? parse(value) : value;
        calculated.set(wanted, tree);
        return tree;
      }
      let from: Names | undefined = names;
      while (from?.outer) from = from.outer;
      const found = look(from!.fields, wanted);
      if (!found) throw new Cannot(`asks for "{${given}}", which is not in the form here`);
      // In a row, the nearest field with a name counts.
      for (let near: Names | undefined = names; near?.outer; near = near.outer) if (near.taken.has(found.name)) throw new Cannot(`asks for "{${given}}", but the rows have a field of that name too`);
      return found;
    },
    inside: (list) => whereFor({ names: insides.get(list)!, at }),
    note: (message) => miss('detail', at, message),
  });
  const insides = new Map<Field, Names>();

  const attempt = <T>(at: string, what: string, work: () => T): T | undefined => {
    try {
      return work();
    } catch (error) {
      if (!(error instanceof Cannot)) throw error;
      return void miss('rule', at, `${what}: it ${error.message}.`);
    }
  };
  const conditionOf = (rule: Rule, around: Pick<Around, 'names' | 'row'>, what: string): Condition | undefined => {
    const made = attempt(rule.at, what, () => toCondition(parse(rule.text), whereFor({ ...around, at: rule.at })));
    return made && rule.opposite ? { not: made } : made;
  };
  const together = (rules: Rule[], around: Pick<Around, 'names' | 'row'>, what: string, how: 'all' | 'any'): Condition | undefined => {
    const made = rules.map((rule) => conditionOf(rule, around, what)).filter((one): one is Condition => !!one);
    return made.length < 2 ? made[0] : { [how]: made } as Condition;
  };

  /** Puts a field into the form, with all that hangs on conditions. */
  const add = (into: Field[], made: Loose, theirs: string, around: Around, { answer = true, required }: { answer?: boolean; required?: Rule } = {}): Field => {
    const { names, at, shown, still, path } = around;
    const name = nameFor([...path, theirs].join('_'), names);
    const field = { name, ...made } as unknown as Field;
    if (!field.label && name !== theirs && answer) field.label = theirs;
    for (const key of Object.keys(field)) if ((field as Loose)[key] === undefined) delete (field as Loose)[key];
    placeOf.set(field, at);
    into.push(field);
    if (answer) {
      const key = [...path, theirs].join('.');
      if (names.fields.has(key)) miss('rule', at, `There are two questions with the name "${key}". For SurveyJS they share one answer, here each has its own.`);
      else names.fields.set(key, { name, field });
      names.steps.push({ name, path: [...path, theirs], field });
    }
    later.push(() => {
      const showIf = together(shown, around, 'This is always shown', 'all');
      if (showIf) field.showIf = field.showIf ? { all: [showIf, field.showIf] } : showIf;
      if (!answer || field.type === 'result') return;
      const loose = field as Loose;
      if (around.readOnly) loose.readOnly = true;
      else if (still.length) { const rule = together(still, around, 'This can always be changed', 'any'); if (rule) loose.readOnly = rule; }
      if (required) { const rule = conditionOf(required, around, 'This does not have to be answered'); if (rule) loose.required = rule; }
    });
    return field;
  };

  const optionsFor = (list: unknown, at: string): Option<Text>[] => {
    const found = new Map<string, Option<Text>>();
    if (list !== undefined && !Array.isArray(list)) miss('rule', at, 'These are not a list, and are left out.');
    listOf(list).forEach((item, index) => {
      const here = `${at}[${index}]`;
      const [value, text] = isObject(item) ? [item.value, item.text] : [item, undefined];
      if (!isValue(value) && typeof value !== 'boolean') return miss('rule', here, 'This option has no value that can be used, and is left out.');
      if (typeof value === 'boolean') miss('detail', here, 'The answer is a text here, and not true or false.');
      const mine = typeof value === 'boolean' ? String(value) : value;
      if (found.has(low(mine))) return miss('detail', here, 'There are two options with this value. The first one is used.');
      found.set(low(mine), { value: mine, label: textOf(text, `${here}.text`) ?? String(mine) });
      if (!isObject(item)) return;
      const { get, rest } = reader(item);
      get('value'); get('text');
      for (const name of ['visibleIf', 'enableIf']) if (get(name)) miss('rule', `${here}.${name}`, 'This option can always be chosen.');
      for (const name of rest()) miss('detail', `${here}.${name}`, `"${name}" of an option is not used.`);
    });
    return [...found.values()];
  };

  const validators = (list: unknown, field: Field, around: Around) => {
    const loose = field as Loose;
    listOf(list).forEach((one, index) => {
      const at = `${around.at}.validators[${index}]`;
      if (!isObject(one)) return;
      const { get, rest } = reader(one);
      const kind = wordOf(get('type')).replace(/validator$/i, '').toLowerCase();
      const say = textOf(get('text'), `${at}.text`);
      const [min, max] = kind === 'numeric' ? [numberOf(get('minValue')), numberOf(get('maxValue'))] : kind === 'text' ? [countOf(get('minLength')), countOf(get('maxLength'))] : kind === 'answercount' ? [countOf(get('minCount')), countOf(get('maxCount'))] : [];
      const both = (low: string, high: string) => {
        // The stricter one counts.
        if (min) loose[low] = Math.max(min, loose[low] ?? min);
        if (max) loose[high] = Math.min(max, loose[high] ?? max);
        if (say) miss('detail', `${at}.text`, 'The usual text for this error is shown.');
      };
      if (kind === 'numeric' && ['number', 'slider', 'rating'].includes(field.type)) {
        const checks = [...(min !== undefined ? [{ if: { [field.name]: { under: min } }, value: min }] : []), ...(max !== undefined ? [{ if: { [field.name]: { over: max } }, value: max }] : [])];
        if (say || field.type !== 'number') loose.checks = [...(loose.checks ?? []), ...checks.map((check, index) => ({ if: check.if, say: say ?? (index || min === undefined ? `At most ${check.value}.` : `At least ${check.value}.`) }))];
        else {
          if (min !== undefined) loose.min = Math.max(min, loose.min ?? min);
          if (max !== undefined) loose.max = Math.min(max, loose.max ?? max);
        }
      } else if (kind === 'text' && field.type === 'text') {
        both('minLength', 'maxLength');
        if (get('allowDigits') === false) miss('rule', `${at}.allowDigits`, 'Digits are allowed here.');
      } else if (kind === 'answercount' && field.type === 'choices') both('minChoices', 'maxChoices');
      else if (kind === 'email' && field.type === 'text') { loose.format = 'email'; if (say) miss('detail', `${at}.text`, 'The usual text for this error is shown.'); }
      else if (kind === 'expression') {
        const text = get('expression');
        if (typeof text === 'string' && text) later.push(() => {
          const rule = conditionOf({ at, text, opposite: true }, around, 'This is not checked');
          if (!rule) return;
          loose.checks = [...(loose.checks ?? []), { if: rule, say: say ?? 'This answer does not fit.' }];
          if (!loose.required) miss('detail', at, 'This is only checked once there is an answer.');
        });
      } else {
        get('regex');
        miss('rule', at, kind === 'regex' ? 'Patterns are not checked: a bad one could block an app or a server.' : `The check "${kind}" is not done here.`);
      }
      if (get('notificationType') && get('notificationType') !== 'error') miss('detail', `${at}.notificationType`, 'This is an error here, and not only a hint.');
      for (const name of rest()) miss('detail', `${at}.${name}`, `"${name}" is not used.`);
    });
  };

  /** One question. `around.at` is its place. */
  const question = (json: Json, into: Field[], outer: Around, deep: number): void => {
    const element = reader(json);
    const { get, is } = element;
    const type = wordOf(get('type'), 'text').toLowerCase();
    const theirs = isValue(get('valueName')) ? String(get('valueName')) : isValue(get('name')) ? String(get('name')) : '';
    const { at } = outer;
    get('name');
    const lose = (why: string) => miss('question', at, `${theirs ? `"${theirs}"` : 'This'} is not in the form: ${why}`);
    if (deep > DEEP) return lose('it is nested too deeply.');
    const around: Around = {
      ...outer,
      shown: [...outer.shown, ...(typeof get('visibleIf') === 'string' && get('visibleIf') ? [{ at: `${at}.visibleIf`, text: get('visibleIf') as string }] : [])],
      still: [...outer.still, ...(typeof get('enableIf') === 'string' && get('enableIf') ? [{ at: `${at}.enableIf`, text: get('enableIf') as string, opposite: true }] : [])],
      readOnly: outer.readOnly || is('readOnly'),
    };
    const hidden = get('visible') === false && !get('visibleIf');
    const label = textOf(get('title'), `${at}.title`);
    const hint = textOf(get('description'), `${at}.description`);
    const showIf = hidden ? NEVER : undefined;
    const finish = () => { for (const name of element.rest()) miss('detail', `${at}.${name}`, `"${name}" is not used.`); };
    /** A heading above what a question becomes. */
    const heading = (more: Loose = {}) => { if (label || hint || more.text) add(into, { type: 'note', label, text: hint, showIf, ...more }, `${theirs || 'note'}_title`, { ...around, path: [] }, { answer: false }); };

    if (type === 'panel') {
      heading();
      if (is('isRequired') || get('requiredIf')) miss('rule', at, 'None of the questions in this panel has to be answered because of it.');
      listOf(get('elements') ?? get('questions')).forEach((one, index) => isObject(one) && question(hidden ? { ...one, visible: false, visibleIf: undefined } : one, into, { ...around, at: `${at}.elements[${index}]` }, deep + 1));
      return finish();
    }
    if (type === 'html') {
      const html = get('html');
      if ([typeof html === 'object' && html ? Object.values(html) : html].flat().some((text) => /<(img|a|iframe|video|audio|table|svg)\b/i.test(wordOf(text)))) miss('detail', `${at}.html`, 'Only the words are shown, without pictures, links and tables.');
      const text = textOf(html, `${at}.html`, withoutTags);
      if (text || label) add(into, { type: 'note', label, text, showIf }, theirs || 'note', { ...around, path: [] }, { answer: false });
      return finish();
    }
    if (type === 'image') {
      const link = get('imageLink');
      const source = isObject(link) ? Object.values(link)[0] : link;
      const mode = wordOf(get('contentMode'), 'image');
      if (typeof source !== 'string' || !/^(https?:\/\/|data:image\/)/i.test(source) || !['auto', 'image'].includes(mode)) { lose('it is no picture that can be shown.'); return; }
      const [width, height] = [numberOf(get('imageWidth')), numberOf(get('imageHeight'))];
      add(into, { type: 'picture', label, source, description: textOf(get('altText'), `${at}.altText`) ?? label ?? theirs, showIf, ...(width && height && width > 0 && height > 0 && { ratio: width / height }) }, theirs || 'picture', { ...around, path: [] }, { answer: false });
      return finish();
    }
    if (!theirs) return lose('it has no name.');

    const requiredIf = get('requiredIf');
    const rule: Rule | undefined = typeof requiredIf === 'string' && requiredIf ? { at: `${at}.requiredIf`, text: requiredIf } : undefined;
    const common = { label, hint, showIf, required: is('isRequired') || undefined };
    if (get('requiredErrorText')) miss('detail', `${at}.requiredErrorText`, 'The usual text for this error is shown.');
    const placeholder = textOf(get('placeholder') ?? get('placeHolder'), `${at}.placeholder`);
    const start = get('defaultValue');
    const startRule = get('defaultValueExpression');
    let begun = false;
    /** A value to begin with that is right for the field. */
    const begin = <T>(value: T | undefined) => { if (value !== undefined) begun = true; return value; };
    const end = (field?: Field) => {
      const checks = listOf(get('validators'));
      if (field) validators(checks, field, around);
      else if (checks.length) miss('rule', `${at}.validators`, 'These checks are not done here.');
      if (start !== undefined && !begun) miss('detail', `${at}.defaultValue`, 'This value is not filled in at the start.');
      if (startRule && !begun) miss('rule', `${at}.defaultValueExpression`, 'This value is not filled in at the start.');
      finish();
    };
    const comment = (words: Text | undefined, more: Loose, when?: () => Condition | undefined) => {
      const field = add(into, { type: 'text', label: words, long: true, ...more }, `${theirs}-Comment`, around);
      if (when) later.push(() => { const rule = when(); if (rule) field.showIf = field.showIf ? { all: [field.showIf, rule] } : rule; });
    };
    /** "Other", "None" and the like. */
    const extras = (options: Option<Text>[], several: boolean): boolean => {
      const extra = (names: string[], value: string, textName: string, text: string) => {
        if (!names.map(is).some(Boolean)) return false;
        const words = textOf(get(textName), `${at}.${textName}`);
        if (!words && !/^en\b/i.test(language)) miss('detail', `${at}.${textName}`, `The option is called "${text}".`);
        if (!options.some((option) => option.value === value)) options.push({ value, label: words ?? text });
        return true;
      };
      const other = extra(['showOtherItem', 'hasOther'], 'other', 'otherText', 'Other (describe)');
      const alone = [extra(['showNoneItem', 'hasNone'], 'none', 'noneText', 'None'), extra(['showRefuseItem'], 'refused', 'refuseText', 'Refuse to answer'), extra(['showDontKnowItem'], 'dontknow', 'dontKnowText', "Don't know")].some(Boolean);
      if (alone && several) miss('rule', at, '"None" and the like can be chosen together with other options.');
      return other;
    };
    const otherField = (name: string, several: boolean) => comment(textOf(get('otherText'), `${at}.otherText`) ?? 'Other (describe)', { long: undefined, required: true, placeholder: textOf(get('otherPlaceholder'), `${at}.otherPlaceholder`) }, () => ({ [name]: several ? { includes: 'other' } : 'other' }));

    /** Fields for the cells of a table, or for the parts of a question. Their answers sit inside each other. */
    if (type === 'multipletext' || type === 'matrix' || type === 'matrixdropdown') {
      if (rule || (is('isRequired') && type !== 'matrix')) miss('rule', at, 'Not all parts have to be answered because of this. Make the parts themselves required.');
      heading();
      const inner = { ...around, path: [...around.path, theirs] };
      if (type === 'multipletext') {
        listOf(get('items')).forEach((item, index) => isObject(item) && question({ ...item, type: 'text', ...(hidden && { visible: false }) }, into, { ...inner, at: `${at}.items[${index}]` }, deep + 1));
        return end();
      }
      const rows = optionsFor(get('rows'), `${at}.rows`);
      const columns = listOf(get('columns'));
      if (!rows.length || !columns.length || rows.length * (type === 'matrix' ? 1 : columns.length) > MOST_CELLS) return lose(rows.length && columns.length ? 'it has too many cells.' : 'it has no rows or no columns.');
      for (const name of ['rowsVisibleIf', 'columnsVisibleIf']) if (get(name)) miss('rule', `${at}.${name}`, 'All of them are always shown.');
      if (type === 'matrix') {
        const several = wordOf(get('cellType')) === 'checkbox';
        const every = is('isAllRowRequired') || is('eachRowRequired');
        if (is('isRequired') && !every) miss('rule', at, 'Not all rows have to be answered because of this.');
        if (is('eachRowUnique')) miss('rule', `${at}.eachRowUnique`, 'The same answer can be chosen in several rows.');
        const options = optionsFor(columns, `${at}.columns`);
        const given = isObject(start) ? start : {};
        if (!options.length) return lose('it has no columns.');
        for (const row of rows) add(into, { type: several ? 'choices' : 'choice', label: row.label, options, menu: false, showIf, required: every || undefined, default: several ? undefined : begin(options.find((option) => own(given, String(row.value)) && low(option.value) === low(given[String(row.value)]))?.value) }, String(row.value), inner);
        return end();
      }
      if (get('totalText') || columns.some((column) => isObject(column) && column.totalType && column.totalType !== 'none')) miss('rule', at, 'The totals are not shown.');
      const usual = { type: get('cellType'), choices: get('choices'), choicesByUrl: get('choicesByUrl') };
      for (const row of rows) {
        const near = new Map<string, Known>();
        const path = [...inner.path, String(row.value)];
        add(into, { type: 'note', label: row.label, showIf }, `${path.join('_')}_title`, { ...around, path: [] }, { answer: false });
        columns.forEach((column, index) => isObject(column) && question({ ...cellOf(column, usual), ...(hidden && { visible: false }) }, into, { ...inner, path, row: near, at: `${at}.columns[${index}]` }, deep + 1));
        for (const [name, known] of around.names.fields) if (name.startsWith(`${path.join('.')}.`)) near.set(name.slice(path.join('.').length + 1), known);
      }
      return end();
    }

    if (type === 'paneldynamic' || type === 'matrixdynamic') {
      const panel = type === 'paneldynamic';
      const parts = listOf(get(panel ? 'templateElements' : 'columns'));
      const names: Names = { taken: new Set(), fields: new Map(), steps: [], outer: around.names };
      const fields: Field[] = [];
      const [min, max, count] = panel ? [get('minPanelCount'), get('maxPanelCount'), get('panelCount') ?? 0] : [get('minRowCount'), get('maxRowCount'), get('rowCount') ?? 2];
      const made = { type: 'list', ...common, fields, minRows: countOf(min) || undefined, maxRows: countOf(max) || undefined };
      if ((countOf(count) ?? 0) > (countOf(min) ?? 0)) miss('detail', at, `It begins with ${countOf(min) ?? 0} rows and not with ${countOf(count)}.`);
      if (get('keyName')) miss('rule', `${at}.keyName`, 'Two rows can have the same answer there.');
      if (get('templateVisibleIf')) miss('rule', `${at}.templateVisibleIf`, 'All rows are always shown.');
      const title = textOf(get('templateTitle'), `${at}.templateTitle`);
      if (title) miss('detail', `${at}.templateTitle`, 'The rows have no title.');
      const field = add(into, made, theirs, around, { required: rule });
      insides.set(field, names);
      around.names.steps[around.names.steps.length - 1].inner = names.steps;
      const usual = { type: get('cellType'), choices: get('choices'), choicesByUrl: get('choicesByUrl') };
      if (parts.some((column) => isObject(column) && column.totalType && column.totalType !== 'none')) miss('rule', at, 'The totals are not shown.');
      // Conditions of the list itself count for all of it, so the rows begin anew.
      parts.forEach((one, index) => isObject(one) && question(panel ? one : cellOf(one, usual), fields, { at: `${at}.${panel ? 'templateElements' : 'columns'}[${index}]`, names, shown: [], still: [], readOnly: false, path: [] }, deep + 1));
      return end(field);
    }

    if (type === 'expression') {
      const text = get('expression');
      const field = add(into, { type: 'result', label, hint, showIf, value: 0 }, theirs, around);
      const drop = () => {
        into.splice(into.indexOf(field), 1);
        around.names.fields.delete([...around.path, theirs].join('.'));
        around.names.steps.splice(around.names.steps.findIndex((step) => step.field === field), 1);
      };
      if (typeof text !== 'string' || !text) { drop(); return lose('it has no expression.'); }
      results.push({ at, field, drop, lose, text, around });
      const digits = countOf(get('maximumFractionDigits'));
      if (digits !== undefined && digits >= 0 && get('displayStyle') !== undefined) miss('detail', `${at}.maximumFractionDigits`, 'The result is shown with all its digits.');
      return end();
    }

    if (CHOICES.includes(type) || (type === 'boolean' && (get('valueTrue') !== undefined || get('valueFalse') !== undefined)) || (type === 'rating' && Array.isArray(get('rateValues')) && (get('rateValues') as unknown[]).length)) {
      const several = SEVERAL.includes(type) || (type === 'imagepicker' && is('multiSelect'));
      if (type === 'imagepicker') miss('detail', at, 'The options are shown as texts, without their pictures.');
      const options = type === 'boolean'
        ? optionsFor([{ value: get('valueTrue') ?? 'true', text: get('labelTrue') ?? 'Yes' }, { value: get('valueFalse') ?? 'false', text: get('labelFalse') ?? 'No' }], at)
        : type === 'rating' ? optionsFor(get('rateValues'), `${at}.rateValues`) : optionsFor(get('choices'), `${at}.choices`);
      if (type === 'dropdown') {
        const [from, to, by] = [numberOf(get('choicesMin')) ?? 0, numberOf(get('choicesMax')) ?? 0, numberOf(get('choicesStep')) ?? 1];
        if (to > from && by > 0 && (to - from) / by <= 1000) for (let value = from; value <= to; value += by) if (!options.some((option) => option.value === value)) options.push({ value, label: String(value) });
      }
      const url = get('choicesByUrl');
      const remote = isObject(url) && isValue(url.url) ? reader(url) : undefined;
      if (get('choicesFromQuestion')) miss('rule', `${at}.choicesFromQuestion`, 'The options of another question are not taken over.');
      for (const name of ['choicesVisibleIf', 'choicesEnableIf']) if (get(name)) miss('rule', `${at}.${name}`, 'All options can always be chosen.');
      if (is('showSelectAllItem') || is('hasSelectAll')) miss('detail', at, 'There is no button to choose all.');
      let from: Loose | undefined;
      if (remote) {
        const [value, title, path] = ['valueName', 'titleName', 'path'].map((name) => (isValue(remote.get(name)) ? String(remote.get(name)) : undefined));
        from = { url: String(remote.get('url')), path: path?.replace(/;/g, '.'), value, label: title ?? 'title' };
        for (const key of Object.keys(from)) if (from[key] === undefined) delete from[key];
        for (const name of remote.rest()) miss('detail', `${at}.choicesByUrl.${name}`, `"${name}" is not used.`);
        if (options.length) miss('rule', `${at}.choices`, 'Only the options of the server are shown, and not these.');
        if (is('showOtherItem') || is('hasOther') || is('showNoneItem') || is('hasNone')) miss('rule', at, 'There are only the options of the server, without "Other" and "None".');
      }
      const other = !from && extras(options, several);
      if (!from && !options.length) return lose('it has no options.');
      const right = (value: unknown) => (from ? (isValue(value) ? value : undefined) : options.find((option) => low(option.value) === low(value))?.value);
      const begins = listOf(start).map(right).filter((value) => value !== undefined);
      const field = add(into, {
        type: several ? 'choices' : 'choice', ...common, ...(from ? { optionsFrom: from } : { options }),
        menu: type === 'dropdown' || type === 'tagbox' ? undefined : from ? undefined : false,
        default: several ? begin(begins.length ? [...new Set(begins)] : undefined) : start === undefined ? undefined : begin(right(start)),
        ...(several && { minChoices: countOf(get('minSelectedChoices')) || undefined, maxChoices: countOf(get('maxSelectedChoices')) || undefined }),
      }, theirs, around, { required: rule });
      if (type === 'dropdown' || type === 'tagbox') (field as Loose).menu = true;
      if (from) later.push(() => {
        const where = whereFor({ ...around, at });
        const made = attempt(`${at}.choicesByUrl.url`, 'The options cannot be loaded', () => from!.url.replace(/\{([^{}]+)\}/g, (_: string, name: string) => {
          const found = where.find(name.trim());
          if ('is' in found) throw new Cannot('asks for a calculated value');
          return `{${found.name}}`;
        }));
        from!.url = made ?? '';
      });
      if (other) otherField(field.name, several);
      if ((is('showCommentArea') || is('hasComment')) && !other) comment(textOf(get('commentText'), `${at}.commentText`) ?? 'Comment', { showIf });
      return end(field);
    }

    let made: Loose | undefined;
    if (type === 'text' || type === 'comment') {
      const kind = type === 'comment' ? 'text' : wordOf(get('inputType'), 'text').toLowerCase();
      const most = countOf(get('maxLength')) || longest || undefined;
      const [min, max] = [get('min'), get('max')];
      const [minRule, maxRule] = [get('minValueExpression'), get('maxValueExpression')];
      const text = { type: 'text', placeholder, maxLength: most, default: begin(typeof start === 'string' || typeof start === 'number' ? String(start) : undefined) };
      const bound = (name: 'min' | 'max', value: unknown, rule: unknown): string | undefined => {
        if (typeof value === 'string' && parseDay(value.slice(0, 10))) return value.slice(0, 10);
        const day = todayIn(rule);
        if (rule && !day) miss('rule', `${at}.${name}ValueExpression`, 'This limit is not checked.');
        return day;
      };
      if (kind === 'number' || kind === 'range') {
        const [least, most] = [numberOf(min), numberOf(max)];
        for (const [name, one] of [['min', minRule], ['max', maxRule]] as const) if (one) miss('rule', `${at}.${name}ValueExpression`, 'This limit is not checked.');
        begun = false;
        const value = begin(numberOf(start));
        made = kind === 'number' ? { type: 'number', placeholder, min: least, max: most, default: value }
          : (most ?? 100) > (least ?? 0) ? { type: 'slider', min: least ?? 0, max: most ?? 100, step: (numberOf(get('step')) ?? 1) > 0 ? numberOf(get('step')) : undefined, default: value } : undefined;
        if (!made) return lose('its highest value is not over its lowest.');
        if (kind === 'number' && Number.isInteger(numberOf(get('step')) ?? 0.5) && get('step') !== undefined) miss('detail', `${at}.step`, 'Numbers between the steps can be entered.');
      } else if (kind === 'date') {
        begun = false;
        const day = todayIn(startRule) ?? (typeof start === 'string' && parseDay(start.slice(0, 10)) ? start.slice(0, 10) : undefined);
        made = { type: 'date', placeholder, min: bound('min', min, minRule), max: bound('max', max, maxRule), default: begin(day) };
      } else if (kind === 'time') {
        begun = false;
        const time = (value: unknown) => (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d/.test(value) ? value.slice(0, 5) : undefined);
        made = { type: 'time', placeholder, min: time(min), max: time(max), default: begin(time(start)) };
      } else if (['datetime-local', 'datetime', 'month', 'week', 'password'].includes(kind)) return lose(`there is no field for "${kind}".`);
      else {
        const formats: Record<string, string> = { email: 'email', url: 'url', tel: 'phone' };
        made = { ...text, format: own(formats, kind) ? formats[kind] : undefined, long: type === 'comment' || undefined };
        if (kind !== 'text' && !made.format) miss('detail', `${at}.inputType`, `A text is entered here, and not a "${kind}".`);
        if (type === 'comment') get('rows');
      }
    } else if (type === 'boolean') {
      made = { type: 'yesno', default: begin(low(start) === 'true' ? true : low(start) === 'false' ? false : undefined) };
      for (const name of ['labelTrue', 'labelFalse']) if (get(name)) miss('detail', `${at}.${name}`, 'The answers are called as in the rest of the form, usually "Yes" and "No".');
    } else if (type === 'rating') {
      const [least, most] = [numberOf(get('rateMin')) ?? 1, numberOf(get('rateMax')) ?? (countOf(get('rateCount')) || 5) + (numberOf(get('rateMin')) ?? 1) - 1];
      const step = numberOf(get('rateStep')) ?? 1;
      const look = wordOf(get('rateType') ?? get('rateDisplayMode'), 'labels');
      if (!(most > least)) return lose('its highest value is not over its lowest.');
      const ends = { lowLabel: textOf(get('minRateDescription'), `${at}.minRateDescription`), highLabel: textOf(get('maxRateDescription'), `${at}.maxRateDescription`), default: begin(numberOf(start)) };
      if (look === 'smileys') miss('detail', at, 'There are numbers in place of faces.');
      if (step === 1 && Number.isInteger(least) && least >= 0 && Number.isInteger(most) && most <= 10) made = { type: 'rating', min: least, max: most, look: look === 'stars' ? 'stars' : 'numbers', ...ends };
      else { made = { type: 'slider', min: least, max: most, step: step > 0 ? step : undefined, ...ends }; miss('detail', at, 'This is a slider here.'); }
    } else if (type === 'file') {
      const types: string[] = [];
      let all = true;
      for (const one of wordOf(get('acceptedTypes')).split(',').map((one) => one.trim().toLowerCase()).filter(Boolean)) {
        if (/^[\w.+-]+\/[\w.+*-]+$/.test(one)) types.push(one);
        else if (one[0] === '.' && own(MIMES, one.slice(1))) types.push(MIMES[one.slice(1)]);
        else { all = false; miss('rule', `${at}.acceptedTypes`, `"${one}" is not known, so every kind of file can be added.`); }
      }
      const photo = all && types.length > 0 && types.every((one) => one.startsWith('image/'));
      const size = numberOf(get('maxSize'));
      const from = get('sourceType');
      made = { type: photo ? 'photo' : 'file', max: is('allowMultiple') ? Math.min(countOf(get('maxFiles')) || MOST_FILES, MOST_FILES) : 1 };
      if (photo) { if (from === 'camera') made.from = 'camera'; if (size) miss('rule', `${at}.maxSize`, 'The size of photos is not checked. They are made smaller by the app.'); } else {
        if (all && types.length) made.types = types;
        if (size && size > 0) made.maxSize = size / 1024 / 1024;
        if (from === 'camera') miss('rule', `${at}.sourceType`, 'Files can be chosen, and not only be taken with the camera.');
      }
      for (const name of ['storeDataAsText', 'waitForUpload', 'allowImagesPreview']) get(name);
    } else if (type === 'signaturepad') {
      made = { type: 'signature' };
      miss('detail', at, 'The answer is a drawing of lines and not a picture. "toPng" of @editora/react-native-signature makes one.');
    }
    if (!made) return lose(`there is no field like "${type}".`);
    const field = add(into, { ...common, ...made }, theirs, around, { required: rule });
    if (is('showCommentArea') || is('hasComment')) comment(textOf(get('commentText'), `${at}.commentText`) ?? 'Comment', { showIf });
    end(field);
  };

  const results: Array<{ at: string; field: Field; text: string; around: Around; drop(): void; lose(why: string): void }> = [];
  listOf(main.get('calculatedValues')).forEach((one, index) => {
    if (!isObject(one) || !isValue(one.name) || typeof one.expression !== 'string') return;
    calculated.set(String(one.name), one.expression);
    if (one.includeIntoResult) miss('rule', `calculatedValues[${index}]`, 'It is used in calculations, but is not among the answers.');
  });

  const title = textOf(main.get('title'), 'title');
  const about = textOf(main.get('description'), 'description');
  const pages: FormPage[] = [];
  const theirPages = Array.isArray(main.get('pages')) ? (main.get('pages') as unknown[]) : [];
  const loose = main.get('elements') ?? main.get('questions');
  const all: Array<[Json, string]> = [
    ...theirPages.flatMap((page, index): Array<[Json, string]> => (isObject(page) ? [[page, `pages[${index}]`]] : [])),
    ...(Array.isArray(loose) && loose.length ? [[{ elements: loose }, ''] as [Json, string]] : []),
  ];
  all.forEach(([json, at], index) => {
    const page = reader(json);
    const fields: Field[] = [];
    const base: Around = { at, names: top, shown: [], still: [], readOnly: main.is('readOnly') || page.is('readOnly'), path: [] };
    if (!index && about) add(fields, { type: 'note', text: about }, 'about', base, { answer: false });
    const [name, words] = [page.get('name'), textOf(page.get('title'), `${at}.title`)];
    const text = textOf(page.get('description'), `${at}.description`);
    if (text) add(fields, { type: 'note', text }, `${isValue(name) ? String(name) : 'page'}_text`, base, { answer: false });
    const still = page.get('enableIf');
    if (typeof still === 'string' && still) base.still.push({ at: `${at}.enableIf`, text: still, opposite: true });
    if (page.is('isRequired') || page.get('requiredIf')) miss('rule', at, 'None of the questions of this page has to be answered because of it.');
    const made: FormPage = { ...(words && { title: words }), fields: fields as FormPage['fields'] };
    const key = Array.isArray(page.get('elements')) ? 'elements' : 'questions';
    listOf(page.get(key)).forEach((one, number) => isObject(one) && question(one, fields, { ...base, at: `${at ? `${at}.` : ''}${key}[${number}]` }, 0));
    const shown = page.get('visibleIf');
    if (page.get('visible') === false && !shown) made.showIf = NEVER;
    if (typeof shown === 'string' && shown) later.push(() => { const rule = conditionOf({ at: `${at}.visibleIf`, text: shown }, base, 'This page is always shown'); if (rule) made.showIf = rule; });
    placeOf.set(made, at || 'elements');
    pages.push(made);
    for (const name of page.rest()) miss('detail', `${at}.${name}`, `"${name}" of a page is not used.`);
  });

  // A result can hang on another one that is left out.
  for (let again = true; again;) {
    again = false;
    for (const one of [...results]) {
      try {
        (one.field as Loose).value = toCalculation(parse(one.text), whereFor({ ...one.around, at: one.at }));
      } catch (error) {
        if (!(error instanceof Cannot)) throw error;
        results.splice(results.indexOf(one), 1);
        one.drop();
        one.lose(`its expression ${error.message}.`);
        again = true;
      }
    }
  }
  for (const work of later) work();
  if (listOf(main.get('triggers')).length) miss('rule', 'triggers', 'Triggers do nothing here.');
  main.get('$schema');
  for (const name of main.rest()) miss('detail', name, `"${name}" is not used.`);

  const form = { ...(title && { title }), ...(JSON.stringify([title, pages]).includes(`"${language}":`) && { language }), pages: pages.length ? pages : [{ fields: [] }] } as FormDefinition;
  repair(form, placeOf, miss);
  const order = new Map(placesIn(json).map((at, index) => [at, index]));
  const placed = problems.map((one, index) => ({ one, index, place: order.get(one.at) ?? order.get(one.at.replace(/\.[^.[\]]+$/, '')) ?? 0 }));
  placed.sort((a, b) => a.place - b.place || a.index - b.index);
  return { form, problems: placed.map(({ one }) => one), toSurvey: (answers) => toTheirs(top.steps, answers), fromSurvey: (data) => toOurs(top.steps, data) };
}

/** `today()` and `today(-7)`. */
function todayIn(rule: unknown): string | undefined {
  const found = typeof rule === 'string' ? /^\s*today\(\s*([+-]?\d{1,5})?\s*\)\s*$/i.exec(rule) : null;
  if (!found) return undefined;
  const by = Number(found[1] ?? 0);
  return by ? `today${by > 0 ? '+' : ''}${by}` : 'today';
}

const cellOf = (column: Json, usual: { type: unknown; choices: unknown; choicesByUrl: unknown }): Json => {
  const { cellType, totalType: _type, totalExpression: _sum, ...rest } = column;
  const type = cellType && cellType !== 'default' ? cellType : usual.type && usual.type !== 'default' ? usual.type : 'dropdown';
  const own = Array.isArray(rest.choices) && rest.choices.length ? true : isObject(rest.choicesByUrl);
  return { ...rest, type, ...(!own && CHOICES.includes(wordOf(type)) && { choices: usual.choices, choicesByUrl: usual.choicesByUrl }) };
};

/** All places of a form, in its order. */
function placesIn(json: unknown): string[] {
  const found: string[] = [];
  const walk = (value: unknown, at: string, deep: number) => {
    found.push(at);
    if (deep > 60) return;
    if (Array.isArray(value)) value.forEach((one, index) => walk(one, `${at}[${index}]`, deep + 1));
    else if (isObject(value)) for (const [name, one] of Object.entries(value)) walk(one, at ? `${at}.${name}` : name, deep + 1);
  };
  walk(json, '', 0);
  return found;
}

/** Whatever is left that our form would refuse, such as a condition in a circle, is taken out and named. */
function repair(form: FormDefinition, placeOf: Map<object, string>, miss: (lost: SurveyProblem['lost'], at: string, message: string) => void) {
  for (;;) {
    const [problem] = findProblems(form);
    if (!problem) return;
    const parts = problem.at.split(/[.[\]]+/).filter(Boolean);
    let inside: Loose = form;
    let holder: { list: unknown[]; field: Loose; rule?: string } | undefined;
    for (let index = 0; index < parts.length; index += 2) {
      const list = inside?.[parts[index]];
      if (!['pages', 'fields'].includes(parts[index]) || !Array.isArray(list)) break;
      inside = list[Number(parts[index + 1])];
      holder = { list, field: inside, rule: parts[index + 2] };
    }
    if (!holder) throw new FormError([problem]);
    const { list, field, rule } = holder;
    const at = placeOf.get(field) ?? '';
    const name = rule && ['showIf', 'required', 'readOnly', 'checks', 'default', 'min', 'max', 'ratio', 'step', 'maxSize', 'minLength', 'maxLength'].includes(rule) ? rule : !rule && field.showIf ? 'showIf' : undefined;
    if (name && own(field, name)) {
      delete field[name];
      miss('rule', at, `"${name}" is left out: ${problem.message}.`);
    } else {
      list.splice(list.indexOf(field), 1);
      miss('question', at, `"${field.name}" is not in the form: ${problem.message}.`);
    }
  }
}

const isNumeric = ({ type }: Field) => ['number', 'rating', 'slider', 'result'].includes(type);

function toTheirs(steps: Step[], answers: Answers): Json {
  const made: Json = {};
  if (!isObject(answers)) return made;
  for (const { name, path, field, inner } of steps) {
    if (!own(answers, name)) continue;
    const value = answers[name] as unknown;
    let at = made;
    for (const part of path.slice(0, -1)) {
      if (!own(at, part) || !isObject(at[part])) put(at, part, {});
      at = at[part] as Json;
    }
    put(at, path[path.length - 1], inner && Array.isArray(value) ? value.map((row) => toTheirs(inner, row as Answers))
      : (field.type === 'photo' || field.type === 'file') && Array.isArray(value) ? value.map((file) => (isObject(file) ? { name: file.name, ...(file.type !== undefined && { type: file.type }), content: file.uri } : file))
      : value);
  }
  return made;
}

function toOurs(steps: Step[], data: unknown): Answers {
  const made: Answers = {};
  if (!isObject(data)) return made;
  for (const { name, path, field, inner } of steps) {
    const found = path.reduce<unknown>((at, part) => (isObject(at) && own(at, part) ? at[part] : undefined), data);
    if (found === undefined || found === null || field.type === 'result') continue;
    const options = field.type === 'choice' || field.type === 'choices' ? field.options : undefined;
    const like = (value: unknown) => (options ? (options as Option[]).find((option) => low(option.value) === low(value))?.value ?? value : value);
    const value = inner ? (Array.isArray(found) ? found.map((row) => toOurs(inner, row)) : undefined)
      : field.type === 'photo' || field.type === 'file' ? (Array.isArray(found) ? found : [found]).flatMap((file) => (isObject(file) && isValue(file.content) ? [{ uri: String(file.content), name: isValue(file.name) ? String(file.name) : 'file', ...(isValue(file.type) && { type: String(file.type) }) }] : []))
      : isNumeric(field) ? numberOf(found) : field.type === 'yesno' ? (typeof found === 'string' ? low(found) === 'true' : found)
      : field.type === 'text' ? (isValue(found) ? String(found) : undefined) : field.type === 'date' ? wordOf(found).slice(0, 10) : field.type === 'time' ? wordOf(found).slice(0, 5)
      : field.type === 'signature' && typeof found === 'string' ? undefined
      : Array.isArray(found) ? found.map(like) : like(found);
    if (value !== undefined) put(made as Json, name, value as Answer);
  }
  return made;
}
