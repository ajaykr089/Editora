import type { ContentTheme } from '@editora/react-native-viewer';
import { contrast, mix, readable, readableOn } from './color';

export interface PreviewColors {
  /** Behind text, and the bars. */
  background: string;
  /** Behind the pages of a PDF file, and pictures. */
  behind: string;
  text: string;
  mutedText: string;
  border: string;
  primary: string;
  danger: string;
  /** What a search found. */
  found: string;
  /** The one of them people are at. */
  foundActive: string;
}
export interface PreviewTheme {
  colors?: Partial<PreviewColors>;
  /** Of text in documents and bars. Default 16. */
  fontSize?: number;
  fontFamily?: string;
  boldFontFamily?: string;
  /** More about how Word, Markdown and HTML files look: see `@editora/react-native-viewer`. */
  content?: ContentTheme;
}
const LIGHT: PreviewColors = { background: '#ffffff', behind: '#e4e4e7', text: '#1f2937', mutedText: '#5f6673', border: '#d4d4d8', primary: '#1d4ed8', danger: '#dc2626', found: '#fde68a', foundActive: '#fb923c' };
const DARK: PreviewColors = { background: '#111827', behind: '#0b1120', text: '#ecf3ff', mutedText: '#a9b4c6', border: '#4b5563', primary: '#8ab4ff', danger: '#f87171', found: '#6b4f00', foundActive: '#a34400' };

export type Look = ReturnType<typeof createLook>;
export function createLook(dark: boolean, { colors: chosen, fontSize = 16, fontFamily, boldFontFamily, content }: PreviewTheme = {}) {
  const colors = { ...(dark ? DARK : LIGHT) };
  for (const [name, color] of Object.entries(chosen ?? {})) if (color) colors[name as keyof PreviewColors] = color;
  const { background, text } = colors;
  const surface = mix(background, text, 0.06);
  const on = [background, surface];
  const font = fontFamily ? { fontFamily } : {};
  return {
    dark,
    fontSize,
    font,
    bold: boldFontFamily ? { fontFamily: boldFontFamily } : { ...font, fontWeight: '600' as const },
    colors: {
      ...colors,
      surface,
      mutedText: readable(colors.mutedText, text, on),
      placeholder: readable(mix(surface, text, 0.6), text, [surface]),
      onPrimary: readableOn(colors.primary),
      primaryText: readable(colors.primary, text, on),
      dangerText: readable(colors.danger, text, on),
      onFound: contrast(text, colors.found) >= 4.5 ? text : readableOn(colors.found),
      onFoundActive: contrast(text, colors.foundActive) >= 4.5 ? text : readableOn(colors.foundActive),
    },
    content: {
      fontSize,
      ...(fontFamily ? { fontFamily: { regular: fontFamily, bold: boldFontFamily ?? fontFamily } } : {}),
      ...content,
      colors: { background, text, mutedText: colors.mutedText, border: colors.border, link: colors.primary, ...content?.colors },
    } satisfies ContentTheme,
  };
}
