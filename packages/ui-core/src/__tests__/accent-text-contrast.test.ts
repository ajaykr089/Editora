import { afterEach, describe, expect, it } from 'vitest';
import { createThemeTokens, themeToVariables } from '../theme';
import '../components/ui-animated-text';
import '../components/ui-aspect-ratio';
import '../components/ui-avatar';
import '../components/ui-button';
import '../components/ui-form';
import '../components/ui-multi-select';
import '../components/ui-quick-actions';
import '../components/ui-tabs';
import '../components/ui-tags-input';

// Accent-coloured text (outline, ghost, soft and surface buttons, the selected tab, chips, badges) used to
// be the accent mixed 45% into the strong text colour. With a light accent, such as a yellow brand colour,
// that is about 4.7:1 on white and 4.3:1 on the light accent tint soft buttons and selected tabs sit on:
// under WCAG AA. Where the theme has an accent text colour, it is used instead.
// jsdom does not resolve custom properties, so this resolves the components' own CSS against the
// variables applyTheme sets.

type Rgb = number[];
type Decls = Map<string, string>;

const hex = (value: string): Rgb => {
  const m = value.trim().replace('#', '');
  const full = m.length === 3 ? m.split('').map((ch) => ch + ch).join('') : m.slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Splits `a, b(c, d), e` at top-level commas. */
function splitArgs(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts;
}

/** Resolves a colour expression made of hex colours, var() and color-mix(in srgb, …) to RGB. */
function resolveColor(value: string, scopes: Decls[], seen: string[] = []): Rgb {
  const v = value.trim();
  if (v.startsWith('#')) return hex(v);
  const fn = /^([a-z-]+)\((.*)\)$/s.exec(v);
  if (!fn) throw new Error(`cannot resolve "${v}"`);
  const [name, body] = [fn[1], fn[2]];
  const args = splitArgs(body);
  if (name === 'var') {
    const prop = args[0];
    if (!seen.includes(prop)) {
      for (const scope of scopes) {
        const own = scope.get(prop);
        if (own !== undefined) return resolveColor(own, scopes, [...seen, prop]);
      }
    }
    if (args.length < 2) throw new Error(`${prop} is not set and has no fallback`);
    return resolveColor(args.slice(1).join(', '), scopes, seen);
  }
  if (name === 'color-mix') {
    const [, first, second] = args;
    const m = /^(.*?)\s+(\d+(?:\.\d+)?)%$/s.exec(first);
    if (!m) throw new Error(`unsupported color-mix "${v}"`);
    const p = Number(m[2]) / 100;
    const a = resolveColor(m[1], scopes, seen);
    const b = resolveColor(second.replace(/\s+\d+(?:\.\d+)?%$/, ''), scopes, seen);
    return a.map((c, i) => Math.round(c * p + b[i] * (1 - p)));
  }
  throw new Error(`unsupported function "${name}"`);
}

/** Declarations of every top-level rule whose selector list contains `selector`, in source order. */
function declarationsFor(css: string, selector: string): Decls {
  const decls: Decls = new Map();
  const flat = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  let depth = 0;
  let match: RegExpExecArray | null;
  // Skip rules nested in at-rules (media queries) by tracking braces before each match.
  let cursor = 0;
  while ((match = rule.exec(flat))) {
    for (const ch of flat.slice(cursor, match.index)) {
      if (ch === '{') depth += 1;
      else if (ch === '}') depth -= 1;
    }
    cursor = match.index + match[0].length;
    const selectors = match[1].split(',').map((s) => s.trim().replace(/\s+/g, ' '));
    if (depth !== 0 || !selectors.includes(selector)) continue;
    for (const decl of match[2].split(/;(?![^(]*\))/)) {
      const i = decl.indexOf(':');
      if (i < 0) continue;
      decls.set(decl.slice(0, i).trim(), decl.slice(i + 1).trim().replace(/\s+/g, ' '));
    }
  }
  return decls;
}

function shadowCss(tag: string, attrs: Record<string, string> = {}): string {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  const css = Array.from(el.shadowRoot?.querySelectorAll('style') ?? [])
    .map((s) => s.textContent || '')
    .join('\n');
  expect(css, `${tag} has shadow CSS`).not.toBe('');
  return css;
}

interface Case {
  tag: string;
  attrs?: Record<string, string>;
  /** Rule that consumes the accent text, and the property there. */
  rule: string;
  prop: string;
}

const cases: Case[] = [
  { tag: 'ui-button', rule: ':host', prop: '--ui-btn-accent-text' },
  { tag: 'ui-tabs', rule: ':host', prop: '--ui-tabs-active-text' },
  { tag: 'ui-avatar', rule: ':host', prop: '--ui-avatar-badge-color' },
  { tag: 'ui-avatar', rule: ':host([variant="outline"])', prop: '--ui-avatar-color' },
  { tag: 'ui-multi-select', rule: ':host', prop: '--ui-multi-select-chip-text' },
  { tag: 'ui-tags-input', rule: ':host', prop: '--ui-tags-input-chip-text' },
  { tag: 'ui-form', rule: '.status[data-tone="loading"]', prop: '--ui-form-status-text' },
  { tag: 'ui-quick-actions', rule: '.toggle', prop: 'color' },
  { tag: 'ui-aspect-ratio', rule: '.badge', prop: 'color' },
  { tag: 'ui-animated-text', rule: ':host([variant="solid"])', prop: '--ui-animated-text-color' },
  { tag: 'ui-animated-text', rule: ':host([variant="minimal"])', prop: '--ui-animated-text-color' },
];

const themes = [
  ['default light', {}, 'light'],
  ['default dark', {}, 'dark'],
  ['yellow brand light', { colors: { primary: '#ffd84d' } }, 'light'],
  ['yellow brand dark', { colors: { primary: '#ffd84d' } }, 'dark'],
] as const;

function themeScope(overrides: object, mode: 'light' | 'dark'): Decls {
  const vars = themeToVariables(createThemeTokens(overrides as never, { mode }));
  return new Map(Object.entries(vars).filter(([, v]) => typeof v === 'string'));
}

/** The backgrounds accent text sits on: the surface, and the 16% accent tint of soft buttons and selected tabs. */
function backgrounds(theme: Decls): Rgb[] {
  return [
    resolveColor('var(--ui-color-surface)', [theme]),
    resolveColor('color-mix(in srgb, var(--ui-color-primary) 16%, var(--ui-color-surface))', [theme]),
  ];
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('accent text contrast', () => {
  for (const [name, overrides, mode] of themes) {
    const theme = themeScope(overrides, mode);

    for (const c of cases) {
      it(`${c.tag} ${c.rule} ${c.prop} reaches 4.5:1 in the ${name} theme`, () => {
        const css = shadowCss(c.tag, c.attrs);
        const value = declarationsFor(css, c.rule).get(c.prop);
        expect(value, `${c.prop} in ${c.rule}`).toBeTruthy();
        const host = declarationsFor(css, ':host');
        const color = resolveColor(value!, [host, theme]);
        for (const bg of backgrounds(theme)) expect(contrast(color, bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it('the old mix fails with a yellow brand, so the cases above mean something', () => {
    const theme = themeScope(themes[2][1], 'light');
    const mix = resolveColor('color-mix(in srgb, var(--ui-color-primary) 45%, var(--ui-color-text-strong))', [theme]);
    expect(contrast(mix, backgrounds(theme)[1])).toBeLessThan(4.5);
  });
});

describe('accent text for other accents', () => {
  const theme = themeScope({}, 'light');
  const accentText = resolveColor('var(--ui-color-accent-text)', [theme]);
  const resetCases: Array<{ tag: string; tone: string; prop: string }> = [
    { tag: 'ui-button', tone: ':host([tone="danger"])', prop: '--ui-btn-accent-text' },
    { tag: 'ui-button', tone: ':host([tone="success"])', prop: '--ui-btn-accent-text' },
    { tag: 'ui-tabs', tone: ':host([tone="danger"])', prop: '--ui-tabs-active-text' },
    { tag: 'ui-avatar', tone: ':host([tone="danger"])', prop: '--ui-avatar-accent-text' },
    { tag: 'ui-form', tone: ':host([tone="danger"])', prop: '--ui-form-accent-text' },
    { tag: 'ui-aspect-ratio', tone: ":host([tone='danger'])", prop: '--ui-aspect-accent-text' },
    { tag: 'ui-animated-text', tone: ':host([tone="danger"])', prop: '--ui-animated-text-accent-text' },
  ];

  for (const c of resetCases) {
    it(`${c.tag} ${c.tone} mixes its text from its own accent`, () => {
      const css = shadowCss(c.tag);
      const host = declarationsFor(css, ':host');
      const tone = declarationsFor(css, c.tone);
      const value = tone.get(c.prop) ?? host.get(c.prop);
      expect(value).toBeTruthy();
      const color = resolveColor(value!, [tone, host, theme]);
      expect(color).not.toEqual(accentText);
      const mix = resolveColor(
        `color-mix(in srgb, ${tokens(c.tone)} 45%, var(--ui-color-text-strong))`,
        [theme]
      );
      expect(color).toEqual(mix);
    });
  }

  function tokens(selector: string) {
    return selector.includes('danger') ? 'var(--ui-color-danger)' : 'var(--ui-color-success)';
  }
});
