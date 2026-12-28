import { mix, readable, readableOn } from './color';

export interface DataGridColors {
  background: string;
  /** Header, totals and fields. */
  surface: string;
  /** The menu that comes up from below. */
  raised: string;
  text: string;
  mutedText: string;
  border: string;
  primary: string;
  danger: string;
}

export interface DataGridTheme {
  colors?: Partial<DataGridColors>;
  /** Corner radius of fields and buttons. Default 8. */
  radius?: number;
  /** Size of the text in cells, before the phone's own text size. Default 14. */
  fontSize?: number;
  fontFamily?: string;
  boldFontFamily?: string;
}

const LIGHT: DataGridColors = { background: '#ffffff', surface: '#f4f4f5', raised: '#ffffff', text: '#1f2937', mutedText: '#5f6673', border: '#d4d4d8', primary: '#1d4ed8', danger: '#dc2626' };
const DARK: DataGridColors = { background: '#111827', surface: '#1f2937', raised: '#1f2937', text: '#ecf3ff', mutedText: '#a9b4c6', border: '#4b5563', primary: '#8ab4ff', danger: '#f87171' };

export type Look = ReturnType<typeof createLook>;

export function createLook(dark: boolean, { colors: chosen, radius = 8, fontSize = 14, fontFamily, boldFontFamily }: DataGridTheme = {}) {
  const colors = { ...(dark ? DARK : LIGHT) };
  for (const [name, color] of Object.entries(chosen ?? {})) if (color) colors[name as keyof DataGridColors] = color;
  const { background, surface, raised, text, primary } = colors;
  const selected = mix(background, primary, dark ? 0.24 : 0.12);
  const on = [background, surface, raised];
  return {
    dark,
    radius,
    fontSize,
    font: fontFamily ? { fontFamily } : {},
    bold: boldFontFamily ? { fontFamily: boldFontFamily } : { ...(fontFamily ? { fontFamily } : {}), fontWeight: '600' as const },
    colors: {
      ...colors,
      selected,
      pressed: mix(background, text, 0.1),
      stripe: mix(background, text, 0.035),
      fill: mix(raised, text, 0.1),
      waiting: mix(background, text, 0.12),
      /** The side of a pinned column. */
      edge: mix(colors.border, text, 0.25),
      fieldBorder: readable(colors.border, text, on, 3),
      mutedText: readable(colors.mutedText, text, on),
      onPrimary: readableOn(primary),
      primaryText: readable(primary, text, [...on, mix(raised, text, 0.1)]),
      dangerText: readable(colors.danger, text, on),
      overlay: 'rgba(0, 0, 0, 0.45)',
    },
  };
}
