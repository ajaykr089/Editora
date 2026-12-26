// SVG paths. Points are [x, y] in the pixels of the plot.
export type Point = readonly [number, number];
const n = (value: number) => String(Math.round(value * 100) / 100);
const at = ([x, y]: Point) => `${n(x)} ${n(y)}`;

export type Curve = 'linear' | 'smooth' | 'step';

/** Slopes for a smooth line that never leaves the range of its two neighbors (Fritsch and Carlson). */
function slopes(points: readonly Point[]): number[] {
  const steep = points.slice(1).map(([x, y], index) => (x === points[index][0] ? 0 : (y - points[index][1]) / (x - points[index][0])));
  return points.map((_point, index) => {
    if (index === 0) return steep[0] ?? 0;
    if (index === points.length - 1) return steep[index - 1];
    const [before, after] = [steep[index - 1], steep[index]];
    if (before * after <= 0) return 0;
    const [left, right] = [Math.abs(points[index][0] - points[index - 1][0]), Math.abs(points[index + 1][0] - points[index][0])];
    return (3 * (left + right)) / ((2 * right + left) / before + (right + 2 * left) / after);
  });
}

/** The part after the first point. `curve: 'step'` keeps a value until the next point. */
function follow(points: readonly Point[], curve: Curve): string {
  if (curve === 'step') return points.slice(1).map(([x, y]) => `H${n(x)}V${n(y)}`).join('');
  if (curve === 'linear' || points.length < 3) return points.slice(1).map((point) => `L${at(point)}`).join('');
  const steep = slopes(points);
  return points
    .slice(1)
    .map((point, index) => {
      const from = points[index];
      const third = (point[0] - from[0]) / 3;
      return `C${at([from[0] + third, from[1] + steep[index] * third])} ${at([point[0] - third, point[1] - steep[index + 1] * third])} ${at(point)}`;
    })
    .join('');
}

export function linePath(points: readonly Point[], curve: Curve): string {
  if (!points.length) return '';
  // A line to itself is drawn as a dot by round line ends.
  if (points.length === 1) return `M${at(points[0])}L${at(points[0])}`;
  return `M${at(points[0])}${follow(points, curve)}`;
}

/** The space between a line and the one below it. Both have the same number of points. */
export function areaPath(top: readonly Point[], bottom: readonly Point[], curve: Curve): string {
  if (top.length < 2) return '';
  const back = [...bottom].reverse();
  // Backwards, a step goes up or down first and then along.
  const under = curve === 'step' ? back.slice(1).map(([x, y]) => `V${n(y)}H${n(x)}`).join('') : follow(back, curve);
  return `M${at(top[0])}${follow(top, curve)}L${at(back[0])}${under}Z`;
}

/** A bar. `round` is the side with round corners: the end of the bar, not where it starts. */
export function barPath(x: number, y: number, width: number, height: number, round: 'top' | 'bottom' | 'left' | 'right' | null): string {
  const along = round === 'left' || round === 'right' ? width : height;
  const r = round ? Math.min(4, (round === 'left' || round === 'right' ? height : width) / 2, along) : 0;
  const corner = (side1: string, side2: string) => (round === side1 || round === side2 ? r : 0);
  const [a, b, c, d] = [corner('top', 'left'), corner('top', 'right'), corner('bottom', 'right'), corner('bottom', 'left')];
  const arc = (size: number, dx: number, dy: number) => (size ? `a${n(size)} ${n(size)} 0 0 1 ${n(dx)} ${n(dy)}` : '');
  return `M${n(x + a)} ${n(y)}H${n(x + width - b)}${arc(b, b, b)}V${n(y + height - c)}${arc(c, -c, c)}H${n(x + d)}${arc(d, -d, -d)}V${n(y + a)}${arc(a, a, -a)}Z`;
}

export const turned = (center: number, radius: number, angle: number): Point => [center + Math.sin(angle) * radius, center - Math.cos(angle) * radius];

/** A part of a circle, from one angle to another, in either direction. */
export function arcPath(center: number, radius: number, start: number, end: number): string {
  const sweep = end - start;
  const half = turned(center, radius, start + sweep / 2);
  const side = sweep > 0 ? 1 : 0;
  // In two halves: one arc cannot be a full circle.
  return `M${at(turned(center, radius, start))}A${n(radius)} ${n(radius)} 0 0 ${side} ${at(half)}A${n(radius)} ${n(radius)} 0 0 ${side} ${at(turned(center, radius, end))}`;
}

/** A part of a pie, or of a ring when `inner` is above 0. Angles go clockwise from the top. */
export function slicePath(center: number, inner: number, outer: number, start: number, sweep: number): string {
  if (sweep <= 0) return '';
  if (sweep >= Math.PI * 2 - 1e-4) {
    // A full circle cannot be one arc: it would end where it starts.
    const ring = (radius: number, turn: 0 | 1) => {
      const [top, bottom] = [turned(center, radius, 0), turned(center, radius, Math.PI)];
      return `M${at(top)}A${n(radius)} ${n(radius)} 0 1 ${turn} ${at(bottom)}A${n(radius)} ${n(radius)} 0 1 ${turn} ${at(top)}Z`;
    };
    return ring(outer, 1) + (inner > 0 ? ring(inner, 0) : '');
  }
  const large = sweep > Math.PI ? 1 : 0;
  const end = start + sweep;
  const edge = `M${at(turned(center, outer, start))}A${n(outer)} ${n(outer)} 0 ${large} 1 ${at(turned(center, outer, end))}`;
  if (inner <= 0) return `${edge}L${n(center)} ${n(center)}Z`;
  return `${edge}L${at(turned(center, inner, end))}A${n(inner)} ${n(inner)} 0 ${large} 0 ${at(turned(center, inner, start))}Z`;
}

/** The corners of a radar chart. */
export const radarPoint = (center: number, radius: number, index: number, count: number) => turned(center, radius, (index / count) * Math.PI * 2);
export const polygonPath = (points: readonly Point[]) => (points.length ? `M${points.map(at).join('L')}Z` : '');

/** Drops points that no one can see: of all in one pixel column, the first, lowest, highest and last stay. */
export function thinOut(points: readonly Point[], width: number): readonly Point[] {
  if (points.length <= width * 4) return points;
  const kept: Point[] = [];
  let start = 0;
  while (start < points.length) {
    const column = Math.floor(points[start][0]);
    let end = start;
    let low = start;
    let high = start;
    while (end + 1 < points.length && Math.floor(points[end + 1][0]) === column) {
      end += 1;
      if (points[end][1] < points[low][1]) low = end;
      if (points[end][1] > points[high][1]) high = end;
    }
    for (const index of [...new Set([start, low, high, end])].sort((a, b) => a - b)) kept.push(points[index]);
    start = end + 1;
  }
  return kept;
}
