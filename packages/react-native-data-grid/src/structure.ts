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
  /** The place in `order` of a row, or on the server. `null`: the same as its index. */
  placeOf: ((row: number) => number) | null;
  rows: number;
  kindAt: (line: number) => LineKind;
  /** The index of the row, or for a group its place in `groups`. */
  refAt: (line: number) => number;
  lineOf: (row: number) => number;
  /** The row of a line, or the nearest one below it, or above it at the end. -1 when there are no rows. */
  rowNear: (line: number) => number;
  /** Where the lines of groups are. */
  titles?: Titles;
  /** Of a tree from a server: which open row it is below, as a place in the list of these, or -1. */
  branchOf?: (row: number) => number;
}

export interface Titles {
  /** The groups a line is in, from the outermost. A title is in its own group. */
  at: (line: number) => number[];
  /** The line of a group that can be seen, */
  line: (group: number) => number;
  /** and the one after its last. */
  end: (group: number) => number;
}

export const plainLines = (rows: number): Lines => ({
  count: rows,
  plain: true,
  placeOf: null,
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
    placeOf: null,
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

/** Lines that follow each other: rows, or one title or detail. Few of them stand for a million rows. */
interface Run {
  line: number;
  kind: LineKind;
  /** Index of the first row, the group, or the row of the detail. */
  ref: number;
  /** Place of the first row. */
  place: number;
  /** The group or the open row it is in, or -1. */
  owner: number;
  size: number;
}

/** The last one that begins at `value` or before it. */
function lastAt(runs: readonly Run[], by: 'line' | 'ref', value: number): Run | undefined {
  let low = 0;
  let high = runs.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (runs[middle][by] <= value) low = middle + 1;
    else high = middle;
  }
  return runs[low - 1];
}

class Runs {
  readonly all: Run[] = [];
  count = 0;
  rows = 0;
  single(kind: 'group' | 'detail', ref: number, owner: number) {
    this.all.push({ line: this.count++, kind, ref, place: -1, owner, size: 1 });
  }
  /** Rows from one place to another. */
  add(from: number, end: number, owner: number) {
    if (end <= from) return;
    this.all.push({ line: this.count, kind: 'row', ref: this.rows, place: from, owner, size: end - from });
    this.count += end - from;
    this.rows += end - from;
  }
  lines(): Lines {
    const { all, count, rows } = this;
    const own = all.filter(({ kind }) => kind === 'row');
    // Asked for one line after the other: the last run is mostly the right one.
    let last: Run | undefined;
    let until = 0;
    const runAt = (line: number) => {
      if (last && line >= last.line && line < until) return last;
      last = lastAt(all, 'line', line)!;
      until = last.line + last.size;
      return last;
    };
    const refAt = (line: number) => { const run = runAt(line); return run.kind === 'row' ? run.ref + line - run.line : run.ref; };
    return {
      count, rows, plain: false,
      placeOf: (row) => { const run = lastAt(own, 'ref', row)!; return run.place + row - run.ref; },
      kindAt: (line) => runAt(line).kind,
      refAt,
      lineOf: (row) => { const run = row < rows ? lastAt(own, 'ref', row) : undefined; return run ? run.line + row - run.ref : count; },
      rowNear: (line) => {
        if (line >= count) return rows - 1;
        if (runAt(line).kind === 'row') return refAt(line);
        const before = lastAt(own, 'line', line);
        return Math.min(rows - 1, before ? before.ref + before.size : 0);
      },
      branchOf: (row) => lastAt(own, 'ref', row)?.owner ?? -1,
    };
  }
}

/** The lines of groups. `details` has the places of rows whose detail is open, in order. */
export function groupLines(groups: readonly GroupNode[], total: number, isOpen: (group: GroupNode) => boolean, details: readonly number[] = []): Lines {
  const runs = new Runs();
  const up: number[] = [];
  const lineOf: number[] = [];
  const endOf: number[] = [];
  const inside: number[] = [];
  const leave = (depth: number) => { while (inside.length && groups[inside[inside.length - 1]].depth >= depth) endOf[inside.pop()!] = runs.count; };
  let next = 0;
  let detail = 0;
  let at = 0;
  while (at < total || next < groups.length) {
    if (next < groups.length && groups[next].from <= at) {
      const index = next++;
      const group = groups[index];
      leave(group.depth);
      up[index] = inside.length ? inside[inside.length - 1] : -1;
      lineOf[index] = runs.count;
      runs.single('group', index, index);
      if (isOpen(group)) {
        inside.push(index);
        continue;
      }
      endOf[index] = runs.count;
      while (next < groups.length && groups[next].depth > group.depth) next++;
      at = group.end;
      while (detail < details.length && details[detail] < at) detail++;
      continue;
    }
    const end = next < groups.length ? groups[next].from : total;
    const owner = inside.length ? inside[inside.length - 1] : -1;
    while (detail < details.length && details[detail] < end) {
      const place = details[detail++];
      runs.add(at, place + 1, owner);
      runs.single('detail', runs.rows - 1, owner);
      at = place + 1;
    }
    runs.add(at, end, owner);
    at = end;
  }
  leave(0);
  return {
    ...runs.lines(),
    branchOf: undefined,
    titles: {
      at: (line) => {
        const path: number[] = [];
        for (let group = lastAt(runs.all, 'line', line)?.owner ?? -1; group >= 0; group = up[group]) path.unshift(group);
        return path;
      },
      line: (group) => lineOf[group],
      end: (group) => endOf[group],
    },
  };
}

/** A row of a server's tree whose children or detail are open. */
export interface Opened {
  /** Its place among the rows of the same parent. */
  at: number;
  detail: boolean;
  /** Its place in the list of branches, when the rows below it can be seen. */
  branch?: number;
}

/** The lines of a tree from a server. `opened` has what is open below a branch, or at the top for -1, in order; `counts` how many rows a branch has. */
export function branchLines(total: number, counts: readonly number[], opened: (branch: number) => readonly Opened[]): Lines {
  const runs = new Runs();
  const add = (branch: number, count: number) => {
    let at = 0;
    for (const one of opened(branch)) {
      if (one.at >= count) break;
      runs.add(at, one.at + 1, branch);
      if (one.detail) runs.single('detail', runs.rows - 1, branch);
      if (one.branch !== undefined) add(one.branch, counts[one.branch]);
      at = one.at + 1;
    }
    runs.add(at, count, branch);
  };
  add(-1, total);
  return runs.lines();
}

/** How many rows of a server a group has. Rows are counted in the order of the groups. */
export interface RowGroup {
  /** What its rows have in common, from the outermost group: `['Lisbon', 'Paid']`. */
  path: readonly string[];
  count: number;
  /** Totals by column id. */
  totals?: Readonly<Record<string, string | number>>;
}

/** Groups from a server. Those that only have groups in them may be left out. */
export function givenGroups(given: readonly RowGroup[], columnIds: readonly string[]): { groups: GroupNode[]; total: number; totals: Map<string, RowGroup['totals']> } {
  const groups: GroupNode[] = [];
  const totals = new Map<string, RowGroup['totals']>();
  const inside: GroupNode[] = [];
  let at = 0;
  const leave = (depth: number) => { while (inside.length > depth) inside.pop()!.end = at; };
  given.forEach(({ path, count, totals: own }, index) => {
    const shared = path.findIndex((text, depth) => inside[depth]?.text !== text);
    leave(shared < 0 ? path.length : shared);
    for (let depth = inside.length; depth < Math.min(path.length, columnIds.length); depth++) {
      const id = JSON.stringify(path.slice(0, depth + 1));
      if (totals.has(id)) throw new Error(`@editora/react-native-data-grid: \`rowGroups\` has ${id} in two places. Sort the groups first.`);
      const node: GroupNode = { id, columnId: columnIds[depth], text: path[depth], depth, from: at, end: at };
      totals.set(id, depth === path.length - 1 ? own : undefined);
      groups.push(node);
      inside.push(node);
    }
    const next = given[index + 1]?.path;
    const outer = !!next && next.length > path.length && path.every((text, depth) => text === next[depth]);
    if (!outer) at += Math.max(0, Math.floor(count) || 0);
  });
  leave(0);
  return { groups, total: at, totals };
}

/** The lines of groups and trees. The functions get places in `order`. */
export function linesOf({ order, groups, ends }: Structure, groupOpen: (group: GroupNode) => boolean, rowOpen: (at: number) => boolean, detail: (at: number) => boolean): Lines {
  if (!ends) return groupLines(groups, order.length, groupOpen, order.flatMap((_, at) => (detail(at) ? [at] : [])));
  const shown: number[] = [];
  const kinds: LineKind[] = [];
  const refs: number[] = [];
  const places: number[] = [];
  let at = 0;
  while (at < order.length) {
    const row = shown.length;
    places.push(kinds.length);
    kinds.push('row');
    refs.push(row);
    shown.push(at);
    if (detail(at)) {
      kinds.push('detail');
      refs.push(row);
    }
    at = ends[at] > at + 1 && !rowOpen(at) ? ends[at] : at + 1;
  }
  return {
    count: kinds.length,
    plain: false,
    placeOf: (row) => shown[row],
    rows: shown.length,
    kindAt: (line) => kinds[line],
    refAt: (line) => refs[line],
    lineOf: (row) => places[row] ?? kinds.length,
    rowNear: (line) => Math.min(shown.length - 1, found(places, line)),
  };
}
