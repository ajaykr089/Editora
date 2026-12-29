/**
 * Runs a workflow the builder made: `@editora/workflow/runner`.
 *
 * No DOM and no dependencies, so it runs on a server, in a worker or in the browser. You write one handler per step
 * type; the runner walks the lines, fills in `{{ values }}`, retries, follows error lines, passes over turned-off steps,
 * and returns a `WorkflowRun` the builder's run view can show.
 */
import { WORKFLOW_EXPRESSION } from './model';
import type {
  WorkflowEdge,
  WorkflowGraph,
  WorkflowNode,
  WorkflowRun,
  WorkflowRunStep,
  WorkflowRunTone,
  WorkflowStepType,
} from './types';

/** What a step handler gets. */
export interface WorkflowStepContext {
  /** A copy of the step, as stored in the workflow. */
  node: WorkflowNode;
  /** The step's settings, with every `{{ name }}` filled in. */
  config: Record<string, unknown>;
  /** Every value so far: your `values`, then what earlier steps returned. */
  values: Readonly<Record<string, unknown>>;
  /** Looks a value up by name, such as `review.score` or `secrets.token`. */
  value: (name: string) => unknown;
  /** 1 on the first try, 2 on the first retry, and so on. */
  attempt: number;
  /** Aborted when the run is cancelled: pass it to `fetch` and the like. */
  signal: AbortSignal;
  /** Adds a line to the step's logs (the run view's Logs tab). */
  log: (message: string) => void;
  /** Waits, unless the run is cancelled first. */
  sleep: (ms: number) => Promise<void>;
  runId: string;
}

/** What a step handler returns. Returning nothing means the step ran and made no values. */
export interface WorkflowStepResult {
  /** Values later steps can use, by the names in the step type's `outputs`: `{ 'review.score': 72 }`. */
  values?: Record<string, unknown>;
  /**
   * Which lines to follow. A condition answers `true` (its Yes line) or `false` (its No line); any step can name the
   * label of a line, or several. Left out, every ordinary line is followed.
   */
  branch?: boolean | string | string[];
  /** `warning` shows the step as needing attention; it still counts as ran. */
  status?: 'success' | 'warning';
  /** Short result on the card: "Score 72". */
  summary?: string;
  /** Text of the Status column, instead of Ran. */
  statusLabel?: string;
  /** What the run view's Output tab shows. Its `data` defaults to `values`. */
  output?: WorkflowRunStep['output'];
  /**
   * Pause the run here, for something that takes hours, such as an approval. The run returns with outcome `waiting`
   * and a `state` to keep; `resumeWorkflow` finishes the step later and carries on.
   */
  wait?: boolean;
}

export type WorkflowStepHandler = (
  step: WorkflowStepContext,
) => WorkflowStepResult | void | Promise<WorkflowStepResult | void>;

export type WorkflowRunOutcome = 'succeeded' | 'failed' | 'waiting' | 'cancelled';

export interface WorkflowRunnerLabels {
  yes: string;
  no: string;
  succeeded: string;
  failed: string;
  waiting: string;
  cancelled: string;
  running: string;
  turnedOff: string;
  /** Status of a step that failed and the run carried on. */
  failedContinued: string;
  /** "Try {attempt} of {total} failed: {message}" */
  tryFailed: string;
  /** "{name} has no value" */
  noValue: string;
  /** "No handler for the step type {type}" */
  noHandler: string;
  /** "No line labelled {label}" */
  noLine: string;
  conditionNeedsAnswer: string;
  /** "Stopped after {count} steps: the workflow may loop forever" */
  tooManySteps: string;
  /** "Ran again ({count})" */
  ranAgain: string;
}

export interface WorkflowRunOptions {
  /** One handler per step type, keyed by `WorkflowStepType.type`. */
  steps: Record<string, WorkflowStepHandler>;
  /** Values every step can use: `{ 'workflow.name': 'Publish', secrets: { token } }`. Nested objects work with dots. */
  values?: Record<string, unknown>;
  /** The step to start at. Needed when more than one step could start the workflow. */
  start?: string;
  /** The builder's step types: they say which steps are triggers and conditions. */
  stepTypes?: WorkflowStepType[];
  /** Cancels the run. The step running gets the signal too. */
  signal?: AbortSignal;
  /** Called as each step starts and ends, with the run so far: pass it to the builder's `run` option. */
  onUpdate?: (run: WorkflowRun) => void;
  /** Stops a workflow that would loop forever. Default 500 steps. */
  maxSteps?: number;
  /**
   * How many steps may run at the same time. Steps on different branches run together (each branch still runs in
   * order); `1` runs one step at a time. Default: no limit.
   */
  concurrency?: number;
  runId?: string;
  /** Shown after the workflow title, such as "Run #12". */
  label?: string;
  labels?: Partial<WorkflowRunnerLabels>;
  /** For tests: the clock and the wait between retries. */
  now?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** Where a run stands, as plain JSON: keep it while a step waits, and pass it to `resumeWorkflow`. */
export interface WorkflowRunState {
  version: 1;
  runId: string;
  label?: string;
  /** When the run started, in ms since 1970. */
  startedAt: number;
  values: Record<string, unknown>;
  steps: Record<string, WorkflowRunStep>;
  /** Lines followed (`taken`) or ruled out (`dead`) so far. */
  edges: Record<string, 'taken' | 'dead'>;
  /** Steps done, skipped, ruled out or waiting. */
  nodes: Record<string, 'done' | 'dead' | 'waiting'>;
  queue: string[];
  count: number;
  start: string;
}

export interface WorkflowRunResult {
  outcome: WorkflowRunOutcome;
  /** For the builder's run view: `builder.setOptions({ mode: 'run', run })`. */
  run: WorkflowRun;
  /** Every value at the end of the run. */
  values: Record<string, unknown>;
  /** Why the run failed or stopped. */
  error?: { nodeId?: string; message: string };
  /** Steps that returned `wait`. */
  waiting: string[];
  state: WorkflowRunState;
}

export const DEFAULT_RUNNER_LABELS: WorkflowRunnerLabels = {
  yes: 'Yes',
  no: 'No',
  succeeded: 'Succeeded',
  failed: 'Failed',
  waiting: 'Waiting',
  cancelled: 'Cancelled',
  running: 'Running',
  turnedOff: 'Turned off',
  failedContinued: 'Failed · carried on',
  tryFailed: 'Try {attempt} of {total} failed: {message}',
  noValue: '{name} has no value',
  noHandler: 'No handler for the step type {type}',
  noLine: 'No line labelled {label}',
  conditionNeedsAnswer: 'A condition must answer with branch: true or false',
  tooManySteps: 'Stopped after {count} steps: the workflow may loop forever',
  ranAgain: 'Ran again ({count})',
};

const fill = (text: string, vars: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Looks a value up by name: an exact key first (`'review.score'`), then into nested objects (`secrets.token` in
 * `{ secrets: { token } }`), longest key first.
 */
export function lookupValue(values: Record<string, unknown>, name: string): unknown {
  if (Object.prototype.hasOwnProperty.call(values, name)) return values[name];
  const parts = name.split('.');
  for (let cut = parts.length - 1; cut > 0; cut--) {
    const key = parts.slice(0, cut).join('.');
    if (!Object.prototype.hasOwnProperty.call(values, key)) continue;
    let cur: unknown = values[key];
    for (const part of parts.slice(cut)) {
      if (!isObject(cur) && !Array.isArray(cur)) return undefined;
      cur = (cur as Record<string, unknown>)[part];
    }
    return cur;
  }
  return undefined;
}

/**
 * Fills `{{ name }}` in a setting, and in every string inside an object or a list. A setting that is exactly one
 * `{{ name }}` takes the value as it is (a number stays a number); text around it makes a string. `missing` hears of
 * each name with no value, which becomes empty text.
 */
export function fillExpressions<T>(value: T, lookup: (name: string) => unknown, missing?: (name: string) => void): T {
  if (typeof value === 'string') {
    if (!value.includes('{{')) return value;
    const whole = /^\{\{\s*([^{}\s]+)\s*\}\}$/.exec(value);
    if (whole) {
      const v = lookup(whole[1]);
      if (v === undefined) missing?.(whole[1]);
      return (v === undefined ? '' : v) as T;
    }
    return value.replace(WORKFLOW_EXPRESSION, (_, name: string) => {
      const v = lookup(name);
      if (v === undefined || v === null) {
        if (v === undefined) missing?.(name);
        return '';
      }
      return typeof v === 'object' ? JSON.stringify(v) : String(v);
    }) as T;
  }
  if (Array.isArray(value)) return value.map((v) => fillExpressions(v, lookup, missing)) as T;
  if (isObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = fillExpressions(v, lookup, missing);
    return out as T;
  }
  return value;
}

const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(abortError(signal));
    const timer = setTimeout(done, Math.max(0, ms));
    function done() {
      signal.removeEventListener('abort', stop);
      resolve();
    }
    function stop() {
      clearTimeout(timer);
      reject(abortError(signal));
    }
    signal.addEventListener('abort', stop, { once: true });
  });
}

function abortError(signal: AbortSignal): unknown {
  return signal.reason ?? new Error('Cancelled');
}

class StepFailure extends Error {
  /** A problem with the workflow itself: retrying does not help. */
  constructor(message: string, readonly final = false) {
    super(message);
  }
}

class Runner {
  private readonly labels: WorkflowRunnerLabels;
  private readonly kinds = new Map<string, WorkflowStepType['kind']>();
  private readonly nodes = new Map<string, WorkflowNode>();
  private readonly out = new Map<string, WorkflowEdge[]>();
  private readonly into = new Map<string, WorkflowEdge[]>();
  /** Lines back to an earlier step (loops): they start the loop again rather than gate the step. */
  private readonly back = new Set<string>();
  /** Lines into the start or another trigger: a run never follows them. */
  private readonly ignored = new Set<string>();
  private readonly signal: AbortSignal;
  private readonly controller = new AbortController();
  private readonly now: () => number;
  private error?: { nodeId?: string; message: string };
  private stopped = false;
  /** Goes up each time a loop starts a step again: a result from an earlier time round is dropped. */
  private readonly generation = new Map<string, number>();

  constructor(
    private readonly graph: WorkflowGraph,
    private readonly opts: WorkflowRunOptions,
    private readonly state: WorkflowRunState,
  ) {
    this.labels = { ...DEFAULT_RUNNER_LABELS, ...opts.labels };
    this.now = opts.now ?? Date.now;
    for (const t of opts.stepTypes ?? []) this.kinds.set(t.type, t.kind);
    for (const n of graph.nodes) {
      this.nodes.set(n.id, n);
      this.out.set(n.id, []);
      this.into.set(n.id, []);
    }
    for (const e of graph.edges) {
      if (!this.nodes.has(e.from) || !this.nodes.has(e.to) || e.from === e.to) continue;
      this.out.get(e.from)!.push(e);
      this.into.get(e.to)!.push(e);
      if (e.to === state.start || this.kind(this.nodes.get(e.to)!) === 'trigger') this.ignored.add(e.id);
    }
    this.findLoops();
    // Cancelling the caller's signal cancels the step running too.
    const outer = opts.signal;
    if (outer?.aborted) this.controller.abort(outer.reason);
    else outer?.addEventListener('abort', () => this.controller.abort(outer.reason), { once: true });
    this.signal = this.controller.signal;
  }

  private kind(node: WorkflowNode): WorkflowStepType['kind'] {
    return this.kinds.get(node.type);
  }

  /** A depth-first walk from the start: a line to a step still on the walk's path closes a loop. */
  private findLoops(): void {
    const onPath = new Set<string>();
    const seen = new Set<string>();
    const stack: Array<{ id: string; i: number }> = [{ id: this.state.start, i: 0 }];
    onPath.add(this.state.start);
    seen.add(this.state.start);
    while (stack.length) {
      const top = stack[stack.length - 1];
      const edges = this.out.get(top.id) ?? [];
      if (top.i >= edges.length) {
        onPath.delete(top.id);
        stack.pop();
        continue;
      }
      const e = edges[top.i++];
      if (this.ignored.has(e.id)) continue;
      if (onPath.has(e.to)) this.back.add(e.id);
      else if (!seen.has(e.to)) {
        seen.add(e.to);
        onPath.add(e.to);
        stack.push({ id: e.to, i: 0 });
      }
    }
  }

  /** Lines that gate a step: not loops, not lines into a trigger. */
  private gates(id: string): WorkflowEdge[] {
    return (this.into.get(id) ?? []).filter((e) => !this.back.has(e.id) && !this.ignored.has(e.id));
  }

  /** At the start: steps the start cannot reach are ruled out, so steps they lead into do not wait for them. */
  begin(): void {
    const reached = new Set<string>([this.state.start]);
    const stack = [this.state.start];
    while (stack.length) {
      const id = stack.pop()!;
      for (const e of this.out.get(id) ?? []) {
        if (this.ignored.has(e.id) || reached.has(e.to)) continue;
        reached.add(e.to);
        stack.push(e.to);
      }
    }
    for (const n of this.graph.nodes) if (!reached.has(n.id)) this.rule(n.id);
    this.state.queue.push(this.state.start);
  }

  /** A step that will not run this time: its lines are ruled out too. */
  private rule(id: string): void {
    if (this.state.nodes[id]) return;
    this.state.nodes[id] = 'dead';
    for (const e of this.out.get(id) ?? []) this.resolve(e, 'dead');
  }

  private resolve(edge: WorkflowEdge, how: 'taken' | 'dead'): void {
    if (this.ignored.has(edge.id)) return;
    if (this.back.has(edge.id)) {
      if (how === 'taken') this.loop(edge.to);
      return;
    }
    this.state.edges[edge.id] = how;
    this.settle(edge.to);
  }

  /** Queues a step once every line into it is followed or ruled out, and at least one was followed. */
  private settle(id: string): void {
    if (this.state.nodes[id] || this.state.queue.includes(id)) return;
    const gates = this.gates(id);
    if (gates.some((e) => !this.state.edges[e.id])) return;
    if (gates.some((e) => this.state.edges[e.id] === 'taken')) this.state.queue.push(id);
    else this.rule(id);
  }

  /** A loop goes back to `target`: everything after it can run again. */
  private loop(target: string): void {
    const region = new Set<string>([target]);
    const stack = [target];
    while (stack.length) {
      const id = stack.pop()!;
      for (const e of this.out.get(id) ?? []) {
        if (this.back.has(e.id) || this.ignored.has(e.id) || region.has(e.to)) continue;
        region.add(e.to);
        stack.push(e.to);
      }
    }
    for (const id of region) {
      this.generation.set(id, (this.generation.get(id) ?? 0) + 1);
      delete this.state.nodes[id];
      if (id !== target) delete this.state.steps[id];
      for (const e of this.into.get(id) ?? []) if (region.has(e.from)) delete this.state.edges[e.id];
    }
    this.state.queue = this.state.queue.filter((id) => !region.has(id));
    this.state.queue.push(target);
  }

  private update(): void {
    this.opts.onUpdate?.(this.snapshot('running'));
  }

  private outcome(): WorkflowRunOutcome {
    if (this.error && this.signal.aborted) return 'cancelled';
    if (this.error) return 'failed';
    if (Object.values(this.state.nodes).includes('waiting')) return 'waiting';
    return 'succeeded';
  }

  private snapshot(outcome: WorkflowRunOutcome | 'running'): WorkflowRun {
    const tones: Record<WorkflowRunOutcome | 'running', WorkflowRunTone> = {
      succeeded: 'success',
      failed: 'danger',
      waiting: 'info',
      cancelled: 'neutral',
      running: 'info',
    };
    const run: WorkflowRun = {
      id: this.state.runId,
      status: { label: this.labels[outcome], tone: tones[outcome] },
      duration: Math.max(0, this.now() - this.state.startedAt),
      steps: copy(this.state.steps),
      edges: { ...this.state.edges },
    };
    if (this.state.label) run.label = this.state.label;
    return run;
  }

  result(): WorkflowRunResult {
    const outcome = this.outcome();
    const result: WorkflowRunResult = {
      outcome,
      run: this.snapshot(outcome),
      values: copy(this.state.values),
      waiting: Object.keys(this.state.nodes).filter((id) => this.state.nodes[id] === 'waiting'),
      state: copy(this.state),
    };
    if (this.error) result.error = { ...this.error };
    return result;
  }

  /**
   * Starts queued steps, up to `concurrency` at once, until nothing is left. When the run stops (a failure, the step
   * limit, cancelling), steps already running finish, and no new one starts.
   */
  async drain(): Promise<void> {
    const max = this.opts.maxSteps ?? 500;
    const limit = Math.max(1, Math.floor(Number(this.opts.concurrency ?? Infinity)) || 1);
    const running = new Set<Promise<void>>();
    for (;;) {
      while (!this.stopped && this.state.queue.length && running.size < limit) {
        if (this.signal.aborted) {
          this.fail({ message: this.labels.cancelled });
          break;
        }
        const id = this.state.queue.shift()!;
        if (this.state.count >= max) {
          this.fail({ nodeId: id, message: fill(this.labels.tooManySteps, { count: max }) });
          break;
        }
        this.state.count += 1;
        const task: Promise<void> = this.runStep(this.nodes.get(id)!).finally(() => running.delete(task));
        running.add(task);
      }
      if (!running.size) break;
      await Promise.race(running);
    }
  }

  /** Ends the run with its first problem. */
  private fail(error: { nodeId?: string; message: string }): void {
    this.error ??= error;
    this.stopped = true;
  }

  private async runStep(node: WorkflowNode): Promise<void> {
    const generation = this.generation.get(node.id) ?? 0;
    const at = this.now() - this.state.startedAt;
    const again = this.state.steps[node.id];
    if (node.disabled) {
      this.state.steps[node.id] = { status: 'skipped', statusLabel: this.labels.turnedOff, startedAt: at, duration: 0 };
      this.state.nodes[node.id] = 'done';
      // A turned-off condition has no answer, so the path stops there.
      const pass = this.kind(node) === 'condition' ? [] : this.ordinary(node);
      this.follow(node, pass);
      this.update();
      return;
    }
    const logs: string[] = [];
    if (again && again.status !== 'skipped') {
      const count = (again.logs?.filter((l) => l.startsWith('↻')).length ?? 0) + 2;
      logs.push(`↻ ${fill(this.labels.ranAgain, { count })}`);
    }
    this.state.steps[node.id] = { status: 'running', startedAt: at, logs };
    this.update();

    const handler = this.opts.steps[node.type];
    const retries = Math.max(0, Math.floor(Number(node.onError?.retries) || 0));
    const delay = Math.max(0, Number(node.onError?.retryDelay) || 0) * 1000;
    const total = retries + 1;
    const sleep = (ms: number) => (this.opts.sleep ?? defaultSleep)(ms, this.signal);
    let result: WorkflowStepResult | void = undefined;
    let failure: string | null = null;
    for (let attempt = 1; attempt <= total; attempt++) {
      failure = null;
      try {
        if (!handler) {
          if (node.id !== this.state.start) throw new StepFailure(fill(this.labels.noHandler, { type: node.type }), true);
          result = undefined;
        } else {
          const lookup = (name: string) => lookupValue(this.state.values, name);
          const config = fillExpressions(copy(node.config ?? {}), lookup, (name) =>
            logs.push(fill(this.labels.noValue, { name })),
          );
          result = await handler({
            node: copy(node),
            config,
            values: { ...this.state.values },
            value: lookup,
            attempt,
            signal: this.signal,
            log: (message) => logs.push(String(message)),
            sleep,
            runId: this.state.runId,
          });
        }
        this.checkBranch(node, result || undefined);
        break;
      } catch (err) {
        failure = err instanceof Error ? err.message : String(err);
        const final = err instanceof StepFailure && err.final;
        if (this.signal.aborted || final || attempt === total) break;
        logs.push(fill(this.labels.tryFailed, { attempt, total, message: failure }));
        try {
          await sleep(delay);
        } catch {
          break;
        }
      }
    }
    // A loop started this step again while it ran: this result is from the time before.
    if ((this.generation.get(node.id) ?? 0) !== generation) return;
    const step = this.state.steps[node.id];
    step.duration = Math.max(0, this.now() - this.state.startedAt - at);
    if (failure !== null) this.failed(node, step, failure);
    else this.finished(node, step, result || {});
    this.update();
  }

  /** A wrong answer is a problem with the workflow, not something a retry fixes. */
  private checkBranch(node: WorkflowNode, result: WorkflowStepResult | undefined): void {
    if (result?.wait) return;
    const branch = result?.branch;
    if (branch === undefined) {
      if (this.kind(node) === 'condition') throw new StepFailure(this.labels.conditionNeedsAnswer, true);
      return;
    }
    this.chosen(node, branch);
  }

  private ordinary(node: WorkflowNode): WorkflowEdge[] {
    return (this.out.get(node.id) ?? []).filter((e) => !e.onError);
  }

  private chosen(node: WorkflowNode, branch: boolean | string | string[]): WorkflowEdge[] {
    const lines = this.ordinary(node);
    const named = (label: string) => lines.filter((e) => (e.label ?? '').trim().toLowerCase() === label.trim().toLowerCase());
    if (typeof branch === 'boolean') {
      const label = branch ? this.labels.yes : this.labels.no;
      const found = named(label);
      if (found.length) return found;
      // Lines made before a rename: the builder labels a condition's first line Yes and its second No.
      const byOrder = lines[branch ? 0 : 1];
      if (byOrder) return [byOrder];
      throw new StepFailure(fill(this.labels.noLine, { label }), true);
    }
    const out: WorkflowEdge[] = [];
    for (const label of Array.isArray(branch) ? branch : [branch]) {
      const found = named(String(label));
      if (!found.length) throw new StepFailure(fill(this.labels.noLine, { label: String(label) }), true);
      out.push(...found);
    }
    return out;
  }

  /** Follows `take` out of the step and rules out its other lines. */
  private follow(node: WorkflowNode, take: WorkflowEdge[]): void {
    const chosen = new Set(take.map((e) => e.id));
    for (const e of this.out.get(node.id) ?? []) if (!chosen.has(e.id)) this.resolve(e, 'dead');
    for (const e of take) this.resolve(e, 'taken');
  }

  private finished(node: WorkflowNode, step: WorkflowRunStep, result: WorkflowStepResult): void {
    if (result.values) Object.assign(this.state.values, copy(result.values));
    step.status = result.wait ? 'running' : result.status === 'warning' ? 'warning' : 'success';
    if (result.summary !== undefined) step.summary = result.summary;
    if (result.wait) step.statusLabel = result.statusLabel ?? this.labels.waiting;
    else if (result.statusLabel !== undefined) step.statusLabel = result.statusLabel;
    const data = result.output?.data ?? result.values;
    if (result.output || data !== undefined) step.output = copy({ ...result.output, ...(data !== undefined ? { data } : {}) });
    if (!step.logs?.length) delete step.logs;
    if (result.wait) {
      delete step.duration;
      this.state.nodes[node.id] = 'waiting';
      return;
    }
    this.state.nodes[node.id] = 'done';
    this.follow(node, result.branch === undefined ? this.ordinary(node) : this.chosen(node, result.branch));
  }

  private failed(node: WorkflowNode, step: WorkflowRunStep, message: string): void {
    step.status = 'error';
    (step.logs ??= []).push(message);
    this.state.nodes[node.id] = 'done';
    if (this.signal.aborted) {
      step.statusLabel = this.labels.cancelled;
      this.fail({ nodeId: node.id, message: this.labels.cancelled });
      return;
    }
    const then = node.onError?.then ?? 'stop';
    const errorLines = (this.out.get(node.id) ?? []).filter((e) => e.onError);
    if (then === 'continue') {
      step.statusLabel = this.labels.failedContinued;
      this.follow(node, this.ordinary(node));
    } else if (then === 'branch' && errorLines.length) {
      this.follow(node, errorLines);
    } else {
      this.fail({ nodeId: node.id, message });
    }
  }

  /** Finishes a waiting step with what happened while the run waited. */
  complete(nodeId: string, result: WorkflowStepResult): void {
    const node = this.nodes.get(nodeId);
    if (!node || this.state.nodes[nodeId] !== 'waiting') throw new Error(`${nodeId} is not waiting`);
    const step = this.state.steps[nodeId];
    step.duration = Math.max(0, this.now() - this.state.startedAt - (step.startedAt ?? 0));
    delete step.statusLabel;
    delete this.state.nodes[nodeId];
    // Resuming finishes the step, whatever `wait` says.
    const done = { ...result, wait: false };
    try {
      this.checkBranch(node, done);
      this.finished(node, step, done);
    } catch (err) {
      this.failed(node, step, err instanceof Error ? err.message : String(err));
    }
    this.update();
  }
}

function startOf(graph: WorkflowGraph, opts: WorkflowRunOptions): string {
  if (opts.start !== undefined) {
    if (!graph.nodes.some((n) => n.id === opts.start)) throw new Error(`No step ${opts.start} in the workflow`);
    return opts.start;
  }
  const kinds = new Map((opts.stepTypes ?? []).map((t) => [t.type, t.kind]));
  let found = graph.nodes.filter((n) => kinds.get(n.type) === 'trigger');
  if (!kinds.size || !found.length) {
    // A step no line leads into, and that leads somewhere (a step on its own starts nothing).
    const targets = new Set(graph.edges.map((e) => e.to));
    const sources = new Set(graph.edges.map((e) => e.from));
    found = graph.nodes.filter((n) => !targets.has(n.id) && (sources.has(n.id) || graph.nodes.length === 1));
  }
  if (found.length !== 1) {
    throw new Error(
      found.length
        ? `Pass start: ${found.map((n) => n.id).join(', ')} can each start this workflow`
        : 'Pass start: no step starts this workflow',
    );
  }
  return found[0].id;
}

let runCounter = 0;

/**
 * Runs a workflow: from its trigger (or `start`), through the lines each step leads to, branches side by side. Resolves
 * when the run succeeds, fails, is cancelled or waits; it does not reject because a step failed.
 */
export async function runWorkflow(graph: WorkflowGraph, options: WorkflowRunOptions): Promise<WorkflowRunResult> {
  const now = options.now ?? Date.now;
  const start = startOf(graph, options);
  const state: WorkflowRunState = {
    version: 1,
    runId: options.runId ?? `run-${now().toString(36)}-${(runCounter = (runCounter + 1) % 1e6).toString(36)}`,
    startedAt: now(),
    values: copy(options.values ?? {}),
    steps: {},
    edges: {},
    nodes: {},
    queue: [],
    count: 0,
    start,
  };
  if (options.label !== undefined) state.label = options.label;
  const runner = new Runner(graph, options, state);
  runner.begin();
  await runner.drain();
  return runner.result();
}

/**
 * Carries on a run that waits: finishes the waiting step `nodeId` with `result` (its values and branch, such as the
 * approver's answer) and runs on. Pass the same workflow, and the `state` the waiting run returned.
 */
export async function resumeWorkflow(
  graph: WorkflowGraph,
  state: WorkflowRunState,
  nodeId: string,
  result: WorkflowStepResult,
  options: WorkflowRunOptions,
): Promise<WorkflowRunResult> {
  if (!state || state.version !== 1) throw new Error('Not a workflow run state');
  const runner = new Runner(graph, { ...options, runId: state.runId }, copy(state));
  runner.complete(nodeId, result);
  await runner.drain();
  return runner.result();
}
