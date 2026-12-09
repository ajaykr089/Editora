import type { WorkflowEdge, WorkflowGraph, WorkflowNode, WorkflowNote } from './types';

export const DEFAULT_NODE_SIZE = { width: 224, height: 64 };

let counter = 0;
/** A short id that is not in `taken`. */
export function uid(prefix: string, taken: Iterable<string> = []): string {
  const used = new Set(taken);
  let id = '';
  do {
    counter = (counter + 1) % 1e6;
    id = `${prefix}-${Math.random().toString(36).slice(2, 7)}${counter.toString(36)}`;
  } while (used.has(id));
  return id;
}

function finite(n: unknown, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

/** A deep copy with every list present, numbers made finite, missing ids filled and broken lines dropped. */
export function normalizeGraph(input: Partial<WorkflowGraph> | null | undefined): WorkflowGraph {
  const nodes: WorkflowNode[] = [];
  const seen = new Set<string>();
  for (const raw of Array.isArray(input?.nodes) ? input!.nodes : []) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' && raw.id && !seen.has(raw.id) ? raw.id : uid('step', seen);
    seen.add(id);
    nodes.push({
      ...clone(raw),
      id,
      type: String(raw.type ?? 'step'),
      x: finite(raw.x, 0),
      y: finite(raw.y, 0),
    });
  }
  const edges: WorkflowEdge[] = [];
  const edgeIds = new Set<string>();
  for (const raw of Array.isArray(input?.edges) ? input!.edges : []) {
    if (!raw || !seen.has(raw.from) || !seen.has(raw.to) || raw.from === raw.to) continue;
    if (edges.some((e) => e.from === raw.from && e.to === raw.to)) continue;
    const id = typeof raw.id === 'string' && raw.id && !edgeIds.has(raw.id) ? raw.id : uid('line', edgeIds);
    edgeIds.add(id);
    edges.push({ ...clone(raw), id });
  }
  const notes: WorkflowNote[] = [];
  const noteIds = new Set<string>();
  for (const raw of Array.isArray(input?.notes) ? input!.notes : []) {
    if (!raw) continue;
    const id = typeof raw.id === 'string' && raw.id && !noteIds.has(raw.id) ? raw.id : uid('note', noteIds);
    noteIds.add(id);
    notes.push({ ...clone(raw), id, x: finite(raw.x, 0), y: finite(raw.y, 0), text: String(raw.text ?? '') });
  }
  return { nodes, edges, notes };
}

export function clone<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

export function nodeSize(node: WorkflowNode, fallback = DEFAULT_NODE_SIZE): { width: number; height: number } {
  return { width: finite(node.width, fallback.width), height: finite(node.height, fallback.height) };
}

export function findNode(graph: WorkflowGraph, id: string | null | undefined): WorkflowNode | undefined {
  return id ? graph.nodes.find((n) => n.id === id) : undefined;
}

export function findEdge(graph: WorkflowGraph, id: string | null | undefined): WorkflowEdge | undefined {
  return id ? graph.edges.find((e) => e.id === id) : undefined;
}

export function outgoing(graph: WorkflowGraph, id: string): WorkflowEdge[] {
  return graph.edges.filter((e) => e.from === id);
}

/** Every step a line leads from, directly or not, nearest first. */
export function ancestors(graph: WorkflowGraph, id: string): WorkflowNode[] {
  const result: WorkflowNode[] = [];
  const seen = new Set<string>([id]);
  let frontier = [id];
  while (frontier.length) {
    const next: string[] = [];
    for (const target of frontier) {
      for (const e of graph.edges) {
        if (e.to !== target || seen.has(e.from)) continue;
        seen.add(e.from);
        next.push(e.from);
        const node = findNode(graph, e.from);
        if (node) result.push(node);
      }
    }
    frontier = next;
  }
  return result;
}

/** Steps reachable from `id` (not counting it). */
export function descendants(graph: WorkflowGraph, id: string): Set<string> {
  const seen = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const e of graph.edges) {
      if (e.from === cur && !seen.has(e.to) && e.to !== id) {
        seen.add(e.to);
        stack.push(e.to);
      }
    }
  }
  return seen;
}

export function canConnect(graph: WorkflowGraph, from: string, to: string): boolean {
  return (
    from !== to &&
    !!findNode(graph, from) &&
    !!findNode(graph, to) &&
    !graph.edges.some((e) => e.from === from && e.to === to)
  );
}

/** Removes steps and every line that touches them. */
export function removeNodes(graph: WorkflowGraph, ids: string[]): void {
  const gone = new Set(ids);
  graph.nodes = graph.nodes.filter((n) => !gone.has(n.id));
  graph.edges = graph.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to));
}

/** Undo and redo over whole-graph snapshots. */
export class History {
  private past: string[] = [];
  private future: string[] = [];

  constructor(private readonly limit = 100) {}

  /** Records the state before a change, if the change did anything. */
  record(before: string, after: string): void {
    if (before === after) return;
    this.past.push(before);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current: string): string | null {
    const prev = this.past.pop();
    if (prev === undefined) return null;
    this.future.push(current);
    return prev;
  }

  redo(current: string): string | null {
    const next = this.future.pop();
    if (next === undefined) return null;
    this.past.push(current);
    return next;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}

/** Matches `{{ name }}` in a setting, capturing the name. */
export const WORKFLOW_EXPRESSION = /\{\{\s*([^{}\s]+)\s*\}\}/g;

/** The names used as `{{ name }}` in a setting, in order, each once: for a runner filling them in. */
export function expressionNames(text: unknown): string[] {
  if (typeof text !== 'string' || !text.includes('{{')) return [];
  return [...new Set([...text.matchAll(WORKFLOW_EXPRESSION)].map((m) => m[1]))];
}
