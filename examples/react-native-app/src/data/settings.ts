import { keep, useKept } from './storage';

export type Mode = 'system' | 'light' | 'dark';

/** One color for each mode: a dark blue cannot be seen on a dark screen. */
export const BRANDS = {
  blue: { name: 'Blue', light: '#1d4ed8', dark: '#8ab4ff' },
  teal: { name: 'Teal', light: '#0f766e', dark: '#5eead4' },
  orange: { name: 'Orange', light: '#c2410c', dark: '#fdba74' },
  purple: { name: 'Purple', light: '#7c3aed', dark: '#c4b5fd' },
  yellow: { name: 'Yellow', light: '#ffc53d', dark: '#ffd666' },
} as const;
export type Brand = keyof typeof BRANDS;

export interface Settings {
  mode: Mode;
  brand: Brand;
}

const settings = keep<Settings>('settings', (stored) => {
  const { mode, brand } = (stored ?? {}) as Partial<Settings>;
  return {
    mode: mode === 'light' || mode === 'dark' ? mode : 'system',
    brand: brand && brand in BRANDS ? brand : 'teal',
  };
});

export const useSettings = () => useKept(settings);
export const changeSettings = (change: Partial<Settings>) => settings.set((before) => ({ ...before, ...change }));
