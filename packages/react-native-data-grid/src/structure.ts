// Groups, trees and open details: which lines a grid has. No React in here.

/** Rows with the same text in a column. */
export interface GroupNode {
  /** The texts from the outermost group to this one. Stays the same for other rows, so what is open can be stored. */
  id: string;
  columnId: string;
  text: string;
  /** 0 for the outermost. */
  depth: number;
  /** Its rows, as places in `order`: from this one, */
  from: number;
  /** to the one before this. */
  end: number;
}

/** Every row that is found, also those in closed groups, in their order. */
export interface Structure {
  /** Places in `rows`. */
  order: readonly number[];
  /** Each group before the groups in it. */
  groups: readonly GroupNode[];
  /** Of a tree, for each place in `order`: how deep the row is, and where the rows below it end. */
  depths?: readonly number[];
  ends?: readonly number[];
}

export const flatOrder = (order: readonly number[]): Structure => ({ order, groups: [] });

/** Puts rows with the same texts together. Groups come in the order of their first rows, and rows keep theirs. */
export function groupOrder(places: readonly number[], levels: readonly { id: string; textAt: (place: number) => string }[]): Structure {
  const order: number[] = [];
  const groups: GroupNode[] = [];
  const add = (mine: readonly number[], depth: number, path: readonly string[]) => {
    if (depth === levels.length) return void mine.forEach((place) => order.push(place));
    const { id: columnId, textAt } = levels[depth];
    const parts = new Map<string, number[]>();
    for (const place of mine) {
      const text = textAt(place);
      const part = parts.get(text);
      if (part) part.push(place);
      else parts.set(text, [place]);
    }
    parts.forEach((part, text) => {
      const own = [...path, text];
      const group: GroupNode = { id: JSON.stringify(own), columnId, text, depth, from: order.length, end: 0 };
      groups.push(group);
      add(part, depth + 1, own);
      group.end = order.length;
    });
  };
  add(places, 0, []);
  return { order, groups };
}

/**
 * Puts rows below their parents. `parents` has the place of each row's parent, or -1. A parent that is not among `places` is
 * no parent, and rows that are their own ancestors are put at the top, so that no row is lost.
 */
export function treeOrder(places: readonly number[], parents: readonly number[]): Structure {
  const here = new Set(places);
  const kids = new Map<number, number[]>();
  const tops: number[] = [];
  for (const place of places) {
    const parent = parents[place];
    if (parent < 0 || !here.has(parent)) tops.push(place);
    else if (kids.has(parent)) kids.get(parent)!.push(place);
    else kids.set(parent, [place]);
  }
  const order: number[] = [];
  const depths: number[] = [];
  const ends: number[] = [];
  const done = new Set<number>();
  const add = (top: number) => {
    // No recursion: a chain of thousands of rows would be too deep for the phone.
    const stack: { place: number; depth: number; at: number }[] = [];
    const enter = (place: number, depth: number) => {
      done.add(place);
      stack.push({ place, depth, at: order.length });
      order.push(place);
      depths.push(depth);
      ends.push(0);
    };
    const next = new Map<number, number>();
    enter(top, 0);
    while (stack.length) {
      const { place, depth, at } = stack[stack.length - 1];
      const mine = kids.get(place);
      const index = next.get(place) ?? 0;
      if (!mine || index >= mine.length) {
        ends[at] = order.length;
        stack.pop();
        continue;
      }
      next.set(place, index + 1);
      if (!done.has(mine[index])) enter(mine[index], depth + 1);
    }
  };
  tops.forEach(add);
  for (const place of places) if (!done.has(place)) add(place);
  return { order, groups: [], depths, ends };
}

/** `places` with every ancestor, in the order of `rows`. */
export function withParents(places: readonly number[], parents: readonly number[]): number[] {
  const all = new Set(places);
  for (const place of places) for (let up = parents[place]; up >= 0 && !all.has(up); up = parents[up]) all.add(up);
  return all.size === places.length ? places.slice() : [...all].sort((a, b) => a - b);
}

export type LineKind = 'row' | 'group' | 'detail';

/** What is on the screen from top to bottom. A row's index counts rows only, a line also the groups and details between them. */
export interface Lines {
  count: number;
  /** Each line is the row with the same index. */
  plain: boolean;
  /** Rows that are not in a closed group or below a closed row, as places in `order`. */
  shown: readonly number[] | null;
  rows: number;
  kindAt: (line: number) => LineKind;
  /** The index of the row, or for a group its place in `groups`. */
  refAt: (line: number) => number;
  lineOf: (row: number) => number;
  /** The row of a line, or the nearest one below it, or above it at the end. -1 when there are no rows. */
  rowNear: (line: number) => number;
}

export const plainLines = (rows: number): Lines => ({
  count: rows,
  plain: true,
  shown: null,
  rows,
  kindAt: () => 'row',
  refAt: (line) => line,
  lineOf: (row) => row,
  rowNear: (line) => Math.min(line, rows - 1),
});

function found(sorted: readonly number[], value: number): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Rows that all have their line, and a few open details: nothing is counted for the others, there may be a million. */
export function detailLines(rows: number, open: readonly number[]): Lines {
  if (!open.length) return plainLines(rows);
  const details = open.slice().sort((a, b) => a - b).map((row, index) => row + index + 1);
  const isDetail = (line: number) => details[found(details, line)] === line;
  const refAt = (line: number) => line - found(details, line) - (isDetail(line) ? 1 : 0);
  return {
    count: rows + details.length,
    plain: false,
    shown: null,
    rows,
    kindAt: (line) => (isDetail(line) ? 'detail' : 'row'),
    refAt,
    lineOf: (row) => {
      // Details before it: those whose row comes earlier.
      let low = 0;
      let high = details.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (details[middle] - middle - 1 < row) low = middle + 1;
        else high = middle;
      }
      return row + low;
    },
    rowNear: (line) => Math.min(rows - 1, isDetail(line) ? Math.min(rows - 1, refAt(line) + 1) : refAt(line)),
  };
}

/** The lines of groups and trees. The functions get places in `order`. */
export function linesOf({ order, groups, ends }: Structure, groupOpen: (group: GroupNode) => boolean, rowOpen: (at: number) => boolean, detail: (at: number) => boolean): Lines {
  const shown: number[] = [];
  const kinds: LineKind[] = [];
  const refs: number[] = [];
  const places: number[] = [];
  let next = 0;
  let at = 0;
  while (at < order.length) {
    let closed = -1;
    while (next < groups.length && groups[next].from === at) {
      const group = groups[next];
      kinds.push('group');
      refs.push(next++);
      if (groupOpen(group)) continue;
      closed = group.end;
      while (next < groups.length && groups[next].from < closed) next++;
      break;
    }
    if (closed >= 0) {
      at = closed;
      continue;
    }
    const row = shown.length;
    places.push(kinds.length);
    kinds.push('row');
    refs.push(row);
    shown.push(at);
    if (detail(at)) {
      kinds.push('detail');
      refs.push(row);
    }
    at = ends && ends[at] > at + 1 && !rowOpen(at) ? ends[at] : at + 1;
  }
  return {
    count: kinds.length,
    plain: false,
    shown,
    rows: shown.length,
    kindAt: (line) => kinds[line],
    refAt: (line) => refs[line],
    lineOf: (row) => places[row] ?? kinds.length,
    rowNear: (line) => Math.min(shown.length - 1, found(places, line)),
  };
}
