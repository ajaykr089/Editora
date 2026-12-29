// The expressions of SurveyJS, such as `{age} >= 18 and {city} notempty`, turned into conditions and calculations of ours.
// Nothing of them is ever run.
import type { Calculation, Condition, Field } from './types';

export type Tree =
  | { is: 'field'; name: string }
  | { is: 'value'; value: string | number | boolean }
  | { is: 'list'; items: Tree[] }
  | { is: 'call'; name: string; parts: Tree[] }
  | { is: 'does'; what: string; parts: Tree[] };

/** Says why something cannot be taken over. */
export class Cannot extends Error {}

const TOKEN = /\s*(?:(\{[^{}]*\})|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")|(\d+(?:\.\d+)?)(?![\w.])|([A-Za-z_][\w-]*)|(&&|\|\||==|!=|<>|<=|>=|\*=|[=<>!+\-*/%^()[\],]))/y;
const LONGEST = 10000;
const DEEP = 20;

const SAME: Record<string, string> = {
  or: 'or', '||': 'or', and: 'and', '&&': 'and', '=': '=', '==': '=', equal: '=', '!=': '!=', '<>': '!=', notequal: '!=',
  '<': '<', less: '<', '<=': '<=', lessorequal: '<=', '>': '>', greater: '>', '>=': '>=', greaterorequal: '>=',
  contains: 'contains', contain: 'contains', '*=': 'contains', notcontains: 'notcontains', notcontain: 'notcontains',
  anyof: 'anyof', allof: 'allof', noneof: 'noneof', '+': '+', '-': '-', '*': '*', '/': '/', '%': '%', '^': '^',
};
const LEVELS = [['or'], ['and'], ['=', '!=', '<', '<=', '>', '>=', 'contains', 'notcontains', 'anyof', 'allof', 'noneof'], ['+', '-'], ['*', '/', '%'], ['^']];

export function parse(text: string): Tree {
  if (text.length > LONGEST) throw new Cannot('is too long');
  const tokens: Array<{ kind: 'name' | 'text' | 'number' | 'word' | 'sign'; text: string }> = [];
  TOKEN.lastIndex = 0;
  const end = text.trimEnd().length;
  while (TOKEN.lastIndex < end) {
    const from = TOKEN.lastIndex;
    const found = TOKEN.exec(text);
    if (!found) throw new Cannot(`cannot be read at "${text.slice(from, from + 20).trim()}"`);
    const kind = (['name', 'text', 'number', 'word', 'sign'] as const)[found.slice(1).findIndex((part) => part !== undefined)];
    tokens.push({ kind, text: found[0].trim() });
  }
  let at = 0;
  let deep = 0;
  const next = () => tokens[at];
  const isSign = (sign: string) => next()?.kind === 'sign' && next().text === sign;
  const need = (sign: string) => { if (!isSign(sign)) throw new Cannot(`cannot be read: "${sign}" is missing`); at++; };
  const word = () => (next()?.kind === 'word' || next()?.kind === 'sign' ? next().text.toLowerCase() : '');
  const rest = (close: string) => {
    const parts: Tree[] = [];
    while (!isSign(close)) { if (parts.length) need(','); parts.push(level(0)); }
    at++;
    return parts;
  };
  const single = (): Tree => {
    const token = next();
    if (!token) throw new Cannot('ends too early');
    at++;
    if (token.kind === 'name') return { is: 'field', name: token.text.slice(1, -1).trim() };
    if (token.kind === 'text') return { is: 'value', value: token.text.slice(1, -1).replace(/\\(.)/g, '$1') };
    if (token.kind === 'number') return { is: 'value', value: Number(token.text) };
    if (token.text === '(') { const inside = level(0); need(')'); return inside; }
    if (token.text === '[') return { is: 'list', items: rest(']') };
    if (token.text === '!' || token.text.toLowerCase() === 'negate') return { is: 'does', what: '!', parts: [filled()] };
    if (token.text === '-' && next()?.kind === 'number') return { is: 'value', value: -Number(tokens[at++].text) };
    if (token.kind !== 'word') throw new Cannot(`cannot be read at "${token.text}"`);
    if (isSign('(')) { at++; return { is: 'call', name: token.text, parts: rest(')') }; }
    const low = token.text.toLowerCase();
    return { is: 'value', value: low === 'true' ? true : low === 'false' ? false : token.text };
  };
  /** With `empty` or `notempty` behind it. */
  const filled = (): Tree => {
    if (++deep > DEEP) throw new Cannot('is nested too deeply');
    let one = single();
    while (word() === 'empty' || word() === 'notempty') one = { is: 'does', what: tokens[at++].text.toLowerCase(), parts: [one] };
    deep--;
    return one;
  };
  const level = (index: number): Tree => {
    if (index === LEVELS.length) return filled();
    let left = level(index + 1);
    for (;;) {
      const what = Object.prototype.hasOwnProperty.call(SAME, word()) ? SAME[word()] : '';
      if (!LEVELS[index].includes(what)) return left;
      at++;
      const right = level(index + 1);
      // One long list in place of a deep tree: `a or b or c`.
      left = (what === 'or' || what === 'and') && left.is === 'does' && left.what === what ? { ...left, parts: [...left.parts, right] } : { is: 'does', what, parts: [left, right] };
    }
  };
  const tree = level(0);
  if (next()) throw new Cannot(`cannot be read at "${next().text}"`);
  return tree;
}

export interface Known { name: string; field: Field }
export interface Where {
  /** The field behind a name of theirs, or the calculation behind it. Throws a `Cannot`. */
  find(name: string): Known | Tree;
  /** The fields in the rows of a list. */
  inside(list: Field): Where;
  /** Something is nearly the same, but not quite. */
  note(message: string): void;
}

const ALWAYS: Condition = { all: [] };
export const NEVER: Condition = { any: [] };
const isNumber = ({ type }: Field) => ['number', 'rating', 'slider', 'result'].includes(type);
const optionsOf = (field: Field) => (field.type === 'choice' || field.type === 'choices' ? field.options?.map((option) => (typeof option === 'object' ? option.value : option)) : undefined);
const kindOf = (field: Field) => (isNumber(field) ? 'number' : field.type);
const low = (value: unknown) => String(value).trim().toLowerCase();

const known = (tree: Tree, where: Where): Known | undefined => {
  if (tree.is !== 'field') return undefined;
  const found = where.find(tree.name);
  return 'is' in found ? undefined : found;
};
/** A calculated value stands for its expression. */
const open = (tree: Tree, where: Where, deep = 0): Tree => {
  if (tree.is !== 'field') return tree;
  const found = where.find(tree.name);
  if (!('is' in found)) return tree;
  if (deep > DEEP) throw new Cannot('depends on itself');
  return open(found, where, deep + 1);
};

const CASE = 'Upper and lower case matter here when texts are compared.';

/** The value as the field would have it. They compare `'5'` and `5` as the same, and `YES` and `yes`. `undefined`: no answer is ever like that. */
function like(field: Field, value: string | number | boolean, where: Where): string | number | boolean | undefined {
  if (isNumber(field)) return low(value) !== '' && Number.isFinite(Number(value)) && typeof value !== 'boolean' ? Number(value) : undefined;
  if (field.type === 'yesno') return low(value) === 'true' ? true : low(value) === 'false' ? false : undefined;
  if (field.type === 'choice' || field.type === 'choices') {
    const options = optionsOf(field);
    return options ? options.find((option) => low(option) === low(value)) : typeof value === 'boolean' ? String(value) : value;
  }
  if (field.type === 'text') {
    if (/\p{L}/u.test(String(value))) where.note(CASE);
    return String(value);
  }
  if (field.type === 'date' || field.type === 'time') return String(value);
  throw new Cannot(`compares the answer of "${field.name}", which is a ${field.type}`);
}

const FLIP: Record<string, string> = { '<': '>', '<=': '>=', '>': '<', '>=': '<=', '=': '=', '!=': '!=' };
const TEST = { '<': 'under', '<=': 'atMost', '>': 'over', '>=': 'atLeast' } as Record<string, 'under' | 'atMost' | 'over' | 'atLeast'>;

export function toCondition(given: Tree, where: Where): Condition {
  const tree = open(given, where);
  if (tree.is === 'value') return tree.value ? ALWAYS : NEVER;
  if (tree.is === 'field') {
    const { name, field } = known(tree, where)!;
    if (field.type !== 'yesno') throw new Cannot(`uses "${field.name}" as if it were yes or no`);
    return { [name]: true };
  }
  if (tree.is === 'call') throw new Cannot(`uses "${tree.name}()"`);
  if (tree.is === 'list') throw new Cannot('is a list');
  const { what } = tree;
  if (what === 'and') return { all: tree.parts.map((part) => toCondition(part, where)) };
  if (what === 'or') return { any: tree.parts.map((part) => toCondition(part, where)) };
  if (what === '!') return { not: toCondition(tree.parts[0], where) };
  if (what === '!=') return { not: toCondition({ ...tree, what: '=' }, where) };
  if (what === 'notcontains') return { not: toCondition({ ...tree, what: 'contains' }, where) };
  if (what === 'noneof') return { not: toCondition({ ...tree, what: 'anyof' }, where) };
  let [left, right] = tree.parts.map((part) => open(part, where));
  if (what === 'empty' || what === 'notempty') {
    const mine = known(left, where);
    if (!mine) throw new Cannot('asks whether a calculation is empty');
    return { [mine.name]: { answered: what === 'notempty' } };
  }
  let sign = what;
  if (left.is !== 'field' && right.is === 'field' && FLIP[what]) [left, right, sign] = [right, left, FLIP[what]];
  const mine = known(left, where);
  if (left.is === 'call' && !/^(sum|min|max|avg|round|iif|(sum|avg|count)inarray)$/i.test(left.name)) throw new Cannot(`uses "${left.name}()"`);
  if (!mine) throw new Cannot('compares the result of a calculation. Put the calculation into an expression question and compare that');
  const { name, field } = mine;
  if (field.type === 'list') throw new Cannot(`compares the list "${field.name}"`);

  if (right.is === 'field') {
    const other = known(right, where)!;
    if (kindOf(other.field) !== kindOf(field) || field.type === 'choices' || !['number', 'yesno', 'date', 'time', 'choice', 'text'].includes(kindOf(field))) throw new Cannot('compares two fields that are not of the same kind');
    // Two fields without an answer are the same for them.
    const neither: Condition = { all: [{ [name]: { answered: false } }, { [other.name]: { answered: false } }] };
    if (sign === '=') { if (field.type === 'text') where.note(CASE); return { any: [{ [name]: { field: other.name } }, neither] }; }
    if (!TEST[sign] || !['number', 'date', 'time'].includes(kindOf(field))) throw new Cannot(`uses "${sign}" between two fields`);
    const test: Condition = { [name]: { [TEST[sign]]: { field: other.name } } };
    return sign === '<=' || sign === '>=' ? { any: [test, neither] } : test;
  }
  const items = right.is === 'list' ? right.items : [right];
  const values = items.map((item) => {
    if (item.is !== 'value') throw new Cannot('compares with the result of a calculation');
    return item.value;
  });
  const several = field.type === 'choices';
  const fitting = () => values.map((value) => like(field, value, where)).filter((value): value is string | number | boolean => value !== undefined);

  if (sign === 'anyof') return several ? { any: fitting().map((value) => ({ [name]: { includes: value as string } })) } : { [name]: { oneOf: fitting() } };
  if (sign === 'allof' || (sign === 'contains' && several)) {
    if (!several) throw new Cannot('uses "allof" for a single answer');
    const wanted = fitting();
    return wanted.length < values.length ? NEVER : { all: wanted.map((value) => ({ [name]: { includes: value as string } })) };
  }
  if (right.is === 'list') {
    const options = optionsOf(field);
    if (sign !== '=' || !several || !options) throw new Cannot(`uses "${sign}" with a list`);
    const wanted = fitting();
    // No answer has the same option twice.
    return new Set(wanted).size < values.length ? NEVER : { all: options.map((option) => (wanted.includes(option) ? { [name]: { includes: option } } : { not: { [name]: { includes: option } } })) };
  }
  if (sign === 'contains') {
    if (field.type === 'text') { where.note(CASE); return { [name]: { includes: String(values[0]) } }; }
    const options = optionsOf(field);
    if (!options) throw new Cannot(`uses "contains" for the ${field.type} "${field.name}"`);
    return { [name]: { oneOf: options.filter((option) => low(option).includes(low(values[0]))) } };
  }
  if (sign === '=') {
    const [value] = fitting();
    return several || value === undefined ? NEVER : { [name]: value };
  }
  if (!TEST[sign]) throw new Cannot(`uses "${sign}"`);
  const numbers = field.type === 'choice' && optionsOf(field)?.every((option) => typeof option === 'number');
  // The limit does not have to be one of the options.
  const value = numbers ? like({ type: 'number', name: field.name }, values[0], where) : fitting()[0];
  const sizes = numbers || kindOf(field) === 'number' || field.type === 'date' || field.type === 'time';
  if (!sizes || value === undefined) throw new Cannot(`uses "${sign}" for something that is not a number or a date`);
  return { [name]: { [TEST[sign]]: value } } as Condition;
}

/** For them no answer is 0 in a calculation, for us it is none. */
const orZero = (sum: Calculation): Calculation => (typeof sum === 'number' || (typeof sum === 'object' && 'add' in sum && sum.add[0] === 0) ? sum : { add: [0, sum] });

export function toCalculation(given: Tree, where: Where): Calculation {
  const tree = open(given, where);
  if (tree.is === 'value') {
    if (typeof tree.value !== 'number') throw new Cannot('gives a text. Only numbers can be calculated');
    return tree.value;
  }
  if (tree.is === 'list') throw new Cannot('gives a list');
  if (tree.is === 'field') {
    const { name, field } = known(tree, where)!;
    if (!isNumber(field) && !(field.type === 'choice' && optionsOf(field)?.every((option) => typeof option === 'number'))) throw new Cannot(`calculates with "${field.name}", which is not a number`);
    return name;
  }
  const sum = (part: Tree) => orZero(toCalculation(part, where));
  if (tree.is === 'does') {
    const [left, right] = tree.parts;
    if (tree.what === '+') {
      const parts = [left, right].map((part) => toCalculation(part, where)).flatMap((part) => (typeof part === 'object' && 'add' in part && part.add[0] === 0 ? part.add.slice(1) : [part]));
      return { add: [0, ...parts] };
    }
    if (tree.what === '-') return { subtract: [sum(left), sum(right)] };
    if (tree.what === '*') return { multiply: [sum(left), sum(right)] };
    if (tree.what === '/') return { divide: [sum(left), sum(right)] };
    throw new Cannot(tree.what === '%' || tree.what === '^' ? `uses "${tree.what}"` : 'gives yes or no. Only numbers can be calculated');
  }
  const name = tree.name.toLowerCase();
  const { parts } = tree;
  if (parts.length) {
    if (name === 'sum') return { add: [0, ...parts.map((part) => toCalculation(part, where))] };
    if (name === 'min') return { least: parts.map((part) => toCalculation(part, where)) };
    if (name === 'max') return { most: parts.map((part) => toCalculation(part, where)) };
    if (name === 'avg') {
      const names = parts.map((part) => toCalculation(part, where));
      if (!names.every((one): one is string => typeof one === 'string')) throw new Cannot('takes the average of more than fields');
      const answered = names.map((one): Condition => ({ [one]: { answered: true } }));
      return { when: { any: answered }, then: { divide: [{ add: [0, ...names] }, { add: answered.map((when) => ({ when, then: 1, else: 0 })) }] }, else: 0 };
    }
    if (name === 'round' && parts.length < 3) {
      const [, to] = parts;
      if (to && (to.is !== 'value' || !Number.isInteger(to.value) || (to.value as number) < 0 || (to.value as number) > 10)) throw new Cannot('rounds in a way that is not known here');
      return { round: toCalculation(parts[0], where), ...(to && { to: (to as { value: number }).value }) };
    }
    if (name === 'iif' && parts.length === 3) return { when: toCondition(parts[0], where), then: toCalculation(parts[1], where), else: toCalculation(parts[2], where) };
    const list = /^(sum|avg|count)inarray$/.exec(name)?.[1];
    if (list && parts.length === 2) {
      const rows = known(open(parts[0], where), where);
      const column = parts[1];
      if (rows?.field.type !== 'list' || column.is !== 'value') throw new Cannot(`uses "${tree.name}()" for something that is not a list`);
      const inside = where.inside(rows.field);
      if (list === 'count') return { count: rows.name, where: { [known({ is: 'field', name: `panel.${String(column.value)}` }, inside)!.name]: { answered: true } } };
      const of = toCalculation({ is: 'field', name: `panel.${String(column.value)}` }, inside);
      return { add: [0, list === 'sum' ? { sum: rows.name, of } : { average: rows.name, of }] };
    }
  }
  throw new Cannot(`uses "${tree.name}()"`);
}
