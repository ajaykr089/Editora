import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ActivityIndicator, I18nManager, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { fill, LABELS, type ChartLabels } from './labels';
import { Card, Tooltip, Words } from './parts';
import { clamp, createFormat } from './scale';
import { readable, Surface } from './surface';
import { toneColor, useChartTheme, useTextSize, type ChartThemeOptions } from './theme';
import type { ChartTone } from './types';

export interface HeatmapSelection {
  row: string;
  column: string;
  value: number;
  /** Of a calendar. */
  date?: Date;
}
interface CommonProps {
  title?: string;
  subtitle?: string;
  /** `minimal` has no card around it. */
  variant?: 'default' | 'minimal';
  /** More of it is more of this color. Default: the first of the palette. */
  tone?: ChartTone;
  /** Of values below zero. Default `danger`. */
  negativeTone?: ChartTone;
  /** Where the color is at its strongest. Default: the value furthest from zero. */
  max?: number;
  /** The scale of colors below it. Default true. */
  showLegend?: boolean;
  valuePrefix?: string;
  valueSuffix?: string;
  locale?: string;
  formatValue?: (value: number) => string;
  interactive?: boolean;
  onCellSelect?: (cell: HeatmapSelection | null) => void;
  /** `null` for no tooltip. */
  renderTooltip?: ((cell: HeatmapSelection & { format: (value: number) => string }) => ReactNode) | null;
  loading?: boolean;
  empty?: ReactNode;
  mode?: 'light' | 'dark';
  theme?: ChartThemeOptions;
  labels?: Partial<ChartLabels>;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
export interface HeatmapPoint {
  row: string;
  column: string;
  /** `null` leaves the cell empty. The values of points at the same place are added up. */
  value: number | null;
}
export interface HeatmapProps extends CommonProps {
  data: readonly HeatmapPoint[];
  /** Their order, also of those without a value. Default: as they come in the data. */
  rows?: readonly string[];
  columns?: readonly string[];
  /** Least width of a column. When not all fit, it scrolls sideways. Default 28. */
  columnWidth?: number;
  /** Default 32. */
  rowHeight?: number;
  /** The number in each cell, where there is room. */
  showValues?: boolean;
}
export interface CalendarHeatmapProps extends CommonProps {
  data: readonly { date: Date; value: number | null }[];
  /** Default: a year before `to`. */
  from?: Date;
  /** Default: the last day in the data. */
  to?: Date;
  /** 0 is Sunday. Default 1. */
  weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /** Of a day. Default 14. */
  cellSize?: number;
}

interface Cell {
  row: number;
  column: number;
  value: number | null;
  names: Omit<HeatmapSelection, 'value'>;
}
const LEVELS = 5;
/** From pale to full: more is more, in light and dark. */
const STRENGTH = [0.2, 0.4, 0.6, 0.8, 1];
const PIECE = 480;
const GAP = 3;

/** How strong a value is, from 1 to 5, and 0 for nothing at all. */
export const levelOf = (value: number, most: number) => (value === 0 || !(most > 0) ? 0 : clamp(Math.ceil((Math.abs(value) / most) * LEVELS - 1e-9), 1, LEVELS));

interface GridProps extends CommonProps {
  cells: Cell[];
  /** For each row and column. An empty one is not shown. */
  rowNames: string[];
  columnNames: { text: string; at: number }[];
  columnCount: number;
  leastWidth: number;
  /** Cells do not get wider than this. */
  mostWidth?: number;
  rowHeight: number;
  showValues?: boolean;
  startAt: 'start' | 'end';
}
function Grid({ cells, rowNames, columnNames, columnCount, mostWidth = Infinity, showValues, startAt, ...props }: GridProps) {
  const { title, tone, negativeTone = 'danger', valuePrefix, valueSuffix, locale, formatValue, interactive = true, onCellSelect, renderTooltip, loading, empty, testID } = props;
  const theme = useChartTheme({ mode: props.mode, theme: props.theme });
  const size = useTextSize();
  const labels = { ...LABELS, ...props.labels };
  const format = useMemo(() => createFormat({ locale, prefix: valuePrefix, suffix: valueSuffix }), [locale, valuePrefix, valueSuffix]);
  const toText = formatValue ?? format.value;
  const isRTL = I18nManager.isRTL;
  const [room, setRoom] = useState(0);
  const [scroll, setScroll] = useState(0);
  const scroller = useRef<ScrollView>(null);
  const anchored = useRef('');
  const [chosen, setChosen] = useState<string | null>(null);

  const known = useMemo(() => cells.filter((cell): cell is Cell & { value: number } => cell.value !== null).sort((a, b) => a.column * 1e4 + a.row - (b.column * 1e4 + b.row)), [cells]);
  const [low, high] = known.reduce(([a, b], { value }) => [Math.min(a, value), Math.max(b, value)], [Infinity, -Infinity]);
  const most = props.max !== undefined && props.max > 0 ? props.max : Math.max(Math.abs(low), Math.abs(high));
  const idOf = ({ row, column }: Cell) => `${row}/${column}`;
  const at = known.findIndex((cell) => idOf(cell) === chosen);
  const selected = at < 0 ? null : known[at];

  // Cells grow until all numbers fit, also in large text: leaving out only the long ones would look like missing data.
  const widest = useMemo(() => (showValues ? Math.max(0, ...known.map(({ value }) => size.width(toText(value)))) : 0), [showValues, known, toText, size.line]);
  const leastWidth = Math.max(props.leastWidth, widest ? Math.ceil(widest) + 6 : 0);
  const rowHeight = Math.max(props.rowHeight, widest ? size.line + 4 : 0);
  const wide = Math.min(mostWidth, Math.max(leastWidth, columnCount ? Math.floor((room - GAP * (columnCount - 1)) / columnCount) : 0));
  const width = Math.max(room, columnCount * (wide + GAP) - GAP);
  const isWide = width > room + 0.5;
  const height = rowNames.length * (rowHeight + GAP) - GAP;
  const head = columnNames.some(({ text }) => text) ? size.line + 4 : 0;
  const place = (row: number, column: number) => {
    const x = column * (wide + GAP);
    return { x: isRTL ? width - x - wide : x, y: head + row * (rowHeight + GAP) };
  };
  const plus = toneColor(theme, tone) ?? theme.palette[0];
  const minus = toneColor(theme, negativeTone) ?? theme.tones.danger;

  const pieces = useMemo(() => {
    const found = new Map<number, Map<string, string>>();
    for (const cell of cells) {
      const { x, y } = place(cell.row, cell.column);
      const piece = Math.floor(x / PIECE);
      const level = cell.value === null ? 0 : levelOf(cell.value, most);
      const key = `${level}${cell.value !== null && cell.value < 0 ? '-' : ''}`;
      const paths = found.get(piece) ?? new Map<string, string>();
      paths.set(key, (paths.get(key) ?? '') + rounded(x, y, wide, rowHeight));
      found.set(piece, paths);
    }
    return [...found];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, most, wide, rowHeight, width, head, isRTL]);

  const choose = (cell: (Cell & { value: number }) | undefined, isTap: boolean) => {
    const next = !cell || (isTap && idOf(cell) === chosen) ? null : cell;
    if (!next && !selected) return;
    setChosen(next ? idOf(next) : null);
    onCellSelect?.(next ? { ...next.names, value: next.value } : null);
  };
  const pick = (x: number, y: number) => {
    const column = Math.floor(((isRTL ? width - x : x) + GAP / 2) / (wide + GAP));
    const row = Math.floor((y - head + GAP / 2) / (rowHeight + GAP));
    choose(known.find((cell) => cell.row === row && cell.column === column), true);
  };
  const step = (by: 1 | -1) => {
    const next = known[selected ? at + by : by > 0 ? 0 : known.length - 1];
    if (!next) return;
    choose(next, false);
    const { x } = place(next.row, next.column);
    if (isWide && (x < scroll || x + wide > scroll + room)) scroller.current?.scrollTo({ x: clamp(x - room / 2, 0, width - room), animated: false });
  };
  const nameOf = ({ row, column }: Cell['names']) => [row, column].filter(Boolean).join(', ');
  const label = [props.accessibilityLabel ?? title ?? labels.chart, ...(known.length ? [fill(labels.range, { count: known.length, low: toText(low), high: toText(high) })] : [])].join('. ');
  const spoken = selected ? `${nameOf(selected.names)}: ${toText(selected.value)}` : '';

  const spot = selected && place(selected.row, selected.column);
  const plot = (
    <View style={{ width, height: head + height, direction: 'ltr' }}>
      {pieces.map(([piece, paths]) => (
        <View key={piece} pointerEvents="none" style={{ position: 'absolute', left: piece * PIECE, top: 0 }}>
          <Svg width={PIECE + wide} height={head + height} viewBox={`${piece * PIECE} 0 ${PIECE + wide} ${head + height}`}>
            {[...paths].map(([key, d]) => {
              const level = Number(key[0]);
              return <Path key={key} d={d} fill={!level ? theme.grid : key[1] ? minus : plus} fillOpacity={level ? STRENGTH[level - 1] : 1} />;
            })}
          </Svg>
        </View>
      ))}
      {columnNames.map(({ text, at: column }, index) => {
        if (!text) return null;
        const next = columnNames.slice(index + 1).find((one) => one.text)?.at ?? columnCount;
        const space = (next - column) * (wide + GAP) - GAP;
        const { x } = place(0, column);
        return (
          <View key={column} pointerEvents="none" style={{ position: 'absolute', top: 0, left: isRTL ? x + wide - space : x, width: space, alignItems: mostWidth === Infinity ? 'center' : isRTL ? 'flex-end' : 'flex-start' }}>
            <Words theme={theme} size={size} muted accessible={false}>{text}</Words>
          </View>
        );
      })}
      {showValues ? known.map((cell) => {
        const text = toText(cell.value);
        const { x, y } = place(cell.row, cell.column);
        return (
          <View key={idOf(cell)} pointerEvents="none" style={{ position: 'absolute', left: x, top: y, width: wide, height: rowHeight, alignItems: 'center', justifyContent: 'center' }}>
            <Words theme={theme} size={size} bold accessible={false} style={levelOf(cell.value, most) === LEVELS ? { color: theme.background } : undefined}>{text}</Words>
          </View>
        );
      }) : null}
      {spot ? <View pointerEvents="none" style={{ position: 'absolute', left: spot.x - 2, top: spot.y - 2, width: wide + 4, height: rowHeight + 4, borderRadius: 5, borderWidth: 2, borderColor: theme.text }} /> : null}
      {interactive ? <Surface width={width} height={head + height} mode="tap" onHold={() => undefined} onTouch={pick} testID={testID} /> : null}
      {selected && spot && renderTooltip !== null ? (
        <Tooltip x={spot.x + wide / 2} y={spot.y + rowHeight / 2} from={isWide ? scroll : 0} to={isWide ? scroll + room : room} height={Math.max(56, head + height)} theme={theme}>
          {renderTooltip ? renderTooltip({ ...selected.names, value: selected.value, format: toText }) : (
            <>
              <Words theme={theme} size={size} muted>{nameOf(selected.names)}</Words>
              <Words theme={theme} size={size} small={false} bold>{toText(selected.value)}</Words>
            </>
          )}
        </Tooltip>
      ) : null}
    </View>
  );
  const anchor = `${width}|${room}|${startAt}`;
  const start = (startAt === 'end') !== isRTL ? width - room : 0;
  useEffect(() => {
    // Another period, or a phone that was turned.
    if (!isWide || anchored.current === anchor || !anchored.current) return;
    anchored.current = anchor;
    scroller.current?.scrollTo({ x: start, animated: false });
    setScroll(start);
  }, [anchor, isWide, start]);

  const isEmpty = !known.length;
  return (
    <Card title={title} subtitle={props.subtitle} theme={theme} size={size} isPlain={props.variant === 'minimal'} style={props.style} end={loading && !isEmpty ? <ActivityIndicator accessibilityLabel={labels.loading} color={theme.mutedText} /> : null}>
      {isEmpty ? (
        <View style={{ height: 120, alignItems: 'center', justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: theme.grid }}>
          {loading ? <ActivityIndicator accessibilityLabel={labels.loading} color={theme.mutedText} /> : typeof (empty ?? labels.empty) === 'string' ? <Words theme={theme} size={size} small={false} muted lines={0} style={{ textAlign: 'center' }}>{empty ?? labels.empty}</Words> : empty}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', opacity: loading ? 0.5 : 1 }}>
          {rowNames.some(Boolean) ? (
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ maxWidth: '35%', marginEnd: 8, paddingTop: head }}>
              {rowNames.map((name, index) => (
                <View key={index} style={{ height: rowHeight, marginBottom: index < rowNames.length - 1 ? GAP : 0, justifyContent: 'center' }}>
                  {/* Beside small cells, a name is as high as two. */}
                  {name ? <Words theme={theme} size={size} muted style={{ marginVertical: -4 }}>{name}</Words> : null}
                </View>
              ))}
            </View>
          ) : null}
          <View {...readable(interactive, label, spoken, step)} style={{ flex: 1, height: head + height, direction: 'ltr' }} onLayout={({ nativeEvent }) => setRoom(Math.floor(nativeEvent.layout.width))}>
            {room <= 0 ? null : isWide ? (
              <ScrollView
                ref={scroller as RefObject<ScrollView>}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ direction: 'ltr' }}
                contentContainerStyle={{ direction: 'ltr' }}
                contentOffset={{ x: start, y: 0 }}
                scrollEventThrottle={32}
                onContentSizeChange={() => {
                  if (anchored.current) return;
                  anchored.current = anchor;
                  scroller.current?.scrollTo({ x: start, animated: false });
                  setScroll(start);
                }}
                onScroll={({ nativeEvent }) => setScroll((old) => (Math.abs(old - nativeEvent.contentOffset.x) > 40 || selected ? nativeEvent.contentOffset.x : old))}
              >
                {plot}
              </ScrollView>
            ) : plot}
          </View>
        </View>
      )}
      {isEmpty || props.showLegend === false ? null : (
        <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
          <Words theme={theme} size={size} muted>{low < 0 ? toText(-most) : toText(0)}</Words>
          <Svg width={(low < 0 ? 11 : 6) * 14 - 2} height={12}>
            {Array.from({ length: low < 0 ? 11 : 6 }, (_unused, index) => {
              const level = low < 0 ? index - LEVELS : index;
              const x = isRTL ? ((low < 0 ? 10 : 5) - index) * 14 : index * 14;
              return <Rect key={index} x={x} y={0} width={12} height={12} rx={3} fill={!level ? theme.grid : level < 0 ? minus : plus} fillOpacity={level ? STRENGTH[Math.abs(level) - 1] : 1} />;
            })}
          </Svg>
          <Words theme={theme} size={size} muted>{toText(most)}</Words>
        </View>
      )}
    </Card>
  );
}
/** A cell with four round corners, in one path with all others of its color. */
const rounded = (x: number, y: number, width: number, height: number) => {
  const r = Math.min(3, width / 2, height / 2);
  return `M${x + r} ${y}h${width - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${height - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - width}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - height}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
};

const finite = (value: number | null) => (value !== null && Number.isFinite(value) ? value : null);

/** Two names and a value: how much, by color. */
export function Heatmap({ data, rows, columns, columnWidth = 28, rowHeight = 32, showValues, ...props }: HeatmapProps) {
  const signature = JSON.stringify([data, rows, columns]);
  const { cells, rowNames, columnNames } = useMemo(() => {
    const rowNames = [...new Set(rows ?? data.map(({ row }) => row))];
    const columnNames = [...new Set(columns ?? data.map(({ column }) => column))];
    const [rowAt, columnAt] = [new Map(rowNames.map((name, index) => [name, index])), new Map(columnNames.map((name, index) => [name, index]))];
    const cells: Cell[] = rowNames.flatMap((row, one) => columnNames.map((column, two) => ({ row: one, column: two, value: null, names: { row, column } })));
    for (const point of data) {
      const [row, column, value] = [rowAt.get(point.row), columnAt.get(point.column), finite(point.value)];
      if (row === undefined || column === undefined || value === null) continue;
      const cell = cells[row * columnNames.length + column];
      cell.value = (cell.value ?? 0) + value;
    }
    return { cells, rowNames, columnNames };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  const size = useTextSize();
  // Names that do not fit side by side are left out evenly.
  const most = Math.max(1, ...columnNames.map((name) => Math.min(size.width(name), 60)));
  const every = Math.max(1, Math.ceil((most + 4) / Math.max(columnWidth, 1)));
  const isTight = columnNames.length > 8;
  return (
    <Grid {...props} cells={cells} rowNames={rowNames} columnNames={columnNames.map((text, at) => ({ text: isTight && at % every ? '' : text, at }))} columnCount={columnNames.length} leastWidth={Math.max(4, columnWidth)} rowHeight={Math.max(4, rowHeight)} showValues={showValues} startAt="start" />
  );
}

const DAY = 864e5;
/** Counts days as people do, whatever the clock did in between. */
const dayOf = (date: Date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
const dateOf = (day: number) => {
  const date = new Date(day * DAY);
  return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

/** A value for each day, a column for each week. */
export function CalendarHeatmap({ data, from, to, weekStartsOn = 1, cellSize = 14, ...props }: CalendarHeatmapProps) {
  const signature = JSON.stringify([data, from, to, weekStartsOn, props.locale]);
  const { cells, rowNames, columnNames, weeks } = useMemo(() => {
    const isValid = (date: Date | undefined): date is Date => date instanceof Date && !Number.isNaN(date.getTime());
    const values = new Map<number, number>();
    for (const { date, value } of data) {
      const own = finite(value);
      if (isValid(date) && own !== null) values.set(dayOf(date), (values.get(dayOf(date)) ?? 0) + own);
    }
    const days = [...values.keys()];
    const last = isValid(to) ? dayOf(to) : days.length ? days.reduce((a, b) => Math.max(a, b)) : dayOf(new Date());
    // Ten years are as many days as a phone can still draw at once.
    const first = clamp(isValid(from) ? dayOf(from) : last - 364, last - 3660, last);
    const weekday = (day: number) => (dateOf(day).getDay() - weekStartsOn + 7) % 7;
    const begin = first - weekday(first);
    const format = createFormat({ locale: props.locale });
    const cells: Cell[] = [];
    const columnNames: { text: string; at: number }[] = [];
    for (let day = first; day <= last; day += 1) {
      const date = dateOf(day);
      const column = Math.floor((day - begin) / 7);
      cells.push({ row: (day - begin) % 7, column, value: values.get(day) ?? null, names: { get row() { return format.date(date, 'full'); }, column: '', date } });
      // A month is named where it begins, unless the name before it is still there.
      if ((date.getDate() === 1 || day === first) && (!columnNames.length || column - columnNames[columnNames.length - 1].at >= 3)) columnNames.push({ text: format.date(date, 'monthOnly'), at: column });
      else if (date.getDate() === 1 && columnNames.length === 1) columnNames[0] = { text: format.date(date, 'monthOnly'), at: column };
    }
    const rowNames = Array.from({ length: 7 }, (_unused, row) => (row % 2 ? '' : format.date(dateOf(begin + row), 'weekday')));
    return { cells, rowNames, columnNames, weeks: Math.floor((last - begin) / 7) + 1 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  const size = Math.max(4, cellSize);
  return <Grid {...props} cells={cells} rowNames={rowNames} columnNames={columnNames} columnCount={weeks} leastWidth={size} mostWidth={size} rowHeight={size} startAt="end" />;
}
