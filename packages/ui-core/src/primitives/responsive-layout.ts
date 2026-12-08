// Responsive attribute values for the row and column elements.
//
// An attribute holds either one value (`span="6"`) or a JSON object keyed by breakpoint
// (`span='{"initial":12,"md":6}'`). Every value ends up inside a <style> element in the shadow
// root, so anything that is not a plain CSS value is dropped rather than escaped: a value that
// could close the declaration, the rule or the <style> element never reaches the stylesheet.

export type Breakpoint = 'initial' | 'sm' | 'md' | 'lg' | 'xl';
export type ResponsiveValues = Partial<Record<Breakpoint, string>>;

export const BREAKPOINTS: readonly Breakpoint[] = ['initial', 'sm', 'md', 'lg', 'xl'];

// Media queries cannot read custom properties, so these are literal (the same defaults as the
// --ui-breakpoint-* tokens). Mobile first: a breakpoint's value applies from that width up.
export const BREAKPOINT_MIN_WIDTH: Record<Exclude<Breakpoint, 'initial'>, string> = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px'
};

const WIDTH = /^\d+(\.\d+)?(px|em|rem)$/;

/**
 * The min-width of a breakpoint for `element`: the theme's --ui-breakpoint-* token when it is set
 * (createTheme({ breakpoints }) / applyTheme), else the default. Read when the rules are built, so
 * a theme applied later takes effect on the element's next render.
 */
export function breakpointWidth(element: Element | null, bp: Exclude<Breakpoint, 'initial'>): string {
  if (element && typeof getComputedStyle === 'function') {
    try {
      const token = getComputedStyle(element).getPropertyValue(`--ui-breakpoint-${bp}`).trim();
      if (WIDTH.test(token)) return token;
    } catch {
      // Not in a document yet: use the default.
    }
  }
  return BREAKPOINT_MIN_WIDTH[bp];
}

export function parseResponsive(raw: string | null): ResponsiveValues {
  if (raw == null) return {};
  const value = raw.trim();
  if (!value) return {};
  if (!value.startsWith('{')) return { initial: value };
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const out: ResponsiveValues = {};
  for (const bp of BREAKPOINTS) {
    const entry = (parsed as Record<string, unknown>)[bp];
    if (typeof entry === 'string' && entry.trim()) out[bp] = entry.trim();
    else if (typeof entry === 'number' && Number.isFinite(entry)) out[bp] = String(entry);
  }
  return out;
}

const SAFE_CSS_VALUE = /^[\w\s.%()+\-*/,#]+$/;

/** A CSS value that is safe to write into a declaration, or null. */
export function safeCssValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 200 || !SAFE_CSS_VALUE.test(trimmed)) return null;
  // A comment opener would hide the rules after it.
  if (trimmed.includes('/*') || trimmed.includes('*/')) return null;
  // Parentheses must balance, or `calc(1px` would swallow the declarations after it.
  let depth = 0;
  for (const char of trimmed) {
    if (char === '(') depth += 1;
    else if (char === ')' && --depth < 0) return null;
  }
  return depth === 0 ? trimmed : null;
}

/**
 * A value for a declaration in a generated stylesheet, or null. Looser than safeCssValue: grid
 * templates need quotes ("a b" "c d") and line names ([full-start] 1fr), and box takes colours and
 * url() backgrounds. Still nothing that could end the declaration, the rule or the <style>
 * element: no ; { } < > or backslash, no comment, and balanced quotes, brackets and parentheses.
 */
export function cssDeclarationValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 1000 || /[;{}<>\\]/.test(trimmed)) return null;
  if (trimmed.includes('/*') || trimmed.includes('*/')) return null;
  const closers: string[] = [];
  let quote: string | null = null;
  for (const char of trimmed) {
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === '(') closers.push(')');
    else if (char === '[') closers.push(']');
    else if ((char === ')' || char === ']') && closers.pop() !== char) return null;
  }
  return quote || closers.length ? null : trimmed;
}

const SPACE_TOKENS: Record<string, string> = {
  none: '0px',
  '0': '0px',
  xs: 'var(--ui-space-xs, 4px)',
  sm: 'var(--ui-space-sm, 8px)',
  md: 'var(--ui-space-md, 12px)',
  lg: 'var(--ui-space-lg, 20px)',
  xl: 'var(--ui-space-xl, 28px)'
};

/** A gap: a space token (none | xs | sm | md | lg | xl) or a CSS length. */
export function spaceValue(value: string): string | null {
  return SPACE_TOKENS[value] ?? safeCssValue(value);
}

/** A whole number in [min, max], or null. */
export function integerValue(value: string, min: number, max: number): number | null {
  if (!/^-?\d+$/.test(value.trim())) return null;
  const number = Number.parseInt(value, 10);
  return number >= min && number <= max ? number : null;
}

export type Declarations = Partial<Record<Breakpoint, string[]>>;

export function addDeclarations(target: Declarations, bp: Breakpoint, declarations: string[]): void {
  if (!declarations.length) return;
  (target[bp] ||= []).push(...declarations);
}

/** `:host` rules, the breakpoint ones wrapped in min-width media queries, in mobile-first order. */
export function responsiveHostCss(declarations: Declarations, element: Element | null = null): string {
  const lines: string[] = [];
  for (const bp of BREAKPOINTS) {
    const list = declarations[bp];
    if (!list?.length) continue;
    const rule = `:host { ${list.join(' ')} }`;
    lines.push(bp === 'initial' ? rule : `@media (min-width: ${breakpointWidth(element, bp)}) { ${rule} }`);
  }
  return lines.join('\n');
}
