import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Animated, I18nManager, Platform, ScrollView, View } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { dateAxis, stackValues, type Model, type SeriesModel } from './data';
import { useMotion, type Frame } from './motion';
import type { ChartLabels } from './labels';
import { Tooltip, Words, ZoomButtons } from './parts';
import { clamp, innerTicks, pairDomains, valueDomain, type Domain, type Format, type Reach } from './scale';
import { areaPath, barPath, linePath, thinOut, type Curve, type Point } from './shapes';
import { readable, Surface, type Pinch } from './surface';
import { toneColor, type ChartTheme, type TextSize } from './theme';
import type { ChartAxis, ReferenceBand, ReferenceLine } from './types';

export interface Colored extends SeriesModel {
  color: string;
}
export interface PlotProps {
  model: Omit<Model, 'series'> & { series: Colored[] };
  /** Changes with what is drawn, and only then. */
  id: string;
  theme: ChartTheme;
  size: TextSize;
  format: Format;
  height?: number;
  isAnimated: boolean;
  isInteractive: boolean;
  /** Place of the selected point, and the touched series of a scatter chart. */
  selected: { index: number; series?: string } | null;
  onSelect: (index: number, series: string | undefined, isTap: boolean) => void;
  onStep: (by: 1 | -1) => void;
  tooltip: ReactNode;
  label: string;
  value: string;
  testID?: string;
}
export interface CartesianProps extends PlotProps {
  isHorizontal: boolean;
  isStacked: boolean;
  curve: Curve;
  domain?: { min?: number; max?: number };
  lines: readonly ReferenceLine[];
  bands: readonly ReferenceBand[];
  formatLabel?: (label: string, x?: number | Date) => string;
  axis: 'both' | 'x' | 'y' | 'none';
  showValues: boolean;
  showPoints?: boolean;
  pointWidth: number;
  startAt: 'start' | 'end';
  tick: (value: number) => string;
  hasOwnTick: boolean;
  /** The second value axis, if there is one. */
  end?: { format: Format; tick: (value: number) => string; hasOwnTick: boolean; domain?: { min?: number; max?: number } };
  isZoomable: boolean;
  labels: ChartLabels;
}
const isOnEnd = ({ axis }: { axis?: ChartAxis }) => axis === 'end';
/** Each axis by itself: what is measured in two ways cannot be put on each other. */
const byAxis = <T extends { axis?: ChartAxis }>(group: T[]): T[][] => [group.filter((one) => !isOnEnd(one)), group.filter(isOnEnd)].filter((one) => one.length);

interface Zoom {
  by: number;
  /** Until the fingers are up the scroller stays where it was and as wide as it was. `offset` is what is shown meanwhile. */
  pinch: { offset: number; container: number } | null;
  goTo?: { x: number; y: number };
  isOdd?: boolean;
}

const isIOS = () => Platform.OS === 'ios';
const NO_INSET = { left: 0, right: 0 };
/** Zooms by nothing one can see. But a scroller that listens to two fingers keeps the page around it still. */
const PINCH = { minimumZoomScale: 1, maximumZoomScale: 1.0001, bouncesZoom: false };
type ScrollEvent = { nativeEvent: { contentOffset: { x: number } } };
const EDGE = 10;
const TILE = 480;
const THICKEST = 24;
const GAP = 2;
const HEAVY = 600;
const ABSOLUTE = { position: 'absolute' } as const;
const DOT = (x: number, y: number, r: number) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

interface Bounds {
  low: number;
  high: number;
  isEnd: boolean;
}

interface Shift {
  x: unknown;
  onScroll: unknown;
  heard: (x: number) => void;
  /** From now on the drawing stays where it is while the scroller moves away from `at`. */
  follow: (at: number) => void;
  /** The scroller is at `at`, and takes the drawing along again. */
  rest: (at: number) => void;
  from: number;
  /** What is left of it. The drawing itself is moved back as far. */
  resting: number;
  heldAt: number | null;
  backTo: number | null;
}
function createShift(): Shift {
  const [offset, from, on, rest] = [0, 0, 0, 0].map((value) => new Animated.Value(value));
  let isOn = false;
  const one: Shift = {
    x: Animated.add(rest, Animated.multiply(on, Animated.subtract(offset, from))),
    onScroll: Animated.event([{ nativeEvent: { contentOffset: { x: offset } } }], { useNativeDriver: true, listener: ({ nativeEvent }) => one.heard(nativeEvent.contentOffset.x) }),
    heard: () => undefined,
    follow: (at) => {
      if (isOn) return;
      isOn = true;
      one.from = at;
      offset.setValue(at);
      from.setValue(at);
      on.setValue(1);
    },
    rest: (at) => {
      if (!isOn) return;
      isOn = false;
      one.resting += at - one.from;
      on.setValue(0);
      rest.setValue(one.resting);
    },
    from: 0, resting: 0, heldAt: null, backTo: null,
  };
  return one;
}

export function Cartesian(props: CartesianProps) {
  const { model, id, theme, size, format, isHorizontal, isStacked, curve, lines, bands, formatLabel, axis, showValues, showPoints, pointWidth, startAt, selected, onSelect, onStep, isInteractive } = props;
  const { slots, series } = model;
  const count = slots.length;
  const [room, setRoom] = useState(0);
  const [scroll, setScroll] = useState(0);
  const scroller = useRef<ScrollView>(null);
  const scrolled = useRef(0);
  const anchored = useRef('');
  const contentWidth = useRef(0);
  const arriving = useRef<number | null>(null);
  const [isHeld, setHeld] = useState(false);
  const own = useRef<Shift | null>(null);
  if (!own.current) own.current = createShift();
  const shift = own.current;
  // On iOS a page around the chart stays still only while the scroller in it moves. So below a finger that selects, the
  // scroller goes along, and the phone itself moves the drawing back as far: `rest + on * (offset - from)`.
  const hold = (isOn: boolean) => {
    setHeld(isOn);
    if (!isIOS()) return;
    if (isOn) shift.follow((shift.heldAt = scrolled.current));
    else if (shift.heldAt !== null) {
      scroller.current?.scrollTo({ x: shift.heldAt, animated: false });
      scrolled.current = shift.backTo = shift.heldAt;
      shift.heldAt = null;
      setTimeout(() => shift.heldAt === null && shift.rest(shift.from), 120);
    }
  };
  shift.heard = (x: number) => {
    // Below a finger that selects, nothing moves for the eye.
    if (shift.heldAt !== null) return;
    // The scroller is still on its way back.
    if (shift.backTo !== null && Math.abs(shift.backTo - x) > 1) return;
    shift.backTo = null;
    // The plot has another width now, and the scroller goes to its place in a moment.
    if (arriving.current !== null) return;
    scrolled.current = x;
    setScroll((old) => (Math.abs(old - x) > 60 || selected ? x : old));
  };
  const [zoom, setZoom] = useState<Zoom>({ by: 1, pinch: null, goTo: undefined });
  const isZoomable = props.isZoomable && !isHorizontal;
  const isRTL = I18nManager.isRTL;

  const isScatter = series.length > 0 && series.every(({ type }) => type === 'scatter');
  const bars = useMemo(() => series.filter(({ type }) => isHorizontal || type === 'bar'), [series, isHorizontal]);
  const candles = useMemo(() => series.filter((one) => one.type === 'candlestick' && !bars.includes(one)), [series, bars]);
  const others = useMemo(() => series.filter((one) => !bars.includes(one) && !candles.includes(one)), [series, bars, candles]);
  /** Every place has the same width, and what stands there is in the middle of it. */
  const isBand = bars.length > 0 || candles.length > 0;
  const areas = useMemo(() => others.filter(({ type }) => type === 'area'), [others]);

  const band = Math.max(30, 26 * size.scale);
  const top = isHorizontal ? 0 : Math.max(EDGE, size.line / 2 + 1, showValues ? size.line + 4 : 0);
  const bottom = isHorizontal ? 6 : 8;
  const showsNames = axis === 'both' || axis === (isHorizontal ? 'y' : 'x');
  const showsTicks = axis === 'both' || axis === (isHorizontal ? 'x' : 'y');
  const under = (isHorizontal ? showsTicks : showsNames) ? size.line + 4 : 0;
  /** The second axis of horizontal bars is above them. */
  const head = isHorizontal && showsTicks && props.end ? size.line + 4 : 0;
  const height = (props.height ?? (isHorizontal ? count * band + bottom + under + head : 220)) - head;
  const inner = Math.max(1, height - top - bottom - under);

  // The value axis, for everything that is drawn on it.
  const { min: fixedMin, max: fixedMax } = props.domain ?? {};
  const isLow = inner < 90;
  const { min: endMin, max: endMax } = props.end?.domain ?? {};
  const hasEnd = !!props.end;
  // Everything is drawn on the first axis: values of the second one are turned into its values.
  const [domain, endDomain] = useMemo<[Domain, Domain | null]>(() => {
    const reach = (isMine: (one: { axis?: ChartAxis }) => boolean, fixed: Reach['fixed']): Reach | null => {
      if (![series, lines, bands].some((all) => all.some(isMine))) return null;
      let low = Infinity;
      let high = -Infinity;
      const add = (value: number) => {
        low = Math.min(low, value);
        high = Math.max(high, value);
      };
      const [ownBars, ownAreas] = [bars.filter(isMine), areas.filter(isMine)];
      const stacked = isStacked ? [ownBars, ownAreas] : [];
      stacked.forEach((group) => stackValues(group, count).forEach((all) => all.forEach((one) => one && add(one.high))));
      series.filter(isMine).forEach((one) => stacked.some((group) => group.includes(one)) || one.values.forEach((value) => value !== null && add(value)));
      candles.filter(isMine).forEach((one) => one.candles!.forEach((candle) => candle && (add(candle.low), add(candle.high))));
      lines.filter(isMine).forEach(({ value }) => add(value));
      bands.filter(isMine).forEach(({ from, to }) => [from, to].forEach((value) => value != null && Number.isFinite(value) && add(value)));
      // The size of a bar or an area is what one reads, so these start at zero. A line is read by its shape.
      return { low, high, zero: ownBars.length > 0 || ownAreas.length > 0, count: !isHorizontal && isLow ? 2 : 4, fixed };
    };
    const alone = ({ low, high, ...rest }: Reach) => valueDomain(low, high, rest);
    const fixed = { min: fixedMin, max: fixedMax };
    if (!hasEnd) return [alone(reach(() => true, fixed)!), null];
    const [first, second] = [reach((one) => !isOnEnd(one), fixed), reach(isOnEnd, { min: endMin, max: endMax })];
    if (first && second) return pairDomains(first, second);
    // Only one of them is shown now.
    const one = alone((first ?? second)!);
    return [one, first ? null : one];
  }, [series, bars, areas, candles, lines, bands, isStacked, isHorizontal, count, isLow, fixedMin, fixedMax, hasEnd, endMin, endMax]);
  const hasStart = !hasEnd || [series, lines, bands].some((all) => all.some((one) => !isOnEnd(one)));

  const target = useMemo<Frame>(
    () => ({
      id: `${id}|${domain.min}|${domain.max}|${endDomain?.min}|${endDomain?.max}`, min: domain.min, max: domain.max, isHeavy: count * series.length > HEAVY,
      ...(endDomain ? { end: { min: endDomain.min, max: endDomain.max, keys: new Set(series.filter(isOnEnd).map(({ key }) => key)) } } : null),
      values: new Map(series.map(({ key, values }) => [key, new Map(slots.map((slot, index) => [slot.key, values[index]]))])),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, domain, endDomain]
  );
  const { frame } = useMotion(target, props.isAnimated);

  /** From a value of the second axis to the one of the first that is beside it. */
  const { min: startMin, max: startMax } = frame;
  const { min: frameEndMin, max: frameEndMax } = frame.end ?? frame;
  const toStart = useCallback((value: number) => startMin + ((value - frameEndMin) / (frameEndMax - frameEndMin || 1)) * (startMax - startMin), [startMin, startMax, frameEndMin, frameEndMax]);
  const toFirst = useCallback((one: { axis?: ChartAxis }, value: number) => (hasEnd && isOnEnd(one) ? toStart(value) : value), [hasEnd, toStart]);
  const placedLines = useMemo(() => lines.map((line) => ({ ...line, value: toFirst(line, line.value) })), [lines, toFirst]);
  const placedBands = useMemo(() => bands.map((band) => ({ ...band, from: band.from == null ? band.from : toFirst(band, band.from), to: band.to == null ? band.to : toFirst(band, band.to) })), [bands, toFirst]);
  const placedCandles = useMemo(() => candles.map((one) => (hasEnd && isOnEnd(one) ? { ...one, candles: one.candles!.map((candle) => candle && { open: toStart(candle.open), high: toStart(candle.high), low: toStart(candle.low), close: toStart(candle.close) }) } : one)), [candles, hasEnd, toStart]);

  // Where each value begins and ends, as numbers of the first value axis.
  const bounds = useMemo(() => {
    const now = (group: Colored[], fillGaps: boolean) => group.map(({ key }) => ({ values: slots.map((slot) => frame.values.get(key)?.get(slot.key) ?? (fillGaps ? 0 : null)) }));
    const found = new Map<string, (Bounds | null)[]>();
    const put = (one: Colored, all: (Bounds | null)[]) => found.set(one.key, hasEnd && isOnEnd(one) ? all.map((bound) => bound && { ...bound, low: toStart(bound.low), high: toStart(bound.high) }) : all);
    for (const group of [bars, others, candles]) {
      const values = now(group, false);
      group.forEach((one, which) => {
        const { min, max } = hasEnd && isOnEnd(one) ? frame.end ?? frame : frame;
        const zero = clamp(0, min, max);
        put(one, values[which].values.map((value) => (value === null ? null : { low: zero, high: value, isEnd: true })));
      });
    }
    if (isStacked) for (const all of [bars, areas]) for (const group of byAxis(all)) stackValues(now(group, all === areas), count).forEach((stack, which) => put(group[which], stack));
    return found;
  }, [frame, slots, bars, others, candles, areas, isStacked, count, hasEnd, toStart]);

  // The other axis.
  const plain = isHorizontal ? room : Math.max(room, count * pointWidth);
  // From all points at once to four of them.
  const widest = Math.max(plain, (count * room) / 4);
  const width = isZoomable ? clamp(plain * zoom.by, room, widest) : plain;
  const isWide = width > room + 0.5;
  // Always, when it may become wide: the fingers of a pinch are on it.
  const isScroller = isWide || isZoomable;
  const screens = Math.max(1, Math.round(width / Math.max(1, room)));
  const numbers = useMemo(() => {
    if (isHorizontal || isBand || !model.isScaled) return null;
    const [first, last] = [slots[0].x!, slots[count - 1].x!];
    const isOwn = slots.every(({ isAuto, isDate }) => isAuto && !isDate);
    const snapped = isScatter && isOwn ? valueDomain(first, last, { zero: false, count: 4 }) : null;
    const [min, max] = snapped ? [snapped.min, snapped.max] : [first, last];
    // A few of them are in view, also when that is only a part of the plot.
    return { min, max, ticks: snapped && screens === 1 ? snapped.ticks : isOwn ? innerTicks(min, max, screens === 1 ? 4 : 5 * screens) : null };
  }, [slots, count, isHorizontal, isBand, model.isScaled, isScatter, screens]);
  const { places, step } = useMemo(() => {
    const logical = (index: number) => {
      if (isHorizontal || isBand) return ((index + 0.5) * (isHorizontal ? inner : width)) / Math.max(1, count);
      if (numbers) return numbers.max > numbers.min ? EDGE + ((slots[index].x! - numbers.min) / (numbers.max - numbers.min)) * (width - 2 * EDGE) : width / 2;
      return count > 1 ? EDGE + (index * (width - 2 * EDGE)) / (count - 1) : width / 2;
    };
    return { places: slots.map((_slot, index) => (isRTL && !isHorizontal ? width - logical(index) : logical(index))), step: (isHorizontal ? inner : width) / Math.max(1, count) };
  }, [slots, count, width, inner, numbers, isBand, isHorizontal, isRTL]);

  const spread = frame.max - frame.min || 1;
  // Beside the longest bar there is room for its number.
  const { begin, across } = useMemo(() => {
    const beside = { above: 0, below: 0 };
    if (isHorizontal && showValues) {
      for (const [all, tick, { min, max }] of [[series.filter((one) => !hasEnd || !isOnEnd(one)), props.tick, domain], [hasEnd ? series.filter(isOnEnd) : [], props.end?.tick ?? props.tick, endDomain ?? domain]] as const) {
        const values = all.flatMap((one) => one.values).filter((value): value is number => value !== null);
        for (const value of isStacked && values.length ? [...values, min, max] : values) {
          const side = value < 0 ? 'below' : 'above';
          beside[side] = Math.max(beside[side], Math.min(size.width(tick(value)) + 6, room / 4));
        }
      }
    }
    const [left, right] = isRTL ? [beside.above, beside.below] : [beside.below, beside.above];
    return { begin: EDGE + left, across: Math.max(1, room - 2 * EDGE - left - right) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHorizontal, showValues, isStacked, series, domain, endDomain, hasEnd, size, room, isRTL, props.tick, props.end?.tick]);
  /** From a value to pixels, down or along. */
  const at = useCallback(
    (value: number) => {
      const part = (value - frame.min) / spread;
      if (!isHorizontal) return top + (1 - part) * inner;
      return begin + (isRTL ? 1 - part : part) * across;
    },
    [frame.min, spread, isHorizontal, top, inner, isRTL, begin, across]
  );
  // Bars of one place stand side by side, or on each other: then those of each axis.
  const stacks = useMemo(() => (isStacked ? byAxis(bars) : []), [bars, isStacked]);
  const lanes = isStacked ? stacks.length : bars.length;
  const thick = Math.max(1, Math.min(THICKEST, (step * 0.76 - GAP * (lanes - 1)) / Math.max(1, lanes)));
  const lane = useCallback(
    (which: number) => {
      const own = isStacked ? stacks.findIndex((stack) => stack.includes(bars[which])) : which;
      return (isRTL && !isHorizontal ? -1 : 1) * (own - (lanes - 1) / 2) * (thick + Math.min(GAP, step * 0.1));
    },
    [isStacked, stacks, bars, isRTL, isHorizontal, lanes, thick, step]
  );

  const pointAt = (one: SeriesModel, index: number): Point | null => {
    const bound = bounds.get(one.key)?.[index];
    if (!bound) return null;
    const which = bars.indexOf(one as Colored);
    const place = places[index] + (which < 0 ? 0 : lane(which));
    return isHorizontal ? [at(bound.high), place] : [place, at(bound.high)];
  };

  const pick = (x: number, y: number, isTap: boolean) => {
    if (!count) return;
    if (isScatter) {
      // The nearest point counts: a dot is too small to hit.
      let best: { index: number; series: string; far: number } | null = null;
      for (const one of series) for (let index = 0; index < count; index += 1) {
        const point = pointAt(one, index);
        const far = point ? Math.hypot(point[0] - x, point[1] - y) : Infinity;
        if (far < (best?.far ?? Infinity)) best = { index, series: one.key, far };
      }
      if (best) onSelect(best.index, best.series, isTap);
      return;
    }
    const along = isHorizontal ? y : x;
    let best = 0;
    places.forEach((place, index) => {
      if (Math.abs(place - along) < Math.abs(places[best] - along)) best = index;
    });
    onSelect(best, undefined, isTap);
  };

  const showsDots = showPoints ?? step >= 28;
  const view = !isWide ? 0 : clamp(zoom.pinch?.offset ?? scroll, 0, width - room);
  const tiles: number[] = [];
  // A drawing as wide as a year of days would not fit into the memory of a phone, so only what is near is drawn.
  if (isWide) for (let tile = Math.max(0, Math.floor((view - TILE) / TILE)); tile * TILE < Math.min(width, view + room + TILE); tile += 1) tiles.push(tile);
  else tiles.push(0);

  const standing = [...bars, ...areas].sort((a, b) => Number(isOnEnd(a)) - Number(isOnEnd(b)))[0];
  const zeroOf = standing && hasEnd && isOnEnd(standing) && frame.end ? toStart(clamp(0, frame.end.min, frame.end.max)) : clamp(0, frame.min, frame.max);
  const zeroAt = standing || (frame.min < 0 && frame.max > 0) ? at(zeroOf) : null;
  const drawTile = (tile: number) => {
    const from = tile * TILE;
    const wide = isWide ? Math.min(TILE, width - from) : room;
    return (
      <Tile
        key={tile}
        {...{ from, wide, bounds, bars, others, places, theme, curve, isHorizontal, isStacked, thick, showsDots, zeroAt, step, at, lane, top, inner, begin, across }}
        isPart={isWide} selected={selected && isInView && bars.length ? selected.index : null} height={height - under} ticks={domain.ticks} frame={frame} isClipped={[fixedMin, fixedMax, endMin, endMax].some((end) => end != null)} candles={placedCandles} bands={placedBands} lines={placedLines}
      />
    );
  };

  const tickTexts = props.hasOwnTick ? domain.ticks.map(props.tick) : format.ticks(domain.ticks);
  const endTexts = !props.end || !endDomain ? null : props.end.hasOwnTick ? endDomain.ticks.map(props.end.tick) : props.end.format.ticks(endDomain.ticks);
  const tickOf = (one: { axis?: ChartAxis }) => (props.end && isOnEnd(one) ? props.end.tick : props.tick);
  const visible: [number, number] = [view, view + room];
  const chosen = selected ? series.map((one) => (selected.series && selected.series !== one.key ? null : { one, point: pointAt(one, selected.index) })).filter((hit): hit is { one: Colored; point: Point } => !!hit?.point) : [];
  const isInView = chosen.length > 0 && (isHorizontal || (chosen[0].point[0] >= visible[0] - 1 && chosen[0].point[0] <= visible[1] + 1));
  const names = useMemo(() => (isHorizontal || !showsNames ? [] : axisNames(slots, places, width, room, size, numbers, format, startAt === 'end', formatLabel)), [slots, places, width, room, size, numbers, format, startAt, isHorizontal, showsNames, formatLabel]);

  /** How far a name in the middle of `y` is from all points, at the left and at the right end of the plot. */
  const freeAt = (y: number): [number, number] => {
    let [start, end] = [Infinity, Infinity];
    for (const one of series) for (let index = 0; index < count; index += 1) {
      const x = places[index] - visible[0];
      const bound = bounds.get(one.key)?.[index];
      if (!bound || (x > 90 && x < room - 90)) continue;
      // A bar covers everything up to its end.
      const far = bars.includes(one) && at(bound.high) < y + size.line / 2 ? 0 : Math.abs(at(bound.high) - y);
      if (x <= 90) start = Math.min(start, far);
      else end = Math.min(end, far);
    }
    return [start, end];
  };
  const isStartFree = (y: number) => {
    const [start, end] = freeAt(y);
    return start > end;
  };

  const reveal = (by: 1 | -1) => {
    onStep(by);
    if (!isWide) return;
    const next = clamp(selected ? selected.index + by : by > 0 ? 0 : count - 1, 0, count - 1);
    const x = places[next];
    if (x < visible[0] + 20 || x > visible[1] - 20) scroller.current?.scrollTo({ x: clamp(x - room / 2, 0, width - room), animated: false });
  };

  /** The plot `next` wide, with what is at `part` of it `from` the left of the screen. */
  const zoomed = (next: number, part: number, from: number) => {
    const wide = clamp(next, room, widest);
    return { by: wide / plain, offset: clamp(part * wide - from, 0, wide - room) };
  };
  const place = (x: number, change: { by?: number }) => {
    arriving.current = null;
    scrolled.current = x;
    setScroll(x);
    // Always another value than the last one, or a scroller that has moved since would stay where it is.
    setZoom((old) => ({ ...old, ...change, pinch: null, goTo: { x: x + (old.goTo?.x === x ? 0.01 : 0), y: 0 }, isOdd: !old.isOdd }));
  };
  /** The new width and the place of the scroller belong to one picture. Otherwise the drawing jumps for a moment. */
  const settle = ({ by, offset }: { by: number; offset: number }) => {
    const wide = clamp(plain * by, room, widest);
    if (isIOS() || Math.abs(wide - contentWidth.current) <= 0.5) {
      place(offset, { by });
      return;
    }
    // Android can only go where there is something, so the drawing stays moved until the scroller is that wide.
    arriving.current = offset;
    setZoom((old) => ({ ...old, by, pinch: { offset, container: wide } }));
  };
  const arrive = () => {
    const x = arriving.current;
    if (x === null) return;
    // Two updates that come to the screen as one move the scroller before it is wide enough. Meanwhile nothing looks wrong.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (arriving.current === x && scroller.current) place(x, {});
    }));
  };
  const pinched = useRef({ width: 0, part: 0, from: 0, now: { by: 1, offset: 0 } });
  const pinch: Pinch = {
    onStart: (at) => {
      // The last zoom has not come to its place yet, and the drawing is still moved instead.
      if (arriving.current !== null) {
        const now = zoom.pinch?.offset ?? arriving.current;
        arriving.current = null;
        pinched.current = { width, part: (at - scrolled.current + now) / width, from: at - scrolled.current, now: { by: width / plain, offset: now } };
        return;
      }
      const from = at - (isWide ? scrolled.current : 0);
      pinched.current = { width, part: at / width, from, now: { by: width / plain, offset: at - from } };
      setZoom((old) => ({ ...old, by: width / plain, pinch: { offset: at - from, container: width } }));
    },
    onMove: (scale, shift) => {
      const { width: first, part, from } = pinched.current;
      pinched.current.now = zoomed(first * scale, part, from + shift);
      const { by, offset } = pinched.current.now;
      setZoom((old) => ({ ...old, by, pinch: { offset, container: first } }));
    },
    onEnd: () => settle(pinched.current.now),
  };
  const press = (by: number) => settle(zoomed(width * by, (view + room / 2) / width, room / 2));
  // A scroller that did not take its place with the new width goes there now.
  const { goTo } = zoom;
  useEffect(() => {
    if (goTo) scroller.current?.scrollTo({ x: goTo.x, animated: false });
  }, [goTo]);

  /** The numbers of horizontal bars, side by side. */
  const ticksAlong = (texts: string[], y: number) => texts.map((text, index) => {
    const wide = across / Math.max(1, texts.length - 1);
    const every = Math.ceil((Math.max(...texts.map(size.width)) + 8) / wide);
    const isLast = index === texts.length - 1;
    if (index % every && !(isLast && every >= texts.length)) return null;
    const center = begin + (isRTL ? 1 - index / (texts.length - 1) : index / (texts.length - 1)) * across;
    // In the middle of its line, unless it would leave the chart.
    const free = 2 * Math.min(center, room - center);
    const box = free >= size.width(text) + 2 ? Math.min(free, Math.max(wide * every, 40)) : Math.max(wide * every, 40);
    const [left, align] = center - box / 2 < 0 ? [0, 'flex-start' as const] : center + box / 2 > room ? [room - box, 'flex-end' as const] : [center - box / 2, 'center' as const];
    return <View key={index} pointerEvents="none" style={{ ...ABSOLUTE, left, width: box, top: y, alignItems: align }}><Words theme={theme} size={size} muted accessible={false}>{text}</Words></View>;
  });
  /** The numbers of an axis beside the plot, from top to bottom. */
  const ticksDown = (texts: string[], isLast: boolean) => (
    <View style={{ height: inner + size.line, marginTop: top - size.line / 2, justifyContent: 'space-between', ...(isLast ? { alignItems: 'flex-start', marginStart: 6 } : { alignItems: 'flex-end', marginEnd: 6 }) }} {...HIDDEN}>
      {[...texts].reverse().map((text, index) => <Words key={index} theme={theme} size={size} muted style={{ lineHeight: 14, fontVariant: ['tabular-nums'] }}>{text}</Words>)}
    </View>
  );

  const plot = (
    <View style={{ width, height, direction: 'ltr', transform: [{ translateX: (zoom.pinch ? scrolled.current - zoom.pinch.offset : 0) - shift.resting }] }}>
      {tiles.map(drawTile)}
      {selected && !isHorizontal && !bars.length && chosen.length ? <View pointerEvents="none" style={{ ...ABSOLUTE, left: chosen[0].point[0] - 0.5, top, width: 1, height: inner, backgroundColor: theme.axis }} /> : null}
      {chosen.map(({ one, point }) => (bars.includes(one) || candles.includes(one) || point[1] < top - 1 || point[1] > top + inner + 1 ? null : <View key={one.key} pointerEvents="none" style={{ ...ABSOLUTE, left: point[0] - 7, top: point[1] - 7, width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: theme.background, backgroundColor: toneColor(theme, one.tones[selected!.index]) ?? one.color }} />))}
      {names.filter(({ left, wide }) => left + wide > visible[0] - TILE && left < visible[1] + TILE).map(({ left, wide, text, align, key }) => (
        <View key={key} pointerEvents="none" style={{ ...ABSOLUTE, left, width: wide, top: height - under + 4, alignItems: align }}>
          <Words theme={theme} size={size} muted accessible={false}>{text}</Words>
        </View>
      ))}
      {isHorizontal && showsTicks && hasStart ? ticksAlong(tickTexts, height - under + 4) : null}
      {showValues ? <Values {...{ bars, others, slots, bounds, places, at, lane, thick, step, size, theme, isHorizontal, isStacked, isRTL, count, visible, width: room, height, stacks, tickOf }} series={target} /> : null}
      {placedBands.map(({ label, from, to }, index) => {
        if (!label) return null;
        // Inside of the band, below its upper side.
        const end = at(clamp(isHorizontal ? from ?? -Infinity : to ?? Infinity, frame.min, frame.max));
        if (isHorizontal) return <Tag key={index} {...{ theme, size }} style={{ left: end + 2, top: inner - size.line - 1 }}>{label}</Tag>;
        // In the corner with the most room, of those that are high enough.
        const low = at(clamp(from ?? -Infinity, frame.min, frame.max)) - size.line - 2;
        const [best] = [end + 2, ...(low > end + 2 ? [low] : [])].flatMap((y) => freeAt(y + size.line / 2).map((far, side) => ({ y, side, far }))).sort((a, b) => b.far - a.far);
        return <Tag key={index} {...{ theme, size }} style={{ left: visible[0], width: room, alignItems: best.side ? 'flex-end' : 'flex-start', top: best.y }}>{label}</Tag>;
      })}
      {placedLines.map((line, index) => (line.label ? <LineName key={index} {...{ line, theme, size, isHorizontal, visible, inner, top }} isStart={isStartFree(at(line.value) - size.line / 2)} at={at(line.value)} text={`${line.label} ${tickOf(line)(lines[index].value)}`} /> : null))}
      {isInteractive ? <Surface width={width} height={height} mode={isHorizontal ? 'tap' : isWide ? 'hold' : 'slide'} onTouch={pick} onHold={hold} pinch={isZoomable ? pinch : undefined} testID={props.testID} /> : null}
      {selected && isInView && props.tooltip ? (
        <Tooltip x={Math.max(visible[0], Math.min(isHorizontal ? room / 2 : chosen[0].point[0], visible[1]))} y={isHorizontal ? tooltipRow(places[selected.index], step, inner) : Math.min(...chosen.map(({ point }) => point[1]))} from={visible[0]} to={visible[1]} height={height - under} theme={theme}>{props.tooltip}</Tooltip>
      ) : null}
    </View>
  );

  const body = (
    <View style={{ flexDirection: 'row' }}>
      {isHorizontal && showsNames ? (
        <View style={{ maxWidth: '35%', height: inner, marginTop: head, marginEnd: 2 }} {...HIDDEN}>
          {slots.map(({ key, label, x, isDate }) => (
            <View key={key} style={{ height: inner / count, justifyContent: 'center' }}><Words theme={theme} size={size} muted lines={inner / count > size.line * 2 ? 2 : 1}>{formatLabel ? formatLabel(label, x === undefined ? undefined : isDate ? new Date(x) : x) : label}</Words></View>
          ))}
        </View>
      ) : null}
      {!isHorizontal && showsTicks && hasStart ? ticksDown(tickTexts, false) : null}
      <View {...readable(isInteractive, props.label, props.value, reveal)} style={{ flex: 1, height: height + head, paddingTop: head, direction: 'ltr' }} onLayout={({ nativeEvent }) => setRoom(Math.floor(nativeEvent.layout.width))}>
        {head && endTexts && room > 0 ? ticksAlong(endTexts, 0) : null}
        {room > 0 && isScroller ? (
          <Animated.ScrollView
            ref={scroller as RefObject<ScrollView>}
            horizontal
            scrollEnabled={isWide && (isIOS() || !isHeld) && !zoom.pinch}
            // There is no end to run into below a finger that selects.
            contentInset={isHeld ? { left: room, right: room } : NO_INSET}
            decelerationRate={isHeld ? 0 : 'normal'}
            {...(isIOS() && isZoomable ? PINCH : null)}
            {...(goTo ? { contentOffset: goTo } : null)}
            // Android shows a new place one frame after the rest of an update, unless the scroller is drawn anew. This does it,
            // and both values look the same.
            style={{ direction: 'ltr', overflow: zoom.isOdd ? 'hidden' : 'scroll' }}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ direction: 'ltr' }}
            scrollEventThrottle={isIOS() ? 1 : 32}
            onScroll={shift.onScroll}
            onScrollBeginDrag={() => {
              if (shift.heldAt !== null) return;
              shift.backTo = null;
              shift.rest(shift.from);
            }}
            onMomentumScrollEnd={({ nativeEvent }: ScrollEvent) => shift.heard(nativeEvent.contentOffset.x)}
            onContentSizeChange={(wide: number) => {
              contentWidth.current = wide;
              arrive();
              // Wider by zooming: that knows where to go.
              if (anchored.current === `${plain}|${room}`) return;
              anchored.current = `${plain}|${room}`;
              // Reading starts at the right in Arabic and Hebrew.
              const x = (startAt === 'end') !== isRTL ? wide - room : 0;
              scroller.current?.scrollTo({ x, animated: false });
              scrolled.current = x;
              setScroll(x);
            }}
          >
            <Animated.View style={{ width: zoom.pinch?.container ?? width, height, transform: [{ translateX: shift.x }] }}>{plot}</Animated.View>
          </Animated.ScrollView>
        ) : room > 0 ? plot : null}
      </View>
      {!isHorizontal && showsTicks && endTexts ? ticksDown(endTexts, true) : null}
    </View>
  );
  if (!isZoomable) return body;
  return (
    <View>
      <ZoomButtons theme={theme} labels={props.labels} onZoom={{ in: width < widest - 0.5 ? () => press(2) : undefined, out: isWide ? () => press(0.5) : undefined }} />
      {body}
    </View>
  );
}

const HIDDEN = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const;
/** Under the bars that are looked at, or above when there is no room. */
const tooltipRow = (place: number, step: number, inner: number) => (place + step / 2 + 60 < inner ? place + step / 2 + 34 : place - step / 2 - 34);

interface Name {
  key: string;
  text: string;
  left: number;
  wide: number;
  align: 'flex-start' | 'center' | 'flex-end';
}
/** As many names as fit, none on another. */
function axisNames(slots: Model['slots'], places: number[], width: number, room: number, size: TextSize, numbers: { min: number; max: number; ticks: number[] | null } | null, format: Format, isFromEnd: boolean, own?: CartesianProps['formatLabel']): Name[] {
  const isRTL = I18nManager.isRTL;
  const kind = dateAxis(slots, Math.min(1, room / width));
  const all = numbers?.ticks
    ? numbers.ticks.map((tick) => {
        const x = EDGE + (numbers.max > numbers.min ? (tick - numbers.min) / (numbers.max - numbers.min) : 0.5) * (width - 2 * EDGE);
        return { key: String(tick), text: () => (own ? own(format.number(tick), tick) : format.number(tick)), x: isRTL ? width - x : x };
      })
    : slots.map((slot, index) => {
        const text = () => (slot.isDate && slot.isAuto ? format.date(new Date(slot.x!), kind) : slot.label);
        return { key: slot.key, text: own ? () => own(text(), slot.x === undefined ? undefined : slot.isDate ? new Date(slot.x) : slot.x) : text, x: places[index] };
      });
  if (!all.length || width <= 0) return [];
  // Some of very many are enough to know how long they are.
  const every = Math.ceil(all.length / 60);
  const widest = all.reduce((most, { text }, index) => (index % every ? most : Math.max(most, size.width(text()))), 0);
  const need = Math.min(widest, Math.max(72 * size.scale, all.length < 7 ? width / all.length - 6 : 0)) + 8;
  // What one looks at first has a name for sure.
  if (isFromEnd) all.reverse();
  // A name that would stick out moves in, and the next one keeps its distance from where that is.
  const start = (x: number) => clamp(x - need / 2, 0, Math.max(0, width - need));
  // At equal steps, every second or third has a name, without a hole. Uneven dates have one wherever there is room.
  const gap = all.length > 1 ? all[1].x - all[0].x : 0;
  const isEven = all.every(({ x }, index) => !index || Math.abs(x - all[index - 1].x - gap) < 0.5);
  let jump = 1;
  if (isEven) while (jump < all.length && all.some(({ x }, index) => index >= jump && index % jump === 0 && Math.abs(start(x) - start(all[index - jump].x)) < need - 0.5)) jump += 1;
  const names: Name[] = [];
  let last: number | null = null;
  for (const [index, { key, text, x }] of all.entries()) {
    if (index % jump) continue;
    const left = start(x);
    if (last !== null && Math.abs(left - last) < need - 0.5) continue;
    last = left;
    names.push({ key, text: text(), left, wide: need, align: left > x - need / 2 + 1 ? 'flex-start' : left < x - need / 2 - 1 ? 'flex-end' : 'center' });
  }
  return names;
}

function LineName({ isStart, at, text, theme, size, isHorizontal, visible, inner, top }: { line: ReferenceLine; isStart: boolean; at: number; text: string; theme: ChartTheme; size: TextSize; isHorizontal: boolean; visible: [number, number]; inner: number; top: number }) {
  const place = isHorizontal
    ? at > (visible[1] - visible[0]) / 2 ? { right: visible[1] - visible[0] - at + 4, top: 0 } : { left: at + 4, top: 0 }
    : { left: visible[0], width: visible[1] - visible[0], alignItems: isStart ? ('flex-start' as const) : ('flex-end' as const), top: at - size.line - 3 < top - size.line ? at + 3 : Math.min(at - size.line - 3, top + inner) };
  return <Tag theme={theme} size={size} bold style={place}>{text}</Tag>;
}
/** A name on the plot, which can be read whatever is below it. */
function Tag({ theme, size, bold, style, children }: { theme: ChartTheme; size: TextSize; bold?: boolean; style: object; children: string }) {
  return <View pointerEvents="none" style={{ ...ABSOLUTE, ...style }}><View style={{ backgroundColor: theme.background, borderRadius: 4, paddingHorizontal: 3 }}><Words theme={theme} size={size} bold={bold} accessible={false}>{children}</Words></View></View>;
}

interface ValuesProps {
  bars: Colored[];
  others: Colored[];
  slots: Model['slots'];
  bounds: Map<string, (Bounds | null)[]>;
  places: number[];
  at: (value: number) => number;
  lane: (which: number) => number;
  thick: number;
  step: number;
  size: TextSize;
  theme: ChartTheme;
  isHorizontal: boolean;
  isStacked: boolean;
  isRTL: boolean;
  count: number;
  visible: [number, number];
  width: number;
  height: number;
  /** With `isStacked`: the bars of each axis. */
  stacks: Colored[][];
  tickOf: (one: Colored) => (value: number) => string;
  series: Frame;
}
/** The value at the end of each bar, and of each line. One that has no room is left out: a touch shows it. */
function Values({ bars, others, slots, bounds, places, at, lane, thick, step, size, theme, isHorizontal, isStacked, isRTL, count, visible, width, height, stacks, tickOf, series }: ValuesProps) {
  const texts: { key: string; x: number; y: number; text: string; wide: number; align: 'flex-start' | 'center' | 'flex-end' }[] = [];
  const put = (key: string, place: number, end: number, value: number, text: string) => {
    const wide = size.width(text) + 6;
    if (isHorizontal) {
      const isLeft = value < 0 !== isRTL;
      // Beyond the bar, or no text at all.
      if (isLeft ? end - 4 - wide < 0 : end + 4 + wide > width) return;
      texts.push({ key, x: isLeft ? end - 4 - wide : end + 4, y: place - size.line / 2, text, wide, align: isLeft ? 'flex-end' : 'flex-start' });
    } else texts.push({ key, x: place - wide / 2, y: value < 0 ? Math.min(end + 2, height - size.line) : end - size.line - 2, text, wide, align: 'center' });
  };
  const total = (stack: Colored[], index: number, sign: 1 | -1) => stack.reduce((sum, { key }) => sum + Math.max(0, sign * (series.values.get(key)?.get(slots[index].key) ?? 0)), 0) * sign;
  for (let index = 0; index < count; index += 1) {
    if (!isHorizontal && (places[index] < visible[0] - step || places[index] > visible[1] + step)) continue;
    if (isStacked && bars.length) {
      for (const stack of stacks) for (const sign of [1, -1] as const) {
        const value = total(stack, index, sign);
        const ends = stack.flatMap(({ key }) => bounds.get(key)?.[index]?.high ?? []);
        const text = tickOf(stack[0])(value);
        if (value && (isHorizontal ? stacks.length < 2 || thick >= size.line - 4 : size.width(text) <= (stacks.length > 1 ? thick + GAP + 4 : step))) put(`${index}/${sign}/${stack[0].key}`, places[index] + lane(bars.indexOf(stack[0])), at(sign > 0 ? Math.max(...ends) : Math.min(...ends)), value, text);
      }
    } else bars.forEach((one, which) => {
      const { key } = one;
      const bound = bounds.get(key)?.[index];
      const value = series.values.get(key)?.get(slots[index].key);
      if (!bound || value == null) return;
      const text = tickOf(one)(value);
      if (isHorizontal ? thick < size.line - 4 : size.width(text) > (bars.length > 1 ? thick + GAP + 4 : step)) return;
      put(`${key}/${index}`, places[index] + lane(which), at(bound.high), value, text);
    });
  }
  // Lines get the value of their last point, when those are not on each other.
  const ends: number[] = [];
  others.forEach((one) => {
    const { key, values } = one;
    const index = values.reduce<number>((last, value, one) => (value === null ? last : one), -1);
    const bound = index < 0 ? null : bounds.get(key)?.[index];
    if (!bound) return;
    const y = at(bound.high);
    if (ends.some((other) => Math.abs(other - y) < size.line)) return;
    ends.push(y);
    const text = tickOf(one)(values[index]!);
    const wide = size.width(text) + 6;
    texts.push({ key, x: clamp(places[index] - wide / 2, 0, Math.max(0, Math.max(...places) + EDGE - wide)), y: y - size.line - 7, text, wide, align: places[index] > wide ? 'flex-end' : 'flex-start' });
  });
  return (
    <>
      {texts.map(({ key, x, y, text, wide, align }) => (
        <View key={key} pointerEvents="none" style={{ ...ABSOLUTE, left: x, top: y, width: wide, alignItems: align }}><Words theme={theme} size={size} accessible={false} bold>{text}</Words></View>
      ))}
    </>
  );
}

interface TileProps {
  from: number;
  wide: number;
  bounds: Map<string, (Bounds | null)[]>;
  bars: Colored[];
  others: Colored[];
  candles: Colored[];
  bands: readonly ReferenceBand[];
  places: number[];
  theme: ChartTheme;
  curve: Curve;
  isHorizontal: boolean;
  isStacked: boolean;
  thick: number;
  showsDots: boolean;
  selected: number | null;
  zeroAt: number | null;
  step: number;
  /** There are more tiles. */
  isPart: boolean;
  height: number;
  top: number;
  inner: number;
  /** Where the value axis of horizontal bars starts, and its length. */
  begin: number;
  across: number;
  at: (value: number) => number;
  lane: (which: number) => number;
  ticks: number[];
  frame: Frame;
  isClipped: boolean;
  lines: readonly ReferenceLine[];
}

/** One picture of at most `TILE` pixels. All bars of one color are one path, which is much faster than one each. */
const Tile = memo(function Tile({ from, wide, step, isPart: isOneOfMany, bounds, bars, candles, bands, others, places, theme, curve, isHorizontal, isStacked, thick, showsDots, selected, zeroAt, height, top, inner, begin, across, at, lane, ticks, frame, isClipped, lines }: TileProps) {
  const near: number[] = [];
  // Some points beyond each side, so a line leaves the picture in its direction.
  places.forEach((place, index) => {
    if (!isOneOfMany || (place >= from - step * 3 && place <= from + wide + step * 3)) near.push(index);
  });
  const grid = ticks.map((_tick, index) => {
    const part = index / (ticks.length - 1);
    if (!isHorizontal) return `M${from} ${top + part * inner}H${from + wide}`;
    return `M${begin + part * across} 0V${inner}`;
  });
  const barPaths = (only: number | null) =>
    bars.flatMap((one, which) => {
      const byColor = new Map<string, string>();
      for (const index of only === null ? near : [only]) {
        const bound = bounds.get(one.key)?.[index];
        if (!bound) continue;
        const [start, end] = [at(bound.low), at(bound.high)];
        const place = places[index] + lane(which) - thick / 2;
        // Parts of a stack are kept apart by the color behind them.
        const isPart = isStacked && Math.abs(end - start) > GAP + 1 && !bound.isEnd;
        const [low, high] = [Math.min(start, end), Math.max(start, end)];
        const long = bound.low === bound.high ? 0 : Math.max(1, high - low - (isPart ? GAP : 0));
        if (!long) continue;
        const isForward = end >= start;
        const begin = isPart && !isForward ? low + GAP : low;
        const round = !bound.isEnd ? null : isHorizontal ? (isForward ? 'right' : 'left') : isForward ? 'bottom' : 'top';
        const color = toneColor(theme, one.tones[index]) ?? one.color;
        byColor.set(color, (byColor.get(color) ?? '') + (isHorizontal ? barPath(begin, place, long, thick, round) : barPath(place, begin, thick, long, round)));
      }
      return [...byColor].map(([color, d]) => <Path key={`${one.key}/${color}`} d={d} fill={color} fillOpacity={one.opacity ?? 1} />);
    });
  const drawCandles = (one: Colored) => {
    const wide = Math.max(1, Math.min(14, step * 0.7));
    const half = wide / 2;
    const [up, down] = [{ wick: '', body: '' }, { wick: '', body: '' }];
    const own = new Map<string, typeof up>();
    for (const index of near) {
      const candle = one.candles?.[index];
      if (!candle) continue;
      const x = places[index];
      const [high, low] = [at(candle.high), at(candle.low)];
      const [head, foot] = [at(Math.max(candle.open, candle.close)), at(Math.min(candle.open, candle.close))];
      const isUp = candle.close >= candle.open;
      const tone = toneColor(theme, one.tones[index]);
      const key = `${tone} ${isUp}`;
      if (tone && !own.has(key)) own.set(key, { wick: '', body: '' });
      const part = tone ? own.get(key)! : isUp ? up : down;
      // Rising ones are hollow, so that the two can be told apart without their colors.
      const inset = isUp && wide > 3 ? 0.75 : 0;
      part.wick += `M${x} ${high}V${head}M${x} ${foot}V${low}`;
      part.body += `M${x - half + inset} ${head + inset}H${x + half - inset}V${Math.max(head + inset + 1, foot - inset)}H${x - half + inset}Z`;
    }
    const draw = ({ wick, body }: typeof up, color: string, isUp: boolean) =>
      body ? (
        <G key={`${color} ${isUp}`}>
          <Path d={wick} stroke={color} strokeWidth={wide > 3 ? 1.5 : 1} fill="none" />
          <Path d={body} stroke={isUp && wide > 3 ? color : 'none'} strokeWidth={1.5} strokeLinejoin="round" fill={isUp && wide > 3 ? theme.background : color} />
        </G>
      ) : null;
    return <G key={one.key} opacity={one.opacity ?? 1}>{draw(up, theme.tones.success, true)}{draw(down, theme.tones.danger, false)}{[...own].map(([key, part]) => draw(part, key.slice(0, key.lastIndexOf(' ')), key.endsWith('true')))}</G>;
  };
  const fades = others.filter((one) => one.type === 'area' && one.fill === 'gradient' && !isStacked);
  const isDimmed = selected !== null && bars.length > 0;
  const clip = `inside-${from}`;
  const marks = (
    <>
      <G opacity={isDimmed ? 0.45 : 1}>{barPaths(null)}</G>
      {isDimmed && near.includes(selected) ? barPaths(selected) : null}
      {lines.map(({ value, tone }, index) => (
        <Path key={index} d={isHorizontal ? `M${at(value)} 0V${inner}` : `M${from} ${at(value)}H${from + wide}`} stroke={toneColor(theme, tone) ?? theme.mutedText} strokeWidth={1.5} strokeDasharray="6 4" strokeDashoffset={isHorizontal ? 0 : from % 10} fill="none" />
      ))}
      {candles.map(drawCandles)}
      {others.map((one) => {
        // A missing value breaks a line in two.
        const parts: { top: Point; bottom: Point; index: number }[][] = [];
        let isOpen = false;
        for (const index of near) {
          const bound = bounds.get(one.key)?.[index];
          if (!bound) {
            isOpen = false;
            continue;
          }
          if (!isOpen) parts.push([]);
          isOpen = true;
          parts[parts.length - 1].push({ top: [places[index], at(bound.high)], bottom: [places[index], at(bound.low)], index });
        }
        const shape: Curve = one.type === 'step' ? 'step' : curve;
        const color = one.color;
        const thin = (points: Point[]) => (shape === 'smooth' ? points : thinOut(points, wide));
        const dots = one.type === 'scatter' || showsDots ? parts.flat() : parts.filter((part) => part.length === 1).flat();
        const dotColors = new Map<string, string>();
        for (const { top: [x, y], index } of dots) {
          const own = toneColor(theme, one.tones[index]) ?? color;
          dotColors.set(own, (dotColors.get(own) ?? '') + DOT(x, y, 4));
        }
        const isStackedArea = isStacked && one.type === 'area';
        return (
          <G key={one.key} opacity={one.opacity ?? 1}>
            {one.type === 'area' && one.fill !== false ? parts.map((part, index) => <Path key={index} d={!isStackedArea && shape !== 'smooth' ? areaPath(...flat(thin(part.map((point) => point.top)), part[0].bottom[1]), shape) : areaPath(part.map((point) => point.top), part.map((point) => point.bottom), shape)} fill={fades.includes(one) ? `url(#fade-${one.order}-${from})` : color} fillOpacity={fades.includes(one) ? 1 : isStackedArea ? 0.35 : 0.14} />) : null}
            {one.type === 'scatter' ? null : parts.map((part, index) => <Path key={index} d={linePath(thin(part.map((point) => point.top)), shape)} stroke={color} strokeWidth={one.strokeWidth ?? 2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={one.dash} fill="none" />)}
            {[...dotColors].map(([own, d]) => <Path key={own} d={d} fill={own} stroke={theme.background} strokeWidth={one.type === 'scatter' ? 1 : 2} />)}
          </G>
        );
      })}
    </>
  );
  return (
    <View style={{ ...ABSOLUTE, left: from, top: 0 }} pointerEvents="none">
      <Svg width={wide} height={height} viewBox={`${from} 0 ${wide} ${height}`}>
        {bands.map(({ from: low, to: high, tone }, index) => {
          const [a, b] = [at(clamp(low ?? -Infinity, frame.min, frame.max)), at(clamp(high ?? Infinity, frame.min, frame.max))];
          const [start, size] = [Math.min(a, b), Math.abs(a - b)];
          return <Rect key={index} {...(isHorizontal ? { x: start, y: 0, width: size, height: inner } : { x: from, y: start, width: wide, height: size })} fill={toneColor(theme, tone) ?? theme.mutedText} fillOpacity={0.12} />;
        })}
        {fades.length ? (
          <Defs>
            {fades.map((one) => (
              <LinearGradient key={one.key} id={`fade-${one.order}-${from}`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={top} y2={top + inner}>
                <Stop offset="0" stopColor={one.color} stopOpacity={0.4} />
                <Stop offset="1" stopColor={one.color} stopOpacity={0.02} />
              </LinearGradient>
            ))}
          </Defs>
        ) : null}
        {isClipped ? <Defs><ClipPath id={clip}>{isHorizontal ? <Rect x={begin} y={0} width={across} height={inner} /> : <Rect x={from} y={top} width={wide} height={inner} />}</ClipPath></Defs> : null}
        <Path d={grid.join('')} stroke={theme.grid} strokeWidth={1} fill="none" />
        {zeroAt === null ? null : <Path d={isHorizontal ? `M${zeroAt} 0V${inner}` : `M${from} ${zeroAt}H${from + wide}`} stroke={theme.axis} strokeWidth={1} fill="none" />}
        {isClipped ? <G clipPath={`url(#${clip})`}>{marks}</G> : marks}
      </Svg>
    </View>
  );
});

/** An area with a straight lower side, also when points were dropped from its upper one. */
const flat = (points: readonly Point[], y: number): [readonly Point[], readonly Point[]] => [points, points.map(([x]) => [x, y] as const)];
