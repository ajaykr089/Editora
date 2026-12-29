import { fill, type WorkflowLabels } from './labels';
import type { WorkflowEdge, WorkflowGraph, WorkflowNode, WorkflowRun, WorkflowRunStep, WorkflowStepStatus } from './types';

/** `waiting`: it ran, and goes on when somebody answers. */
export type WorkflowRunStatus = WorkflowStepStatus | 'waiting';
/** How a step went, in words. */
export interface WorkflowRunLook {
  status: WorkflowRunStatus;
  /** "Ran", "Failed", or what the step says about itself. */
  label: string;
  /** "Score 72" */
  summary?: string;
  /** "2.31 s" */
  time?: string;
}

const RAN: ReadonlySet<WorkflowStepStatus> = new Set(['success', 'warning', 'error', 'running'] as const);
export const stepOf = (run: WorkflowRun | null | undefined, id: string): WorkflowRunStep | undefined => run?.steps?.[id];

/** "12 ms", "2.31 s" as on the web, and "3 min 20 s", "2 h 5 min", "4 d 3 h": an answer can take days. */
export function formatDuration(time: number, labels: WorkflowLabels): string {
  const say = (count: number | string, label: 'milliseconds' | 'seconds' | 'minutes' | 'hours' | 'days') => fill(labels[label], { count });
  if (time < 100) return say(Math.round(time), 'milliseconds');
  if (time < 59_995) return say((time / 1000).toFixed(2), 'seconds');
  const [seconds, minutes, hours] = [Math.round(time / 1000), Math.round(time / 60_000), Math.round(time / 3_600_000)];
  const two = (count: number, of: number, large: 'minutes' | 'hours' | 'days', small: 'seconds' | 'minutes' | 'hours') => [say(Math.floor(count / of), large), ...(count % of ? [say(count % of, small)] : [])].join(' ');
  if (seconds < 3600) return two(seconds, 60, 'minutes', 'seconds');
  if (minutes < 1440) return two(minutes, 60, 'hours', 'minutes');
  return two(hours, 24, 'days', 'hours');
}

const NAMES = { success: 'ran', warning: 'needsAttention', error: 'failed', running: 'running', skipped: 'skipped', pending: 'pending', waiting: 'waiting' } as const;
/** A step that is not in the run was skipped. */
export function lookOf(step: WorkflowRunStep | undefined, isWaiting: boolean, labels: WorkflowLabels): WorkflowRunLook {
  const status: WorkflowRunStatus = isWaiting ? 'waiting' : step?.status ?? 'skipped';
  // A status of a newer version still gets a name.
  const look: WorkflowRunLook = { status, label: step?.statusLabel || labels[NAMES[status] ?? 'ran'] };
  if (step?.summary) look.summary = step.summary;
  if (step?.duration !== undefined && Number.isFinite(step.duration)) look.time = formatDuration(step.duration, labels);
  return look;
}
/** The second line of a card: what came out, or else how it went, and how long it took. */
export const lineOf = ({ status, label, summary, time }: WorkflowRunLook): string => (status === 'skipped' || status === 'pending' ? label : [summary ?? label, time].filter(Boolean).join(' · '));
/** For a screen reader, which sees no colors. */
export const spokenOf = ({ label, summary, time }: WorkflowRunLook): string => [label, summary, time].filter(Boolean).join(', ');

/** Whether both look the same on a card, and on its lines. */
export const isSameStep = (a: WorkflowRunStep | undefined, b: WorkflowRunStep | undefined): boolean =>
  a === b || (!!a && !!b && a.status === b.status && a.startedAt === b.startedAt && a.duration === b.duration && a.summary === b.summary && a.statusLabel === b.statusLabel);

/** Whether the run went along a line: as the run says, or else when both ends ran, and not the later one first, as in a loop. */
export function isTaken(run: WorkflowRun, { id, from, to }: Pick<WorkflowEdge, 'id' | 'from' | 'to'>): boolean {
  const known = run.edges?.[id];
  if (known) return known === 'taken';
  const [a, b] = [stepOf(run, from), stepOf(run, to)];
  if (!a || !b || !RAN.has(a.status) || !RAN.has(b.status)) return false;
  return a.startedAt === undefined || b.startedAt === undefined || b.startedAt >= a.startedAt;
}
/** The steps in the order they ran, then those that did not. */
export function runOrder(nodes: readonly WorkflowNode[], run: WorkflowRun | null | undefined): WorkflowNode[] {
  const at = (node: WorkflowNode) => stepOf(run, node.id)?.startedAt;
  return [...nodes.filter((node) => at(node) !== undefined).sort((a, b) => at(a)! - at(b)!), ...nodes.filter((node) => at(node) === undefined)];
}
/** How long all of it took: to the end of the last step when the run does not say. */
export function runTotal(run: WorkflowRun): number {
  if (run.duration) return run.duration;
  let end = 0;
  for (const { startedAt = 0, duration = 0 } of Object.values(run.steps ?? {})) end = Math.max(end, startedAt + duration);
  return end;
}
/** The first step that needs a look. */
export const attentionIn = (nodes: readonly WorkflowNode[], run: WorkflowRun): WorkflowNode | undefined => runOrder(nodes, run).find(({ id }) => ['warning', 'error'].includes(stepOf(run, id)?.status ?? ''));
/** The step that started last and still runs. */
export function runningIn(nodes: readonly WorkflowNode[], run: WorkflowRun | null | undefined, waiting: readonly string[]): string | undefined {
  const all = runOrder(nodes, run).filter(({ id }) => stepOf(run, id)?.status === 'running' && !waiting.includes(id));
  return all[all.length - 1]?.id;
}

/** Steps a run can still come to: those behind what has started, or all when nothing has. */
export function aheadOf({ nodes, edges }: WorkflowGraph, run: WorkflowRun, waiting: readonly string[]): string[] {
  const next = new Map<string, string[]>();
  for (const { from, to } of edges) {
    const known = next.get(from);
    if (known) known.push(to);
    else next.set(from, [to]);
  }
  const begun = nodes.map(({ id }) => id).filter((id) => {
    const step = stepOf(run, id);
    return waiting.includes(id) || (!!step && RAN.has(step.status));
  });
  if (!begun.length) return nodes.map(({ id }) => id);
  const found = new Set<string>();
  for (const left = [...begun]; left.length; ) {
    for (const id of next.get(left.pop()!) ?? []) {
      if (found.has(id)) continue;
      found.add(id);
      left.push(id);
    }
  }
  return [...found];
}
