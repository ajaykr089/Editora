export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Space a target must leave before a line goes straight to it. */
const GAP = 16;
/** How far a line that goes around a card keeps clear of it. */
const DETOUR = 32;

/**
 * The corners of a line from one card to another, every segment horizontal or vertical.
 * It leaves the middle of a source edge and stops 1px short of the middle of a target edge, so the arrow head
 * (drawn past the end of the path) touches the card without covering its border.
 *
 * - target below: down from the bottom edge to the top edge (with one elbow if the columns differ);
 * - target to the right: across from the right edge to the left edge;
 * - target above (a loop back): up from the top edge to the target's middle, then across into its facing side;
 * - target to the left: across from the left edge to the right edge;
 * - overlapping: out of the right edge, around, and into the target's right edge.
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
  return [
    { x: sRight, y: sCy },
    { x, y: sCy },
    { x, y: tCy },
    { x: tRight + 1, y: tCy },
  ];
}

/**
 * The corners of an error line: it always leaves the middle of the source's right edge, where its red port is.
 *
 * - target to the right: across, as any line;
 * - target below: out to the right, down beside the cards, and into the target's top edge from just above it;
 * - otherwise: out to the right, past both cards, and into the target's right edge.
 */
export function routeErrorEdge(s: Rect, t: Rect): Point[] {
  const sRight = s.x + s.width;
  const sCy = s.y + s.height / 2;
  const tCx = t.x + t.width / 2;
  const tCy = t.y + t.height / 2;
  const tRight = t.x + t.width;
  const start = { x: sRight, y: sCy };
  const below = t.y >= s.y + s.height + GAP;
  if (t.x >= sRight + GAP) {
    // To the right and level: the ordinary line already leaves the right edge. Below as well: across, then down.
    return below ? [start, { x: tCx, y: sCy }, { x: tCx, y: t.y - 1 }] : routeEdge(s, t);
  }
  const out = sRight + GAP + 8;
  if (below) {
    const above = t.y - GAP;
    return [start, { x: out, y: sCy }, { x: out, y: above }, { x: tCx, y: above }, { x: tCx, y: t.y - 1 }];
  }
  const x = Math.max(out, tRight + DETOUR);
  return [start, { x, y: sCy }, { x, y: tCy }, { x: tRight + 1, y: tCy }];
}

/** SVG path data for a route, its last segment cut short by `inset` so the arrow head ends on the last point. */
export function routePath(points: Point[], inset = 4, split = false): string {
  if (points.length < 2) return '';
  const pts = points.map((p) => ({ ...p }));
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  const len = Math.hypot(last.x - prev.x, last.y - prev.y);
  if (len > inset && inset > 0) {
    last.x -= ((last.x - prev.x) / len) * inset;
    last.y -= ((last.y - prev.y) / len) * inset;
  }
  if (split && pts.length > 2) {
    // One subpath per segment, so a dash pattern restarts at every bend and
    // each corner reads as a solid dash. The first segment runs back from
    // its bend toward the source for the same reason.
    const parts: string[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = i === 0 ? [pts[1], pts[0]] : [pts[i], pts[i + 1]];
      parts.push(`M ${round(a.x)} ${round(a.y)} L ${round(b.x)} ${round(b.y)}`);
    }
    return parts.join(' ');
  }
  return pts.map((p, i) => `${i ? 'L' : 'M'} ${round(p.x)} ${round(p.y)}`).join(' ');
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface Segment {
  a: Point;
  b: Point;
  horizontal: boolean;
  length: number;
}

/** The route's longest segment: where its label and its insert button go. */
export function longestSegment(points: Point[], horizontalOnly = false): Segment {
  let best: Segment = { a: points[0], b: points[1] ?? points[0], horizontal: true, length: -1 };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const horizontal = Math.abs(b.y - a.y) < Math.abs(b.x - a.x);
    if (horizontalOnly && !horizontal) continue;
    if (length > best.length) best = { a, b, horizontal, length };
  }
  return best;
}

export function segmentMiddle(seg: Segment): Point {
  return { x: (seg.a.x + seg.b.x) / 2, y: (seg.a.y + seg.b.y) / 2 };
}

/**
 * Where a line's label sits: centred 12px above a horizontal segment (its top at y − 28 for a 16px line), or 12px to
 * the right of a vertical one, its middle on the segment's middle.
 */
export function labelPlacement(points: Point[], preferHorizontal = false): { x: number; y: number; align: 'center' | 'start' } {
  // An error line runs down beside the cards, often at the canvas edge: its label reads better on a level stretch.
  const level = preferHorizontal ? longestSegment(points, true) : null;
  const seg = level && level.length >= 72 ? level : longestSegment(points);
  const mid = segmentMiddle(seg);
  if (seg.horizontal) return { x: Math.round(mid.x), y: Math.round(mid.y - 28), align: 'center' };
  return { x: Math.round(mid.x + 12), y: Math.round(mid.y - 8), align: 'start' };
}

export function unionRect(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const r of rects) {
    x1 = Math.min(x1, r.x);
    y1 = Math.min(y1, r.y);
    x2 = Math.max(x2, r.x + r.width);
    y2 = Math.max(y2, r.y + r.height);
  }
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export interface LayoutItem {
  id: string;
  width: number;
  height: number;
}

/**
 * A tidy top-down layout: each step one row below its latest parent, the first child under its parent and the others
 * in columns to the right. Lines that go back up (loops) are left out when ranking, so a loop never stretches the flow.
 */
export function tidyLayout(
  items: LayoutItem[],
  edges: Array<{ from: string; to: string }>,
  options: { originX?: number; originY?: number; gapX?: number; gapY?: number } = {},
): Record<string, Point> {
  const originX = options.originX ?? 148;
  const originY = options.originY ?? 48;
  const gapX = options.gapX ?? 88;
  const gapY = options.gapY ?? 48;
  const ids = items.map((i) => i.id);
  const byId = new Map(items.map((i) => [i.id, i]));
  const out = new Map<string, string[]>(ids.map((id) => [id, []]));
  const indegree = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const e of edges) {
    if (!byId.has(e.from) || !byId.has(e.to) || e.from === e.to) continue;
    out.get(e.from)!.push(e.to);
    indegree.set(e.to, (indegree.get(e.to) ?? 0) + 1);
  }

  // Forward edges only: a depth-first walk from the roots marks the edges that close a loop.
  const back = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const next of out.get(id)!) {
      const s = state.get(next);
      if (s === 1) back.add(`${id}>${next}`);
      else if (!s) visit(next);
    }
    state.set(id, 2);
  };
  const roots = ids.filter((id) => indegree.get(id) === 0);
  for (const id of roots.length ? roots : ids.slice(0, 1)) if (!state.has(id)) visit(id);
  for (const id of ids) if (!state.has(id)) visit(id);

  const forward = (id: string) => out.get(id)!.filter((n) => !back.has(`${id}>${n}`));
  const rank = new Map<string, number>();
  const order: string[] = [];
  const seen = new Set<string>();
  const topo = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const n of forward(id)) topo(n);
    order.unshift(id);
  };
  for (const id of ids) topo(id);
  for (const id of order) if (!rank.has(id)) rank.set(id, 0);
  for (const id of order) for (const n of forward(id)) rank.set(n, Math.max(rank.get(n) ?? 0, rank.get(id)! + 1));

  const column = new Map<string, number>();
  const taken = new Map<number, Set<number>>();
  const claim = (r: number, c: number): number => {
    const row = taken.get(r) ?? new Set<number>();
    taken.set(r, row);
    while (row.has(c)) c++;
    row.add(c);
    return c;
  };
  const byRank = [...order].sort((a, b) => rank.get(a)! - rank.get(b)!);
  const preferred = new Map<string, number>();
  for (const id of byRank) {
    const c = claim(rank.get(id)!, preferred.get(id) ?? 0);
    column.set(id, c);
    forward(id).forEach((child, i) => {
      if (!preferred.has(child)) preferred.set(child, c + i);
    });
  }

  const rowHeight = new Map<number, number>();
  for (const id of ids) {
    const r = rank.get(id)!;
    rowHeight.set(r, Math.max(rowHeight.get(r) ?? 0, byId.get(id)!.height));
  }
  const colWidth = Math.max(...items.map((i) => i.width), 0);
  const rowTop = new Map<number, number>();
  let y = originY;
  for (let r = 0; r <= Math.max(-1, ...rank.values()); r++) {
    rowTop.set(r, y);
    y += (rowHeight.get(r) ?? 0) + gapY;
  }
  const result: Record<string, Point> = {};
  for (const id of ids) {
    result[id] = { x: originX + column.get(id)! * (colWidth + gapX), y: rowTop.get(rank.get(id)!)! };
  }
  return result;
}
