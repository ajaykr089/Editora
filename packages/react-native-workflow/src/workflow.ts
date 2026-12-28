import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo } from 'react-native';
import type { WorkflowCanvasProps, WorkflowCanvasRef } from './canvas';
import { CARD, type Point, type Size } from './geometry';
import { failing, Options, settingOf, valuesFor, type SelectField, type WorkflowKnownValue, type WorkflowOptions } from './fields';
import { fill, LABELS, type WorkflowLabels } from './labels';
import { addNote, addStep, connect, copy, findIssues, fitGroups, group, groupsOf, leaveGroup, paste, readCopy, remove, rulesOf, setDisabled, tidy, titleOf, type Made, type Place, type Rules } from './model';
import { useSame } from './same';
import { Store } from './store';
import type { WorkflowChange, WorkflowEdge, WorkflowErrorHandling, WorkflowGraph, WorkflowIssue, WorkflowNode, WorkflowNote, WorkflowSelection, WorkflowStepType, WorkflowValue } from './types';

export interface UseWorkflowOptions {
  /** The workflow, when your app keeps it: put what `onChange` gives back in here at once. */
  value?: WorkflowGraph;
  /** The workflow at the start, when it is kept in here. */
  defaultValue?: WorkflowGraph;
  onChange?: (graph: WorkflowGraph, change: WorkflowChange) => void;
  /** Keep them outside of your component. */
  stepTypes?: readonly WorkflowStepType[];
  onSelect?: (selection: WorkflowSelection | null) => void;
  canConnect?: (from: WorkflowNode, to: WorkflowNode) => boolean;
  readOnly?: boolean;
  labels?: Partial<WorkflowLabels>;
  nodeSize?: Size;
  snap?: number;
  errorHandling?: boolean;
  /** Look for problems. Default true. */
  validation?: boolean;
  /** `{{ value }}` is checked in every text setting, not only where the setting says so. */
  expressions?: boolean;
  /** Values every step can use, besides those of earlier steps. */
  values?: readonly WorkflowValue[];
  /** Problems you found yourself, such as those your server tells. */
  issues?: readonly WorkflowIssue[];
}
/** Where a new step goes. Left out: after the selected step, into the selected line, or in the middle of the screen. */
export type WorkflowPlace = { after: string } | { line: string } | { from: string; at: Point; isError?: boolean } | { at: Point };

export interface Workflow {
  graph: WorkflowGraph;
  selection: WorkflowSelection | null;
  select(selection: WorkflowSelection | null): void;
  selectAll(): void;
  isSelecting: boolean;
  setSelecting(isSelecting: boolean): void;
  issues: readonly WorkflowIssue[];
  canUndo: boolean;
  canRedo: boolean;
  undo(): void;
  redo(): void;
  /** Adds a step of a type, selects and shows it. Gives its id, or `null` when it may not be there. */
  addStep(type: string, place?: WorkflowPlace): string | null;
  addNote(text?: string, at?: Point): string | null;
  connect(from: string, to: string): boolean;
  updateStep(id: string, change: Partial<Omit<WorkflowNode, 'id'>>): void;
  updateLine(id: string, change: Partial<Omit<WorkflowEdge, 'id' | 'from' | 'to'>>): void;
  updateNote(id: string, change: Partial<Omit<WorkflowNote, 'id'>>): void;
  /** Keeps one setting of a step; `undefined` takes it out. */
  setConfig(id: string, key: string, value: unknown): void;
  /** What happens when a step fails: `{ retries: 2 }`, `{ then: 'branch' }`. The rest stays. */
  setErrorHandling(id: string, change: Partial<WorkflowErrorHandling>): void;
  /** What `{{ }}` can stand for in a step: what the steps before it make, the nearest first, and your `values`. */
  valuesFor(id: string): WorkflowKnownValue[];
  /** The options of a `select`, with those that were fetched. */
  optionsFor(id: string, key: string): WorkflowOptions;
  /** Fetches them, unless they are there. The settings do so when they are opened. */
  loadOptions(id: string, key: string): void;
  /** Forgets all fetched options, when your data has changed. */
  reloadOptions(): void;
  /** All text settings take `{{ values }}`, unless they say otherwise. */
  expressions: boolean;
  /** Removes what is selected, or what is given. */
  remove(what?: WorkflowSelection): void;
  duplicate(steps?: readonly string[]): void;
  setDisabled(isDisabled: boolean, steps?: readonly string[]): void;
  tidy(): void;
  /** Puts a frame with a title around steps. Gives its id, which is that of a note. */
  group(title?: string, steps?: readonly string[]): string | null;
  /** Takes steps out of their groups; they stay where they are. To take a group away and keep its steps, remove its note. */
  leaveGroup(steps?: readonly string[]): void;
  /** Shows a group as one card, or all of it. */
  setFolded(id: string, isFolded: boolean): void;
  /** The group a step is in. */
  groupOf(step: string): WorkflowNote | null;
  /** Copies steps for `paste`, also in another workflow of this app. Gives the text, for the clipboard of the phone. */
  copy(steps?: readonly string[]): string | null;
  /** Adds what was copied last, or a text from the clipboard. Says whether there was something in it. */
  paste(text?: string): boolean;
  canPaste: boolean;
  /** The name of a step as it is shown. */
  titleOf(id: string): string;
  canvas: RefObject<WorkflowCanvasRef>;
  /** For `<WorkflowCanvas {...workflow.canvasProps} />`. */
  canvasProps: WorkflowCanvasProps & { ref: RefObject<WorkflowCanvasRef> };
}

const EMPTY: WorkflowGraph = { nodes: [], edges: [] };
/** What was copied last, for all workflows of the app. */
let clip: string | null = null;
/** Without the names that have no value. */
const filled = <T extends object>(of: T): T => Object.fromEntries(Object.entries(of).filter(([, value]) => value !== undefined)) as T;
const say = (text: string) => AccessibilityInfo.announceForAccessibility(text);

/** A workflow and all that can be done with it: for a toolbar of your own around `<WorkflowCanvas>`. */
export function useWorkflow(options: UseWorkflowOptions = {}): Workflow {
  const { value, defaultValue, stepTypes, readOnly = false, labels, nodeSize = CARD, snap = 4, errorHandling = false, validation = true, expressions = false, values, issues: given } = options;
  const latest = useRef(options);
  const [, setTurn] = useState(0);
  const [isSelecting, setSelecting] = useState(false);
  const [store] = useState(() => new Store(value ?? defaultValue ?? EMPTY));
  const [fetched] = useState(() => new Options());
  const canvas = useRef<WorkflowCanvasRef>(null);

  const words = useSame({ ...LABELS, ...labels });
  const size = useSame(nodeSize);
  const types = useSame(stepTypes);
  const known = useSame(values);
  const extra = useSame(given);
  const rules = useMemo<Rules>(() => rulesOf({ stepTypes: types, labels: words, size, snap, errorHandling, canConnect: (from, to) => latest.current.canConnect?.(from, to) !== false }), [types, words, size, snap, errorHandling]);
  const now = useRef(rules);
  const shared = useRef(known);
  const isMounted = useRef(false);

  useLayoutEffect(() => {
    latest.current = options;
    now.current = rules;
    shared.current = known;
    const { selection } = store;
    if (!value || !store.accept(value)) return;
    setTurn((turn) => turn + 1);
    if (store.selection !== selection) options.onSelect?.(store.selection);
  });
  // Before the effects of what is drawn in it: settings ask for their options at once.
  useLayoutEffect(() => {
    isMounted.current = true;
    store.tell = fetched.tell = () => void (isMounted.current && setTurn((turn) => turn + 1));
    store.onChange = (graph, change) => latest.current.onChange?.(graph, change);
    return () => void (isMounted.current = false);
  }, [store, fetched]);

  const graph = value ?? store.graph;
  const { turn } = fetched;
  const optionsOf = useMemo(
    () => (node: WorkflowNode, field: SelectField) => {
      const { status, options: all } = fetched.get(node, field);
      return status === 'ready' ? all : null;
    },
    // Another one when there is something new, so problems are looked for again.
    [fetched, turn],
  );
  const issues = useMemo(() => [...(validation ? findIssues(graph, rules, { expressions, values: known, optionsOf }) : []), ...(extra ?? [])], [graph, rules, validation, expressions, known, extra, optionsOf]);

  const actions = useMemo(() => {
    const isOff = () => !!latest.current.readOnly;
    const select = (selection: WorkflowSelection | null) => {
      store.select(selection);
      latest.current.onSelect?.(store.selection);
    };
    /** Changes the workflow and selects something else in it. */
    const change = (made: WorkflowGraph, about: WorkflowChange, selection?: WorkflowSelection | null) => {
      const next = fitGroups(made, now.current);
      const before = store.selection;
      if (!isOff()) store.change(next, about);
      if (!isOff() && selection !== undefined) select(selection);
      else if (store.selection !== before) latest.current.onSelect?.(store.selection);
    };
    const steps = (which?: readonly string[]) => which ?? (store.selection?.kind === 'step' ? store.selection.ids : []);
    const name = (id: string) => {
      const node = store.graph.nodes.find((one) => one.id === id);
      return node ? titleOf(node, now.current) : '';
    };
    const added = (made: Made | null) => {
      if (!made || isOff()) return null;
      change(made.graph, { kind: 'add', ids: [made.id] }, { kind: 'step', ids: [made.id] });
      canvas.current?.reveal(made.id);
      say(fill(now.current.labels.added, { step: name(made.id) }));
      return made.id;
    };
    const travel = (go: () => boolean, word: string) => {
      if (isOff()) return;
      const before = store.selection;
      if (go()) say(word);
      if (store.selection !== before) latest.current.onSelect?.(store.selection);
    };
    const put = (text: string, to: Parameters<typeof paste>[2]): boolean => {
      const made = isOff() ? null : paste(store.graph, text, to, now.current);
      if (!made) return false;
      change(made.graph, { kind: 'add', ids: made.ids }, { kind: 'step', ids: made.ids });
      canvas.current?.reveal(made.ids[0]);
      say(fill(now.current.labels.added, { step: made.ids.length > 1 ? fill(now.current.labels.someSteps, { count: made.ids.length }) : name(made.ids[0]) }));
      return true;
    };
    const update = <K extends 'nodes' | 'edges' | 'notes'>(kind: K, id: string, more: object) => {
      const items = (store.graph[kind] ?? []) as { id: string }[];
      if (items.some((item) => item.id === id)) change({ ...store.graph, [kind]: items.map((item) => (item.id === id ? filled({ ...item, ...more, id }) : item)) }, { kind: 'update', ids: [id] });
    };
    const find = (id: string) => store.graph.nodes.find((node) => node.id === id);
    const selectOf = (id: string, key: string): [WorkflowNode, SelectField] | null => {
      const node = find(id);
      const field = node && now.current.types.get(node.type)?.fields?.find((one): one is SelectField => one.kind === 'select' && one.key === key);
      return node && field ? [node, field] : null;
    };
    return {
      select,
      selectAll: () => select({ kind: 'step', ids: store.graph.nodes.map(({ id }) => id) }),
      setSelecting,
      undo: () => travel(() => store.undo(), now.current.labels.undo),
      redo: () => travel(() => store.redo(), now.current.labels.redo),
      addStep: (type: string, place?: WorkflowPlace) => {
        const { selection } = store;
        const own: Place =
          place ??
          (selection?.kind === 'step' && selection.ids.length === 1
            ? { after: selection.ids[0] }
            : selection?.kind === 'line'
              ? { line: selection.ids[0] }
              : { at: canvas.current?.getCenter() ?? { x: 0, y: 0 } });
        return added(addStep(store.graph, type, own, now.current));
      },
      addNote: (text = '', at?: Point) => {
        if (isOff()) return null;
        const { x, y } = canvas.current?.getCenter() ?? { x: 100, y: 60 };
        const { graph: next, id } = addNote(store.graph, at ?? { x: x - 100, y: y - 60 }, now.current);
        change({ ...next, notes: next.notes!.map((note) => (note.id === id ? { ...note, text } : note)) }, { kind: 'add', ids: [id] }, { kind: 'note', ids: [id] });
        return id;
      },
      connect: (from: string, to: string) => {
        const made = isOff() ? null : connect(store.graph, from, to, now.current);
        if (made) change(made.graph, { kind: 'connect', ids: [made.id] });
        return !!made;
      },
      updateStep: (id: string, more: object) => update('nodes', id, more),
      setConfig: (id: string, key: string, value: unknown) => {
        const node = find(id);
        if (node && !Object.is(settingOf(node, key), value)) update('nodes', id, { config: filled({ ...node.config, [key]: value }) });
      },
      setErrorHandling: (id: string, more: Partial<WorkflowErrorHandling>) => {
        const node = find(id);
        if (node) update('nodes', id, { onError: failing(node, more) });
      },
      valuesFor: (id: string) => valuesFor(store.graph, id, now.current, shared.current),
      optionsFor: (id: string, key: string): WorkflowOptions => {
        const found = selectOf(id, key);
        return found ? fetched.get(...found) : { status: 'ready', options: [] };
      },
      loadOptions: (id: string, key: string) => {
        const found = selectOf(id, key);
        if (found) fetched.load(...found, store.graph);
      },
      reloadOptions: () => fetched.drop(),
      updateLine: (id: string, more: object) => update('edges', id, more),
      updateNote: (id: string, more: object) => update('notes', id, more),
      remove: (what = store.selection ?? undefined) => {
        if (!what?.ids.length || isOff()) return;
        const { labels: own } = now.current;
        const gone = what.kind === 'line' ? own.line : what.kind === 'note' ? own.note : what.ids.length > 1 ? fill(own.someSteps, { count: what.ids.length }) : name(what.ids[0]);
        change(remove(store.graph, what, now.current), { kind: what.kind === 'line' ? 'disconnect' : 'remove', ids: what.ids });
        say(fill(own.deleted, { step: gone }));
      },
      duplicate: (which?: readonly string[]) => {
        const text = copy(store.graph, steps(which));
        if (text) put(text, { by: 24 });
      },
      setDisabled: (isDisabled: boolean, which?: readonly string[]) => {
        const ids = [...steps(which)];
        const next = setDisabled(store.graph, ids, isDisabled);
        if (next.nodes.some((node, at) => node !== store.graph.nodes[at])) change(next, { kind: 'update', ids });
      },
      tidy: () => {
        change(tidy(store.graph, now.current), { kind: 'layout', ids: store.graph.nodes.map(({ id }) => id) });
      },
      group: (title = '', which?: readonly string[]) => {
        const made = isOff() ? null : group(store.graph, steps(which), title, now.current);
        if (!made) return null;
        change(made.graph, { kind: 'update', ids: [made.id] }, { kind: 'note', ids: [made.id] });
        say(fill(now.current.labels.grouped, { count: groupsOf(made.graph).get(made.id)!.steps.length }));
        return made.id;
      },
      leaveGroup: (which?: readonly string[]) => {
        const ids = [...steps(which)];
        const next = leaveGroup(store.graph, ids, now.current);
        if (next !== store.graph) change(next, { kind: 'update', ids });
      },
      setFolded: (id: string, isFolded: boolean) => {
        if (groupsOf(store.graph).has(id)) update('notes', id, { folded: isFolded || undefined });
      },
      groupOf: (step: string) => [...groupsOf(store.graph).values()].find((one) => one.steps.includes(step))?.note ?? null,
      copy: (which?: readonly string[]) => {
        const text = copy(store.graph, steps(which));
        if (text) {
          clip = text;
          store.tell();
        }
        return text;
      },
      paste: (text = clip ?? '') => {
        const data = readCopy(text);
        if (!data) return false;
        const here = new Set(store.graph.nodes.map(({ id }) => id));
        // Beside the steps it was copied from, or in the middle of the screen of another workflow.
        const isHere = data.nodes.some(({ id }) => here.has(id));
        return put(text, isHere || !canvas.current ? { by: 24 } : { at: canvas.current.getCenter() });
      },
      titleOf: name,
      change,
    };
  }, [store, fetched]);

  const { change, ...own } = actions;
  const { selection } = store;
  return {
    ...own,
    graph,
    selection,
    isSelecting,
    issues,
    expressions,
    canUndo: !readOnly && store.past.length > 0,
    canRedo: !readOnly && store.future.length > 0,
    canPaste: clip !== null,
    canvas,
    canvasProps: { ref: canvas, graph, selection, isSelecting, issues, stepTypes: types, onSelect: own.select, onChange: change, canConnect: options.canConnect, readOnly, labels: words, nodeSize: size, snap, errorHandling },
  };
}
