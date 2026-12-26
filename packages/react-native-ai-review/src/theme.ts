export interface AIReviewColors {
  background: string;
  surface: string;
  border: string;
  text: string;
  mutedText: string;
  accent: string;
  /** On the accent color. */
  accentText: string;
  insertedText: string;
  insertedBackground: string;
  deletedText: string;
  deletedBackground: string;
  /** Around the change that is being decided. */
  currentBackground: string;
  error: string;
}

export const LIGHT: AIReviewColors = {
  background: '#ffffff',
  surface: '#f4f4f5',
  border: '#d4d4d8',
  text: '#1f2937',
  mutedText: '#5f6673',
  accent: '#1d4ed8',
  accentText: '#ffffff',
  insertedText: '#166534',
  insertedBackground: '#dcfce7',
  deletedText: '#991b1b',
  deletedBackground: '#fee2e2',
  currentBackground: '#fde68a',
  error: '#b91c1c',
};

export const DARK: AIReviewColors = {
  background: '#111827',
  surface: '#1f2937',
  border: '#4b5563',
  text: '#ecf3ff',
  mutedText: '#a9b4c6',
  accent: '#8ab4ff',
  accentText: '#0b1220',
  insertedText: '#bbf7d0',
  insertedBackground: '#14532d',
  deletedText: '#fecaca',
  deletedBackground: '#7f1d1d',
  currentBackground: '#854d0e',
  error: '#fca5a5',
};
