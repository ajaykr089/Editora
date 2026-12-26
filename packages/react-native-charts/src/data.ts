import type { DateKind } from './scale';
import type { ChartPoint, ChartSeries, ChartTone, SeriesType } from './types';

export interface Slot {
  key: string;
  label: string;
  x?: number;
  isDate: boolean;
  /** The label comes from the position and was not given. */
  isAuto: boolean;
}

export interface SeriesModel extends Omit<ChartSeries, 'data' | 'type'> {
  key: string;
  type: SeriesType;
  /** Position among all series, also hidden ones: a color stays with its series. */
  order: number;
  values: (number | null)[];
  tones: (ChartTone | undefined)[];
}

export interface Model {
  slots: Slot[];
  series: SeriesModel[];
  /** Every point says where it stands. */
  isScaled: boolean;
}

export interface Names {
  date: (date: Date, kind: DateKind) => string;
  number: (value: number) => string;
}

const isPoint = (point: ChartPoint | number | null): point is ChartPoint => typeof point === 'object' && point !== null;

/**
 * Puts the points of all series into shared places. The same label (or `x`) is the same place; a label that a
 * series has twice, as the days M T W T F, is two.
 */
export function createModel(all: readonly ChartSeries[], type: SeriesType, names: Names): Model {
  const slots = new Map<string, Slot>();
  const order: string[] = [];
  const found = all.map((series) => {
    const seen = new Map<string, number>();
    const points = new Map<string, { value: number | null; tone?: ChartTone }>();
    let previous = -1;
    series.data.forEach((raw, index) => {
      const point: ChartPoint = isPoint(raw) ? raw : { value: raw };
      const isDate = point.x instanceof Date;
      const x = point.x == null ? undefined : Number(point.x);
      const hasX = x !== undefined && Number.isFinite(x);
      const label = point.label?.trim();
      const name = hasX ? `x${x}` : `l${label || index + 1}`;
      const times = seen.get(name) ?? 0;
      seen.set(name, times + 1);
      const key = times ? `${name}#${times}` : name;
      if (!slots.has(key)) {
        slots.set(key, { key, label: label || (hasX ? (isDate ? '' : names.number(x)) : String(index + 1)), x: hasX ? x : undefined, isDate, isAuto: !label });
        // After the point before it, not at the end: a series may know a month that another one misses.
        order.splice(previous < 0 ? (index ? order.length : 0) : previous + 1, 0, key);
        previous = previous < 0 ? (index ? order.length - 1 : 0) : previous + 1;
      } else previous = order.indexOf(key, previous + 1) < 0 ? order.indexOf(key) : order.indexOf(key, previous + 1);
      const value = point.value == null ? null : Number(point.value);
      points.set(key, { value: value !== null && Number.isFinite(value) ? value : null, tone: point.tone });
    });
    return points;
  });
  let places = order.map((key) => slots.get(key)!);
  const isScaled = places.length > 0 && places.every((slot) => slot.x !== undefined);
  if (isScaled) places = [...places].sort((a, b) => a.x! - b.x!);
  nameDates(places, names);
  const times = new Map<string, number>();
  return {
    slots: places,
    isScaled,
    series: all.map(({ data: _data, type: own, ...series }, index) => {
      const time = times.get(series.name) ?? 0;
      times.set(series.name, time + 1);
      return {
        ...series,
        key: time ? `${series.name}#${time}` : series.name,
        type: own ?? type,
        order: index,
        values: places.map(({ key }) => found[index].get(key)?.value ?? null),
        tones: places.map(({ key }) => found[index].get(key)?.tone),
      };
    }),
  };
}

const HOUR = 3600e3;
/** How dates are named on the axis, of which `part` can be seen at once. */
export function dateAxis(slots: readonly Slot[], part = 1): DateKind {
  const { span, isShort } = spanOf(slots);
  const days = (span * part) / (24 * HOUR);
  return isShort ? 'time' : days > 8 * 366 ? 'year' : days > 300 ? 'month' : 'day';
}
function spanOf(slots: readonly Slot[]) {
  const dates = slots.filter(({ isDate }) => isDate).map(({ x }) => x!);
  const [first, last] = [dates.reduce((a, b) => Math.min(a, b), Infinity), dates.reduce((a, b) => Math.max(a, b), -Infinity)];
  const span = last - first;
  return { span, isShort: span < 48 * HOUR && dates.some((date) => (date - first) % (24 * HOUR)), isOneYear: dates.length > 0 && new Date(first).getFullYear() === new Date(last).getFullYear() };
}
function nameDates(slots: Slot[], names: Names) {
  const { isShort, isOneYear } = spanOf(slots);
  for (const slot of slots) {
    if (slot.isDate && slot.isAuto) {
      const date = new Date(slot.x!);
      // Written when it is read: most of a thousand dates are never shown.
      let text: string | undefined;
      Object.defineProperty(slot, 'label', { enumerable: true, get: () => (text ??= `${names.date(date, isOneYear ? 'day' : 'full')}${isShort ? `, ${names.date(date, 'time')}` : ''}`) });
    }
  }
}

export interface Stack {
  low: number;
  high: number;
  /** Nothing lies on it, so its end is round. */
  isEnd: boolean;
}

/** Where each value begins and ends when values are put on each other: positive ones up, negative ones down. */
export function stackValues(series: readonly { values: readonly (number | null)[] }[], count: number): (Stack | null)[][] {
  const stacks: (Stack | null)[][] = series.map(() => []);
  for (let index = 0; index < count; index += 1) {
    let up = 0;
    let down = 0;
    let top: Stack | null = null;
    let bottom: Stack | null = null;
    series.forEach(({ values }, which) => {
      const value = values[index];
      if (value === null) {
        stacks[which].push(null);
        return;
      }
      const from = value < 0 ? down : up;
      const stack = { low: from, high: from + value, isEnd: false };
      if (value < 0) {
        down += value;
        bottom = stack;
      } else {
        up += value;
        if (value > 0 || !top) top = stack;
      }
      stacks[which].push(stack);
    });
    for (const end of [top, bottom] as (Stack | null)[]) if (end) end.isEnd = true;
  }
  return stacks;
}

export interface Slice {
  index: number;
  label: string;
  value: number;
  share: number;
  tone?: ChartTone;
  /** Small parts put together. */
  isOther: boolean;
}

/** The parts of a pie: what is not above 0 has no part, and what is over `most` goes together. */
export function createSlices(model: Model, most: number, other: string): { slices: Slice[]; total: number } {
  const [first] = model.series;
  const all = model.slots.map((slot, index) => ({ index, label: slot.label, value: Math.max(0, first?.values[index] ?? 0), tone: first?.tones[index], isOther: false }));
  const total = all.reduce((sum, { value }) => sum + value, 0);
  let parts = all;
  if (all.length > most) {
    const big = new Set([...all].sort((a, b) => b.value - a.value).slice(0, Math.max(1, most - 1)));
    const rest = all.filter((part) => !big.has(part));
    parts = [...all.filter((part) => big.has(part)), { index: all.length, label: other, value: rest.reduce((sum, { value }) => sum + value, 0), tone: undefined, isOther: true }];
  }
  return { total, slices: parts.map((part) => ({ ...part, share: total > 0 ? part.value / total : 0 })) };
}
