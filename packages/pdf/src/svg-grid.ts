/** The sums behind CSS grids: reading the templates, finding a place for everything, and sharing out the room. */

import { length, type Style } from './svg-parse.js';

/** Columns and rows one thing may cover, and columns there may be: more is a slip, or an attack. */
export const MOST_SPANS = 200;
const MOST_ROWS = 1000;

type Size = number | 'auto' | 'min' | 'max' | { fr: number };
/** A column or a row: the least it is, and the most it grows to. */
export interface Track {
  least: Size;
  most: Size;
}
export const AUTO: Track = { least: 'auto', most: 'auto' };
type Names = Map<string, number>;

const pieces = (text: string) => text.match(/\[[^\]]*\]|[\w-]+\((?:[^()]|\([^()]*\))*\)|[^\s[\]]+/g) ?? [];

/** The columns or rows of a template, and the names of the lines between them. `items` is how many things there are to place. */
export function tracksOf(text: string | undefined, whole: number, size: number, gap: number, items = Infinity): { tracks: Track[]; names: Names } {
  const names: Names = new Map();
  const tracks: Track[] = [];
  const sizeOf = (part: string): Size => {
    const fr = /^([\d.]+)fr$/.exec(part)?.[1];
    if (fr) return { fr: Number(fr) || 0 };
    return part === 'min-content' ? 'min' : part === 'max-content' ? 'max' : Math.max(0, length(part, whole, size) ?? NaN) || (/^0/.test(part) ? 0 : 'auto');
  };
  const add = (part: string) => {
    if (tracks.length >= MOST_SPANS) return;
    if (part.startsWith('[')) {
      for (const name of part.slice(1, -1).trim().split(/\s+/)) if (!names.has(name)) names.set(name, tracks.length);
      return;
    }
    const call = /^([\w-]+)\(([^]*)\)$/.exec(part);
    if (!call) {
      const one = sizeOf(part);
      tracks.push({ least: typeof one === 'object' ? 'auto' : one, most: one });
    } else if (call[1] === 'minmax') {
      const [least, most] = call[2].split(',').map((value) => sizeOf(value.trim()));
      tracks.push({ least: typeof least === 'object' ? 'auto' : least ?? 'auto', most: most ?? 'auto' });
    } else if (call[1] === 'repeat') {
      const comma = call[2].indexOf(',');
      const list = pieces(call[2].slice(comma + 1));
      const often = call[2].slice(0, comma).trim();
      let times = Number(often) || 1;
      if (/^auto/.test(often)) {
        // As many as there is room for.
        const own = tracksOf(list.join(' '), whole, size, gap).tracks;
        const wide = own.reduce((sum, { least, most }) => sum + (typeof most === 'number' ? most : typeof least === 'number' ? least : whole) + gap, 0);
        times = Math.max(1, Math.floor((whole + gap + 0.01) / (wide || 1)));
        if (often === 'auto-fit') times = Math.min(times, Math.max(1, Math.ceil(items / (own.length || 1))));
      }
      for (let index = 0; index < Math.min(times, MOST_SPANS); index += 1) list.forEach(add);
    } else tracks.push(AUTO);
  };
  if (text && text !== 'none') pieces(text).forEach(add);
  return { tracks, names };
}

/** Names for the lines around the areas of a template. */
export function areasOf(text: string | undefined): { columns: Names; rows: Names; across: number; down: number } {
  const [columns, rows]: [Names, Names] = [new Map(), new Map()];
  const lines = (text?.match(/"[^"]*"|'[^']*'/g) ?? []).slice(0, MOST_SPANS).map((line) => line.slice(1, -1).trim().split(/\s+/).slice(0, MOST_SPANS));
  lines.forEach((line, row) => line.forEach((name, column) => {
    if (/^\.+$/.test(name)) return;
    for (const [names, at] of [[columns, column], [rows, row]] as const) {
      names.set(`${name}-start`, Math.min(names.get(`${name}-start`) ?? at, at));
      names.set(`${name}-end`, Math.max(names.get(`${name}-end`) ?? 0, at + 1));
    }
  }));
  return { columns, rows, across: Math.max(0, ...lines.map((line) => line.length)), down: lines.length };
}

/** Where something asks to be, along one side: its first track, if it says, and how many it covers. */
interface Wish {
  at?: number;
  span: number;
}

function wish(start: string | undefined, end: string | undefined, count: number, names: Names): Wish {
  const read = (value = 'auto', side: 'start' | 'end'): { line?: number; span?: number } => {
    const text = value.trim();
    const span = /^span\s+(\d+)/.exec(text)?.[1];
    if (span) return { span: Number(span) };
    if (/^-?\d+$/.test(text)) return { line: Number(text) < 0 ? count + 1 + Number(text) : Number(text) - 1 };
    const line = names.get(`${text}-${side}`) ?? names.get(text);
    return line === undefined ? {} : { line };
  };
  let [from, to] = [read(start, 'start'), read(end, 'end')];
  if (from.line !== undefined && to.line !== undefined && from.line > to.line) [from, to] = [to, from];
  const cap = (span: number) => Math.max(1, Math.min(MOST_SPANS, span || 1));
  const many = cap(from.line !== undefined && to.line !== undefined ? to.line - from.line : from.span ?? to.span ?? 1);
  const at = from.line ?? (to.line !== undefined ? to.line - many : undefined);
  return { at: at === undefined ? undefined : Math.max(0, Math.min(MOST_ROWS, at)), span: many };
}

export interface Spot {
  column: number;
  row: number;
  columns: number;
  rows: number;
}

/** A place for everything, and how many columns and rows that makes. */
export function placed(styles: Style[], count: [number, number], names: [Names, Names], flow: string): { spots: Spot[]; columns: number; rows: number } {
  const wishes = styles.map((style) => {
    const area = (style['grid-area'] ?? '').split('/');
    const named = (index: number) => area[index] ?? (/^\s*-?\d|span|auto/.test(area[index % 2] ?? '') ? undefined : area[index % 2] ?? area[0]);
    const along = (key: 'column' | 'row', index: number) => {
      const [start, end] = (style[`grid-${key}`] ?? '').split('/');
      const alone = end === undefined && start && !/^\s*(?:-?\d|span|auto)/.test(start) ? start : end;
      return wish(style[`grid-${key}-start`] ?? (start || (style['grid-area'] ? named(index) : undefined)), style[`grid-${key}-end`] ?? alone ?? (style['grid-area'] ? named(index + 2) : undefined), count[key === 'column' ? 0 : 1], names[key === 'column' ? 0 : 1]);
    };
    return [along('column', 1), along('row', 0)] as [Wish, Wish];
  });
  // Filled row by row, or column by column: the same with the sides exchanged.
  const upright = /column/.test(flow);
  const dense = /dense/.test(flow) && styles.length < 1000;
  const [main, cross] = upright ? [1, 0] : [0, 1];
  const width = Math.min(MOST_SPANS, Math.max(1, count[main], ...wishes.map((one) => (one[main].at ?? 0) + one[main].span)));
  const taken: boolean[][] = [];
  const free = (at: number, line: number, own: [Wish, Wish]) => {
    if (at + own[main].span > width) return false;
    for (let y = line; y < line + own[cross].span; y += 1) for (let x = at; x < at + own[main].span; x += 1) if (taken[y]?.[x]) return false;
    return true;
  };
  const spots: Spot[] = [];
  const put = (index: number, at: number, line: number) => {
    const own = wishes[index];
    for (let y = line; y < line + own[cross].span; y += 1) for (let x = at; x < at + own[main].span; x += 1) (taken[y] ??= [])[x] = true;
    const [column, row] = upright ? [line, at] : [at, line];
    spots[index] = { column, row, columns: own[0].span, rows: own[1].span };
  };
  const clamped = (value: number, span: number) => Math.max(0, Math.min(value, width - span));
  wishes.forEach((own, index) => {
    if (own[main].at !== undefined && own[cross].at !== undefined) put(index, clamped(own[main].at!, own[main].span), own[cross].at!);
  });
  wishes.forEach((own, index) => {
    if (spots[index] || own[cross].at === undefined) return;
    let at = 0;
    while (at + own[main].span < width && !free(at, own[cross].at!, own)) at += 1;
    put(index, at, own[cross].at!);
  });
  let [at, line] = [0, 0];
  wishes.forEach((own, index) => {
    if (spots[index]) return;
    if (dense) [at, line] = [0, 0];
    const fixed = own[main].at === undefined ? undefined : clamped(own[main].at!, own[main].span);
    if (fixed !== undefined) {
      if (fixed < at) line += 1;
      at = fixed;
      while (!free(at, line, own)) line += 1;
    } else {
      while (!free(at, line, own)) {
        at += 1;
        if (at + own[main].span > width) [at, line] = [0, line + 1];
      }
    }
    put(index, at, line);
  });
  const most = (key: 'column' | 'row', many: 'columns' | 'rows', least: number) => spots.reduce((sum, spot) => Math.max(sum, spot[key] + spot[many]), least);
  return { spots, columns: most('column', 'columns', count[0]), rows: most('row', 'rows', count[1]) };
}

/** What something in a grid needs along one side. */
export interface Need {
  at: number;
  span: number;
  least: number;
  most: number;
}

/** How wide the columns are, or how tall the rows. Without a `room` to fill they are as large as what is in them. */
export function sized(tracks: Track[], needs: Need[], room: number | undefined, gap: number, stretch: boolean): number[] {
  const base = tracks.map(({ least }) => (typeof least === 'number' ? least : 0));
  const roof = tracks.map(({ most }) => (typeof most === 'number' ? most : 0));
  const total = (list: number[]) => list.reduce((sum, value) => sum + value, 0);
  for (const { at, span, least, most } of needs.slice().sort((a, b) => a.span - b.span)) {
    const all = Array.from({ length: span }, (_, index) => at + index).filter((index) => index < tracks.length);
    const grow = (list: number[], value: number, which: number[]) => {
      const missing = value - gap * (span - 1) - all.reduce((sum, index) => sum + list[index], 0);
      if (missing > 0) for (const index of which) list[index] += missing / which.length;
    };
    const shares = all.filter((index) => typeof tracks[index].most === 'object');
    const open = (key: keyof Track) => (shares.length && span > 1 ? shares : all).filter((index) => typeof tracks[index][key] !== 'number');
    grow(base, all.some((index) => tracks[index].least === 'max') ? most : least, open('least'));
    grow(roof, all.every((index) => tracks[index].most === 'min') ? least : most, open('most'));
  }
  roof.forEach((value, index) => (roof[index] = Math.max(value, base[index])));
  const part = ({ most }: Track) => (typeof most === 'object' ? most.fr : 0);
  if (room === undefined) {
    const unit = Math.max(0, ...tracks.map((track, index) => (part(track) ? roof[index] / Math.max(1, part(track)) : 0)));
    return tracks.map((track, index) => (typeof track.most === 'object' ? Math.max(base[index], unit * part(track)) : roof[index]));
  }
  const inside = room - gap * Math.max(0, tracks.length - 1);
  let spare = inside - total(base);
  let growing = tracks.map((_, index) => index).filter((index) => typeof tracks[index].most !== 'object' && roof[index] > base[index]);
  while (spare > 0.001 && growing.length) {
    const step = Math.min(spare / growing.length, ...growing.map((index) => roof[index] - base[index]));
    for (const index of growing) base[index] += step;
    spare -= step * growing.length;
    growing = growing.filter((index) => roof[index] - base[index] > 0.001);
  }
  let open = tracks.map((_, index) => index).filter((index) => part(tracks[index]));
  if (open.length) {
    for (;;) {
      const rest = inside - base.reduce((sum, value, index) => sum + (open.includes(index) ? 0 : value), 0);
      const unit = rest / Math.max(1, total(open.map((index) => part(tracks[index]))));
      const kept = open.filter((index) => base[index] <= unit * part(tracks[index]));
      if (kept.length === open.length) {
        for (const index of open) base[index] = unit * part(tracks[index]);
        return base;
      }
      open = kept;
    }
  }
  const loose = tracks.map((_, index) => index).filter((index) => tracks[index].most === 'auto');
  if (stretch && spare > 0) for (const index of loose) base[index] += spare / loose.length;
  return base;
}
