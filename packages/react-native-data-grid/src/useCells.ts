import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { rawOf, withValue } from './data';
import { fill, type DataGridLabels } from './labels';
import type { CellChange, CellSpot, ChangeSource, DataGridColumn, GridClipboard, RowKey } from './types';
import type { GridColumn } from './useDataGrid';
import { alikeValues, fromTable, isEmpty, plainText, readCell, refusal, toTable, type Read } from './values';

export interface EditingOptions<Row> {
  /**
   * People changed cells: change your rows. `applyChanges` does it. Return a promise while you save: the grid shows the new
   * values, and takes them back with the reason when it fails. One paste is one call and one step to undo.
   */
  onChange?: (changes: readonly CellChange[], source: ChangeSource) => void | Promise<unknown>;
  /** Something pasted goes past the last row: add this many empty rows with keys of their own, and return them. */
  onAddRows?: (count: number) => readonly Row[] | Promise<readonly Row[]>;
  /** `clipboard` from `@editora/react-native-data-grid/expo`, or your own. Without one, copies stay in the app. */
  clipboard?: GridClipboard;
  /** People select cells, to copy them. Default: when a column is editable. */
  cellSelection?: boolean;
}

/** Cells next to each other, both ends included. */
export interface CellRange {
  top: number;
  bottom: number;
  /** Places in `columns`. */
  left: number;
  right: number;
}

export interface Editing {
  /** Another one for each cell that is opened. */
  turn: number;
  row: number;
  column: string;
  /** What the field begins with. */
  text: string;
  /** Where it is changed: in the cell, or in a window from below. */
  kind: 'text' | 'choice' | 'day';
  error?: string;
}

export interface Notice {
  text: string;
  bad?: boolean;
  retry?: () => void;
}

/** Where to go after a cell: the way of the return key, of Tab, or nowhere. */
export type Way = 'down' | 'up' | 'next' | 'back';

export interface CellsState {
  /** Cells can be selected. */
  on: boolean;
  /** Cells can be changed. */
  editable: boolean;
  /** The cell that is typed into. */
  active: CellSpot | null;
  range: CellRange | null;
  select: (from: CellSpot | null, to?: CellSpot) => void;
  /** Without scrolling there. */
  selectQuietly: (from: CellSpot, to: CellSpot) => void;
  selectRow: () => void;
  selectColumn: () => void;
  /** Moves the active cell, or the other end of the range. */
  move: (rows: number, columns: number, extend?: boolean) => void;
  canEdit: (row: number, column: string) => boolean;
  copy: () => Promise<boolean>;
  cut: () => Promise<void>;
  paste: () => Promise<void>;
  pasteText: (text: string) => Promise<void>;
  clear: () => void;
  fill: (way: 'down' | 'across') => void;
  /** Gives one cell a value. */
  setValue: (row: number, column: string, value: unknown) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  editing: Editing | null;
  /** Opens the active cell; `text` replaces what is in it. */
  edit: (text?: string) => void;
  /** Saves what is typed. `false`: it does not fit, and the cell stays open unless `leave`. */
  commit: (way?: Way, leave?: boolean) => boolean;
  /** Saves a choice, or a day as `YYYY-MM-DD`. */
  choose: (value: unknown) => void;
  cancel: () => void;
  /** What is in the field right now. */
  draft: MutableRefObject<string>;
  notice: Notice | null;
  dismiss: () => void;
  /** The cell to bring on the screen; a new object each time. */
  reveal: CellSpot | null;
}

/** Changed cells whose save is not done, by row and column. */
type Waiting = ReadonlyMap<RowKey, ReadonlyMap<string, { value: unknown; turn: number }>>;
const NOBODY: Waiting = new Map();

const PREFIX = '@editora/react-native-data-grid';
/** More cells at once would stop the phone for seconds. */
/** Rows of a server among which a selected cell is looked for. */
const NEAR = 2000;
const MOST = 200000;
/** Steps that can be undone. */
const STEPS = 100;

/** Your rows with the changes: `setRows((rows) => applyChanges(rows, changes))`. Rows without a change stay the same objects. */
export function applyChanges<Row>(rows: readonly Row[], changes: readonly CellChange[], { columns = [], rowKey }: { columns?: readonly DataGridColumn<Row>[]; rowKey?: (row: Row) => RowKey } = {}): Row[] {
  const byRow = new Map<RowKey, CellChange[]>();
  for (const change of changes) {
    const list = byRow.get(change.rowKey);
    if (list) list.push(change);
    else byRow.set(change.rowKey, [change]);
  }
  const byId = new Map(columns.map((column) => [column.id, column]));
  return rows.map((row, place) => {
    const mine = byRow.get(keyOfRow(row, place, rowKey));
    return mine ? mine.reduce((next, { columnId, after }) => withValue(byId.get(columnId) ?? { id: columnId }, next, after), row) : row;
  });
}

export const keyOfRow = <Row>(row: Row, place: number, rowKey?: (row: Row) => RowKey): RowKey => {
  if (rowKey) return rowKey(row);
  const { id, key } = (row ?? {}) as { id?: unknown; key?: unknown };
  const found = id ?? key;
  return typeof found === 'string' || typeof found === 'number' ? found : place;
};

/** Values that are shown before the app has saved them. */
export function useWaiting<Row>(columns: readonly DataGridColumn<Row>[], rowKey: { current?: (row: Row) => RowKey }) {
  const [waiting, setWaiting] = useState(NOBODY);
  const patch = useMemo(() => {
    if (!waiting.size) return undefined;
    const known = new WeakMap<object, Row>();
    const byId = new Map(columns.map((column) => [column.id, column]));
    return (row: Row, place: number): Row => {
      const cells = waiting.get(keyOfRow(row, place, rowKey.current));
      if (!cells) return row;
      let next = known.get(row as object);
      if (next === undefined) {
        next = row;
        cells.forEach(({ value }, id) => { const column = byId.get(id); if (column) next = withValue(column, next!, value); });
        known.set(row as object, next);
      }
      return next;
    };
  }, [columns, rowKey, waiting]);
  const hold = useCallback((changes: readonly CellChange[], turn: number) => {
    setWaiting((old) => {
      const all = new Map(old);
      for (const { rowKey: key, columnId, after } of changes) all.set(key, new Map(all.get(key)).set(columnId, { value: after, turn }));
      return all;
    });
  }, []);
  const release = useCallback((changes: readonly CellChange[], turn: number) => {
    setWaiting((old) => {
      const all = new Map(old);
      for (const { rowKey: key, columnId } of changes) {
        const cells = new Map(all.get(key));
        // A later change of the same cell is still on its way.
        if (cells.get(columnId)?.turn !== turn) continue;
        cells.delete(columnId);
        if (cells.size) all.set(key, cells);
        else all.delete(key);
      }
      return all.size ? all : NOBODY;
    });
  }, []);
  return { patch, hold, release };
}

/** What was copied last, with its values: pasted into a column of the same type, nothing has to be read from text. */
let copied: { text: string; types: string[]; values: unknown[][] } | null = null;

interface Place {
  row: number;
  key?: RowKey;
  column: string;
}
interface Picked {
  from: Place;
  to: Place;
}

interface Given<Row> {
  options: EditingOptions<Row> & { rowKey?: (row: Row) => RowKey };
  columns: readonly GridColumn<Row>[];
  count: number;
  rowAt: (index: number) => Row | undefined;
  keyAt: (index: number) => RowKey | undefined;
  remote: boolean;
  labels: DataGridLabels;
  locale?: string;
  /** Another one: other rows, or another order. */
  view: unknown;
  hold: (changes: readonly CellChange[], turn: number) => void;
  release: (changes: readonly CellChange[], turn: number) => void;
  /** Told before the app gets a change. */
  onWrite: () => void;
}

interface Target {
  row: Row$;
  key: RowKey;
  column: DataGridColumn<any>;
  put: { text: string } | { value: unknown };
}
type Row$ = any;

let hasWarned = false;

export function useCells<Row>(given: Given<Row>): CellsState {
  const { options, columns, count, keyAt, remote, view } = given;
  const wants = columns.some(({ source }) => source.editable);
  const editable = !!options.onChange && wants;
  useEffect(() => {
    if (typeof __DEV__ === 'undefined' || !__DEV__ || hasWarned || editable || !wants) return;
    hasWarned = true;
    console.warn('The data grid has editable columns, but no onChange that saves what is written, so its cells cannot be changed.');
  }, [editable, wants]);
  const on = options.cellSelection ?? editable;
  const [picked, setPicked] = useState<Picked | null>(null);
  const [open, setOpen] = useState<(Editing & { key?: RowKey }) | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [reveal, setReveal] = useState<CellSpot | null>(null);
  const past = useRef<(readonly CellChange[])[]>([]);
  const future = useRef<(readonly CellChange[])[]>([]);
  const [, setSteps] = useState(0);
  const turn = useRef(0);
  const draft = useRef('');
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);

  // Rows come and go above a cell. It is found by its row's key, so that what is cleared is what was selected.
  const find = useCallback(
    ({ row, key }: Place): number => {
      const now = row < count ? keyAt(row) : undefined;
      if (row < count && (key === undefined || now === undefined || now === key)) return row;
      if (key === undefined) return -1;
      // A group was closed above it. Of a server's rows, not all are asked for.
      for (let index = 0; index < (remote ? Math.min(count, NEAR) : count); index++) if (keyAt(index) === key) return index;
      return -1;
    },
    [count, keyAt, remote],
  );
  const spots = useMemo(() => {
    if (!on || !picked) return null;
    const at = (place: Place) => ({ row: find(place), column: columns.findIndex(({ id }) => id === place.column) });
    const from = at(picked.from);
    const to = picked.to === picked.from ? from : at(picked.to);
    return Math.min(from.row, from.column, to.row, to.column) < 0 ? null : { from, to };
  }, [columns, find, on, picked]);
  const active = useMemo(() => (spots ? { row: spots.from.row, column: columns[spots.from.column].id } : null), [columns, spots]);
  const range = useMemo<CellRange | null>(
    () => spots && { top: Math.min(spots.from.row, spots.to.row), bottom: Math.max(spots.from.row, spots.to.row), left: Math.min(spots.from.column, spots.to.column), right: Math.max(spots.from.column, spots.to.column) },
    [spots],
  );
  const editing = useMemo<Editing | null>(() => {
    if (!open || !on) return null;
    const row = find(open);
    return row < 0 || !columns.some(({ id }) => id === open.column) ? null : { ...open, row };
  }, [columns, find, on, open]);

  // Other rows or another order: the cells between the two ends are others now.
  const seen = useRef(view);
  useEffect(() => {
    if (seen.current === view) return;
    seen.current = view;
    setPicked(null);
    setOpen(null);
  }, [view]);

  const live = useRef({ ...given, editable, on, spots, active, range, editing });
  live.current = { ...given, editable, on, spots, active, range, editing };

  const actions = useMemo(() => {
    const now = () => live.current;
    const say = (next: Notice | null): void => {
      if (here.current) setNotice(next);
    };
    const columnAt = (id: string) => now().columns.find((column) => column.id === id);
    const canEdit = (row: number, id: string) => {
      const found = now().rowAt(row);
      return now().editable && found !== undefined && allows(columnAt(id)?.source, found);
    };
    const allows = (column: DataGridColumn<Row> | undefined, row: Row) => (typeof column?.editable === 'function' ? column.editable(row) : !!column?.editable);
    const place = ({ row, column }: CellSpot): Place => ({ row, column, key: now().keyAt(row) });

    const select = (from: CellSpot | null, to?: CellSpot, show: CellSpot | null | undefined = to ?? from) => {
      if (!from || !now().on || !now().count) return setPicked(null);
      const inside = ({ row, column }: CellSpot) => ({ column, row: Math.max(0, Math.min(now().count - 1, Math.floor(row) || 0)) });
      const start = place(inside(from));
      setPicked({ from: start, to: to ? place(inside(to)) : start });
      if (show) setReveal({ ...inside(show) });
    };

    const write = (changes: readonly CellChange[], source: ChangeSource, step: readonly CellChange[] = changes) => {
      const { options: { onChange }, hold, release, onWrite, labels } = now();
      if (!changes.length || !onChange) return;
      if (source !== 'undo' && source !== 'redo') {
        past.current = [...past.current, step].slice(-STEPS);
        future.current = [];
      }
      setSteps((steps) => steps + 1);
      onWrite();
      const failed = (error: unknown) => {
        const others = (steps: (readonly CellChange[])[]) => steps.filter((each) => each !== step);
        // As if it had never been: undoing it would write what is there already.
        past.current = others(past.current);
        future.current = others(future.current);
        if (source === 'undo') past.current.push(step);
        if (source === 'redo') future.current.push(step);
        if (!here.current) return;
        setSteps((steps) => steps + 1);
        const reason = (typeof error === 'string' ? error : (error as Error | undefined)?.message) || labels.error;
        const again = () => {
          say(null);
          if (source === 'undo') undo(step);
          else if (source === 'redo') redo(step);
          else write(changes, source);
        };
        say({ bad: true, text: fill(labels.notSaved, { reason }), retry: again });
      };
      let answer: void | Promise<unknown>;
      try {
        answer = onChange(changes, source);
      } catch (error) {
        return failed(error);
      }
      if (!answer || typeof answer.then !== 'function') return;
      const mine = ++turn.current;
      hold(changes, mine);
      answer.then(
        () => here.current && release(changes, mine),
        (error) => {
          if (here.current) release(changes, mine);
          failed(error);
        },
      );
    };

    /** Reads and checks values. What does not fit is left out and counted. */
    const compile = (targets: readonly Target[]) => {
      const { labels, locale, rowAt, count: rows } = now();
      const changes: CellChange[] = [];
      let left = 0;
      let reason: string | undefined;
      const samples = new Map<string, unknown>();
      const sampleOf = (column: DataGridColumn<Row>) => () => {
        if (samples.has(column.id)) return samples.get(column.id);
        let found: unknown;
        for (let index = 0; index < Math.min(rows, 1000) && isEmpty(found); index++) { const row = rowAt(index); if (row !== undefined) found = rawOf(column, row); }
        samples.set(column.id, found);
        return found;
      };
      for (const { row, key, column, put } of targets) {
        const before = rawOf(column, row);
        let read: Read;
        if (!allows(column, row)) read = { error: labels.readOnly };
        else read = 'text' in put ? readCell(column, row, put.text, { locale, labels, sample: sampleOf(column) }) : put;
        const wrong = 'error' in read ? read.error : alikeValues(before, read.value) ? undefined : refusal(column, row, read.value, labels);
        if (wrong !== undefined) {
          left++;
          reason = reason ?? wrong;
        } else if ('value' in read && !alikeValues(before, read.value)) changes.push({ rowKey: key, columnId: column.id, before, after: read.value });
      }
      return { changes, left, reason };
    };
    const run = (targets: readonly Target[], source: ChangeSource, lost = 0) => {
      const { labels } = now();
      const { changes, left, reason } = compile(targets);
      const words = [left > 0 && `${fill(labels.cellsSkipped, { count: left })}. ${reason}`, lost > 0 && fill(labels.noRoom, { count: lost })].filter(Boolean);
      say(words.length ? { text: words.join('. '), bad: true } : null);
      write(changes, source);
    };
    /** The cells of a range, or `null` with a reason on the screen. */
    const cellsOf = ({ top, bottom, left, right }: CellRange, put: (row: number, column: number) => Target['put'] | undefined): Target[] | null => {
      const { columns: all, rowAt, keyAt: keyOf, labels } = now();
      if ((bottom - top + 1) * (right - left + 1) > MOST) return say({ text: labels.tooMany, bad: true }), null;
      const targets: Target[] = [];
      for (let index = top; index <= bottom; index++) {
        const row = rowAt(index);
        const key = keyOf(index);
        if (row === undefined || key === undefined) return say({ text: labels.notLoaded, bad: true }), null;
        for (let at = left; at <= right; at++) {
          const value = put(index, at);
          if (value) targets.push({ row, key, column: all[at].source, put: value });
        }
      }
      return targets;
    };

    const copy = async (): Promise<boolean> => {
      const { range: area, columns: all, options: { clipboard }, labels, locale } = now();
      if (!area) return false;
      const wide = area.right - area.left + 1;
      const targets = cellsOf(area, () => ({ value: null }));
      if (!targets) return false;
      const texts: string[][] = [];
      const values: unknown[][] = [];
      targets.forEach(({ row, column }, index) => {
        if (index % wide === 0) {
          texts.push([]);
          values.push([]);
        }
        texts[texts.length - 1].push(plainText(column, row, locale));
        values[values.length - 1].push(rawOf(column, row));
      });
      const text = toTable(texts);
      copied = { text, values, types: all.slice(area.left, area.right + 1).map(({ source }) => typeOf(source)) };
      try {
        await clipboard?.write(text);
      } catch {
        say({ text: labels.copyFailed, bad: true });
        return false;
      }
      say({ text: fill(labels.copied, { count: targets.length }) });
      return true;
    };
    const clear = (source: 'clear' | 'cut' = 'clear', area = now().range) => {
      if (!area) return;
      // An empty text where there was one: an app that expects a text gets one.
      const targets = cellsOf(area, (index, at) => {
        const value = rawOf(now().columns[at].source, now().rowAt(index)!);
        return isEmpty(value) ? undefined : { value: typeof value === 'string' && typeOf(now().columns[at].source) === 'text' ? '' : null };
      });
      if (targets) run(targets, source);
    };

    const pasteText = async (text: string) => {
      const { range: area, columns: all, count: rows, rowAt, keyAt: keyOf, options: { onAddRows, rowKey }, labels } = now();
      if (!area) return;
      if (!text) return say({ text: labels.nothingToPaste });
      const same = (a: string) => a.replace(/\r\n?/g, '\n').replace(/\n$/, '');
      const own = copied && same(copied.text) === same(text) ? copied : null;
      const cells = fromTable(text);
      const high = cells.length;
      const wide = cells[0].length;
      const tall = area.bottom - area.top + 1;
      const broad = area.right - area.left + 1;
      // One value fills the whole selection, and a pattern repeats where it fits.
      const lines = tall % high ? high : tall;
      const across = broad % wide ? wide : broad;
      if (lines * across > MOST) return say({ text: labels.tooMany, bad: true });
      const right = Math.min(all.length, area.left + across) - 1;
      const fits = Math.min(lines, rows - area.top);
      let fresh: readonly Row[] = [];
      if (fits < lines && onAddRows) {
        try {
          fresh = (await onAddRows(lines - fits)) ?? [];
        } catch (error) {
          return say({ bad: true, text: fill(labels.notSaved, { reason: (error as Error | undefined)?.message || labels.error }) });
        }
        if (fresh.some((row) => !rowKey && keyOfRow(row, -1) === -1)) throw new Error(`${PREFIX}: the rows from onAddRows need an id, a key, or rowKey.`);
      }
      const targets: Target[] = [];
      for (let line = 0; line < fits + fresh.length && line < lines; line++) {
        const row = line < fits ? rowAt(area.top + line) : fresh[line - fits];
        const key = line < fits ? keyOf(area.top + line) : keyOfRow(fresh[line - fits], -1, rowKey);
        if (row === undefined || key === undefined) return say({ text: labels.notLoaded, bad: true });
        for (let at = area.left; at <= right; at++) {
          const column = all[at].source;
          const from = (at - area.left) % wide;
          const put = own && own.types[from] === typeOf(column) ? { value: own.values[line % high][from] } : { text: cells[line % high][from] };
          targets.push({ row, key, column, put });
        }
      }
      run(targets, 'paste', lines - fits - fresh.length);
      if (fits) select({ row: area.top, column: all[area.left].id }, { row: area.top + fits - 1, column: all[right].id }, null);
    };
    const paste = async () => {
      const { options: { clipboard }, labels } = now();
      let text = copied?.text ?? '';
      try {
        if (clipboard) text = await clipboard.read();
      } catch {
        return say({ text: labels.pasteFailed, bad: true });
      }
      await pasteText(text);
    };

    const copyInto = (way: 'down' | 'across') => {
      const { range: area, columns: all, rowAt, locale } = now();
      if (!area) return;
      const targets = cellsOf(area, (index, at) => {
        if (way === 'down' ? index === area.top : at === area.left) return undefined;
        const row = rowAt(way === 'down' ? area.top : index)!;
        const from = all[way === 'down' ? at : area.left].source;
        return typeOf(from) === typeOf(all[at].source) ? { value: rawOf(from, row) } : { text: plainText(from, row, locale) };
      });
      if (targets) run(targets, 'fill');
    };

    const turned = (changes: readonly CellChange[]) => changes.map((change) => ({ ...change, before: change.after, after: change.before })).reverse();
    const show = (changes: readonly CellChange[]) => {
      const { count: rows, keyAt: keyOf, columns: all, remote: far } = now();
      const [first] = changes;
      if (!first || !all.some(({ id }) => id === first.columnId)) return;
      for (let index = 0; index < (far ? Math.min(rows, MOST) : rows); index++) if (keyOf(index) === first.rowKey) return select({ row: index, column: first.columnId });
    };
    function undo(step = past.current[past.current.length - 1]) {
      if (!step || !past.current.includes(step)) return;
      past.current = past.current.filter((each) => each !== step);
      future.current = [...future.current, step];
      write(turned(step), 'undo', step);
      show(step);
    }
    function redo(step = future.current[future.current.length - 1]) {
      if (!step || !future.current.includes(step)) return;
      future.current = future.current.filter((each) => each !== step);
      past.current = [...past.current, step];
      write(step, 'redo', step);
      show(step);
    }

    const edit = (text?: string, spot = now().active) => {
      if (!spot) return;
      const column = columnAt(spot.column)?.source;
      const row = now().rowAt(spot.row);
      if (!column || row === undefined) return;
      if (!canEdit(spot.row, spot.column)) return say({ text: now().labels.readOnly });
      if (typeOf(column) === 'boolean' && !column.parse) return run([{ row, key: now().keyAt(spot.row)!, column, put: { value: !rawOf(column, row) } }], 'edit');
      const kind = typeOf(column) === 'select' ? 'choice' : typeOf(column) === 'date' && text === undefined ? 'day' : 'text';
      draft.current = text ?? plainText(column, row, now().locale);
      say(null);
      setOpen({ ...place(spot), kind, text: draft.current, turn: ++turn.current });
    };
    const step = (way: Way, spot: CellSpot, onward: boolean) => {
      const { columns: all, count: rows } = now();
      let row = spot.row + (way === 'down' ? 1 : way === 'up' ? -1 : 0);
      let at = all.findIndex(({ id }) => id === spot.column) + (way === 'next' ? 1 : way === 'back' ? -1 : 0);
      // After the last column comes the next row.
      if (at >= all.length) [row, at] = [row + 1, 0];
      if (at < 0) [row, at] = [row - 1, all.length - 1];
      if (row < 0 || row >= rows) return setOpen(null);
      const next = { row, column: all[at].id };
      select(next);
      const { source } = all[at];
      // The keyboard stays for the next text, and goes for everything else.
      if (onward && canEdit(row, next.column) && ['text', 'number'].includes(typeOf(source))) edit(undefined, next);
      else setOpen(null);
    };
    const commit = (way?: Way, leave = false): boolean => {
      const { editing: cell, labels } = now();
      if (!cell || cell.kind !== 'text') return true;
      const row = now().rowAt(cell.row);
      const column = columnAt(cell.column)?.source;
      const key = now().keyAt(cell.row);
      if (row === undefined || !column || key === undefined) return setOpen(null), true;
      // Untouched text is no change, also when it cannot be read back.
      const targets = draft.current === plainText(column, row, now().locale) ? [] : [{ row, key, column, put: { text: draft.current } }];
      const { changes, reason } = compile(targets);
      if (reason && !leave) {
        setOpen((old) => old && { ...old, error: reason });
        return false;
      }
      now().editing = null;
      if (reason) say({ bad: true, text: fill(labels.notChanged, { reason }) });
      write(changes, 'edit');
      if (way) step(way, cell, true);
      else setOpen(null);
      return !reason;
    };
    const choose = (value: unknown) => {
      const { editing: cell } = now();
      const row = cell ? now().rowAt(cell.row) : undefined;
      const column = cell && columnAt(cell.column)?.source;
      setOpen(null);
      if (!cell || row === undefined || !column) return;
      run([{ row, key: now().keyAt(cell.row)!, column, put: typeOf(column) === 'date' && typeof value === 'string' ? { text: value } : { value } }], 'edit');
    };

    return {
      select: (from: CellSpot | null, to?: CellSpot) => select(from, to),
      selectQuietly: (from: CellSpot, to: CellSpot) => select(from, to, null),
      selectRow: () => {
        const { range: area, columns: all } = now();
        if (area) select({ row: area.top, column: all[0].id }, { row: area.bottom, column: all[all.length - 1].id }, null);
      },
      selectColumn: () => {
        const { range: area, columns: all, count: rows } = now();
        if (area) select({ row: 0, column: all[area.left].id }, { row: rows - 1, column: all[area.right].id }, null);
      },
      move: (rows: number, across: number, extend = false) => {
        const { spots: at, columns: all } = now();
        if (!at) return;
        const { row, column } = extend ? at.to : at.from;
        const next = { row: Math.max(0, row + rows), column: all[Math.max(0, Math.min(all.length - 1, column + across))].id };
        if (extend) select({ row: at.from.row, column: all[at.from.column].id }, next);
        else select(next);
      },
      canEdit, copy, pasteText, paste, choose, commit, undo: () => undo(), redo: () => redo(),
      cut: async () => {
        const area = now().range;
        if (await copy()) clear('cut', area);
      },
      clear: () => clear(),
      fill: copyInto,
      setValue: (index: number, id: string, value: unknown) => {
        const row = now().rowAt(index);
        const column = columnAt(id)?.source;
        if (row !== undefined && column) run([{ row, key: now().keyAt(index)!, column, put: { value } }], 'edit');
      },
      edit: (text?: string) => edit(text),
      cancel: () => setOpen(null),
      dismiss: () => setNotice(null),
    };
  }, []);

  return { on, editable, active, range, editing, notice, reveal, draft, canUndo: past.current.length > 0, canRedo: future.current.length > 0, ...actions };
}

export const typeOf = <Row>(column: DataGridColumn<Row>) => column.type ?? 'text';
