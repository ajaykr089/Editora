import { Platform } from 'react-native';
import { parseColor, type Rgba } from './css';

export interface ContentColors {
  text: string;
  /** Captions, quotes and finished checklist items. */
  mutedText: string;
  /** What the content is shown on. Not painted: it is used to keep the colors people chose readable. */
  background: string;
  link: string;
  border: string;
  codeBackground: string;
  codeText: string;
  tableHeaderBackground: string;
  mentionText: string;
  mentionBackground: string;
  checkbox: string;
  checkmark: string;
  /** Behind text with a comment, and with a resolved one. */
  commentBackground: string;
  resolvedCommentBackground: string;
  insertBackground: string;
  deleteBackground: string;
  changeBackground: string;
  insertBar: string;
  deleteBar: string;
  changeBar: string;
}

/** One family for every weight, or a family per style, which custom fonts on Android need. */
export type FontFamily = string | { regular: string; bold?: string; italic?: string; boldItalic?: string };

export interface ContentTheme {
  /** The size of normal text. Everything else follows it. Default 16. */
  fontSize?: number;
  /** A multiple of the text size. Default 1.6, as in the editor. */
  lineHeight?: number;
  fontFamily?: FontFamily;
  headingFontFamily?: FontFamily;
  monoFontFamily?: string;
  /** The space between paragraphs, as a multiple of the text size. Default 1. */
  paragraphSpacing?: number;
  /** The corners of pictures, code and cards. Default 4. */
  radius?: number;
  colors?: Partial<ContentColors>;
}

export interface ResolvedTheme {
  dark: boolean;
  fontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  radius: number;
  fontFamily?: FontFamily;
  headingFontFamily?: FontFamily;
  monoFontFamily: string;
  serifFontFamily: string;
  colors: ContentColors;
  /** The colors sums are done with. */
  text: Rgba;
  background: Rgba;
}

const LIGHT: ContentColors = {
  text: '#1f2937',
  mutedText: '#5f6673',
  background: '#ffffff',
  link: '#0066cc',
  border: '#d4d4d8',
  codeBackground: '#f5f5f5',
  codeText: '#1f2937',
  tableHeaderBackground: '#f5f5f5',
  mentionText: '#1d4ed8',
  mentionBackground: '#e8f0ff',
  checkbox: '#0066cc',
  checkmark: '#ffffff',
  commentBackground: 'rgba(250, 204, 21, 0.34)',
  resolvedCommentBackground: 'rgba(148, 163, 184, 0.2)',
  insertBackground: 'rgba(22, 163, 74, 0.2)',
  deleteBackground: 'rgba(220, 38, 38, 0.16)',
  changeBackground: 'rgba(124, 58, 237, 0.1)',
  insertBar: '#16a34a',
  deleteBar: '#dc2626',
  changeBar: '#7c3aed',
};
const DARK: ContentColors = {
  ...LIGHT,
  text: '#ecf3ff',
  mutedText: '#a9b4c6',
  background: '#111827',
  link: '#8ab4ff',
  border: '#4b5563',
  codeBackground: '#1b2430',
  codeText: '#e7effc',
  tableHeaderBackground: '#252b36',
  mentionText: '#bfdbfe',
  mentionBackground: 'rgba(37, 99, 235, 0.25)',
  checkbox: '#4d8dff',
  checkmark: '#0b1220',
  changeBackground: 'rgba(167, 139, 250, 0.2)',
  insertBar: '#4ade80',
  deleteBar: '#f87171',
  changeBar: '#a78bfa',
};

export function resolveTheme(theme: ContentTheme, dark: boolean): ResolvedTheme {
  const colors: ContentColors = { ...(dark ? DARK : LIGHT) };
  for (const [name, value] of Object.entries(theme.colors ?? {})) if (value) colors[name as keyof ContentColors] = value;
  return {
    dark,
    fontSize: theme.fontSize ?? 16,
    lineHeight: theme.lineHeight ?? 1.6,
    paragraphSpacing: theme.paragraphSpacing ?? 1,
    radius: theme.radius ?? 4,
    fontFamily: theme.fontFamily,
    headingFontFamily: theme.headingFontFamily ?? theme.fontFamily,
    monoFontFamily: theme.monoFontFamily ?? (Platform.OS === 'ios' ? 'Menlo' : 'monospace'),
    serifFontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    colors,
    text: parseColor(colors.text) ?? (dark ? [236, 243, 255, 1] : [31, 41, 55, 1]),
    background: parseColor(colors.background) ?? (dark ? [17, 24, 39, 1] : [255, 255, 255, 1]),
  };
}
