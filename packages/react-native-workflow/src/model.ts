import { bounds, CARD, middle, routeEdge, tidyLayout, union, type Point, type Rect, type Size } from './geometry';
import { fill, LABELS, type WorkflowLabels } from './labels';
import type { SelectField } from './fields';
import type { WorkflowEdge, WorkflowFieldOption, WorkflowGraph, WorkflowIssue, WorkflowNode, WorkflowNote, WorkflowSelection, WorkflowStepType, WorkflowValue } from './types';

/*
 * What can be done with a workflow. The rules are those of the builder in `@editora/workflow`. Nothing changes the graph it
 * gets: each gives a new one, in which all that did not change are the same objects. Undo and drawing depend on it.
 */

export const NOTE: Size = { width: 200, height: 120 };
/** Space below and beside a new step. */
const GAP = { x: 88, y: 48 };

export interface Rules {
  types: ReadonlyMap<string, WorkflowStepType>;
  /** The size of steps that have none of their own. */
  size: Size;
  snap: number;
  labels: WorkflowLabels;
  /** All steps can have an error line, unless their type says otherwise. */
  errorHandling: boolean;
  canConnect?: (from: WorkflowNode, to: WorkflowNode) => boolean;
}
export const rulesOf = ({ stepTypes = [], ...more }: Partial<Omit<Rules, 'types'>> & { stepTypes?: readonly WorkflowStepType[] } = {}): Rules => ({
  size: CARD,
  snap: 4,
  labels: LABELS,
  errorHandling: false,
  ...more,
  types: new Map(stepTypes.map((type) => [type.type, type])),
});

let counter = 0;
/** An id that is new here, and most probably on every other phone too. */
export function newId(prefix: string, taken: { has(id: string): boolean }): string {
  let id: string;
  do {
    counter = (counter + 1) % 1e6;
    id = `${prefix}-${Math.random().toString(36).slice(2, 7)}${counter.toString(36)}`;
  } while (taken.has(id));
  return id;
}
const ids = (items: readonly { id: string }[] = []): Set<string> => new Set(items.map(({ id }) => id));
const number = (value: unknown, other: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : other);

export const titleOf = (node: WorkflowNode, { types }: Rules): string => node.label ?? types.get(node.type)?.label ?? node.type;
export const rectOf = (node: WorkflowNode, { size }: Rules): Rect => ({ x: number(node.x, 0), y: number(node.y, 0), width: number(node.width, size.width), height: number(node.height, size.height) });
export const noteRect = (note: WorkflowNote): Rect => ({ x: number(note.x, 0), y: number(note.y, 0), width: number(note.width, NOTE.width), height: number(note.height, NOTE.height) });
export const isCondition = (node: WorkflowNode, { types }: Rules): boolean => types.get(node.type)?.kind === 'condition';
/** Whether a step has an error line of its own to draw. */
export function branchesOnError(node: WorkflowNode, { types, errorHandling }: Rules): boolean {
  const type = types.get(node.type);
  return node.onError?.then === 'branch' && type?.kind !== 'trigger' && type?.kind !== 'condition' && (type?.errorHandling ?? errorHandling);
}

// Groups.

/** The frame of a group reaches so far around its steps, and further above them, for its title. */
const PAD = 16;
export const HEAD = 40;
export interface GroupOf {
  note: WorkflowNote;
  /** Those that exist and are in no group before it. */
  steps: string[];
}
/** The groups of a workflow. A note whose steps are all gone is a note like others. */
export function groupsOf({ notes = [], nodes }: WorkflowGraph): Map<string, GroupOf> {
  const found = new Map<string, GroupOf>();
  if (!notes.some(({ steps }) => Array.isArray(steps))) return found;
  const free = ids(nodes);
  for (const note of notes) {
    const steps = Array.isArray(note.steps) ? note.steps.filter((id) => free.delete(id)) : [];
    if (steps.length) found.set(note.id, { note, steps });
  }
  return found;
}
/** The frame around these steps. */
export function frameOf(steps: readonly Rect[]): Rect {
  const { x, y, width, height } = union(steps);
  return { x: x - PAD, y: y - HEAD, width: width + 2 * PAD, height: height + HEAD + PAD };
}
/** A folded group is a card at the corner of its steps. */
export const foldedOf = (steps: readonly Rect[], { size }: Rules): Rect => {
  const { x, y } = union(steps);
  return { x, y, width: Math.max(size.width, CARD.width), height: Math.max(size.height, CARD.height) };
};
/** Notes where the groups are, for the web builder. */
export function fitGroups(graph: WorkflowGraph, rules: Rules): WorkflowGraph {
  const groups = groupsOf(graph);
  if (!groups.size) return graph;
  const rects = new Map(graph.nodes.map((node) => [node.id, rectOf(node, rules)]));
  let isSame = true;
  const notes = graph.notes!.map((note) => {
    const group = groups.get(note.id);
    if (!group) return note;
    const { x, y, width, height } = frameOf(group.steps.map((id) => rects.get(id)!));
    if (note.x === x && note.y === y && note.width === width && note.height === height) return note;
    isSame = false;
    return { ...note, x, y, width, height };
  });
  return isSame ? graph : { ...graph, notes };
}
/** Takes steps out of their groups. A group without steps goes, but no note that is none. */
function ungrouped(notes: WorkflowNote[] | undefined, which: ReadonlySet<string>): WorkflowNote[] | undefined {
  if (!notes?.some(({ steps }) => Array.isArray(steps) && steps.some((id) => which.has(id)))) return notes;
  return notes.flatMap((note) => {
    if (!Array.isArray(note.steps) || !note.steps.some((id) => which.has(id))) return [note];
    const steps = note.steps.filter((id) => !which.has(id));
    return steps.length ? [{ ...note, steps }] : [];
  });
}
/** Puts a frame around steps. They leave the groups they were in. */
export function group(graph: WorkflowGraph, which: readonly string[], text: string, rules: Rules): Made | null {
  const chosen = new Set(which);
  const steps = graph.nodes.filter(({ id }) => chosen.has(id)).map(({ id }) => id);
  if (!steps.length) return null;
  const id = newId('group', ids(graph.notes));
  const notes = ungrouped(graph.notes, chosen) ?? [];
  return { graph: fitGroups({ ...graph, notes: [...notes, { id, x: 0, y: 0, text, steps }] }, rules), id };
}
/** Steps leave their groups, and stay where they are. */
export function leaveGroup(graph: WorkflowGraph, which: readonly string[], rules: Rules): WorkflowGraph {
  const notes = ungrouped(graph.notes, new Set(which));
  return notes === graph.notes ? graph : fitGroups({ ...graph, notes }, rules);
}
/** A new step is in the group of those it was put to. */
function joined(made: Made | null, ...beside: string[]): Made | null {
  if (!made) return null;
  for (const [id, { steps }] of groupsOf(made.graph)) {
    if (!beside.every((one) => steps.includes(one))) continue;
    return { ...made, graph: { ...made.graph, notes: made.graph.notes!.map((note) => (note.id === id ? { ...note, steps: [...note.steps!, made.id] } : note)) } };
  }
  return made;
}

/** Makes sure that what came from elsewhere can be shown: broken lines go, missing ids and places are filled in. All else stays. */
export function readWorkflow(input: unknown): WorkflowGraph {
  const from = (typeof input === 'object' && input ? input : {}) as Partial<WorkflowGraph>;
  const list = <T>(items: readonly T[] | undefined): T[] => (Array.isArray(items) ? items.filter((item) => typeof item === 'object' && item) : []);
  const named = <T extends { id: string }>(items: T[], prefix: string): T[] => {
    const seen = new Set<string>();
    return items.map((item) => {
      const id = typeof item.id === 'string' && item.id && !seen.has(item.id) ? item.id : newId(prefix, seen);
      seen.add(id);
      return id === item.id ? item : { ...item, id };
    });
  };
  const nodes = named(list(from.nodes), 'step').map((node) => ({ ...node, type: String(node.type ?? 'step'), x: number(node.x, 0), y: number(node.y, 0) }));
  const steps = ids(nodes);
  const pairs = new Set<string>();
  const edges = list(from.edges).filter(({ from: a, to: b }) => {
    const pair = JSON.stringify([a, b]);
    if (!steps.has(a) || !steps.has(b) || a === b || pairs.has(pair)) return false;
    pairs.add(pair);
    return true;
  });
  const notes = named(list(from.notes), 'note').map((note) => ({ ...note, x: number(note.x, 0), y: number(note.y, 0), text: String(note.text ?? '') }));
  return { ...from, nodes, edges: named(edges, 'line'), notes };
}

export function mayConnect({ nodes, edges }: WorkflowGraph, from: string, to: string, { canConnect }: Rules): boolean {
  if (from === to || edges.some((edge) => edge.from === from && edge.to === to)) return false;
  const a = nodes.find(({ id }) => id === from);
  const b = nodes.find(({ id }) => id === to);
  return !!a && !!b && canConnect?.(a, b) !== false;
}
/** The first line of a condition is its Yes, the second its No. */
function answers({ edges }: WorkflowGraph, from: WorkflowNode, rules: Rules): Partial<WorkflowEdge> {
  if (!isCondition(from, rules)) return {};
  const count = edges.filter((edge) => edge.from === from.id && !edge.onError).length;
  return count === 0 ? { label: rules.labels.yes } : count === 1 ? { label: rules.labels.no } : {};
}
export interface Made {
  graph: WorkflowGraph;
  id: string;
}
export function connect(graph: WorkflowGraph, from: string, to: string, rules: Rules, isError = false): Made | null {
  if (!mayConnect(graph, from, to, rules)) return null;
  const id = newId('line', ids(graph.edges));
  const more = isError ? { onError: true, tone: 'danger' as const, label: rules.labels.onError } : answers(graph, graph.nodes.find((node) => node.id === from)!, rules);
  return { graph: { ...graph, edges: [...graph.edges, { id, from, to, ...more }] }, id };
}

const near = (at: number, { snap }: Rules): number => (snap > 0 ? Math.round(at / snap) * snap : at);
/** The settings a new step starts with. */
function settings({ fields = [] }: WorkflowStepType): Record<string, unknown> | undefined {
  if (!fields.length) return undefined;
  const config: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.kind === 'switches') field.items.forEach((item) => (config[item.key] = item.default ?? false));
    else if (field.default !== undefined) config[field.key] = field.default;
    else if (field.kind === 'select' && field.options?.length) config[field.key] = valueOf(field.options[0]);
    else if (field.kind === 'switch') config[field.key] = false;
  }
  return config;
}
const valueOf = (option: string | { value: string }): string => (typeof option === 'string' ? option : option.value);
function newStep(graph: WorkflowGraph, type: string, { x, y }: Point, rules: Rules): WorkflowNode {
  const known = rules.types.get(type);
  const config = known && settings(known);
  const { width, height } = rules.size;
  const own = width === CARD.width && height === CARD.height ? {} : { width, height };
  return { id: newId('step', ids(graph.nodes)), type, x: near(x, rules), y: near(y, rules), ...own, ...(config && { config }) };
}

/** Where a new step goes: `from` a step with a new line, into a `line`, or with its middle `at` a place. */
export type Place = { after: string } | { line: string } | { from: string; at: Point; isError?: boolean } | { at: Point };

export function addStep(graph: WorkflowGraph, type: string, place: Place, rules: Rules): Made | null {
  const { size } = rules;
  if ('line' in place) return addToLine(graph, type, place.line, rules);
  if ('after' in place) {
    const after = graph.nodes.find(({ id }) => id === place.after);
    if (!after) return null;
    // A step with one way out: the new one goes into that line. An answer or a dead end gets a line of its own.
    const out = graph.edges.filter(({ from }) => from === after.id);
    if (out.length === 1 && !isCondition(after, rules)) return addToLine(graph, type, out[0].id, rules);
    const rect = rectOf(after, rules);
    const at = free(graph, { x: rect.x + (rect.width - size.width) / 2, y: rect.y + rect.height + GAP.y }, { x: size.width + GAP.x, y: 0 }, rules);
    return joined(withLine(graph, newStep(graph, type, at, rules), after.id, rules), after.id);
  }
  const at = { x: place.at.x - size.width / 2, y: place.at.y - size.height / 2 };
  // A line that was let go of ends at the top of the new step, where the finger was.
  if ('from' in place) return withLine(graph, newStep(graph, type, { x: at.x, y: place.at.y }, rules), place.from, rules, place.isError);
  const node = newStep(graph, type, free(graph, at, { x: 0, y: size.height + GAP.y }, rules), rules);
  return { graph: { ...graph, nodes: [...graph.nodes, node] }, id: node.id };
}
/** The first place from `at` on, in steps of `by`, where nothing is. */
function free(graph: WorkflowGraph, at: Point, by: Point, rules: Rules): Point {
  const { width, height } = rules.size;
  const rects = graph.nodes.map((node) => rectOf(node, rules));
  const isTaken = ({ x, y }: Point) => rects.some((one) => x < one.x + one.width + 16 && x + width + 16 > one.x && y < one.y + one.height + 16 && y + height + 16 > one.y);
  let place = at;
  for (let turn = 0; turn < 20 && isTaken(place); turn += 1) place = { x: place.x + by.x, y: place.y + by.y };
  return place;
}
function withLine(graph: WorkflowGraph, node: WorkflowNode, from: string, rules: Rules, isError = false): Made | null {
  const made = connect({ ...graph, nodes: [...graph.nodes, node] }, from, node.id, rules, isError);
  return made && { graph: made.graph, id: node.id };
}
/** Makes room: what comes after the line moves on. */
function addToLine(graph: WorkflowGraph, type: string, line: string, rules: Rules): Made | null {
  const edge = graph.edges.find(({ id }) => id === line);
  const from = graph.nodes.find(({ id }) => id === edge?.from);
  const to = graph.nodes.find(({ id }) => id === edge?.to);
  if (!edge || !from || !to) return null;
  const [a, b, { width, height }] = [rectOf(from, rules), rectOf(to, rules), rules.size];
  const isBelow = b.y >= a.y + a.height + 16;
  const isBeside = !isBelow && b.x >= a.x + a.width + 16;
  const half = middle(routeEdge(a, b));
  const at = isBelow
    ? { x: a.x + (a.width - width) / 2, y: a.y + a.height + GAP.y }
    : isBeside
      ? { x: a.x + a.width + GAP.x, y: a.y + (a.height - height) / 2 }
      : { x: half.x - width / 2, y: half.y - height / 2 };
  const node = newStep(graph, type, at, rules);
  if (rules.canConnect?.(from, node) === false || rules.canConnect?.(node, to) === false) return null;
  const moves = isBelow || isBeside ? reachable(graph, to.id) : new Set<string>();
  moves.delete(from.id);
  const nodes = graph.nodes.map((one) => {
    if (!moves.has(one.id)) return one;
    if (isBelow) return one.y >= node.y - 1 ? { ...one, y: one.y + height + GAP.y } : one;
    return one.x >= node.x - 1 ? { ...one, x: one.x + width + GAP.x } : one;
  });
  const edges = graph.edges.map((one) => (one === edge ? { ...one, to: node.id } : one));
  const next = { ...graph, nodes: [...nodes, node], edges };
  const second: WorkflowEdge = { id: newId('line', ids(edges)), from: node.id, to: to.id, ...answers(next, node, rules) };
  return joined({ graph: { ...next, edges: [...edges, second] }, id: node.id }, from.id, to.id);
}
/** A step and all that lines lead to from it. */
function reachable({ edges }: WorkflowGraph, ...starts: string[]): Set<string> {
  const out = new Map<string, string[]>();
  for (const { from, to } of edges) out.get(from)?.push(to) ?? out.set(from, [to]);
  const seen = new Set(starts);
  const open = [...starts];
  while (open.length) for (const to of out.get(open.pop()!) ?? []) if (!seen.has(to)) seen.add(to), open.push(to);
  return seen;
}

/** Adds an empty note with its corner there. */
export function addNote(graph: WorkflowGraph, at: Point, rules: Rules): Made {
  const notes = graph.notes ?? [];
  const id = newId('note', ids(notes));
  return { graph: { ...graph, notes: [...notes, { id, x: near(at.x, rules), y: near(at.y, rules), ...NOTE, text: '' }] }, id };
}

export function remove(graph: WorkflowGraph, { kind, ids: gone }: WorkflowSelection, { canConnect }: Rules): WorkflowGraph {
  const isGone = new Set(gone);
  const stays = ({ id }: { id: string }) => !isGone.has(id);
  if (kind === 'note') return { ...graph, notes: graph.notes?.filter(stays) };
  if (kind === 'line') return { ...graph, edges: graph.edges.filter(stays) };
  const notes = ungrouped(graph.notes, isGone);
  const next = { ...graph, ...(notes && { notes }), nodes: graph.nodes.filter(stays), edges: graph.edges.filter(({ from, to }) => !isGone.has(from) && !isGone.has(to)) };
  if (gone.length > 1) return next;
  // A step taken out of a chain: its neighbors are joined, so the workflow does not break.
  const into = graph.edges.filter(({ to }) => isGone.has(to));
  const out = graph.edges.filter(({ from }) => isGone.has(from));
  if (into.length !== 1 || out.length !== 1) return next;
  const [{ from, to: _, ...more }, { to }] = [into[0], out[0]];
  if (!mayConnect(next, from, to, { canConnect } as Rules)) return next;
  return { ...next, edges: [...next.edges, { ...more, id: newId('line', ids(graph.edges)), from, to }] };
}

/** Moves steps or notes by so much; where they end up is on the grid. */
export function move(graph: WorkflowGraph, kind: 'step' | 'note', which: readonly string[], by: Point, rules: Rules): WorkflowGraph {
  // Held and let go of: also a step beside the grid stays where it is.
  if (!by.x && !by.y) return graph;
  const isMoved = new Set(which);
  const shift = <T extends Point & { id: string }>(items: T[]): T[] => {
    // Several keep their distances: the first one decides.
    const first = items.find(({ id }) => isMoved.has(id));
    if (!first) return items;
    const x = near(number(first.x, 0) + by.x, rules) - number(first.x, 0);
    const y = near(number(first.y, 0) + by.y, rules) - number(first.y, 0);
    return x || y ? items.map((item) => (isMoved.has(item.id) ? { ...item, x: number(item.x, 0) + x, y: number(item.y, 0) + y } : item)) : items;
  };
  if (kind === 'note') {
    const notes = shift(graph.notes ?? []);
    return notes === graph.notes || !graph.notes ? graph : { ...graph, notes };
  }
  const nodes = shift(graph.nodes);
  return nodes === graph.nodes ? graph : { ...graph, nodes };
}

export function tidy(graph: WorkflowGraph, rules: Rules): WorkflowGraph {
  if (!graph.nodes.length) return graph;
  const rects = graph.nodes.map((node) => ({ id: node.id, ...rectOf(node, rules) }));
  const places = tidyLayout(rects, graph.edges, bounds(rects));
  const nodes = graph.nodes.map((node) => {
    const { x, y } = places.get(node.id)!;
    return x === node.x && y === node.y ? node : { ...node, x, y };
  });
  return nodes.every((node, at) => node === graph.nodes[at]) ? graph : { ...graph, nodes };
}

const CLIP = 'editora-workflow';
/** Steps and the lines between them as text. The web builder takes it, and the other way round. */
export function copy(graph: WorkflowGraph, which: readonly string[]): string | null {
  const { nodes, edges } = graph;
  const keep = new Set(which);
  const steps = nodes.filter(({ id }) => keep.has(id));
  if (!steps.length) return null;
  // A group goes along when all of it does.
  const groups = [...groupsOf(graph).values()].filter((one) => one.steps.every((id) => keep.has(id))).map(({ note }) => note);
  return JSON.stringify({ [CLIP]: 1, nodes: steps, edges: edges.filter(({ from, to }) => keep.has(from) && keep.has(to)), ...(groups.length && { notes: groups }) });
}
/** Whether a text is copied steps. */
export function readCopy(text: string | null | undefined): Pick<WorkflowGraph, 'nodes' | 'edges' | 'notes'> | null {
  try {
    const data = JSON.parse(text ?? '');
    if (!data || typeof data !== 'object' || !(CLIP in data)) return null;
    const { nodes, edges, notes } = readWorkflow(data);
    return nodes.length ? { nodes, edges, notes } : null;
  } catch {
    return null;
  }
}
/** Adds copied steps with new ids: moved `by` so much, or with their middle `at` a place. */
export function paste(graph: WorkflowGraph, text: string, to: { by: number } | { at: Point }, rules: Rules): { graph: WorkflowGraph; ids: string[] } | null {
  const data = readCopy(text);
  const steps = data?.nodes.filter(({ type }) => !rules.types.size || rules.types.has(type)) ?? [];
  if (!data || !steps.length) return null;
  const { x, y, width, height } = bounds(steps.map((node) => rectOf(node, rules)).flatMap((one) => [one, { x: one.x + one.width, y: one.y + one.height }]));
  const by = 'by' in to ? { x: to.by, y: to.by } : { x: to.at.x - x - width / 2, y: to.at.y - y - height / 2 };
  const [taken, lines] = [ids(graph.nodes), ids(graph.edges)];
  const names = new Map<string, string>();
  const nodes = steps.map((node) => {
    const id = newId('step', taken);
    taken.add(id);
    names.set(node.id, id);
    return { ...node, id, x: near(node.x + by.x, rules), y: near(node.y + by.y, rules) };
  });
  const edges = data.edges.filter(({ from, to: end }) => names.has(from) && names.has(end)).map((edge) => {
    const id = newId('line', lines);
    lines.add(id);
    return { ...edge, id, from: names.get(edge.from)!, to: names.get(edge.to)! };
  });
  const known = ids(graph.notes);
  const groups = [...groupsOf({ ...data, nodes: steps }).values()].map(({ note, steps: own }) => {
    const id = newId('group', known);
    known.add(id);
    return { ...note, id, steps: own.map((one) => names.get(one)!) };
  });
  const next = { ...graph, nodes: [...graph.nodes, ...nodes], edges: [...graph.edges, ...edges], ...(groups.length && { notes: [...(graph.notes ?? []), ...groups] }) };
  return { graph: fitGroups(next, rules), ids: nodes.map(({ id }) => id) };
}

export function setDisabled(graph: WorkflowGraph, which: readonly string[], isDisabled: boolean): WorkflowGraph {
  const isMeant = new Set(which);
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      if (!isMeant.has(node.id) || !!node.disabled === isDisabled) return node;
      const { disabled: _, ...rest } = node;
      return isDisabled ? { ...rest, disabled: true } : rest;
    }),
  };
}

// Checks.

export interface Checks {
  /** `{{ value }}` in every text setting, not only where the setting says so. */
  expressions?: boolean;
  /** Values every step can use. A name that ends in `.*` stands for all below it. */
  values?: readonly WorkflowValue[];
  /** The options of a setting that fetches them, once they are there. */
  optionsOf?: (node: WorkflowNode, field: SelectField) => readonly WorkflowFieldOption[] | null;
}
/** What is wrong with a workflow, as the web builder finds it. */
export function findIssues(graph: WorkflowGraph, rules: Rules, { expressions = false, values = [], optionsOf }: Checks = {}): WorkflowIssue[] {
  const { labels, types } = rules;
  const found: WorkflowIssue[] = [];
  const { nodes, edges } = graph;
  const kind = (node: WorkflowNode) => types.get(node.type)?.kind;
  const triggers = nodes.filter((node) => kind(node) === 'trigger');
  if (nodes.length && !triggers.length && [...types.values()].some((type) => type.kind === 'trigger')) found.push({ message: labels.noTrigger });
  if (triggers.length) {
    const reached = reachable(graph, ...triggers.map(({ id }) => id));
    for (const { id } of nodes) if (!reached.has(id)) found.push({ nodeId: id, message: labels.unreachable, severity: 'warning' });
  }
  const out = new Map<string, WorkflowEdge[]>();
  const into = new Map<string, string[]>();
  for (const edge of edges) {
    out.get(edge.from)?.push(edge) ?? out.set(edge.from, [edge]);
    into.get(edge.to)?.push(edge.from) ?? into.set(edge.to, [edge.from]);
  }
  const steps = new Map(nodes.map((node) => [node.id, node]));
  const makes = (id: string, name: string) => !!types.get(steps.get(id)?.type ?? '')?.outputs?.some((output) => output.name === name);
  /** Steps that come after one that makes this value. Looked up once for each name, not for each step: large workflows are checked with each letter. */
  const after = new Map<string, Set<string>>();
  const isKnown = (id: string, name: string): boolean => {
    if (values.some((one) => one.name === name || (one.name.endsWith('.*') && name.startsWith(one.name.slice(0, -1))))) return true;
    let found = after.get(name);
    if (!found) {
      after.set(name, (found = new Set()));
      const open = nodes.filter((node) => makes(node.id, name)).map((node) => node.id);
      while (open.length)
        for (const { to } of out.get(open.pop()!) ?? []) {
          if (found.has(to)) continue;
          found.add(to);
          open.push(to);
        }
    }
    if (!found.has(id) || !makes(id, name)) return found.has(id);
    // In a loop, a step comes after itself, which does not count: look for another one that makes it.
    const seen = new Set([id]);
    const open = [id];
    while (open.length)
      for (const from of into.get(open.pop()!) ?? []) {
        if (seen.has(from)) continue;
        if (makes(from, name)) return true;
        seen.add(from);
        open.push(from);
      }
    return false;
  };
  const safely = <T>(run: () => T): T | null => {
    try {
      return run();
    } catch (error) {
      console.error(error);
      return null;
    }
  };
  for (const node of nodes) {
    const { id: nodeId } = node;
    const type = types.get(node.type);
    const lines = out.get(nodeId) ?? [];
    if (type?.kind === 'condition' && lines.filter(({ onError }) => !onError).length < 2) found.push({ nodeId, message: labels.conditionLines, severity: 'warning' });
    if (branchesOnError(node, rules) && !lines.some(({ onError }) => onError)) found.push({ nodeId, key: 'onError.then', message: labels.needsErrorLine, severity: 'warning' });
    // The settings of a step that is turned off need not be complete.
    if (node.disabled || !type) continue;
    const context = { node, config: node.config ?? {}, graph };
    for (const field of type.fields ?? []) {
      if (field.kind === 'switches') continue;
      const { key, label } = field;
      const stored = node.config?.[key];
      const value = stored === undefined ? field.default : stored;
      const isEmpty = value === undefined || value === null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length);
      const problem = (): string | null | undefined | void => {
        if (field.required && isEmpty) return fill(labels.required, { field: label });
        // While they are not known, nothing is wrong.
        const options = field.kind !== 'select' ? null : field.loadOptions ? optionsOf?.(node, field) : field.options?.length ? field.options : null;
        if (options && !isEmpty && !options.some((option) => valueOf(option) === String(value))) return fill(labels.notAnOption, { value: String(value), field: label });
        if ((field.kind === 'text' || field.kind === 'textarea') && (field.expressions ?? expressions) && typeof value === 'string') {
          const names = Array.from(value.matchAll(/\{\{\s*([^{}\s]+)\s*\}\}/g), (match) => match[1]);
          const unknown = names.find((name) => !isKnown(nodeId, name));
          if (unknown) return fill(labels.unknownValue, { name: `{{ ${unknown} }}` });
        }
        if (field.kind === 'number' && typeof value === 'number') {
          if (field.min !== undefined && value < field.min) return fill(labels.belowMin, { field: label, min: field.min });
          if (field.max !== undefined && value > field.max) return fill(labels.aboveMax, { field: label, max: field.max });
        }
        return safely(() => field.validate?.(value, context));
      };
      const message = problem();
      if (message) found.push({ nodeId, key, message });
    }
    const own = safely(() => type.validate?.(context)) ?? [];
    for (const one of Array.isArray(own) ? own : [own]) if (one) found.push(typeof one === 'string' ? { nodeId, message: one } : { nodeId, key: one.key, message: one.message });
  }
  return found;
}
