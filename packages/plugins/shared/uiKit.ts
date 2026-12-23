import { createStyleElement } from './injectedStyles';

/**
 * The look every plugin panel and dialog shares: one accent (the theme's), one set of buttons, fields, cards and icons.
 *
 * Put `data-rte-ui` on the outermost element with `themeUi()`, then use the `rte-ui-*` classes inside it. Colours are
 * the editor theme's `--rte-color-*` variables, with a light and a dark fallback for a page that loads no theme.
 */

const STYLE_ID = 'rte-ui-kit-styles';
const DARK =
  '[theme="dark"], [data-theme="dark"], [data-ui-mode="dark"], .dark, .editora-theme-dark, .rte-theme-dark, .rte-ui-theme-dark';

const THEME_COLORS = [
  'primary', 'text-primary', 'text-secondary', 'text-inverse',
  'bg-primary', 'bg-secondary', 'bg-hover', 'border', 'border-light', 'border-focus', 'danger',
];

const svg = (path: string, size = 16) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;

export const UI_ICONS = {
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  error: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16.2v.1"/>'),
  warning: svg('<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.1"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>'),
  check: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>', 28),
  lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  unlock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>'),
  trash: svg('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>'),
};

const CSS = `
  [data-rte-ui] {
    --rte-ui-bg: var(--rte-color-bg-primary, #ffffff);
    --rte-ui-subtle: var(--rte-color-bg-secondary, #f8fafc);
    --rte-ui-hover: var(--rte-color-bg-hover, #f1f5f9);
    --rte-ui-text: var(--rte-color-text-primary, #111827);
    --rte-ui-muted: var(--rte-color-text-secondary, #475569);
    --rte-ui-line: var(--rte-color-border-light, #e5e7eb);
    --rte-ui-line-strong: var(--rte-color-border, #d1d5db);
    --rte-ui-error: #b42318; --rte-ui-warning: #8a4b00; --rte-ui-info: #275eaa; --rte-ui-success: #166a3b;
  }
  [data-rte-ui="dark"] {
    --rte-ui-bg: var(--rte-color-bg-primary, #1f2937);
    --rte-ui-subtle: var(--rte-color-bg-secondary, #273244);
    --rte-ui-hover: var(--rte-color-bg-hover, #374151);
    --rte-ui-text: var(--rte-color-text-primary, #f3f4f6);
    --rte-ui-muted: var(--rte-color-text-secondary, #cbd5e1);
    --rte-ui-line: var(--rte-color-border-light, #3b4657);
    --rte-ui-line-strong: var(--rte-color-border, #4b5563);
    --rte-ui-error: #ff9a8f; --rte-ui-warning: #f5c26b; --rte-ui-info: #9cc3ff; --rte-ui-success: #7ee2a8;
  }

  .rte-ui-stack { display: flex; flex-direction: column; gap: 12px; }
  .rte-ui-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .rte-ui-columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
  .rte-ui-summary, .rte-ui-help { margin: 0; color: var(--rte-ui-muted); overflow-wrap: anywhere; }
  .rte-ui-help { font-size: 12px; line-height: 1.45; }
  .rte-ui-error-text { margin: 0; color: var(--rte-ui-error); }
  .rte-ui-heading { margin: 4px 0 0; font-size: 13px; font-weight: 600; line-height: 1.3; color: var(--rte-ui-text); }
  .rte-ui-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  .rte-ui-button {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box;
    min-height: 32px; margin: 0; padding: 4px 12px; border: 1px solid var(--rte-ui-line-strong); border-radius: 7px;
    background: var(--rte-ui-bg); color: var(--rte-ui-text); font: inherit; font-size: 13px; font-weight: 500; line-height: 1.3;
    text-align: center; text-decoration: none; cursor: pointer;
  }
  .rte-ui-button:hover:not(:disabled) { background: var(--rte-ui-hover); }
  .rte-ui-button:disabled { opacity: 0.5; cursor: not-allowed; }
  .rte-ui-button.primary { border-color: var(--rte-ui-accent); background: var(--rte-ui-accent); color: var(--rte-ui-on-accent); }
  .rte-ui-button.primary:hover:not(:disabled) {
    border-color: var(--rte-ui-accent-hover); background: var(--rte-ui-accent-hover); color: var(--rte-ui-on-accent);
  }
  .rte-ui-button.danger { border-color: #b42318; background: #b42318; color: #ffffff; }
  .rte-ui-button.danger:hover:not(:disabled) { border-color: #912018; background: #912018; }
  .rte-ui-icon-button {
    display: inline-flex; align-items: center; justify-content: center; flex: none; box-sizing: border-box;
    width: 28px; height: 28px; margin: 0; padding: 0; border: 0; border-radius: 6px;
    background: transparent; color: var(--rte-ui-muted); cursor: pointer;
  }
  .rte-ui-icon-button:hover { background: var(--rte-ui-hover); color: var(--rte-ui-text); }

  .rte-ui-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; font-size: 13px; font-weight: 500; color: var(--rte-ui-text); }
  .rte-ui-input {
    box-sizing: border-box; width: 100%; min-width: 0; min-height: 34px; margin: 0; padding: 6px 10px;
    border: 1px solid var(--rte-ui-control-line, #8b95a5); border-radius: 7px;
    background: var(--rte-ui-bg); color: var(--rte-ui-text); font: inherit; font-size: 13px; font-weight: 400; line-height: 1.4;
  }
  [data-rte-ui="dark"] .rte-ui-input { color-scheme: dark; }
  .rte-ui-input::placeholder { color: var(--rte-ui-muted); opacity: 0.85; }
  .rte-ui-input[aria-invalid="true"] { border-color: var(--rte-ui-error); }
  textarea.rte-ui-input { resize: vertical; }
  .rte-ui-check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--rte-ui-text); cursor: pointer; }
  .rte-ui-check input { width: 16px; height: 16px; margin: 0; flex: none; accent-color: var(--rte-ui-accent); }

  .rte-ui-switch {
    display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 32px; margin: 0; padding: 0;
    border: 0; border-radius: 6px; background: transparent; color: var(--rte-ui-text); font: inherit; font-size: 13px; text-align: left; cursor: pointer;
  }
  .rte-ui-switch::after {
    content: ''; flex: none; box-sizing: border-box; width: 34px; height: 20px; border-radius: 999px; border: 1px solid var(--rte-ui-control-line, #8b95a5);
    background: radial-gradient(circle at 9px 50%, var(--rte-ui-control-line, #8b95a5) 6px, transparent 6.6px) var(--rte-ui-bg);
  }
  .rte-ui-switch[aria-checked="true"]::after, .rte-ui-switch[aria-pressed="true"]::after {
    border-color: var(--rte-ui-accent);
    background: radial-gradient(circle at 23px 50%, var(--rte-ui-on-accent) 6px, transparent 6.6px) var(--rte-ui-accent);
  }

  .rte-ui-segments { display: flex; gap: 2px; padding: 3px; border-radius: 9px; background: var(--rte-ui-hover); }
  .rte-ui-segments button {
    flex: 1; min-width: 0; min-height: 30px; margin: 0; padding: 4px 8px; border: 1px solid transparent; border-radius: 7px;
    background: transparent; color: var(--rte-ui-text); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer;
  }
  .rte-ui-segments button:is([aria-pressed="true"], [aria-selected="true"]) {
    border-color: var(--rte-ui-line-strong); background: var(--rte-ui-bg); color: var(--rte-ui-text); box-shadow: 0 1px 2px rgba(15, 23, 42, 0.12);
  }

  .rte-ui-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .rte-ui-card { box-sizing: border-box; margin: 0; border: 1px solid var(--rte-ui-line); border-radius: 10px; background: var(--rte-ui-bg); overflow-wrap: anywhere; }
  .rte-ui-card.pad { padding: 10px 12px; }
  .rte-ui-card.active, .rte-ui-card:has(> .rte-ui-card-button[aria-selected="true"]) { border-color: var(--rte-ui-accent-line); box-shadow: 0 0 0 1px var(--rte-ui-accent-line); }
  .rte-ui-card p { margin: 0; color: var(--rte-ui-muted); }
  .rte-ui-card-button {
    display: flex; align-items: flex-start; gap: 8px; box-sizing: border-box; width: 100%; margin: 0; padding: 10px 12px; border: 0; border-radius: 9px;
    background: transparent; color: inherit; font: inherit; font-weight: 500; text-align: left; cursor: pointer;
  }
  .rte-ui-card-button:hover { background: var(--rte-ui-hover); }
  .rte-ui-card-button > span { min-width: 0; }
  .rte-ui-card-more { padding: 0 12px 12px 36px; display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
  .rte-ui-icon { display: inline-flex; flex: none; margin-top: 1px; }
  .rte-ui-icon[data-severity="error"] { color: var(--rte-ui-error); }
  .rte-ui-icon[data-severity="warning"] { color: var(--rte-ui-warning); }
  .rte-ui-icon[data-severity="info"] { color: var(--rte-ui-info); }
  .rte-ui-meta { font-size: 12px; font-weight: 400; color: var(--rte-ui-muted); }
  .rte-ui-badge {
    display: inline-flex; align-items: center; padding: 1px 7px; border: 1px solid var(--rte-ui-line-strong); border-radius: 999px;
    font-size: 11px; font-weight: 500; color: var(--rte-ui-muted); white-space: nowrap;
  }
  .rte-ui-empty { padding: 20px 8px; text-align: center; color: var(--rte-ui-muted); }
  .rte-ui-empty strong { display: block; margin: 8px 0 4px; font-size: 14px; color: var(--rte-ui-text); }

  [data-rte-ui] :is(.rte-ui-button, .rte-ui-icon-button, .rte-ui-input, .rte-ui-switch, .rte-ui-card-button, .rte-ui-segments button, .rte-ui-check input):focus-visible {
    outline: 2px solid var(--rte-ui-accent-line); outline-offset: 1px;
  }

  .rte-docked-panel[data-layout="sheet"] :is(.rte-ui-button, .rte-ui-switch, .rte-ui-segments button) { min-height: 40px; }
  .rte-docked-panel[data-layout="sheet"] .rte-ui-input { min-height: 42px; font-size: 16px; }
  .rte-docked-panel[data-layout="sheet"] .rte-ui-icon-button { width: 40px; height: 40px; }

  .rte-ui-overlay {
    position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center; justify-content: center; box-sizing: border-box;
    padding: 16px; background: rgba(15, 23, 36, 0.5);
  }
  .rte-ui-dialog {
    display: flex; flex-direction: column; box-sizing: border-box; width: min(100%, var(--rte-ui-dialog-width, 480px)); max-height: 100%;
    border: 1px solid var(--rte-ui-line); border-radius: 14px; background: var(--rte-ui-bg); color: var(--rte-ui-text);
    box-shadow: 0 20px 50px rgba(15, 23, 42, 0.3); font-size: 13px; line-height: 1.45; text-align: left; overflow: hidden;
  }
  .rte-ui-dialog, .rte-ui-dialog * { box-sizing: border-box; }
  .rte-ui-dialog [hidden] { display: none !important; }
  .rte-ui-dialog-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: none; padding: 14px 14px 8px 20px; }
  .rte-ui-dialog-title { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.3; color: var(--rte-ui-text); }
  .rte-ui-dialog-body { display: flex; flex-direction: column; gap: 14px; flex: 1 1 auto; min-height: 0; padding: 6px 20px 20px; overflow-y: auto; overscroll-behavior: contain; }
  .rte-ui-dialog-footer {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; flex: none;
    padding: 12px 20px; border-top: 1px solid var(--rte-ui-line);
  }
  @media (max-width: 560px) {
    .rte-ui-overlay { align-items: flex-end; padding: 24px 0 0; }
    .rte-ui-dialog { width: 100%; border-radius: 16px 16px 0 0; border-width: 1px 0 0; padding-bottom: env(safe-area-inset-bottom, 0px); }
    .rte-ui-dialog .rte-ui-button { min-height: 42px; }
    .rte-ui-dialog .rte-ui-input { min-height: 42px; font-size: 16px; }
    .rte-ui-dialog .rte-ui-dialog-header .rte-ui-icon-button { width: 40px; height: 40px; }
    .rte-ui-dialog-footer .rte-ui-button { flex: 1; }
  }
`;

export function ensureUiKit(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = createStyleElement();
  style.id = STYLE_ID;
  style.textContent = CSS;
  document.head.appendChild(style);
}

type Rgb = [number, number, number];

function parseColor(value: string): Rgb | null {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim())?.[1];
  if (hex) {
    const full = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
    return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16)) as Rgb;
  }
  const parts = /^rgba?\(([^)]+)\)$/i.exec(value.trim())?.[1].split(/[\s,/]+/).filter(Boolean);
  if (!parts || parts.length < 3 || parts.slice(0, 3).some((part) => !/^[\d.]+$/.test(part))) return null;
  return parts.slice(0, 3).map(Number) as Rgb;
}

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((part) => {
    const c = part / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const mix = (from: Rgb, to: Rgb, amount: number) => from.map((part, i) => Math.round(part + (to[i] - part) * amount)) as Rgb;
const css = (color: Rgb) => `rgb(${color.join(', ')})`;
const WHITE: Rgb = [255, 255, 255];
const INK: Rgb = [15, 23, 34];

/**
 * The accent's colours for a surface: text that can be read on it (a theme may set a pale blue, a yellow brand), a
 * hover shade, and a version for borders and focus rings that stands out from the surface.
 */
export function accentColors(accent: string, surface: string, dark: boolean): Record<'accent' | 'on-accent' | 'accent-hover' | 'accent-line', string> {
  const base = parseColor(accent) ?? (dark ? [96, 165, 250] : [37, 99, 235]);
  const back = parseColor(surface) ?? (dark ? [31, 41, 55] : WHITE);
  // White is kept while it reads well enough after a small darkening: a mid blue looks like a button with it.
  let fill = base;
  let on = INK;
  for (let amount = 0; amount <= 0.2; amount += 0.05) {
    const shade = mix(base, INK, amount);
    if (contrast(shade, WHITE) >= 4.5) {
      fill = shade;
      on = WHITE;
      break;
    }
  }
  let line = base;
  for (let amount = 0.1; contrast(line, back) < 3 && amount <= 1; amount += 0.1) {
    line = mix(base, luminance(back) > 0.4 ? INK : WHITE, amount);
  }
  return {
    accent: css(fill),
    'on-accent': css(on),
    'accent-hover': css(mix(fill, on === WHITE ? INK : WHITE, 0.14)),
    'accent-line': css(line),
  };
}

function closestAcrossRoots(node: Element | null, selector: string): Element | null {
  let current: Element | null = node;
  while (current) {
    const found = current.closest(selector);
    if (found) return found;
    const root = current.getRootNode?.();
    current = typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot ? root.host : null;
  }
  return null;
}

/**
 * Gives `element` the colours of the editor `source` is in. A dialog sits on <body>, outside the theme's scope, so
 * the theme's variables are copied onto it.
 */
export function themeUi(element: HTMLElement, source: Element | null): void {
  ensureUiKit();
  // Read next to the text: a theme may set its variables on the editor itself, or on something inside it.
  const from = source?.matches('[data-editora-editor], .rte-editor, .editora-editor, editora-editor')
    ? source.querySelector('.rte-content, .editora-content, [contenteditable]') ?? source
    : source;
  const dark = !!closestAcrossRoots(from ?? element, DARK);
  element.setAttribute('data-rte-ui', dark ? 'dark' : 'light');
  const styles = from ? window.getComputedStyle(from) : null;
  const color = (name: string) => styles?.getPropertyValue(`--rte-color-${name}`).trim() ?? '';
  const inside = !!source && (element.contains(source) || source.contains(element) || !!element.parentElement?.contains(source));
  for (const name of THEME_COLORS) {
    if (inside) break;
    if (color(name)) element.style.setProperty(`--rte-color-${name}`, color(name));
    else element.style.removeProperty(`--rte-color-${name}`);
  }
  for (const [name, value] of Object.entries(accentColors(color('primary'), color('bg-primary'), dark))) {
    element.style.setProperty(`--rte-ui-${name}`, value);
  }
}

/** Keeps `element` in the editor's colours while it is open: the page's light and dark switch is on an ancestor. */
export function followTheme(element: HTMLElement, source: Element): () => void {
  themeUi(element, source);
  if (typeof MutationObserver === 'undefined') return () => {};
  const observer = new MutationObserver(() => themeUi(element, source));
  for (let node: Element | null = source; node; node = node.parentElement ?? null) {
    observer.observe(node, { attributes: true, attributeFilter: ['class', 'theme', 'data-theme', 'data-ui-mode', 'style'] });
  }
  const host = (source.getRootNode?.() as ShadowRoot | undefined)?.host;
  if (host) observer.observe(host, { attributes: true, attributeFilter: ['class', 'theme', 'data-theme'] });
  return () => observer.disconnect();
}

const SEVERITY_NAMES = { error: 'Error', warning: 'Warning', info: 'Suggestion' } as const;

/** The icon of an issue's severity, with its name for screen readers. */
export function severityIcon(severity: 'error' | 'warning' | 'info'): string {
  return `<span class="rte-ui-icon" data-severity="${severity}">${UI_ICONS[severity]}<span class="rte-ui-sr">${SEVERITY_NAMES[severity]}: </span></span>`;
}

/** "1 issue", "3 issues", "No issues". */
export function countOf(count: number, one: string, many = `${one}s`): string {
  return `${count || 'No'} ${count === 1 ? one : many}`;
}

/** "4 issues: 1 error, 3 warnings", or "No issues". `more` when the list was cut at its limit. */
export function issueSummary(severities: ReadonlyArray<'error' | 'warning' | 'info'>, more = false): string {
  const of = (severity: string) => severities.filter((item) => item === severity).length;
  const total = `${countOf(severities.length, 'issue')}`.replace(/^\d+/, (count) => (more ? `${count}+` : count));
  const parts = (
    [
      [of('error'), 'error'],
      [of('warning'), 'warning'],
      [of('info'), 'suggestion'],
    ] as const
  ).filter(([count]) => count > 0);
  return parts.length ? `${total}: ${parts.map(([count, name]) => countOf(count, name)).join(', ')}` : total;
}

/** Shows an on/off setting on a `role="switch"` button. */
export function setSwitch(button: HTMLElement | null, on: boolean, text: string): void {
  if (!button) return;
  button.textContent = text;
  button.setAttribute('role', 'switch');
  button.setAttribute('aria-checked', on ? 'true' : 'false');
  button.classList.add('rte-ui-switch');
}
