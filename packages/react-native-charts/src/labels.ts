export interface ChartLabels {
  /** Read by screen readers. `{name}`, `{count}`, `{low}` and `{high}` are filled in. */
  summary: string;
  /** The same when the chart has one series. */
  range: string;
  chart: string;
  total: string;
  average: string;
  highest: string;
  change: string;
  /** Small slices put together. */
  other: string;
  loading: string;
  empty: string;
  /** Where a series has no value. */
  noValue: string;
  /** Head of the first column of the table. */
  point: string;
  /** The buttons of a chart with `zoomable`. */
  zoomIn: string;
  zoomOut: string;
  /** Of a candlestick chart. */
  open: string;
  high: string;
  low: string;
  close: string;
}
export const LABELS: ChartLabels = {
  summary: '{name}: {count} values from {low} to {high}',
  range: '{count} values from {low} to {high}',
  chart: 'Chart',
  total: 'Total',
  average: 'Average',
  highest: 'Highest',
  change: 'Change',
  other: 'Other',
  loading: 'Loading',
  empty: 'No data',
  noValue: 'No value',
  point: 'Label',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  open: 'Open',
  high: 'High',
  low: 'Low',
  close: 'Close',
};
export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (all, name) => String(values[name] ?? all));
