// Theme builder model: settings, presets, the tokens they make for each mode, contrast checks with
// fixes, sharing, and the code the builder outputs. No DOM and no @editora imports here: the page
// passes in the two ui-core functions, so this file is safe in the server build.

export type Mode = 'light' | 'dark';
export type Accent = 'blue' | 'green' | 'amber' | 'red' | 'gray' | 'custom';
export type Neutral = 'default' | 'slate' | 'zinc' | 'stone' | 'sand';
export type Tone = 'success' | 'warning' | 'danger' | 'info';
export type Shadow = 'none' | 'flat' | 'soft' | 'default' | 'strong';
export type Density = 'compact' | 'default' | 'comfortable';
export type FontSize = 'sm' | 'md' | 'lg';
export type LineHeight = 'tight' | 'normal' | 'relaxed';

export interface Settings {
  v: 1;
  accent: Accent;
  /** Brand colour (light mode, and dark mode unless `brandDark` is set). */
  brand: string;
  /** A dark-mode variant of the brand colour, made by "Fix" or chosen by hand. */
  brandDark: string | null;
  neutral: Neutral;
  /** Status colour overrides per mode; an empty entry keeps the theme's colour. */
  status: Record<Mode, Partial<Record<Tone, string>>>;
  radius: number;
  shadow: Shadow;
  density: Density;
  font: string;
  headingFont: string;
  codeFont: string;
  fontSize: FontSize;
  lineHeight: LineHeight;
}

export type Core = {
  createThemeTokens: (overrides?: Record<string, unknown>, options?: { accentPalette?: string; mode?: Mode }) => any;
  themeToCss: (tokens: any, selector?: string) => string;
};

export const FONTS: Record<string, string> = {
  System: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  Inter: 'Inter, system-ui, sans-serif',
  Humanist: '"Segoe UI", "Gill Sans", "Trebuchet MS", sans-serif',
  Rounded: 'ui-rounded, "SF Pro Rounded", "Nunito", system-ui, sans-serif',
  Serif: 'Georgia, "Times New Roman", serif',
  Mono: 'ui-monospace, "SF Mono", Menlo, monospace',
};

export const CODE_FONTS: Record<string, string> = {
  'System mono': 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
  'JetBrains Mono': '"JetBrains Mono", ui-monospace, monospace',
  'Fira Code': '"Fira Code", ui-monospace, monospace',
  Courier: '"Courier New", Courier, monospace',
};

const FONT_SIZES: Record<FontSize, { sm: string; md: string; lg: string }> = {
  sm: { sm: '11px', md: '13px', lg: '15px' },
  md: { sm: '12px', md: '14px', lg: '16px' },
  lg: { sm: '13px', md: '15px', lg: '17px' },
};

const LINE_HEIGHTS: Record<LineHeight, string> = { tight: '18px', normal: '20px', relaxed: '23px' };

type NeutralSet = { background: string; surface: string; surfaceAlt: string; text: string; muted: string; border: string };

/** Neutral families: the colours behind and around everything, which set a theme's feel. */
export const NEUTRALS: Record<Exclude<Neutral, 'default'>, { label: string } & Record<Mode, NeutralSet>> = {
  slate: {
    label: 'Slate (cool)',
    light: { background: '#ffffff', surface: '#ffffff', surfaceAlt: '#f8fafc', text: '#0f172a', muted: '#475569', border: '#e2e8f0' },
    dark: { background: '#0b1120', surface: '#0f172a', surfaceAlt: '#1e293b', text: '#f1f5f9', muted: '#94a3b8', border: '#334155' },
  },
  zinc: {
    label: 'Zinc (neutral)',
    light: { background: '#ffffff', surface: '#ffffff', surfaceAlt: '#fafafa', text: '#18181b', muted: '#52525b', border: '#e4e4e7' },
    dark: { background: '#09090b', surface: '#18181b', surfaceAlt: '#27272a', text: '#fafafa', muted: '#a1a1aa', border: '#3f3f46' },
  },
  stone: {
    label: 'Stone (warm)',
    light: { background: '#fafaf9', surface: '#ffffff', surfaceAlt: '#f5f5f4', text: '#1c1917', muted: '#57534e', border: '#e7e5e4' },
    dark: { background: '#0c0a09', surface: '#1c1917', surfaceAlt: '#292524', text: '#fafaf9', muted: '#a8a29e', border: '#44403c' },
  },
  sand: {
    label: 'Sand (editorial)',
    light: { background: '#fbf8f3', surface: '#fffdf9', surfaceAlt: '#f4efe6', text: '#2b2118', muted: '#6b5d4f', border: '#e6dccd' },
    dark: { background: '#17130f', surface: '#1f1a15', surfaceAlt: '#2a231c', text: '#f3ece3', muted: '#b5a898', border: '#3d342a' },
  },
};

export const TONES: Tone[] = ['success', 'warning', 'danger', 'info'];

export const DEFAULTS: Settings = {
  v: 1,
  accent: 'blue',
  brand: '#7c3aed',
  brandDark: null,
  neutral: 'default',
  status: { light: {}, dark: {} },
  radius: 8,
  shadow: 'default',
  density: 'default',
  font: 'System',
  headingFont: 'System',
  codeFont: 'System mono',
  fontSize: 'md',
  lineHeight: 'normal',
};

export const PRESETS: Array<{ name: string; description: string; settings: Partial<Settings> }> = [
  { name: 'Default', description: 'The Editora theme as it ships', settings: {} },
  {
    name: 'Corporate',
    description: 'Slate neutrals, a confident blue, soft shadows',
    settings: { accent: 'custom', brand: '#2563eb', neutral: 'slate', radius: 6, shadow: 'soft', font: 'Inter', headingFont: 'Inter' },
  },
  {
    name: 'Editorial',
    description: 'Warm paper tones, serif headings, flat surfaces',
    settings: { accent: 'custom', brand: '#9a3412', neutral: 'sand', radius: 4, shadow: 'flat', font: 'Humanist', headingFont: 'Serif', lineHeight: 'relaxed', fontSize: 'lg' },
  },
  {
    name: 'High contrast',
    description: 'Strong text, square corners, no decoration',
    settings: { accent: 'custom', brand: '#1d4ed8', neutral: 'zinc', radius: 2, shadow: 'none' },
  },
  {
    name: 'Compact admin',
    description: 'Dense controls for data-heavy screens',
    settings: { accent: 'green', neutral: 'zinc', radius: 4, shadow: 'flat', density: 'compact', fontSize: 'sm', lineHeight: 'tight', font: 'Inter', headingFont: 'Inter' },
  },
  {
    name: 'Playful',
    description: 'Rounded, bright and lifted',
    settings: { accent: 'custom', brand: '#db2777', neutral: 'stone', radius: 16, shadow: 'strong', font: 'Rounded', headingFont: 'Rounded', density: 'comfortable' },
  },
];

export function applyPreset(settings: Partial<Settings>): Settings {
  return { ...DEFAULTS, ...settings, status: { light: {}, dark: {}, ...(settings.status || {}) } };
}

// --- colour maths ----------------------------------------------------------------------------------

export function hexToRgb(value: string): [number, number, number] | null {
  const hex = String(value || '').trim().replace(/^#/, '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

function luminance([r, g, b]: [number, number, number]): number {
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a?: string, b?: string): number | null {
  const x = a ? hexToRgb(a) : null;
  const y = b ? hexToRgb(b) : null;
  if (!x || !y) return null;
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

export function mix(hex: string, toward: string, amount: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(toward);
  if (!a || !b) return hex;
  return `#${a.map((c, i) => Math.round(c + (b[i] - c) * amount).toString(16).padStart(2, '0')).join('')}`;
}

const NEAR_BLACK = '#111827';

/** White or near-black, whichever reads better on `fill`. */
export function readableOn(fill: string): string {
  return (contrast(fill, '#ffffff') ?? 0) >= (contrast(fill, NEAR_BLACK) ?? 0) ? '#ffffff' : NEAR_BLACK;
}

/** A 12-step grey scale from a neutral family, so fills and lines carry its tint. */
function grayScale(n: NeutralSet): Record<string, string> {
  const steps = [0, 0, 6, 9, 12, 16, 22, 30, 45, 52];
  const scale: Record<string, string> = {};
  steps.forEach((pct, i) => {
    scale[String(i + 1)] = i === 0 ? n.background : i === 1 ? n.surfaceAlt : mix(n.surface, n.text, pct / 100);
  });
  scale['11'] = n.muted;
  scale['12'] = n.text;
  return scale;
}

function shadowsFor(preset: Shadow, mode: Mode): Record<string, string> | undefined {
  if (preset === 'default') return undefined;
  const ring = mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  const ink = mode === 'dark' ? '0,0,0' : '15,23,42';
  if (preset === 'none') return { sm: 'none', md: 'none', lg: 'none', '1': 'none', '2': 'none', '3': 'none', '4': 'none', '5': 'none', '6': 'none' };
  if (preset === 'flat') {
    const line = `0 0 0 1px ${ring}`;
    return { sm: line, md: line, lg: line, '1': `inset ${line}`, '2': line, '3': line, '4': line, '5': line, '6': line };
  }
  const strength = preset === 'soft' ? 0.6 : 1.8;
  const a = (alpha: number) => `rgba(${ink},${Math.min(0.6, alpha * strength * (mode === 'dark' ? 2.2 : 1)).toFixed(3)})`;
  const level = (y: number, blur: number, alpha: number) => `0 0 0 1px ${ring},0 ${y}px ${blur}px ${a(alpha)}`;
  return {
    sm: level(1, 3, 0.08),
    md: level(4, 12, 0.1),
    lg: level(12, 32, 0.14),
    '1': `inset 0 0 0 1px ${ring}`,
    '2': level(1, 3, 0.08),
    '3': level(4, 12, 0.1),
    '4': level(12, 32, 0.14),
    '5': level(18, 48, 0.16),
    '6': level(24, 64, 0.2),
  };
}

// --- settings to tokens ----------------------------------------------------------------------------

/** The dark surface the brand sits on: the neutral family's, else the Editora dark theme's. */
function darkSurface(s: Settings): string {
  return s.neutral !== 'default' ? NEUTRALS[s.neutral].dark.surface : '#111111';
}

/** A brand colour is usable when it shows on the surface (3:1) and text on it reads (4.5:1). */
function brandWorks(color: string, surface: string): boolean {
  return (contrast(color, surface) ?? 0) >= 3 && (contrast(readableOn(color), color) ?? 0) >= 4.5;
}

/**
 * The brand colour for a mode. Dark mode uses `brandDark` when set; otherwise the light brand,
 * lightened just enough to show on dark surfaces when it is too dark for them (navy, brick).
 */
export function brandFor(s: Settings, mode: Mode): string | null {
  if (s.accent !== 'custom' || !hexToRgb(s.brand)) return null;
  if (mode === 'light') return s.brand;
  if (s.brandDark && hexToRgb(s.brandDark)) return s.brandDark;
  const surface = darkSurface(s);
  if (brandWorks(s.brand, surface)) return s.brand;
  return nudge(s.brand, 'dark', (x) => brandWorks(x, surface)) || s.brand;
}

/** Whether dark mode's brand was lightened automatically (for the label). */
export function brandDarkIsAuto(s: Settings): boolean {
  return s.accent === 'custom' && !s.brandDark && brandFor(s, 'dark') !== s.brand;
}

/** The overrides for one mode: exactly what the output snippets pass to createThemeTokens(). */
export function overridesFor(s: Settings, mode: Mode): Record<string, any> {
  const o: Record<string, any> = { radius: `${s.radius}px` };
  if (s.density !== 'default') o.density = s.density;
  const colors: Record<string, string> = {};
  if (s.neutral !== 'default') Object.assign(colors, NEUTRALS[s.neutral][mode]);
  const brand = brandFor(s, mode);
  if (brand) {
    colors.primary = brand;
    colors.primaryHover = mix(brand, mode === 'dark' ? '#ffffff' : '#000000', 0.14);
    colors.foregroundOnPrimary = readableOn(brand);
    colors.focusRing = brand;
  }
  for (const tone of TONES) {
    const value = s.status[mode]?.[tone];
    if (value && hexToRgb(value)) colors[tone] = value;
  }
  if (Object.keys(colors).length) o.colors = colors;
  if (s.neutral !== 'default') o.palette = { gray: grayScale(NEUTRALS[s.neutral][mode]) };
  const typography: Record<string, any> = {};
  if (s.font !== 'System') typography.family = FONTS[s.font];
  if (s.headingFont !== s.font || s.headingFont !== 'System') typography.headingFamily = FONTS[s.headingFont];
  if (s.codeFont !== 'System mono') typography.codeFamily = CODE_FONTS[s.codeFont];
  if (s.fontSize !== 'md') typography.size = FONT_SIZES[s.fontSize];
  if (s.lineHeight !== 'normal') typography.lineHeight = { '2': LINE_HEIGHTS[s.lineHeight] };
  if (Object.keys(typography).length) o.typography = typography;
  const shadows = shadowsFor(s.shadow, mode);
  if (shadows) o.shadows = shadows;
  return o;
}

export function accentPaletteFor(s: Settings): string | undefined {
  return s.accent === 'custom' ? undefined : s.accent;
}

export function tokensFor(core: Core, s: Settings, mode: Mode): any {
  return core.createThemeTokens(overridesFor(s, mode), { mode, accentPalette: accentPaletteFor(s) });
}

// --- contrast checks and fixes ---------------------------------------------------------------------

export type Check = {
  id: string;
  mode: Mode;
  label: string;
  fg?: string;
  bg?: string;
  /** 4.5:1 for text, 3:1 for icons, borders of controls and focus rings (WCAG 1.4.3 and 1.4.11). */
  min: number;
  ratio: number | null;
  fix?: { kind: 'brand' } | { kind: 'tone'; tone: Tone };
};

export function checksFor(tokens: any, mode: Mode): Check[] {
  const c = tokens?.colors || {};
  const list: Omit<Check, 'ratio' | 'mode'>[] = [
    { id: 'text-bg', label: 'Text on background', fg: c.text, bg: c.background, min: 4.5 },
    { id: 'text-surface', label: 'Text on surface', fg: c.text, bg: c.surface, min: 4.5 },
    { id: 'muted-surface', label: 'Muted text on surface', fg: c.muted, bg: c.surface, min: 4.5 },
    { id: 'on-primary', label: 'Button text on primary', fg: c.foregroundOnPrimary, bg: c.primary, min: 4.5, fix: { kind: 'brand' } },
    { id: 'primary-surface', label: 'Primary (focus, selection) on surface', fg: c.primary, bg: c.surface, min: 3, fix: { kind: 'brand' } },
    // Status colours are fills (badges, solid alerts, buttons); their text tones (--ui-color-*-text)
    // are derived by the theme to read on surfaces. So check each fill with the text drawn on it.
    ...TONES.filter((tone) => c[tone]).map((tone) => ({
      id: `${tone}-fill`,
      label: `Text on a ${tone} fill`,
      fg: readableOn(c[tone]),
      bg: c[tone],
      min: 4.5,
      fix: { kind: 'tone' as const, tone },
    })),
  ];
  return list.map((check) => ({ ...check, mode, ratio: contrast(check.fg, check.bg) }));
}

/** The closest colour to `color` (pulled toward black in light mode, white in dark) that passes `ok`. */
function nudge(color: string, mode: Mode, ok: (candidate: string) => boolean): string | null {
  if (!hexToRgb(color)) return null;
  const target = mode === 'dark' ? '#ffffff' : '#000000';
  for (let step = 0; step <= 50; step += 1) {
    const candidate = mix(color, target, step * 0.02);
    if (ok(candidate)) return candidate;
  }
  return null;
}

/** Settings with the failing colour adjusted, or null when nothing simple fixes it. */
export function fixCheck(s: Settings, tokens: Record<Mode, any>, check: Check): Settings | null {
  const c = tokens[check.mode]?.colors || {};
  if (!check.fix || !c.surface) return null;
  if (check.fix.kind === 'brand') {
    const fixed = nudge(c.primary, check.mode, (x) => (contrast(x, c.surface) ?? 0) >= 3 && (contrast(readableOn(x), x) ?? 0) >= 4.5);
    if (!fixed) return null;
    // A preset accent becomes a brand colour (its light-mode primary) so it can be adjusted.
    const base: Settings = s.accent === 'custom' ? s : { ...s, accent: 'custom', brand: tokens.light.colors.primary, brandDark: tokens.dark.colors.primary };
    return check.mode === 'dark' ? { ...base, brandDark: fixed } : { ...base, brand: fixed };
  }
  const tone = check.fix.tone;
  // Toward black or white, whichever the fill's text is not, until that text reads on it.
  const fixed = nudge(c[tone], readableOn(c[tone]) === '#ffffff' ? 'light' : 'dark', (x) => (contrast(readableOn(x), x) ?? 0) >= 4.5);
  if (!fixed) return null;
  return { ...s, status: { ...s.status, [check.mode]: { ...s.status[check.mode], [tone]: fixed } } };
}

// --- sharing ---------------------------------------------------------------------------------------

export function encodeSettings(s: Settings): string {
  const json = JSON.stringify(s);
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(json))) : '';
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeSettings(text: string): Settings | null {
  try {
    const raw = text.trim().startsWith('{')
      ? text
      : decodeURIComponent(escape(atob(text.trim().replace(/-/g, '+').replace(/_/g, '/'))));
    return sanitize(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** Accepts only known keys and values, so a shared link or file cannot inject anything odd. */
export function sanitize(input: any): Settings | null {
  if (!input || typeof input !== 'object') return null;
  const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    (allowed as readonly string[]).includes(value as string) ? (value as T) : fallback;
  const hex = (value: unknown) => (typeof value === 'string' && hexToRgb(value) ? value : null);
  const status = (value: any): Partial<Record<Tone, string>> => {
    const out: Partial<Record<Tone, string>> = {};
    for (const tone of TONES) {
      const v = hex(value?.[tone]);
      if (v) out[tone] = v;
    }
    return out;
  };
  const radius = Number(input.radius);
  return {
    v: 1,
    accent: pick(input.accent, ['blue', 'green', 'amber', 'red', 'gray', 'custom'] as const, DEFAULTS.accent),
    brand: hex(input.brand) || DEFAULTS.brand,
    brandDark: hex(input.brandDark),
    neutral: pick(input.neutral, ['default', 'slate', 'zinc', 'stone', 'sand'] as const, DEFAULTS.neutral),
    status: { light: status(input.status?.light), dark: status(input.status?.dark) },
    radius: Number.isFinite(radius) ? Math.min(24, Math.max(0, Math.round(radius))) : DEFAULTS.radius,
    shadow: pick(input.shadow, ['none', 'flat', 'soft', 'default', 'strong'] as const, DEFAULTS.shadow),
    density: pick(input.density, ['compact', 'default', 'comfortable'] as const, DEFAULTS.density),
    font: pick(input.font, Object.keys(FONTS), DEFAULTS.font),
    headingFont: pick(input.headingFont, Object.keys(FONTS), DEFAULTS.headingFont),
    codeFont: pick(input.codeFont, Object.keys(CODE_FONTS), DEFAULTS.codeFont),
    fontSize: pick(input.fontSize, ['sm', 'md', 'lg'] as const, DEFAULTS.fontSize),
    lineHeight: pick(input.lineHeight, ['tight', 'normal', 'relaxed'] as const, DEFAULTS.lineHeight),
  };
}

// --- outputs ---------------------------------------------------------------------------------------

/** A JavaScript object literal: unquoted keys where possible, single quotes unless a string holds one. */
function literal(value: unknown, indent = 0): string {
  const pad = (n: number) => ' '.repeat(n);
  const str = (text: string) => (text.includes("'") ? JSON.stringify(text) : `'${text.replace(/\\/g, '\\\\')}'`);
  const key = (k: string) => (/^[a-zA-Z_$][\w$]*$/.test(k) ? k : str(k));
  const print = (v: unknown, depth: number): string => {
    if (typeof v === 'string') return str(v);
    if (typeof v === 'number' || typeof v === 'boolean' || v === null) return String(v);
    if (Array.isArray(v)) return `[${v.map((item) => print(item, depth)).join(', ')}]`;
    const entries = Object.entries(v as Record<string, unknown>);
    if (!entries.length) return '{}';
    const inner = entries.map(([k, item]) => `${pad(indent + (depth + 1) * 2)}${key(k)}: ${print(item, depth + 1)}`);
    return `{\n${inner.join(',\n')}\n${pad(indent + depth * 2)}}`;
  };
  return print(value, 0);
}

function optionsLiteral(s: Settings, mode?: Mode): string {
  const palette = accentPaletteFor(s);
  const parts = [mode ? `mode: '${mode}'` : '', palette ? `accentPalette: '${palette}'` : ''].filter(Boolean);
  return `{ ${parts.join(', ')} }`;
}

/**
 * The overrides as the code snippets print them. ThemeTokens types `colors.primary` as required, so
 * when the colours are overridden with a preset accent, the accent's own primary is spelled out
 * (it is the colour the palette gives anyway).
 */
function outputOverrides(core: Core, s: Settings, mode: Mode): Record<string, any> {
  const o = overridesFor(s, mode);
  if (o.colors && !o.colors.primary) o.colors = { primary: tokensFor(core, s, mode).colors.primary, ...o.colors };
  return o;
}

export function reactOutput(core: Core, s: Settings): string {
  return `import * as React from 'react';
import { createThemeTokens } from '@editora/ui-core';
import { ThemeProvider } from '@editora/ui-react';

const light = createThemeTokens(${literal(outputOverrides(core, s, 'light'))}, ${optionsLiteral(s, 'light')});

const dark = createThemeTokens(${literal(outputOverrides(core, s, 'dark'))}, ${optionsLiteral(s, 'dark')});

/** Follows the operating system; keep the user's choice in state instead if they pick one. */
function useSystemDark() {
  const query = '(prefers-color-scheme: dark)';
  const [isDark, setDark] = React.useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  React.useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return isDark;
}

export function App() {
  const isDark = useSystemDark();
  return <ThemeProvider tokens={isDark ? dark : light}><YourApp /></ThemeProvider>;
}
`;
}

export function systemThemeOutput(core: Core, s: Settings): string {
  const palette = accentPaletteFor(s);
  return `import { applySystemTheme } from '@editora/ui-core';

// Follows the operating system's light or dark mode, and keeps following it.
applySystemTheme({
  light: ${literal(outputOverrides(core, s, 'light'), 2)},
  dark: ${literal(outputOverrides(core, s, 'dark'), 2)},${palette ? `\n  accentPalette: '${palette}',` : ''}
});
`;
}

export function cssOutput(core: Core, s: Settings): string {
  const light = core.themeToCss(tokensFor(core, s, 'light'), ':root');
  const dark = tokensFor(core, s, 'dark');
  const indent = (css: string) => css.split('\n').map((line) => (line ? `  ${line}` : line)).join('\n');
  return `/* Light (default) */
${light}
/* Dark, following the system unless the page says data-ui-mode="light" */
@media (prefers-color-scheme: dark) {
${indent(core.themeToCss(dark, ':root:not([data-ui-mode="light"])'))}}

/* Dark when the page asks for it: <html data-ui-mode="dark"> */
${core.themeToCss(dark, ':root[data-ui-mode="dark"]')}`;
}

export function tailwindOutput(): string {
  return `/* Tailwind v4: app.css */
@import "tailwindcss";
@import "@editora/ui-core/tailwind.css";
/* then paste the CSS tab below this, or apply the theme with ThemeProvider */

// Tailwind v3: tailwind.config.js
const { editoraPreset } = require('@editora/ui-core/tailwind');
module.exports = { presets: [editoraPreset] };

// Your markup then follows the theme, and its dark mode:
// <div className="rounded-ui border border-ui-border bg-ui-surface text-ui-text shadow-ui-md">…</div>
`;
}

export function jsonOutput(s: Settings): string {
  return `${JSON.stringify(s, null, 2)}\n`;
}
