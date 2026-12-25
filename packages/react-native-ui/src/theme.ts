import { Platform } from 'react-native';
import { mix, readable, readableOn } from './color';

export type Tone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
export type Mode = 'light' | 'dark';

/** The colors an app chooses. Everything else is worked out from them. */
export interface ThemeColors {
  background: string;
  /** Cards and other quiet areas. */
  surface: string;
  /** Dialogs, sheets and toasts. */
  raised: string;
  text: string;
  mutedText: string;
  border: string;
  primary: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
}

export interface ToneColors {
  /** A filled button. */
  solid: string;
  /** Text on `solid`. */
  onSolid: string;
  /** A light tint, for badges and alerts. */
  soft: string;
  /** Text in this tone. It can be read on `soft` and on every surface. */
  text: string;
}

/** Font families by weight: in React Native, each weight of a custom font is a family of its own. */
export interface ThemeFonts {
  regular?: string;
  medium?: string;
  bold?: string;
}

export interface ThemeOptions {
  colors?: Partial<ThemeColors>;
  /** Corner radius of buttons and fields. Cards and dialogs are a little rounder. Default 8. */
  radius?: number;
  fonts?: ThemeFonts;
}

export interface Theme {
  mode: Mode;
  colors: ThemeColors & {
    /** The edge of fields and checkboxes: strong enough to be seen (3:1). */
    fieldBorder: string;
    /** Buttons and rows that are pressed, and tracks. */
    fill: string;
    placeholder: string;
    /** Behind dialogs and sheets. */
    overlay: string;
  };
  tones: Record<Tone, ToneColors>;
  radius: number;
  fonts: ThemeFonts;
}

const BASE: Record<Mode, ThemeColors> = {
  light: {
    background: '#ffffff', surface: '#f4f4f5', raised: '#ffffff', text: '#1f2937', mutedText: '#5f6673', border: '#d4d4d8',
    primary: '#1d4ed8', success: '#15803d', warning: '#b45309', danger: '#dc2626', info: '#0e7490',
  },
  dark: {
    background: '#111827', surface: '#1f2937', raised: '#1f2937', text: '#ecf3ff', mutedText: '#a9b4c6', border: '#4b5563',
    primary: '#8ab4ff', success: '#4ade80', warning: '#fbbf24', danger: '#f87171', info: '#4cc3d6',
  },
};

export function createTheme(mode: Mode = 'light', { colors: chosen, radius = 8, fonts = {} }: ThemeOptions = {}): Theme {
  const colors = { ...BASE[mode] };
  for (const [name, color] of Object.entries(chosen ?? {})) if (color) colors[name as keyof ThemeColors] = color;
  const surfaces = [colors.background, colors.surface, colors.raised];
  const fill = mix(colors.surface, colors.text, 0.1);
  const tone = (solid: string): ToneColors => {
    const soft = mix(colors.raised, solid, mode === 'light' ? 0.12 : 0.2);
    return { solid, onSolid: readableOn(solid), soft, text: readable(solid, colors.text, [...surfaces, soft]) };
  };
  return {
    mode,
    radius,
    fonts,
    colors: {
      ...colors,
      fill,
      fieldBorder: readable(mix(colors.background, colors.text, 0.5), colors.text, surfaces, 3),
      placeholder: readable(mix(colors.background, colors.text, 0.6), colors.text, surfaces),
      overlay: 'rgba(0, 0, 0, 0.5)',
    },
    tones: {
      neutral: { solid: colors.text, onSolid: readableOn(colors.text), soft: fill, text: colors.text },
      primary: tone(colors.primary),
      success: tone(colors.success),
      warning: tone(colors.warning),
      danger: tone(colors.danger),
      info: tone(colors.info),
    },
  };
}

/** The theme in the form React Navigation and Expo Router take, so that headers and tab bars match. */
export function toNavigationTheme({ mode, colors, tones, fonts }: Theme) {
  const font = <W extends '400' | '500' | '600' | '700'>(family: string | undefined, fontWeight: W) => ({
    fontFamily: family ?? fonts.regular ?? (Platform.OS === 'ios' ? 'System' : 'sans-serif'),
    // A custom family has its weight already.
    fontWeight: family ? ('normal' as const) : fontWeight,
  });
  return {
    dark: mode === 'dark',
    colors: { primary: tones.primary.text, background: colors.background, card: colors.raised, text: colors.text, border: colors.border, notification: tones.danger.solid },
    fonts: { regular: font(fonts.regular, '400'), medium: font(fonts.medium, '500'), bold: font(fonts.bold, '600'), heavy: font(fonts.bold, '700') },
  };
}
