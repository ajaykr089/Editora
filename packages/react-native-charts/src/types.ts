import type { ReactNode } from 'react';

/** `bar` and the others share one set of axes, so a series may have a type of its own. */
export type SeriesType = 'line' | 'area' | 'bar' | 'step' | 'scatter' | 'candlestick';
export type ChartType = SeriesType | 'pie' | 'donut' | 'radar';

/** A tone of the theme, or any color. */
export type ChartTone = 'primary' | 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'neutral' | (string & Record<never, never>);

export interface ChartPoint {
  /** The name on the axis. Points of several series with the same label belong together. */
  label?: string;
  /** `null` leaves a gap. */
  value: number | null;
  /** Where the point stands: a number or a date. Without it, points stand at equal steps. */
  x?: number | Date;
  tone?: ChartTone;
}

/** One period of a candlestick chart. Its value, for a summary or a table, is `close`. */
export interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
}
export interface CandlePoint extends Candle {
  label?: string;
  x?: number | Date;
  value?: number | null;
  tone?: ChartTone;
}
export type ChartData = readonly (ChartPoint | CandlePoint | number | null)[];

export interface ChartSeries {
  name: string;
  data: ChartData;
  /** Default: the chart's type. */
  type?: SeriesType;
  tone?: ChartTone;
  /** Whether an area is filled. Default true. With `gradient`, less so towards its lower side. */
  fill?: boolean | 'gradient';
  /** Lengths of the strokes and gaps of a line, as `'6 4'`. */
  dash?: string;
  strokeWidth?: number;
  opacity?: number;
  /** `end`: measured on a second value axis, at the other side of the plot. See `endAxis` of the chart. */
  axis?: ChartAxis;
}

export type ChartAxis = 'start' | 'end';
/** The second value axis. It has its own numbers, and nothing of the first one's. */
export interface EndAxis {
  /** What it measures. Default: the names of its series. */
  title?: string;
  /** Its ends. Default: round values around its data. */
  domain?: { min?: number; max?: number };
  valuePrefix?: string;
  valueSuffix?: string;
  formatValue?: (value: number) => string;
}

export interface ReferenceLine {
  value: number;
  label?: string;
  tone?: ChartTone;
  axis?: ChartAxis;
}

/** A range of the value axis with a color behind the chart, such as what is normal. Without an end it goes on. */
export interface ReferenceBand {
  from?: number;
  to?: number;
  label?: string;
  tone?: ChartTone;
  axis?: ChartAxis;
}

export interface SeriesValue {
  series: string;
  value: number | null;
  color: string;
  /** With `stacked="percent"`: the part of the whole, from 0 to 1. */
  share?: number;
  candle?: Candle;
  /** Only of a series on the second axis. */
  axis?: 'end';
}

export interface ChartSelection {
  /** Position of the point among the labels. */
  index: number;
  label: string;
  x?: number | Date;
  /** Of the touched dot of a scatter chart, else of the first series that has a value here. */
  value: number | null;
  series: string;
  /** Every series that is shown, at this point. */
  values: SeriesValue[];
  /** Pies and donuts: the part of the whole, from 0 to 1. */
  share?: number;
}

export interface TooltipInfo extends ChartSelection {
  /** With `end`, as on the second axis. */
  format: (value: number, axis?: ChartAxis) => string;
}

export type RenderTooltip = (info: TooltipInfo) => ReactNode;
