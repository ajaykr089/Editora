import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, I18nManager, Keyboard, Pressable, RefreshControl, ScrollView, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent, type ScrollEvent } from 'react-native';
import { BLOCK, Blocks, CHECK, ColumnLines, layerOf, type Layer, type Mark, type RowShare, type Touch } from './cells';
import { Editor, Keys, NoticeBar, RangeView, type Corner, type GripActions } from './editor';
import { covers, evenTrack, mostIn, nextGoal, spanOf, stepTo, type Span } from './geometry';
import { Texts, Title, type TitleActions } from './header';
import type { Look } from './theme';
import type { CellRange } from './useCells';
import type { DataGridState, GridColumn } from './useDataGrid';

/** The rows and columns that exist as views. Columns count without the pinned ones. */
export interface DrawnWindow {
  rows: Span;
  columns: Span;
}

export interface DataGridHandle {
  /** A jump is animated unless it is longer than a few screens. */
  scrollToRow(index: number, animated?: boolean): void;
  scrollToColumn(id: string, animated?: boolean): void;
  /** Opens the list of columns, or the menu of one. */
  openColumns(id?: string): void;
}

export interface TableProps<Row> {
  /** Height of a row at the normal text size. It grows with the text. Default 44. */
  rowHeight?: number;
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
function fit<Row>(columns: readonly GridColumn<Row>[], checks: boolean, screen: number, scale: number, pins: boolean) {
  const sized: Sized<Row>[] = columns.map((column) => ({ column, width: Math.round(column.width * scale) }));
  if (checks) sized.unshift({ column: { id: CHECK, title: '', width: CHECK_WIDTH, minWidth: CHECK_WIDTH, maxWidth: CHECK_WIDTH, resized: true, hidden: false, pin: 'start', align: 'center', text: () => '', source: { id: CHECK } }, width: CHECK_WIDTH });
  const at = (pin: 'start' | 'end') => (pins ? sized.filter(({ column }) => column.pin === pin) : []);
  let start = at('start');
  let end = at('end');
  if (screen) {
    // The ones farthest inside go first, the checkboxes last.
    while (lengthOf(start) + lengthOf(end) > screen - ROOM && end.length) end = end.slice(1);
    while (lengthOf(start) > screen - ROOM && start.length > (checks ? 1 : 0)) start = start.slice(0, -1);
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
  { grid, look, menu, openMenu, openCells, hardwareKeys, rowHeight: baseRow = 44, headerHeight: baseHeader = 44, striped = false, loading, error, onRetry, onRefresh, refreshing, onEndReached, loadingMore, renderEmpty, onRowPress, onRowLongPress, onScroll, onDraw, testID, handle }: Inner<Row> & { handle?: Ref<DataGridHandle> },
) {
  const { count: rowCount, rowAt, selection, selected, labels, cells } = grid;
  const { colors } = look;
  const rtl = I18nManager.isRTL;
  const { fontScale = 1 } = useWindowDimensions();
  const scale = Math.max(1, fontScale);
  const rowHeight = Math.round(baseRow * scale);
  const headerHeight = Math.round(baseHeader * scale);
  const totalHeight = grid.hasTotals && rowCount ? rowHeight : 0;
  const reader = useReader();
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Pinned columns are for the eye. A screen reader goes through one part after the other, and would read them apart from their rows.
  const { start, middle, end } = useMemo(() => {
    const sizes = { rowHeight, fontScale, rtl };
    const parts = fit(grid.columns, selection === 'multiple', size.width, Math.min(scale, 2), !reader);
    return { start: layerOf(parts.start, sizes, look), middle: layerOf(parts.middle, sizes, look), end: layerOf(parts.end, sizes, look) };
  }, [fontScale, grid.columns, look, reader, rowHeight, rtl, scale, selection, size.width]);
  const track = useMemo(() => evenTrack(rowCount, rowHeight), [rowCount, rowHeight]);
  const blocks = useMemo(() => evenTrack(Math.ceil(track.count / BLOCK), rowHeight * BLOCK), [track, rowHeight]);

  const wide = Math.max(0, size.width - start.track.size - end.track.size);
  const tall = Math.max(0, size.height - headerHeight - totalHeight);
  const reach = Math.max(0, middle.track.size - wide);

  const y = useRef(new Axis()).current;
  const x = useRef(new Axis()).current;
  const [, redraw] = useState(0);
  const drawn = useRef({ blocks: NONE, columns: NONE });
  const goal = useRef({ blocks: NONE, columns: NONE });
  /** The columns each block has; blocks off the screen may be behind. */
  const spans = useRef(new Map<number, Span>());
  const stale = useRef(false);
  const calm = useRef(true);
  const lastTop = useRef(0);

  const spareRows = Math.max(rowHeight * 6, tall * 1.5);
  const spareColumns = Math.max(160, wide / 2);
  const blocksDrawn = useMemo(() => (tall ? mostIn(blocks, tall + spareRows * 2) : 0), [blocks, tall, spareRows]);
  const columnsDrawn = useMemo(() => (wide ? mostIn(middle.track, wide + spareColumns * 2) : 0), [middle, wide, spareColumns]);
  const update = (cells: number) => {
    const top = Math.min(y.position, Math.max(0, track.size - tall));
    const left = Math.min(x.position, reach);
    const wanted = (goal.current = {
      blocks: nextGoal(blocks, goal.current.blocks, top, tall, blocksDrawn, y.speed, spareRows),
      columns: nextGoal(middle.track, goal.current.columns, left, wide, columnsDrawn, x.speed, spareColumns),
    });
    const rush = Math.abs(y.speed) > RUSH;
    const visible = spanOf(middle.track, left, wide);
    const inRow = (rush ? visible.end - visible.first : columnsDrawn) + start.track.count + end.track.count;
    const seen = spanOf(blocks, top, tall);
    // Fast enough to keep up: a slow phone sends fewer events with longer ways between them.
    const passed = Math.abs(top - lastTop.current) / (rowHeight * BLOCK);
    lastTop.current = top;
    const old = drawn.current.blocks;
    const next = stepTo(old.end > blocks.count ? NONE : old, wanted.blocks, seen, cells && Math.ceil(Math.max(1, cells / Math.max(1, inRow * BLOCK), passed * 1.5)), y.speed < 0);
    const across = stepTo(drawn.current.columns.end > middle.track.count ? NONE : drawn.current.columns, wanted.columns, visible, cells && 1, x.speed < 0);
    let changed = !same(next, drawn.current.blocks) || !same(across, drawn.current.columns);
    drawn.current = { blocks: next, columns: across };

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
    if (!onEndReached || !tall || !rowCount || loading || error) return;
    if (asked.current === rowCount || track.size - y.position - tall > tall * 1.5) return;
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
  const latest = useRef({ more, onScroll, reach, wide, askMore });
  latest.current = { more, onScroll, reach, wide, askMore };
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
      draw();
    }, STILL);
  }, [draw, x, y]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const sunk = useRef(new Animated.Value(0)).current;
  const scrolledDown = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y: sunk } } }], {
        useNativeDriver: true,
        listener: (event: ScrollEvent) => {
          y.move(Math.max(0, event.nativeEvent.contentOffset.y));
          moved();
        },
      }),
    [moved, sunk, y],
  );
  // Behind the rows, and seen where a fast fling is ahead of them.
  const linesMove = useMemo(() => ({ transform: [{ translateY: Animated.multiply(Animated.modulo(sunk, rowHeight), -1) }] }), [rowHeight, sunk]);
  const lines = Math.min(rowCount, Math.ceil(tall / rowHeight) + 1);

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
          x.move(Math.max(0, rtl ? latest.current.reach - left : left));
          moved();
        },
      }),
    [moved, rtl, shift, x],
  );
  const titlesMove = useMemo(() => ({ transform: [{ translateX: Animated.multiply(shift, -1) }] }), [shift]);

  const down = useRef<ScrollView>(null);
  const sideways = useRef<ScrollView>(null);
  // From right to left the grid begins at the far end, and stays where it was when its width changes.
  const align = () => {
    if (!rtl || !wide) return;
    const left = reach - Math.min(x.position, reach);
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

  useImperativeHandle(handle, () => ({
    openColumns: openMenu,
    scrollToRow(index, animated = true) {
      const top = track.offset(Math.max(0, Math.min(track.count - 1, index)));
      const to = Math.max(0, Math.min(top, track.size - tall));
      down.current?.scrollTo({ y: to, animated: animated && Math.abs(to - y.position) <= tall * NEARBY });
    },
    scrollToColumn(id, animated = true) {
      const index = middle.items.findIndex(({ column }) => column.id === id);
      if (index < 0) return;
      const from = Math.min(middle.track.offset(index), reach);
      sideways.current?.scrollTo({ x: rtl ? reach - from : from, animated: animated && Math.abs(from - x.position) <= wide * NEARBY });
    },
  }));

  // Another order or other rows begin at the top.
  const { sort, filters, search } = grid;
  const before = useRef({ sort, filters, search });
  useEffect(() => {
    const old = before.current;
    before.current = { sort, filters, search };
    if (old.sort === sort && old.filters === filters && old.search === search) return;
    asked.current = -1;
    down.current?.scrollTo({ y: 0, animated: false });
  }, [sort, filters, search]);
  const said = useRef(rowCount);
  useEffect(() => {
    if (reader && said.current !== rowCount) AccessibilityInfo.announceForAccessibility?.(fillCount(labels.rowsFound, rowCount));
    said.current = rowCount;
  }, [labels, reader, rowCount]);

  const { blocks: shown, columns: across } = drawn.current;
  // The rest of the goal follows frame by frame.
  const missing = !same(shown, goal.current.blocks) || !same(across, goal.current.columns) || (stale.current && calm.current);
  useEffect(() => {
    if (!missing) return undefined;
    const frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  });
  useLayoutEffect(() => {
    onDraw?.({ rows: { first: shown.first * BLOCK, end: Math.min(shown.end * BLOCK, rowCount) }, columns: across });
  }, [onDraw, shown, across, rowCount]);

  // Presses. The handlers stay the same objects, so nothing is drawn again for them.
  const [pressed, setPressed] = useState(-1);
  /** Where the grid is on the screen, from the last touch. */
  const origin = useRef({ x: 0, y: 0 });
  const view = useRef<View>(null);
  const locate = useCallback(() => view.current?.measure((_x, _y, _width, _height, left, top) => void (origin.current = { x: left ?? 0, y: top ?? 0 })), []);
  /** The column at a distance from the left side of the grid. */
  const columnAt = (left: number): string | undefined => {
    const [one, other] = rtl ? [end, start] : [start, end];
    const across = rtl ? reach - Math.min(x.position, reach) : Math.min(x.position, reach);
    const [layer, inner] = left < one.track.size ? [one, left] : left >= size.width - other.track.size && other.track.size ? [other, left - size.width + other.track.size] : [middle, left - one.track.size + across];
    if (!layer.items.length) return undefined;
    const found = layer.items.find((each) => inner >= each.left && inner < each.left + each.width);
    // Beside the last one: the nearest.
    return (found ?? layer.items.reduce((near, each) => (Math.abs(each.left + each.width / 2 - inner) < Math.abs(near.left + near.width / 2 - inner) ? each : near))).column.id;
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
    if (cells.on && column && column !== CHECK) pick(index, column);
    if (selection === 'single' || (selection === 'multiple' && !onRowPress && !cells.on)) grid.toggleRow(index);
    onRowPress?.(row, index);
  };
  const hold = (index: number, column?: string) => {
    const row = rowAt(index);
    if (row === undefined) return;
    if (onRowLongPress) return onRowLongPress(row, index);
    if (!cells.on || !column || column === CHECK) return;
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
  const doing = useRef({ press, pick, hold, act, columnAt, check: grid.toggleRow, holds: false, cells: false });
  doing.current = { press, pick, hold, act, columnAt, check: grid.toggleRow, holds: !!onRowLongPress || cells.on, cells: cells.on };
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
    const spot = (left: number) => (doing.current.cells ? doing.current.columnAt(left - origin.current.x) : undefined);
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
          doing.current.hold(index, spot(left));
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
        if (real) doing.current.press(index, spot(left));
      },
      cancel,
      act: (index, column, name) => doing.current.act(index, column, name),
      check: (index) => doing.current.check(index),
      end() {
        clearTimeout(look);
        clearTimeout(held);
      },
    };
  }, [locate]);
  useEffect(() => touch.end, [touch]);
  const touched = selection !== 'none' || !!onRowPress || !!onRowLongPress || cells.on;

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
      const row = Math.max(0, Math.min(rowCount - 1, Math.floor((Math.max(0, Math.min(tall - covered - 1, top - headerHeight)) + y.position) / rowHeight)));
      const column = columnAt(Math.max(0, Math.min(size.width - 1, left)));
      const { range } = cells;
      if (!column || column === CHECK || !range) return;
      const at = [grid.columns.findIndex(({ id }) => id === fixed.column), grid.columns.findIndex(({ id }) => id === column)];
      const same = range.top === Math.min(row, fixed.row) && range.bottom === Math.max(row, fixed.row) && range.left === Math.min(...at) && range.right === Math.max(...at);
      if (!same) cells.selectQuietly(fixed, { row, column });
    },
    /** Points to scroll in a millisecond, for a finger near an edge. */
    drift(left: number, top: number) {
      const push = (at: number, low: number, high: number) => (at < low + EDGE ? -1 : at > high - EDGE ? 1 : 0) * Math.min(1, (at < low + EDGE ? low + EDGE - at : at - high + EDGE) / EDGE) * 0.8;
      const [one] = rtl ? [end] : [start];
      const across = push(left, one.track.size, one.track.size + wide);
      return { x: reach ? (rtl ? -across : across) : 0, y: push(top - headerHeight, 0, tall - covered) };
    },
    scroll(by: { x: number; y: number }) {
      const top = Math.max(0, Math.min(y.position + by.y, Math.max(0, track.size - tall + covered)));
      const from = Math.max(0, Math.min(x.position + by.x, reach));
      if (by.y && top !== y.position) down.current?.scrollTo({ y: top, animated: false });
      if (by.x && from !== x.position) sideways.current?.scrollTo({ x: rtl ? reach - from : from, animated: false });
    },
    /** A point in the cell of a corner, seen from the grid. */
    pointOf({ row, column }: { row: number; column: string }) {
      const found = place(column);
      if (!found) return undefined;
      const { edge: side, grip, placed } = found;
      return { x: (grip === 'right' ? side - placed.width : side) + placed.width / 2, y: headerHeight + (row + 0.5) * rowHeight - y.position };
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

  const byKey = selected.size > 0;
  const marksAt = (block: number) => {
    let marks = '';
    for (let index = block * BLOCK; index < Math.min((block + 1) * BLOCK, rowCount); index++) {
      const key = byKey ? grid.keyAt(index) : undefined;
      const mark: Mark = key !== undefined && selected.has(key) ? 's' : index === pressed ? 'p' : '-';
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
    if (!reveal || !tall) return;
    const top = track.offset(reveal.row);
    const free = tall - under;
    const to = top < y.position ? top : top + rowHeight > y.position + free ? top + rowHeight - free : y.position;
    if (to !== y.position) down.current?.scrollTo({ y: Math.max(0, to), animated: moving && Math.abs(to - y.position) <= tall });
    const index = middle.items.findIndex(({ column }) => column.id === reveal.column);
    if (index < 0) return;
    const from = middle.track.offset(index);
    const width = middle.track.itemSize(index);
    const left = from < x.position ? from : from + width > x.position + wide ? Math.min(from, from + width - wide) : x.position;
    const held = Math.max(0, Math.min(left, reach));
    if (held !== x.position) sideways.current?.scrollTo({ x: rtl ? reach - held : held, animated: moving && Math.abs(held - x.position) <= wide });
  };
  useEffect(() => bring.current(true), [reveal]);
  useEffect(() => {
    if (!under) return undefined;
    // When the rows have their new end.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => bring.current(true));
    });
    return () => cancelAnimationFrame(frame);
  }, [under]);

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

  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    cover();
    setSize((old) => (old.width === layout.width && old.height === layout.height ? old : { width: layout.width, height: layout.height }));
  };

  const nameOf = useMemo(() => {
    const [name] = grid.columns;
    return (row: Row) => (name ? name.text(row) : '');
  }, [grid.columns]);
  // Said by a screen reader only: without one, more rows draw nothing again.
  const counted = reader ? rowCount : 0;
  const withMenu = cells.on;
  const share = useMemo(() => {
    const all = { rowAt, height: rowHeight, look, striped, touch: touched ? touch : undefined, reader: reader ? { labels, count: counted, actions: withMenu ? [{ name: 'activate' }, { name: 'menu', label: labels.cellMenu }] : [{ name: 'activate' }] } : undefined, selectLabel: labels.selectRow, nameOf };
    const of = (layer: Layer<Row>, most: number): RowShare<Row> => ({ ...all, layer, most });
    return { start: of(start, start.track.count), middle: of(middle, columnsDrawn), end: of(end, end.track.count) };
  }, [columnsDrawn, end, labels, look, middle, nameOf, reader, counted, rowAt, rowHeight, start, striped, touch, touched, withMenu]);

  const drawnRows = { first: shown.first * BLOCK, end: Math.min(shown.end * BLOCK, rowCount) };
  const ranged = (layer: Layer<Row>) =>
    cells.range && cells.active && !editing && <RangeView layer={layer} columns={grid.columns} range={cells.range} active={cells.active} rows={drawnRows} height={rowHeight} look={look} rtl={rtl} grips={gripActions} held={held} testID={testID} />;
  const edge = (side: 'left' | 'right') => <View style={[styles.edge, { backgroundColor: colors.edge }, side === 'left' ? styles.edgeRight : styles.edgeLeft]} />;
  const pinned = (part: 'start' | 'end', side: 'left' | 'right') => {
    const { layer } = share[part];
    if (!layer.track.count) return null;
    return (
      <View style={{ width: layer.track.size, height: track.size }}>
        <Blocks share={share[part]} blocks={shown} mostBlocks={blocksDrawn} spanAt={() => layer.whole} marksAt={marksAt} />
        <ColumnLines layer={layer} span={layer.whole} height={track.size} color={colors.border} />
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
          checked={id === CHECK && !grid.remote ? (grid.allSelected ? 'all' : selected.size ? 'some' : 'none') : undefined}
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
  if (error && !rowCount) state = <>{words((typeof error === 'string' ? error : error.message) || labels.error, colors.dangerText)}{onRetry && button(labels.retry, onRetry)}</>;
  else if (loading && !rowCount) state = wait;
  else if (!rowCount) state = narrowed ? <>{words(labels.nothingFound)}{button(labels.clearFilters, grid.clearFilters)}</> : renderEmpty ? renderEmpty() : words(labels.empty);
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
    const { left, width } = layer.items.find(({ column }) => column.id === typed.id)!;
    const [one, other] = rtl ? [end, start] : [start, end];
    const room = layer === middle ? { left: one.track.size, width: wide } : layer === one ? { left: 0, width: one.track.size } : { left: size.width - other.track.size, width: other.track.size };
    field = (
      <View style={[styles.room, room]}>
        <Animated.View style={[styles.room, { left: 0, width: layer.track.size, height: track.size, transform: layer === middle ? [flows.down, flows.across] : [flows.down] }]}>
          <Editor cells={cells} editing={editing} column={typed} box={{ left: left - 1, top: editing.row * rowHeight - 1, width: width + 1, height: rowHeight + 1 }} look={look} rtl={rtl} testID={testID} />
        </Animated.View>
      </View>
    );
  }
  const firstText = grid.columns[0]?.id;
  const totalAt = (id: string) => grid.totalText(id) || (id === firstText ? labels.total : '');

  return (
    <View ref={view} collapsable={false} style={styles.grid} testID={testID} onLayout={measure}>
      {hardwareKeys && cells.active && !editing && !reader && <Keys cells={cells} testID={testID} />}
      {band(headerHeight, styles.header, titles)}
      <View style={styles.fill}>
        {size.width > 0 && (
          <View style={styles.empty}>
            <Animated.View style={linesMove}>
              {Array.from({ length: lines }, (_, index) => (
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
                  <Blocks share={share.middle} blocks={shown} mostBlocks={blocksDrawn} spanAt={(index) => spans.current.get(index) ?? across} marksAt={marksAt} />
                  <ColumnLines layer={middle} span={across} height={track.size} color={colors.border} />
                  {ranged(middle)}
                </View>
              </Animated.ScrollView>
              {pinned(last, 'right')}
            </View>
            {more$ && <View style={[styles.more, { backgroundColor: colors.background }]}>{more$}</View>}
          </Animated.ScrollView>
        )}
        {field}
        {state && <View style={[styles.state, { direction: rtl ? 'rtl' : 'ltr', bottom: covered }]} accessibilityLiveRegion="polite">{state}</View>}
      </View>
      {totalHeight > 0 && band(totalHeight, styles.totals, (layer, span) => <Texts layer={layer} span={span} height={totalHeight - 1} fontScale={fontScale} look={look} textAt={totalAt} />)}
      {cells.on && <NoticeBar cells={cells} look={look} labels={labels} error={editing?.error} bottom={Math.max(totalHeight, editing ? covered : 0)} />}
      {pulling && <Animated.View style={[styles.guide, { backgroundColor: colors.primary, transform: [{ translateX: line }] }]} />}
    </View>
  );
}

const fillCount = (label: string, count: number) => label.replace('{count}', String(count));

const styles = StyleSheet.create({
  grid: { flex: 1, overflow: 'hidden', direction: 'ltr' },
  room: { position: 'absolute', top: 0, bottom: 0, overflow: 'hidden', pointerEvents: 'box-none' },
  band: { flexDirection: 'row', zIndex: 1 },
  header: { borderBottomWidth: 1 },
  totals: { borderTopWidth: 1 },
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
