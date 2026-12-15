/* Colour maths for `editora theme`: parsing, sRGB <-> OKLCH, WCAG contrast. No dependencies. */

function clamp(value, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

/** "#abc", "#aabbcc", "#aabbccdd", "rgb(1 2 3)", "rgb(1, 2, 3)" or "oklch(0.6 0.2 290)" -> { r, g, b } in 0..1, or null. */
function parseColor(input) {
  const text = String(input || "").trim().toLowerCase();
  let match = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(text);
  if (match) {
    let hex = match[1];
    if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
    return { r: parseInt(hex.slice(0, 2), 16) / 255, g: parseInt(hex.slice(2, 4), 16) / 255, b: parseInt(hex.slice(4, 6), 16) / 255 };
  }
  match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(text);
  if (match) return { r: clamp(Number(match[1]) / 255), g: clamp(Number(match[2]) / 255), b: clamp(Number(match[3]) / 255) };
  match = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/.exec(text);
  if (match) {
    const l = Number(match[1]) / (match[2] ? 100 : 1);
    return toGamut({ l, c: Number(match[3]), h: Number(match[4]) });
  }
  return null;
}

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const fromLinear = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function rgbToOklch({ r, g, b }) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.sqrt(A * A + B * B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L, c: C, h: H };
}

// Linear sRGB, unclamped: outside 0..1 means out of gamut.
function oklchToLinear({ l, c, h }) {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}

/** The most chroma an OKLCH colour of this lightness and hue can have inside sRGB. */
function maxChroma(l, h) {
  const inGamut = (c) => oklchToLinear({ l, c, h }).every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  let low = 0;
  let high = 0.5;
  for (let i = 0; i < 24; i += 1) {
    const mid = (low + high) / 2;
    if (inGamut(mid)) low = mid;
    else high = mid;
  }
  return low;
}

/** OKLCH -> sRGB, lowering chroma (keeping lightness and hue) until it fits. */
function toGamut(lch) {
  const inGamut = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
  let { c } = lch;
  if (!inGamut(oklchToLinear(lch))) {
    let low = 0;
    let high = c;
    for (let i = 0; i < 24; i += 1) {
      const mid = (low + high) / 2;
      if (inGamut(oklchToLinear({ ...lch, c: mid }))) low = mid;
      else high = mid;
    }
    c = low;
  }
  const [r, g, b] = oklchToLinear({ ...lch, c }).map((v) => clamp(fromLinear(clamp(v))));
  return { r, g, b };
}

function toHex({ r, g, b }, alpha) {
  const part = (v) => Math.round(clamp(v) * 255).toString(16).padStart(2, "0");
  const a = alpha === undefined || alpha >= 1 ? "" : part(alpha);
  return `#${part(r)}${part(g)}${part(b)}${a}`;
}

function luminance({ r, g, b }) {
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/** WCAG 2 contrast ratio of two opaque colours. */
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/** The colour `color` would be drawn as over `background`, as the most transparent version of itself: { rgb, alpha }. */
function alphaOver(color, background) {
  let alpha = 0;
  for (const key of ["r", "g", "b"]) {
    const target = color[key];
    const base = background[key];
    const needed = target > base ? (target - base) / (1 - base || 1) : target < base ? (base - target) / (base || 1) : 0;
    alpha = Math.max(alpha, needed);
  }
  alpha = clamp(Math.ceil(alpha * 255) / 255);
  if (alpha === 0) return { rgb: color, alpha: 0 };
  const rgb = {};
  for (const key of ["r", "g", "b"]) rgb[key] = clamp(background[key] + (color[key] - background[key]) / alpha);
  return { rgb, alpha };
}

module.exports = { parseColor, rgbToOklch, toGamut, toHex, contrast, luminance, alphaOver, maxChroma };
