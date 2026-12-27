import { useCallback, useDeferredValue, useMemo, useRef, useState } from 'react';
import { arrange, isActive, showOf, totalOf, type Show } from './data';
import { LABELS, type DataGridLabels } from './labels';
import { keyOfRow, useCells, useWaiting, type CellsState, type EditingOptions } from './useCells';
import type { ColumnFilter, ColumnLayout, DataGridColumn, Filters, Pin, RowKey, SortRule } from './types';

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

export interface DataGridState<Row> {
  /** Visible columns: pinned at the start, the others, pinned at the end. */
  columns: readonly GridColumn<Row>[];
  /** The hidden ones too. */
  allColumns: readonly GridColumn<Row>[];
  /** Rows that pass the filters and the search. */
  count: number;
  rowAt: (index: number) => Row | undefined;
  keyAt: (index: number) => RowKey | undefined;
  /** The app sorts, filters and searches, not the grid. */
  remote: boolean;
  /** What people can use. With `getRow`, only what the app has a listener for. */
  can: { sort: boolean; filter: boolean; search: boolean };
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
  const { patch, hold, release } = useWaiting(given, rowKey);
  const rows = useMemo(() => (patch && !remote ? saved.map(patch) : saved), [patch, remote, saved]);

  const kept = useRef<{ rows: readonly Row[]; places: number[]; by: readonly unknown[] } | null>(null);
  const edited = useRef(false);
  const places = useMemo(() => {
    if (remote) return null;
    const by = [given, sort, filters, looked, locale, words];
    const old = kept.current;
    // A row that someone edits stays where it is, also when the grid is sorted by what changed, until they sort or filter again.
    if (edited.current && old && by.every((each, index) => each === old.by[index]) && rows.length >= old.rows.length
      && old.rows.every((row, place) => row === rows[place] || keyOfRow(row, place, rowKey.current) === keyOfRow(rows[place], place, rowKey.current))) {
      const more = Array.from({ length: rows.length - old.rows.length }, (_, index) => old.rows.length + index);
      kept.current = { rows, by, places: more.length ? [...old.places, ...more] : old.places };
    } else {
      edited.current = false;
      kept.current = { rows, by, places: arrange(rows, { columns: given, sort, filters, search: looked, locale, words }) };
    }
    return kept.current.places;
  }, [remote, rows, given, sort, filters, looked, locale, words]);
  const count = places ? places.length : Math.max(0, Math.floor(rowCount ?? 0) || 0);
  const rowAt = useMemo(() => {
    if (places) return (index: number): Row | undefined => rows[places[index]];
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
  }, [places, rows, getRow, patch]);

  const keyAt = useCallback(
    (index: number) => {
      const row = rowAt(index);
      return row === undefined ? undefined : keyOfRow(row, places ? places[index] : index, rowKey.current);
    },
    [rowAt, places],
  );
  const selected = useMemo<ReadonlySet<RowKey>>(() => new Set(selection === 'none' ? [] : picked), [picked, selection]);
  const allSelected = useMemo(() => {
    if (selection !== 'multiple' || !count || selected.size < count) return false;
    for (let index = 0; index < count; index++) {
      const key = keyAt(index);
      if (key === undefined || !selected.has(key)) return false;
    }
    return true;
  }, [selection, count, selected, keyAt]);

  const sums = useMemo(() => {
    const known = new Map<string, string>();
    const shown = places?.map((place) => rows[place]);
    return (id: string) => {
      const own = totals?.[id];
      const column = given.find((each) => each.id === id);
      if (own !== undefined) return typeof own === 'number' && column ? showOf({ ...column, value: () => own }, locale, words)({} as Row) : String(own);
      if (!column?.total || !shown) return '';
      let text = known.get(id);
      if (text === undefined) known.set(id, (text = totalOf(column, shown, locale)));
      return text;
    };
  }, [given, locale, places, rows, totals, words]);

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

  const onRows = useMemo(
    () => ({
      toggleRow: (index: number) => {
        const key = keyAt(index);
        if (key === undefined || selection === 'none') return;
        setPicked((old) => (old.includes(key) ? old.filter((each) => each !== key) : selection === 'single' ? [key] : [...old, key]));
      },
      selectAll: (on: boolean) => {
        if (selection !== 'multiple') return;
        const keys: RowKey[] = [];
        for (let index = 0; index < count; index++) {
          const key = keyAt(index);
          if (key !== undefined) keys.push(key);
        }
        const shown = new Set(keys);
        // What the filters hide keeps its state.
        setPicked((old) => (on ? [...new Set([...old, ...keys])] : old.filter((key) => !shown.has(key))));
      },
    }),
    [count, keyAt, selection, setPicked],
  );

  const view = useMemo(() => [sort, filters, looked], [sort, filters, looked]);
  const cells = useCells<Row>({ options, columns, count, rowAt, keyAt, remote, labels, locale, view, hold, release, onWrite: () => void (edited.current = true) });

  const can = {
    sort: !remote || !!options.onSortChange,
    filter: !remote || !!options.onFiltersChange,
    search: !remote || !!options.onSearchChange,
  };
  const { change: _, ...plainActions } = actions;
  return {
    columns, allColumns, count, rowAt, keyAt, remote, can, sort, filters, search, layout, selection, selected, allSelected, cells, labels, locale,
    activeFilters: useMemo(() => Object.values(filters).filter(isActive).length, [filters]),
    totalText: sums,
    hasTotals: columns.some(({ id, source }) => (source.total && !remote) || totals?.[id] !== undefined),
    ...plainActions, ...onColumns, ...onRows,
  };
}
