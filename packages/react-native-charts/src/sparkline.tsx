import { memo } from 'react';
import { I18nManager, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { areaPath, barPath, linePath, thinOut, type Point } from './shapes';
import { toneColor, useChartTheme } from './theme';
import type { ChartTone } from './types';

export interface SparklineProps {
  values: readonly (number | null)[];
  type?: 'line' | 'area' | 'bar';
  curve?: 'linear' | 'smooth';
  width?: number;
  height?: number;
  tone?: ChartTone;
  /** A dot on the last value. */
  showLast?: boolean;
  /** Without it, screen readers skip the picture: say the number beside it. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A small chart without axes, for a row of a list or beside a number. */
export const Sparkline = memo(function Sparkline({ values, type = 'line', curve = 'linear', width = 96, height = 28, tone, showLast = type !== 'bar', accessibilityLabel, style, testID }: SparklineProps) {
  const theme = useChartTheme();
  const color = toneColor(theme, tone) ?? theme.palette[0];
  const known = values.map((value) => (value !== null && Number.isFinite(value) ? value : null));
  const [low, high] = known.reduce<[number, number]>(([a, b], value) => (value === null ? [a, b] : [Math.min(a, value), Math.max(b, value)]), type === 'line' ? [Infinity, -Infinity] : [0, 0]);
  const edge = 4;
  const at = (value: number) => (high > low ? edge + (1 - (value - low) / (high - low)) * (height - 2 * edge) : height / 2);
  const step = type === 'bar' ? width / Math.max(1, known.length) : (width - 2 * edge) / Math.max(1, known.length - 1);
  const place = (index: number) => {
    const x = type === 'bar' ? (index + 0.5) * step : edge + index * step;
    return I18nManager.isRTL ? width - x : x;
  };
  const parts: Point[][] = [];
  known.forEach((value, index) => {
    if (value === null) return;
    if (index === 0 || known[index - 1] === null) parts.push([]);
    parts[parts.length - 1].push([place(index), at(value)]);
  });
  const last = parts[parts.length - 1]?.slice(-1)[0];
  const base = at(0);
  const thick = Math.max(1, Math.min(10, step - 2));
  return (
    <View testID={testID} pointerEvents="none" style={[{ width, height, direction: 'ltr' }, style]} accessible={!!accessibilityLabel} accessibilityRole={accessibilityLabel ? 'image' : undefined} accessibilityLabel={accessibilityLabel} accessibilityElementsHidden={!accessibilityLabel} importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {type === 'bar' ? (
          <Path d={parts.flat().map(([x, y]) => barPath(x - thick / 2, Math.min(y, base), thick, Math.max(1, Math.abs(base - y)), y <= base ? 'top' : 'bottom')).join('')} fill={color} />
        ) : (
          parts.map((part, index) => {
            const points = curve === 'smooth' ? part : thinOut(part, width);
            return [
              type === 'area' ? <Path key={`${index}a`} d={areaPath(points, points.map(([x]) => [x, base] as const), curve)} fill={color} fillOpacity={0.14} /> : null,
              <Path key={index} d={linePath(points, curve)} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />,
            ];
          })
        )}
        {showLast && last ? <Circle cx={last[0]} cy={last[1]} r={3} fill={color} /> : null}
      </Svg>
    </View>
  );
});
