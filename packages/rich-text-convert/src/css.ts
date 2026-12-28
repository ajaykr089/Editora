import { cleanStyle, type Align, type TextStyle } from './ast';

/** CSS values to and from the document tree: `#rrggbb` colours, sizes in points, one font name. */

const NAMED: Record<string, string> = {
  black: '000000', silver: 'c0c0c0', gray: '808080', grey: '808080', white: 'ffffff', maroon: '800000', red: 'ff0000',
  purple: '800080', fuchsia: 'ff00ff', magenta: 'ff00ff', green: '008000', lime: '00ff00', olive: '808000', yellow: 'ffff00',
  navy: '000080', blue: '0000ff', teal: '008080', aqua: '00ffff', cyan: '00ffff', orange: 'ffa500', pink: 'ffc0cb',
  brown: 'a52a2a', gold: 'ffd700', indigo: '4b0082', violet: 'ee82ee', crimson: 'dc143c', tomato: 'ff6347', coral: 'ff7f50',
  salmon: 'fa8072', khaki: 'f0e68c', turquoise: '40e0d0', darkred: '8b0000', darkgreen: '006400', darkblue: '00008b',
  darkorange: 'ff8c00', darkgray: 'a9a9a9', darkgrey: 'a9a9a9', lightgray: 'd3d3d3', lightgrey: 'd3d3d3', dimgray: '696969',
  dimgrey: '696969', whitesmoke: 'f5f5f5', lightblue: 'add8e6', lightgreen: '90ee90', lightyellow: 'ffffe0', steelblue: '4682b4',
  royalblue: '4169e1', dodgerblue: '1e90ff', skyblue: '87ceeb', slategray: '708090', slategrey: '708090', forestgreen: '228b22',
  seagreen: '2e8b57', firebrick: 'b22222', chocolate: 'd2691e', beige: 'f5f5dc', ivory: 'fffff0', lavender: 'e6e6fa', plum: 'dda0dd',
};

const hex = (value: number) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0');

function hslToRgb(h: number, s: number, l: number): number[] {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

/** A CSS colour as `#rrggbb`. Part-transparent colours are blended with white. Undefined for anything without a fixed colour. */
export function parseColor(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const value = input.trim().toLowerCase();
  if (NAMED[value]) return `#${NAMED[value]}`;
  let rgb: number[];
  let alpha = 1;
  const short = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
  if (short) {
    const digits = short[1].length < 5 ? short[1].replace(/./g, '$&$&') : short[1];
    rgb = [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16));
    if (digits.length === 8) alpha = parseInt(digits.slice(6), 16) / 255;
  } else {
    const fn = /^(rgb|hsl)a?\(([^()]+)\)$/.exec(value);
    if (!fn) return undefined;
    const parts = fn[2].split(/[\s,/]+/).filter(Boolean);
    const numbers = parts.map((part) => parseFloat(part));
    if (parts.length < 3 || numbers.some(Number.isNaN)) return undefined;
    if (parts.length > 3) alpha = parts[3].endsWith('%') ? numbers[3] / 100 : numbers[3];
    rgb = fn[1] === 'rgb' ? parts.slice(0, 3).map((part, index) => (part.endsWith('%') ? numbers[index] * 2.55 : numbers[index])) : hslToRgb(((numbers[0] % 360) + 360) % 360, numbers[1] / 100, numbers[2] / 100);
  }
  if (alpha <= 0) return undefined;
  return `#${rgb.map((channel) => hex(channel * alpha + 255 * (1 - alpha))).join('')}`;
}

/** A CSS length in points; undefined for relative ones (em, %), whose size depends on where they are. */
export function parseSize(input: unknown): number | undefined {
  if (typeof input === 'number') return input > 0 ? input * 0.75 : undefined;
  const match = /^\s*([\d.]+)\s*(px|pt|pc|in|cm|mm|rem)?\s*(?:!important)?\s*$/i.exec(String(input ?? ''));
  if (!match) return undefined;
  const points = parseFloat(match[1]) * { px: 0.75, pt: 1, pc: 12, in: 72, cm: 72 / 2.54, mm: 72 / 25.4, rem: 12 }[(match[2] ?? 'px').toLowerCase() as 'px'];
  return points > 0 ? Math.round(points * 100) / 100 : undefined;
}

const parsePx = (input: unknown) => {
  const points = parseSize(input);
  return points ? Math.round(points / 0.75) : undefined;
};

/** The first real font of a `font-family` list. */
export function parseFont(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const name = input.split(',')[0].replace(/["']/g, '').trim();
  return !name || /^(inherit|initial|unset|revert|serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-.*|-apple-system|blinkmacsystemfont|var\(.*)$/i.test(name) ? undefined : name;
}

export function parseAlign(input: unknown): Align | undefined {
  const value = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (value === 'left' || value === 'center' || value === 'right' || value === 'justify') return value;
  return value === 'start' ? 'left' : value === 'end' ? 'right' : undefined;
}

export function declarations(css: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  // Semicolons inside quotes or url(...) do not end a declaration.
  for (const part of (css ?? '').match(/(?:[^;"'(]|"[^"]*"|'[^']*'|\([^)]*\)|["'(])+/g) ?? []) {
    const colon = part.indexOf(':');
    if (colon > 0) out[part.slice(0, colon).trim().toLowerCase()] = part.slice(colon + 1).replace(/!important\s*$/i, '').trim();
  }
  return out;
}

export function textStyleOf(css: Record<string, string>): TextStyle | undefined {
  return cleanStyle({
    color: parseColor(css.color),
    background: parseColor(css['background-color'] ?? css.background),
    size: parseSize(css['font-size']),
    font: parseFont(css['font-family']),
  });
}

/** Width and height of an image, from its style or else its attributes. */
export function imageBox(css: Record<string, string>, attrs: Record<string, unknown>): { width?: number | `${number}%`; height?: number } {
  const value = css.width ?? attrs.width;
  const percent = /^\s*(\d+(?:\.\d+)?)%\s*$/.exec(String(value ?? ''));
  const width = percent && Number(percent[1]) > 0 ? (`${Number(percent[1])}%` as const) : parsePx(value);
  const height = parsePx(css.height ?? attrs.height);
  // With `height: auto` the height attribute no longer applies.
  return { ...(width ? { width } : {}), ...(height && css.height !== 'auto' && !percent ? { height } : {}) };
}

const quoteFont = (font: string) => (/^[\w-]+$/.test(font) ? font : `'${font.replace(/['"\\;<>]/g, '')}'`);

export function cssOf(style: TextStyle | undefined): string {
  if (!style) return '';
  return [
    style.color && `color: ${style.color}`,
    style.background && `background-color: ${style.background}`,
    style.size && `font-size: ${style.size}pt`,
    style.font && `font-family: ${quoteFont(style.font)}`,
  ].filter(Boolean).join('; ');
}

/** A CSS length in points (0 for auto, percentages and anything else that is not a length). */
export function parseLength(input: unknown): number {
  const match = /^\s*(-?\d*\.?\d+)(px|pt|em|rem|in|cm|mm)\s*$/i.exec(String(input ?? ''));
  if (!match) return 0;
  const unit = { px: 0.75, pt: 1, em: 12, rem: 12, in: 72, cm: 72 / 2.54, mm: 72 / 25.4 }[match[2].toLowerCase()]!;
  const points = Math.round(Number(match[1]) * unit * 100) / 100;
  return Math.abs(points) <= 400 ? points : 0;
}

/** A line height that is a multiple of the text size; one in pixels says nothing without it. */
export function parseLineHeight(input: unknown): number | undefined {
  const match = /^\s*(\d*\.?\d+)(%|em)?\s*$/.exec(String(input ?? ''));
  const value = match ? Number(match[1]) / (match[2] === '%' ? 100 : 1) : 0;
  return value >= 0.5 && value <= 10 ? Math.round(value * 1000) / 1000 : undefined;
}
