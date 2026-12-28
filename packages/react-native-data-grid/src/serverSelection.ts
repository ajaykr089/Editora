// Which rows are selected when most of them are on a server: said in rules, because nobody has a list of their keys.
import type { GroupNode } from './structure';
import type { RowKey } from './types';

/**
 * A row of `rows` is selected and one of `except` is not. For any other, the longest path in `groups` that it belongs to
 * decides, and without one `all` does.
 */
export interface ServerSelection {
  /** Every row that your server finds for the filters and the search. */
  all: boolean;
  /** Groups that are not as `all`, or as the group around them. */
  groups: readonly { path: readonly string[]; selected: boolean }[];
  /** Rows that are selected one by one, */
  rows: readonly RowKey[];
  /** and rows that are not, though the rows around them are. */
  except: readonly RowKey[];
}

export const NOTHING_SELECTED: ServerSelection = { all: false, groups: [], rows: [], except: [] };

export interface Reading {
  /** `place`: the row's, as the server counts them. */
  has: (key: RowKey, place: number) => boolean;
  /** What a row at this place is without rules of its own. */
  around: (place: number) => boolean;
  /** The innermost group of a place, or `undefined`. */
  homeAt: (place: number) => string | undefined;
  /** How many of these rows are selected, as far as it is known where they are. */
  countIn: (from: number, end: number) => number;
  /** All that are selected. */
  count: number;
}

const idOf = (path: readonly string[]) => JSON.stringify(path);

/** `homes`: the innermost groups of rows that were seen. */
export function readSelection({ all, groups: rules, rows, except }: ServerSelection, groups: readonly GroupNode[], total: number, homes: ReadonlyMap<RowKey, string | undefined>): Reading {
  const on = new Set(rows);
  const off = new Set(except);
  const ruled = new Map(rules.map(({ path, selected }) => [idOf(path), selected]));
  const around: boolean[] = [];
  /** The innermost groups, one after the other. */
  const leaves: { id: string; from: number; end: number; selected: boolean; count: number }[] = [];
  const byId = new Map<string, (typeof leaves)[number]>();
  groups.forEach(({ id, depth, from, end }, index) => {
    around[depth] = ruled.get(id) ?? (depth ? around[depth - 1] : all);
    if (groups[index + 1]?.depth > depth) return;
    const leaf = { id, from, end, selected: around[depth], count: around[depth] ? end - from : 0 };
    leaves.push(leaf);
    byId.set(id, leaf);
  });
  let count = leaves.length ? leaves.reduce((sum, leaf) => sum + leaf.count, 0) : all ? total : 0;
  const single = (keys: ReadonlySet<RowKey>, selected: boolean) => keys.forEach((key) => {
    const leaf = byId.get(homes.get(key) ?? '');
    if ((leaf ? leaf.selected : leaves.length ? !selected : all) === selected) return;
    count += selected ? 1 : -1;
    if (leaf) leaf.count += selected ? 1 : -1;
  });
  single(on, true);
  single(off, false);
  const leafAt = (place: number) => {
    let low = 0;
    let high = leaves.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (leaves[middle].end <= place) low = middle + 1;
      else high = middle;
    }
    return leaves[low];
  };
  return {
    has: (key, place) => on.has(key) || (!off.has(key) && (leafAt(place)?.selected ?? all)),
    around: (place) => leafAt(place)?.selected ?? all,
    homeAt: (place) => leafAt(place)?.id,
    countIn: (from, end) => leaves.reduce((sum, leaf) => (leaf.from >= from && leaf.end <= end ? sum + leaf.count : sum), 0),
    count: Math.max(0, count),
  };
}

/** One row the other way. `around`: what the rows around it are. */
export function turnRow(old: ServerSelection, key: RowKey, selected: boolean, around: boolean): ServerSelection {
  const rows = old.rows.filter((each) => each !== key);
  const except = old.except.filter((each) => each !== key);
  if (selected && !around) rows.push(key);
  if (!selected && around) except.push(key);
  return { ...old, rows, except };
}

/** A whole group, with all that is in it. */
export function turnGroup(old: ServerSelection, path: readonly string[], selected: boolean, homes: ReadonlyMap<RowKey, string | undefined>): ServerSelection {
  const inside = (other: readonly string[]) => path.every((text, depth) => other[depth] === text);
  const outside = (key: RowKey) => { const home = homes.get(key); return home === undefined || !inside(JSON.parse(home)); };
  const groups = old.groups.filter((rule) => !inside(rule.path));
  const around = groups.filter((rule) => rule.path.every((text, depth) => path[depth] === text)).sort((a, b) => b.path.length - a.path.length)[0];
  if ((around ? around.selected : old.all) !== selected) groups.push({ path: [...path], selected });
  return { ...old, groups, rows: old.rows.filter(outside), except: old.except.filter(outside) };
}
