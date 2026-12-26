import type { DateKind } from './scale';
import type { Candle, CandlePoint, ChartPoint, ChartSeries, ChartTone, SeriesType } from './types';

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
  /** Of a candlestick chart. */
  candles?: (Candle | null)[];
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

type Raw = ChartPoint | CandlePoint | number | null;
const isPoint = (point: Raw): point is ChartPoint | CandlePoint => typeof point === 'object' && point !== null;
function candleOf(point: ChartPoint | CandlePoint): Candle | null {
  if (!('close' in point)) return null;
  const { open, high, low, close } = point;
  const all = [open, high, low, close].map(Number);
  if (point.close == null || !all.every(Number.isFinite)) return null;
  // Whatever the data says, a wick reaches as far as its candle.
  return { open: all[0], close: all[3], high: Math.max(...all), low: Math.min(...all) };
}

/**
 * Puts the points of all series into shared places. The same label (or `x`) is the same place; a label that a
 * series has twice, as the days M T W T F, is two.
 */
export function createModel(all: readonly ChartSeries[], type: SeriesType, names: Names): Model {
  const slots = new Map<string, Slot>();
  const order: string[] = [];
  const found = all.map((series) => {
    const seen = new Map<string, number>();
    const points = new Map<string, { value: number | null; tone?: ChartTone; candle: Candle | null }>();
    let previous = -1;
    series.data.forEach((raw, index) => {
      const point: ChartPoint | CandlePoint = isPoint(raw) ? raw : { value: raw };
      const candle = candleOf(point);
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
      const given = point.value ?? candle?.close;
      const value = given == null ? null : Number(given);
      points.set(key, { value: value !== null && Number.isFinite(value) ? value : null, tone: point.tone, candle });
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
      const candles = (own ?? type) === 'candlestick' ? places.map(({ key }) => found[index].get(key)?.candle ?? null) : undefined;
      const hasCandles = !!candles?.some(Boolean);
      return {
        ...series,
        key: time ? `${series.name}#${time}` : series.name,
        // Plain numbers have no candles, but a line.
        type: candles && !hasCandles ? 'line' : own ?? type,
        candles: hasCandles ? candles : undefined,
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

/** Each value as its part of all at its place, in percent. Of the same size, whatever the sum is. */
export function toPercent<T extends { values: readonly (number | null)[] }>(series: readonly T[], count: number): (T & { values: (number | null)[] })[] {
  const sums = Array.from({ length: count }, (_unused, index) => series.reduce((sum, { values }) => sum + Math.abs(values[index] ?? 0), 0));
  return series.map((one) => ({ ...one, values: one.values.map((value, index) => (value === null ? null : sums[index] > 0 ? (value / sums[index]) * 100 : 0)) }));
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
