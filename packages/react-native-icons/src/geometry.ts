/** The six numbers of an SVG matrix. react-native-svg takes them as they are; a string it has to parse on every render. */
export type Matrix = [number, number, number, number, number, number];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function rotation(degrees: number, x = 0, y = 0): Matrix {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [cos, sin, -sin, cos, x - x * cos + y * sin, y - x * sin - y * cos];
}

function step(name: string, n: number[]): Matrix {
  switch (name) {
    case 'matrix':
      return n as Matrix;
    case 'translate':
      return [1, 0, 0, 1, n[0], n[1] ?? 0];
    case 'scale':
      return [n[0], 0, 0, n[1] ?? n[0], 0, 0];
    case 'rotate':
      return rotation(n[0], n[1], n[2]);
    case 'skewX':
      return [1, 0, Math.tan((n[0] * Math.PI) / 180), 1, 0, 0];
    case 'skewY':
      return [1, Math.tan((n[0] * Math.PI) / 180), 0, 1, 0, 0];
    default:
      throw new Error(`Unknown SVG transform "${name}"`);
  }
}

const parsed = new Map<string, Matrix>();

/** An SVG transform attribute as a matrix. The built-in icons share a handful of them, so each is read once. */
export function parseTransform(transform: string): Matrix {
  const known = parsed.get(transform);
  if (known) return known;
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [, name, args] of transform.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    matrix = multiply(matrix, step(name, args.trim().split(/[\s,]+/).map(Number)));
  }
  parsed.set(transform, matrix);
  return matrix;
}

/** How much a matrix enlarges a line. */
export function scaleOf(m: Matrix): number {
  return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
}

export type Box = { x: number; y: number; width: number; height: number };

export function parseViewBox(viewBox: string): Box {
  const [x, y, width, height] = viewBox.trim().split(/[\s,]+/).map(Number);
  return width > 0 && height > 0 ? { x, y, width, height } : { x: 0, y: 0, width: 24, height: 24 };
}

/** The matrix that turns and flips a drawing in place, or undefined when there is nothing to do. */
export function placement(
  box: Box,
  { rotate, flip, mirror }: { rotate?: number; flip?: 'horizontal' | 'vertical' | 'both'; mirror?: boolean }
): Matrix | undefined {
  const flipX = mirror || flip === 'horizontal' || flip === 'both';
  const flipY = flip === 'vertical' || flip === 'both';
  const turned = typeof rotate === 'number' && Number.isFinite(rotate) && rotate % 360 !== 0;
  if (!flipX && !flipY && !turned) return undefined;

  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // The flip is applied to the drawing first, so `rotate` always turns clockwise on screen.
  const flipped: Matrix = [flipX ? -1 : 1, 0, 0, flipY ? -1 : 1, flipX ? 2 * cx : 0, flipY ? 2 * cy : 0];
  return turned ? multiply(rotation(rotate, cx, cy), flipped) : flipped;
}
