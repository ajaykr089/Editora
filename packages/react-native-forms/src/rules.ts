import type { Calculation, Condition, Operand, Test } from './types';

/** Answers as conditions and calculations see them. A hidden field has none. */
export interface Scope {
  read(name: string): unknown;
  rows(name: string): Scope[];
  /** What people call a field. */
  nameOf?(name: string): string;
}

export const own = (thing: object, key: string) => Object.prototype.hasOwnProperty.call(thing, key);
export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const isAnswered = (value: unknown): boolean =>
  typeof value === 'string' ? value.trim() !== '' : Array.isArray(value) ? value.length > 0 : value !== undefined && value !== null;

const order = (a: unknown, b: unknown) =>
  typeof a === typeof b && (typeof a === 'number' || typeof a === 'string') ? (a < (b as typeof a) ? -1 : a > (b as typeof a) ? 1 : 0) : NaN;

function holdsTest(value: unknown, test: Test, scope: Scope): boolean {
  const other = (operand: Operand | undefined) => (isObject(operand) ? scope.read(operand.field as string) : operand);
  const known = isAnswered(value);
  for (const name of Object.keys(test) as Array<keyof Test>) {
    const wanted = test[name];
    let holds = false;
    if (name === 'answered') holds = known === wanted;
    else if (name === 'not') holds = !known || value !== other(wanted as Operand);
    else if (!known) return false;
    else if (name === 'is') holds = value === other(wanted as Operand);
    else if (name === 'oneOf') holds = (wanted as unknown[]).includes(value);
    else if (name === 'includes') holds = Array.isArray(value) ? value.includes(wanted) : typeof value === 'string' && value.includes(String(wanted));
    else {
      const place = order(value, other(wanted as Operand));
      holds = name === 'over' ? place > 0 : name === 'under' ? place < 0 : name === 'atLeast' ? place >= 0 : name === 'atMost' && place <= 0;
    }
    if (!holds) return false;
  }
  return true;
}

export function holds(condition: Condition, scope: Scope): boolean {
  for (const [name, wanted] of Object.entries(condition)) {
    if (wanted === undefined) continue;
    const yes =
      name === 'all' ? (wanted as Condition[]).every((one) => holds(one, scope))
      : name === 'any' ? (wanted as Condition[]).some((one) => holds(one, scope))
      : name === 'not' ? !holds(wanted as Condition, scope)
      : holdsTest(scope.read(name), isObject(wanted) && !own(wanted, 'field') ? (wanted as Test) : { is: wanted as Operand }, scope);
    if (!yes) return false;
  }
  return true;
}

/** 0.1 + 0.2 is 0.3 for people. */
const clean = (value: number | undefined) => (value === undefined || !Number.isFinite(value) ? undefined : Number(value.toPrecision(15)));

/**
 * No answer yet is not zero: a product or a difference with a part missing has no result.
 * Sums, averages, the least and the most take what is there.
 */
export function calculate(sum: Calculation, scope: Scope): number | undefined {
  if (typeof sum === 'number') return sum;
  if (typeof sum === 'string') {
    const value = scope.read(sum);
    return typeof value === 'number' ? value : undefined;
  }
  const each = (parts: Calculation[]) => parts.map((part) => calculate(part, scope));
  const known = (values: Array<number | undefined>) => values.filter((value): value is number => value !== undefined);
  const all = (values: Array<number | undefined>, join: (a: number, b: number) => number) =>
    values.length && values.every((value) => value !== undefined) ? clean((values as number[]).reduce(join)) : undefined;
  const some = (values: Array<number | undefined>, join: (a: number, b: number) => number) => {
    const there = known(values);
    return there.length ? clean(there.reduce(join)) : undefined;
  };
  const rows = (name: string, where?: Condition) => scope.rows(name).filter((row) => !where || holds(where, row));
  if ('add' in sum) return some(each(sum.add), (a, b) => a + b);
  if ('subtract' in sum) return all(each(sum.subtract), (a, b) => a - b);
  if ('multiply' in sum) return all(each(sum.multiply), (a, b) => a * b);
  if ('divide' in sum) return all(each(sum.divide), (a, b) => a / b);
  if ('least' in sum) return some(each(sum.least), (a, b) => Math.min(a, b));
  if ('most' in sum) return some(each(sum.most), (a, b) => Math.max(a, b));
  if ('count' in sum) return rows(sum.count, sum.where).length;
  if ('sum' in sum) return some(rows(sum.sum, sum.where).map((row) => calculate(sum.of, row)), (a, b) => a + b);
  if ('average' in sum) {
    const values = known(rows(sum.average, sum.where).map((row) => calculate(sum.of, row)));
    return values.length ? clean(values.reduce((a, b) => a + b) / values.length) : undefined;
  }
  if ('round' in sum) {
    const value = calculate(sum.round, scope);
    if (value === undefined) return undefined;
    const by = 10 ** (sum.to ?? 0);
    return clean((Math.sign(value) * Math.round(Number((Math.abs(value) * by).toPrecision(15)))) / by + 0);
  }
  return holds(sum.when, scope) ? calculate(sum.then, scope) : sum.else === undefined ? undefined : calculate(sum.else, scope);
}
