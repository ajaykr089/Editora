export type Declarations = Record<string, string>;

/** A style attribute. The last valid-looking declaration wins, as in a browser. */
export function parseStyle(source: string | undefined): Declarations {
  const style: Declarations = Object.create(null);
  if (!source) return style;
  let start = 0;
  let closer = '';
  // A semicolon inside url(...) or quotes does not end a declaration.
  for (let i = 0; i <= source.length; i += 1) {
    const char = source[i];
    if (closer && i < source.length) {
      if (char === closer) closer = '';
      continue;
    }
    if (char === '"' || char === "'") closer = char;
    else if (char === '(') closer = ')';
    else if (char === ';' || i === source.length) {
      const part = source.slice(start, i);
      start = i + 1;
      const colon = part.indexOf(':');
      if (colon < 1) continue;
      const value = part.slice(colon + 1).replace(/!\s*important\s*$/i, '').trim();
      if (value) style[part.slice(0, colon).trim().toLowerCase()] = value;
    }
  }
  return style;
}

/** A length in pixels, or undefined for anything else (percentages included). `em` is the size of the text around it. */
export function toPixels(value: string | undefined, em = 16): number | undefined {
  const match = /^(-?\d*\.?\d+)(px|pt|em|rem)?$/i.exec(value?.trim() ?? '');
  if (!match) return undefined;
  const amount = Number(match[1]);
  switch (match[2]?.toLowerCase()) {
    case 'pt':
      return (amount * 4) / 3;
    case 'em':
      return amount * em;
    case 'rem':
      return amount * 16;
    case 'px':
      return amount;
    default:
      return match[2] === undefined && (amount === 0 || /^\d/.test(value!.trim())) ? amount : undefined;
  }
}

export function toPercent(value: string | undefined): number | undefined {
  const match = /^(\d*\.?\d+)%$/.exec(value?.trim() ?? '');
  return match ? Number(match[1]) : undefined;
}

export type Rgba = [red: number, green: number, blue: number, alpha: number];

const NAMED: Record<string, string> = {
  black: '000', white: 'fff', red: 'f00', green: '008000', blue: '00f', yellow: 'ff0', orange: 'ffa500', purple: '800080', gray: '808080',
  grey: '808080', silver: 'c0c0c0', maroon: '800000', olive: '808000', lime: '0f0', aqua: '0ff', cyan: '0ff', teal: '008080', navy: '000080',
  fuchsia: 'f0f', magenta: 'f0f', pink: 'ffc0cb', brown: 'a52a2a', gold: 'ffd700', crimson: 'dc143c', tomato: 'ff6347', coral: 'ff7f50',
  salmon: 'fa8072', indigo: '4b0082', violet: 'ee82ee', khaki: 'f0e68c', beige: 'f5f5dc', ivory: 'fffff0', lavender: 'e6e6fa', turquoise: '40e0d0',
  darkred: '8b0000', darkgreen: '006400', darkblue: '00008b', darkorange: 'ff8c00', darkgray: 'a9a9a9', darkgrey: 'a9a9a9', dimgray: '696969',
  lightgray: 'd3d3d3', lightgrey: 'd3d3d3', lightblue: 'add8e6', lightgreen: '90ee90', lightyellow: 'ffffe0', lightpink: 'ffb6c1',
  skyblue: '87ceeb', steelblue: '4682b4', royalblue: '4169e1', dodgerblue: '1e90ff', forestgreen: '228b22', seagreen: '2e8b57',
  limegreen: '32cd32', hotpink: 'ff69b4', deeppink: 'ff1493', chocolate: 'd2691e', firebrick: 'b22222', slategray: '708090', whitesmoke: 'f5f5f5',
};

const clamp = (value: number, max: number) => Math.min(max, Math.max(0, value));

/** A CSS color, or undefined for one that says nothing here: `inherit`, `var(...)`, a gradient. */
export function parseColor(value: string | undefined): Rgba | undefined {
  const text = value?.trim().toLowerCase() ?? '';
  if (text === 'transparent') return [0, 0, 0, 0];
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1] ?? (Object.prototype.hasOwnProperty.call(NAMED, text) ? NAMED[text] : undefined);
  if (hex) {
    const short = hex.length === 3 || hex.length === 4;
    if (!short && hex.length !== 6 && hex.length !== 8) return undefined;
    const part = (index: number) => (short ? parseInt(hex[index] + hex[index], 16) : parseInt(hex.slice(index * 2, index * 2 + 2), 16));
    return [part(0), part(1), part(2), hex.length % 4 === 0 ? part(3) / 255 : 1];
  }
  const call = /^(rgb|hsl)a?\(([^)]*)\)$/.exec(text);
  if (!call) return undefined;
  const parts = call[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3) return undefined;
  const number = (part: string, whole: number) => (part.endsWith('%') ? (parseFloat(part) / 100) * whole : parseFloat(part));
  const alpha = parts[3] === undefined ? 1 : clamp(number(parts[3], 1), 1);
  let rgb: number[];
  if (call[1] === 'rgb') {
    rgb = parts.slice(0, 3).map((part) => clamp(number(part, 255), 255));
  } else {
    const hue = ((parseFloat(parts[0]) % 360) + 360) % 360;
    const saturation = clamp(parseFloat(parts[1]) / 100, 1);
    const lightness = clamp(parseFloat(parts[2]) / 100, 1);
    const reach = saturation * Math.min(lightness, 1 - lightness);
    rgb = [0, 8, 4].map((offset) => {
      const k = (offset + hue / 30) % 12;
      return 255 * (lightness - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    });
  }
  return [...rgb, alpha].some(Number.isNaN) ? undefined : [Math.round(rgb[0]), Math.round(rgb[1]), Math.round(rgb[2]), alpha];
}

export function toCss([red, green, blue, alpha]: Rgba): string {
  return alpha === 1 ? `rgb(${red}, ${green}, ${blue})` : `rgba(${red}, ${green}, ${blue}, ${Math.round(alpha * 1000) / 1000})`;
}

/** `top` seen on `under`, which has no transparency of its own. */
export function over(top: Rgba, under: Rgba): Rgba {
  const mix = (index: number) => Math.round(top[index] * top[3] + under[index] * (1 - top[3]));
  return [mix(0), mix(1), mix(2), 1];
}

function luminance(color: Rgba): number {
  const [red, green, blue] = color.map((part) => {
    const share = part / 255;
    return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The WCAG contrast ratio, from 1 to 21. */
export function contrast(a: Rgba, b: Rgba): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/**
 * `color` when it can be read on `background`. If not: one without a hue, such as black on a dark page, gives way to
 * `normal`, the color of the text around it; another is made lighter or darker, and keeps its hue.
 */
export function readableOn(background: Rgba, color: Rgba, normal?: Rgba): Rgba {
  const seen = over(color, background);
  if (contrast(seen, background) >= 3) return color;
  if (Math.max(seen[0], seen[1], seen[2]) - Math.min(seen[0], seen[1], seen[2]) < 48 && normal && contrast(over(normal, background), background) >= 4.5) return normal;
  const end: Rgba = luminance(background) > 0.18 ? [0, 0, 0, 1] : [255, 255, 255, 1];
  for (let share = 0.1; share < 1; share += 0.1) {
    const next = over([end[0], end[1], end[2], share], seen);
    if (contrast(next, background) >= 4.5) return next;
  }
  return end;
}
