// Colors by value. No React in here.
import { mix, readableOn } from './color';
import { numberOf, passes, rawOf, showOf, timeOf, type Words } from './data';
import type { ColorRule, DataGridColumn } from './types';

export interface Paint {
  style: { color?: string; backgroundColor?: string; fontWeight?: '600' };
  /** How far the bar reaches, from 0 to 1. */
  bar?: { size: number; color: string };
}
export type Painter<Row> = (row: Row) => Paint | undefined;

export interface Painters<Row> {
  cell: (columnId: string) => Painter<Row> | undefined;
  row?: Painter<Row>;
}

const readOf = <Row>({ type }: DataGridColumn<Row>) => (type === 'date' ? timeOf : numberOf);

/** The smallest and the largest number for every rule that needs them. */
export function rangesOf<Row>(rules: readonly ColorRule[], columns: readonly DataGridColumn<Row>[], rows: readonly Row[] | null): (readonly [number, number] | null)[] {
  return rules.map((rule) => {
    if (!('scale' in rule) && !('bar' in rule)) return null;
    const column = columns.find(({ id }) => id === rule.column);
    if (!column) return null;
    const read = readOf(column);
    const given = [read(rule.min), read(rule.max)];
    let low = Infinity;
    let high = -Infinity;
    if (given.includes(null)) {
      for (const row of rows ?? []) {
        const value = read(rawOf(column, row));
        if (value === null) continue;
        if (value < low) low = value;
        if (value > high) high = value;
      }
      // Bars begin at zero: half the length is half the value.
      if ('bar' in rule) low = Math.min(low, 0);
    }
    const ends = [given[0] ?? low, given[1] ?? high] as const;
    return Number.isFinite(ends[0]) && Number.isFinite(ends[1]) ? ends : null;
  });
}

/** What the rules paint. `known` keeps one object for each look, so that a cell used again has nothing to compare. */
export function paintersOf<Row>(rules: readonly ColorRule[], columns: readonly DataGridColumn<Row>[], ranges: readonly (readonly [number, number] | null)[], { locale, words, background }: { locale?: string; words: Words; background: string }): Painters<Row> {
  const known = new Map<string, Paint>();
  const paint = (key: string, make: () => Paint) => {
    let old = known.get(key);
    if (!old) {
      if (known.size > 2000) known.clear();
      known.set(key, (old = make()));
    }
    return old;
  };
  const made = rules.flatMap((rule, index) => {
    const column = columns.find(({ id }) => id === rule.column);
    if (!column) return [];
    let run: Painter<Row>;
    if ('when' in rule) {
      const test = passes(column, rule.when, showOf(column, locale, words));
      const { background: fill, color = fill && readableOn(fill), bold } = rule;
      const style = { ...(fill && { backgroundColor: fill }), ...(color && { color }), ...(bold && { fontWeight: '600' as const }) };
      const own = { style };
      run = (row) => (test(row) ? own : undefined);
    } else {
      const range = ranges[index];
      if (!range) return [];
      const read = readOf(column);
      const [low, high] = range;
      const part = (row: Row) => {
        const value = read(rawOf(column, row));
        // Equal values are in the middle, not at the bottom.
        return value === null ? null : high > low ? Math.max(0, Math.min(1, (value - low) / (high - low))) : 0.5;
      };
      if ('bar' in rule) {
        const color = mix(background, rule.bar, 0.35);
        run = (row) => {
          const size = part(row);
          return size === null ? undefined : paint(`b${index}/${Math.round(size * 100)}`, () => ({ style: {}, bar: { size: Math.round(size * 100) / 100, color } }));
        };
      } else {
        const colors = rule.scale;
        run = (row) => {
          const size = part(row);
          if (size === null) return undefined;
          // 40 steps look smooth, and few enough styles are made.
          const step = Math.round(size * 40) / 40;
          return paint(`s${index}/${step}`, () => {
            const at = step * (colors.length - 1);
            const from = Math.min(colors.length - 2, Math.floor(at));
            const fill = mix(colors[from], colors[from + 1], at - from);
            return { style: { backgroundColor: fill, color: readableOn(fill) } };
          });
        };
      }
    }
    return [{ id: rule.column, whole: 'when' in rule && !!rule.row, run }];
  });
  const together = (runs: Painter<Row>[]): Painter<Row> | undefined => {
    if (runs.length < 2) return runs[0];
    const joined = new Map<Paint, Map<Paint, Paint>>();
    // The first rule that says something about a color decides it.
    return (row) => runs.reduce<Paint | undefined>((all, run) => {
      const more = run(row);
      if (!more || !all) return all ?? more;
      let by = joined.get(all);
      if (!by) joined.set(all, (by = new Map()));
      let both = by.get(more);
      if (!both) by.set(more, (both = { style: { ...more.style, ...all.style }, bar: all.bar ?? more.bar }));
      return both;
    }, undefined);
  };
  const cells = new Map<string, Painter<Row> | undefined>();
  for (const { id, whole } of made) if (!whole && !cells.has(id)) cells.set(id, together(made.filter((each) => each.id === id && !each.whole).map(({ run }) => run)));
  return { cell: (id) => cells.get(id), row: together(made.filter(({ whole }) => whole).map(({ run }) => run)) };
}
