---
title: React Native charts for Expo
sidebar_label: Charts
sidebar_position: 10
description: "Charts for React Native and Expo: lines, bars, candlesticks, donuts, gauges, heat maps, calendars and sparklines, with touch, zoom and dark mode."
keywords: [react native charts, expo charts, line chart, bar chart, candlestick, gauge, heatmap, sparkline, svg]
---

# React Native charts for Expo

**Package:** `@editora/react-native-charts`

Charts for React Native and Expo, drawn with `react-native-svg`. They take the same `data` and `series` as the charts for the web in `@editora/ui-react`, and look at home on a phone: a finger picks a point, long charts scroll, and dark mode follows the phone.

![A sales page on an iPhone, with an area chart and its tooltip, two gauges and bars that add up to 100%, and a dark page on an Android phone, with candlesticks, sparklines and a calendar of colored days](/img/react-native/charts.webp)

- **Lines, areas, steps, bars, scatter, candlesticks, pies, donuts, radar**, and small **sparklines** for lists
- **Gauges** and progress rings, **heat maps**, and a **calendar** with a color for each day
- Bars side by side, on each other (`stacked`), as parts of 100% or lying down (`horizontal`), and bars with lines in one chart
- Touch: tap, or slide along the chart, for a tooltip with all series. The page around it still scrolls up and down
- Long data: a chart with thousands of points can scroll sideways, and draws only what is near
- Zoom: with two fingers, or with buttons for everyone who can't pinch
- Round axis values, missing values, uneven dates, goal lines, colored ranges, short numbers (`$20K`)
- New data moves into place; with less motion set on the phone, it does not
- Screen readers hear a summary and go from point to point. There is a table for everyone else
- Right-to-left layouts, large text, dark mode, your own colors
- No native code of its own: works in Expo Go

## Install

```sh
npx expo install react-native-svg
npm install @editora/react-native-charts
```

Without Expo: `npm install react-native-svg @editora/react-native-charts`, then `npx pod-install`.

## A first chart

```tsx
import { Chart } from '@editora/react-native-charts';

export function Revenue() {
  return (
    <Chart
      title="Revenue"
      subtitle="In 2026"
      valuePrefix="$"
      data={[
        { label: 'Jan', value: 32000 },
        { label: 'Feb', value: 41000 },
        { label: 'Mar', value: 38500 },
      ]}
    />
  );
}
```

`type` is `line` (the default), `area`, `step`, `bar`, `scatter`, `candlestick`, `pie`, `donut` or `radar`. `data` also takes plain numbers: `data={[3, 5, null, 8]}`, where `null` leaves a gap.

## Several series

```tsx
import { Chart } from '@editora/react-native-charts';

const months = ['Jan', 'Feb', 'Mar', 'Apr'];
const points = (values: number[]) => values.map((value, index) => ({ label: months[index], value }));

export function Regions() {
  return (
    <Chart
      type="bar"
      stacked
      title="Orders"
      series={[
        { name: 'Europe', data: points([120, 140, 90, 160]) },
        { name: 'Asia', data: points([80, 95, 110, 130]) },
      ]}
      onPointSelect={(point) => console.log(point?.label, point?.values)}
    />
  );
}
```

`stacked="percent"` makes each place add up to 100%, to compare parts instead of sums. The tooltip has both.

Points with the same label belong together. The names below the chart hide and show a series; its color stays its own.

A series may have a `type` of its own, for bars with a line, and there may be lines for goals:

```tsx
import { Chart } from '@editora/react-native-charts';

export const Budget = () => (
  <Chart
    title="Sales and costs"
    series={[
      { name: 'Sales', type: 'bar', data: [32, 41, 38, 45] },
      { name: 'Costs', type: 'line', data: [28, 30, 33, 31], dash: '6 4' },
    ]}
    referenceLines={[{ value: 40, label: 'Goal' }]}
  />
);
```

All series share one axis unless you say otherwise. A series with `axis: 'end'` is measured on a second one, at the other side, with numbers of its own:

```tsx
import { Chart } from '@editora/react-native-charts';

export const Returns = () => (
  <Chart
    title="Sales and returns"
    valuePrefix="$"
    axisTitles={{ y: 'Dollars' }}
    endAxis={{ title: 'Sent back', valueSuffix: '%', domain: { min: 0 } }}
    series={[
      { name: 'Sales', type: 'bar', data: [12000, 18000, 9000, 31000] },
      { name: 'Returns', type: 'line', axis: 'end', data: [2.1, 4, 3.2, 6] },
    ]}
  />
);
```

Both axes share the lines of the grid, zero is at the same height if both have one and neither has a `domain`, and above the plot stands which series belongs to which side. Goal lines and ranges take `axis: 'end'` too. Use it with care: where the two cross depends only on how the axes were chosen. To compare the course of two measures, two charts below each other are often clearer.

## What the axes say

```tsx
import { Chart } from '@editora/react-native-charts';

const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export const Pressure = ({ values }: { values: number[] }) => (
  <Chart
    title="Blood pressure"
    axisTitles={{ x: 'Day', y: 'mmHg' }}
    referenceBands={[{ from: 90, to: 120, label: 'Normal', tone: 'success' }]}
    formatLabel={(label) => label.slice(0, 2)}
    series={[{ name: 'Morning', type: 'area', fill: 'gradient', data: values.map((value, index) => ({ label: week[index], value })) }]}
  />
);
```

`formatLabel` also gets the `x` of the point, if it has one. A band without `from` or `to` goes on to the end of the axis.

## Candlesticks

```tsx
import { Chart, type CandlePoint } from '@editora/react-native-charts';

export const Price = ({ days, average }: { days: CandlePoint[]; average: (number | null)[] }) => (
  <Chart
    title="Price"
    valuePrefix="$"
    pointWidth={12}
    startAt="end"
    zoomable
    series={[
      { name: 'Price', type: 'candlestick', data: days },
      { name: 'Average', type: 'line', data: average.map((value, index) => ({ label: days[index].label, value })) },
    ]}
  />
);
```

A point is `{ label, open, high, low, close }`. Candles that rise are hollow and those that fall are filled, so nobody needs to tell green from red. They stand at equal steps, without a gap for days on which nothing was traded. Numbers from 100 up are written without decimals; `formatValue` keeps the cents.

## Dates, and long data

With `x`, points stand where they belong, also when days are missing. When there are more points than fit, `pointWidth` makes the chart scroll. With `zoomable`, two fingers or the + and − buttons show less of the data in more detail.

```tsx
import { Chart } from '@editora/react-native-charts';

export function Weight({ entries }: { entries: { day: Date; kilos: number }[] }) {
  return <Chart title="Weight" valueSuffix=" kg" pointWidth={16} startAt="end" zoomable data={entries.map(({ day, kilos }) => ({ x: day, value: kilos }))} />;
}
```

`x` may be a number too, as in a scatter chart. Bars always stand at equal steps.

## Parts of a whole

```tsx
import { Chart } from '@editora/react-native-charts';

export const Devices = () => (
  <Chart type="donut" title="Devices" data={[{ label: 'Phone', value: 5230 }, { label: 'Computer', value: 3110 }, { label: 'Tablet', value: 940 }]} />
);
```

More than eight slices cannot be told apart, so the smallest go together as "Other" (`maxSlices`). Values that are not above zero have no slice. To compare many values, horizontal bars are easier to read.

## Gauges

```tsx
import { View } from 'react-native';
import { Gauge } from '@editora/react-native-charts';

export const Numbers = ({ goal, disk }: { goal: number; disk: number }) => (
  <View style={{ flexDirection: 'row', gap: 24 }}>
    <Gauge value={goal} valueSuffix="%" label="Of the goal" target={90} />
    <Gauge
      value={disk}
      valueSuffix="%"
      label="Storage"
      zones={[
        { to: 60, tone: 'success', label: 'Good' },
        { to: 85, tone: 'warning', label: 'Busy' },
        { to: 100, tone: 'danger', label: 'Full' },
      ]}
    />
  </View>
);
```

`shape` is `arc`, `half` or `ring`. Also `min`, `max`, `size`, `thickness`, `tone`, `renderCenter`, `formatValue`, and `value={null}` while it is not known. A zone has a `label` because its color alone does not say what it means.

## Heat maps

```tsx
import { CalendarHeatmap, Heatmap, type HeatmapPoint } from '@editora/react-native-charts';

export const Visits = ({ visits }: { visits: HeatmapPoint[] }) => (
  <Heatmap title="Visits" data={visits} rows={['Mon', 'Tue', 'Wed', 'Thu', 'Fri']} showValues onCellSelect={(cell) => console.log(cell)} />
);

export const Training = ({ days }: { days: { date: Date; value: number }[] }) => <CalendarHeatmap title="Training" data={days} tone="success" valueSuffix=" min" />;
```

A point of a `Heatmap` is `{ row, column, value }`. `CalendarHeatmap` has a column for each week of the last year, or of `from` to `to`; `weekStartsOn={0}` starts weeks on Sunday. Both scroll sideways when they are wider than the screen. With `showValues`, cells grow until every number fits. More is a stronger color; values below zero have a color of their own (`negativeTone`), and `max` says where the color is at its strongest. A day without a value and one with zero look the same, but only the second can be selected.

| Prop of both | |
| --- | --- |
| `title`, `subtitle`, `variant`, `loading`, `empty`, `mode`, `theme`, `labels`, `accessibilityLabel`, `style`, `testID` | As for `Chart` |
| `tone`, `negativeTone`, `max`, `showLegend` | The colors, and their scale below |
| `valuePrefix`, `valueSuffix`, `locale`, `formatValue` | How numbers are written |
| `interactive`, `onCellSelect`, `renderTooltip` | `onCellSelect` gets `{ row, column, value }`, with a `date` in a calendar, or `null` |

`Heatmap` also has `rows`, `columns`, `columnWidth`, `rowHeight` and `showValues`; `CalendarHeatmap` has `from`, `to`, `weekStartsOn` and `cellSize`.

## Sparklines

```tsx
import { Text, View } from 'react-native';
import { Sparkline } from '@editora/react-native-charts';

export const Row = ({ name, price, week }: { name: string; price: string; week: number[] }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    <Text style={{ flex: 1 }}>{name}</Text>
    <Sparkline values={week} tone={week[week.length - 1] >= week[0] ? 'success' : 'danger'} />
    <Text>{price}</Text>
  </View>
);
```

`type` is `line`, `area` or `bar`; also `curve`, `width`, `height`, `showLast` and `accessibilityLabel`.

## Colors

Charts follow the light or dark mode of the phone. `ChartProvider` sets the look of all charts below it, and `theme` and `mode` that of one:

```tsx
import type { ReactNode } from 'react';
import { ChartProvider } from '@editora/react-native-charts';

export const Charts = ({ children }: { children: ReactNode }) => (
  <ChartProvider theme={{ palette: ['#7c3aed', '#f59e0b', '#0891b2'], background: '#fffdf8', radius: 16, fontFamily: 'Inter' }}>{children}</ChartProvider>
);
```

The eight colors of the default `palette` are ordered so that neighbors can be told apart with every kind of color blindness, in light and dark. A series after the last color is gray. A `tone` on a series or point is `primary`, `accent`, `info`, `success`, `warning`, `danger`, `neutral`, or any color. The other parts of the theme are `text`, `mutedText`, `grid`, `axis`, `border` and `tones`. With `@editora/react-native-ui`, pass its colors: `theme={{ background: colors.raised, text: colors.text, mutedText: colors.mutedText, border: colors.border }}`.

## Your own tooltip

```tsx
import { Text } from 'react-native';
import { Chart } from '@editora/react-native-charts';

export const Sales = ({ values }: { values: number[] }) => (
  <Chart data={values} renderTooltip={({ label, value, format }) => <Text>{value === null ? 'Closed' : `${format(value)} on day ${label}`}</Text>} />
);
```

`null` shows none. `renderCenter` fills the middle of a donut, with the selected slice or `null`.

## All props of `Chart`

| Prop | |
| --- | --- |
| `data`, `series` | One series, or several: `{ name, data, type, tone, fill, dash, strokeWidth, opacity, axis }`. `fill` of an area is `true`, `false` or `gradient`. A point: `{ label, value, x, tone }`, a number or `null` |
| `type` | See above |
| `title`, `subtitle`, `variant` | `variant="minimal"` has no card |
| `height` | Of the plot with its axis. Default 220, radar 260; horizontal bars take what they need |
| `stacked`, `horizontal`, `curve` | `stacked` is `true` or `percent`, `curve` is `linear` or `smooth` |
| `domain` | `{ min, max }` of the value axis. Default: round values around the data, from zero for bars and areas |
| `endAxis` | The second value axis, for series with `axis: 'end'`: `{ title, domain, valuePrefix, valueSuffix, formatValue }` |
| `referenceLines`, `referenceBands` | `{ value, label, tone, axis }` and `{ from, to, label, tone, axis }` |
| `axisTitles`, `formatLabel` | `{ x, y }`: `x` is written below the plot, `y` above it. `formatLabel(label, x)` changes the names on the axis |
| `axis` | `both`, `x`, `y` or `none` |
| `showValues` | The number at the end of bars and lines, where it fits |
| `showPoints` | Dots on lines. Default: when there is room |
| `pointWidth`, `startAt` | Least width of a point before the chart scrolls, and whether it starts at the `start` or `end` |
| `showLegend`, `showSummary`, `showTable` | Names; total, average, highest and change of the first series; all numbers as a table |
| `maxSlices`, `renderCenter` | For pies and donuts |
| `valuePrefix`, `valueSuffix`, `locale`, `formatValue` | How numbers are written |
| `zoomable` | Zoom along the points, from all of them at once to about four. Not for horizontal bars, pies, donuts and radar |
| `interactive`, `onPointSelect`, `selectedIndex` | `onPointSelect` gets `{ index, label, x, value, series, values, share }`, or `null` when nothing is selected. With `selectedIndex` the app keeps the selection |
| `renderTooltip` | See above |
| `animated` | Default `true` |
| `loading`, `error`, `empty` | While loading, what is shown stays, but paler. `error` and `empty` are shown instead of the chart |
| `mode`, `theme`, `labels` | `labels` translates `total`, `average`, `highest`, `change`, `other`, `loading`, `empty`, `noValue`, `point`, `chart`, `summary`, `range`, `zoomIn`, `zoomOut`, `open`, `high`, `low` and `close` |
| `accessibilityLabel`, `style`, `testID` | |

## Good to know

- For a screen reader, the plot is one adjustable element: swiping up and down goes from point to point.
- On a chart that scrolls sideways a slide scrolls it. To slide along its values, hold the finger still for a moment first.
- Up to about 600 values move when they change; more change at once.
- To save or share a chart as a picture, take one of the view around it, for example with `react-native-view-shot`.
- The web is not supported here: use `Chart` from `@editora/ui-react`.

## Goes well with

- [`@editora/react-native-sortable`](./sortable.md): drag-and-drop lists and boards
- [`@editora/react-native-ui`](./ui.md): buttons, fields, sheets, date pickers and toasts
- [`@editora/react-native-icons`](./icons.md): 504 icons

## Compared with other libraries

[React Native chart libraries compared](../compare-libraries/react-native-chart-libraries.md): what else there is, and when another one is the better choice.
