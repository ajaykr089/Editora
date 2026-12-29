import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import { Cartesian, type Colored } from './cartesian';
import { createModel, createSlices, toPercent } from './data';
import { fill, LABELS, type ChartLabels } from './labels';
import { Card, Legend, Mark, Table, Words, type Key, type LegendItem } from './parts';
import { Pie, Radar } from './round';
import { clamp, createFormat, isolate } from './scale';
import { seriesColor, toneColor, useChartTheme, useTextSize, type ChartThemeOptions } from './theme';
import type { Candle, ChartAxis, ChartData, ChartSelection, ChartSeries, ChartType, EndAxis, ReferenceBand, ReferenceLine, RenderTooltip } from './types';

export interface ChartProps {
  /** Default `line`. */
  type?: ChartType;
  /** One series. */
  data?: ChartData;
  /** Several series. A pie or donut shows the first. */
  series?: readonly ChartSeries[];
  title?: string;
  subtitle?: string;
  /** `minimal` has no card around it. */
  variant?: 'default' | 'minimal';
  /** Height of the plot with its axis. Default 220; horizontal bars take what they need. */
  height?: number;
  /** Bars and areas on each other instead of beside or behind each other. With `percent`, each place adds up to 100%. */
  stacked?: boolean | 'percent';
  /** Bars from side to side: for long names. */
  horizontal?: boolean;
  curve?: 'linear' | 'smooth';
  /** Ends of the value axis. Default: round values around the data. */
  domain?: { min?: number; max?: number };
  referenceLines?: readonly ReferenceLine[];
  /** Ranges of the value axis with a color behind the chart. */
  referenceBands?: readonly ReferenceBand[];
  /** The value axis at the other side, for the series with `axis: 'end'`. */
  endAxis?: EndAxis;
  /** What the axes measure: `x` below the plot, `y` above it. */
  axisTitles?: { x?: string; y?: string };
  /** Names on the axis, written another way. Tooltip and table keep the whole name. */
  formatLabel?: (label: string, x?: number | Date) => string;
  axis?: 'both' | 'x' | 'y' | 'none';
  /** The value at the end of each bar and line, where there is room. */
  showValues?: boolean;
  /** Dots on lines. Default: when there is room between them. */
  showPoints?: boolean;
  /** Least width of a point. When not all fit, the chart scrolls sideways. */
  pointWidth?: number;
  /** Two fingers, or two buttons above the plot, show fewer points in more detail. Not for horizontal bars and round charts. */
  zoomable?: boolean;
  /** Where a chart that scrolls begins. */
  startAt?: 'start' | 'end';
  /** Default: with more than one series, and for pies and donuts. */
  showLegend?: boolean;
  showSummary?: boolean;
  /** The numbers as a table below the chart. */
  showTable?: boolean;
  /** In the middle of a donut, instead of the total. */
  renderCenter?: (selection: ChartSelection | null) => ReactNode;
  /** `null` for no tooltip. */
  renderTooltip?: RenderTooltip | null;
  /** Slices above this number are put together. Default 8. */
  maxSlices?: number;
  valuePrefix?: string;
  valueSuffix?: string;
  locale?: string;
  /** Instead of prefix, suffix and locale. On the axis too. */
  formatValue?: (value: number) => string;
  interactive?: boolean;
  /** Position of the selected point, when the app keeps it. */
  selectedIndex?: number | null;
  onPointSelect?: (selection: ChartSelection | null) => void;
  /** Default true; always off when the phone is set to less motion. */
  animated?: boolean;
  /** New data is on its way: what is shown stays, but paler. */
  loading?: boolean;
  /** Shown instead of the chart. */
  error?: ReactNode;
  empty?: ReactNode;
  mode?: 'light' | 'dark';
  theme?: ChartThemeOptions;
  labels?: Partial<ChartLabels>;
  /** What a screen reader says first. Default: the title. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface Chosen {
  key: string;
  series?: string;
}
const NO_LINES: readonly ReferenceLine[] = [];
const NO_BANDS: readonly ReferenceBand[] = [];
const WHOLE = { min: 0, max: 100 };
const OTHER = 'other';

export function Chart(props: ChartProps) {
  const { type = 'line', data, series, title, subtitle, variant = 'default', stacked = false, horizontal: isLying = false, curve = 'linear', referenceLines = NO_LINES, referenceBands = NO_BANDS, valuePrefix, valueSuffix, locale, formatValue, interactive = true, onPointSelect, animated = true, testID } = props;
  const theme = useChartTheme({ mode: props.mode, theme: props.theme });
  const size = useTextSize();
  const labels = { ...LABELS, ...props.labels };
  const format = useMemo(() => createFormat({ locale, prefix: valuePrefix, suffix: valueSuffix }), [locale, valuePrefix, valueSuffix]);
  const toText = formatValue ?? format.value;
  const { valuePrefix: endPrefix, valueSuffix: endSuffix, formatValue: formatEnd } = props.endAxis ?? {};
  const endFormat = useMemo(() => createFormat({ locale, prefix: endPrefix, suffix: endSuffix }), [locale, endPrefix, endSuffix]);
  const toEndText = formatEnd ?? endFormat.value;
  const isPie = type === 'pie' || type === 'donut';
  const isRound = isPie || type === 'radar';
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const [ownChoice, setChoice] = useState<Chosen | null>(null);

  // Apps often write their data into the render, so it is a new array each time. Only new numbers are new data.
  const input = useMemo(() => series ?? (data ? [{ name: title || labels.chart, data }] : []), [series, data, title, labels.chart]);
  const signature = useMemo(() => JSON.stringify([input, type, locale]), [input, type, locale]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => createModel(input, isRound ? 'line' : type, format), [signature]);

  const all: Colored[] = useMemo(() => model.series.map((one) => ({ ...one, color: !one.tone && model.series.length === 1 ? theme.single : seriesColor(theme, one) })), [model, theme]);
  const shown = useMemo(() => {
    const left = all.filter(({ key }) => !hidden.includes(key));
    return { ...model, series: left.length ? left : all };
  }, [model, all, hidden]);
  const horizontal = isLying && !shown.series.some((one) => one.type === 'candlestick');
  const hasEnd = !isRound && [model.series, referenceLines, referenceBands].some((all) => all.some(({ axis }) => axis === 'end'));
  const isOnEnd = ({ axis }: { axis?: ChartAxis }) => hasEnd && axis === 'end';
  const textOf = (one: { axis?: ChartAxis }) => (isOnEnd(one) ? toEndText : toText);
  const isPercent = stacked === 'percent' && !isRound;
  // What is drawn is not what is told: a tooltip has the numbers as they are.
  const parts = useMemo(() => {
    if (!isPercent) return null;
    const find = (type: string) => toPercent(shown.series.filter((one) => one.axis !== 'end' && (horizontal ? type === 'bar' : one.type === type)), shown.slots.length);
    const all = [...find('bar'), ...find('area')];
    const series = shown.series.map((one) => all.find(({ key }) => key === one.key) ?? one);
    const onStart = series.filter(({ axis }) => axis !== 'end');
    return { model: { ...shown, series }, keys: new Set(all.map(({ key }) => key)), isWhole: all.length === onStart.length && onStart.every(({ values }) => values.every((value) => value === null || value >= 0)) };
  }, [isPercent, shown, horizontal]);
  const id = `${isPercent ? '%' : ''}${signature}|${shown.series.map(({ key }) => key).join('|')}`;
  const { slices, total } = useMemo(() => {
    if (!isPie) return { slices: [], total: 0 };
    const found = createSlices(model, Math.max(2, props.maxSlices ?? 8), labels.other);
    return { ...found, slices: found.slices.map((slice, index) => ({ ...slice, color: slice.isOther ? theme.tones.neutral : seriesColor(theme, { tone: slice.tone, order: index }) })) };
  }, [isPie, model, props.maxSlices, labels.other, theme]);

  const keys = isPie ? slices.map(({ index, isOther }) => (isOther ? OTHER : model.slots[index].key)) : model.slots.map(({ key }) => key);
  const isEmpty = !keys.length || !shown.series.some(({ values }) => values.some((value) => value !== null));
  const controlled = props.selectedIndex;
  // Kept by its name: when data comes in before it, the same point stays selected.
  const position = controlled !== undefined ? (controlled !== null && keys[controlled] !== undefined ? controlled : -1) : ownChoice ? keys.indexOf(ownChoice.key) : -1;
  const isTouched = ownChoice?.series !== undefined && shown.series.some(({ key }) => key === ownChoice.series) && keys[position] === ownChoice.key;
  const selected = position < 0 || isEmpty ? null : { index: position, series: isTouched ? ownChoice!.series : undefined };

  const describe = (index: number, touched?: string): ChartSelection => {
    if (isPie) {
      const slice = slices[index];
      const name = shown.series[0].name;
      return { index: slice.index, label: slice.label, value: slice.value, series: name, share: slice.share, values: [{ series: name, value: slice.value, color: slice.color }] };
    }
    const slot = model.slots[index];
    const values = shown.series.map((one) => ({ key: one.key, series: one.name, value: one.values[index], ...(isOnEnd(one) ? { axis: 'end' as const } : null), ...(one.candles?.[index] ? { candle: one.candles[index]! } : null), ...(parts?.keys.has(one.key) && one.values[index] !== null ? { share: parts.model.series.find(({ key }) => key === one.key)!.values[index]! / 100 } : null), color: toneColor(theme, one.tones[index]) ?? one.color }));
    const main = values.find(({ key }) => key === touched) ?? values.find(({ value }) => value !== null) ?? values[0];
    return {
      index, label: slot.label, value: main.value, series: main.series, values: values.map(({ key: _key, ...rest }) => rest),
      ...(slot.x === undefined ? null : { x: slot.isDate ? new Date(slot.x) : slot.x }),
    };
  };
  const select = (index: number, touched?: string, isTap = false) => {
    const isSame = selected && selected.index === index && selected.series === touched;
    if (isSame && !isTap) return;
    // A second tap takes the selection away.
    const next = index < 0 || isSame ? null : index;
    if (next === null && !selected) return;
    setChoice(next === null ? null : { key: keys[next], series: touched });
    onPointSelect?.(next === null ? null : describe(next, touched));
  };
  const step = (by: 1 | -1) => {
    const next = selected ? selected.index + by : by > 0 ? 0 : keys.length - 1;
    if (next >= 0 && next < keys.length) select(next);
  };
  const toggle = (key: string) => {
    const next = hidden.includes(key) ? hidden.filter((one) => one !== key) : [...hidden, key];
    // One always stays: a chart without any says nothing.
    if (all.some((one) => !next.includes(one.key))) setHidden(next);
  };

  const info = selected ? describe(selected.index, selected.series) : null;
  const valueText = (value: number | null, one: { axis?: ChartAxis }) => (value === null ? labels.noValue : textOf(one)(value));
  const candleText = ({ open, high, low, close }: Candle, one: { axis?: ChartAxis }) => [[labels.open, open], [labels.high, high], [labels.low, low], [labels.close, close]].map(([name, value]) => [name, textOf(one)(value as number)] as [string, string]);
  const spoken = info ? `${info.label}: ${info.values.map(({ series: name, value, share, candle, axis }) => `${info.values.length > 1 ? `${name} ` : ''}${candle ? candleText(candle, { axis }).map((pair) => pair.join(' ')).join(', ') : valueText(value, { axis })}${share === undefined ? '' : ` ${format.percent(share)}`}`).join(', ')}${info.share === undefined ? '' : `, ${format.percent(info.share)}`}` : '';
  const numbersOf = (one: Colored) => one.values.filter((value): value is number => value !== null);
  const reachOf = (one: Colored) => one.candles?.flatMap((candle) => (candle ? [candle.low, candle.high] : [])) ?? numbersOf(one);
  const range = (values: number[]) => values.reduce(([low, high], value) => [Math.min(low, value), Math.max(high, value)], [Infinity, -Infinity]);
  const spokenLabel = [
    props.accessibilityLabel ?? title ?? labels.chart,
    ...(isPie
      ? slices.map(({ label, share }) => `${label} ${format.percent(share)}`)
      : shown.series.map((one) => {
          const values = numbersOf(one);
          const [low, high] = range(reachOf(one));
          return values.length ? fill(shown.series.length > 1 ? labels.summary : labels.range, { name: one.name, count: values.length, low: textOf(one)(low), high: textOf(one)(high) }) : `${one.name}: ${labels.noValue}`;
        })),
  ].join('. ');

  const markOf = (one: Colored): Key => (one.type === 'scatter' && !isRound ? 'dot' : (one.type === 'bar' && !isRound) || horizontal ? 'box' : one.dash ? 'dashed' : 'line');
  const items: LegendItem[] = isPie
    ? slices.map((slice, index) => ({ key: String(index), name: slice.label, color: slice.color, mark: 'box', note: `${toText(slice.value)} (${format.percent(slice.share)})`, isSelected: selected?.index === index }))
    : all.map((one) => ({ key: one.key, name: one.name, ...(one.candles && !isRound ? { color: theme.tones.success, other: theme.tones.danger, mark: 'candle' as const } : { color: one.color, mark: markOf(one) }), isOff: hidden.includes(one.key) }));

  const tooltip = !info || props.renderTooltip === null ? null : props.renderTooltip ? props.renderTooltip({ ...info, format: (value, axis) => textOf({ axis })(value) }) : (
    <>
      <Words theme={theme} size={size} muted>{info.label}</Words>
      {info.values.map(({ series: name, value, color, share, candle, axis }, index) =>
        selected!.series !== undefined && shown.series[index].key !== selected!.series ? null : candle ? (
          <View key={index} style={{ gap: 2 }}>
            {candleText(candle, { axis }).map(([what, text]) => (
              <View key={what} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Words theme={theme} size={size} small={false} muted>{what}</Words>
                <Words theme={theme} size={size} small={false} bold style={{ fontVariant: ['tabular-nums'] }}>{text}</Words>
              </View>
            ))}
          </View>
        ) : (
          <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Mark kind={shown.series[index]?.dash && !isPie ? 'dashed' : 'line'} color={color} />
            <Words theme={theme} size={size} small={false} bold>{valueText(value, { axis })}</Words>
            {info.values.length > 1 ? <Words theme={theme} size={size} small={false} muted style={{ flexShrink: 1 }}>{name}</Words> : null}
            {(share ?? info.share) === undefined ? null : <Words theme={theme} size={size} small={false} muted>{format.percent((share ?? info.share)!)}</Words>}
          </View>
        )
      )}
    </>
  );

  const percent = (value: number) => format.percent(value / 100);
  const plotProps = { model: shown, id, theme, size, format, height: props.height, isAnimated: animated, isInteractive: interactive, selected, onSelect: select, onStep: step, tooltip, label: spokenLabel, value: spoken, testID };
  const center = props.renderCenter ? props.renderCenter(info) : (
    <>
      <Words theme={theme} size={size} muted>{info ? info.label : labels.total}</Words>
      <Words theme={theme} size={size} bold style={{ fontSize: 20, lineHeight: 26 }} adjustsFontSizeToFit>{toText(info?.value ?? total)}</Words>
      {info?.share === undefined ? null : <Words theme={theme} size={size} muted>{format.percent(info.share)}</Words>}
    </>
  );
  const plot = isPie ? (
    // The middle of a donut already says what is selected.
    <Pie {...plotProps} tooltip={type === 'donut' && !props.renderTooltip ? null : tooltip} slices={slices} total={total} isDonut={type === 'donut'} center={center} />
  ) : type === 'radar' ? (
    <Radar {...plotProps} max={props.domain?.max} />
  ) : (
    <Cartesian
      {...plotProps} model={parts?.model ?? shown} isHorizontal={horizontal} isStacked={!!stacked} curve={curve} domain={props.domain ?? (parts?.isWhole ? WHOLE : undefined)} lines={referenceLines} bands={referenceBands} formatLabel={props.formatLabel}
      // Every sum would be 100%.
      axis={props.axis ?? 'both'} showValues={!!props.showValues && !isPercent} showPoints={props.showPoints ?? (isPercent ? false : undefined)}
      pointWidth={props.pointWidth ?? 0} startAt={props.startAt ?? 'start'} tick={isPercent ? percent : toText} hasOwnTick={!!formatValue || isPercent} isZoomable={!!props.zoomable && interactive && !horizontal} labels={labels}
      end={hasEnd ? { format: endFormat, tick: toEndText, hasOwnTick: !!formatEnd, domain: props.endAxis?.domain } : undefined}
    />
  );
  const { x: under, y: over } = props.axisTitles ?? {};
  // With two axes, each says what is measured on it.
  const showsAxes = hasEnd && ['both', horizontal ? 'x' : 'y'].includes(props.axis ?? 'both');
  const nameAxis = (isMine: (one: { axis?: ChartAxis }) => boolean, name: string | undefined) => {
    const mine = shown.series.filter(isMine);
    if (!mine.length) return <View />;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}>
        {mine.slice(0, 4).map((one) => <Mark key={one.key} kind={one.candles ? 'candle' : markOf(one)} color={one.candles ? theme.tones.success : one.color} other={theme.tones.danger} />)}
        <Words theme={theme} size={size} muted accessible={false} style={{ flexShrink: 1 }}>{name ?? mine.map((one) => one.name).join(', ')}</Words>
      </View>
    );
  };
  const [startName, endName] = showsAxes ? [nameAxis((one) => !isOnEnd(one), over), nameAxis(isOnEnd, props.endAxis?.title)] : [];
  const named = isRound || !(under || over || showsAxes) ? plot : (
    <View style={{ gap: 6 }}>
      {showsAxes ? (
        <View style={{ flexDirection: 'row', justifyContent: horizontal ? 'flex-end' : 'space-between', gap: 16 }}>{horizontal ? null : startName}{endName}</View>
      ) : over ? <Words theme={theme} size={size} muted accessible={false}>{over}</Words> : null}
      {plot}
      {showsAxes && horizontal ? <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>{startName}</View> : null}
      {under ? <Words theme={theme} size={size} muted accessible={false} style={{ textAlign: 'center' }}>{under}</Words> : null}
    </View>
  );
  const placeholder = (text: ReactNode, busy = false) => (
    <View style={{ height: props.height ?? 220, alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 8, borderWidth: 1, borderColor: theme.grid }}>
      {busy ? <ActivityIndicator color={theme.mutedText} /> : null}
      {typeof text === 'string' ? <Words theme={theme} size={size} small={false} muted lines={0} style={{ textAlign: 'center', paddingHorizontal: 16 }}>{text}</Words> : text}
    </View>
  );

  const main = shown.series.find(({ values }) => values.some((value) => value !== null)) ?? shown.series[0];
  const hasLegend = !isEmpty && !props.error && (props.showLegend ?? (isPie || all.length > 1));
  return (
    <Card title={title} subtitle={subtitle} theme={theme} size={size} isPlain={variant === 'minimal'} style={props.style} end={props.loading && !isEmpty && (title || subtitle) ? <ActivityIndicator accessibilityLabel={labels.loading} color={theme.mutedText} /> : null}>
      {props.showSummary && !isEmpty && !props.error ? <Summary values={numbersOf(main)} {...{ theme, size, labels, toText: textOf(main), isPie }} of={!isPie && shown.series.length > 1 ? main : undefined} percent={format.percent} /> : null}
      {props.error ? (
        placeholder(props.error)
      ) : isEmpty ? (
        placeholder(props.loading ? labels.loading : props.empty ?? labels.empty, props.loading)
      ) : (
        <View style={{ opacity: props.loading ? 0.5 : 1 }} accessibilityState={props.loading ? { busy: true } : undefined}>{named}</View>
      )}
      {hasLegend ? <Legend items={items} isSwitch={!isPie} onPress={!interactive || (!isPie && all.length < 2) ? undefined : isPie ? (key) => select(Number(key), undefined, true) : toggle} theme={theme} size={size} /> : null}
      {props.showTable && !isEmpty && !props.error ? (
        <Table
          label={title ?? labels.chart} theme={theme} size={size}
          head={[labels.point, ...(isPie ? [shown.series[0].name, '%'] : shown.series.map(({ name }) => name))]}
          rows={isPie ? slices.map((slice) => [slice.label, toText(slice.value), format.percent(slice.share)]) : model.slots.map((slot, index) => [slot.label, ...shown.series.map((one) => (one.values[index] === null ? '–' : textOf(one)(one.values[index]!)))])}
        />
      ) : null}
    </Card>
  );
}

function Summary({ of, values, theme, size, labels, toText, percent, isPie }: { of?: Colored; values: number[]; theme: ReturnType<typeof useChartTheme>; size: ReturnType<typeof useTextSize>; labels: ChartLabels; toText: (value: number) => string; percent: (share: number) => string; isPie: boolean }) {
  const total = values.reduce((sum, value) => sum + value, 0);
  const change = values[values.length - 1] - values[0];
  const plus = (text: string) => (change > 0 ? isolate(`+${text}`) : text);
  const part = values[0] ? change / Math.abs(values[0]) : null;
  const cells: [string, string][] = [
    [labels.total, toText(total)],
    [labels.average, toText(total / values.length)],
    [labels.highest, toText(values.reduce((most, value) => Math.max(most, value), -Infinity))],
  ];
  // Parts of a whole have no first and last.
  if (!isPie && values.length > 1) cells.push([labels.change, `${plus(toText(change))}${part === null ? '' : ` (${plus(percent(clamp(part, -1e6, 1e6)))})`}`]);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, columnGap: 20 }}>
      {of ? (
        <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: -4 }}><Mark kind="box" color={of.color} /><Words theme={theme} size={size} small={false}>{of.name}</Words></View>
      ) : null}
      {cells.map(([name, text]) => (
        <View key={name} accessible accessibilityLabel={`${name}: ${text}`} style={{ gap: 2 }}>
          <Words theme={theme} size={size} muted>{name}</Words>
          <Words theme={theme} size={size} bold style={{ fontSize: 15, lineHeight: 20 }}>{text}</Words>
        </View>
      ))}
    </View>
  );
}
