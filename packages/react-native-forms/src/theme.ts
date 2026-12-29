import { mix, readable, readableOn } from './color';

export interface FormColors {
  background: string;
  /** Fields, and the rows of a list. */
  surface: string;
  text: string;
  mutedText: string;
  border: string;
  primary: string;
  danger: string;
}

export interface FormTheme {
  colors?: Partial<FormColors>;
  /** Corner radius of fields and buttons. Default 10. */
  radius?: number;
  /** Before the phone's own text size. Default 16. */
  fontSize?: number;
  fontFamily?: string;
  boldFontFamily?: string;
}

const LIGHT: FormColors = { background: '#ffffff', surface: '#ffffff', text: '#1f2937', mutedText: '#5f6673', border: '#d4d4d8', primary: '#1d4ed8', danger: '#dc2626' };
const DARK: FormColors = { background: '#111827', surface: '#1f2937', text: '#ecf3ff', mutedText: '#a9b4c6', border: '#4b5563', primary: '#8ab4ff', danger: '#f87171' };

export type Look = ReturnType<typeof createLook>;

export function createLook(dark: boolean, { colors: chosen, radius = 10, fontSize = 16, fontFamily, boldFontFamily }: FormTheme = {}) {
  const colors = { ...(dark ? DARK : LIGHT) };
  for (const [name, color] of Object.entries(chosen ?? {})) if (color) colors[name as keyof FormColors] = color;
  const { background, surface, text, primary } = colors;
  const chosenBack = mix(surface, primary, dark ? 0.24 : 0.1);
  const on = [background, surface];
  return {
    dark,
    radius,
    fontSize,
    font: fontFamily ? { fontFamily } : {},
    bold: boldFontFamily ? { fontFamily: boldFontFamily } : { ...(fontFamily ? { fontFamily } : {}), fontWeight: '600' as const },
    colors: {
      ...colors,
      chosen: chosenBack,
      pressed: mix(surface, text, 0.08),
      fieldBorder: readable(colors.border, text, on, 3),
      mutedText: readable(colors.mutedText, text, on),
      onPrimary: readableOn(primary),
      primaryText: readable(primary, text, [...on, chosenBack]),
      dangerText: readable(colors.danger, text, on),
    },
  };
}
