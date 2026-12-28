import type { WorkflowChange, WorkflowGraph, WorkflowSelection } from './types';

interface Kept {
  graph: WorkflowGraph;
  past: readonly WorkflowGraph[];
  future: readonly WorkflowGraph[];
}
/** Typing in a setting is one thing to undo, not one for each letter. */
const TOGETHER = 800;
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** A workflow with what is selected in it, undo and redo. */
export class Store implements Kept {
  past: readonly WorkflowGraph[] = [];
  future: readonly WorkflowGraph[] = [];
  selection: WorkflowSelection | null = null;
  /** What was there before changes the app has not answered yet. */
  private before: Kept | null = null;
  private last: { ids: string; at: number } | null = null;
  tell: () => void = () => {};
  onChange?: (graph: WorkflowGraph, change: WorkflowChange) => void;

  constructor(public graph: WorkflowGraph, private readonly now: () => number = Date.now, private readonly most = 100) {}

  private give(next: Kept, change: WorkflowChange): void {
    this.before ??= { graph: this.graph, past: this.past, future: this.future };
    Object.assign(this, next);
    this.prune();
    this.onChange?.(next.graph, change);
    this.tell();
  }
  change(graph: WorkflowGraph, change: WorkflowChange): void {
    if (graph === this.graph) return;
    const ids = JSON.stringify(change.ids);
    const at = this.now();
    const isMore = change.kind === 'update' && this.last?.ids === ids && at - this.last.at < TOGETHER && this.past.length > 0;
    this.last = change.kind === 'update' ? { ids, at } : null;
    this.give({ graph, past: isMore ? this.past : [...this.past, this.graph].slice(-this.most), future: [] }, change);
  }
  undo(): boolean {
    const { past, future, graph } = this;
    if (!past.length) return false;
    this.last = null;
    this.give({ graph: past[past.length - 1], past: past.slice(0, -1), future: [graph, ...future] }, { kind: 'undo', ids: [] });
    return true;
  }
  redo(): boolean {
    const { past, future, graph } = this;
    if (!future.length) return false;
    this.last = null;
    this.give({ graph: future[0], past: [...past, graph], future: future.slice(1) }, { kind: 'redo', ids: [] });
    return true;
  }
  /** What the app shows now: the change it was told of, what was there before when it refused that, or something else. True when that changed more than the workflow. */
  accept(graph: WorkflowGraph): boolean {
    const { before, past, future, selection } = this;
    this.before = null;
    if (graph === this.graph) return false;
    this.last = null;
    if (before && graph === before.graph) Object.assign(this, before);
    // The same after a way through JSON or a server.
    else if (same(graph, this.graph)) this.graph = graph;
    else Object.assign(this, { graph, past: [], future: [] });
    this.prune();
    return past !== this.past || future !== this.future || selection !== this.selection;
  }
  select(selection: WorkflowSelection | null): void {
    this.selection = selection?.ids.length ? selection : null;
    this.prune();
    this.tell();
  }
  /** What is gone cannot be selected. */
  private prune(): void {
    if (!this.selection) return;
    const { kind, ids } = this.selection;
    const all = new Set((kind === 'step' ? this.graph.nodes : kind === 'line' ? this.graph.edges : this.graph.notes ?? []).map(({ id }) => id));
    const left = ids.filter((id) => all.has(id));
    if (left.length < ids.length) this.selection = left.length ? { kind, ids: left } : null;
  }
}
