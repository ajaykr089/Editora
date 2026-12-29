export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Rect extends Point, Size {}
/** Where the canvas is: a point `p` of it is drawn at `p * zoom + (x, y)`. */
export interface Viewport extends Point {
  zoom: number;
}

export const CARD: Size = { width: 224, height: 64 };
const GAP = 16;
const DETOUR = 32;

/**
 * The corners of a line between two cards, each part level or upright. The rules are those of `routeEdge` in
 * `@editora/workflow`, and a test compares the two: a workflow has to look the same on both.
 */
export function routeEdge(s: Rect, t: Rect): Point[] {
  const sCx = s.x + s.width / 2;
  const sCy = s.y + s.height / 2;
  const tCx = t.x + t.width / 2;
  const tCy = t.y + t.height / 2;
  const sRight = s.x + s.width;
  const sBottom = s.y + s.height;
  const tRight = t.x + t.width;
  const tBottom = t.y + t.height;
  if (t.y >= sBottom + GAP) {
    const start = { x: sCx, y: sBottom };
    const end = { x: tCx, y: t.y - 1 };
    if (Math.abs(sCx - tCx) < 0.5) return [start, { x: sCx, y: end.y }];
    const midY = Math.round(sBottom + (t.y - sBottom) / 2);
    return [start, { x: sCx, y: midY }, { x: tCx, y: midY }, end];
  }
  if (t.x >= sRight + GAP) {
    const start = { x: sRight, y: sCy };
    const end = { x: t.x - 1, y: tCy };
    if (Math.abs(sCy - tCy) < 0.5) return [start, { x: end.x, y: sCy }];
    const midX = Math.round(sRight + (t.x - sRight) / 2);
    return [start, { x: midX, y: sCy }, { x: midX, y: tCy }, end];
  }
  if (tBottom <= s.y - GAP) {
    const start = { x: sCx, y: s.y };
    if (tRight <= sCx - GAP) return [start, { x: sCx, y: tCy }, { x: tRight + 1, y: tCy }];
    if (t.x >= sCx + GAP) return [start, { x: sCx, y: tCy }, { x: t.x - 1, y: tCy }];
  } else if (tRight <= s.x - GAP) {
    const start = { x: s.x, y: sCy };
    const end = { x: tRight + 1, y: tCy };
    if (Math.abs(sCy - tCy) < 0.5) return [start, { x: end.x, y: sCy }];
    const midX = Math.round(tRight + (s.x - tRight) / 2);
    return [start, { x: midX, y: sCy }, { x: midX, y: tCy }, end];
  }
  const x = Math.max(sRight, tRight) + DETOUR;
  return [{ x: sRight, y: sCy }, { x, y: sCy }, { x, y: tCy }, { x: tRight + 1, y: tCy }];
}

/** An error line always leaves the middle of the right side. As `routeErrorEdge` of `@editora/workflow`. */
export function routeErrorEdge(s: Rect, t: Rect): Point[] {
  const sRight = s.x + s.width;
  const sCy = s.y + s.height / 2;
  const tCx = t.x + t.width / 2;
  const tCy = t.y + t.height / 2;
  const tRight = t.x + t.width;
  const start = { x: sRight, y: sCy };
  const below = t.y >= s.y + s.height + GAP;
  if (t.x >= sRight + GAP) return below ? [start, { x: tCx, y: sCy }, { x: tCx, y: t.y - 1 }] : routeEdge(s, t);
  const out = sRight + GAP + 8;
  if (below) {
    const above = t.y - GAP;
    return [start, { x: out, y: sCy }, { x: out, y: above }, { x: tCx, y: above }, { x: tCx, y: t.y - 1 }];
  }
  const x = Math.max(out, tRight + DETOUR);
  return [start, { x, y: sCy }, { x, y: tCy }, { x: tRight + 1, y: tCy }];
}

/** The longest part of a line, of the level ones only if so wished. */
function longest(route: readonly Point[], isLevelOnly = false) {
  let best = { a: route[0], b: route[1] ?? route[0], isLevel: true, length: -1 };
  route.slice(1).forEach((b, index) => {
    const a = route[index];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const isLevel = Math.abs(b.y - a.y) < Math.abs(b.x - a.x);
    if ((isLevel || !isLevelOnly) && length > best.length) best = { a, b, isLevel, length };
  });
  return best;
}
/** Where a step is added to a line. */
export function middle(route: readonly Point[]): Point {
  const { a, b } = longest(route);
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
/** Where the text of a line is: above its longest part when that is level, or to the right of it. As `labelPlacement` of `@editora/workflow`. */
export function labelPlacement(route: readonly Point[], preferLevel = false): Point & { align: 'center' | 'start' } {
  const level = preferLevel ? longest(route, true) : null;
  const { a, b, isLevel } = level && level.length >= 72 ? level : longest(route);
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  return isLevel ? { x: Math.round(x), y: Math.round(y - 28), align: 'center' } : { x: Math.round(x + 12), y: Math.round(y - 8), align: 'start' };
}
/** Beside the middle of a round line, on the side it bends away from. */
export const labelOf = (route: readonly Point[]): Point & { align: 'center' | 'start' } => {
  const half = route.length >> 1;
  const [a, b, { x, y }] = [route[half - 1], route[half + 1], route[half]];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  if (Math.abs(dy) < 0.05 * Math.abs(dx)) return { x, y: y - 28, align: 'center' };
  if (Math.abs(dy) > 4 * Math.abs(dx)) return { x: x + 12, y: y - 8, align: 'start' };
  return { x: x + 10, y: dx * dy > 0 ? y - 24 : y + 6, align: 'start' };
};
/** How far a point is from a line. */
export function fromRoute({ x, y }: Point, route: readonly Point[]): number {
  let near = Infinity;
  for (let at = 1; at < route.length; at += 1) {
    const [a, b] = [route[at - 1], route[at]];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const part = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    near = Math.min(near, Math.hypot(x - a.x - part * dx, y - a.y - part * dy));
  }
  return near;
}

/** A line without corners: it leaves and arrives in the directions of `from` to `out` and `into` to `to`. */
export interface Curve {
  from: Point;
  out: Point;
  into: Point;
  to: Point;
}
/** The same way as a line with corners, but round. */
export function curveOf(route: readonly Point[]): Curve {
  const [from, to] = [route[0], route[route.length - 1]];
  const way = (a: Point, b: Point): Point => {
    const far = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / far, y: (b.y - a.y) / far };
  };
  const [leaves, arrives] = [way(from, route[1]), way(route[route.length - 2], to)];
  const turn = leaves.x * arrives.x + leaves.y * arrives.y;
  /** How far the line goes that way, seen from one of its ends. */
  const reach = (end: Point, { x, y }: Point) => Math.max(...route.map((point) => (point.x - end.x) * x + (point.y - end.y) * y));
  // Around something, a curve has to pull further than it gets. At a right angle, a short one would look broken.
  const pull = (far: number) => (turn < -0.5 ? (far * 4) / 3 : turn < 0.5 ? Math.max(40, far * 0.55) : far * 0.55);
  const [a, b] = [pull(reach(from, leaves)), pull(reach(to, { x: -arrives.x, y: -arrives.y }))];
  return { from, out: { x: from.x + leaves.x * a, y: from.y + leaves.y * a }, into: { x: to.x - arrives.x * b, y: to.y - arrives.y * b }, to };
}
/** Points on a curve, `count` parts apart. */
export function along({ from, out, into, to }: Curve, count = 16): Point[] {
  return Array.from({ length: count + 1 }, (_, index) => {
    const t = index / count;
    const [a, b, c, d] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3];
    return { x: a * from.x + b * out.x + c * into.x + d * to.x, y: a * from.y + b * out.y + c * into.y + d * to.y };
  });
}
const cut = (value: number) => Math.round(value * 100) / 100;
/** For the `d` of an SVG path. */
export const pathOf = ({ from, out, into, to }: Curve): string => `M${cut(from.x)} ${cut(from.y)}C${[out, into, to].map(({ x, y }) => `${cut(x)} ${cut(y)}`).join(' ')}`;

/** Cuts a strip into dashes: never more than `most`, however long it is. */
export function dashes(strip: Rect, least = 10, most = 40): Rect[] {
  const isLevel = strip.width > strip.height;
  const length = isLevel ? strip.width : strip.height;
  const period = Math.max(least, length / most);
  return Array.from({ length: Math.ceil(length / period) }, (_, index) => {
    const from = index * period;
    const long = Math.min(period * 0.6, length - from);
    return isLevel ? { ...strip, x: strip.x + from, width: long } : { ...strip, y: strip.y + from, height: long };
  });
}

/**
 * Steps in rows, each below the last one that leads to it; the first below its parent and the others to the right. As
 * `tidyLayout` of `@editora/workflow`, but without calling itself: a phone allows no chain of a thousand calls.
 */
export function tidyLayout(items: readonly (Size & { id: string })[], lines: readonly { from: string; to: string }[], { x: left, y: top }: Point, gapX = 88, gapY = 48): Map<string, Point> {
  const ids = items.map(({ id }) => id);
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  const hasParent = new Set<string>();
  for (const { from, to } of lines) {
    if (!out.has(from) || !out.has(to) || from === to) continue;
    out.get(from)!.push(to);
    hasParent.add(to);
  }
  /** Goes down from each step in turn, and tells when it is done with one. */
  const walk = (starts: readonly string[], next: (id: string) => readonly string[], again: (from: string, to: string) => void, done: (id: string) => void) => {
    const open = new Set<string>();
    const seen = new Set<string>();
    for (const start of starts) {
      if (seen.has(start)) continue;
      const path = [{ id: start, next: next(start), at: 0 }];
      seen.add(start);
      open.add(start);
      while (path.length) {
        const now = path[path.length - 1];
        if (now.at < now.next.length) {
          const to = now.next[now.at];
          now.at += 1;
          if (open.has(to)) again(now.id, to);
          if (seen.has(to)) continue;
          seen.add(to);
          open.add(to);
          path.push({ id: to, next: next(to), at: 0 });
        } else {
          open.delete(now.id);
          done(now.id);
          path.pop();
        }
      }
    }
  };
  // Lines that lead back up do not count.
  const back = new Set<string>();
  const roots = ids.filter((id) => !hasParent.has(id));
  walk([...(roots.length ? roots : ids.slice(0, 1)), ...ids], (id) => out.get(id)!, (from, to) => back.add(JSON.stringify([from, to])), () => {});
  const forward = new Map(ids.map((id) => [id, out.get(id)!.filter((to) => !back.has(JSON.stringify([id, to])))]));
  const order: string[] = [];
  walk(ids, (id) => forward.get(id)!, () => {}, (id) => order.push(id));
  order.reverse();
  const row = new Map(order.map((id) => [id, 0]));
  let rows = 0;
  for (const id of order) for (const to of forward.get(id)!) row.set(to, Math.max(row.get(to)!, row.get(id)! + 1));
  row.forEach((at) => (rows = Math.max(rows, at + 1)));

  const column = new Map<string, number>();
  const taken = Array.from({ length: rows }, () => new Set<number>());
  const wish = new Map<string, number>();
  for (const id of [...order].sort((a, b) => row.get(a)! - row.get(b)!)) {
    const own = taken[row.get(id)!];
    let at = wish.get(id) ?? 0;
    while (own.has(at)) at += 1;
    own.add(at);
    column.set(id, at);
    forward.get(id)!.forEach((to, index) => wish.has(to) || wish.set(to, at + index));
  }
  const heights = new Array<number>(rows).fill(0);
  let wide = 0;
  for (const { id, width, height } of items) {
    heights[row.get(id)!] = Math.max(heights[row.get(id)!], height);
    wide = Math.max(wide, width);
  }
  const tops: number[] = [];
  heights.reduce((y, height, at) => ((tops[at] = y), y + height + gapY), top);
  return new Map(ids.map((id) => [id, { x: left + column.get(id)! * (wide + gapX), y: tops[row.get(id)!] }]));
}

/** The rectangles a line is made of. They overlap at the corners, so there is no gap in them. */
export function strips(route: readonly Point[], thickness: number): Rect[] {
  const half = thickness / 2;
  return route.slice(1).map((to, index) => {
    const from = route[index];
    return {
      x: Math.min(from.x, to.x) - half,
      y: Math.min(from.y, to.y) - half,
      width: Math.abs(to.x - from.x) + thickness,
      height: Math.abs(to.y - from.y) + thickness,
    };
  });
}

/** A line that ends inside the tip of its arrow (8 long), which is narrower than the line at its very end. */
export function untilTip(route: readonly Point[]): Point[] {
  const end = route[route.length - 1];
  const before = route[route.length - 2];
  const long = Math.hypot(end.x - before.x, end.y - before.y);
  const less = long ? Math.min(5, long / 2) / long : 0;
  return [...route.slice(0, -1), { x: end.x - (end.x - before.x) * less, y: end.y - (end.y - before.y) * less }];
}

export function bounds(points: readonly Point[]): Rect {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return points.length ? { x: left, y: top, width: right - left, height: bottom - top } : { x: 0, y: 0, width: 0, height: 0 };
}
export const union = (rects: readonly Rect[]): Rect => bounds(rects.flatMap(({ x, y, width, height }) => [{ x, y }, { x: x + width, y: y + height }]));
export const grow = ({ x, y, width, height }: Rect, by: number): Rect => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by });
export const overlap = (a: Rect, b: Rect): boolean => a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
export const holds = (a: Rect, b: Rect): boolean => a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height;
/** How far a point is from a rectangle; 0 inside it. */
export const away = ({ x, y }: Point, r: Rect): number => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.width), Math.max(r.y - y, 0, y - r.y - r.height));

export const toCanvas = ({ x, y }: Point, view: Viewport): Point => ({ x: (x - view.x) / view.zoom, y: (y - view.y) / view.zoom });
export const seen = (view: Viewport, { width, height }: Size): Rect => ({ ...toCanvas({ x: 0, y: 0 }, view), width: width / view.zoom, height: height / view.zoom });

/** The view in which the point that was under `from` is under `to`, at another zoom. */
export function zoomAround(view: Viewport, zoom: number, from: Point, to: Point = from): Viewport {
  const point = toCanvas(from, view);
  return { zoom, x: to.x - point.x * zoom, y: to.y - point.y * zoom };
}

/** Never so far that nothing is left on the screen. */
export function keepNear(view: Viewport, content: Rect, { width, height }: Size): Viewport {
  const { zoom } = view;
  const at = (now: number, from: number, length: number, room: number) => {
    const rest = Math.min(96, room / 3);
    return Math.min(room - rest - from * zoom, Math.max(rest - (from + length) * zoom, now));
  };
  return { zoom, x: at(view.x, content.x, content.width, width), y: at(view.y, content.y, content.height, height) };
}

/** All of `content` in the middle of the screen. */
export function fitted(content: Rect, { width, height }: Size, least: number, most: number, space = 24): Viewport {
  const zoom = Math.max(least, Math.min(most, (width - 2 * space) / Math.max(1, content.width), (height - 2 * space) / Math.max(1, content.height)));
  return { zoom, x: width / 2 - (content.x + content.width / 2) * zoom, y: height / 2 - (content.y + content.height / 2) * zoom };
}

/** How fast to scroll near an edge, from -1 to 1: 0 in the middle, more the nearer the edge, and full beyond it. */
export function edgePull(at: number, length: number): number {
  const zone = Math.min(64, length / 5);
  if (at < zone) return -Math.min(1, (zone - at) / zone);
  if (at > length - zone) return Math.min(1, (at - (length - zone)) / zone);
  return 0;
}
