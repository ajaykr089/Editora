import { mix, readable, readableOn } from './color';

export interface ComposerColors {
  /** Behind the composer. */
  background: string;
  /** The box itself. */
  surface: string;
  text: string;
  mutedText: string;
  border: string;
  primary: string;
  danger: string;
}

export interface ComposerTheme {
  colors?: Partial<ComposerColors>;
  /** Corner radius of the box. Default 22. */
  radius?: number;
  /** Default 16. On an iPhone, a web page zooms in on smaller fields. */
  fontSize?: number;
  fontFamily?: string;
  boldFontFamily?: string;
}

const LIGHT: ComposerColors = { background: '#ffffff', surface: '#f4f4f5', text: '#1f2937', mutedText: '#5f6673', border: '#d4d4d8', primary: '#1d4ed8', danger: '#dc2626' };
const DARK: ComposerColors = { background: '#111827', surface: '#1f2937', text: '#ecf3ff', mutedText: '#a9b4c6', border: '#4b5563', primary: '#8ab4ff', danger: '#f87171' };

export type Look = ReturnType<typeof createLook>;

export function createLook(dark: boolean, { colors: chosen, radius = 22, fontSize = 16, fontFamily, boldFontFamily }: ComposerTheme = {}) {
  const colors = { ...(dark ? DARK : LIGHT) };
  for (const [name, color] of Object.entries(chosen ?? {})) if (color) colors[name as keyof ComposerColors] = color;
  const { background, surface, text } = colors;
  const fill = mix(surface, text, 0.1);
  const on = [background, surface, fill];
  return {
    dark,
    radius,
    fontSize,
    font: fontFamily ? { fontFamily } : {},
    bold: boldFontFamily ? { fontFamily: boldFontFamily } : { ...(fontFamily ? { fontFamily } : {}), fontWeight: '600' as const },
    colors: {
      ...colors,
      fill,
      mutedText: readable(colors.mutedText, text, on),
      placeholder: readable(mix(surface, text, 0.6), text, [surface]),
      onPrimary: readableOn(colors.primary),
      onDanger: readableOn(colors.danger),
      // As text, on every surface.
      primaryText: readable(colors.primary, text, on),
      dangerText: readable(colors.danger, text, on),
      // Seen, but clearly not to be pressed.
      off: mix(surface, text, 0.2),
      onOff: mix(surface, text, 0.65),
    },
  };
}
