import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme, useWindowDimensions } from 'react-native';
import type { ChartTone } from './types';

export interface ChartTheme {
  /** Behind the chart. Also the gaps between bars and slices, so it must match what is really there. */
  background: string;
  text: string;
  mutedText: string;
  grid: string;
  /** The line at zero. */
  axis: string;
  border: string;
  /** Colors of series and slices, in order. What comes after the last one gets `neutral`. */
  palette: readonly string[];
  tones: Record<'primary' | 'accent' | 'info' | 'success' | 'warning' | 'danger' | 'neutral', string>;
  radius: number;
  fontFamily?: string;
}

/** The theme in use. `single` is for what has one color only: a chart with one series, a sparkline, a gauge, a heatmap. */
export type UsedTheme = ChartTheme & { single: string };

export type ChartThemeOptions = Partial<Omit<ChartTheme, 'tones'>> & { tones?: Partial<ChartTheme['tones']> };

// The order matters: neighbors can be told apart with every kind of color blindness.
export const lightTheme: ChartTheme = {
  background: '#ffffff', text: '#1f2937', mutedText: '#5f6673', grid: '#e7e8eb', axis: '#b6bac2', border: '#d4d4d8',
  palette: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  tones: { primary: '#257de0', accent: '#6a4ce2', info: '#0e7490', success: '#15803d', warning: '#b45309', danger: '#dc2626', neutral: '#8a91a0' },
  radius: 10,
};
export const darkTheme: ChartTheme = {
  background: '#1f2937', text: '#ecf3ff', mutedText: '#a9b4c6', grid: '#334054', axis: '#64748b', border: '#4b5563',
  palette: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  tones: { primary: '#338ced', accent: '#9887ef', info: '#4cc3d6', success: '#4ade80', warning: '#fbbf24', danger: '#f87171', neutral: '#8391a7' },
  radius: 10,
};

interface Settings {
  /** Default: as the phone is set. */
  mode?: 'light' | 'dark';
  theme?: ChartThemeOptions;
}
const Context = createContext<Settings>({});

/** One look for all charts below it. */
export function ChartProvider({ mode, theme, children }: Settings & { children?: ReactNode }) {
  const above = useContext(Context);
  const value = useMemo(() => ({ mode: mode ?? above.mode, theme: merge(above.theme, theme) }), [above, mode, theme]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

const given = <T extends object>(options: T | undefined): Partial<T> => Object.fromEntries(Object.entries(options ?? {}).filter(([, value]) => value !== undefined)) as Partial<T>;
const merge = (a: ChartThemeOptions = {}, b: ChartThemeOptions = {}): ChartThemeOptions => ({ ...given(a), ...given(b), tones: { ...given(a.tones), ...given(b.tones) } });

export function useChartTheme(own: Settings = {}): UsedTheme {
  const above = useContext(Context);
  const scheme = useColorScheme();
  const mode = own.mode ?? above.mode ?? (scheme === 'dark' ? 'dark' : 'light');
  return useMemo(() => {
    const base = mode === 'dark' ? darkTheme : lightTheme;
    const chosen = merge(above.theme, own.theme);
    const tones = { ...base.tones, ...chosen.tones };
    // With no palette of its own, an app that set its primary color expects to see it.
    return { ...base, ...chosen, tones, single: chosen.palette?.[0] ?? tones.primary } as UsedTheme;
  }, [mode, above.theme, own.theme]);
}

export const toneColor = (theme: ChartTheme, tone: ChartTone | undefined): string | undefined => {
  const name = tone?.trim();
  if (!name) return undefined;
  return Object.prototype.hasOwnProperty.call(theme.tones, name) ? theme.tones[name as keyof ChartTheme['tones']] : name;
};
export const seriesColor = (theme: ChartTheme, { tone, order }: { tone?: ChartTone; order: number }): string => toneColor(theme, tone) ?? theme.palette[order] ?? theme.tones.neutral;

const LARGEST = 1.6;
export interface TextSize {
  /** For `maxFontSizeMultiplier`: larger text would leave no room for the chart. */
  most: number;
  scale: number;
  line: number;
  /** About how wide a text of the axes is. */
  width: (text: string) => number;
}
export function useTextSize(): TextSize {
  const { fontScale = 1 } = useWindowDimensions();
  const scale = Math.max(0.8, Math.min(fontScale || 1, LARGEST));
  // Characters of Chinese, Japanese and Korean are about twice as wide.
  return useMemo(() => ({ most: LARGEST, scale, line: Math.ceil(14 * scale), width: (text) => [...text].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2e7f ? 11.5 : char === '\u2068' || char === '\u2069' ? 0 : 6.4), 0) * scale }), [scale]);
}
