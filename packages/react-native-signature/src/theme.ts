import { useMemo } from 'react';
import { useColorScheme } from 'react-native';

export interface SignatureTheme {
  background: string;
  border: string;
  /** Strokes without a color of their own, and typed names. In files they are black. */
  ink: string;
  text: string;
  mutedText: string;
  accent: string;
  /** On `accent`. */
  accentText: string;
  /** For the message of a field that is not filled in. */
  danger: string;
  radius: number;
  fontFamily?: string;
  /** For a typed name. Default: Snell Roundhand on iOS, the handwriting font of the phone on Android. */
  signatureFont?: string;
}

export const lightTheme: SignatureTheme = {
  background: '#ffffff', border: '#d4d4d8', ink: '#111827', text: '#1f2937', mutedText: '#5f6673', accent: '#2563eb', accentText: '#ffffff', danger: '#b91c1c', radius: 12,
};
export const darkTheme: SignatureTheme = {
  background: '#1f2937', border: '#4b5563', ink: '#f9fafb', text: '#ecf3ff', mutedText: '#a9b4c6', accent: '#93c5fd', accentText: '#0f172a', danger: '#fca5a5', radius: 12,
};

export type SignatureMode = 'light' | 'dark';

/** For what the phone draws itself: its keyboard and its questions. */
export function useMode(mode?: SignatureMode): SignatureMode {
  const scheme = useColorScheme();
  return (mode ?? scheme) === 'dark' ? 'dark' : 'light';
}

export function useSignatureTheme(mode?: SignatureMode, theme?: Partial<SignatureTheme>): SignatureTheme {
  const dark = useMode(mode) === 'dark';
  return useMemo(() => {
    const given = Object.entries(theme ?? {}).filter(([, value]) => value !== undefined);
    return { ...(dark ? darkTheme : lightTheme), ...(Object.fromEntries(given) as Partial<SignatureTheme>) };
  }, [dark, theme]);
}

export interface SignatureLabels {
  hint: string;
  clear: string;
  undo: string;
  redo: string;
  pen: string;
  marker: string;
  eraser: string;
  type: string;
  draw: string;
  typeHint: string;
  done: string;
  cancel: string;
  photoFailed: string;
  /** The rest is for the field. */
  tapToSign: string;
  remove: string;
  discardTitle: string;
  discard: string;
  keep: string;
  /** Read by screen readers. `{number}` is filled in. */
  color: string;
  pad: string;
  empty: string;
  signed: string;
  /** `{name}` is filled in. */
  typed: string;
}
export const LABELS: SignatureLabels = {
  hint: 'Sign here', clear: 'Clear', undo: 'Undo', redo: 'Redo', pen: 'Pen', marker: 'Marker', eraser: 'Eraser', type: 'Type', draw: 'Draw', typeHint: 'Type your name', done: 'Done', cancel: 'Cancel',
  photoFailed: 'The photo could not be loaded', tapToSign: 'Tap to sign', remove: 'Remove', discardTitle: 'Discard what you signed?', discard: 'Discard', keep: 'Keep signing',
  color: 'Color {number}', pad: 'Signature', empty: 'Empty', signed: 'Signed', typed: 'Typed: {name}',
};
