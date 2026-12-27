// Works without React Native, for example on a server that makes the picture of a stored signature.
import { needColor } from './color';
import { boundsOf, isEmpty, wholesOf, type Box, type Drawing } from './model';
import { outlineOf, pathOf } from './outline';
import { base64, encode, paint } from './png';

export { boundsOf, emptyDrawing, fitTo, isEmpty, isSigned, readDrawing, recolor } from './model';
export type { Box, Drawing, Stroke } from './model';

export interface ExportOptions {
  /** Cuts off the empty space around the ink. */
  trim?: boolean;
  /** Space to leave around the ink with `trim`, in points of the pad. Default: 4. */
  padding?: number;
  /** Default: transparent. */
  background?: string;
  /** For strokes without a color of their own. Default: black. */
  ink?: string;
}
export interface SvgOptions extends ExportOptions {
  /** Fonts for a typed name. */
  fontFamily?: string;
}
export interface PngOptions extends ExportOptions {
  /** Pixels. With one of the two, the other follows; with both, the drawing is put in the middle. */
  width?: number;
  height?: number;
  /** Pixels for each point of the pad, when neither is given. Default: 3. */
  scale?: number;
}

export const FONTS = 'Snell Roundhand, Dancing Script, Segoe Script, Brush Script MT, cursive';

/** The part of the pad that goes into the file. */
export function frameOf(drawing: Drawing, { trim, padding = 4 }: ExportOptions = {}): Box {
  const box = trim ? boundsOf(drawing) : null;
  if (!box || drawing.typed?.text.trim()) return { x: 0, y: 0, width: Math.max(1, drawing.width), height: Math.max(1, drawing.height) };
  return { x: box.x - padding, y: box.y - padding, width: Math.max(1, box.width + 2 * padding), height: Math.max(1, box.height + 2 * padding) };
}

/** How large a typed name is written so that it fits. */
export function typeSize(text: string, width: number, height: number): number {
  // Letters of these fonts are about half as wide as they are high; those of Chinese, Japanese and Korean are square.
  let ems = 0;
  for (const letter of text) ems += (letter.codePointAt(0) ?? 0) > 0x2e7f ? 1 : /[A-ZMWmw]/.test(letter) ? 0.72 : 0.46;
  return Math.max(4, Math.min(height * 0.42, (width * 0.88) / Math.max(1, ems)));
}

// Control characters are not allowed in an SVG file, not even escaped.
const escape = (text: string) => Array.from(text).filter((sign) => sign >= ' ').join('').replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const n = (value: number) => String(Math.round(value * 100) / 100);

/** The drawing as the text of an SVG file. */
export function toSvg(drawing: Drawing, options: SvgOptions = {}): string {
  const { background, ink = '#000000', fontFamily = FONTS } = options;
  const { x, y, width, height } = frameOf(drawing, options);
  const fill = (color: string, opacity = 1) => {
    const [r, g, b, a] = needColor(color);
    const solid = a * opacity;
    return `fill="#${[r, g, b].map((part) => part.toString(16).padStart(2, '0')).join('')}"${solid < 1 ? ` fill-opacity="${Math.round(solid * 1000) / 1000}"` : ''}`;
  };
  const text = drawing.typed?.text.trim();
  const body = [
    ...(background ? [`<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" ${fill(background)}/>`] : []),
    ...wholesOf(drawing.strokes).map((all) => `<path ${fill(all[0].color ?? ink, all[0].opacity)} d="${all.map(pathOf).join('')}"/>`),
    ...(text ? [`<text x="${n(width / 2)}" y="${n(height * 0.62)}" text-anchor="middle" font-family="${escape(fontFamily)}" font-size="${n(typeSize(text, width, height))}" ${fill(drawing.typed!.color ?? ink)}>${escape(text)}</text>`] : []),
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="${n(x)} ${n(y)} ${n(width)} ${n(height)}">${body.join('')}</svg>`;
}

/** How large the picture gets, in pixels. */
export function pixelsOf(frame: Box, { width, height, scale = 3 }: PngOptions): { width: number; height: number; scale: number } {
  const by = width && height ? Math.min(width / frame.width, height / frame.height) : width ? width / frame.width : height ? height / frame.height : scale;
  const size = { width: Math.max(1, Math.round(width ?? frame.width * by)), height: Math.max(1, Math.round(height ?? frame.height * by)), scale: by };
  if (!(by > 0) || !(size.width * size.height <= 16777216)) throw new RangeError(`A picture of ${size.width} by ${size.height} pixels is not possible. The most is 16 million pixels.`);
  return size;
}

/** The drawing as a PNG file. A typed name needs the fonts of a phone: use `toPng` of the pad for it. */
export function toPngBytes(drawing: Drawing, options: PngOptions = {}): Uint8Array {
  if (drawing.typed?.text.trim()) throw new Error('A typed name cannot be painted without a phone. Use toPng() of the SignaturePad, or toSvg().');
  const frame = frameOf(drawing, options);
  const { width, height, scale } = pixelsOf(frame, options);
  const canvas = { width, height, data: new Uint8Array(width * height * 4) };
  if (options.background) {
    const [r, g, b, a] = needColor(options.background);
    const pixel = [r, g, b, Math.round(a * 255)];
    if (a > 0) for (let i = 0; i < canvas.data.length; i++) canvas.data[i] = pixel[i & 3];
  }
  const [x, y] = [frame.x - (width / scale - frame.width) / 2, frame.y - (height / scale - frame.height) / 2];
  for (const all of wholesOf(drawing.strokes)) {
    const [stroke] = all;
    const [r, g, b, a] = needColor(stroke.color ?? options.ink ?? '#000000');
    const shapes = all.map(outlineOf);
    paint(canvas, { polygons: shapes.flatMap(({ polygons }) => polygons), circles: shapes.flatMap(({ circles }) => circles) }, [r, g, b, a * (stroke.opacity ?? 1)], scale, x, y);
  }
  return encode(canvas, 72 * scale);
}

/** The drawing as a PNG in a `data:` address, for `<Image>`, `<img>` and documents. `null` when nothing was drawn. */
export function toPng(drawing: Drawing, options?: PngOptions): string | null {
  return isEmpty(drawing) ? null : `data:image/png;base64,${base64(toPngBytes(drawing, options))}`;
}
