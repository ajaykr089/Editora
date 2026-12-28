import { SIZE, type Stroke } from './model';

/** Closed shapes that together are the ink of one stroke. All turn the same way, so where they overlap nothing is cut out. */
export interface Outline {
  polygons: number[][];
  circles: { x: number; y: number; r: number }[];
}

/** How far a drawn curve may be from the real one, in points of the pad. */
const NEAR = 0.05;

/** The stroke as short straight lines: x, y and half the width, along curves through the middles between the points. */
export function smooth(points: readonly number[]): number[] {
  const out: number[] = [];
  const add = (x: number, y: number, r: number) => {
    const n = out.length;
    if (n && Math.hypot(x - out[n - 3], y - out[n - 2]) < 0.01) out[n - 1] = Math.max(out[n - 1], r);
    else out.push(x, y, r);
  };
  const last = points.length - SIZE;
  add(points[0], points[1], points[2] / 2);
  for (let i = SIZE; i < last; i += SIZE) {
    const middle = (k: number, a: number) => (points[a + k] + points[a + SIZE + k]) / 2;
    const [ax, ay, aw] = [middle(0, i - SIZE), middle(1, i - SIZE), middle(2, i - SIZE)];
    const [bx, by, bw] = [middle(0, i), middle(1, i), middle(2, i)];
    const [cx, cy, cw] = [points[i], points[i + 1], points[i + 2]];
    const steps = Math.min(24, Math.max(1, Math.ceil(Math.sqrt(Math.hypot(ax - 2 * cx + bx, ay - 2 * cy + by) / (4 * NEAR)))));
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const [p, q, s] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      add(ax * p + cx * q + bx * s, ay * p + cy * q + by * s, (aw * p + cw * q + bw * s) / 2);
    }
  }
  if (last > 0) add(points[last], points[last + 1], points[last + 2] / 2);
  return out;
}

export function outlineOf(stroke: Stroke): Outline {
  const line = smooth(stroke.points);
  const count = line.length / 3;
  const circles = [{ x: line[0], y: line[1], r: line[2] }];
  const polygons: number[][] = [];
  if (count < 2) return { circles, polygons };
  const [dx, dy, length]: number[][] = [[], [], []];
  for (let i = 0; i < count - 1; i++) {
    const [x, y] = [line[i * 3 + 3] - line[i * 3], line[i * 3 + 4] - line[i * 3 + 1]];
    const long = Math.hypot(x, y);
    dx.push(x / long);
    dy.push(y / long);
    length.push(long);
  }
  let left: number[] = [];
  let right: number[] = [];
  const edge = (i: number, nx: number, ny: number) => {
    const r = line[i * 3 + 2];
    left.push(line[i * 3] + ny * r, line[i * 3 + 1] - nx * r);
    right.push(line[i * 3] - ny * r, line[i * 3 + 1] + nx * r);
  };
  const close = () => {
    for (let i = right.length - 2; i >= 0; i -= 2) left.push(right[i], right[i + 1]);
    polygons.push(left);
    left = [];
    right = [];
  };
  edge(0, dx[0], dy[0]);
  for (let i = 1; i < count - 1; i++) {
    const cos = dx[i - 1] * dx[i] + dy[i - 1] * dy[i];
    // Where the line turns so sharply that its inner edge would fold over, it is ended and begun again, with a round corner.
    const turn = Math.sqrt(Math.max(0, (1 - cos) / (1 + cos || 1e-9)));
    if (cos < 0.8 || line[i * 3 + 2] * turn > Math.min(length[i - 1], length[i]) / 2) {
      edge(i, dx[i - 1], dy[i - 1]);
      close();
      circles.push({ x: line[i * 3], y: line[i * 3 + 1], r: line[i * 3 + 2] });
      edge(i, dx[i], dy[i]);
    } else {
      const [x, y] = [dx[i - 1] + dx[i], dy[i - 1] + dy[i]];
      const long = Math.hypot(x, y);
      edge(i, x / long, y / long);
    }
  }
  edge(count - 1, dx[count - 2], dy[count - 2]);
  close();
  circles.push({ x: line[count * 3 - 3], y: line[count * 3 - 2], r: line[count * 3 - 1] });
  return { circles, polygons };
}

const n = (value: number) => String(Math.round(value * 100) / 100);

/** The stroke as the `d` of one SVG path, to be filled, not stroked: a see-through color has no darker spots where the line crosses itself. */
export function pathOf(stroke: Stroke): string {
  const { circles, polygons } = outlineOf(stroke);
  let d = '';
  for (const polygon of polygons) {
    d += `M${n(polygon[0])} ${n(polygon[1])}`;
    for (let i = 2; i < polygon.length; i += 2) d += `L${n(polygon[i])} ${n(polygon[i + 1])}`;
    d += 'Z';
  }
  for (const { x, y, r } of circles) d += `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 1 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-2 * r)} 0Z`;
  return d;
}

const DONE = 48;

/** The path of a stroke that is still growing. What is long done is not worked out again, so a long line stays as quick as a short one. */
export function growing(points: readonly number[]): () => string {
  let done = '';
  let from = 0;
  // The curves meet in the middle between two points.
  const middle = (at: number) => [0, 1, 2, 3].map((k) => (points[at - SIZE + k] + points[at + k]) / 2);
  const part = (to: number, end: readonly number[] = []) => pathOf({ points: [...(from ? middle(from) : []), ...points.slice(from, to), ...end] });
  return () => {
    while (points.length - from > 2 * DONE * SIZE) {
      const to = from + DONE * SIZE;
      done += part(to, middle(to));
      from = to;
    }
    return done + part(points.length);
  };
}
