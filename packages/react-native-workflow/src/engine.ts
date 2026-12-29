import { along, away, bounds, curveOf, edgePull, fitted, fromRoute, grow, holds, keepNear, middle, overlap, routeEdge, routeErrorEdge, seen, toCanvas, union, zoomAround, type Curve, type Point, type Rect, type Size, type Viewport } from './geometry';
import { branchesOnError, connect, fitGroups, foldedOf, frameOf, groupsOf, HEAD, move, noteRect, rectOf, remove, titleOf, type GroupOf, type Rules } from './model';
import { isSameStep, isTaken, lineOf, lookOf, stepOf, type WorkflowRunLook, type WorkflowRunStatus } from './run';
import type { WorkflowChange, WorkflowDetail, WorkflowEdge, WorkflowGraph, WorkflowIcon, WorkflowIssue, WorkflowNode, WorkflowNote, WorkflowRun, WorkflowSelection, WorkflowTone } from './types';

/** Moves the canvas on the screen. The real one hands it to the native side, which goes on when JavaScript is busy. */
export interface Driver {
  set(view: Viewport): void;
  /** Tells `track` where it is on the way, and `done` when it arrived by itself. */
  glide(to: Viewport, duration: number, easing: (part: number) => number, done: () => void): void;
  /** Stops a glide and gives where that was, maybe later. */
  stop(at: (view: Viewport) => void): void;
}
export interface Clock {
  now(): number;
  after(run: () => void, time: number): () => void;
  frame(run: () => void): () => void;
}
export interface EngineProps {
  graph: WorkflowGraph;
  selection: WorkflowSelection | null;
  /** Taps add to what is selected, and a finger on empty canvas draws a frame around more. */
  isSelecting: boolean;
  readOnly: boolean;
  minZoom: number;
  maxZoom: number;
  rules: Rules;
  issues?: readonly WorkflowIssue[];
  /** How a run went, in place of what the steps are. */
  run?: WorkflowRun | null;
  /** The steps of the run that wait for an answer. */
  waiting?: readonly string[];
  /** Lines are round, not made of right angles. */
  isCurved?: boolean;
  /** A step goes with the first pull, without being held or selected before. */
  isQuick?: boolean;
  /** Cards are drawn from right to left. */
  isMirrored?: boolean;
  onSelect?: (selection: WorkflowSelection | null) => void;
  /** What is selected was tapped again. */
  onOpen?: (selection: WorkflowSelection) => void;
  /** The plus on the selected line was tapped. */
  onAddToLine?: (id: string) => void;
  /** A line ended where there is no step. */
  onDropLine?: (drop: WorkflowDrop) => void;
  onChange?: (graph: WorkflowGraph, change: WorkflowChange) => void;
  onViewportChange?: (view: Viewport) => void;
}
export interface WorkflowDrop {
  /** The step the line comes from. */
  from: string;
  at: Point;
  isError: boolean;
}
export interface Finger extends Point {
  id: string | number;
  /** A pencil: as exact as a mouse, so it takes a step at once. */
  isPen?: boolean;
}
/** What a step looks like, wherever it is. The same object while it is moved. */
export interface Look {
  title: string;
  description: string;
  tone: WorkflowTone;
  icon: WorkflowIcon | null;
  kind: 'trigger' | 'step' | 'condition';
  isDisabled: boolean;
  /** Has a second port, for its error line. */
  hasErrorPort: boolean;
  issues: readonly WorkflowIssue[];
  /** How it went, when a run is shown. */
  run: WorkflowRunLook | null;
}
export interface NodeState extends Rect {
  node: WorkflowNode;
  look: Look;
  isSelected: boolean;
  isHeld: boolean;
  /** Whether the line that is drawn would end here, and may. */
  target: 'yes' | 'no' | null;
}
export interface NoteState extends Rect {
  note: WorkflowNote;
  isSelected: boolean;
  isHeld: boolean;
}
/** A group: a frame around its steps, or a card in their place. */
export interface GroupState extends Rect {
  note: WorkflowNote;
  steps: readonly string[];
  isFolded: boolean;
  isSelected: boolean;
  isHeld: boolean;
  /** Of a folded one, how the run went in it; the worst of it counts. */
  status: WorkflowRunStatus | null;
  /** Whether a step in a folded one has a problem. */
  problem: 'error' | 'warning' | null;
}
export interface LineState {
  edge: WorkflowEdge;
  route: Point[];
  /** With it, `route` is points on it. */
  curve: Curve | null;
  /** It follows something that is under the finger. */
  isMoving: boolean;
  isSelected: boolean;
  /** Whether the run went along it; `null` when no run is shown. */
  isTaken: boolean | null;
}
export interface Draft {
  route: Point[];
  isAllowed: boolean;
  isError: boolean;
}
type Kind = 'groups' | 'notes' | 'nodes' | 'edges';
const KINDS: readonly Kind[] = ['groups', 'notes', 'nodes', 'edges'];
/** What tells most about a folded group comes first. */
const WORST: readonly WorkflowRunStatus[] = ['error', 'waiting', 'running', 'warning', 'success', 'pending', 'skipped'];
/** The button that folds a group, from the side of its card or frame. */
const FOLD = 44;
const NONE: readonly WorkflowIssue[] = [];

/** A finger that moves less than this has not moved. */
const SLOP = 8;
const HOLD = 220;
/** Half of what a finger can hit, in points of the screen. */
const REACH = 22;
/** How near a line has to come to a step to end at it. */
const CATCH = 28;
/** How near a tap has to be to a line. */
const LINE = 16;
/** So near the middle of a port a tap means the step. */
const DOT = 9;
/** The fastest scrolling at an edge, in points per millisecond. */
const PULL = 0.7;
/** After so many milliseconds a fling has 1/e of its speed left. */
const SLOWS = 325;
/** What is drawn or taken away in one frame, so that no frame gets too long. */
const BATCH = 24;
/** So many small cards cost as much as one with text in it. */
const FULL = 3;
/** The least of it, on a slow phone. */
const FEW = 6;
/** So many that are out of sight may stay: they are soon needed again when one zooms in and out. */
const SPARE = 150;
const LOW = 0.42;
const HIGH = 0.5;

export interface Block {
  key: number;
  items: [string, WorkflowDetail][];
}
/** The most in one block. */
const ROOM = 20;
let blocks = 0;
/**
 * Puts what is drawn into views of a few each. Android looks at all children of a view for each one it draws, so 300 in
 * one view cost far more than 15 times 20. What is in a block stays in it, and a block without changes is the same object.
 */
function regroup(old: readonly Block[], drawn: ReadonlyMap<string, WorkflowDetail>): Block[] {
  const known = new Set<string>();
  const next = old.map((block): Block => {
    let isSame = true;
    const items: Block['items'] = [];
    for (const item of block.items) {
      const detail = drawn.get(item[0]);
      if (detail) {
        known.add(item[0]);
        items.push(detail === item[1] ? item : [item[0], detail]);
      }
      isSame &&= detail === item[1];
    }
    return isSame ? block : { key: block.key, items };
  });
  let at = 0;
  drawn.forEach((detail, id) => {
    if (known.has(id)) return;
    while (at < next.length && next[at].items.length >= ROOM) at += 1;
    const block = next[at];
    next[at] = block ? { key: block.key, items: [...block.items, [id, detail]] } : { key: (blocks += 1), items: [[id, detail]] };
  });
  return next.filter(({ items }) => items.length);
}

type Listener = () => void;
type Gesture =
  | { kind: 'wait'; finger: Finger; at: number; base: Viewport; hit: Hit; cancel: () => void }
  | { kind: 'pan'; id: Finger['id']; from: Point; base: Viewport; trail: { x: number; y: number; at: number }[] }
  | { kind: 'pinch'; ids: [Finger['id'], Finger['id']]; from: Point; spread: number; base: Viewport }
  | { kind: 'move'; id: Finger['id']; from: Point; at: Point }
  | { kind: 'connect'; id: Finger['id']; node: string; isError: boolean; at: Point }
  /** A frame around steps; `from` is on the canvas. */
  | { kind: 'frame'; id: Finger['id']; from: Point; at: Point; had: readonly string[] };
interface Hit {
  /** The step whose port is there. */
  port: string | null;
  isError: boolean;
  node: string | null;
  note: string | null;
}

export class Engine {
  view: Viewport = { x: 0, y: 0, zoom: 1 };
  size: Size = { width: 0, height: 0 };
  draft: Draft | null = null;
  /** The frame that selects what is in it. */
  frame: Rect | null = null;
  private listeners = new Map<string, Set<Listener>>();
  private nodes = new Map<string, WorkflowNode>();
  private edges = new Map<string, WorkflowEdge>();
  /** The lines of each step. */
  private lines = new Map<string, WorkflowEdge[]>();
  private notes = new Map<string, WorkflowNote>();
  groups = new Map<string, GroupOf>();
  /** The group of each step that is in one. */
  private groupOf = new Map<string, string>();
  /** Where nothing can be changed, folding is only for whoever looks. */
  private folds = new Map<string, boolean>();
  private groupStates = new Map<string, GroupState>();
  private issues = new Map<string, WorkflowIssue[]>();
  private picked: Record<WorkflowSelection['kind'], ReadonlySet<string>> = { step: new Set(), line: new Set(), note: new Set() };
  private states = new Map<string, NodeState>();
  private looks = new Map<string, Look>();
  private noteStates = new Map<string, NoteState>();
  private lineStates = new Map<string, LineState>();
  private held: { kind: 'step' | 'note'; ids: ReadonlySet<string>; x: number; y: number } | null = null;
  private target: { id: string; isAllowed: boolean } | null = null;
  private gesture: Gesture | null = null;
  private stopScroll: (() => void) | null = null;
  private isGliding = false;
  private extent: Rect | null = null;

  constructor(public props: EngineProps, private readonly driver: Driver, private readonly clock: Clock) {
    this.shown = { run: props.run, waiting: props.waiting };
    this.index(props.graph);
    this.sort(props.issues);
    this.pick(props.selection);
  }

  // What the views listen to.

  subscribe(key: string, listener: Listener): Listener {
    const own = this.listeners.get(key) ?? new Set();
    this.listeners.set(key, own.add(listener));
    return () => {
      own.delete(listener);
      if (!own.size && this.listeners.get(key) === own) this.listeners.delete(key);
    };
  }
  private tell(key: string): void {
    this.listeners.get(key)?.forEach((listener) => listener());
  }
  /** The same object until something about the step changes. */
  state(id: string): NodeState | null {
    const known = this.states.get(id);
    if (known) return known;
    const node = this.nodes.get(id);
    if (!node) return null;
    const isHeld = this.isHeld('step', id);
    const target = this.target?.id === id ? (this.target.isAllowed ? 'yes' : 'no') : null;
    const state: NodeState = { node, look: this.look(node), ...this.shift(rectOf(node, this.props.rules), isHeld), isSelected: this.picked.step.has(id), isHeld, target };
    this.states.set(id, state);
    return state;
  }
  private look(node: WorkflowNode): Look {
    const known = this.looks.get(node.id);
    if (known) return known;
    const { rules } = this.props;
    const { run, waiting } = this.shown;
    const type = rules.types.get(node.type);
    const isDisabled = !!node.disabled;
    const went = run ? lookOf(stepOf(run, node.id), !!waiting?.includes(node.id), rules.labels) : null;
    const look: Look = {
      title: titleOf(node, rules),
      description: went ? lineOf(went) : isDisabled ? rules.labels.turnedOff : node.description ?? type?.description ?? '',
      tone: node.tone ?? type?.tone ?? 'gray',
      icon: node.icon ?? type?.icon ?? null,
      kind: type?.kind ?? 'step',
      isDisabled,
      hasErrorPort: branchesOnError(node, rules),
      issues: (!went && this.issues.get(node.id)) || NONE,
      run: went,
    };
    this.looks.set(node.id, look);
    return look;
  }
  noteState(id: string): NoteState | null {
    const known = this.noteStates.get(id);
    if (known) return known;
    const note = this.notes.get(id);
    if (!note) return null;
    const isHeld = this.isHeld('note', id);
    const state: NoteState = { note, ...this.shift(noteRect(note), isHeld), isSelected: this.picked.note.has(id), isHeld };
    this.noteStates.set(id, state);
    return state;
  }
  isFolded(id: string): boolean {
    return (this.props.readOnly ? this.folds.get(id) : undefined) ?? !!this.groups.get(id)?.note.folded;
  }
  /** The folded group a step is in. */
  private foldOf(id: string): string | null {
    const group = this.groupOf.get(id);
    return group !== undefined && this.isFolded(group) ? group : null;
  }
  groupState(id: string): GroupState | null {
    const known = this.groupStates.get(id);
    if (known) return known;
    const group = this.groups.get(id);
    if (!group) return null;
    const { note, steps } = group;
    const isFolded = this.isFolded(id);
    const states = steps.map((step) => this.state(step)!);
    const has = (test: (look: Look) => boolean) => isFolded && states.some(({ look }) => test(look));
    const state: GroupState = {
      note, steps, isFolded,
      ...(isFolded ? foldedOf(states, this.props.rules) : frameOf(states)),
      isSelected: this.picked.note.has(id),
      isHeld: steps.every((step) => this.isHeld('step', step)),
      status: WORST.find((status) => has(({ run }) => run?.status === status)) ?? null,
      problem: has(({ issues }) => issues.some(({ severity }) => severity !== 'warning')) ? 'error' : has(({ issues }) => issues.length > 0) ? 'warning' : null,
    };
    this.groupStates.set(id, state);
    return state;
  }
  /** What stands for a step on the canvas: itself, or the folded group it is in. */
  private place(id: string): Rect | null {
    const fold = this.foldOf(id);
    return fold === null ? this.state(id) : this.groupState(fold);
  }
  /** A step, or the folded group in its place. */
  viewOf(id: string): string {
    return this.foldOf(id) ?? id;
  }
  /** All steps that are not hidden, and the folded groups. */
  boxes(): { rect: Rect; status: WorkflowRunStatus | null; tone: WorkflowTone }[] {
    const steps = [...this.nodes.keys()].filter((id) => this.foldOf(id) === null).map((id) => this.state(id)!).map((state) => ({ rect: state, status: state.look.run?.status ?? null, tone: state.look.tone }));
    const groups = [...this.groups.keys()].filter((id) => this.isFolded(id)).map((id) => this.groupState(id)!).map((state) => ({ rect: state, status: state.status, tone: state.note.tone ?? 'gray' }));
    return [...steps, ...groups];
  }
  /** Whether it is on the canvas, and not in a folded group. */
  private isShown(kind: Kind, id: string): boolean {
    if (kind === 'nodes') return this.nodes.has(id) && this.foldOf(id) === null;
    if (kind === 'edges') return !!this.lineState(id);
    return kind === 'groups' ? this.groups.has(id) : this.notes.has(id) && !this.groups.has(id);
  }
  /** Shows what is in a group, or hides it. */
  toggle(id: string): void {
    const isFolded = !this.isFolded(id);
    if (this.props.readOnly) {
      this.folds.set(id, isFolded);
      this.refold([id]);
      return;
    }
    const { graph } = this.props;
    const notes = graph.notes?.map((note) => {
      if (note.id !== id) return note;
      const { folded: _, ...rest } = note;
      return isFolded ? { ...rest, folded: true } : rest;
    });
    this.change({ ...graph, notes }, { kind: 'update', ids: [id] });
  }
  /** Another set of steps is shown. */
  private refold(ids: readonly string[]): void {
    if (!ids.length) return;
    this.regrouped(ids.map((id) => [id, this.groups.get(id)?.steps ?? []]));
    this.extent = null;
    this.fill(true);
    this.tell('content');
  }
  private regrouped(groups: readonly (readonly [string, readonly string[]])[]): void {
    groups.forEach(([id]) => this.groupStates.delete(id));
    this.touched(groups.flatMap(([, steps]) => steps));
    this.touchedNotes(groups.map(([id]) => id));
  }
  lineState(id: string): LineState | null {
    const known = this.lineStates.get(id);
    if (known) return known;
    const edge = this.edges.get(id);
    const from = edge && this.place(edge.from);
    const to = edge && this.place(edge.to);
    // Within a folded group there is nothing to see.
    if (!from || !to || from === to) return null;
    const corners = (edge.onError ? routeErrorEdge : routeEdge)(from, to);
    const curve = this.props.isCurved ? curveOf(corners) : null;
    const state: LineState = { edge, route: curve ? along(curve) : corners, curve, isMoving: this.isHeld('step', edge.from) || this.isHeld('step', edge.to), isSelected: this.picked.line.has(id), isTaken: this.shown.run ? isTaken(this.shown.run, edge) : null };
    this.lineStates.set(id, state);
    return state;
  }
  route(id: string): Point[] | null {
    return this.lineState(id)?.route ?? null;
  }
  private isHeld(kind: 'step' | 'note', id: string): boolean {
    return this.held?.kind === kind && this.held.ids.has(id);
  }
  private shift(rect: Rect, isHeld: boolean): Rect {
    return isHeld ? { ...rect, x: rect.x + this.held!.x, y: rect.y + this.held!.y } : rect;
  }
  /** Lines from a step and to it, with the steps at their other ends. */
  around(id: string): Record<'out' | 'into', { edge: WorkflowEdge; title: string; step: string }[]> {
    const own = this.lines.get(id) ?? [];
    const { rules } = this.props;
    const list = (end: 'from' | 'to', other: 'from' | 'to') => own.filter((edge) => edge[end] === id).map((edge) => ({ edge, step: edge[other], title: titleOf(this.nodes.get(edge[other])!, rules) }));
    return { out: list('from', 'to'), into: list('to', 'from') };
  }
  /** Something about these changed; first all is forgotten, then the views are told, or they would see half of it. */
  private touched(ids: Iterable<string>, isPlaced = true): void {
    const all = [...ids];
    const edges = new Set<string>();
    const groups = new Set<string>();
    const lines = (id: string) => this.lines.get(id)?.forEach((edge) => edges.add(edge.id));
    for (const id of all) {
      this.states.delete(id);
      const group = this.groupOf.get(id);
      if (group !== undefined) groups.add(group);
      if (isPlaced) lines(id);
    }
    // A folded group is one place for all of its lines.
    if (isPlaced) groups.forEach((id) => this.isFolded(id) && this.groups.get(id)!.steps.forEach(lines));
    groups.forEach((id) => this.groupStates.delete(id));
    edges.forEach((id) => this.lineStates.delete(id));
    all.forEach((id) => this.tell(`node:${id}`));
    groups.forEach((id) => this.tell(`group:${id}`));
    edges.forEach((id) => this.tell(`edge:${id}`));
  }
  private touchedNotes(ids: Iterable<string>): void {
    for (const id of ids) {
      this.noteStates.delete(id);
      this.groupStates.delete(id);
      this.tell(`note:${id}`);
      this.tell(`group:${id}`);
    }
  }
  private touchedHeld({ kind, ids }: { kind: 'step' | 'note'; ids: ReadonlySet<string> }): void {
    if (kind === 'step') this.touched(ids);
    else this.touchedNotes(ids);
  }

  // The data.

  private index(graph: WorkflowGraph): void {
    const { nodes, edges, notes = [] } = graph;
    this.groups = groupsOf(graph);
    this.groupOf = new Map([...this.groups].flatMap(([id, { steps }]) => steps.map((step) => [step, id] as const)));
    this.notes = new Map(notes.map((note) => [note.id, note]));
    this.nodes = new Map(nodes.map((node) => [node.id, node]));
    this.edges = new Map(edges.filter(({ from, to }) => this.nodes.has(from) && this.nodes.has(to)).map((edge) => [edge.id, edge]));
    this.lines = new Map();
    this.edges.forEach((edge) => {
      for (const id of new Set([edge.from, edge.to])) {
        const own = this.lines.get(id);
        if (own) own.push(edge);
        else this.lines.set(id, [edge]);
      }
    });
    this.extent = null;
  }
  /** The problems of each step. True when there are others than before. */
  private sort(issues: readonly WorkflowIssue[] = NONE): string[] {
    const before = this.issues;
    this.issues = new Map();
    for (const issue of issues) {
      if (issue.nodeId === undefined) continue;
      const own = this.issues.get(issue.nodeId);
      if (own) own.push(issue);
      else this.issues.set(issue.nodeId, [issue]);
    }
    return [...new Set([...before.keys(), ...this.issues.keys()])].filter((id) => JSON.stringify(before.get(id)) !== JSON.stringify(this.issues.get(id)));
  }
  private pick(selection: WorkflowSelection | null): void {
    const of = (kind: WorkflowSelection['kind']) => new Set(selection?.kind === kind ? selection.ids : []);
    this.picked = { step: of('step'), line: of('line'), note: of('note') };
  }
  /** Takes what the app gave. What it did not take over from a gesture goes back to where it was. */
  sync(props: EngineProps): void {
    const before = this.props;
    this.props = props;
    const { gesture, held } = this;
    if (held && gesture?.kind !== 'move') {
      this.held = null;
      this.touchedHeld(held);
    }
    const { rules, issues, selection, graph } = props;
    const isRuled = before.rules !== rules;
    const isNew = before.graph !== graph;
    const old = { nodes: this.nodes, edges: this.edges, notes: this.notes, groups: this.groups };
    if (isNew) this.index(graph);
    if (before.selection !== selection) {
      const was = this.picked;
      this.pick(selection);
      const changed = (kind: WorkflowSelection['kind']) => [...new Set([...was[kind], ...this.picked[kind]])].filter((id) => was[kind].has(id) !== this.picked[kind].has(id));
      this.touched(changed('step'), false);
      this.touchedNotes(changed('note'));
      for (const id of changed('line')) {
        this.lineStates.delete(id);
        this.tell(`edge:${id}`);
      }
      this.tell('tools');
    }
    if (before.issues !== issues) {
      const changed = this.sort(issues);
      changed.forEach((id) => this.looks.delete(id));
      this.touched(changed, false);
    }
    if (before.run !== props.run || before.waiting !== props.waiting) this.news();
    if (before.isCurved !== props.isCurved) {
      this.lineStates.clear();
      this.edges.forEach((_, id) => this.tell(`edge:${id}`));
    }
    if (before.readOnly !== props.readOnly && this.folds.size) {
      this.refold([...this.folds.keys()]);
      if (!props.readOnly) this.folds.clear();
    }
    if (isRuled) {
      this.looks.clear();
      this.states.clear();
      this.groupStates.clear();
      this.lineStates.clear();
      this.extent = null;
      this.touched(this.nodes.keys());
    }
    if (isNew) this.compare(old);
    if (isNew || isRuled) {
      this.fill(true);
      this.tell('content');
    }
    if (this.wish && this.nodes.has(this.wish)) this.reveal(this.wish);
  }
  /** Goes up when a run changes the colors of steps. */
  painted = 0;
  /** The run as it is drawn, which can be a moment behind. */
  private shown: Pick<EngineProps, 'run' | 'waiting'>;
  private toldAt = -Infinity;
  private stopNews: (() => void) | null = null;
  /**
   * A run goes on, or another one is shown. Its steps can start and end many times in a second, and each time takes
   * from the finger that moves the canvas: news that comes quickly is drawn together.
   */
  private news(): void {
    const { run } = this.props;
    const pause = this.gesture ? 1000 : this.isGliding ? 250 : 100;
    const left = this.shown.run?.id === run?.id ? this.toldAt + pause - this.clock.now() : 0;
    if (left <= 0) this.went();
    else this.stopNews ??= this.clock.after(() => this.went(), left);
  }
  private went(): void {
    this.stopNews?.();
    this.stopNews = null;
    this.toldAt = this.clock.now();
    const { run: old, waiting: had = [] } = this.shown;
    const { run, waiting = [] } = (this.shown = { run: this.props.run, waiting: this.props.waiting });
    const other = new Set([...had.filter((id) => !waiting.includes(id)), ...waiting.filter((id) => !had.includes(id))]);
    // Only what looks different is drawn again.
    // The run can tell where it went after the step before that line ended.
    const turned = new Set(old && run ? [...this.edges.values()].filter((edge) => isTaken(old, edge) !== isTaken(run, edge)).map(({ from }) => from) : []);
    const changed = [...this.nodes.keys()].filter((id) => !old !== !run || other.has(id) || turned.has(id) || !isSameStep(stepOf(old, id), stepOf(run, id)));
    if (!changed.length) return;
    changed.forEach((id) => this.looks.delete(id));
    this.touched(changed);
    this.painted += 1;
    this.tell('paint');
  }
  private compare(old: { nodes: Map<string, WorkflowNode>; edges: Map<string, WorkflowEdge>; notes: Map<string, WorkflowNote>; groups: Map<string, GroupOf> }): void {
    const { rules } = this.props;
    // First what is shown of the steps, or something would be worked out from half of it.
    const regrouped = [...new Set([...old.groups.keys(), ...this.groups.keys()])].filter((id) => {
      const [a, b] = [old.groups.get(id), this.groups.get(id)];
      return !a || !b || !a.note.folded !== !b.note.folded || a.steps.length !== b.steps.length || a.steps.some((step, at) => step !== b.steps[at]);
    });
    if (regrouped.length) {
      const moved = regrouped.map((id) => [id, [...(old.groups.get(id)?.steps ?? []), ...(this.groups.get(id)?.steps ?? [])]] as const);
      moved.forEach(([, steps]) => steps.forEach((id) => {
        this.states.delete(id);
        this.looks.delete(id);
      }));
      this.regrouped(moved);
    }
    const changed: string[] = [];
    for (const id of new Set([...old.nodes.keys(), ...this.nodes.keys()])) {
      if (old.nodes.get(id) === this.nodes.get(id)) continue;
      changed.push(id);
      this.looks.delete(id);
    }
    // A step also tells where its lines lead to, by name.
    const leads = new Set<string>();
    const lines: string[] = [];
    const name = (nodes: Map<string, WorkflowNode>, id: string) => nodes.has(id) && titleOf(nodes.get(id)!, rules);
    for (const [id, edge] of [...old.edges, ...this.edges]) {
      const other = (old.edges.get(id) === edge ? this.edges : old.edges).get(id);
      if (other === edge && name(old.nodes, edge.to) === name(this.nodes, edge.to) && name(old.nodes, edge.from) === name(this.nodes, edge.from)) continue;
      leads.add(edge.from);
      leads.add(edge.to);
      if (other === edge) continue;
      this.lineStates.delete(id);
      lines.push(id);
    }
    this.touched(changed);
    lines.forEach((id) => this.tell(`edge:${id}`));
    this.touched(leads, false);
    this.touchedNotes([...new Set([...old.notes.keys(), ...this.notes.keys()])].filter((id) => old.notes.get(id) !== this.notes.get(id)));
    // What is under the finger may be gone.
    const { gesture, held } = this;
    const mine = gesture?.kind === 'connect' ? this.nodes.has(gesture.node) : gesture?.kind === 'move' && held ? [...held.ids].every((id) => (held.kind === 'step' ? this.nodes : this.notes).has(id)) : true;
    const { hit } = gesture?.kind === 'wait' ? gesture : { hit: null };
    if (!mine || (hit && [hit.node ?? hit.port].some((id) => id && !this.nodes.has(id))) || (hit?.note && !this.notes.has(hit.note))) this.cancel();
  }
  get content(): Rect {
    if (this.extent) return this.extent;
    const { rules } = this.props;
    const rects = new Map(Array.from(this.nodes, ([id, node]) => [id, rectOf(node, rules)]));
    const groups = Array.from(this.groups, ([id, { steps }]) => {
      const own = steps.map((step) => rects.get(step)!);
      if (!this.isFolded(id)) return frameOf(own);
      steps.forEach((step) => rects.delete(step));
      return foldedOf(own, rules);
    });
    return (this.extent = union([...rects.values(), ...groups, ...[...this.notes.values()].filter(({ id }) => !this.groups.has(id)).map(noteRect)]));
  }

  // What is drawn.

  /** The steps, lines and notes that are drawn. New objects when they change. */
  drawn: Record<Kind, ReadonlyMap<string, WorkflowDetail>> = { groups: new Map(), notes: new Map(), nodes: new Map(), edges: new Map() };
  /** The same, as it is put into views. */
  blocks: Record<Kind, readonly Block[]> = { groups: [], notes: [], nodes: [], edges: [] };
  private wanted = this.drawn;
  private area: Rect | null = null;
  private level: WorkflowDetail = 'full';
  private stopFill: (() => void) | null = null;
  private batch = BATCH;
  private filledAt = -Infinity;

  /** Works out what is near the screen when that is not what was worked out last. */
  private fill(isForced = false): void {
    if (!this.size.width) return;
    const now = seen(this.view, this.size);
    const { zoom } = this.view;
    const level = zoom < LOW ? 'low' : zoom > HIGH ? 'full' : this.level;
    const room = Math.max(now.width, now.height);
    const isLarge = this.area && this.area.width > 4 * now.width;
    if (!isForced && this.area && level === this.level && !isLarge && holds(this.area, grow(now, room * 0.1))) return;
    this.level = level;
    const area = (this.area = grow(now, room * 0.4));
    const nodes = new Map<string, WorkflowDetail>();
    const later: string[] = [];
    // What can be seen comes first.
    this.nodes.forEach((_, id) => {
      if (this.foldOf(id) !== null) return;
      const state = this.state(id)!;
      if (overlap(state, now)) nodes.set(id, level);
      else if (overlap(state, area)) later.push(id);
    });
    later.forEach((id) => nodes.set(id, level));
    if (this.held?.kind === 'step') this.held.ids.forEach((id) => this.foldOf(id) === null && overlap(this.state(id)!, area) && nodes.set(id, level));
    const edges = new Map<string, WorkflowDetail>();
    this.edges.forEach((_, id) => {
      const route = this.route(id);
      if (route && overlap(bounds(route), area)) edges.set(id, level);
    });
    const groups = new Map<string, WorkflowDetail>();
    this.groups.forEach((_, id) => overlap(this.groupState(id)!, area) && groups.set(id, level));
    const notes = new Map<string, WorkflowDetail>();
    this.notes.forEach((_, id) => !this.groups.has(id) && overlap(this.noteState(id)!, area) && notes.set(id, level));
    this.wanted = { groups, notes, nodes, edges };
    if (!this.stopFill) this.step();
  }
  private step = (): void => {
    this.stopFill = null;
    const now = this.clock.now();
    // The last batch made that frame long, or it did not.
    const took = now - this.filledAt;
    if (took < 250) this.batch = took > 28 ? Math.max(FEW, this.batch >> 1) : Math.min(BATCH, this.batch + 2);
    this.filledAt = now;
    const { batch, drawn, wanted } = this;
    const next = { groups: new Map(drawn.groups), notes: new Map(drawn.notes), nodes: new Map(drawn.nodes), edges: new Map(drawn.edges) };
    let changes = 0;
    const add = (kind: Kind, most: number) => {
      let left = most;
      const cost = { low: 1, full: kind === 'edges' ? 1 : FULL };
      wanted[kind].forEach((detail, id) => {
        if (left <= 0 || next[kind].get(id) === detail) return;
        left -= cost[detail];
        next[kind].set(id, detail);
        changes += 1;
      });
      return Math.max(0, left);
    };
    // Lines are cheaper than steps.
    add('edges', batch / 2 + add('notes', add('groups', add('nodes', batch))));
    // What is gone from the data goes at once; what is only out of sight, when nothing else is to be done.
    let removed = 0;
    for (const kind of KINDS) {
      let left = changes || this.gesture || this.isGliding ? 0 : Math.min(batch * 2, drawn[kind].size - wanted[kind].size - SPARE);
      drawn[kind].forEach((_, id) => {
        if (wanted[kind].has(id)) return;
        if (this.isShown(kind, id) && left-- <= 0) return;
        next[kind].delete(id);
        removed += 1;
      });
    }
    if (!changes && !removed) return;
    this.drawn = next;
    const { groups, notes, nodes, edges } = this.blocks;
    this.blocks = { groups: regroup(groups, next.groups), notes: regroup(notes, next.notes), nodes: regroup(nodes, next.nodes), edges: regroup(edges, next.edges) };
    this.tell('drawn');
    this.stopFill = this.clock.frame(this.step);
  };
  private rest(): void {
    this.fill();
    if (!this.stopFill) this.stopFill = this.clock.frame(this.step);
    this.props.onViewportChange?.(this.view);
  }

  // Where the canvas is.

  resize(size: Size): void {
    // Hidden, by a tab for instance: it will be back.
    if (!size.width || !size.height) return;
    const isFirst = !this.size.width;
    if (size.width === this.size.width && size.height === this.size.height) return;
    // Before somebody used it, bars that come later count too.
    const isTurned = size.width !== this.size.width || !this.isUsed;
    const meant: { center: Point; least?: number } = this.meant?.view === this.view ? this.meant : { center: this.center() };
    this.size = size;
    const { zoom } = this.view;
    if (isFirst || (meant.least !== undefined && isTurned)) {
      const least = meant.least ?? Math.max(this.props.minZoom, LOW + 0.1);
      this.show(fitted(this.content, size, least, 1));
      // Only when all of it can be seen; of a large one, it is the middle that counts.
      const { width, height } = this.content;
      const isAll = width * this.view.zoom <= size.width && height * this.view.zoom <= size.height;
      this.meant = { view: this.view, center: isFirst || isAll ? this.center() : meant.center, least: isAll || !isFirst ? least : undefined };
    } else {
      this.show({ zoom, x: size.width / 2 - meant.center.x * zoom, y: size.height / 2 - meant.center.y * zoom });
      this.meant = { ...meant, view: this.view };
    }
    this.fill(true);
  }
  private isUsed = false;
  /** What is to be seen when the phone is turned: this in the middle, or all of it, not smaller than `least`. Several sizes come while it turns, so it cannot be told from each of them. It counts as long as nothing else moved the view. */
  private meant: { view: Viewport; center: Point; least?: number } | null = null;
  private show(view: Viewport): void {
    this.view = keepNear(view, this.content, this.size);
    this.driver.set(this.view);
    this.fill();
  }
  /** Where a glide is now. */
  track(view: Viewport): void {
    if (!this.isGliding) return;
    this.view = view;
    this.fill();
  }
  glideTo(view: Viewport, duration = 300, easing = (part: number) => 1 - (1 - part) ** 3): Viewport {
    const to = keepNear(view, this.content, this.size);
    this.isGliding = true;
    this.driver.glide(to, duration, easing, () => {
      if (!this.isGliding) return;
      this.isGliding = false;
      this.view = to;
      this.rest();
    });
    return to;
  }
  limit(zoom: number): number {
    return Math.max(this.props.minZoom, Math.min(this.props.maxZoom, zoom));
  }
  fit(): void {
    const least = this.props.minZoom;
    const view = this.glideTo(fitted(this.content, this.size, least, 1));
    const { x, y, width, height } = this.content;
    this.meant = { view, center: { x: x + width / 2, y: y + height / 2 }, least };
  }
  zoomTo(zoom: number): void {
    this.glideTo(zoomAround(this.view, this.limit(zoom), { x: this.size.width / 2, y: this.size.height / 2 }));
  }
  centerOn(id: string, zoom = this.view.zoom): void {
    const state = this.place(id) ?? this.groupState(id);
    if (!state) return;
    const to = this.limit(zoom);
    this.glideTo({ zoom: to, x: this.size.width / 2 - (state.x + state.width / 2) * to, y: this.size.height / 2 - (state.y + state.height / 2) * to });
  }

  /** The middle of what can be seen, on the canvas. */
  center(): Point {
    return toCanvas({ x: this.size.width / 2, y: this.size.height / 2 }, this.view);
  }
  /** Brings a place into the middle, without a glide while a finger leads it there. */
  lookAt({ x, y }: Point, isGlide = false): void {
    const { zoom } = this.view;
    const to = { zoom, x: this.size.width / 2 - x * zoom, y: this.size.height / 2 - y * zoom };
    if (isGlide) {
      this.glideTo(to);
      return;
    }
    if (this.isGliding) this.driver.stop(() => {});
    this.isGliding = false;
    this.show(to);
  }
  private wish: string | null = null;
  /** Shows a step when it cannot be seen well, also one that is only on its way here. */
  reveal(id: string): void {
    const state = this.place(id);
    this.wish = state && this.size.width ? null : id;
    if (state && !this.wish && (this.view.zoom < LOW || !holds(grow(seen(this.view, this.size), -16 / this.view.zoom), state))) this.centerOn(id, Math.max(this.view.zoom, 0.75));
  }

  // What is under a finger.

  port(state: Rect): Point {
    return { x: state.x + state.width / 2, y: state.y + state.height };
  }
  errorPort(state: Rect): Point {
    return { x: state.x + state.width, y: state.y + state.height / 2 };
  }
  /** What is there. A selected step wins, then the one that is drawn last. */
  hit(at: Point): Hit {
    const point = toCanvas(at, this.view);
    const reach = REACH / this.view.zoom;
    const { step: picked } = this.picked;
    const noPorts = this.props.readOnly || this.props.isSelecting;
    let node: string | null = null;
    let port: string | null = null;
    let isError = false;
    let nearest = reach;
    this.nodes.forEach((_, id) => {
      if (this.foldOf(id) !== null) return;
      const state = this.state(id)!;
      if (away(point, state) > reach) return;
      if (away(point, state) === 0 && (node === null || !picked.has(node))) node = id;
      if (noPorts) return;
      const check = (place: Point, isBad: boolean) => {
        const far = Math.hypot(point.x - place.x, point.y - place.y) - (picked.has(id) ? reach / 2 : 0);
        if (far > nearest) return;
        nearest = far;
        port = id;
        isError = isBad;
      };
      // Most of the card is for moving it, however small it is on the screen.
      if (this.port(state).y - point.y <= state.height / 3) check(this.port(state), false);
      if (state.look.hasErrorPort && this.errorPort(state).x - point.x <= state.width / 6) check(this.errorPort(state), true);
    });
    // Beside the port of one step may be the card of another.
    if (node && node !== port) port = null;
    let note: string | null = null;
    if (!node && !port) {
      // A frame is behind all else; the smallest one is meant.
      let least = Infinity;
      this.groups.forEach((_, id) => {
        const state = this.groupState(id)!;
        const size = state.isFolded ? 0 : state.width * state.height;
        if (away(point, state) > 0 || size > least) return;
        least = size;
        note = id;
      });
      if (least > 0) this.notes.forEach((_, id) => !this.groups.has(id) && away(point, this.noteState(id)!) === 0 && (note = id));
    }
    return { node, port, isError: !!port && isError, note };
  }
  /** The line a tap there means. */
  private lineAt(at: Point): string | null {
    const point = toCanvas(at, this.view);
    let nearest = LINE / this.view.zoom;
    let line: string | null = null;
    this.edges.forEach((_, id) => {
      const state = this.lineState(id);
      if (!state) return;
      const { route, isSelected } = state;
      const far = fromRoute(point, route) - (isSelected ? 0.01 : 0);
      if (far >= nearest) return;
      nearest = far;
      line = id;
    });
    return line;
  }
  /** Where the plus is on the selected line. */
  plus(): { id: string; at: Point } | null {
    const [id] = this.picked.line;
    const line = id !== undefined && this.props.onAddToLine && !this.props.readOnly ? this.lineState(id) : null;
    return line && { id, at: line.curve ? line.route[line.route.length >> 1] : middle(line.route) };
  }

  // Fingers. Points are from the corner of the canvas on the screen.

  down(fingers: readonly Finger[], time: number): void {
    this.isUsed = true;
    const { gesture } = this;
    if (gesture?.kind === 'move' || gesture?.kind === 'connect') return;
    if (this.isGliding) {
      this.isGliding = false;
      const assumed = this.view;
      this.driver.stop((actual) => {
        this.view = actual;
        // It went on while the question was on its way.
        const now = this.gesture;
        if (now && 'base' in now && now.base.zoom === assumed.zoom) now.base = { ...now.base, x: now.base.x + actual.x - assumed.x, y: now.base.y + actual.y - assumed.y };
        else if (now?.kind === 'pinch') this.pinch(this.last);
      });
    }
    this.last = fingers;
    if (gesture?.kind === 'wait') gesture.cancel();
    if (fingers.length > 1) {
      this.pinch(fingers);
      return;
    }
    const [finger] = fingers;
    if (!finger) return;
    const hit = this.hit(finger);
    const mayLift = !hit.port && !!(hit.node ?? hit.note) && !this.props.readOnly;
    this.gesture = { kind: 'wait', finger, at: time, base: this.view, hit, cancel: mayLift ? this.hold(HOLD) : () => {} };
  }
  private last: readonly Finger[] = [];
  private hold(time: number): () => void {
    const due = this.clock.now() + time;
    let cancel = this.clock.after(() => {
      // Later than it should be: what the finger did in the meantime may still be on its way.
      if (this.clock.now() - due > 50) cancel = this.clock.after(() => this.lift(), 50);
      else this.lift();
    }, time);
    return () => cancel();
  }
  private pinch(fingers: readonly Finger[]): void {
    const [a, b] = fingers;
    if (!a || !b) return;
    this.gesture = { kind: 'pinch', ids: [a.id, b.id], from: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), base: this.view };
  }
  private lift(): void {
    const { gesture } = this;
    if (gesture?.kind !== 'wait') return;
    const { finger, hit } = gesture;
    const id = hit.node ?? hit.note;
    if (!id) return;
    const kind = hit.node ? 'step' : 'note';
    gesture.cancel();
    // One of several that are selected takes the others with it.
    const had = this.picked[kind];
    const ids = had.has(id) ? had : new Set(kind === 'step' && this.props.isSelecting ? [...had, id] : [id]);
    this.gesture = { kind: 'move', id: finger.id, from: toCanvas(finger, this.view), at: finger };
    // A group is where its steps are.
    const group = kind === 'note' ? this.groups.get(id) : undefined;
    this.held = group ? { kind: 'step', ids: new Set(group.steps), x: 0, y: 0 } : { kind, ids, x: 0, y: 0 };
    this.touchedHeld(this.held);
    if (ids !== had) this.props.onSelect?.({ kind, ids: [...ids] });
  }

  move(fingers: readonly Finger[], time: number): void {
    this.last = fingers;
    const { gesture } = this;
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      const [a, b] = gesture.ids.map((id) => fingers.find((finger) => finger.id === id));
      if (!a || !b) return;
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const zoom = this.limit((gesture.base.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / gesture.spread);
      this.show(zoomAround(gesture.base, zoom, gesture.from, middle));
      return;
    }
    const id = gesture.kind === 'wait' ? gesture.finger.id : gesture.id;
    const finger = fingers.find((one) => one.id === id);
    if (!finger) return;
    if (gesture.kind === 'wait') {
      const { finger: start, hit, base } = gesture;
      if (Math.hypot(finger.x - start.x, finger.y - start.y) < SLOP) return;
      gesture.cancel();
      const isPicked = !!(hit.node && this.picked.step.has(hit.node)) || !!(hit.note && this.picked.note.has(hit.note));
      if (hit.port) {
        this.gesture = { kind: 'connect', id, node: hit.port, isError: hit.isError, at: finger };
      } else if ((isPicked || ((this.props.isQuick || finger.isPen) && (hit.node || (hit.note && this.isGrip(start, hit.note))))) && !this.props.readOnly) {
        this.lift();
      } else if (this.props.isSelecting && !hit.node && (!hit.note || (this.groups.has(hit.note) && !this.isFolded(hit.note)))) {
        this.gesture = { kind: 'frame', id, from: toCanvas(start, this.view), at: finger, had: [...this.picked.step] };
      } else {
        // From where the finger is now, or the canvas would jump.
        this.gesture = { kind: 'pan', id, from: finger, base, trail: [{ ...start, at: gesture.at }] };
      }
      this.move(fingers, time);
      return;
    }
    if (gesture.kind === 'pan') {
      gesture.trail.push({ x: finger.x, y: finger.y, at: time });
      while (gesture.trail.length > 2 && time - gesture.trail[0].at > 100) gesture.trail.shift();
      this.show({ ...gesture.base, x: gesture.base.x + finger.x - gesture.from.x, y: gesture.base.y + finger.y - gesture.from.y });
      return;
    }
    gesture.at = finger;
    this.carry();
    this.scroll();
  }
  /** Whether a pull there means the note or group, and not the canvas behind a frame. */
  private isGrip(at: Point, id: string): boolean {
    const state = this.groupState(id);
    return !state || state.isFolded || toCanvas(at, this.view).y <= state.y + HEAD;
  }
  /** Brings what is held to where the finger is. */
  private carry(): void {
    const { gesture, held } = this;
    if (gesture?.kind === 'move' && held) {
      const point = toCanvas(gesture.at, this.view);
      this.held = { ...held, x: point.x - gesture.from.x, y: point.y - gesture.from.y };
      this.touchedHeld(held);
    } else if (gesture?.kind === 'connect') {
      this.aim(gesture.node, gesture.isError, toCanvas(gesture.at, this.view));
    } else if (gesture?.kind === 'frame') {
      this.frame = bounds([gesture.from, toCanvas(gesture.at, this.view)]);
      this.tell('draft');
    }
  }
  private aim(from: string, isError: boolean, point: Point): void {
    const source = this.state(from)!;
    let best: string | null = null;
    let nearest = CATCH / this.view.zoom;
    this.nodes.forEach((_, id) => {
      if (this.foldOf(id) !== null) return;
      const far = away(point, this.state(id)!);
      if (id === from || far > nearest || (far === nearest && best)) return;
      nearest = far;
      best = id;
    });
    const target = best ? { id: best as string, isAllowed: this.mayConnect(from, best) } : null;
    const before = this.target;
    this.target = target;
    if (before?.id !== target?.id) this.touched([before, target].flatMap((one) => (one ? [one.id] : [])), false);
    const end = target?.isAllowed ? this.state(target.id)! : { ...point, width: 0, height: 0 };
    const corners = (isError ? routeErrorEdge : routeEdge)(source, end);
    this.draft = { route: this.props.isCurved ? along(curveOf(corners)) : corners, isAllowed: !!target?.isAllowed, isError };
    this.tell('draft');
  }
  mayConnect(from: string, to: string): boolean {
    const [a, b] = [this.nodes.get(from), this.nodes.get(to)];
    if (!a || !b || from === to || this.props.readOnly) return false;
    if (this.lines.get(from)?.some((edge) => edge.from === from && edge.to === to)) return false;
    return this.props.rules.canConnect?.(a, b) !== false;
  }
  /** Goes on for as long as something is held near an edge, also when the finger rests. */
  private scroll(): void {
    if (this.stopScroll) return;
    let before = this.clock.now();
    const run = () => {
      this.stopScroll = null;
      const { gesture, size } = this;
      if (gesture?.kind !== 'move' && gesture?.kind !== 'connect' && gesture?.kind !== 'frame') return;
      const pull = { x: edgePull(gesture.at.x, size.width), y: edgePull(gesture.at.y, size.height) };
      if (!pull.x && !pull.y) return;
      const now = this.clock.now();
      const far = Math.min(50, now - before) * PULL;
      before = now;
      // Not held back near the content: a step may be brought to where nothing is yet.
      this.view = { ...this.view, x: this.view.x - pull.x * far, y: this.view.y - pull.y * far };
      this.driver.set(this.view);
      this.fill();
      this.carry();
      this.stopScroll = this.clock.frame(run);
    };
    this.stopScroll = this.clock.frame(run);
  }

  /** `fingers` are those that are left, `gone` those that were lifted. */
  up(fingers: readonly Finger[], gone: readonly Finger[], time: number): void {
    // A quick swipe can end without having been told to move.
    if (this.gesture?.kind !== 'pinch') this.move([...fingers, ...gone], time);
    this.last = fingers;
    const { gesture } = this;
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      if (gesture.ids.every((id) => fingers.some((finger) => finger.id === id))) return;
      const [left] = fingers;
      if (fingers.length > 1) this.pinch(fingers);
      else if (left) this.gesture = { kind: 'pan', id: left.id, from: left, base: this.view, trail: [] };
      else this.finish();
      return;
    }
    const id = gesture.kind === 'wait' ? gesture.finger.id : gesture.id;
    if (fingers.some((finger) => finger.id === id)) return;
    if (gesture.kind === 'wait') {
      gesture.cancel();
      this.finish();
      this.tap(gesture.finger, gesture.hit);
    } else if (gesture.kind === 'pan') {
      this.fling(gesture.trail, time);
    } else if (gesture.kind === 'move') {
      this.drop();
    } else if (gesture.kind === 'frame') {
      const { frame } = this;
      this.letGo();
      if (!frame) return;
      const inside = [...this.nodes.keys()].filter((one) => this.foldOf(one) === null && overlap(this.state(one)!, frame));
      if (inside.length) this.props.onSelect?.({ kind: 'step', ids: [...new Set([...gesture.had, ...inside])] });
    } else {
      const { target } = this;
      const at = toCanvas(gesture.at, this.view);
      this.letGo();
      if (target?.isAllowed) this.connect(gesture.node, target.id, gesture.isError);
      // Not when it was only pulled a little, nor beside a step it may not go to.
      else if (!target && away(at, this.state(gesture.node)!) > 40 / this.view.zoom && ![...this.groups.keys()].some((id) => this.isFolded(id) && away(at, this.groupState(id)!) === 0)) this.props.onDropLine?.({ from: gesture.node, at, isError: gesture.isError });
    }
  }
  private tap(at: Point, hit: Hit): void {
    const { onSelect, onOpen, onAddToLine, isSelecting } = this.props;
    const plus = this.plus();
    if (plus && away(toCanvas(at, this.view), { ...plus.at, width: 0, height: 0 }) <= REACH / this.view.zoom) {
      onAddToLine!(plus.id);
      return;
    }
    // The port of a step reaches far, for a finger that pulls. For one that taps, a line there comes first.
    const port = hit.port && this.state(hit.port);
    const place = port && (hit.isError ? this.errorPort(port) : this.port(port));
    const onLine = !hit.node && place && away(toCanvas(at, this.view), { ...place, width: 0, height: 0 }) > DOT / this.view.zoom ? this.lineAt(at) : null;
    const step = hit.node ?? (onLine ? null : hit.port);
    const group = !step && hit.note ? this.groupState(hit.note) : null;
    if (group && this.level === 'full') {
      const { x, y } = toCanvas(at, this.view);
      const fromSide = this.props.isMirrored ? x - group.x : group.x + group.width - x;
      if (fromSide <= FOLD && (group.isFolded || y <= group.y + HEAD)) {
        this.toggle(group.note.id);
        return;
      }
    }
    if (isSelecting) {
      const { step: picked } = this.picked;
      if (group) onSelect?.({ kind: 'step', ids: [...new Set([...picked, ...group.steps])] });
      if (step) onSelect?.(picked.has(step) && picked.size === 1 ? null : { kind: 'step', ids: picked.has(step) ? [...picked].filter((id) => id !== step) : [...picked, step] });
      return;
    }
    const line = step || group?.isFolded ? null : onLine ?? this.lineAt(at);
    const [kind, id] = step ? (['step', step] as const) : line ? (['line', line] as const) : (['note', hit.note] as const);
    if (!id) {
      if (this.props.selection) onSelect?.(null);
      return;
    }
    const next = { kind, ids: [id] };
    if (!this.picked[kind].has(id) || this.picked[kind].size > 1) onSelect?.(next);
    else if (group && (group.isFolded || this.props.readOnly)) this.toggle(id);
    else onOpen?.(next);
  }
  /** A wheel or a trackpad moved the canvas. */
  wheel(x: number, y: number): void {
    if (this.gesture || !this.size.width) return;
    if (this.isGliding) this.driver.stop(() => {});
    this.isGliding = false;
    this.show({ ...this.view, x: this.view.x - x, y: this.view.y - y });
    this.rest();
  }
  /** Something else took the finger: nothing has happened. */
  cancel(): void {
    const { gesture } = this;
    if (gesture?.kind === 'wait') gesture.cancel();
    const held = this.held;
    this.held = null;
    if (held) this.touchedHeld(held);
    this.letGo();
  }
  private letGo(): void {
    const { target } = this;
    this.target = this.draft = this.frame = null;
    if (target) this.touched([target.id], false);
    this.tell('draft');
    this.finish();
  }
  private finish(): void {
    this.gesture = null;
    this.stopScroll?.();
    this.stopScroll = null;
    this.rest();
  }
  private fling(trail: { x: number; y: number; at: number }[], time: number): void {
    const recent = trail.filter(({ at }) => time - at <= 100);
    const [from] = recent;
    const to = recent[recent.length - 1];
    const took = from ? to.at - from.at : 0;
    const speed = took > 0 && time - to.at < 50 ? { x: (to.x - from.x) / took, y: (to.y - from.y) / took } : { x: 0, y: 0 };
    const far = Math.hypot(speed.x, speed.y) * SLOWS;
    this.gesture = null;
    if (far < 12) {
      this.rest();
      return;
    }
    const duration = SLOWS * Math.log(far * 2);
    const all = 1 - Math.exp(-duration / SLOWS);
    this.glideTo({ ...this.view, x: this.view.x + speed.x * SLOWS, y: this.view.y + speed.y * SLOWS }, duration, (part) => (1 - Math.exp((-part * duration) / SLOWS)) / all);
  }
  private drop(): void {
    const { held } = this;
    this.finish();
    if (held) this.shiftBy(held.kind, [...held.ids], held);
  }

  // Changes.

  private change(made: WorkflowGraph, change: WorkflowChange): void {
    const graph = made === this.props.graph ? made : fitGroups(made, this.props.rules);
    if (graph !== this.props.graph) this.props.onChange?.(graph, change);
    // Also when the app did nothing with it: then what was held goes back.
    this.tell('sync');
  }
  shiftBy(kind: 'step' | 'note', which: string[], by: Point): void {
    const group = kind === 'note' ? this.groups.get(which[0]) : undefined;
    if (group) {
      this.shiftBy('step', group.steps, by);
      return;
    }
    const ids = which;
    this.change(move(this.props.graph, kind, ids, by, this.props.rules), { kind: 'move', ids });
  }
  connect(from: string, to: string, isError = false): boolean {
    const made = this.mayConnect(from, to) ? connect(this.props.graph, from, to, this.props.rules, isError) : null;
    if (made) this.change(made.graph, { kind: 'connect', ids: [made.id] });
    return !!made;
  }
  remove(selection: WorkflowSelection): void {
    this.change(remove(this.props.graph, selection, this.props.rules), { kind: selection.kind === 'line' ? 'disconnect' : 'remove', ids: selection.ids });
  }
  dispose(): void {
    if (this.gesture?.kind === 'wait') this.gesture.cancel();
    this.gesture = null;
    this.stopScroll?.();
    this.stopFill?.();
    this.stopNews?.();
    this.stopScroll = this.stopFill = this.stopNews = null;
  }
}
