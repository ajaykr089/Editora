import type { ReactNode } from 'react';
import { I18nManager, Platform, Text as NativeText, type StyleProp, type TextProps as NativeTextProps, type TextStyle } from 'react-native';
import { useTheme } from './context';
import type { Theme, Tone } from './theme';

export type Weight = 'regular' | 'medium' | 'bold';
const WEIGHTS = { regular: '400', medium: '500', bold: '700' } as const;
const SIZES = { xs: [12, 16], sm: [14, 20], md: [16, 24], lg: [18, 26] } as const;
const HEADINGS = { 1: [28, 34], 2: [24, 30], 3: [20, 26], 4: [17, 24] } as const;

/** A custom font has its weight in its name. Asking for bold as well would make Android choose another font. */
export const fontOf = (theme: Theme, weight: Weight = 'regular') => {
  const family = theme.fonts[weight] ?? theme.fonts.regular;
  return theme.fonts[weight] ? { fontFamily: family } : { fontFamily: family, fontWeight: WEIGHTS[weight] };
};

/** On the iPhone, a Latin name in an Arabic app would be on the left. There, 'left' is the side where lines start. */
const atStart = () => (Platform.OS === 'ios' && I18nManager.isRTL ? ({ textAlign: 'left' } as const) : undefined);

export interface TextProps extends NativeTextProps {
  children?: ReactNode;
  size?: keyof typeof SIZES;
  weight?: Weight;
  tone?: Tone | 'muted';
  style?: StyleProp<TextStyle>;
}

export function Text({ size = 'md', weight = 'regular', tone = 'neutral', style, ...props }: TextProps) {
  const theme = useTheme();
  const [fontSize, lineHeight] = SIZES[size];
  return <NativeText {...props} style={[fontOf(theme, weight), { fontSize, lineHeight, color: tone === 'muted' ? theme.colors.mutedText : theme.tones[tone].text }, atStart(), style]} />;
}

export interface HeadingProps extends NativeTextProps {
  children?: ReactNode;
  level?: 1 | 2 | 3 | 4;
  style?: StyleProp<TextStyle>;
}

export function Heading({ level = 2, style, ...props }: HeadingProps) {
  const theme = useTheme();
  const [fontSize, lineHeight] = HEADINGS[level];
  return <NativeText accessibilityRole="header" {...props} style={[fontOf(theme, 'bold'), { fontSize, lineHeight, color: theme.colors.text }, atStart(), style]} />;
}
