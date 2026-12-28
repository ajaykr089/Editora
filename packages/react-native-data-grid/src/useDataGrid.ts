import { NOTHING_SELECTED, readSelection, turnGroup, turnRow, type ServerSelection } from './serverSelection';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { arrange, isActive, rawOf, showOf, sortPlaces, totalOf, type Show, type Words } from './data';
import { LABELS, type DataGridLabels } from './labels';
import { keyOfRow, useCells, useWaiting, type CellsState, type EditingOptions } from './useCells';
import { branchLines, detailLines, flatOrder, givenGroups, groupLines, groupOrder, linesOf, plainLines, treeOrder, withParents, type GroupNode, type Lines, type Opened, type RowGroup, type Structure } from './structure';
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

  /** Puts rows with the same text together, by the ids of one or more columns. With `getRow`, give the groups in `rowGroups`. */
  groupBy?: readonly string[];
  defaultGroupBy?: readonly string[];
  onGroupByChange?: (groupBy: readonly string[]) => void;
  /**
   * With `getRow`: the groups your server found for `groupBy`, in the order of the rows, with their numbers of rows and totals.
   * `getRow` counts all rows, those of closed groups too, but is only asked for rows that can be seen. `rowCount` is not needed.
   */
  rowGroups?: readonly RowGroup[];
  /** Makes a tree: the key of the row this one belongs to, or nothing for the rows at the top. Needs `rows`, and not `groupBy`. */
  parentKey?: (row: Row) => RowKey | null | undefined;
  /** Makes a tree with `getRow`, which then has the rows at the top: how many rows are right below this one, */
  childCount?: (row: Row) => number;
  /** and one of them, or `undefined` while it is not loaded. A new function draws the rows again. */
  getChild?: (parent: Row, index: number) => Row | undefined;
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
  /**
   * With `getRow`, in place of `selected`: people can also select all rows, or whole groups, that are not loaded. It is
   * a rule for your server and no list. Give one of the three. Other filters, another search or other groups end what was
   * selected as a whole, so that it never takes in rows nobody saw; rows selected one by one stay.
   */
  serverSelection?: ServerSelection;
  defaultServerSelection?: ServerSelection;
  onServerSelectionChange?: (selection: ServerSelection) => void;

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

export interface Outline<Row> {
  rows: readonly (Row | undefined)[];
  keys: readonly (RowKey | undefined)[];
  /** `from` and `end` are places in `rows`. */
  groups: readonly GroupNode[];
  /** Of a tree. */
  depths?: readonly number[];
  /** Which of `rows` are selected. */
  chosen: () => readonly boolean[];
}

export interface ServerRows<Row> {
  /** Without the rows below others. */
  total: number;
  childCount?: (row: Row) => number;
  /** The outline of rows that were loaded, with the changes that are still being saved. */
  outline: (rowAt: (index: number) => Row | undefined, childAt: (parent: Row, index: number) => Row | undefined) => Outline<Row>;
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
  /** The same for files, with the groups and the tree. It ends with the first row that is not loaded, as `undefined`. */
  outline: () => Outline<Row>;
  /** With `getRow`: what a file needs to load the rows itself. */
  server: () => ServerRows<Row> | null;
  /** Where a row is on the server: its place, and in a tree the row it is below. */
  placeAt: (index: number) => { index: number; parent?: Row };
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
  /** Every row that passes the filters. With `getRow`, only the loaded ones, or with `serverSelection` all of your server. */
  selectAll: (on: boolean) => void;
  allSelected: boolean;
  isSelected: (index: number) => boolean;
  /** How many rows are selected. `undefined`: all rows of a tree on a server, which nobody counted. */
  selectedCount: number | undefined;
  /** Whether people can select rows that are not loaded. */
  selectsServer: boolean;
  /** What is selected on your server. */
  serverSelection: ServerSelection;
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
const NO_GROUPS: readonly GroupNode[] = [];
/** A row of a server's tree with the rows below it. */
interface OpenRow<Row> {
  key: RowKey;
  row: Row;
  /** Of the rows below it. */
  depth: number;
  count: number;
}
const countOf = (count: number) => Math.max(0, Math.floor(count) || 0);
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
  const { childCount, getChild } = options;
  const branched = remote && !!childCount && !!getChild;
  const tree = branched || !!options.parentKey;
  if (remote && options.parentKey) throw new Error('@editora/react-native-data-grid: `parentKey` needs all `rows`. With `getRow`, use `childCount` and `getChild`.');
  if (!remote && (childCount || getChild)) throw new Error('@editora/react-native-data-grid: `childCount` and `getChild` belong to `getRow`. With `rows`, use `parentKey`.');
  if (tree && grouping.length) throw new Error('@editora/react-native-data-grid: groups and a tree cannot be used together.');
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
  const rowGroups = useStable(options.rowGroups);
  /** Groups from the server. */
  const far = useMemo(() => (remote && groupBy.length && rowGroups ? givenGroups(rowGroups, groupBy) : null), [groupBy, remote, rowGroups]);
  const nodes = structure?.groups ?? far?.groups ?? NO_GROUPS;

  // What is open. While someone searches a tree, everything that was found can be seen; closing a row then lasts as long as the search.
  const narrowed = tree && !remote && (!!looked.trim() || Object.values(filters).some(isActive));
  const narrowing = useMemo(() => ({ filters, looked }), [filters, looked]);
  const [shut, setShut] = useState<{ by: unknown; keys: ReadonlySet<RowKey> }>({ by: null, keys: NO_KEYS });
  const closedNow = shut.by === narrowing ? shut.keys : NO_KEYS;
  const selectsServer = remote && selection !== 'none' && !!(options.serverSelection || options.defaultServerSelection || options.onServerSelectionChange);
  const [ruled, setRuled] = useSetting<ServerSelection>(useStable(options.serverSelection), options.defaultServerSelection ?? NOTHING_SELECTED, options.onServerSelectionChange);
  const selected = useMemo<ReadonlySet<RowKey>>(() => new Set(selection === 'none' ? [] : selectsServer ? ruled.rows : picked), [picked, ruled, selection, selectsServer]);
  /** Rows of the server whose places are worth knowing. */
  const noted = useMemo<ReadonlySet<RowKey>>(() => (selectsServer ? new Set([...ruled.rows, ...ruled.except]) : selected), [ruled, selected, selectsServer]);
  /** The innermost groups of these rows, as long as filters and groups are the same. */
  const homes = useRef(new Map<RowKey, string | undefined>()).current;
  const found = useStable(useMemo(() => ({ filters, search, groupBy }), [filters, groupBy, search]));
  const homesIn = useRef(found);
  if (homesIn.current !== found) {
    homesIn.current = found;
    homes.clear();
  }
  const before = useRef({ found, ruled });
  useEffect(() => {
    const old = before.current;
    before.current = { found, ruled };
    // A selection the app gave together with the filters is meant for them.
    if (!selectsServer || old.found === found || old.ruled !== ruled) return;
    if (ruled.all || ruled.groups.length || ruled.except.length) setRuled({ ...NOTHING_SELECTED, rows: ruled.rows });
  }, [found, ruled, selectsServer, setRuled]);
  /** Where remote rows are that are open or selected: a server has no list of keys. Below which row, and at which place. */
  const met = useRef(new Map<RowKey, { up: RowKey | null; at: number }>()).current;
  const [learned, setLearned] = useState(0);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const order = useStable(useMemo(() => ({ sort, filters, looked, groupBy }), [sort, filters, looked, groupBy]));
  const metIn = useRef(order);
  if (metIn.current !== order) {
    // Another order: the places are not right any more. They are found again when the rows are drawn.
    metIn.current = order;
    met.clear();
  }
  const latestRows = useRef({ rows, getRow });
  latestRows.current = { rows, getRow };
  const total = structure ? structure.order.length : far ? far.total : Math.max(0, Math.floor(rowCount ?? 0) || 0);
  const isWanted = useMemo(() => {
    const turned = new Set(expanded.otherRows);
    const details = new Set(expanded.details);
    return { row: (key: RowKey) => (expanded.rows ?? false) !== turned.has(key), detail: (key: RowKey) => details.has(key), details };
  }, [expanded]);
  const { lines, branches } = useMemo<{ lines: Lines; branches: readonly OpenRow<Row>[] }>(() => {
    const alone = (made: Lines) => ({ lines: made, branches: NOTHING as readonly OpenRow<Row>[] });
    const { details } = isWanted;
    const groupTurned = new Set(expanded.otherGroups);
    const groupOpen = ({ id }: GroupNode) => (expanded.groups ?? true) !== groupTurned.has(id);
    if (!structure) {
      const isAt = (row: Row | undefined, key: RowKey, at: number) => row === undefined || keyOfRow(row, at, rowKey.current) === key;
      if (branched) {
        const below = new Map<RowKey | null, [RowKey, number][]>();
        met.forEach(({ up, at }, key) => { if (isWanted.row(key) || details.has(key)) below.set(up, [...(below.get(up) ?? []), [key, at]]); });
        const found: OpenRow<Row>[] = [];
        const lists: Opened[][] = [];
        const done = new Set<RowKey>();
        const collect = (up: RowKey | null, parent: Row | undefined, depth: number): Opened[] =>
          (below.get(up) ?? []).sort((a, b) => a[1] - b[1]).flatMap(([key, at]): Opened[] => {
            const row = parent === undefined ? getRow!(at) : getChild!(parent, at);
            if (row === undefined || done.has(key) || !isAt(row, key, at)) return [];
            done.add(key);
            const size = isWanted.row(key) ? countOf(childCount!(row)) : 0;
            if (!size) return details.has(key) ? [{ at, detail: true }] : [];
            const branch = found.length;
            found.push({ key, row, depth: depth + 1, count: size });
            lists[branch] = collect(key, row, depth + 1);
            return [{ at, detail: details.has(key), branch }];
          });
        const top = collect(null, undefined, 0);
        return { lines: branchLines(total, found.map(({ count: size }) => size), (branch) => (branch < 0 ? top : lists[branch])), branches: found };
      }
      const open = [...details].flatMap((key) => {
        const at = met.get(key)?.at;
        return at === undefined || at >= total || !isAt(getRow?.(at), key, at) ? [] : [at];
      });
      const sorted = [...new Set(open)].sort((a, b) => a - b);
      return alone(far ? groupLines(far.groups, total, groupOpen, sorted) : detailLines(total, sorted));
    }
    const all = latestRows.current.rows;
    const { order: places, ends } = structure;
    const keyAt = (at: number) => keyOfRow(all[places[at]], places[at], rowKey.current);
    const open: number[] = [];
    if (details.size) for (let at = 0; at < total; at++) if (details.has(keyAt(at))) open.push(at);
    if (structure.groups.length) return alone(groupLines(structure.groups, total, groupOpen, open));
    if (!ends) return alone(open.length ? detailLines(total, open) : plainLines(total));
    const isDetail = new Set(open);
    return alone(linesOf(structure, () => true, (at) => (narrowed ? !closedNow.has(keyAt(at)) : isWanted.row(keyAt(at))), (at) => isDetail.has(at)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branched, childCount, closedNow, expanded, far, getChild, getRow, isWanted, learned, met, narrowed, structure, total]);
  const count = lines.rows;
  const { placeOf, branchOf } = lines;
  /** Places in `rows`, or on the server, by index. */
  const placeAt = useMemo(() => {
    if (!structure) return placeOf;
    const { order: places } = structure;
    return placeOf ? (index: number) => places[placeOf(index)] : (index: number) => places[index];
  }, [placeOf, structure]);
  // Another selection draws no row again for this.
  const chosen$ = useRef(noted);
  chosen$.current = noted;
  const reading = useMemo(() => (selectsServer ? readSelection(ruled, nodes, total, homes) : null), [homes, learned, nodes, ruled, selectsServer, total]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected$ = useRef(selected);
  selected$.current = selected;
  const reading$ = useRef(reading);
  reading$.current = reading;
  const rowAt = useMemo(() => {
    if (structure) return (index: number): Row | undefined => rows[placeAt!(index)];
    // An app may make the row at each call. The same object for as long as `getRow` is the same: a new one draws its cells again.
    const known = new Map<number, Row>();
    return (index: number) => {
      const place = placeAt ? placeAt(index) : index;
      const branch = branchOf ? branchOf(index) : -1;
      const parent = branches[branch];
      let row = known.get(index);
      if (row === undefined) {
        const loaded = index < 0 || index >= count ? undefined : parent ? getChild!(parent.row, place) : getRow?.(place);
        row = loaded !== undefined && patch ? patch(loaded, place) : loaded;
        if (known.size >= KNOWN) known.clear();
        if (row !== undefined) known.set(index, row);
      }
      if (row !== undefined && (branched || isWanted.details.size || chosen$.current.size)) {
        const key = keyOfRow(row, place, rowKey.current);
        const old = met.get(key);
        const opens = isWanted.detail(key) || (branched && isWanted.row(key) && countOf(childCount!(row)) > 0);
        if (old?.at !== place && (opens || chosen$.current.has(key))) {
          met.set(key, { up: parent ? parent.key : null, at: place });
          const home = branched ? undefined : reading$.current?.homeAt(place);
          const news = home !== undefined && homes.get(key) !== home;
          if (news) homes.set(key, home);
          // Found while it is drawn: it opens, or counts in its group, right after.
          if (opens || news) Promise.resolve().then(() => here.current && setLearned((times) => times + 1));
        }
      }
      return row;
    };
  }, [branchOf, branched, branches, childCount, count, getChild, getRow, homes, isWanted, met, patch, placeAt, rows, structure]);

  const keyAt = useCallback(
    (index: number) => {
      const row = rowAt(index);
      return row === undefined ? undefined : keyOfRow(row, placeAt ? placeAt(index) : index, rowKey.current);
    },
    [rowAt, placeAt],
  );
  /** Keys of the rows from one place in the order to another, closed ones too. Of a tree from a server, those that can be seen. */
  const every = branched ? count : total;
  const keysOf = useCallback(
    (from = 0, end = every): (RowKey | undefined)[] =>
      Array.from({ length: end - from }, (_, index) => {
        if (branched) return keyAt(from + index);
        const place = structure ? structure.order[from + index] : from + index;
        const row = structure ? rows[place] : getRow?.(place);
        if (row === undefined) return undefined;
        const key = keyOfRow(row, place, rowKey.current);
        if (!structure) met.set(key, { up: null, at: place });
        return key;
      }),
    [branched, every, getRow, keyAt, met, rows, structure],
  );
  const isSelected = (index: number) => {
    if (!selected.size && !reading) return false;
    const key = keyAt(index);
    return key !== undefined && (reading ? reading.has(key, placeAt ? placeAt(index) : index) : selected.has(key));
  };
  const allLocal = useMemo(() => !selectsServer && selection === 'multiple' && every > 0 && selected.size >= every && keysOf().every((key) => key !== undefined && selected.has(key)), [every, keysOf, selected, selection, selectsServer]);
  const allSelected = reading ? selection === 'multiple' && total > 0 && !ruled.except.length && (ruled.all && !ruled.groups.length ? true : !branched && reading.count >= total) : allLocal;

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
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const known = new Map<string, string>();
    return {
      byId,
      groups: nodes.map(({ id, columnId, text, depth, from, end }): GridGroup => ({ id, columnId, text, depth, count: end - from })),
      groupText: (id: string, columnId: string) => {
        const node = byId.get(id);
        const column = given.find((each) => each.id === columnId);
        const own = far?.totals.get(id)?.[columnId];
        if (own !== undefined) return typeof own === 'number' && column ? showOf({ ...column, value: () => own }, locale, words)({} as Row) : String(own);
        if (!node || !structure || !column?.total) return '';
        const name = `${columnId}\n${id}`;
        let text = known.get(name);
        if (text === undefined) known.set(name, (text = totalOf(column, structure.order.slice(node.from, node.end).map((place) => rows[place]), locale)));
        return text;
      },
    };
  }, [far, given, locale, nodes, rows, structure, words]);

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
  const remember = useCallback((index: number, key: RowKey) => void met.set(key, { up: branches[branchOf?.(index) ?? -1]?.key ?? null, at: placeAt ? placeAt(index) : index }), [branchOf, branches, met, placeAt]);
  const onRows = useMemo(
    () => ({
      toggleRow: (index: number) => {
        const key = keyAt(index);
        if (key === undefined || selection === 'none') return;
        if (remote) remember(index, key);
        if (reading) {
          const place = placeAt ? placeAt(index) : index;
          const now = reading.has(key, place);
          if (!branched) homes.set(key, reading.homeAt(place));
          setRuled((old) => (selection === 'single' ? { ...NOTHING_SELECTED, rows: now ? [] : [key] } : turnRow(old, key, !now, reading.around(place))));
          return;
        }
        setPicked((old) => (old.includes(key) ? old.filter((each) => each !== key) : selection === 'single' ? [key] : [...old, key]));
      },
      selectAll: (on: boolean) => {
        if (selection !== 'multiple') return;
        if (reading) return setRuled({ ...NOTHING_SELECTED, all: on });
        const keys = keysOf().filter((key): key is RowKey => key !== undefined);
        const shown = new Set(keys);
        // What the filters hide keeps its state.
        setPicked((old) => (on ? [...new Set([...old, ...keys])] : old.filter((key) => !shown.has(key))));
      },
      groupSelected: (id: string) => {
        const node = grouped.byId.get(id);
        if (node && reading) {
          const chosen = reading.countIn(node.from, node.end);
          return chosen >= node.end - node.from && chosen ? ('all' as const) : chosen > 0 ? ('some' as const) : ('none' as const);
        }
        if (!node || !selected.size) return 'none' as const;
        let state = counted.get(id);
        if (!state) {
          let chosen = 0;
          if (structure) chosen = keysOf(node.from, node.end).filter((key) => selected.has(key!)).length;
          // Not every row of a server is asked for: only those that are selected can count.
          else selected.forEach((key) => { const at = met.get(key)?.at; if (at !== undefined && at >= node.from && at < node.end) chosen++; });
          counted.set(id, (state = chosen === node.end - node.from ? 'all' : chosen ? 'some' : 'none'));
        }
        return state;
      },
      toggleGroupRows: (id: string) => {
        const node = grouped.byId.get(id);
        if (!node || selection !== 'multiple') return;
        if (reading) return setRuled((old) => turnGroup(old, JSON.parse(id), reading.countIn(node.from, node.end) < node.end - node.from, homes));
        const keys = keysOf(node.from, node.end).filter((key): key is RowKey => key !== undefined);
        const mine = new Set(keys);
        setPicked((old) => {
          const has = new Set(old);
          return keys.length && keys.every((key) => has.has(key)) ? old.filter((key) => !mine.has(key)) : [...new Set([...old, ...keys])];
        });
      },
    }),
    [branched, counted, grouped, homes, keyAt, keysOf, met, placeAt, reading, remember, remote, selected, selection, setPicked, setRuled, structure],
  );

  const onLines = useMemo(() => {
    const turnedGroups = new Set(expanded.otherGroups);
    /** `false` from `add`: a row is not loaded. */
    const outlineOf = (readRow: (at: number) => Row | undefined, readChild: (parent: Row, at: number) => Row | undefined): Outline<Row> => {
      const all: (Row | undefined)[] = [];
      const keys: (RowKey | undefined)[] = [];
      const depths: number[] = [];
      const add = (size: number, read: (at: number) => Row | undefined, depth: number): boolean => {
        for (let at = 0; at < size; at++) {
          const loaded = read(at);
          const row = loaded !== undefined && patch ? patch(loaded, at) : loaded;
          all.push(row);
          keys.push(row === undefined ? undefined : keyOfRow(row, at, rowKey.current));
          depths.push(depth);
          if (row === undefined) return false;
          if (branched && !add(countOf(childCount!(row)), (index) => readChild(loaded!, index), depth + 1)) return false;
        }
        return true;
      };
      add(total, readRow, 0);
      return { rows: all, keys, groups: nodes, depths: branched ? depths : undefined, chosen: () => keys.map((key, at) => key !== undefined && (reading$.current ? reading$.current.has(key, at) : selected$.current.has(key))) };
    };
    const isParent = (index: number) => {
      if (branched) { const row = rowAt(index); return row !== undefined && countOf(childCount!(row)) > 0; }
      const at = placeOf?.(index);
      return at !== undefined && !!structure?.ends && structure.ends[at] > at + 1;
    };
    return {
      setGroupBy: (next: readonly string[]) => setGrouping(next),
      isGroupOpen: (id: string) => (expanded.groups ?? true) !== turnedGroups.has(id),
      toggleGroup: (id: string) => setExpanded((old) => ({ ...old, otherGroups: turn(old.otherGroups, id) })),
      branchAt: (index: number): Branch | undefined => {
        if (branched) {
          const row = rowAt(index);
          if (row === undefined) return undefined;
          const parent = isParent(index);
          const key = keyAt(index)!;
          return { depth: branches[branchOf?.(index) ?? -1]?.depth ?? 0, parent, open: parent && isWanted.row(key) };
        }
        const at = placeOf?.(index);
        if (at === undefined || !structure?.ends) return undefined;
        // An open row is followed by the row below it.
        return { depth: structure.depths![at], parent: isParent(index), open: isParent(index) && index + 1 < count && placeOf!(index + 1) === at + 1 };
      },
      toggleBranch: (index: number) => {
        const key = keyAt(index);
        if (key === undefined || !isParent(index)) return;
        if (remote) remember(index, key);
        if (narrowed) setShut((old) => ({ by: narrowing, keys: new Set(turn(old.by === narrowing ? [...old.keys] : [], key)) }));
        else setExpanded((old) => ({ ...old, otherRows: turn(old.otherRows, key) }));
      },
      toggleDetail: (index: number) => {
        const key = keyAt(index);
        const row = rowAt(index);
        if (key === undefined || row === undefined || (hasDetail.current && !hasDetail.current(row))) return;
        if (remote) remember(index, key);
        setExpanded((old) => ({ ...old, details: turn(old.details, key) }));
      },
      isDetailOpen: (index: number) => lines.kindAt(lines.lineOf(index) + 1) === 'detail',
      hasDetail: (index: number) => { const row = rowAt(index); return row !== undefined && (!hasDetail.current || hasDetail.current(row)); },
      expandAll: (open: boolean) => setExpanded((old) => ({ ...old, groups: open, otherGroups: [], rows: open, otherRows: [] })),
      placeAt: (index: number) => ({ index: placeAt ? placeAt(index) : index, parent: branches[branchOf?.(index) ?? -1]?.row }),
      outline: (): Outline<Row> => {
        if (!structure) return outlineOf((at) => getRow?.(at), (parent, at) => getChild!(parent, at));
        const keys = structure.order.map((place) => keyOfRow(rows[place], place, rowKey.current));
        return { groups: structure.groups, depths: structure.depths, rows: structure.order.map((place) => rows[place]), keys, chosen: () => keys.map((key) => selected$.current.has(key)) };
      },
      server: () => (remote ? { total, childCount: branched ? (row: Row) => countOf(childCount!(row)) : undefined, outline: outlineOf } : null),
      allRows: () => (structure ? structure.order.map((place) => ({ key: keyOfRow(rows[place], place, rowKey.current), row: rows[place] })) : null),
    };
  }, [branchOf, branched, branches, childCount, count, expanded, getChild, getRow, isWanted, keyAt, lines, narrowed, narrowing, nodes, patch, placeAt, placeOf, remember, remote, rowAt, rows, setExpanded, setGrouping, structure, total]);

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
        if (!tree) setGrouping((by ?? NOTHING).filter(here));
      },
      saveView: (name: string) => {
        const title = name.trim();
        if (!title) return;
        const mine: SavedView = { ...seen, name: title };
        setViews((old) => (old.some((each) => each.name === title) ? old.map((each) => (each.name === title ? mine : each)) : [...old, mine]));
      },
      removeView: (name: string) => setViews((old) => old.filter((each) => each.name !== name)),
    };
  }, [given, seen, setFilters, setGrouping, setLayout, setSearch, setSort, setViews, tree, views]);

  const view = useMemo(() => [sort, filters, looked, groupBy], [sort, filters, looked, groupBy]);
  const cells = useCells<Row>({ options, columns, count, rowAt, keyAt, remote, labels, locale, view, hold, release, onWrite: () => void (edited.current = true) });

  const can = {
    sort: !remote || !!options.onSortChange,
    filter: !remote || !!options.onFiltersChange,
    search: !remote || !!options.onSearchChange,
    group: !tree && (!remote || !!options.onGroupByChange),
    views: !!(options.views || options.defaultViews || options.onViewsChange),
  };
  const { change: _, ...plainActions } = actions;
  return {
    columns, allColumns, count, rowAt, keyAt, remote, can, sort, filters, search, layout, selection, selected, allSelected, isSelected, selectsServer, serverSelection: ruled, cells,
    selectedCount: !reading ? selected.size : branched && ruled.all ? undefined : reading.count,
    labels, locale,
    groupBy, expanded, lines, tree, rules, views, view: seen, groups: grouped.groups, groupText: grouped.groupText,
    activeFilters: useMemo(() => Object.values(filters).filter(isActive).length, [filters]),
    totalText: sums,
    hasTotals: columns.some(({ id, source }) => (source.total && !remote) || totals?.[id] !== undefined),
    ...plainActions, ...onColumns, ...onRows, ...onLines, ...onViews,
  };
}
