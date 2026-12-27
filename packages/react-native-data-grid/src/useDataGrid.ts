import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { arrange, isActive, rawOf, showOf, sortPlaces, totalOf, type Show, type Words } from './data';
import { LABELS, type DataGridLabels } from './labels';
import { keyOfRow, useCells, useWaiting, type CellsState, type EditingOptions } from './useCells';
import { detailLines, flatOrder, groupOrder, linesOf, plainLines, treeOrder, withParents, type Lines, type Structure } from './structure';
import type { ColorRule, ColumnFilter, ColumnLayout, DataGridColumn, ExpandedState, Filters, GridView, Pin, RowKey, SavedView, SortRule } from './types';

export interface DataGridOptions<Row> extends EditingOptions<Row> {
  /** Keep the array outside the component or in `useMemo` when it has functions: new functions draw every cell again. */
  columns: readonly DataGridColumn<Row>[];
  /** All rows. The grid sorts, filters and searches them itself. */
  rows?: readonly Row[];
  /** For large or remote data, instead of `rows`: how many rows there are, */
  rowCount?: number;
  /** and one of them, or `undefined` while it is not loaded. A new function draws the rows again. */
  getRow?: (index: number) => Row | undefined;
  /** Default: `id`, then `key`, then the row's place. Selection needs keys that stay the same. */
  rowKey?: (row: Row) => RowKey;

  sort?: readonly SortRule[];
  defaultSort?: readonly SortRule[];
  onSortChange?: (sort: readonly SortRule[]) => void;
  filters?: Filters;
  defaultFilters?: Filters;
  onFiltersChange?: (filters: Filters) => void;
  search?: string;
  defaultSearch?: string;
  onSearchChange?: (search: string) => void;
  /** Order, widths, hidden and pinned columns. */
  layout?: ColumnLayout;
  defaultLayout?: ColumnLayout;
  onLayoutChange?: (layout: ColumnLayout) => void;

  /** Puts rows with the same text together, by the ids of one or more columns. Needs `rows`. */
  groupBy?: readonly string[];
  defaultGroupBy?: readonly string[];
  onGroupByChange?: (groupBy: readonly string[]) => void;
  /** Makes a tree: the key of the row this one belongs to, or nothing for the rows at the top. Needs `rows`, and not `groupBy`. */
  parentKey?: (row: Row) => RowKey | null | undefined;
  /** Which groups, rows of a tree and details are open. */
  expanded?: ExpandedState;
  defaultExpanded?: ExpandedState;
  onExpandedChange?: (expanded: ExpandedState) => void;
  /** `false`: the row has no detail to open. */
  hasDetail?: (row: Row) => boolean;

  /** Colors for cells with certain values. The first one that fits decides. */
  rules?: readonly ColorRule[];

  /** Ways to look at the rows that people save under a name. They are offered in the list of columns when one of these is there. */
  views?: readonly SavedView[];
  defaultViews?: readonly SavedView[];
  onViewsChange?: (views: readonly SavedView[]) => void;

  selection?: 'none' | 'single' | 'multiple';
  selected?: readonly RowKey[];
  defaultSelected?: readonly RowKey[];
  onSelectedChange?: (selected: readonly RowKey[]) => void;

  /** Texts for the totals row by column id. They replace the grid's own; with `getRow` there are only these. */
  totals?: Readonly<Record<string, string | number>>;
  /** For numbers and dates, such as `de-DE`. Default: the phone's. */
  locale?: string;
  labels?: Partial<DataGridLabels>;
}

/** A column with everything decided. */
export interface GridColumn<Row> {
  id: string;
  title: string;
  /** At the normal text size. */
  width: number;
  minWidth: number;
  maxWidth: number;
  /** Someone chose this width. */
  resized: boolean;
  pin?: Pin;
  hidden: boolean;
  align: 'start' | 'center' | 'end';
  text: Show<Row>;
  source: DataGridColumn<Row>;
}

export interface GridGroup {
  /** Stays the same for other rows. */
  id: string;
  columnId: string;
  /** What its rows have in common; may be empty. */
  text: string;
  /** 0 for the outermost. */
  depth: number;
  /** Its rows. */
  count: number;
}

export interface Branch {
  depth: number;
  /** Whether rows are below it. */
  parent: boolean;
  open: boolean;
}

export interface DataGridState<Row> {
  /** Visible columns: pinned at the start, the others, pinned at the end. */
  columns: readonly GridColumn<Row>[];
  /** The hidden ones too. */
  allColumns: readonly GridColumn<Row>[];
  /** Rows that pass the filters and the search, without those in closed groups and below closed rows. */
  count: number;
  rowAt: (index: number) => Row | undefined;
  keyAt: (index: number) => RowKey | undefined;
  /** The app sorts, filters and searches, not the grid. */
  remote: boolean;
  /** What people can use. With `getRow`, only what the app has a listener for. */
  can: { sort: boolean; filter: boolean; search: boolean; group: boolean; views: boolean };
  sort: readonly SortRule[];
  setSort: (sort: readonly SortRule[]) => void;
  /** Ascending, descending, off. */
  toggleSort: (id: string) => void;
  filters: Filters;
  activeFilters: number;
  setFilter: (id: string, filter: ColumnFilter | undefined) => void;
  search: string;
  setSearch: (search: string) => void;
  /** Search and filters. */
  clearFilters: () => void;
  layout: ColumnLayout;
  setLayout: (layout: ColumnLayout) => void;
  setHidden: (id: string, hidden: boolean) => void;
  setPin: (id: string, pin: Pin | undefined) => void;
  setWidth: (id: string, width: number) => void;
  /** -1: towards the start. Past the next column that can be seen. */
  moveColumn: (id: string, by: -1 | 1) => void;
  groupBy: readonly string[];
  setGroupBy: (groupBy: readonly string[]) => void;
  /** Also those in closed groups. Each one stands before the groups in it. */
  groups: readonly GridGroup[];
  isGroupOpen: (id: string) => boolean;
  toggleGroup: (id: string) => void;
  /** Selects every row of a group, or none of them. */
  toggleGroupRows: (id: string) => void;
  /** Text of a column's total in a group. */
  groupText: (id: string, columnId: string) => string;
  /** The rows of a group that are selected. */
  groupSelected: (id: string) => 'all' | 'some' | 'none';
  /** Whether there are rows below rows. */
  tree: boolean;
  /** A row's place in the tree. */
  branchAt: (index: number) => Branch | undefined;
  toggleBranch: (index: number) => void;
  toggleDetail: (index: number) => void;
  isDetailOpen: (index: number) => boolean;
  hasDetail: (index: number) => boolean;
  /** Opens or closes every group and every row of a tree. */
  expandAll: (open: boolean) => void;
  expanded: ExpandedState;
  /** Which line of the screen has which row. */
  lines: Lines;
  /** Every row that is found, also those in closed groups. With `getRow` there is no such list. */
  allRows: () => readonly { key: RowKey; row: Row }[] | null;
  rules: readonly ColorRule[];
  /** What people see now, to store it. */
  view: GridView;
  /** What is not in it is as at the start: not sorted, not filtered. */
  setView: (view: GridView) => void;
  views: readonly SavedView[];
  /** The name of the saved view that looks like this one. */
  currentView?: string;
  /** Saves what people see now. A view of the same name is replaced. */
  saveView: (name: string) => void;
  removeView: (name: string) => void;
  selection: 'none' | 'single' | 'multiple';
  selected: ReadonlySet<RowKey>;
  toggleRow: (index: number) => void;
  /** Every row that passes the filters. With `getRow`, only the loaded ones. */
  selectAll: (on: boolean) => void;
  allSelected: boolean;
  /** Text of the totals row, or empty. */
  totalText: (id: string) => string;
  hasTotals: boolean;
  /** Selected cells, editing, copy and paste, undo. */
  cells: CellsState;
  labels: DataGridLabels;
  locale?: string;
}

type Next<T> = T | ((old: T) => T);

/** A setting the app may hold itself. */
function useSetting<T>(given: T | undefined, first: T, onChange?: (value: T) => void) {
  const [own, setOwn] = useState(given ?? first);
  const value = given === undefined ? own : given;
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  const set = useCallback((next: Next<T>) => {
    const old = latest.current.value;
    const to = typeof next === 'function' ? (next as (old: T) => T)(old) : next;
    if (Object.is(to, old)) return;
    // Two changes in one press build on each other.
    latest.current.value = to;
    setOwn(() => to);
    latest.current.onChange?.(to);
  }, []);
  return [value, set] as const;
}

function alike(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => alike((a as any)[name], (b as any)[name]));
}
/** Settings written in the JSX are new at every drawing. The old one stays while it says the same. */
function useStable<T>(value: T): T {
  const kept = useRef(value);
  if (!alike(kept.current, value)) kept.current = value;
  return kept.current;
}

const NOTHING: readonly never[] = [];
const NO_FILTERS: Filters = {};
const NO_LAYOUT: ColumnLayout = {};
/** Rows of `getRow` that are remembered: far more than a screen has. */
const KNOWN = 2000;
const PLACE = { start: 0, none: 1, end: 2 };
const NO_EXPANDED: ExpandedState = {};
const NO_KEYS: ReadonlySet<RowKey> = new Set();

const turn = <T>(list: readonly T[] | undefined, item: T): readonly T[] => (list?.includes(item) ? list.filter((each) => each !== item) : [...(list ?? []), item]);

/** Without what says nothing, so that two views that look the same are the same. */
function tidy(value: unknown): unknown {
  if (Array.isArray(value)) return value.length ? value.map(tidy) : undefined;
  if (typeof value !== 'object' || !value) return value === '' || value === false ? undefined : value;
  const parts = Object.entries(value).flatMap(([name, part]) => { const small = tidy(part); return small === undefined ? [] : [[name, small]]; });
  return parts.length ? Object.fromEntries(parts) : undefined;
}
const looks = ({ sort, filters, search, layout, groupBy }: GridView) => tidy({ sort, filters, search, layout, groupBy });

/** The text rows are put together by. Dates and numbers are slow to write, and many rows have the same. */
function groupTextOf<Row>(column: DataGridColumn<Row>, locale: string | undefined, words: Words): (row: Row) => string {
  if (column.groupText) return column.groupText;
  const show = showOf(column, locale, words);
  if (typeof column.format === 'function') return show;
  const known = new Map<unknown, string>();
  return (row) => {
    const value = rawOf(column, row);
    const by = value instanceof Date ? value.getTime() : value;
    let text = known.get(by);
    if (text === undefined) known.set(by, (text = show(row)));
    return text;
  };
}

/** The order people chose. Columns the app added since stand behind the one they follow in `columns`. */
function ordered<Row>(columns: readonly DataGridColumn<Row>[], order: readonly string[] | undefined) {
  if (!order?.length) return columns.slice();
  const byId = new Map(columns.map((column) => [column.id, column]));
  const result = [...new Set(order)].flatMap((id) => byId.get(id) ?? []);
  columns.forEach((column, index) => {
    if (result.includes(column)) return;
    result.splice(index ? result.indexOf(columns[index - 1]) + 1 : 0, 0, column);
  });
  return result;
}

/** The state and the actions of a grid without its look: for an own toolbar, or to read what is shown. Give it to `<DataGrid grid={…}>`. */
export function useDataGrid<Row>(options: DataGridOptions<Row>): DataGridState<Row> {
  const { rows: saved = NOTHING as readonly Row[], rowCount, getRow, selection = 'none', locale } = options;
  const remote = getRow !== undefined;
  const given = useStable(options.columns);
  const totals = useStable(options.totals);
  const labels = useStable({ ...LABELS, ...options.labels });
  const words = useMemo(() => ({ yes: labels.yes, no: labels.no }), [labels]);
  const [sort, setSort] = useSetting<readonly SortRule[]>(useStable(options.sort), options.defaultSort ?? NOTHING, options.onSortChange);
  const [filters, setFilters] = useSetting<Filters>(useStable(options.filters), options.defaultFilters ?? NO_FILTERS, options.onFiltersChange);
  const [search, setSearch] = useSetting<string>(options.search, options.defaultSearch ?? '', options.onSearchChange);
  const [layout, setLayout] = useSetting<ColumnLayout>(useStable(options.layout), options.defaultLayout ?? NO_LAYOUT, options.onLayoutChange);
  const [grouping, setGrouping] = useSetting<readonly string[]>(useStable(options.groupBy), options.defaultGroupBy ?? NOTHING, options.onGroupByChange);
  const [expanded, setExpanded] = useSetting<ExpandedState>(useStable(options.expanded), options.defaultExpanded ?? NO_EXPANDED, options.onExpandedChange);
  const [views, setViews] = useSetting<readonly SavedView[]>(useStable(options.views), options.defaultViews ?? NOTHING, options.onViewsChange);
  const rules = useStable(options.rules ?? NOTHING);
  const tree = !!options.parentKey;
  if (remote && (tree || grouping.length)) throw new Error('@editora/react-native-data-grid: groups and trees need all `rows`, not `getRow`.');
  if (tree && grouping.length) throw new Error('@editora/react-native-data-grid: `groupBy` and `parentKey` cannot be used together.');
  const groupBy = useStable(useMemo(() => [...new Set(grouping)].filter((id) => given.some((column) => column.id === id)), [given, grouping]));
  const [picked, setPicked] = useSetting<readonly RowKey[]>(options.selected, options.defaultSelected ?? NOTHING, options.onSelectedChange);
  // Typing goes before finding.
  const looked = useDeferredValue(search);

  const allColumns = useMemo(() => {
    const ids = new Set<string>();
    for (const { id, editable, value, setValue } of given) {
      if (ids.has(id)) throw new Error(`@editora/react-native-data-grid: two columns have the id "${id}".`);
      ids.add(id);
      if (editable && value && !setValue) throw new Error(`@editora/react-native-data-grid: the editable column "${id}" has \`value\`, so it also needs \`setValue\`.`);
    }
    const hidden = new Set(layout.hidden);
    const list = ordered(given, layout.order).map((source): GridColumn<Row> => {
      const { id, title = id, type, minWidth = 48, maxWidth = 1000 } = source;
      const chosen = layout.widths?.[id];
      const pin = layout.pins?.[id] ?? source.pin;
      return {
        id, title, minWidth, maxWidth, source,
        width: Math.max(minWidth, Math.min(maxWidth, chosen ?? source.width ?? 140)),
        resized: chosen !== undefined,
        pin: pin === 'none' ? undefined : pin,
        hidden: hidden.has(id) && source.hideable !== false,
        align: source.align ?? (type === 'number' ? 'end' : type === 'boolean' ? 'center' : 'start'),
        text: showOf(source, locale, words),
      };
    });
    return list.sort((a, b) => PLACE[a.pin ?? 'none'] - PLACE[b.pin ?? 'none']);
  }, [given, layout, locale, words]);
  const columns = useMemo(() => allColumns.filter(({ hidden }) => !hidden), [allColumns]);

  // Not a reason to draw anything again when it is written in the JSX.
  const rowKey = useRef(options.rowKey);
  rowKey.current = options.rowKey;
  const parentKey = useRef(options.parentKey);
  parentKey.current = options.parentKey;
  const hasDetail = useRef(options.hasDetail);
  hasDetail.current = options.hasDetail;
  const { patch, hold, release } = useWaiting(given, rowKey);
  const rows = useMemo(() => (patch && !remote ? saved.map(patch) : saved), [patch, remote, saved]);

  const kept = useRef<{ rows: readonly Row[]; structure: Structure; found: readonly number[]; by: readonly unknown[] } | null>(null);
  const edited = useRef(false);
  const arranged = useMemo(() => {
    if (remote) return null;
    const by = [given, sort, filters, looked, locale, words, groupBy, tree];
    const old = kept.current;
    // A row that someone edits stays where it is, also when the grid is sorted by what changed, until they sort or filter again.
    if (edited.current && old && by.every((each, index) => each === old.by[index]) && (old.structure.groups.length || tree ? rows.length === old.rows.length : rows.length >= old.rows.length)
      && old.rows.every((row, place) => row === rows[place] || keyOfRow(row, place, rowKey.current) === keyOfRow(rows[place], place, rowKey.current))) {
      const more = Array.from({ length: rows.length - old.rows.length }, (_, index) => old.rows.length + index);
      const structure = more.length ? flatOrder([...old.structure.order, ...more]) : old.structure;
      kept.current = { rows, by, structure, found: more.length ? structure.order : old.found };
    } else {
      edited.current = false;
      const look = { columns: given, filters, search: looked, locale, words };
      if (tree) {
        const found = arrange(rows, look);
        const places = new Map(rows.map((row, place) => [keyOfRow(row, place, rowKey.current), place]));
        const parents = rows.map((row) => { const key = parentKey.current?.(row); return key === null || key === undefined ? -1 : places.get(key) ?? -1; });
        // A row that is found keeps the rows it belongs to, or nobody could tell where it is.
        const structure = treeOrder(sortPlaces(withParents(found, parents), rows, given, sort), parents);
        kept.current = { rows, by, structure, found };
      } else if (groupBy.length) {
        const rules = [...groupBy.map((id) => sort.find((rule) => rule.id === id) ?? { id }), ...sort.filter(({ id }) => !groupBy.includes(id))];
        const levels = groupBy.map((id) => { const text = groupTextOf(given.find((column) => column.id === id)!, locale, words); return { id, textAt: (place: number) => text(rows[place]) }; });
        const structure = groupOrder(arrange(rows, { ...look, sort: rules }), levels);
        kept.current = { rows, by, structure, found: structure.order };
      } else {
        const found = arrange(rows, { ...look, sort });
        kept.current = { rows, by, structure: flatOrder(found), found };
      }
    }
    return kept.current;
  }, [remote, rows, given, sort, filters, looked, locale, words, groupBy, tree]);
  const structure = arranged?.structure;

  // What is open. While someone searches a tree, everything that was found can be seen; closing a row then lasts as long as the search.
  const narrowed = tree && (!!looked.trim() || Object.values(filters).some(isActive));
  const narrowing = useMemo(() => ({ filters, looked }), [filters, looked]);
  const [shut, setShut] = useState<{ by: unknown; keys: ReadonlySet<RowKey> }>({ by: null, keys: NO_KEYS });
  const closedNow = shut.by === narrowing ? shut.keys : NO_KEYS;
  /** Where details of remote rows were opened: a server has no list of keys. */
  const opened = useRef(new Map<RowKey, number>()).current;
  const latestRows = useRef({ rows, getRow });
  latestRows.current = { rows, getRow };
  const total = structure ? structure.order.length : Math.max(0, Math.floor(rowCount ?? 0) || 0);
  const lines = useMemo<Lines>(() => {
    const details = new Set(expanded.details);
    if (!structure) {
      const open = [...details].flatMap((key) => {
        const at = opened.get(key);
        if (at === undefined || at >= total) return [];
        const row = getRow?.(at);
        return row === undefined || keyOfRow(row, at, rowKey.current) === key ? [at] : [];
      });
      return detailLines(total, [...new Set(open)]);
    }
    const all = latestRows.current.rows;
    const { order, ends } = structure;
    const keyAt = (at: number) => keyOfRow(all[order[at]], order[at], rowKey.current);
    if (!structure.groups.length && !ends) {
      if (!details.size) return plainLines(total);
      const open: number[] = [];
      for (let at = 0; at < total; at++) if (details.has(keyAt(at))) open.push(at);
      return detailLines(total, open);
    }
    const groupTurned = new Set(expanded.otherGroups);
    const rowTurned = new Set(expanded.otherRows);
    return linesOf(
      structure,
      ({ id }) => (expanded.groups ?? true) !== groupTurned.has(id),
      (at) => (narrowed ? !closedNow.has(keyAt(at)) : (expanded.rows ?? false) !== rowTurned.has(keyAt(at))),
      (at) => details.size > 0 && details.has(keyAt(at)),
    );
  }, [closedNow, expanded, getRow, narrowed, opened, structure, total]);
  const count = lines.rows;
  const { shown } = lines;
  /** Places in `rows` by index. */
  const placeAt = useMemo(() => {
    if (!structure) return null;
    const { order } = structure;
    return shown ? (index: number) => order[shown[index]] : (index: number) => order[index];
  }, [shown, structure]);
  const rowAt = useMemo(() => {
    if (placeAt) return (index: number): Row | undefined => rows[placeAt(index)];
    // An app may make the row at each call. The same object for as long as `getRow` is the same: a new one draws its cells again.
    const known = new Map<number, Row>();
    return (index: number) => {
      const old = known.get(index);
      if (old !== undefined) return old;
      const loaded = getRow?.(index);
      const row = loaded !== undefined && patch ? patch(loaded, index) : loaded;
      if (known.size >= KNOWN) known.clear();
      if (row !== undefined) known.set(index, row);
      return row;
    };
  }, [placeAt, rows, getRow, patch]);

  const keyAt = useCallback(
    (index: number) => {
      const row = rowAt(index);
      return row === undefined ? undefined : keyOfRow(row, placeAt ? placeAt(index) : index, rowKey.current);
    },
    [rowAt, placeAt],
  );
  const selected = useMemo<ReadonlySet<RowKey>>(() => new Set(selection === 'none' ? [] : picked), [picked, selection]);
  /** Keys of the rows from one place in the order to another, closed ones too. */
  const keysOf = useCallback(
    (from = 0, end = total): (RowKey | undefined)[] =>
      Array.from({ length: end - from }, (_, index) => {
        if (!structure) return keyAt(from + index);
        const place = structure.order[from + index];
        return keyOfRow(rows[place], place, rowKey.current);
      }),
    [keyAt, rows, structure, total],
  );
  const allSelected = useMemo(() => selection === 'multiple' && total > 0 && selected.size >= total && keysOf().every((key) => key !== undefined && selected.has(key)), [keysOf, selected, selection, total]);

  const sums = useMemo(() => {
    const known = new Map<string, string>();
    const shown = arranged?.found.map((place) => rows[place]);
    return (id: string) => {
      const own = totals?.[id];
      const column = given.find((each) => each.id === id);
      if (own !== undefined) return typeof own === 'number' && column ? showOf({ ...column, value: () => own }, locale, words)({} as Row) : String(own);
      if (!column?.total || !shown) return '';
      let text = known.get(id);
      if (text === undefined) known.set(id, (text = totalOf(column, shown, locale)));
      return text;
    };
  }, [given, locale, arranged, rows, totals, words]);

  const grouped = useMemo(() => {
    const nodes = structure?.groups ?? [];
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const known = new Map<string, string>();
    return {
      byId,
      groups: nodes.map(({ id, columnId, text, depth, from, end }): GridGroup => ({ id, columnId, text, depth, count: end - from })),
      groupText: (id: string, columnId: string) => {
        const node = byId.get(id);
        const column = given.find((each) => each.id === columnId);
        if (!node || !column?.total) return '';
        const name = `${columnId}\n${id}`;
        let text = known.get(name);
        if (text === undefined) known.set(name, (text = totalOf(column, structure!.order.slice(node.from, node.end).map((place) => rows[place]), locale)));
        return text;
      },
    };
  }, [given, locale, rows, structure]);

  const actions = useMemo(() => {
    const change = (part: Partial<ColumnLayout>) => setLayout((old) => ({ ...old, ...part }));
    return {
      setSort: (next: readonly SortRule[]) => setSort(next),
      toggleSort: (id: string) =>
        setSort((old) => {
          const rule = old.find((each) => each.id === id);
          if (!rule) return [{ id }];
          return rule.descending ? old.filter((each) => each !== rule) : old.map((each) => (each === rule ? { id, descending: true } : each));
        }),
      setFilter: (id: string, filter: ColumnFilter | undefined) =>
        setFilters((old) => {
          const { [id]: before, ...others } = old;
          if (isActive(filter)) return { ...others, [id]: filter };
          return before ? others : old;
        }),
      setSearch: (text: string) => setSearch(text),
      clearFilters: () => {
        setSearch('');
        setFilters((old) => (Object.keys(old).length ? {} : old));
      },
      setLayout: (next: ColumnLayout) => setLayout(next),
      change,
    };
  }, [setFilters, setLayout, setSearch, setSort]);

  const onColumns = useMemo(
    () => ({
      setHidden: (id: string, hidden: boolean) =>
        setLayout((old) => ({ ...old, hidden: hidden ? [...new Set([...(old.hidden ?? []), id])] : (old.hidden ?? []).filter((each) => each !== id) })),
      setPin: (id: string, pin: Pin | undefined) => setLayout((old) => ({ ...old, pins: { ...old.pins, [id]: pin ?? 'none' } })),
      setWidth: (id: string, width: number) => {
        const column = allColumns.find((each) => each.id === id);
        if (!column) return;
        setLayout((old) => ({ ...old, widths: { ...old.widths, [id]: Math.round(Math.max(column.minWidth, Math.min(column.maxWidth, width))) } }));
      },
      moveColumn: (id: string, by: -1 | 1) => {
        const from = allColumns.findIndex((each) => each.id === id);
        if (from < 0) return;
        let to = from + by;
        while (allColumns[to]?.hidden && !allColumns[from].hidden) to += by;
        if (!allColumns[to] || allColumns[to].pin !== allColumns[from].pin) return;
        const order = allColumns.map((column) => column.id);
        order.splice(to, 0, ...order.splice(from, 1));
        actions.change({ order });
      },
    }),
    [actions, allColumns, setLayout],
  );

  // Counted once for each selection, not at each drawing.
  const counted = useMemo(() => new Map<string, 'all' | 'some' | 'none'>(), [grouped, keysOf, selected]); // eslint-disable-line react-hooks/exhaustive-deps
  const onRows = useMemo(
    () => ({
      toggleRow: (index: number) => {
        const key = keyAt(index);
        if (key === undefined || selection === 'none') return;
        setPicked((old) => (old.includes(key) ? old.filter((each) => each !== key) : selection === 'single' ? [key] : [...old, key]));
      },
      selectAll: (on: boolean) => {
        if (selection !== 'multiple') return;
        const keys = keysOf().filter((key): key is RowKey => key !== undefined);
        const shown = new Set(keys);
        // What the filters hide keeps its state.
        setPicked((old) => (on ? [...new Set([...old, ...keys])] : old.filter((key) => !shown.has(key))));
      },
      groupSelected: (id: string) => {
        const node = grouped.byId.get(id);
        if (!node || !selected.size) return 'none' as const;
        let state = counted.get(id);
        if (!state) {
          const chosen = keysOf(node.from, node.end).filter((key) => selected.has(key!)).length;
          counted.set(id, (state = chosen === node.end - node.from ? 'all' : chosen ? 'some' : 'none'));
        }
        return state;
      },
      toggleGroupRows: (id: string) => {
        const node = grouped.byId.get(id);
        if (!node || selection !== 'multiple') return;
        const keys = keysOf(node.from, node.end) as RowKey[];
        const mine = new Set(keys);
        setPicked((old) => {
          const has = new Set(old);
          return keys.every((key) => has.has(key)) ? old.filter((key) => !mine.has(key)) : [...new Set([...old, ...keys])];
        });
      },
    }),
    [counted, grouped, keyAt, keysOf, selected, selection, setPicked],
  );

  const onLines = useMemo(() => {
    const turnedGroups = new Set(expanded.otherGroups);
    const isParent = (index: number) => { const at = shown?.[index]; return at !== undefined && !!structure?.ends && structure.ends[at] > at + 1; };
    return {
      setGroupBy: (next: readonly string[]) => setGrouping(next),
      isGroupOpen: (id: string) => (expanded.groups ?? true) !== turnedGroups.has(id),
      toggleGroup: (id: string) => setExpanded((old) => ({ ...old, otherGroups: turn(old.otherGroups, id) })),
      branchAt: (index: number): Branch | undefined => {
        const at = shown?.[index];
        if (at === undefined || !structure?.ends) return undefined;
        // An open row is followed by the row below it.
        return { depth: structure.depths![at], parent: isParent(index), open: isParent(index) && shown![index + 1] === at + 1 };
      },
      toggleBranch: (index: number) => {
        const key = keyAt(index);
        if (key === undefined || !isParent(index)) return;
        if (narrowed) setShut((old) => ({ by: narrowing, keys: new Set(turn(old.by === narrowing ? [...old.keys] : [], key)) }));
        else setExpanded((old) => ({ ...old, otherRows: turn(old.otherRows, key) }));
      },
      toggleDetail: (index: number) => {
        const key = keyAt(index);
        const row = rowAt(index);
        if (key === undefined || row === undefined || (hasDetail.current && !hasDetail.current(row))) return;
        opened.set(key, index);
        setExpanded((old) => ({ ...old, details: turn(old.details, key) }));
      },
      isDetailOpen: (index: number) => lines.kindAt(lines.lineOf(index) + 1) === 'detail',
      hasDetail: (index: number) => { const row = rowAt(index); return row !== undefined && (!hasDetail.current || hasDetail.current(row)); },
      expandAll: (open: boolean) => setExpanded((old) => ({ ...old, groups: open, otherGroups: [], rows: open, otherRows: [] })),
      allRows: () => (structure ? structure.order.map((place) => ({ key: keyOfRow(rows[place], place, rowKey.current), row: rows[place] })) : null),
    };
  }, [expanded, keyAt, lines, narrowed, narrowing, opened, rowAt, rows, setExpanded, setGrouping, shown, structure]);

  const seen = useMemo<GridView>(() => ({ sort, filters, search, layout, groupBy }), [filters, groupBy, layout, search, sort]);
  const onViews = useMemo(() => {
    const now = looks(seen);
    return {
      currentView: views.find((each) => alike(looks(each), now))?.name,
      setView: ({ sort: order, filters: narrow, search: text, layout: columns, groupBy: by }: GridView) => {
        // A column may be gone since the view was saved.
        const here = (id: string) => given.some((column) => column.id === id);
        setSort((order ?? NOTHING).filter(({ id }) => here(id)));
        setFilters(Object.fromEntries(Object.entries(narrow ?? {}).filter(([id]) => here(id))));
        setSearch(text ?? '');
        setLayout(columns ?? {});
        if (!remote && !tree) setGrouping((by ?? NOTHING).filter(here));
      },
      saveView: (name: string) => {
        const title = name.trim();
        if (!title) return;
        const mine: SavedView = { ...seen, name: title };
        setViews((old) => (old.some((each) => each.name === title) ? old.map((each) => (each.name === title ? mine : each)) : [...old, mine]));
      },
      removeView: (name: string) => setViews((old) => old.filter((each) => each.name !== name)),
    };
  }, [given, remote, seen, setFilters, setGrouping, setLayout, setSearch, setSort, setViews, tree, views]);

  const view = useMemo(() => [sort, filters, looked, groupBy], [sort, filters, looked, groupBy]);
  const cells = useCells<Row>({ options, columns, count, rowAt, keyAt, remote, labels, locale, view, hold, release, onWrite: () => void (edited.current = true) });

  const can = {
    sort: !remote || !!options.onSortChange,
    filter: !remote || !!options.onFiltersChange,
    search: !remote || !!options.onSearchChange,
    group: !remote && !tree,
    views: !!(options.views || options.defaultViews || options.onViewsChange),
  };
  const { change: _, ...plainActions } = actions;
  return {
    columns, allColumns, count, rowAt, keyAt, remote, can, sort, filters, search, layout, selection, selected, allSelected, cells, labels, locale,
    groupBy, expanded, lines, tree, rules, views, view: seen, groups: grouped.groups, groupText: grouped.groupText,
    activeFilters: useMemo(() => Object.values(filters).filter(isActive).length, [filters]),
    totalText: sums,
    hasTotals: columns.some(({ id, source }) => (source.total && !remote) || totals?.[id] !== undefined),
    ...plainActions, ...onColumns, ...onRows, ...onLines, ...onViews,
  };
}
