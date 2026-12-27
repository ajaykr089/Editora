type RGB = [number, number, number];

/** Reads #rgb, #rrggbb and rgb(). Other colors cannot be mixed or compared, so they are refused with a reason. */
export function parse(color: string): RGB {
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim())?.[1];
  if (hex) return (hex.length === 3 ? Array.from(hex, (digit) => digit + digit) : hex.match(/../g)!).map((pair) => parseInt(pair, 16)) as RGB;
  const parts = /^rgb\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*\)$/i.exec(color.trim());
  if (parts) return parts.slice(1).map((part) => Math.min(255, Number(part))) as RGB;
  throw new Error(`@editora/react-native-document-preview: "${color}" cannot be used as a theme color. Write it as #rrggbb or rgb(r, g, b).`);
}

/** `amount` of `over` (0 to 1) on top of `under`. */
export function mix(under: string, over: string, amount: number): string {
  const to = parse(over);
  return `#${parse(under).map((part, index) => Math.round(part + (to[index] - part) * amount).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(color: string): number {
  const [red, green, blue] = parse(color).map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The WCAG contrast of two colors, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** White or black, whichever can be read on a color. One of them always can. */
export const readableOn = (color: string) => ['#ffffff', '#111111', '#000000'].find((text) => contrast(text, color) >= 4.5)!;

/** Moves a color towards `towards` until it can be read on every one of `surfaces`. */
export function readable(color: string, towards: string, surfaces: string[], least = 4.5): string {
  for (let step = 0; step < 20; step += 1) {
    const tried = mix(color, towards, step / 20);
    if (surfaces.every((surface) => contrast(tried, surface) >= least)) return tried;
  }
  return towards;
}
