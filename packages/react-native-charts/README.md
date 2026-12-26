# @editora/react-native-charts

Charts for React Native and Expo, drawn with `react-native-svg`. They take the same `data` and `series` as the charts for the web in `@editora/ui-react`, and look at home on a phone: a finger picks a point, long charts scroll, and dark mode follows the phone.

- **Lines, areas, steps, bars, scatter, pies, donuts, radar**, and small **sparklines** for lists
- Bars side by side, on each other (`stacked`) or lying down (`horizontal`), and bars with lines in one chart
- Touch: tap, or slide along the chart, for a tooltip with all series. The page around it still scrolls up and down
- Long data: a chart with thousands of points can scroll sideways, and draws only what is near
- Zoom: with two fingers, or with buttons for everyone who can't pinch
- Round axis values, missing values, uneven dates, goal lines, short numbers (`$20K`)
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

`type` is `line` (the default), `area`, `step`, `bar`, `scatter`, `pie`, `donut` or `radar`. `data` also takes plain numbers: `data={[3, 5, null, 8]}`, where `null` leaves a gap.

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

All series share one axis. For two measures of different size, use two charts.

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
| `data`, `series` | One series, or several: `{ name, data, type, tone, fill, dash, strokeWidth, opacity }`. A point: `{ label, value, x, tone }`, a number or `null` |
| `type` | See above |
| `title`, `subtitle`, `variant` | `variant="minimal"` has no card |
| `height` | Of the plot with its axis. Default 220, radar 260; horizontal bars take what they need |
| `stacked`, `horizontal`, `curve` | `curve` is `linear` or `smooth` |
| `domain` | `{ min, max }` of the value axis. Default: round values around the data, from zero for bars and areas |
| `referenceLines` | `{ value, label, tone }` |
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
| `mode`, `theme`, `labels` | `labels` translates `total`, `average`, `highest`, `change`, `other`, `loading`, `empty`, `noValue`, `point`, `chart`, `summary`, `range`, `zoomIn` and `zoomOut` |
| `accessibilityLabel`, `style`, `testID` | |

## Good to know

- For a screen reader, the plot is one adjustable element: swiping up and down goes from point to point.
- On a chart that scrolls sideways a slide scrolls it. To slide along its values, hold the finger still for a moment first.
- Up to about 600 values move when they change; more change at once.
- The web is not supported here: use `Chart` from `@editora/ui-react`.

## License

MIT
