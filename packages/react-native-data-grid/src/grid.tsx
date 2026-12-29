import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, I18nManager, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent, type ScrollEvent } from 'react-native';
import { BLOCK, Blocks, CHECK, ColumnLines, EXPAND, isOwn, layerOf, type Layer, type Mark, type RowShare, type Touch } from './cells';
import { Editor, Keys, NoticeBar, RangeView, type Corner, type GripActions } from './editor';
import { blockTrack, covers, evenTrack, Heights, mostIn, nextGoal, spanOf, stepTo, type Span } from './geometry';
import { Texts, Title, type TitleActions } from './header';
import { Detail, GroupTitle, Measurer, Still, Tiles, type Asked, type Measured, type MeasurerHandle, type Tile } from './parts';
import { paintersOf, rangesOf } from './rules';
import type { RowKey } from './types';
import type { Look } from './theme';
import type { CellRange } from './useCells';
import type { DataGridState, GridColumn } from './useDataGrid';

/** The rows and columns that exist as views. Columns count without the pinned ones. */
export interface DrawnWindow {
  rows: Span;
  columns: Span;
  /** With `getRow`: these rows as your server counts them, also with groups. In a tree, `parent` is the row they are below. */
  load?: readonly LoadSpan[];
}
export interface LoadSpan extends Span {
  parent?: any;
}

export interface DataGridHandle {
  /** A jump is animated unless it is longer than a few screens. */
  scrollToRow(index: number, animated?: boolean): void;
  scrollToColumn(id: string, animated?: boolean): void;
  /** Opens the list of columns, or the menu of one. */
  openColumns(id?: string): void;
}

export interface TableProps<Row> {
  /**
   * Height of a row at the normal text size. It grows with the text. Default 44. A function gives each row its own; it is asked
   * for all rows, so keep it quick. With a column that has `wrap`, rows are measured and this is the least height.
   */
  rowHeight?: number | ((row: Row) => number);
  headerHeight?: number;
  striped?: boolean;
  /** The first rows are on their way. */
  loading?: boolean;
  /** Shown with a button to try again. */
  error?: string | Error | null;
  onRetry?: () => void;
  /** Pulling down asks for new data. The sign goes when `refreshing` is false again, or the promise is done. */
  onRefresh?: () => void | Promise<unknown>;
  refreshing?: boolean;
  /**
   * The last rows come near: add more to `rows`, or raise `rowCount`. Called once for each number of rows. Return a promise:
   * the grid then shows that it loads, and a button to try again when it fails. Leave it out when there are no more rows.
   */
  onEndReached?: () => void | Promise<unknown>;
  loadingMore?: boolean;
  /** What opens below a row, as wide as the screen. It is there only while it is near the screen. */
  renderDetail?: (row: Row, index: number) => ReactNode;
  /** Height of the detail in points. Default: as tall as what is in it. */
  detailHeight?: number;
  /** The arrows that open details. `false` when you call `toggleDetail` yourself. Default `true`. */
  detailButton?: boolean;
  /** Instead of the words when there are no rows. */
  renderEmpty?: () => ReactNode;
  onRowPress?: (row: Row, index: number) => void;
  onRowLongPress?: (row: Row, index: number) => void;
  /** The app also has keyboards with keys, on a tablet say: arrows, Enter, Delete and typing work on the selected cell. Default `false`. */
  hardwareKeys?: boolean;
  onScroll?: (position: { x: number; y: number }) => void;
  /** Which rows and columns exist as views now. With `getRow`, load these rows. */
  onDraw?: (window: DrawnWindow) => void;
  testID?: string;
}

interface Inner<Row> extends TableProps<Row> {
  grid: DataGridState<Row>;
  look: Look;
  menu: boolean;
  openMenu: (id?: string) => void;
  openCells: () => void;
}

/** New cells in one drawing, about what a mid-range phone does within a frame. */
const CELLS = 32;
/** Blocks beyond the screen that get new columns at once. */
const NEAR = 1;
/** Points per millisecond from which new rows get the columns on the screen only. A phone cannot draw more at that speed. */
const RUSH = 1.5;
/** Milliseconds without a scroll event until the grid counts as standing still. */
const STILL = 120;
/** Screens an animated jump crosses at most. A longer one would draw every screen on its way, only to throw it away. */
const NEARBY = 3;
/** Milliseconds until a touched row looks pressed. Scrolling begins sooner. */
const PRESS = 70;
const HOLD = 450;
/** Milliseconds a timer may be late before touches are waited for. */
const LATE = 50;
/** Points a finger may slip and still press. */
const SLIP = 12;
/** From this many points to an edge on, a pulled handle scrolls the rows. */
const EDGE = 44;
const NONE: Span = { first: 0, end: 0 };
const CHECK_WIDTH = 48;
const EXPAND_WIDTH = 40;
/** Height of a detail until it is measured. */
const DETAIL = 120;
/** Long texts that are measured at once. */
const MEASURED = 24;
/** Part of the height that titles of groups may take at the top. */
const TITLES = 0.4;
/** Less than this between the pinned columns, and they scroll like the others. */
const ROOM = 110;

const same = (a: Span, b: Span) => a.first === b.first && a.end === b.end;

/** Whether a screen reader is on. */
function useReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let here = true;
    AccessibilityInfo.isScreenReaderEnabled().then((found) => here && setOn(found), () => undefined);
    const listener = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => {
      here = false;
      listener?.remove?.();
    };
  }, []);
  return on;
}

type Sized<Row> = { column: GridColumn<Row>; width: number };
const lengthOf = (columns: readonly { width: number }[]) => columns.reduce((sum, { width }) => sum + width, 0);

/** Gives columns their width in points, and room on wide screens to those nobody has resized. */
function fit<Row>(columns: readonly GridColumn<Row>[], own: readonly { id: string; width: number }[], screen: number, scale: number, pins: boolean) {
  const sized: Sized<Row>[] = columns.map((column) => ({ column, width: Math.round(column.width * scale) }));
  sized.unshift(...own.map(({ id, width }): Sized<Row> => ({ column: { id, title: '', width, minWidth: width, maxWidth: width, resized: true, hidden: false, pin: 'start', align: 'center', text: () => '', source: { id } }, width })));
  const at = (pin: 'start' | 'end') => (pins ? sized.filter(({ column }) => column.pin === pin) : []);
  let start = at('start');
  let end = at('end');
  if (screen) {
    // The ones farthest inside go first, the checkboxes last.
    while (lengthOf(start) + lengthOf(end) > screen - ROOM && end.length) end = end.slice(1);
    while (lengthOf(start) > screen - ROOM && start.length > own.length) start = start.slice(0, -1);
  }
  let middle = sized.filter((each) => !start.includes(each) && !end.includes(each));
  const free = screen - lengthOf(sized);
  const growing = middle.filter(({ column }) => !column.resized);
  if (screen && free > 0 && growing.length) {
    const whole = lengthOf(growing);
    let given = 0;
    middle = middle.map((each) => {
      if (each.column.resized) return each;
      const last = each === growing[growing.length - 1];
      const more = last ? free - given : Math.floor((free * each.width) / whole);
      given += more;
      return { ...each, width: each.width + more };
    });
  }
  return { start, middle, end };
}

/** The last column a cell takes, among those of its part of the grid. */
function lastOf<Row>({ items }: Layer<Row>, at: number, row: Row): number {
  const many = Math.floor(items[at].column.source.span?.(row) ?? 1);
  return many > 1 ? Math.min(items.length - 1, at + many - 1) : at;
}
function stretch<Row>({ items }: Layer<Row>, from: number, to: number) {
  const left = Math.min(items[from].left, items[to].left);
  return { left, width: Math.max(items[from].left + items[from].width, items[to].left + items[to].width) - left };
}

/** Speed from one scroll event to the next. A long pause between them means the grid stood still. */
class Axis {
  position = 0;
  speed = 0;
  private time = 0;
  move(position: number) {
    const now = Date.now();
    const passed = now - this.time;
    this.speed = passed > 0 && passed < 200 ? (position - this.position) / passed : passed ? 0 : this.speed;
    this.position = position;
    this.time = now;
  }
}

/*
 * The layout. Rows scroll in one scroller; the columns between the pinned ones scroll in a second one inside it, as tall
 * as all rows. Pinned columns stand beside that second scroller, so nothing has to keep them in place. Only the header is
 * moved along, on the native side.
 *
 * Everything is laid out from left to right and mirrored here: React Native gives different sideways positions from
 * right to left on iOS and Android.
 */
export function Table<Row>(
  { grid, look, menu, openMenu, openCells, hardwareKeys, rowHeight: givenRow = 44, headerHeight: baseHeader = 44, striped = false, loading, error, onRetry, onRefresh, refreshing, onEndReached, loadingMore, renderEmpty, onRowPress, onRowLongPress, onScroll, onDraw, renderDetail, detailHeight, detailButton = true, testID, handle }: Inner<Row> & { handle?: Ref<DataGridHandle> },
) {
  const { count: rowCount, rowAt, selection, labels, cells, lines } = grid;
  const heightOf = typeof givenRow === 'function' ? givenRow : undefined;
  const baseRow = typeof givenRow === 'number' ? givenRow : 44;
  const { colors } = look;
  const rtl = I18nManager.isRTL;
  const { fontScale = 1 } = useWindowDimensions();
  const scale = Math.max(1, fontScale);
  /** The least height of a row. */
  const rowHeight = useMemo(() => {
    if (!heightOf) return Math.round(baseRow * scale);
    let least = Infinity;
    for (let index = 0; index < rowCount; index++) { const row = rowAt(index); if (row !== undefined) least = Math.min(least, heightOf(row)); }
    return Math.max(1, Math.round((Number.isFinite(least) ? least : baseRow) * scale));
  }, [baseRow, heightOf, rowAt, rowCount, scale]);
  const headerHeight = Math.round(baseHeader * scale);
  const totalHeight = grid.hasTotals && lines.count ? rowHeight : 0;
  const reader = useReader();
  /** Heights of rows above the screen that came while the grid was moving. */
  const late = useRef(new Map<number, number>());
  // Colors by value. New rows only make new colors when the smallest or the largest value is another one.
  const { rules, allColumns, allRows } = grid;
  const sources = useMemo(() => allColumns.map(({ source }) => source), [allColumns]);
  const ranges = useMemo(() => (rules.length ? rangesOf(rules, sources, rules.some((rule) => !('when' in rule)) ? allRows()?.map(({ row }) => row) ?? null : null) : []), [allRows, rules, sources]);
  const rangeText = JSON.stringify(ranges);
  const painters = useMemo(
    () => (rules.length ? paintersOf(rules, sources, ranges, { locale: grid.locale, words: { yes: labels.yes, no: labels.no }, background: colors.background }) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [colors.background, grid.locale, labels.no, labels.yes, rangeText, rules, sources],
  );
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Pinned columns are for the eye. A screen reader goes through one part after the other, and would read them apart from their rows.
  const withDetails = !!renderDetail;
  const { start, middle, end } = useMemo(() => {
    const sizes = { rowHeight, fontScale, rtl };
    const own = [...(selection === 'multiple' ? [{ id: CHECK, width: CHECK_WIDTH }] : []), ...(withDetails && detailButton ? [{ id: EXPAND, width: EXPAND_WIDTH }] : [])];
    const parts = fit(grid.columns, own, size.width, Math.min(scale, 2), !reader);
    const layer = (columns: Sized<Row>[]) => layerOf(columns, sizes, look, painters, grid.tree ? grid.columns[0]?.id : undefined);
    return { start: layer(parts.start), middle: layer(parts.middle), end: layer(parts.end) };
  }, [detailButton, fontScale, grid.columns, grid.tree, look, painters, reader, rowHeight, rtl, scale, selection, size.width, withDetails]);

  // Rows of different heights. Those with long texts are measured when they are drawn, and count as low ones before.
  const long = useMemo(() => (heightOf ? [] : [start, middle, end].flatMap(({ items }) => items.filter(({ column }) => column.source.wrap))), [end, heightOf, middle, start]);
  const longBy = `${fontScale}/${look.fontSize}/${rowHeight}/${long.map(({ column, width }) => `${column.id}:${width}`).join()}`;
  const tall = !!heightOf || long.length > 0;
  const varied = tall || (!!renderDetail && !!grid.expanded.details?.length);
  const known = useRef({ rows: new Map<RowKey, Measured<Row>>(), details: new Map<RowKey, number>() }).current;
  const sizeOf = (line: number): number => {
    const kind = lines.kindAt(line);
    if (kind === 'group') return rowHeight;
    const index = lines.refAt(line);
    if (kind === 'detail') return !renderDetail ? 0 : detailHeight ?? known.details.get(grid.keyAt(index)!) ?? DETAIL * scale;
    if (heightOf) { const row = rowAt(index); return row === undefined ? rowHeight : Math.round(heightOf(row) * scale); }
    return long.length && known.rows.size ? known.rows.get(grid.keyAt(index)!)?.height ?? rowHeight : rowHeight;
  };
  // Measured heights are changed in place; other rows, or another order, are counted anew.
  const heights = useMemo(() => {
    const made = varied ? new Heights(lines.count, rowHeight, sizeOf) : null;
    late.current.clear();
    return made;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailHeight, heightOf, heightOf && rowAt, lines, rowHeight, scale, varied, withDetails]);
  const [taller, setTaller] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const track = useMemo(() => heights?.track() ?? evenTrack(lines.count, rowHeight), [heights, lines.count, rowHeight, taller]);
  const blocks = useMemo(() => blockTrack(track, BLOCK), [track]);
  const topOf = (row: number) => track.offset(lines.lineOf(row));
  const tallnessOf = (row: number) => track.itemSize(lines.lineOf(row));
  const bottomOf = (row: number) => topOf(row) + tallnessOf(row);

  const wide = Math.max(0, size.width - start.track.size - end.track.size);
  const high = Math.max(0, size.height - headerHeight - totalHeight);
  const reach = Math.max(0, middle.track.size - wide);

  // Titles of groups stay at the top while their rows go by. A screen reader would read them twice.
  const mostTitles = reader || !lines.titles ? 0 : Math.max(1, Math.floor((high * TITLES) / rowHeight));
  /** The groups whose titles are held at the top, from the outermost. */
  const heldAt = (top: number): number[] => {
    const { titles } = lines;
    const held: number[] = [];
    if (!titles || !high) return held;
    while (held.length < mostTitles) {
      const slot = top + held.length * rowHeight;
      if (slot >= track.size) break;
      const group = titles.at(track.at(slot))[held.length];
      // Its own line is still there, or it has no rows that could go by.
      if (group === undefined || track.offset(titles.line(group)) >= slot || titles.end(group) - titles.line(group) < 2) break;
      held.push(group);
    }
    return held;
  };
  /** What the titles cover above a row that is at the top. */
  const overRow = (row: number) => (mostTitles && lines.titles ? Math.min(mostTitles, lines.titles.at(lines.lineOf(row)).length) * rowHeight : 0);

  const y = useRef(new Axis()).current;
  const x = useRef(new Axis()).current;
  const [, redraw] = useState(0);
  /** Where the scrollers are, what the values that move with them were last heard to be, and what they were in the last drawing. */
  const where = useRef({ is: { x: 0, y: 0 }, heard: { x: 0, y: 0 }, drawn: { x: 0, y: 0 } }).current;
  where.drawn = { ...where.heard };
  const drawn = useRef({ blocks: NONE, columns: NONE });
  const goal = useRef({ blocks: NONE, columns: NONE });
  /** The columns each block has; blocks off the screen may be behind. */
  const spans = useRef(new Map<number, Span>());
  const stale = useRef(false);
  const calm = useRef(true);
  const lastTop = useRef(0);
  const heldGroups = useRef<number[]>([]);

  const spareRows = Math.max(rowHeight * 6, high * 1.5);
  const spareColumns = Math.max(160, wide / 2);
  const blocksDrawn = useMemo(() => (high ? mostIn(blocks, high + spareRows * 2) : 0), [blocks, high, spareRows]);
  const columnsDrawn = useMemo(() => (wide ? mostIn(middle.track, wide + spareColumns * 2) : 0), [middle, wide, spareColumns]);
  const update = (cells: number) => {
    const top = Math.min(y.position, Math.max(0, track.size - high));
    const left = Math.min(x.position, reach);
    const wanted = (goal.current = {
      blocks: nextGoal(blocks, goal.current.blocks, top, high, blocksDrawn, y.speed, spareRows),
      columns: nextGoal(middle.track, goal.current.columns, left, wide, columnsDrawn, x.speed, spareColumns),
    });
    const rush = Math.abs(y.speed) > RUSH;
    const visible = spanOf(middle.track, left, wide);
    const inRow = (rush ? visible.end - visible.first : columnsDrawn) + start.track.count + end.track.count;
    const seen = spanOf(blocks, top, high);
    // Fast enough to keep up: a slow phone sends fewer events with longer ways between them.
    const passed = Math.abs(top - lastTop.current) / (rowHeight * BLOCK);
    lastTop.current = top;
    const old = drawn.current.blocks;
    const next = stepTo(old.end > blocks.count ? NONE : old, wanted.blocks, seen, cells && Math.ceil(Math.max(1, cells / Math.max(1, inRow * BLOCK), passed * 1.5)), y.speed < 0, blocksDrawn);
    const across = stepTo(drawn.current.columns.end > middle.track.count ? NONE : drawn.current.columns, wanted.columns, visible, cells && 1, x.speed < 0);
    let changed = !same(next, drawn.current.blocks) || !same(across, drawn.current.columns);
    drawn.current = { blocks: next, columns: across };
    const titles = heldAt(top);
    if (titles.join() !== heldGroups.current.join()) {
      heldGroups.current = titles;
      changed = true;
    }

    // A new column is a new cell in every row. Blocks that do not need it on the screen get it when the grid stands still, a
    // few cells at a time and those on the screen first. Blocks that come in during a fast fling begin with what is seen.
    // A fast sideways fling leaves no time for blocks beyond the screen: they are not seen before it is over.
    const margin = Math.abs(x.speed) > RUSH ? 0 : NEAR;
    const had = spans.current;
    let budget = calm.current ? cells : 0;
    spans.current = new Map();
    const behind: number[] = [];
    for (let index = next.first; index < next.end; index++) {
      const last = had.get(index);
      const near = index >= seen.first - margin && index < seen.end + margin;
      let span = last ?? (rush ? visible : across);
      if (last && last !== across && (last.end > middle.track.count || (near && ((x.speed && !rush) || !covers(last, visible))))) span = across;
      if (span !== across && same(span, across)) span = across;
      if (span !== across) behind.push(index);
      changed = changed || (!!last && last !== span);
      spans.current.set(index, span);
    }
    const middleBlock = (seen.first + seen.end) / 2;
    if (budget) behind.sort((a, b) => Math.abs(a - middleBlock) - Math.abs(b - middleBlock));
    let filled = 0;
    while (filled < behind.length && budget > 0) {
      const span = spans.current.get(behind[filled])!;
      budget -= BLOCK * Math.max(1, across.end - across.first - (span.end - span.first));
      spans.current.set(behind[filled++], across);
      changed = true;
    }
    stale.current = filled < behind.length;
    return changed;
  };
  // New data, new columns or a turned phone: what the screen needs, and no step on top of the one that led here.
  update(0);
  const more = () => update(CELLS);
  const asked = useRef(-1);
  const [ending, setEnding] = useState<'idle' | 'busy' | 'failed'>('idle');
  const askMore = () => {
    if (!onEndReached || !high || !rowCount || loading || error) return;
    if (asked.current === rowCount || track.size - y.position - high > high * 1.5) return;
    asked.current = rowCount;
    const answer = onEndReached();
    if (!answer || typeof answer.then !== 'function') return;
    setEnding('busy');
    answer.then(() => alive.current && setEnding('idle'), () => alive.current && setEnding('failed'));
  };
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);
  /** Where the rows have to be moved to, so that those on the screen stay in their place. */
  const jump = useRef<number>();
  /** Gives lines the heights they turned out to have. */
  const settle = (found: readonly (readonly [number, number])[]) => {
    if (!heights || !found.length) return;
    const seen = track.at(y.position);
    let by = 0;
    let changed = false;
    for (const [line, height] of found) {
      const above = line < seen;
      // Moving the rows now would stop the fling. When it is over they get their height, and nothing on the screen moves.
      if (above && !calm.current) {
        late.current.set(line, height);
        continue;
      }
      late.current.delete(line);
      const old = heights.sizeOf(line);
      if (!heights.set(line, height)) continue;
      changed = true;
      if (above) by += heights.sizeOf(line) - old;
    }
    if (!changed) return;
    if (by) jump.current = y.position = Math.max(0, y.position + by);
    setTaller((count) => count + 1);
  };
  const latest = useRef({ more, onScroll, reach, wide, askMore, settle });
  latest.current = { more, onScroll, reach, wide, askMore, settle };
  useEffect(() => latest.current.askMore());

  const draw = useCallback(() => {
    if (latest.current.more()) redraw((count) => count + 1);
  }, []);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const moved = useCallback(() => {
    calm.current = false;
    latest.current.onScroll?.({ x: x.position, y: y.position });
    draw();
    latest.current.askMore();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // Standing still: the same reserve on every side again.
      x.speed = y.speed = 0;
      calm.current = true;
      goal.current = { blocks: NONE, columns: NONE };
      latest.current.settle([...late.current]);
      draw();
      rested.current(0);
    }, STILL);
  }, [draw, x, y]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const sunk = useRef(new Animated.Value(0)).current;
  const scrolledDown = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: sunk } } }], {
        useNativeDriver: true,
        listener: (event: ScrollEvent) => {
          where.is.y = event.nativeEvent.contentOffset.y;
          y.move(Math.max(0, event.nativeEvent.contentOffset.y));
          moved();
        },
      }),
    [moved, sunk, where, y],
  );
  // Behind the rows, and seen where a fast fling is ahead of them.
  const linesMove = useMemo(() => ({ transform: [{ translateY: Animated.multiply(Animated.modulo(sunk, rowHeight), -1) }] }), [rowHeight, sunk]);
  const behind = track.even ? Math.min(lines.count, Math.ceil(high / rowHeight) + 1) : 0;

  const shift = useRef(new Animated.Value(0)).current;
  const scrolledSideways = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: shift } } }], {
        useNativeDriver: true,
        listener: (event: ScrollEvent) => {
          const { contentOffset, layoutMeasurement } = event.nativeEvent;
          // A turned phone: the scroller has its new width before the grid knows it, and the position does not fit the old one.
          if (rtl && layoutMeasurement && Math.abs(layoutMeasurement.width - latest.current.wide) > 1) return;
          const left = contentOffset.x;
          where.is.x = left;
          x.move(Math.max(0, rtl ? latest.current.reach - left : left));
          moved();
        },
      }),
    [moved, rtl, shift, where, x],
  );
  const titlesMove = useMemo(() => ({ transform: [{ translateX: Animated.multiply(shift, -1) }] }), [shift]);

  // A drawing puts what the phone moves where its value was last heard to be. That can be an old place, and at rest nothing
  // would move it on: then it is drawn once more, as soon as the news is here.
  useEffect(() => {
    const values = [['x', shift], ['y', sunk]] as const;
    const listeners = values.map(([axis, value]) => value.addListener(({ value: at }) => void (where.heard[axis] = at)));
    return () => values.forEach(([, value], index) => value.removeListener(listeners[index]));
  }, [shift, sunk, where]);
  const rested = useRef((_times: number) => {});
  rested.current = (times) => {
    const { is, heard, drawn: at } = where;
    const apart = (one: { x: number; y: number }, other: { x: number; y: number }) => Math.abs(one.x - other.x) + Math.abs(one.y - other.y) > 0.5;
    if (!apart(is, heard)) return void (apart(at, heard) && redraw((count) => count + 1));
    if (times < 10) timer.current = setTimeout(() => rested.current(times + 1), STILL);
  };

  const down = useRef<ScrollView>(null);
  const sideways = useRef<ScrollView>(null);
  // From right to left the grid begins at the far end, and stays where it was when its width changes.
  const align = () => {
    if (!rtl || !wide) return;
    const left = reach - Math.min(x.position, reach);
    where.is.x = left;
    shift.setValue(left);
    sideways.current?.scrollTo({ x: left, animated: false });
  };
  const aligned = useRef(align);
  aligned.current = align;
  useLayoutEffect(() => {
    align();
    if (!rtl || !wide) return undefined;
    // Again when the columns surely have their width: a jump before that would stop short.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => aligned.current());
    });
    return () => cancelAnimationFrame(frame);
    // Only a new width moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reach, rtl, shift, wide, x]);

  useLayoutEffect(() => {
    if (jump.current === undefined) return;
    down.current?.scrollTo({ y: jump.current, animated: false });
    jump.current = undefined;
  }, [taller]);

  useImperativeHandle(handle, () => ({
    openColumns: openMenu,
    scrollToRow(index, animated = true) {
      const row = Math.max(0, Math.min(rowCount - 1, index));
      const top = topOf(row) - overRow(row);
      const to = Math.max(0, Math.min(top, track.size - high));
      down.current?.scrollTo({ y: to, animated: animated && Math.abs(to - y.position) <= high * NEARBY });
    },
    scrollToColumn(id, animated = true) {
      const index = middle.items.findIndex(({ column }) => column.id === id);
      if (index < 0) return;
      const from = Math.min(middle.track.offset(index), reach);
      sideways.current?.scrollTo({ x: rtl ? reach - from : from, animated: animated && Math.abs(from - x.position) <= wide * NEARBY });
    },
  }));

  // Another order or other rows begin at the top.
  const { sort, filters, search, groupBy } = grid;
  const before = useRef({ sort, filters, search, groupBy });
  useEffect(() => {
    const old = before.current;
    before.current = { sort, filters, search, groupBy };
    if (old.sort === sort && old.filters === filters && old.search === search && old.groupBy === groupBy) return;
    asked.current = -1;
    down.current?.scrollTo({ y: 0, animated: false });
  }, [sort, filters, search, groupBy]);
  // Opening a group finds nothing new.
  const found = useMemo(() => (reader ? allRows()?.length ?? rowCount : undefined), [allRows, reader, rowCount]);
  const said = useRef(found);
  useEffect(() => {
    if (found !== undefined && said.current !== undefined && said.current !== found) AccessibilityInfo.announceForAccessibility?.(fillCount(labels.rowsFound, found));
    said.current = found;
  }, [found, labels]);

  const { blocks: shown, columns: across } = drawn.current;
  const drawnLines = { first: shown.first * BLOCK, end: Math.min(shown.end * BLOCK, lines.count) };
  /** The rows in some blocks. */
  const rowsIn = ({ first, end }: Span): Span => {
    const last = Math.min(end * BLOCK, lines.count);
    if (lines.plain || last <= first * BLOCK) return { first: first * BLOCK, end: Math.max(first * BLOCK, last) };
    const from = lines.rowNear(first * BLOCK);
    // The nearest row may already be below the last line.
    const to = lines.rowNear(last - 1);
    return { first: Math.max(0, from), end: to < 0 ? 0 : lines.lineOf(to) < last ? to + 1 : to };
  };
  // The rest of the goal follows frame by frame.
  const missing = !covers(shown, goal.current.blocks) || !same(across, goal.current.columns) || (stale.current && calm.current);
  useEffect(() => {
    if (!missing) return undefined;
    const frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  });
  useLayoutEffect(() => {
    const rows = rowsIn(shown);
    onDraw?.({ rows, columns: across, ...(grid.remote && { load: loadsOf(rows, grid.placeAt) }) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onDraw, shown, across, rowCount, lines]);

  // Long texts near the screen are measured, those on it first.
  const measurer = useRef<MeasurerHandle<Row>>(null);
  const onMeasured = (rows: readonly Measured<Row>[]) => {
    const found: [number, number][] = [];
    for (const one of rows) {
      const height = Math.max(rowHeight, Math.ceil(one.height) + 1);
      known.rows.set(one.key, { ...one, height });
      if (one.index < rowCount && grid.keyAt(one.index) === one.key) found.push([lines.lineOf(one.index), height]);
    }
    settle(found);
    // The next ones, also when these changed nothing.
    if (found.length) redraw((count) => count + 1);
  };
  const wrapped = useRef({ onMeasured });
  wrapped.current = { onMeasured };
  useEffect(() => {
    if (!long.length || !size.width) return;
    const { first, end: last } = rowsIn(shown);
    const seen = lines.rowNear(track.at(y.position));
    const asked: Asked<Row>[] = [];
    const short: Measured<Row>[] = [];
    // From the top of the screen down, then what is above it.
    for (let step = 0; step < last - first && asked.length < MEASURED; step++) {
      const index = seen + step < last ? seen + step : last - 1 - step;
      if (index < first || index >= last) continue;
      const row = rowAt(index);
      const key = grid.keyAt(index);
      if (row === undefined || key === undefined) continue;
      const old = known.rows.get(key);
      if (old && old.row === row && old.by === longBy) continue;
      // No letter is wider than this: such a text surely fits one line.
      const fits = long.every(({ column, width }) => { if (column.source.renderCell) return false; const text = column.text(row); return !text.includes('\n') && text.length * look.fontSize * fontScale * 1.2 + 21 < width; });
      if (fits) short.push({ key, row, index, by: longBy, height: 0 });
      else asked.push({ key, row, index });
    }
    if (short.length) return wrapped.current.onMeasured(short);
    measurer.current?.ask(asked, longBy);
  });
  const onDetail = useCallback((key: RowKey, height: number) => detailed.current(key, height), []);
  const detailed = useRef((_key: RowKey, _height: number) => {});
  detailed.current = (key, height) => {
    if (known.details.get(key) === height) return;
    known.details.set(key, height);
    for (let line = drawnLines.first; line < drawnLines.end; line++) if (lines.kindAt(line) === 'detail' && grid.keyAt(lines.refAt(line)) === key) settle([[line, height]]);
  };
  const { groups } = grid;
  const toggles = useRef({ toggle: grid.toggleGroup, select: grid.toggleGroupRows });
  toggles.current = { toggle: grid.toggleGroup, select: grid.toggleGroupRows };
  /** Closing a group whose title is at the top: the title stays where it was pressed, and the next groups come up to it. */
  toggles.current.toggle = (id) => {
    const place = heldGroups.current.findIndex((group) => groups[group]?.id === id);
    if (place >= 0) {
      jump.current = y.position = track.offset(lines.titles!.line(heldGroups.current[place])) - place * rowHeight;
      setTaller((count) => count + 1);
    }
    grid.toggleGroup(id);
  };
  const onGroup = useMemo(() => ({ toggle: (id: string) => toggles.current.toggle(id), select: (id: string) => toggles.current.select(id) }), []);

  // Presses. The handlers stay the same objects, so nothing is drawn again for them.
  const [pressed, setPressed] = useState(-1);
  /** Where the grid is on the screen, from the last touch. */
  const origin = useRef({ x: 0, y: 0 });
  const view = useRef<View>(null);
  const locate = useCallback(() => view.current?.measure((_x, _y, _width, _height, left, top) => void (origin.current = { x: left ?? 0, y: top ?? 0 })), []);
  /** The column at a distance from the left side of the grid. */
  const columnAt = (left: number, row?: number): string | undefined => {
    const id = columnUnder(left);
    return id === undefined || row === undefined ? id : coverOf(row, id)?.id ?? id;
  };
  const columnUnder = (left: number): string | undefined => {
    const [one, other] = rtl ? [end, start] : [start, end];
    const across = rtl ? reach - Math.min(x.position, reach) : Math.min(x.position, reach);
    const [layer, inner] = left < one.track.size ? [one, left] : left >= size.width - other.track.size && other.track.size ? [other, left - size.width + other.track.size] : [middle, left - one.track.size + across];
    if (!layer.items.length) return undefined;
    const found = layer.items.find((each) => inner >= each.left && inner < each.left + each.width);
    // Beside the last one: the nearest.
    return (found ?? layer.items.reduce((near, each) => (Math.abs(each.left + each.width / 2 - inner) < Math.abs(near.left + near.width / 2 - inner) ? each : near))).column.id;
  };
  /** The cell of several columns that lies over a cell, if any. */
  const coverOf = (index: number, id: string): { id: string; left: number; width: number } | undefined => {
    const row = rowAt(index);
    const layer = [start, middle, end].find(({ items }) => items.some(({ column }) => column.id === id));
    if (row === undefined || !layer || !layer.items.some(({ column }) => column.source.span)) return undefined;
    const at = layer.items.findIndex(({ column }) => column.id === id);
    for (let from = 0; from <= at; from++) {
      const last = lastOf(layer, from, row);
      if (last < at || last === from) continue;
      return { id: layer.items[from].column.id, ...stretch(layer, from, last) };
    }
    return undefined;
  };
  const inRange = (index: number, column: string) => {
    const { range } = cells;
    const at = grid.columns.findIndex(({ id }) => id === column);
    return !!range && index >= range.top && index <= range.bottom && at >= range.left && at <= range.right;
  };
  const pick = (index: number, column: string) => {
    cells.commit(undefined, true);
    const { range, active } = cells;
    const several = !!range && (range.top !== range.bottom || range.left !== range.right);
    if (several && inRange(index, column)) openCells();
    else if (active?.row !== index || active.column !== column) cells.select({ row: index, column });
    else if (cells.canEdit(index, column)) cells.edit();
    else openCells();
  };
  const press = (index: number, column?: string) => {
    const row = rowAt(index);
    if (row === undefined) return;
    if (cells.on && column && !isOwn(column)) pick(index, column);
    if (selection === 'single' || (selection === 'multiple' && !onRowPress && !cells.on)) grid.toggleRow(index);
    onRowPress?.(row, index);
  };
  const hold = (index: number, column?: string) => {
    const row = rowAt(index);
    if (row === undefined) return;
    if (onRowLongPress) return onRowLongPress(row, index);
    if (!cells.on || !column || isOwn(column)) return;
    cells.commit(undefined, true);
    if (!inRange(index, column)) cells.select({ row: index, column });
    openCells();
  };
  const act = (index: number, column: string, name: string) => {
    if (name === 'menu') return hold(index, column);
    if (!cells.on) return press(index);
    // A screen reader goes to a cell itself: one press opens it.
    cells.select({ row: index, column });
    later.current = () => doing.current.pick(index, column);
    onRowPress?.(rowAt(index)!, index);
  };
  const later = useRef<(() => void) | undefined>();
  useEffect(() => {
    const run = later.current;
    later.current = undefined;
    run?.();
  });
  const toggleGroupAt = (index: number) => { const group = grid.groups[index]; if (group) toggles.current.toggle(group.id); };
  const doing = useRef({ press, pick, hold, act, columnAt, check: grid.toggleRow, branch: grid.toggleBranch, detail: grid.toggleDetail, group: toggleGroupAt, holds: false, cells: false });
  doing.current = { press, pick, hold, act, columnAt, check: grid.toggleRow, branch: grid.toggleBranch, detail: grid.toggleDetail, group: toggleGroupAt, holds: !!onRowLongPress || cells.on, cells: cells.on };
  const touch = useMemo<Touch & { end: () => void }>(() => {
    let look: ReturnType<typeof setTimeout> | undefined;
    let held: ReturnType<typeof setTimeout> | undefined;
    let open = false;
    let from = { x: 0, y: 0 };
    const cancel = () => {
      open = false;
      clearTimeout(look);
      clearTimeout(held);
      setPressed(-1);
    };
    const spot = (left: number, index: number) => (doing.current.cells ? doing.current.columnAt(left - origin.current.x, index) : undefined);
    const near = (left: number, top: number) => Math.abs(left - from.x) + Math.abs(top - from.y) <= SLIP;
    return {
      touch(left, top) {
        from = { x: left, y: top };
      },
      near,
      down(index, left, top) {
        cancel();
        open = true;
        from = { x: left, y: top };
        if (doing.current.cells) locate();
        // The cell gets a line around it, not the whole row a color.
        else look = setTimeout(() => setPressed(index), PRESS);
        if (!doing.current.holds) return;
        const due = Date.now() + HOLD;
        const wait = () => {
          // Late: the phone was busy, and may not have told yet that the finger is gone.
          if (Date.now() - due > LATE) return void (held = setTimeout(holding, LATE));
          holding();
        };
        const holding = () => {
          cancel();
          doing.current.hold(index, spot(left, index));
        };
        held = setTimeout(wait, HOLD);
      },
      move(left, top) {
        if (!near(left, top)) cancel();
      },
      up(index, left, top) {
        // A quick swipe where nothing can scroll may end without a single move.
        const real = open && near(left, top);
        cancel();
        if (real) doing.current.press(index, spot(left, index));
      },
      cancel,
      act: (index, column, name) => doing.current.act(index, column, name),
      check: (index) => doing.current.check(index),
      branch: (index) => doing.current.branch(index),
      detail: (index) => doing.current.detail(index),
      group: (index) => doing.current.group(index),
      end() {
        clearTimeout(look);
        clearTimeout(held);
      },
    };
  }, [locate]);
  useEffect(() => touch.end, [touch]);
  const touched = grid.tree || withDetails || selection !== 'none' || !!onRowPress || !!onRowLongPress || cells.on;

  // Pulling a corner of the range. Near an edge the grid scrolls on by itself.
  const [held, setHeld] = useState<CellRange | null>(null);
  const pull = {
    start(corner: Corner) {
      const { range } = cells;
      if (!range) return;
      const id = (at: number) => grid.columns[at].id;
      const [fixed, own] = corner === 'to' ? [{ row: range.top, column: id(range.left) }, { row: range.bottom, column: id(range.right) }] : [{ row: range.bottom, column: id(range.right) }, { row: range.top, column: id(range.left) }];
      setHeld(range);
      return { fixed, own };
    },
    to(fixed: { row: number; column: string }, left: number, top: number) {
      const row = Math.max(0, lines.rowNear(track.at(Math.max(0, Math.min(high - covered - 1, top - headerHeight)) + y.position)));
      const column = columnAt(Math.max(0, Math.min(size.width - 1, left)), row);
      const { range } = cells;
      if (!column || isOwn(column) || !range) return;
      const at = [grid.columns.findIndex(({ id }) => id === fixed.column), grid.columns.findIndex(({ id }) => id === column)];
      const same = range.top === Math.min(row, fixed.row) && range.bottom === Math.max(row, fixed.row) && range.left === Math.min(...at) && range.right === Math.max(...at);
      if (!same) cells.selectQuietly(fixed, { row, column });
    },
    /** Points to scroll in a millisecond, for a finger near an edge. */
    drift(left: number, top: number) {
      const push = (at: number, low: number, high: number) => (at < low + EDGE ? -1 : at > high - EDGE ? 1 : 0) * Math.min(1, (at < low + EDGE ? low + EDGE - at : at - high + EDGE) / EDGE) * 0.8;
      const [one] = rtl ? [end] : [start];
      const across = push(left, one.track.size, one.track.size + wide);
      return { x: reach ? (rtl ? -across : across) : 0, y: push(top - headerHeight, 0, high - covered) };
    },
    scroll(by: { x: number; y: number }) {
      const top = Math.max(0, Math.min(y.position + by.y, Math.max(0, track.size - high + covered)));
      const from = Math.max(0, Math.min(x.position + by.x, reach));
      if (by.y && top !== y.position) down.current?.scrollTo({ y: top, animated: false });
      if (by.x && from !== x.position) sideways.current?.scrollTo({ x: rtl ? reach - from : from, animated: false });
    },
    /** A point in the cell of a corner, seen from the grid. */
    pointOf({ row, column }: { row: number; column: string }) {
      const found = place(column);
      if (!found) return undefined;
      const { edge: side, grip, placed } = found;
      return { x: (grip === 'right' ? side - placed.width : side) + placed.width / 2, y: headerHeight + topOf(row) + tallnessOf(row) / 2 - y.position };
    },
    end: () => setHeld(null),
  };
  const pulls = useRef(pull);
  const gripActions = useMemo<GripActions & { stop: () => void }>(() => {
    let fixed: { row: number; column: string } | undefined;
    let away = { x: 0, y: 0 };
    let finger = { x: 0, y: 0 };
    let frame = 0;
    let time = 0;
    const apply = () => fixed && pulls.current.to(fixed, finger.x + away.x - origin.current.x, finger.y + away.y - origin.current.y);
    const drift = () => {
      const by = pulls.current.drift(finger.x - origin.current.x, finger.y - origin.current.y);
      frame = 0;
      if (!fixed || (!by.x && !by.y)) return;
      // As far as the time since the last step allows: a slow phone takes fewer, larger steps.
      const passed = Math.min(80, Date.now() - time);
      time = Date.now();
      pulls.current.scroll({ x: by.x * passed, y: by.y * passed });
      apply();
      frame = requestAnimationFrame(drift);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      fixed = undefined;
    };
    return {
      stop,
      start(corner, left, top) {
        stop();
        locate();
        const found = pulls.current.start(corner);
        const point = found && pulls.current.pointOf(found.own);
        if (!found || !point) return;
        finger = { x: left, y: top };
        // The handle is at the corner of its cell, and the finger is somewhere on it: count from the middle of the cell, at most.
        const near = (gap: number, most: number) => Math.max(-most, Math.min(most, gap));
        away = { x: near(point.x + origin.current.x - left, 24), y: near(point.y + origin.current.y - top, 24) };
        fixed = found.fixed;
      },
      move(left, top) {
        finger = { x: left, y: top };
        apply();
        if (!fixed || frame) return;
        time = Date.now();
        frame = requestAnimationFrame(drift);
      },
      end() {
        stop();
        pulls.current.end();
      },
    };
  }, [locate]);
  useEffect(() => gripActions.stop, [gripActions]);

  const anySelected = grid.selectedCount !== 0;
  const marksAt = (block: number) => {
    let marks = '';
    for (let line = block * BLOCK; line < Math.min((block + 1) * BLOCK, lines.count); line++) {
      if (lines.kindAt(line) !== 'row') { marks += '-'; continue; }
      const index = lines.refAt(line);
      const mark: Mark = anySelected && grid.isSelected(index) ? 's' : index === pressed ? 'p' : '-';
      marks += mark;
    }
    return marks;
  };

  // Resizing moves a line; the cells follow when the finger is lifted.
  const line = useRef(new Animated.Value(0)).current;
  const [pulling, setPulling] = useState<{ id: string; from: number; way: 1 | -1; low: number; high: number } | null>(null);
  const place = (id: string) => {
    for (const layer of [start, middle, end]) {
      const placed = layer.items.find(({ column }) => column.id === id);
      if (!placed) continue;
      // Pinned at the end, a column is pulled at its inner side: the other one is the edge of the screen.
      const grip: 'left' | 'right' = (layer === end) === rtl ? 'right' : 'left';
      const [first, last] = rtl ? [end, start] : [start, end];
      const base = layer === first ? 0 : layer === last ? size.width - last.track.size : first.track.size - (rtl ? reach - Math.min(x.position, reach) : x.position);
      return { placed, grip, edge: base + placed.left + (grip === 'right' ? placed.width : 0) };
    }
    return undefined;
  };
  pulls.current = pull;

  // The keyboard, as far as it is over the grid.
  const [covered, setCovered] = useState(0);
  const keyboard = useRef(0);
  const [opened, setOpened] = useState(0);
  const editing = cells.editing?.kind === 'text' ? cells.editing : null;
  const cover = useCallback(() => {
    if (!keyboard.current) return setCovered(0);
    view.current?.measureInWindow((_x, top, _width, height) => setCovered(Math.max(0, Math.round(top + height - keyboard.current))));
  }, []);
  useEffect(() => {
    const listeners = [
      Keyboard.addListener('keyboardDidShow', ({ endCoordinates }) => {
        keyboard.current = endCoordinates.screenY;
        cover();
        setOpened((times) => times + 1);
      }),
      Keyboard.addListener('keyboardDidHide', () => {
        keyboard.current = 0;
        cover();
      }),
    ];
    return () => listeners.forEach((listener) => listener.remove());
  }, [cover]);
  // Without its totals: they are under the keyboard first.
  const under = editing ? Math.max(0, covered - totalHeight) : 0;
  const { reveal } = cells;
  const bring = useRef((_moving: boolean) => {});
  bring.current = (moving) => {
    if (!reveal || !high) return;
    const over = overRow(reveal.row);
    const top = topOf(reveal.row) - over;
    // Of a row taller than the screen, its beginning.
    const tallness = Math.min(tallnessOf(reveal.row) + over, high - under);
    const free = high - under;
    const to = top < y.position ? top : top + tallness > y.position + free ? top + tallness - free : y.position;
    if (to !== y.position) down.current?.scrollTo({ y: Math.max(0, to), animated: moving && Math.abs(to - y.position) <= high });
    const index = middle.items.findIndex(({ column }) => column.id === reveal.column);
    if (index < 0) return;
    const from = middle.track.offset(index);
    const width = middle.track.itemSize(index);
    const left = from < x.position ? from : from + width > x.position + wide ? Math.min(from, from + width - wide) : x.position;
    const held = Math.max(0, Math.min(left, reach));
    if (held !== x.position) sideways.current?.scrollTo({ x: rtl ? reach - held : held, animated: moving && Math.abs(held - x.position) <= wide });
  };
  useEffect(() => bring.current(true), [reveal]);
  // The keyboard takes room from the rows: it is over them, or the page gets smaller for it. A `KeyboardAvoidingView` does that
  // slowly, and iOS scrolls only as far as the height of the moment allows: so again a little later.
  const room = editing ? high - under : 0;
  useEffect(() => {
    if (room <= 0) return undefined;
    // When the rows have their new end.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => bring.current(true));
    });
    const later = [200, 450].map((time) => setTimeout(() => bring.current(true), time));
    return () => {
      cancelAnimationFrame(frame);
      later.forEach(clearTimeout);
    };
  }, [room, opened]);

  const onTitles: TitleActions = {
    press: (id) => {
      grid.toggleSort(id);
    },
    hold: openMenu,
    checkAll: () => grid.selectAll(!grid.allSelected),
    resizeStart: (id) => {
      const found = place(id);
      if (!found) return;
      const { placed: { column, width }, grip, edge } = found;
      const way = grip === 'right' ? 1 : -1;
      const text = Math.min(scale, 2);
      line.setValue(edge);
      setPulling({ id, from: edge, way, low: column.minWidth * text - width, high: column.maxWidth * text - width });
    },
    resizeMove: (by) => {
      if (pulling) line.setValue(pulling.from + pulling.way * Math.max(pulling.low, Math.min(pulling.high, by * pulling.way)));
    },
    resizeEnd: (by) => {
      if (pulling && by !== false) {
        const found = place(pulling.id);
        if (found) grid.setWidth(pulling.id, (found.placed.width + by * pulling.way) / Math.min(scale, 2));
      }
      setPulling(null);
    },
  };
  const now = useRef(onTitles);
  now.current = onTitles;
  const actions = useMemo<TitleActions>(
    () => ({
      press: (id) => now.current.press(id),
      hold: (id) => now.current.hold(id),
      checkAll: () => now.current.checkAll(),
      resizeStart: (id) => now.current.resizeStart(id),
      resizeMove: (by) => now.current.resizeMove(by),
      resizeEnd: (by) => now.current.resizeEnd(by),
    }),
    [],
  );

  const [pulledDown, setPulledDown] = useState(false);
  const refresh = () => {
    const answer = onRefresh?.();
    if (!answer || typeof answer.then !== 'function') return;
    setPulledDown(true);
    const done = () => alive.current && setPulledDown(false);
    answer.then(done, done);
  };

  const believed = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(believed.current), []);
  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const take = () => {
      cover();
      setSize((old) => (old.width === layout.width && old.height === layout.height ? old : { width: layout.width, height: layout.height }));
    };
    clearTimeout(believed.current);
    // On Android a `KeyboardAvoidingView` takes the room for the keyboard twice for a moment. Rows for a page without a height, and
    // scrolling in it, would be wrong right after: it counts when it stays.
    if (editing && layout.height < headerHeight + totalHeight + rowHeight) believed.current = setTimeout(take, 300);
    else take();
  };

  const nameOf = useMemo(() => {
    const [name] = grid.columns;
    return (row: Row) => (name ? name.text(row) : '');
  }, [grid.columns]);
  // Said by a screen reader only: without one, more rows draw nothing again.
  const counted = reader ? rowCount : 0;
  const withMenu = cells.on;
  const { tree, branchAt, isDetailOpen, hasDetail: canOpen, groupText: totalOf } = grid;
  const titleCheck = start.items.some(({ column }) => column.id === CHECK) ? CHECK_WIDTH : 0;
  // Not wider than the pinned columns, or it would cover half of a number beside them.
  const beside = start.track.size - titleCheck;
  const titleWidth = beside >= 100 ? beside : Math.min(170 * Math.min(scale, 1.5), size.width * 0.6);
  // Without pinned columns the title lies over the first one, whose own text would look out behind it.
  const underTitle = beside >= 100 ? undefined : grid.columns[0]?.id;
  const groupText = useCallback((id: string, column: string) => (column === underTitle ? '' : totalOf(id, column)), [underTitle, totalOf]);
  const share = useMemo(() => {
    const all = { rowAt, height: rowHeight, look, striped, touch: touched || groups.length ? touch : undefined, reader: reader ? { labels, count: counted, actions: withMenu ? [{ name: 'activate' }, { name: 'menu', label: labels.cellMenu }] : [{ name: 'activate' }] } : undefined, selectLabel: labels.selectRow, openLabel: labels.openRow, closeLabel: labels.closeRow, nameOf,
      kindAt: lines.kindAt, refAt: lines.refAt, tall, paintRow: painters?.row, branchAt: tree ? branchAt : undefined, detailAt: withDetails ? (index: number) => (canOpen(index) ? isDetailOpen(index) : undefined) : undefined, groupText: (index: number, id: string) => groupText(groups[index]?.id, id) };
    const of = (layer: Layer<Row>, most: number): RowShare<Row> => ({ ...all, layer, most });
    return { start: of(start, start.track.count), middle: of(middle, columnsDrawn), end: of(end, end.track.count) };
  }, [columnsDrawn, end, labels, look, middle, nameOf, reader, counted, rowAt, rowHeight, start, striped, touch, touched, withMenu, lines, tall, painters, tree, branchAt, withDetails, canOpen, isDetailOpen, groups, groupText]);

  const drawnRows = rowsIn(shown);
  const topAt = (block: number) => blocks.offset(block);
  const heightsAt = track.even ? undefined : (block: number) => Array.from({ length: Math.min(BLOCK, lines.count - block * BLOCK) }, (_, at) => track.itemSize(block * BLOCK + at)).join(' ');
  /** Cells drawn as one, among the rows that are drawn. */
  const tilesOf = (layer: Layer<Row>): Tile<Row>[] => {
    const tiles: Tile<Row>[] = [];
    layer.items.forEach((placed, at) => {
      const { column, left, width } = placed;
      const { span, mergeRows } = column.source;
      if (!span && !mergeRows) return;
      if (span) {
        for (let index = drawnRows.first; index < drawnRows.end; index++) {
          const row = rowAt(index);
          if (row === undefined) continue;
          const last = lastOf(layer, at, row);
          if (last === at) continue;
          const color = anySelected && grid.isSelected(index) ? colors.selected : index === pressed ? colors.pressed : painters?.row?.(row)?.style.backgroundColor ?? (striped && index % 2 ? colors.stripe : colors.background);
          const { left: from, width: wide$ } = stretch(layer, at, last);
          tiles.push({ key: `${column.id}/${index % (blocksDrawn * BLOCK)}`, placed, left: from, width: wide$, top: topOf(index), height: tallnessOf(index), row, index, rowHeight: tallnessOf(index), color });
        }
        return;
      }
      const alike = (above: Row, below: Row) => { if (typeof mergeRows === 'function') return mergeRows(above, below); const text = column.text(above); return text !== '' && text === column.text(below); };
      let first = drawnRows.first;
      for (let index = first + 1; index <= drawnRows.end; index++) {
        const [above, below] = [rowAt(index - 1), index < drawnRows.end ? rowAt(index) : undefined];
        if (above !== undefined && below !== undefined && lines.lineOf(index) === lines.lineOf(index - 1) + 1 && alike(above, below)) continue;
        if (index - first > 1) {
          const row = rowAt(first)!;
          tiles.push({ key: `${column.id}/${grid.keyAt(first)}`, placed, left, width, top: topOf(first), height: bottomOf(index - 1) - topOf(first), row, index: first, rowHeight: tallnessOf(first), color: colors.background });
        }
        first = index;
      }
    });
    return tiles;
  };
  const over = (layer: Layer<Row>) => { const tiles = tilesOf(layer); return tiles.length > 0 && <Tiles tiles={tiles} sunk={sunk} tall={tall} />; };
  const wideOf = (row: number, id: string) => coverOf(row, id);
  const ranged = (layer: Layer<Row>) =>
    cells.range && cells.active && !editing && <RangeView layer={layer} columns={grid.columns} range={cells.range} active={cells.active} rows={drawnRows} topOf={topOf} bottomOf={bottomOf} wideOf={wideOf} look={look} rtl={rtl} grips={gripActions} held={held} testID={testID} />;
  const edge = (side: 'left' | 'right') => <View style={[styles.edge, { backgroundColor: colors.edge }, side === 'left' ? styles.edgeRight : styles.edgeLeft]} />;
  const pinned = (part: 'start' | 'end', side: 'left' | 'right') => {
    const { layer } = share[part];
    if (!layer.track.count) return null;
    return (
      <View style={{ width: layer.track.size, height: track.size }}>
        <Blocks share={share[part]} blocks={shown} mostBlocks={blocksDrawn} spanAt={() => layer.whole} marksAt={marksAt} topAt={topAt} heightsAt={heightsAt} />
        <ColumnLines layer={layer} span={layer.whole} height={track.size} color={colors.border} />
        {over(layer)}
        {edge(side)}
        {ranged(layer)}
      </View>
    );
  };
  const parts = { start, end };
  const [first, last] = rtl ? (['end', 'start'] as const) : (['start', 'end'] as const);
  /** A line that stays above or below the rows, and moves sideways with them. */
  const band = (height: number, style: object, draw: (layer: Layer<Row>, span: Span) => ReactNode) => {
    const outer = (layer: Layer<Row>, side: 'left' | 'right') =>
      layer.track.count > 0 && (
        <View style={{ width: layer.track.size, height }}>
          {draw(layer, layer.whole)}
          {edge(side)}
        </View>
      );
    return (
      <View style={[styles.band, { height, backgroundColor: colors.surface, borderColor: colors.border }, style]}>
        {outer(parts[first], 'left')}
        <View style={styles.clip}>
          <Animated.View style={[{ width: middle.track.size, height }, titlesMove]}>{draw(middle, across)}</Animated.View>
        </View>
        {outer(parts[last], 'right')}
      </View>
    );
  };
  const titles = (layer: Layer<Row>, span: Span) =>
    layer.items.slice(span.first, span.end).map((placed) => {
      const { id, source } = placed.column;
      const at = sort.findIndex((rule) => rule.id === id);
      return (
        <Title
          key={id}
          placed={placed}
          height={headerHeight}
          look={look}
          rtl={rtl}
          labels={labels}
          actions={actions}
          sorted={at < 0 ? undefined : sort[at].descending ? 'down' : 'up'}
          place={at >= 0 && sort.length > 1 ? at + 1 : undefined}
          filtered={id in filters}
          sortable={grid.can.sort && source.sortable !== false}
          menu={menu}
          grip={(layer === end) === rtl ? 'right' : 'left'}
          checked={id === CHECK && (!grid.remote || grid.selectsServer) ? (grid.allSelected ? 'all' : anySelected ? 'some' : 'none') : undefined}
        />
      );
    });

  const button = (label: string, run: () => void) => (
    <Pressable onPress={run} accessibilityRole="button" style={[styles.button, { backgroundColor: colors.primary, borderRadius: look.radius }]}>
      <Text style={{ color: colors.onPrimary, fontSize: 15, ...look.bold }}>{label}</Text>
    </Pressable>
  );
  const words = (text: string, color: string = colors.mutedText) => <Text style={{ color, fontSize: 15, textAlign: 'center', ...look.font }}>{text}</Text>;
  const wait = <ActivityIndicator color={colors.primaryText} accessibilityLabel={labels.loading} />;
  const narrowed = !!search || grid.activeFilters > 0;
  let state: ReactNode = null;
  if (error && !lines.count) state = <>{words((typeof error === 'string' ? error : error.message) || labels.error, colors.dangerText)}{onRetry && button(labels.retry, onRetry)}</>;
  else if (loading && !lines.count) state = wait;
  else if (!lines.count) state = narrowed ? <>{words(labels.nothingFound)}{button(labels.clearFilters, grid.clearFilters)}</> : renderEmpty ? renderEmpty() : words(labels.empty);
  const more$ = ending === 'busy' || loadingMore ? wait : ending === 'failed' ? (
    <>
      {words(labels.moreFailed, colors.dangerText)}
      {button(labels.retry, () => {
        asked.current = -1;
        setEnding('idle');
      })}
    </>
  ) : null;
  // The field is above the scrollers: in one of them it would go away with its column, and the keyboard with it.
  const flows = useMemo(() => ({ down: { translateY: Animated.multiply(sunk, -1) }, across: { translateX: Animated.multiply(shift, -1) } }), [shift, sunk]);
  let field: ReactNode = null;
  const typed = editing && grid.columns.find(({ id }) => id === editing.column);
  if (editing && typed) {
    const layer = [start, middle, end].find(({ items }) => items.some(({ column }) => column.id === typed.id)) ?? middle;
    const { left, width, tallText } = layer.items.find(({ column }) => column.id === typed.id)!;
    const cover = coverOf(editing.row, typed.id);
    const [one, other] = rtl ? [end, start] : [start, end];
    const room = layer === middle ? { left: one.track.size, width: wide } : layer === one ? { left: 0, width: one.track.size } : { left: size.width - other.track.size, width: other.track.size };
    field = (
      <View style={[styles.room, room]}>
        <Animated.View style={[styles.room, { left: 0, width: layer.track.size, height: track.size, transform: layer === middle ? [flows.down, flows.across] : [flows.down] }]}>
          <Editor cells={cells} editing={editing} column={typed} box={{ left: (cover?.left ?? left) - 1, top: topOf(editing.row) - 1, width: (cover?.width ?? width) + 1, height: tallnessOf(editing.row) + 1 }} lines={typed.source.wrap ? (tallText as { lineHeight: number; paddingTop: number }) : undefined} look={look} rtl={rtl} testID={testID} />
        </Animated.View>
      </View>
    );
  }
  // Titles of groups and open details, among the lines that are drawn.
  const above: ReactNode[] = [];
  if (!lines.plain && size.width) {
    for (let line = drawnLines.first; line < drawnLines.end; line++) {
      const kind = lines.kindAt(line);
      const index = lines.refAt(line);
      if (kind === 'group') {
        const group = groups[index];
        const title = grid.allColumns.find(({ id }) => id === group.columnId)?.title ?? '';
        above.push(<GroupTitle key={`g${group.id}`} group={group} title={title} open={grid.isGroupOpen(group.id)} top={track.offset(line)} height={rowHeight} width={titleWidth} check={titleCheck} selected={titleCheck ? grid.groupSelected(group.id) : 'none'} look={look} labels={labels} onToggle={onGroup.toggle} onSelect={onGroup.select} testID={testID && `${testID}-group`} />);
      } else if (kind === 'detail' && renderDetail) {
        const row = rowAt(index);
        const key = grid.keyAt(index);
        if (row !== undefined && key !== undefined) above.push(<Detail key={`d${key}`} id={key} top={track.offset(line)} width={size.width} height={detailHeight} look={look} onHeight={onDetail} testID={testID && `${testID}-detail`}>{renderDetail(row, index)}</Detail>);
      }
    }
  }
  // The titles held at the top. They are among the rows, so that a finger on them still scrolls, and the phone moves them.
  const held$ = heldGroups.current.flatMap((index, place) => {
    const group = groups[index];
    const { titles } = lines;
    // From here on the end of the group takes its title along.
    const until = group && titles ? track.offset(titles.end(index) - 1) + track.itemSize(titles.end(index) - 1) - (place + 1) * rowHeight : 0;
    if (!group || until <= 0) return [];
    // A point higher, below the title before it: the phone rounds both places, and a row would look through the gap.
    const top = place * rowHeight - 1;
    const title = grid.allColumns.find(({ id }) => id === group.columnId)?.title ?? '';
    return [
      <Animated.View key={`h${group.id}`} collapsable={false} testID={testID && `${testID}-held`} style={[styles.held, { width: size.width, height: rowHeight + 1, backgroundColor: colors.surface, transform: [{ translateY: sunk.interpolate({ inputRange: [0, until], outputRange: [top, until + top], extrapolate: 'clamp' }) }] }]}>
        <Still onPress={() => onGroup.toggle(group.id)} style={styles.fill}>
          {band(rowHeight, styles.heldLine, (layer, span) => (
            <>
              <ColumnLines layer={layer} span={span} height={rowHeight} color={colors.border} />
              <Texts layer={layer} span={span} height={rowHeight - 1} fontScale={fontScale} look={look} textAt={(id) => groupText(group.id, id)} />
            </>
          ))}
        </Still>
        <GroupTitle still group={group} title={title} open top={1} height={rowHeight} width={titleWidth} check={titleCheck} selected={titleCheck ? grid.groupSelected(group.id) : 'none'} look={look} labels={labels} onToggle={onGroup.toggle} onSelect={onGroup.select} />
      </Animated.View>,
    ];
  }).reverse();
  const firstText = grid.columns[0]?.id;
  const totalAt = (id: string) => grid.totalText(id) || (id === firstText ? labels.total : '');

  return (
    <View ref={view} collapsable={false} style={styles.grid} testID={testID} onLayout={measure}>
      {hardwareKeys && cells.active && !editing && !reader && <Keys cells={cells} testID={testID} />}
      {band(headerHeight, styles.header, titles)}
      {/* With no height, Android takes the focus from the field. A `KeyboardAvoidingView` leaves none for a moment. */}
      <View style={[styles.fill, editing && { minHeight: rowHeight }]}>
        {size.width > 0 && (
          <View style={styles.empty}>
            <Animated.View style={linesMove}>
              {Array.from({ length: behind }, (_, index) => (
                <View key={index} style={{ height: rowHeight, borderBottomWidth: 1, borderColor: colors.border }} />
              ))}
            </Animated.View>
          </View>
        )}
        {size.width > 0 && (
          <Animated.ScrollView
            ref={down}
            style={styles.fill}
            onScroll={scrolledDown}
            scrollEventThrottle={1}
            nestedScrollEnabled
            alwaysBounceVertical={!!onRefresh}
            keyboardShouldPersistTaps="handled"
            // The keyboard of the search would cover the last rows and the totals.
            keyboardDismissMode="on-drag"
            indicatorStyle={look.dark ? 'white' : 'black'}
            refreshControl={onRefresh ? <RefreshControl refreshing={refreshing ?? pulledDown} onRefresh={refresh} tintColor={colors.primaryText} colors={[colors.primary]} progressBackgroundColor={colors.raised} /> : undefined}
            testID={testID && `${testID}-rows`}
          >
            <View style={[styles.body, { height: track.size, marginBottom: under }]}>
              {pinned(first, 'left')}
              <Animated.ScrollView
                ref={sideways}
                horizontal
                onContentSizeChange={rtl ? () => aligned.current() : undefined}
                style={{ width: wide, height: track.size }}
                onScroll={scrolledSideways}
                scrollEventThrottle={1}
                showsHorizontalScrollIndicator={false}
                scrollsToTop={false}
                keyboardShouldPersistTaps="handled"
                testID={testID && `${testID}-columns`}
              >
                <View style={{ width: middle.track.size, height: track.size }}>
                  <Blocks share={share.middle} blocks={shown} mostBlocks={blocksDrawn} spanAt={(index) => spans.current.get(index) ?? across} marksAt={marksAt} topAt={topAt} heightsAt={heightsAt} />
                  <ColumnLines layer={middle} span={across} height={track.size} color={colors.border} />
                  {over(middle)}
                  {ranged(middle)}
                </View>
              </Animated.ScrollView>
              {pinned(last, 'right')}
              {above}
              {held$}
            </View>
            {more$ && <View style={[styles.more, { backgroundColor: colors.background }]}>{more$}</View>}
          </Animated.ScrollView>
        )}
        {field}
        {state && <View style={[styles.state, { direction: rtl ? 'rtl' : 'ltr', bottom: covered }]} accessibilityLiveRegion="polite">{state}</View>}
      </View>
      {totalHeight > 0 && band(totalHeight, styles.totals, (layer, span) => <Texts layer={layer} span={span} height={totalHeight - 1} fontScale={fontScale} look={look} textAt={totalAt} />)}
      {cells.on && <NoticeBar cells={cells} look={look} labels={labels} error={editing?.error} bottom={Math.max(totalHeight, editing ? covered : 0)} />}
      {long.length > 0 && <Measurer key={longBy} ref={measurer} items={long} done={onMeasured} />}
      {pulling && <Animated.View style={[styles.guide, { backgroundColor: colors.primary, transform: [{ translateX: line }] }]} />}
    </View>
  );
}

/** Rows next to each other on the server, among those that are drawn. */
function loadsOf({ first, end }: Span, placeAt: (index: number) => { index: number; parent?: unknown }): LoadSpan[] {
  const loads: LoadSpan[] = [];
  for (let row = first; row < end; row++) {
    const { index, parent } = placeAt(row);
    const last = loads[loads.length - 1];
    if (last && last.end === index && last.parent === parent) last.end++;
    else loads.push({ first: index, end: index + 1, ...(parent !== undefined && { parent }) });
  }
  return loads;
}

const fillCount = (label: string, count: number) => label.replace('{count}', String(count));

const styles = StyleSheet.create({
  grid: { flex: 1, overflow: 'hidden', direction: 'ltr' },
  room: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden', pointerEvents: 'box-none' },
  band: { flexDirection: 'row', zIndex: 1 },
  header: { borderBottomWidth: 1 },
  totals: { borderTopWidth: 1 },
  held: { position: 'absolute', left: 0, top: 0, zIndex: 2, paddingTop: 1, overflow: 'hidden' },
  heldLine: { borderBottomWidth: 1 },
  clip: { flex: 1, overflow: 'hidden' },
  fill: { flex: 1 },
  body: { flexDirection: 'row' },
  empty: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden', pointerEvents: 'none' },
  state: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12, pointerEvents: 'box-none' },
  more: { minHeight: 56, padding: 12, gap: 10, alignItems: 'center', justifyContent: 'center' },
  button: { minHeight: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  edge: { position: 'absolute', top: 0, bottom: 0, width: 1, pointerEvents: 'none' },
  edgeLeft: { left: 0 },
  edgeRight: { right: 0 },
  guide: { position: 'absolute', top: 0, bottom: 0, left: -1, width: 2, zIndex: 2, pointerEvents: 'none' },
});
