export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Frame extends Point, Size {}

export interface Shape {
  /** Side by side in a list that scrolls sideways. */
  horizontal: boolean;
  /** More than one is a grid, whose cells are all `cell` wide. */
  columns: number;
  gap: number;
  cell: number;
}

/** Where each one is, from the top and from the side where reading starts. */
export function place(sizes: readonly Size[], { horizontal, columns, gap, cell }: Shape): Point[] {
  const all: Point[] = [];
  let main = 0;
  let row = 0;
  for (let index = 0; index < sizes.length; index += 1) {
    const { width, height } = sizes[index];
    if (horizontal) {
      all.push({ x: main, y: 0 });
      main += width + gap;
    } else if (columns === 1) {
      all.push({ x: 0, y: main });
      main += height + gap;
    } else {
      const column = index % columns;
      if (!column && index) {
        main += row + gap;
        row = 0;
      }
      all.push({ x: column * (cell + gap), y: main });
      row = Math.max(row, height);
    }
  }
  return all;
}

/**
 * Where among the others something that is held at `at` belongs: the place whose corner is the nearest. It does not depend
 * on where it was a moment ago, so it never jumps to and fro between two places.
 */
export function nearest(others: readonly Size[], held: Size, at: Point, shape: Shape): number {
  const { horizontal, columns, gap } = shape;
  let best = 0;
  let least = Infinity;
  if (horizontal || columns === 1) {
    const wanted = horizontal ? at.x : at.y;
    let main = 0;
    for (let index = 0; index <= others.length; index += 1) {
      const away = Math.abs(main - wanted);
      // They only get further away from here on.
      if (away >= least) break;
      least = away;
      best = index;
      if (index < others.length) main += (horizontal ? others[index].width : others[index].height) + gap;
    }
    return best;
  }
  // As if it was the last: cells of a grid are where they are, whatever is in them.
  place([...others, held], shape).forEach(({ x, y }, index) => {
    const away = (x - at.x) ** 2 + (y - at.y) ** 2;
    if (away < least) {
      least = away;
      best = index;
    }
  });
  return best;
}

export const inside = ({ x, y }: Point, frame: Frame): boolean => x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height;

/** How fast to scroll near an edge, from -1 to 1: 0 in the middle, more the nearer the edge, and full beyond it. */
export function edge(at: number, from: number, length: number): number {
  const zone = Math.min(90, length / 4);
  if (at < from + zone) return -Math.min(1, (from + zone - at) / zone);
  if (at > from + length - zone) return Math.min(1, (at - (from + length - zone)) / zone);
  return 0;
}

export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = items.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
