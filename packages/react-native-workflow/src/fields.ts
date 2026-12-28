import type { Rules } from './model';
import { titleOf } from './model';
import type { WorkflowErrorHandling, WorkflowField, WorkflowFieldOption, WorkflowGraph, WorkflowNode, WorkflowStepType, WorkflowValue } from './types';

/*
 * What the settings of a step are and may be. The rules are those of the builder in `@editora/workflow`.
 */

export type SelectField = Extract<WorkflowField, { kind: 'select' }>;

/** A value that `{{ name }}` can stand for in a step. */
export interface WorkflowKnownValue {
  name: string;
  type: string;
  /** The step that makes it, or what your app says about it. */
  from: string;
  /** The id of that step. */
  nodeId?: string;
}

export const settingOf = (node: WorkflowNode, key: string, other?: unknown): unknown => {
  const value = node.config?.[key];
  return value === undefined ? other : value;
};

/** What the steps before this one make, the nearest first, and then the values of the app. */
export function valuesFor(graph: WorkflowGraph, id: string, rules: Rules, values: readonly WorkflowValue[] = []): WorkflowKnownValue[] {
  const steps = new Map(graph.nodes.map((node) => [node.id, node]));
  const into = new Map<string, string[]>();
  for (const { from, to } of graph.edges) into.get(to)?.push(from) ?? into.set(to, [from]);
  const found = new Map<string, WorkflowKnownValue>();
  const seen = new Set([id]);
  let near = [id];
  while (near.length) {
    const next: string[] = [];
    for (const from of near.flatMap((one) => into.get(one) ?? [])) {
      const node = steps.get(from);
      if (seen.has(from) || !node) continue;
      seen.add(from);
      next.push(from);
      for (const { name, type } of rules.types.get(node.type)?.outputs ?? []) if (!found.has(name)) found.set(name, { name, type, from: titleOf(node, rules), nodeId: from });
    }
    near = next;
  }
  for (const { name: own, type = '', description = '' } of values) {
    const name = own.endsWith('.*') ? own.slice(0, -1) : own;
    if (!found.has(name)) found.set(name, { name, type, from: description });
  }
  return [...found.values()];
}

/** The `{{ na` that is being written before the caret. */
export function openValue(text: string, caret: number): { start: number; end: number; search: string } | null {
  const found = /\{\{\s*([^{}\s]*)$/.exec(text.slice(0, caret));
  return found && { start: found.index, end: caret, search: found[1].toLowerCase() };
}
/** Puts `{{ name }}` there. A `}}` that is there already is used. */
export function putValue(text: string, { start, end }: { start: number; end: number }, name: string): { text: string; caret: number } {
  const own = `{{ ${name} }}`;
  // After "secrets." the rest of the name is still to be written.
  const caret = start + (name.endsWith('.') ? own.length - 3 : own.length);
  return { text: text.slice(0, start) + own + text.slice(end).replace(/^[^{}\s]*\s*\}\}/, ''), caret };
}
/** Where the caret is after a change. The phone tells it too, on some before the change and on others after it. */
export function caretIn(before: string, after: string, caret: number): number {
  const more = after.length - before.length;
  const fits = (at: number) => at >= Math.max(0, more) && at <= after.length && after.slice(at) === before.slice(at - more);
  // Nothing before it changed either; when a marked part was replaced, that is not so.
  const isExact = (at: number) => fits(at) && after.startsWith(before.slice(0, Math.min(at, at - more)));
  for (const is of [isExact, fits]) for (const at of [caret + more, caret]) if (is(at)) return at;
  let same = 0;
  while (same < Math.min(before.length, after.length) && before[before.length - 1 - same] === after[after.length - 1 - same]) same += 1;
  return after.length - same;
}

/** Digits of all scripts, and a comma where people write one. Nothing when it is no number (yet). */
export function readNumber(text: string): number | undefined {
  const plain = text
    .replace(/[\u0660-\u0669\u06f0-\u06f9\u0966-\u096f]/g, (digit) => String(digit.charCodeAt(0) - (digit < '\u066a' ? 0x660 : digit < '\u06fa' && digit > '\u06ef' ? 0x6f0 : 0x966)))
    .replace(/\u2212/g, '-')
    .replace(/[,\u066b]/g, '.')
    .trim();
  const value = plain ? Number(plain) : NaN;
  return Number.isFinite(value) ? value : undefined;
}

export const hasErrorHandling = (type: WorkflowStepType | undefined, errorHandling: boolean): boolean => type?.kind !== 'trigger' && (type?.errorHandling ?? errorHandling);
/** What happens when a step fails, after a change. Only what differs from the usual is kept. */
export function failing(node: WorkflowNode, change: Partial<WorkflowErrorHandling>): WorkflowErrorHandling | undefined {
  const { retries = 0, retryDelay = 5, then, ...rest } = { ...node.onError, ...change };
  const times = Math.min(10, Math.max(0, Math.floor(retries)));
  const next: WorkflowErrorHandling = { ...rest, ...(times && { retries: times, retryDelay: Math.max(0, retryDelay) }), ...(then && then !== 'stop' && { then }) };
  return Object.keys(next).length ? next : undefined;
}

export const optionOf = (option: string | WorkflowFieldOption): WorkflowFieldOption => (typeof option === 'string' ? { value: option, label: option } : option);
export interface WorkflowOptions {
  /** `idle`: nobody has asked for them yet. */
  status: 'idle' | 'loading' | 'ready' | 'error';
  options: WorkflowFieldOption[];
}
/** The options that were fetched, for each step and for what they depend on. */
export class Options {
  private readonly kept = new Map<string, WorkflowOptions>();
  /** Another number when there is something new. */
  turn = 0;
  tell: () => void = () => {};

  private keep(key: string, status: WorkflowOptions['status'], options: WorkflowFieldOption[] = []): void {
    this.kept.set(key, { status, options });
    this.turn += 1;
    this.tell();
  }
  static key = (node: WorkflowNode, { key, dependsOn = [] }: SelectField): string => JSON.stringify([node.id, key, dependsOn.map((one) => node.config?.[one] ?? null)]);
  get(node: WorkflowNode, field: SelectField): WorkflowOptions {
    const own = (field.options ?? []).map(optionOf);
    if (!field.loadOptions) return { status: 'ready', options: own };
    const { status, options } = this.kept.get(Options.key(node, field)) ?? { status: 'idle' as const, options: [] };
    const known = new Set(own.map(({ value }) => value));
    return { status, options: [...own, ...options.filter(({ value }) => !known.has(value))] };
  }
  /** Fetches them, unless they are there or on their way. */
  load(node: WorkflowNode, field: SelectField, graph: WorkflowGraph): void {
    const key = Options.key(node, field);
    const { status } = this.kept.get(key) ?? {};
    if (!field.loadOptions || status === 'ready' || status === 'loading') return;
    this.keep(key, 'loading');
    const asked = this.kept.get(key);
    // An answer to a question that was dropped meanwhile is none.
    const answer = (to: WorkflowOptions['status'], options?: WorkflowFieldOption[]) => void (this.kept.get(key) === asked && this.keep(key, to, options));
    Promise.resolve()
      .then(() => field.loadOptions!({ node, config: node.config ?? {}, graph }))
      .then(
        (options) => answer('ready', Array.isArray(options) ? options.map(optionOf) : []),
        (error: unknown) => {
          console.error(error);
          answer('error');
        },
      );
  }
  drop(): void {
    this.kept.clear();
    this.turn += 1;
    this.tell();
  }
}
