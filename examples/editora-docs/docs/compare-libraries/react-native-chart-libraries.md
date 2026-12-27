---
title: "React Native chart libraries compared (2026)"
sidebar_label: React Native chart libraries
sidebar_position: 5
description: "victory-native, gifted-charts, chart-kit, ECharts and Editora compared: chart types, SVG or Skia, Expo Go, screen readers and what is paid."
keywords: [react native charts, react native chart library, expo charts, victory native alternative, react-native-chart-kit alternative, react-native-gifted-charts alternative, react-native-svg-charts alternative, react native charts expo go, accessible charts react native]
---

# React Native chart libraries compared

Chart libraries for React Native draw in one of two ways: with `react-native-svg`, which every Expo app can use, or with **Skia**, which is faster for many moving points and heavier to install. Start with that choice, then look at chart types.

:::note About this page
This page is on Editora's own docs, and one of the options is ours. We say where each library, ours included, is the better or worse choice. Versions, dates and weekly downloads are from npm on **27 December 2026**; features are from each project's own README and docs. See [Sources](#sources).
:::

## The short answer

- **Dashboards and reports in any app, also Expo Go**: [gifted-charts](#react-native-gifted-charts) for the most options, [Editora charts](#editora-charts) if touch, screen readers and dark mode should be right without work.
- **Thousands of points at 60 frames**: [Victory Native](#victory-native) or [react-native-graph](#prices-and-wallets-react-native-graph-and-wagmi-charts).
- **You know Apache ECharts**: [`@wuba/react-native-echarts`](#echarts).
- **Still on `react-native-svg-charts`**: move. Its last release was in April 2020.

## At a glance

| | Editora | gifted-charts | Victory Native | chart-kit | ECharts for RN |
| --- | --- | --- | --- | --- | --- |
| Package | `@editora/react-native-charts` | `react-native-gifted-charts` | `victory-native` | `react-native-chart-kit` | `@wuba/react-native-echarts` |
| Version | Not on npm yet | 1.4.83 | 45.0.0 | 7.0.4 | 3.1.1 |
| Released | In the next release | November 2026 | December 2026 | September 2026 | July 2026 |
| Downloads a week | None yet | 377,000 | 483,000 | 146,000 | 68,000 |
| Draws with | SVG | SVG | Skia | SVG | SVG or Skia |
| Also needs | Nothing | A gradient package below React Native 0.87 | Reanimated 4, Worklets, Gesture Handler | Nothing | echarts, zrender, Gesture Handler |
| Line, area, bar | Yes | Yes | Yes | Yes | Yes |
| Pie and donut | Yes | Yes | Yes | Yes | Yes |
| Radar | Yes | Yes | Not in its docs menu | Paid (Pro) | Yes |
| Candlestick | Yes | Yes | Yes | Paid (Pro) | Yes |
| Heat map | Yes | Not in its README | Not in its docs menu | Contribution calendar | Yes |
| Bars and lines together | Yes | Yes | Yes | Paid (Pro) | Yes |
| Screen readers described in its README | Yes: summary and point by point | No | No | No | No |
| Free | All | All | All | Basics; Pro is licensed | All |

## Editora charts

[`@editora/react-native-charts`](../react-native/charts.md) aims at charts that are finished when they appear:

```tsx
import { Chart } from '@editora/react-native-charts';

export function Revenue() {
  return (
    <Chart
      title="Revenue"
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

**Better at**: the parts that are usually left to you. A tooltip follows the finger while the page still scrolls. Long data scrolls or zooms, also with buttons. A screen reader hears a summary and steps through the points, and everyone can open a table. Right-to-left layouts, large text and dark mode work. The same `data` and `series` draw on the web with [`@editora/ui-react`](../ui-react/api/chart.md).

**Worse at**: motion and decoration. Up to about 600 values move when they change; there are no 3D bars, and drawing with SVG will not keep up with Skia for live data. It is new and has few users.

## react-native-gifted-charts

[gifted-charts](https://github.com/Abhinandan-Kushwaha/react-native-gifted-charts) has the most props of all, including gradients, 3D bars, population pyramids and bubble charts, and a good gallery to copy from. The other side is many props to learn, and accessibility is your work.

## Victory Native

[Victory Native](https://github.com/FormidableLabs/victory-native-xl) gives you a canvas, scales and gestures and lets you compose the chart, drawn with Skia. It is fast and flexible. Version 45 is strict: React Native 0.86 or later, React 19, the New Architecture and the package `react-native-skia`, which replaces `@shopify/react-native-skia`. Plan a native rebuild.

## react-native-chart-kit

[chart-kit](https://github.com/chart-kit/react-native-chart-kit) was quiet for a long time and came back with version 7 and a new `/v2` import. The basic charts are free. Radar, combined charts, candle bars, live bars and image export are in the paid Pro version.

## ECharts

[@wuba/react-native-echarts](https://github.com/wuba/react-native-echarts) runs Apache ECharts on SVG or Skia, without a WebView. You get nearly every chart type there is and can share options with your website. ECharts itself is a large library, so check your bundle size.

## Prices and wallets: react-native-graph and wagmi-charts

[react-native-graph](https://github.com/margelo/react-native-graph) draws one thing very well: a smooth line you slide along. [react-native-wagmi-charts](https://www.npmjs.com/package/react-native-wagmi-charts) adds candlesticks with price and date labels. Both were made for crypto and stock apps, not for general dashboards.

## How to choose

1. If you must stay in Expo Go or avoid native upgrades, choose an SVG library.
2. Try your longest data set and your smallest phone before you decide.
3. Turn on VoiceOver or TalkBack and open the demo. Many charts are silent.

## Sources

- npm: [victory-native](https://www.npmjs.com/package/victory-native), [react-native-gifted-charts](https://www.npmjs.com/package/react-native-gifted-charts), [react-native-chart-kit](https://www.npmjs.com/package/react-native-chart-kit), [@wuba/react-native-echarts](https://www.npmjs.com/package/@wuba/react-native-echarts), [react-native-graph](https://www.npmjs.com/package/react-native-graph), [react-native-svg-charts](https://www.npmjs.com/package/react-native-svg-charts)

Something out of date? [Open an issue](https://github.com/ajaykr089/Editora/issues) and we will correct it.
