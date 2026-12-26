import { I18nManager } from 'react-native';

export interface Domain {
  min: number;
  max: number;
  ticks: number[];
}

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
/** Removes what binary fractions add: 0.1 + 0.2 is 0.3 again. */
const tidy = (value: number) => Number(value.toPrecision(12)) || 0;

/** The smallest round step (1, 2, 2.5 or 5 times a power of ten) that is not below `raw`. */
export function niceStep(raw: number): number {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const factor = [1, 2, 2.5, 5, 10].find((one) => one * power >= raw * (1 - 1e-9)) ?? 10;
  return factor * power || 1;
}

/** Round values from one below `min` to one above `max`. */
function snapped(min: number, max: number, count: number): number[] {
  const step = niceStep((max - min) / count);
  const first = Math.floor(min / step + 1e-9);
  const last = Math.max(first + 1, Math.ceil(max / step - 1e-9));
  return Array.from({ length: last - first + 1 }, (_unused, index) => tidy((first + index) * step));
}

/** The value axis: `low` to `high` widened to round steps, or exactly from `fixed.min` to `fixed.max`. */
export function valueDomain(low: number, high: number, { zero, count, fixed = {} }: { zero: boolean; count: number; fixed?: { min?: number; max?: number } }): Domain {
  let min = low;
  let max = high;
  if (!(min <= max)) [min, max] = [0, 1];
  if (zero) [min, max] = [Math.min(0, min), Math.max(0, max)];
  if (fixed.min != null) min = fixed.min;
  if (fixed.max != null) max = fixed.max;
  if (!(max > min)) {
    // One value, or limits that leave no room: some room, on the side that is not fixed.
    const room = Math.abs(min) * 0.2 || 1;
    if (fixed.min == null && (fixed.max != null || min !== 0)) min = min >= 0 && fixed.max == null ? Math.max(0, min - room) : Math.min(min, max) - room;
    if (fixed.max == null || max <= min) max = Math.max(min, max) + room;
  }
  const round = snapped(min, max, count);
  const from = fixed.min ?? round[0];
  // Ends that leave nothing between them are not ends.
  const to = fixed.max != null && fixed.max > from ? fixed.max : Math.max(max, round[round.length - 1]);
  if (fixed.min == null && fixed.max == null) return { min: from, max: to, ticks: round };
  // The ticks are drawn at equal distances, so limits that are not round get equal parts.
  const step = round[1] - round[0];
  const parts = (to - from) / step;
  const even = Math.abs(parts - Math.round(parts)) < 1e-6 ? Math.round(parts) : count;
  return { min: from, max: to, ticks: Array.from({ length: even + 1 }, (_unused, index) => tidy(from + ((to - from) * index) / even)) };
}

export interface Reach {
  low: number;
  high: number;
  zero: boolean;
  count: number;
  fixed: { min?: number; max?: number };
}
const isFixed = ({ fixed }: Reach) => fixed.min != null || fixed.max != null;
const nextStep = (step: number) => niceStep(step * 1.01);

/** So many equal, round steps that hold all from `low` to `high`. */
function inSteps(low: number, high: number, parts: number): Domain {
  let step = niceStep((high - low) / parts);
  while ((Math.floor(low / step + 1e-9) + parts) * step < high - step * 1e-9) step = nextStep(step);
  const first = Math.floor(low / step + 1e-9);
  const ticks = Array.from({ length: parts + 1 }, (_unused, index) => tidy((first + index) * step));
  return { min: ticks[0], max: ticks[parts], ticks };
}

/**
 * Two value axes on one grid: they have equally many ticks, so each line of it is a round value of both. And zero is at the
 * same height if both have one, or bars of one axis would start somewhere else than those of the other.
 */
export function pairDomains(a: Reach, b: Reach): [Domain, Domain] {
  const alone = [a, b].map(({ low, high, ...rest }) => valueDomain(low, high, rest));
  const [first, second] = alone;
  const parts = ({ ticks }: Domain) => ticks.length - 1;
  const cut = ({ min, max }: Domain, count: number): Domain => ({ min, max, ticks: Array.from({ length: count + 1 }, (_unused, index) => tidy(min + ((max - min) * index) / count)) });
  if (isFixed(a) && isFixed(b)) return [first, cut(second, parts(first))];
  if (isFixed(a)) return [first, inSteps(second.min, second.max, parts(first))];
  if (isFixed(b)) return [inSteps(first.min, first.max, parts(second)), second];
  const most = Math.max(parts(first), parts(second));
  const evened = alone.map((one) => (parts(one) === most ? one : inSteps(one.min, one.max, most))) as [Domain, Domain];
  const hasZero = evened.every(({ min, max }) => min <= 0 && max >= 0);
  if (!hasZero || evened[0].ticks.indexOf(0) === evened[1].ticks.indexOf(0)) return evened;
  const steps = alone.map(({ ticks }) => ticks[1] - ticks[0]);
  // The data, not the ticks: with other steps, these end somewhere else.
  const ends = [a, b].map(({ low, high }) => (low <= high ? [Math.min(0, low), Math.max(0, high)] : [0, 1]));
  const count = (side: 0 | 1) => Math.max(...ends.map((one, which) => Math.ceil(Math.abs(one[side]) / steps[which] - 1e-9)));
  while (count(0) + count(1) > 2 * a.count) steps.forEach((step, which) => (steps[which] = nextStep(step)));
  const [below, above] = [count(0), Math.max(count(1), count(0) ? 0 : 1)];
  return steps.map((step) => ({ min: tidy(-below * step), max: tidy(above * step), ticks: Array.from({ length: below + above + 1 }, (_unused, index) => tidy((index - below) * step)) })) as [Domain, Domain];
}

/** Round values inside `min` to `max`, for a number axis that starts and ends at the data. */
export function innerTicks(min: number, max: number, count: number): number[] {
  if (!(max > min)) return [min];
  return snapped(min, max, count).filter((tick) => tick >= min - (max - min) * 1e-9 && tick <= max + (max - min) * 1e-9);
}

let hasCompact: boolean | undefined;
/** Not every JavaScript engine for React Native knows `notation: 'compact'`; some ignore it without a word. */
const knowsCompact = () => (hasCompact ??= attempt(() => new Intl.NumberFormat('en', { notation: 'compact' }).format(12000) === '12K') ?? false);

function attempt<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch {
    return undefined;
  }
}

export type DateKind = 'time' | 'day' | 'full' | 'month' | 'year' | 'monthOnly' | 'weekday';
const DATES: Record<DateKind, Intl.DateTimeFormatOptions> = {
  time: { hour: 'numeric', minute: '2-digit' },
  day: { month: 'short', day: 'numeric' },
  full: { month: 'short', day: 'numeric', year: 'numeric' },
  month: { month: 'short', year: 'numeric' },
  year: { year: 'numeric' },
  monthOnly: { month: 'short' },
  weekday: { weekday: 'short' },
};

export interface Formatting {
  locale?: string;
  prefix?: string;
  suffix?: string;
}

/** In a text that runs from right to left, a minus or a currency sign must not move to the other end of its number. */
export const isolate = (text: string) => (I18nManager.isRTL ? `\u2068${text}\u2069` : text);

/** Numbers as people write them. The sign goes before the prefix: -$1,990. */
export function createFormat({ locale, prefix = '', suffix = '' }: Formatting) {
  const made = new Map<string, Intl.NumberFormat | undefined>();
  const number = (value: number, options: Intl.NumberFormatOptions, fallback: () => string) => {
    const key = `${options.notation}${options.maximumFractionDigits}`;
    // Making a formatter is slow, using one is not.
    if (!made.has(key)) made.set(key, attempt(() => new Intl.NumberFormat(locale, options)) ?? attempt(() => new Intl.NumberFormat(undefined, options)));
    return made.get(key)?.format(value) ?? fallback();
  };
  const plain = (value: number, digits: number) => number(value, { maximumFractionDigits: digits }, () => String(Number(value.toFixed(digits))));
  const dates = new Map<DateKind, Intl.DateTimeFormat | undefined>();
  const wrap = (value: number, text: string) => isolate(`${value < 0 ? '-' : ''}${prefix}${text}${suffix}`);
  const compact = (value: number) => {
    if (knowsCompact()) return number(value, { notation: 'compact', maximumFractionDigits: 1 }, () => plain(value, 1));
    const [size, unit] = value >= 1e12 ? [1e12, 'T'] : value >= 1e9 ? [1e9, 'B'] : value >= 1e6 ? [1e6, 'M'] : value >= 1e3 ? [1e3, 'K'] : [1, ''];
    return `${plain(value / size, 1)}${unit}`;
  };
  return {
    value: (value: number) => wrap(value, plain(Math.abs(value), Math.abs(value) >= 100 ? 0 : Math.abs(value) >= 1 || value === 0 ? 2 : Math.min(12, 2 - Math.floor(Math.log10(Math.abs(value)))))),
    /** For all ticks of one axis, in one style. */
    ticks: (ticks: readonly number[]) => {
      const most = Math.max(...ticks.map(Math.abs));
      const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : 1;
      // As many decimals as the step needs.
      let digits = 0;
      while (digits < 12 && Math.abs(step * 10 ** digits - Math.round(step * 10 ** digits)) > 1e-6 * step * 10 ** digits) digits += 1;
      return ticks.map((tick) => wrap(tick, most >= 10000 && step >= 100 ? compact(Math.abs(tick)) : plain(Math.abs(tick), digits)));
    },
    number: (value: number) => isolate((value < 0 ? '-' : '') + plain(Math.abs(value), 2)),
    percent: (share: number) => isolate(`${plain(share * 100, 1)}%`),
    /** `day` for the days of one year, `month` when an axis covers more. */
    date: (date: Date, kind: DateKind) => {
      if (!dates.has(kind)) dates.set(kind, attempt(() => new Intl.DateTimeFormat(locale, DATES[kind])) ?? attempt(() => new Intl.DateTimeFormat(undefined, DATES[kind])));
      return attempt(() => dates.get(kind)!.format(date)) ?? date.toDateString();
    },
  };
}
export type Format = ReturnType<typeof createFormat>;
