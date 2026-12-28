export interface Stroke {
  /** Four numbers for each point: x, y, the width of the line there, and milliseconds since the drawing was started. */
  points: readonly number[];
  /** Default: the ink of the theme on the screen, black in a file. */
  color?: string;
  /** From 0 to 1, for the stroke as a whole. */
  opacity?: number;
  /** What an eraser left of the same stroke as the one before. They are painted as one, so a marker is not darker where they meet. */
  part?: boolean;
}

/** What was drawn, as plain data: it can be saved as JSON and drawn again at any size. */
export interface Drawing {
  /** The size of the pad it was drawn on. */
  width: number;
  height: number;
  strokes: readonly Stroke[];
  /** A name that was typed in place of drawing. */
  typed?: { text: string; color?: string };
}

export interface Box { x: number; y: number; width: number; height: number }

export const SIZE = 4;
/** Where a typed name stands, as a part of the height. */
export const NAME_LINE = 0.62;
export const emptyDrawing = (width = 0, height = 0): Drawing => ({ width, height, strokes: [] });
export const isEmpty = (drawing: Drawing | null | undefined): boolean => !drawing || (!drawing.strokes.length && !drawing.typed?.text.trim());

/** The strokes, each with what belongs to it. */
export function wholesOf(strokes: readonly Stroke[]): Stroke[][] {
  const wholes: Stroke[][] = [];
  for (const stroke of strokes) {
    if (stroke.part && wholes.length) wholes[wholes.length - 1].push(stroke);
    else wholes.push([stroke]);
  }
  return wholes;
}

const lengthOf = ({ points }: Stroke): number => {
  let sum = 0;
  for (let i = SIZE; i < points.length; i += SIZE) sum += Math.hypot(points[i] - points[i - SIZE], points[i + 1] - points[i - SIZE + 1]);
  return sum;
};

/** False for an empty pad, and for a tap or a tiny line: `minLength` is the length of all lines together, as a part of the width of the pad. */
export function isSigned(drawing: Drawing | null | undefined, minLength = 0.15): boolean {
  if (!drawing || isEmpty(drawing)) return false;
  if (drawing.typed?.text.trim()) return true;
  return drawing.strokes.reduce((sum, stroke) => sum + lengthOf(stroke), 0) >= drawing.width * minLength;
}

/** How large a typed name is written so that it fits, and about how wide it gets. */
export function sizeOfName(text: string, width: number, height: number): { size: number; wide: number } {
  // Letters of these fonts are about half as wide as they are high; those of Chinese, Japanese and Korean are square.
  let ems = 0;
  for (const letter of text) ems += (letter.codePointAt(0) ?? 0) > 0x2e7f ? 1 : /[A-ZMWmw]/.test(letter) ? 0.72 : 0.46;
  const size = Math.max(4, Math.min(height * 0.42, (width * 0.88) / Math.max(1, ems)));
  return { size, wide: size * ems };
}

/** The smallest box around the ink. `null` when there is none. For a typed name it is a little larger, as its font is not known. */
export function boundsOf(drawing: Drawing): Box | null {
  const name = drawing.typed?.text.trim();
  if (name) {
    const { width, height } = drawing;
    const { size, wide } = sizeOfName(name, width, height);
    const [line, half] = [height * NAME_LINE, wide * 0.55 + size * 0.35];
    const [x, y] = [Math.max(0, width / 2 - half), Math.max(0, line - size * 1.05)];
    return { x, y, width: Math.min(width, width / 2 + half) - x, height: Math.min(height, line + size * 0.5) - y };
  }
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { points } of drawing.strokes) {
    for (let i = 0; i < points.length; i += SIZE) {
      const half = points[i + 2] / 2;
      left = Math.min(left, points[i] - half);
      right = Math.max(right, points[i] + half);
      top = Math.min(top, points[i + 1] - half);
      bottom = Math.max(bottom, points[i + 1] + half);
    }
  }
  return left > right ? null : { x: left, y: top, width: right - left, height: bottom - top };
}

/** Where a drawing goes on a pad of another size: as large as fits, in the middle. */
export function placeOn(drawing: Drawing, width: number, height: number): { scale: number; x: number; y: number } {
  if (!(drawing.width > 0 && drawing.height > 0 && width > 0 && height > 0)) return { scale: 1, x: 0, y: 0 };
  const scale = Math.min(width / drawing.width, height / drawing.height);
  return { scale, x: (width - drawing.width * scale) / 2, y: (height - drawing.height * scale) / 2 };
}

const round = (value: number) => Math.round(value * 100) / 100;

/** The same drawing for a pad of another size. */
export function fitTo(drawing: Drawing, width: number, height: number): Drawing {
  if (drawing.width === width && drawing.height === height) return drawing;
  const { scale, x, y } = placeOn(drawing, width, height);
  const strokes = drawing.strokes.map((stroke) => ({
    ...stroke,
    points: stroke.points.map((value, i) => (i % SIZE === 0 ? round(value * scale + x) : i % SIZE === 1 ? round(value * scale + y) : i % SIZE === 2 ? round(value * scale) : value)),
  }));
  return { ...drawing, width, height, strokes };
}

/** All of it in one color. Without one: the ink of the theme. */
export const recolor = (drawing: Drawing, color?: string): Drawing => ({
  ...drawing,
  strokes: drawing.strokes.map(({ points, opacity, part }) => ({ points, ...(color ? { color } : null), ...(opacity === undefined ? null : { opacity }), ...(part ? { part } : null) })),
  ...(drawing.typed ? { typed: { text: drawing.typed.text, ...(color ? { color } : null) } } : null),
});

const isSize = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= 100000;

/** Checks a drawing that was stored or sent, as an object or as JSON. `null` when it is not one. */
export function readDrawing(input: unknown): Drawing | null {
  let value = input as Partial<Drawing> | null;
  if (typeof input === 'string') {
    try {
      value = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || !isSize(value.width) || !isSize(value.height) || !Array.isArray(value.strokes)) return null;
  const strokes: Stroke[] = [];
  for (const stroke of value.strokes as (Partial<Stroke> | null)[]) {
    const points = stroke?.points;
    if (!stroke || !Array.isArray(points) || !points.length || points.length % SIZE) return null;
    if (!points.every((each, i) => typeof each === 'number' && Math.abs(each) <= (i % SIZE === 3 ? Number.MAX_SAFE_INTEGER : 100000) && (i % SIZE !== 2 || each >= 0))) return null;
    strokes.push({
      points,
      ...(typeof stroke.color === 'string' ? { color: stroke.color } : null),
      ...(typeof stroke.opacity === 'number' && stroke.opacity >= 0 ? { opacity: Math.min(1, stroke.opacity) } : null),
      ...(stroke.part === true && strokes.length ? { part: true } : null),
    });
  }
  const typed = value.typed;
  return {
    width: value.width, height: value.height, strokes,
    ...(typed && typeof typed.text === 'string' ? { typed: { text: typed.text, ...(typeof typed.color === 'string' ? { color: typed.color } : null) } } : null),
  };
}

/** The parts of the line from a to b (0 to 1) that are outside a circle. */
function outside(ax: number, ay: number, bx: number, by: number, x: number, y: number, radius: number): [number, number][] {
  const [dx, dy, fx, fy] = [bx - ax, by - ay, ax - x, ay - y];
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - radius * radius;
  if (a < 1e-9) return c > 0 ? [[0, 1]] : [];
  const b = 2 * (fx * dx + fy * dy);
  const root = b * b - 4 * a * c;
  if (root <= 0) return [[0, 1]];
  const from = (-b - Math.sqrt(root)) / (2 * a);
  const to = (-b + Math.sqrt(root)) / (2 * a);
  if (to <= 0 || from >= 1) return [[0, 1]];
  return [...(from > 0 ? [[0, from] as [number, number]] : []), ...(to < 1 ? [[to, 1] as [number, number]] : [])];
}

/** Rubs out at one place: only what is under the eraser, or every stroke it touches. */
export function eraseAt(drawing: Drawing, x: number, y: number, radius: number, whole = false): Drawing {
  let changed = false;
  const strokes = wholesOf(drawing.strokes).flatMap((all) => {
    const left = all.flatMap((stroke) => eraseIn(stroke, x, y, radius) ?? [stroke]);
    if (left.length === all.length && left.every((stroke, i) => stroke === all[i])) return all;
    changed = true;
    return whole ? [] : left.map(({ part: _, ...stroke }, i) => (i ? { ...stroke, part: true } : stroke));
  });
  return changed ? { ...drawing, strokes } : drawing;
}

/** What is left of a stroke. `null` when the eraser does not touch it. */
function eraseIn(stroke: Stroke, x: number, y: number, radius: number): Stroke[] | null {
  const { points } = stroke;
  const pieces: number[][] = [];
  let piece: number[] = [];
  let cut = false;
  const end = () => {
    if (piece.length) pieces.push(piece);
    piece = [];
  };
  if (points.length === SIZE) {
    if (Math.hypot(points[0] - x, points[1] - y) <= radius + points[2] / 2) cut = true;
  } else {
    for (let i = SIZE; i < points.length; i += SIZE) {
      const at = (part: number) => [0, 1, 2, 3].map((k) => round(points[i - SIZE + k] + (points[i + k] - points[i - SIZE + k]) * part));
      const left = outside(points[i - SIZE], points[i - SIZE + 1], points[i], points[i + 1], x, y, radius + Math.min(points[i + 2], points[i - 2]) / 2);
      if (left.length !== 1 || left[0][0] > 0 || left[0][1] < 1) cut = true;
      if (!left.length) end();
      for (const [from, to] of left) {
        if (from > 0) end();
        if (!piece.length) piece.push(...at(from));
        piece.push(...at(to));
        if (to < 1) end();
      }
    }
    end();
  }
  // Crumbs shorter than the line is wide are gone too.
  return cut ? pieces.filter((points) => lengthOf({ points }) > points[2]).map((points) => ({ ...stroke, points })) : null;
}
