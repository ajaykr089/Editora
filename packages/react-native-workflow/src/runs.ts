import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { readWorkflow } from './model';
import type { WorkflowEdge, WorkflowGraph, WorkflowNode, WorkflowRun, WorkflowRunStep, WorkflowStepType } from './types';

// What `@editora/workflow/runner` takes and gives; a test compares them.

/** What a handler gets. */
export interface WorkflowStepContext {
  /** A copy of the step. */
  node: WorkflowNode;
  /** Its settings, with every `{{ name }}` filled in. */
  config: Record<string, unknown>;
  /** Every value so far. */
  values: Readonly<Record<string, unknown>>;
  value: (name: string) => unknown;
  /** 1 on the first try. */
  attempt: number;
  /** Aborted when the run is cancelled: give it to `fetch`. */
  signal: AbortSignal;
  /** Adds a line to the logs of the step. */
  log: (message: string) => void;
  /** Waits, unless the run is cancelled first. */
  sleep: (time: number) => Promise<void>;
  runId: string;
}
/** What a handler gives; nothing means that the step ran. */
export interface WorkflowStepResult {
  /** For later steps: `{ 'review.score': 72 }`. */
  values?: Record<string, unknown>;
  /** Which lines to follow: `true` and `false` for a condition, or the names of lines. All when left out. */
  branch?: boolean | string | string[];
  status?: 'success' | 'warning';
  summary?: string;
  statusLabel?: string;
  output?: WorkflowRunStep['output'];
  /** The run stops here until `resume`: for an approval, or anything that takes long. */
  wait?: boolean;
}
export type WorkflowStepHandler = (step: WorkflowStepContext) => WorkflowStepResult | void | Promise<WorkflowStepResult | void>;
/** `@editora/workflow/runner`, or something of your own that does the same. */
export interface WorkflowRunner {
  runWorkflow(graph: any, options: any): Promise<any>;
  resumeWorkflow(graph: any, state: any, step: string, result: any, options: any): Promise<any>;
}
/** The storage of the phone: `AsyncStorage` fits as it is. */
export interface WorkflowRunStorage {
  getItem(key: string): string | null | undefined | Promise<string | null | undefined>;
  setItem(key: string, value: string): unknown;
  removeItem(key: string): unknown;
}

/** `interrupted`: the app was closed in the middle of it. */
export type WorkflowRunOutcome = 'running' | 'waiting' | 'succeeded' | 'failed' | 'cancelled' | 'interrupted';
export interface WorkflowRunRecord {
  id: string;
  /** When it started, in milliseconds since 1970. */
  at: number;
  outcome: WorkflowRunOutcome;
  /** For the run view. */
  run: WorkflowRun;
  /** The workflow as it was then. A run that waits goes on with it, also when yours has changed. */
  graph: WorkflowGraph;
  /** The step it started at, when that was named. */
  from?: string;
  /** The name and the values it was started with, those of `after` included, to run it again. */
  given?: { label?: string; values?: Values };
  /** Steps that wait for `resume`. */
  waiting: string[];
  error?: { nodeId?: string; message: string };
  /** What the runner needs to go on. Without the values you gave, which can be secret. */
  state?: { values: Record<string, unknown>; [name: string]: unknown };
}
type Values = Record<string, unknown>;
export interface WorkflowRunsOptions {
  /** `import * as runner from '@editora/workflow/runner'` */
  runner: WorkflowRunner;
  /** What each type of step does. */
  steps: Record<string, WorkflowStepHandler>;
  stepTypes?: readonly WorkflowStepType[];
  /** Values for all steps, such as a token. They are never stored: a function is asked again when a run goes on. */
  values?: Values | (() => Values | Promise<Values>);
  /** Keeps the runs when the app is closed. */
  storage?: WorkflowRunStorage;
  /** The name for it in the storage. Another one for each list of runs. */
  storageKey?: string;
  /** So many runs are kept, besides those that run or wait. Default 10. */
  keep?: number;
  /** So many steps at the same time; no limit when left out. */
  concurrency?: number;
  /** Stops a workflow that never ends. Default 500 steps. */
  maxSteps?: number;
  /** The words of the runner, and `interrupted`. */
  labels?: Record<string, string>;
  /** A run ended, or waits. */
  onEnd?: (run: WorkflowRunRecord) => void;
  /** The storage did not work. */
  onError?: (error: unknown) => void;
}
export interface WorkflowRunStart {
  /** "Run 12"; the day and time when left out. */
  label?: string;
  /** The step to start at. Needed when the workflow has more than one trigger. */
  from?: string;
  /** With the values that the steps of this run made: to try again from the middle. */
  after?: string;
  /** More values, for this run only. They are stored with it. */
  values?: Values;
}
export interface WorkflowRunList {
  /** What was stored has been read. */
  isReady: boolean;
  /** The newest first. */
  runs: readonly WorkflowRunRecord[];
}
export interface WorkflowRuns {
  get(): WorkflowRunList;
  subscribe(listener: () => void): () => void;
  /** Runs a workflow, and gives the id of the run at once. */
  start(graph: WorkflowGraph, options?: WorkflowRunStart): string;
  /** Answers a step that waits, and goes on. False when it does not wait. */
  resume(id: string, step: string, result?: WorkflowStepResult): boolean;
  /** Also a run that waits. */
  cancel(id: string): void;
  /** Cancels a run and forgets it. */
  remove(id: string): void;
  /** Stores what is new at once. `useWorkflowRuns` does so when the app goes to the background. */
  flush(): Promise<void>;
}

/** Steps start and end quickly; the storage gets this at most once in so many milliseconds. */
const PAUSE = 1000;
const WORDS = { cancelled: 'Cancelled', interrupted: 'Interrupted', failed: 'Failed', running: 'Running', waiting: 'Waiting' };
const equal = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isOver = ({ outcome }: WorkflowRunRecord) => outcome !== 'running' && outcome !== 'waiting';
function dayAndTime(at: number): string {
  try {
    return new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' } as Intl.DateTimeFormatOptions);
  } catch {
    return new Date(at).toLocaleString();
  }
}
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
let made = 0;

/** What was stored, or `null` when it is something else. */
function readRecord(text: string | null | undefined): WorkflowRunRecord | null {
  try {
    const { version, ...record } = JSON.parse(text ?? 'null') ?? {};
    const graph = readWorkflow(record.graph);
    const isRecord = version === 1 && typeof record.id === 'string' && typeof record.at === 'number' && typeof record.outcome === 'string' && Array.isArray(record.waiting) && record.run && typeof record.run.steps === 'object' && record.run.steps;
    return isRecord && graph ? { ...record, graph } : null;
  } catch {
    return null;
  }
}

/**
 * Runs workflows in the app and keeps how they went. Make it once, outside of your components: a run then goes on when
 * its screen is closed, and one that waits can go on after the app was closed.
 */
export function createWorkflowRuns(options: WorkflowRunsOptions): WorkflowRuns {
  const { runner, steps, stepTypes, storage, storageKey = 'editora.workflow-runs', keep = 10, concurrency, maxSteps, onEnd, onError } = options;
  const words = { ...WORDS, ...options.labels };
  let now: WorkflowRunList = { isReady: !storage, runs: [] };
  const listeners = new Set<() => void>();
  /** The runs that this app runs right now, with the answers that came while they did. */
  const live = new Map<string, { controller: AbortController; answers: [string, WorkflowStepResult][] }>();
  const find = (id: string) => now.runs.find((record) => record.id === id);

  // The storage. One entry for each run, and one with their ids: a run that is too large for it does not harm the others.
  const keyOf = (id: string) => `${storageKey}/${id}`;
  const dirty = new Set<string>();
  const gone = new Set<string>();
  let isListDirty = false;
  let timer: number | undefined;
  let writing: Promise<void> | null = null;
  const attempt = async (run: () => unknown) => {
    try {
      await run();
    } catch (error) {
      onError?.(error);
    }
  };
  const write = async (storage: WorkflowRunStorage) => {
    await reading;
    while (dirty.size || gone.size || isListDirty) {
      const [ids, old, isList] = [[...dirty], [...gone], isListDirty];
      dirty.clear();
      gone.clear();
      isListDirty = false;
      // A run is there before the list names it, and until the list does not.
      for (const id of ids) {
        const record = find(id);
        if (record) await attempt(() => storage.setItem(keyOf(id), JSON.stringify({ version: 1, ...record })));
      }
      if (isList) await attempt(() => storage.setItem(storageKey, JSON.stringify(now.runs.map(({ id }) => id))));
      for (const id of old) await attempt(() => storage.removeItem(keyOf(id)));
    }
  };
  const flush = (): Promise<void> => {
    clearTimeout(timer);
    timer = undefined;
    if (!storage) return Promise.resolve();
    return (writing ??= write(storage).finally(() => {
      writing = null;
      // Something came after the last look.
      if (dirty.size || gone.size || isListDirty) return flush();
    }));
  };

  const give = (runs: readonly WorkflowRunRecord[], isReady = now.isReady) => {
    let left = keep;
    const kept = runs.filter((record) => !isOver(record) || (left -= 1) >= 0);
    for (const { id } of runs) {
      if (kept.some((record) => record.id === id)) continue;
      gone.add(id);
      isListDirty = true;
    }
    now = { isReady, runs: kept };
    [...listeners].forEach((listener) => listener());
  };
  const update = (id: string, change: Partial<WorkflowRunRecord>, isSoon = true) => {
    // It may be removed by now.
    if (!find(id)) return;
    dirty.add(id);
    give(now.runs.map((record) => (record.id === id ? { ...record, ...change } : record)));
    if (isSoon) void flush();
    else timer ??= setTimeout(() => void flush(), PAUSE);
  };

  const given = async (): Promise<Values> => (await (typeof options.values === 'function' ? options.values() : options.values)) ?? {};
  /** The values you gave are not stored, unless a step made something else of them. */
  const without = ({ values, ...state }: NonNullable<WorkflowRunRecord['state']>, own: Values) => ({ ...state, values: Object.fromEntries(Object.entries(values).filter(([name, value]) => !(name in own && equal(value, own[name])))) });
  /** A run that is over: nothing in it still runs. */
  const ended = (run: WorkflowRun, status: 'skipped' | 'error', label: string): WorkflowRun => ({
    ...run,
    steps: Object.fromEntries(Object.entries(run.steps).map(([id, step]) => [id, step.status === 'running' ? { ...step, status, statusLabel: label } : step])),
  });

  async function go(id: string, job: (own: Values, more: object) => Promise<any>): Promise<void> {
    const { controller, answers } = live.get(id) ?? {};
    if (!controller || !answers) return;
    let change: Partial<WorkflowRunRecord>;
    try {
      const own = await given();
      const { run, outcome, waiting, error, state } = await job(own, {
        steps,
        stepTypes,
        signal: controller.signal,
        concurrency,
        maxSteps,
        labels: options.labels,
        // Late news of a run that was cancelled is no news.
        onUpdate: (next: WorkflowRun) => live.has(id) && update(id, { run: next }, false),
      });
      change = { outcome, error, state: without(state, own), waiting: outcome === 'waiting' ? waiting : [], run: outcome === 'waiting' ? run : ended(run, 'skipped', words.cancelled) };
    } catch (error) {
      // Not a step that failed, but all of it: no trigger, or your values did not come.
      const run = find(id)?.run ?? { id, steps: {} };
      change = { outcome: 'failed', waiting: [], error: { message: messageOf(error) }, run: ended({ ...run, status: { label: words.failed, tone: 'danger' } }, 'skipped', words.cancelled) };
    }
    const next = change.outcome === 'waiting' && answers.find(([step]) => change.waiting!.includes(step));
    if (next && !controller.signal.aborted) {
      answers.splice(answers.indexOf(next), 1);
      update(id, { ...change, outcome: 'running', waiting: change.waiting!.filter((step) => step !== next[0] && !answers.some(([other]) => other === step)) });
      return carryOn(id, ...next);
    }
    live.delete(id);
    // Cancelled just when it began to wait.
    if (change.outcome === 'waiting' && controller.signal.aborted) change = { ...change, ...stopped(change.run!) };
    update(id, change);
    const record = find(id);
    if (record) onEnd?.(record);
  }
  const stopped = (run: WorkflowRun): Partial<WorkflowRunRecord> => ({ outcome: 'cancelled', waiting: [], run: { ...ended(run, 'skipped', words.cancelled), status: { label: words.cancelled, tone: 'neutral' } } });
  const carryOn = (id: string, step: string, result: WorkflowStepResult): Promise<void> =>
    go(id, (own, more) => {
      const { graph, state } = find(id)!;
      return runner.resumeWorkflow(graph, { ...state, values: { ...own, ...state!.values } }, step, result, more);
    });

  const start: WorkflowRuns['start'] = (graph, { label, from, after, values } = {}) => {
    const at = Date.now();
    const id = `run-${at.toString(36)}-${(made = (made + 1) % 1e6).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    const title = label ?? dayAndTime(at);
    const before = after === undefined ? undefined : find(after);
    // A run that was interrupted has only what it was started with.
    const all: Values = { ...before?.given?.values, ...before?.state?.values, ...values };
    const given = { ...(label === undefined ? {} : { label }), ...(Object.keys(all).length ? { values: all } : {}) };
    live.set(id, { controller: new AbortController(), answers: [] });
    dirty.add(id);
    isListDirty = true;
    give([{ id, at, outcome: 'running', graph, waiting: [], ...(from === undefined ? {} : { from }), ...(Object.keys(given).length ? { given } : {}), run: { id, label: title, status: { label: words.running, tone: 'info' }, steps: {} } }, ...now.runs]);
    void flush();
    void go(id, (own, more) => runner.runWorkflow(graph, { ...more, values: { ...own, ...all }, start: from, runId: id, label: title }));
    return id;
  };
  const resume: WorkflowRuns['resume'] = (id, step, result = {}) => {
    const record = find(id);
    if (!record?.waiting.includes(step)) return false;
    const waiting = record.waiting.filter((other) => other !== step);
    const busy = live.get(id);
    if (busy) {
      // The runner does one thing at a time: this answer is next.
      busy.answers.push([step, result]);
      update(id, { waiting });
      return true;
    }
    live.set(id, { controller: new AbortController(), answers: [] });
    update(id, { waiting, outcome: 'running', run: { ...record.run, status: { label: words.running, tone: 'info' } } }, false);
    void carryOn(id, step, result);
    return true;
  };
  const cancel = (id: string) => {
    const record = find(id);
    const busy = live.get(id);
    if (busy) busy.controller.abort();
    else if (record?.outcome === 'waiting') {
      update(id, stopped(record.run));
      onEnd?.(find(id)!);
    }
  };
  const remove = (id: string) => {
    live.get(id)?.controller.abort();
    live.delete(id);
    if (!find(id)) return;
    dirty.delete(id);
    gone.add(id);
    isListDirty = true;
    give(now.runs.filter((record) => record.id !== id));
    void flush();
  };

  const read = async () => {
    if (!storage) return;
    const found: WorkflowRunRecord[] = [];
    await attempt(async () => {
      const ids = JSON.parse((await storage.getItem(storageKey)) ?? '[]');
      for (const id of Array.isArray(ids) ? ids : []) {
        await attempt(async () => {
          const record = readRecord(await storage.getItem(keyOf(id)));
          if (!record) {
            gone.add(id);
            isListDirty = true;
          } else if (record.outcome === 'running') {
            // The app was closed in the middle of it. What was going on may or may not have happened: a person decides.
            dirty.add(id);
            found.push({ ...record, outcome: 'interrupted', waiting: [], run: { ...ended(record.run, 'error', words.interrupted), status: { label: words.interrupted, tone: 'warning' } } });
          } else found.push(record);
        });
      }
    });
    give([...now.runs, ...found], true);
  };
  const reading = read().then(() => void (dirty.size || gone.size ? flush() : null));

  return {
    get: () => now,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    start, resume, cancel, remove, flush,
  };
}

/** The names of the lines a waiting step can go on with, for its buttons. None when they have no names. */
export const answersOf = ({ edges }: { edges: readonly WorkflowEdge[] }, id: string): string[] => [...new Set(edges.filter(({ from, onError, label }) => from === id && !onError && label?.trim()).map(({ label }) => label!.trim()))];

/** The runs, and which of them is shown: for `<WorkflowRunView {...viewProps} />`. */
export function useWorkflowRuns(runs: WorkflowRuns, { graph }: { /** The workflow as it is now: "Run again" takes it. Left out, a run is repeated with the workflow it had. */ graph?: WorkflowGraph } = {}) {
  const list = useSyncExternalStore(runs.subscribe, runs.get, runs.get);
  const [chosen, show] = useState<string | null>(null);
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => state !== 'active' && void runs.flush());
    return () => listener.remove();
  }, [runs]);
  const current = list.runs.find(({ id }) => id === chosen) ?? list.runs[0];
  const viewProps = useMemo(() => {
    const start = (next: WorkflowGraph, options?: WorkflowRunStart) => show(runs.start(next, options));
    const has = (id: string | undefined) => id === undefined || !!graph?.nodes.some((node) => node.id === id);
    return {
      graph: current?.graph ?? graph ?? { nodes: [], edges: [] },
      run: current?.run ?? null,
      waiting: current?.waiting,
      isRunning: current?.outcome === 'running',
      error: current?.error && current.error.nodeId === undefined && current.outcome === 'failed' ? current.error.message : undefined,
      onCancel: current && !isOver(current) ? () => runs.cancel(current.id) : undefined,
      onRerun: current ? () => start(graph && has(current.from) ? graph : current.graph, { ...current.given, from: current.from, after: current.from === undefined ? undefined : current.id }) : graph ? () => start(graph) : undefined,
      onRunFrom: current ? (from: string) => start(graph && has(from) ? graph : current.graph, { label: current.given?.label, from, after: current.id }) : undefined,
      onResume: (step: string, result: WorkflowStepResult) => void (current && runs.resume(current.id, step, result)),
      runs: list.runs.map(({ run }) => run),
      onShowRun: show,
      onRemoveRun: runs.remove,
    };
  }, [runs, list, current, graph]);
  return {
    ...list,
    current,
    /** Shows a run; `null` for the newest. */
    show,
    start: (next: WorkflowGraph, options?: WorkflowRunStart) => {
      const id = runs.start(next, options);
      show(id);
      return id;
    },
    viewProps,
  };
}
