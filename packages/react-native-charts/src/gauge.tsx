import { useMemo, type ReactNode } from 'react';
import { I18nManager, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useMotion, type Frame } from './motion';
import { Words } from './parts';
import { clamp, createFormat } from './scale';
import { arcPath, turned } from './shapes';
import { toneColor, useChartTheme, useTextSize, type ChartThemeOptions } from './theme';
import type { ChartTone } from './types';

/** From the end of the zone before it up to `to`. */
export interface GaugeZone {
  to: number;
  tone: ChartTone;
  /** Said and shown while the value is in it, so that its color is not all there is. */
  label?: string;
}
export interface GaugeProps {
  /** `null` while it is not known. */
  value: number | null;
  /** Default 0. */
  min?: number;
  /** Default 100. */
  max?: number;
  /** Default `arc`: open at its lower side. */
  shape?: 'ring' | 'arc' | 'half';
  /** What it is, below the number. */
  label?: string;
  /** Width and, but for `half`, height. Default 160. */
  size?: number;
  /** Of the ring. Default a tenth of its size. */
  thickness?: number;
  tone?: ChartTone;
  zones?: readonly GaugeZone[];
  /** A mark on the ring, such as a goal. */
  target?: number;
  valuePrefix?: string;
  valueSuffix?: string;
  locale?: string;
  formatValue?: (value: number) => string;
  /** In the middle, instead of the number and its label. */
  renderCenter?: (value: number | null) => ReactNode;
  /** Default true; always off when the phone is set to less motion. */
  animated?: boolean;
  mode?: 'light' | 'dark';
  theme?: ChartThemeOptions;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const FULL = Math.PI * 2;
/** How much of the circle there is; the rest is open at the lower side. */
const SWEEPS = { ring: FULL, arc: FULL * 0.75, half: FULL / 2 };

/** One value between two ends: progress, or how full, fast or good something is. */
export function Gauge({ value, min = 0, max = 100, shape = 'arc', label, size = 160, thickness, tone, zones, target, valuePrefix, valueSuffix, locale, formatValue, renderCenter, animated = true, mode, theme: ownTheme, accessibilityLabel, style, testID }: GaugeProps) {
  const theme = useChartTheme({ mode, theme: ownTheme });
  const text = useTextSize();
  const format = useMemo(() => createFormat({ locale, prefix: valuePrefix, suffix: valueSuffix }), [locale, valuePrefix, valueSuffix]);
  const known = value !== null && Number.isFinite(value) ? value : null;
  const spread = max > min ? max - min : 1;
  const part = (one: number) => clamp((one - min) / spread, 0, 1);
  const share = known === null ? 0 : part(known);
  const frameOf = useMemo<Frame>(() => ({ id: String(share), min: 0, max: 1, isHeavy: false, values: new Map([['', new Map([['', share]])]]) }), [share]);
  const { frame } = useMotion(frameOf, animated);
  const now = clamp(frame.values.get('')?.get('') ?? 0, 0, 1);

  const wide = Math.max(2, Math.min(thickness ?? size / 10, size / 2));
  const middle = size / 2;
  const radius = Math.max(1, middle - wide / 2 - 1);
  const sweep = SWEEPS[shape];
  const isRing = shape === 'ring';
  const height = shape === 'half' ? middle + wide / 2 + 1 : shape === 'arc' ? middle + Math.cos(Math.PI / 4) * radius + wide / 2 + 1 : size;
  // From right to left, a gauge fills the other way round.
  const turn = I18nManager.isRTL ? -1 : 1;
  const start = isRing ? 0 : -turn * (sweep / 2);
  const angle = (one: number) => start + turn * one * sweep;
  const arc = (from: number, to: number) => arcPath(middle, radius, angle(from), angle(to));

  const all = zones?.length ? [...zones].filter(({ to }) => Number.isFinite(to)).sort((a, b) => a.to - b.to) : [];
  const zone = known === null ? undefined : all.find(({ to }) => known <= to) ?? all[all.length - 1];
  const color = toneColor(theme, zone?.tone ?? tone) ?? theme.palette[0];
  const said = known === null ? '–' : (formatValue ?? format.value)(known);
  // Round ends reach beyond their arc; zones side by side leave a little room.
  const cap = wide / 2 / radius / sweep;
  const [mark, end] = target === undefined || !Number.isFinite(target) ? [] : [turned(middle, radius - wide / 2 - 2, angle(part(target))), turned(middle, radius + wide / 2 + 1, angle(part(target)))];
  const inner = Math.max(1, (radius - wide / 2) * 2 * (shape === 'half' ? 0.8 : 0.86));
  // The text follows the text size of the phone, as far as it has room inside of the arc.
  const hole = radius - wide / 2;
  const [big, line, letters] = [size * 0.22, size < 140 ? 14 : 18, size < 140 ? 11 : 13];
  const lines = label ? (shape !== 'half' && text.width(label) * (letters / 11) > inner ? 2 : 1) : 0;
  const scale = Math.min(text.scale, (shape === 'half' ? hole * 0.86 + wide / 2 : hole * 1.6) / (big + line * (lines + (zone?.label ? 1 : 0))));
  // A long number gets smaller letters. What the phone has for that makes them tiny on iOS.
  const digits = Math.min(size * 0.17 * scale, (inner * 10 * text.scale) / Math.max(1, text.width(said)));
  const small = { fontSize: letters * scale, lineHeight: Math.ceil(line * scale), textAlign: 'center' } as const;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityValue={{ text: `${said}${zone?.label ? `, ${zone.label}` : ''}` }}
      style={[{ width: size, height, direction: 'ltr' }, style]}
    >
      <Svg width={size} height={height} viewBox={`0 0 ${size} ${height}`}>
        {all.length && !isRing ? (
          all.map(({ tone: own }, index) => {
            const [from, to] = [index ? part(all[index - 1].to) : 0, index === all.length - 1 ? 1 : part(all[index].to)];
            const gap = 1 / radius / sweep;
            return to - from > 2 * gap ? <Path key={index} d={arc(from + (index ? gap : 0), to - (index < all.length - 1 ? gap : 0))} stroke={toneColor(theme, own) ?? theme.grid} strokeOpacity={0.25} strokeWidth={wide} fill="none" /> : null;
          })
        ) : (
          <Path d={arc(0, 1)} stroke={theme.grid} strokeWidth={wide} strokeLinecap={isRing ? 'butt' : 'round'} fill="none" />
        )}
        {known !== null && now > 0 ? <Path d={arc(0, all.length && !isRing ? now : Math.max(now, isRing ? cap / 10 : 0.001))} stroke={color} strokeWidth={wide} strokeLinecap={all.length && !isRing ? 'butt' : 'round'} fill="none" /> : null}
        {mark && end ? <Path d={`M${mark[0].toFixed(2)} ${mark[1].toFixed(2)}L${end[0].toFixed(2)} ${end[1].toFixed(2)}`} stroke={theme.background} strokeWidth={7} strokeLinecap="round" fill="none" /> : null}
        {mark && end ? <Path d={`M${mark[0].toFixed(2)} ${mark[1].toFixed(2)}L${end[0].toFixed(2)} ${end[1].toFixed(2)}`} stroke={theme.text} strokeWidth={3} strokeLinecap="round" fill="none" /> : null}
      </Svg>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: (size - inner) / 2, width: inner, alignItems: 'center', ...(shape === 'half' ? { bottom: 0 } : { top: 0, height: size, justifyContent: 'center' }) }}
      >
        {renderCenter ? renderCenter(known) : (
          <>
            <Words theme={theme} size={text} bold allowFontScaling={false} style={{ fontSize: digits, lineHeight: Math.ceil(big * scale), fontVariant: ['tabular-nums'] }}>{said}</Words>
            {label ? <Words theme={theme} size={text} muted lines={lines} allowFontScaling={false} style={small}>{label}</Words> : null}
            {zone?.label ? <Words theme={theme} size={text} bold allowFontScaling={false} style={small}>{zone.label}</Words> : null}
          </>
        )}
      </View>
    </View>
  );
}
