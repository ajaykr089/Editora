// Runs in the app, with the runner of @editora/workflow, and what is kept of them.
const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const { join } = require('node:path');
const { window, h, act, createRoot, settle, setAppState } = require('./native.cjs');
const runner = require('./web.cjs')('runner');
const { createWorkflowRuns, useWorkflowRuns, WorkflowRunView } = require('../dist/cjs/index.js');

const TYPES = [{ type: 'start', label: 'Form sent', kind: 'trigger' }, { type: 'mail', label: 'Send mail' }, { type: 'ask', label: 'Ask Ana' }];
const GRAPH = {
  nodes: [{ id: 'a', type: 'start', x: 0, y: 0 }, { id: 'b', type: 'ask', x: 0, y: 100 }, { id: 'c', type: 'mail', x: 0, y: 200, config: { text: 'Hi {{ form.name }}, {{ answer }}' } }],
  edges: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'bc', from: 'b', to: 'c', label: 'Approved' }],
};
/** The storage of a phone, which survives the app. */
const phone = (more = {}) => {
  const kept = new Map();
  const log = [];
  return { kept, log, getItem: async (key) => kept.get(key) ?? null, setItem: async (key, text) => { log.push(key); kept.set(key, text); }, removeItem: async (key) => { log.push(`-${key}`); kept.delete(key); }, ...more };
};
const wait = (time = 5) => new Promise((resolve) => setTimeout(resolve, time));
const until = async (is) => { for (let turn = 0; turn < 400; turn += 1) { if (is()) return; await wait(); } assert.fail('it did not come'); };
const make = (more = {}) => {
  const sent = [];
  const runs = createWorkflowRuns({
    runner, stepTypes: TYPES,
    steps: { start: () => ({ values: { 'form.name': 'Ana' } }), ask: () => ({ wait: true }), mail: ({ config, value }) => { sent.push([config.text, value('secrets.token')]); return { summary: 'Sent' }; } },
    values: { secrets: { token: 'S3CRET' } },
    ...more,
  });
  return { runs, sent, only: () => runs.get().runs[0] };
};

test('waits, survives the end of the app, and goes on', async () => {
  const storage = phone();
  const first = make({ storage });
  const id = first.runs.start(GRAPH, { label: 'Run 1' });
  assert.equal(first.only().outcome, 'running', 'at once');
  await until(() => first.only().outcome === 'waiting');
  assert.deepEqual(first.only().waiting, ['b']);
  await first.runs.flush();
  assert.ok(![...storage.kept.values()].join().includes('S3CRET'), 'secrets are not stored');
  // Another start of the app, with a new token.
  const second = make({ storage, values: async () => ({ secrets: { token: 'NEW' } }) });
  assert.equal(second.runs.get().isReady, false);
  await until(() => second.runs.get().isReady);
  assert.equal(second.only().id, id);
  assert.equal(second.only().run.label, 'Run 1');
  assert.equal(second.runs.resume(id, 'c'), false, 'does not wait');
  assert.equal(second.runs.resume(id, 'b', { branch: 'Approved', values: { answer: 'fine' } }), true);
  assert.equal(second.runs.resume(id, 'b'), false, 'only once');
  await until(() => second.only().outcome === 'succeeded');
  assert.deepEqual(second.sent, [['Hi Ana, fine', 'NEW']]);
  assert.deepEqual(Object.values(second.only().run.steps).map(({ status }) => status), ['success', 'success', 'success']);
  assert.deepEqual(first.sent, []);
});

test('closed in the middle: it says so, and goes on from a step with the values so far', async () => {
  const storage = phone();
  const slow = make({ storage, steps: { start: () => ({}), ask: () => new Promise(() => {}), mail: () => {} } });
  slow.runs.start(GRAPH);
  await until(() => slow.only().run.steps.b?.status === 'running');
  await slow.runs.flush();
  const next = make({ storage });
  await until(() => next.runs.get().isReady);
  const { outcome, run, waiting } = next.only();
  assert.deepEqual([outcome, run.status.label, run.steps.b.status, run.steps.b.statusLabel, waiting], ['interrupted', 'Interrupted', 'error', 'Interrupted', []]);
  await next.runs.flush();
  assert.ok(storage.kept.get(`editora.workflow-runs/${run.id}`).includes('"interrupted"'));
  // A run that has values, and again from its middle.
  const id = next.runs.start(GRAPH);
  await until(() => next.only().outcome === 'waiting');
  next.runs.resume(id, 'b', { branch: 'Approved', values: { answer: 'yes' } });
  await until(() => next.only().outcome === 'succeeded');
  next.runs.start(GRAPH, { from: 'c', after: id });
  await until(() => next.only().outcome === 'succeeded');
  assert.deepEqual(next.sent, [['Hi Ana, yes', 'S3CRET'], ['Hi Ana, yes', 'S3CRET']]);
  assert.deepEqual(Object.keys(next.only().run.steps), ['c']);
});

test('cancelling: while a step runs, while it waits, and when it is removed', async () => {
  const ended = [];
  let signal;
  const { runs, only } = make({ onEnd: ({ outcome }) => ended.push(outcome), steps: { start: (step) => { signal = step.signal; return step.sleep(10_000); }, ask: () => ({ wait: true }), mail() {} } });
  runs.cancel(runs.start(GRAPH));
  await until(() => only().outcome === 'cancelled');
  const id = runs.start(GRAPH, { from: 'b' });
  await until(() => only().outcome === 'waiting');
  runs.cancel(id);
  assert.deepEqual([only().outcome, only().waiting, only().run.steps.b.status, only().run.status], ['cancelled', [], 'skipped', { label: 'Cancelled', tone: 'neutral' }]);
  assert.equal(runs.resume(id, 'b'), false);
  assert.deepEqual(ended, ['cancelled', 'waiting', 'cancelled']);
  const last = runs.start(GRAPH);
  await until(() => only().run.steps.a?.status === 'running');
  runs.remove(last);
  assert.ok(signal.aborted);
  await wait(20);
  assert.ok(!runs.get().runs.some((run) => run.id === last));
  assert.equal(ended.length, 3);
});

test('answers to two steps that wait come one after the other', async () => {
  const graph = {
    nodes: [...GRAPH.nodes, { id: 'b2', type: 'ask', x: 300, y: 100 }, { id: 'c2', type: 'mail', x: 300, y: 200 }],
    edges: [...GRAPH.edges, { id: 'ab2', from: 'a', to: 'b2' }, { id: 'b2c2', from: 'b2', to: 'c2' }],
  };
  const done = [];
  const { runs, only } = make({ steps: { start() {}, ask: () => ({ wait: true }), mail: async ({ node }) => { await wait(20); done.push(node.id); } } });
  const id = runs.start(graph);
  await until(() => only().outcome === 'waiting');
  assert.deepEqual(only().waiting, ['b', 'b2']);
  runs.resume(id, 'b', { branch: 'Approved' });
  assert.equal(runs.resume(id, 'b2'), true, 'while the first goes on');
  assert.deepEqual(only().waiting, []);
  await until(() => only().outcome === 'succeeded');
  assert.deepEqual(done, ['c', 'c2']);
  // One fails: the other is not asked any more, and nothing seems to run.
  const other = make({ steps: { start() {}, ask: () => ({ wait: true }), mail() { throw new Error('no net'); } } });
  const second = other.runs.start(graph);
  await until(() => other.only().outcome === 'waiting');
  other.runs.resume(second, 'b', { branch: 'Approved' });
  await until(() => other.only().outcome === 'failed');
  assert.deepEqual(other.only().waiting, []);
  assert.equal(other.only().error.message, 'no net');
  assert.ok(!Object.values(other.only().run.steps).some(({ status }) => status === 'running'));
});

test('what cannot start fails and says why', async () => {
  const { runs, only } = make();
  runs.start({ nodes: [{ id: 'x', type: 'start', x: 0, y: 0 }, { id: 'y', type: 'start', x: 0, y: 0 }], edges: [] });
  await until(() => only().outcome === 'failed');
  assert.match(only().error.message, /x, y can each start/);
  const other = make({ values: () => { throw new Error('Signed out'); } });
  other.runs.start(GRAPH);
  await until(() => other.only().outcome === 'failed');
  assert.deepEqual([other.only().error.message, other.only().run.status.label], ['Signed out', 'Failed']);
});

test('keeps so many runs, never drops one that waits, and cleans up', async () => {
  const storage = phone();
  const { runs } = make({ storage, keep: 2 });
  const waiting = runs.start(GRAPH, { from: 'b' });
  await until(() => runs.get().runs[0].outcome === 'waiting');
  for (let turn = 0; turn < 4; turn += 1) {
    runs.start(GRAPH, { from: 'c' });
    await until(() => runs.get().runs[0].outcome === 'succeeded');
  }
  await runs.flush();
  assert.equal(runs.get().runs.length, 3);
  assert.equal(runs.get().runs[2].id, waiting);
  assert.deepEqual([...storage.kept.keys()].sort(), ['editora.workflow-runs', ...runs.get().runs.map(({ id }) => `editora.workflow-runs/${id}`)].sort());
  runs.remove(waiting);
  await runs.flush();
  assert.equal(storage.kept.size, 3);
});

test('a storage that is full or broken is told, and stops nothing', async () => {
  const errors = [];
  const full = phone({ setItem: async () => { throw new Error('full'); } });
  const { runs, only } = make({ storage: full, onError: ({ message }) => errors.push(message) });
  runs.start(GRAPH);
  await until(() => only().outcome === 'waiting');
  await runs.flush();
  assert.ok(errors.length && errors.every((message) => message === 'full'));
  const odd = phone();
  odd.kept.set('editora.workflow-runs', '["x","y","z","ok"]');
  odd.kept.set('editora.workflow-runs/x', '{ not json');
  odd.kept.set('editora.workflow-runs/y', '{"version":1,"id":"y"}');
  odd.kept.set('editora.workflow-runs/ok', JSON.stringify({ version: 1, id: 'ok', at: 1, outcome: 'succeeded', waiting: [], graph: GRAPH, run: { id: 'ok', steps: {} } }));
  const next = make({ storage: odd });
  await until(() => next.runs.get().isReady);
  assert.deepEqual(next.runs.get().runs.map(({ id }) => id), ['ok']);
  await next.runs.flush();
  assert.equal(odd.kept.get('editora.workflow-runs'), '["ok"]');
  const nothing = make({ storage: phone({ getItem: async () => { throw new Error('locked'); } }), onError: ({ message }) => errors.push(message) });
  await until(() => nothing.runs.get().isReady);
  assert.equal(errors.pop(), 'locked');
});

test('a run that starts before the storage was read does not hide the others', async () => {
  const storage = phone();
  const first = make({ storage });
  const old = first.runs.start(GRAPH, { from: 'c' });
  await until(() => first.only().outcome === 'succeeded');
  await first.runs.flush();
  const next = make({ storage });
  const id = next.runs.start(GRAPH, { from: 'c' });
  await until(() => next.only().outcome === 'succeeded' && next.runs.get().isReady);
  await next.runs.flush();
  assert.deepEqual(JSON.parse(storage.kept.get('editora.workflow-runs')), [id, old]);
});

test('many steps do not write to the storage each time', async () => {
  const storage = phone();
  const nodes = Array.from({ length: 60 }, (_, at) => ({ id: `n${at}`, type: at ? 'mail' : 'start', x: 0, y: at * 90 }));
  const { runs, only } = make({ storage });
  runs.start({ nodes, edges: nodes.slice(1).map(({ id }, at) => ({ id: `e${at}`, from: `n${at}`, to: id })) });
  await until(() => only().outcome === 'succeeded');
  await runs.flush();
  assert.ok(storage.log.length <= 6, String(storage.log.length));
  assert.equal(JSON.parse(storage.kept.get(`editora.workflow-runs/${only().id}`)).outcome, 'succeeded');
});

test('what comes just when a write ends is written too', async () => {
  const storage = phone();
  const { runs, only } = make({ storage });
  runs.start(GRAPH, { from: 'c' });
  await until(() => only().outcome === 'succeeded');
  // The last write is over in this very turn.
  const flushed = runs.flush();
  flushed.then(() => runs.start(GRAPH, { from: 'c' }));
  await flushed;
  await until(() => runs.get().runs.length === 2 && only().outcome === 'succeeded');
  await wait(20);
  assert.equal(JSON.parse(storage.kept.get('editora.workflow-runs')).length, 2);
  assert.equal(JSON.parse(storage.kept.get(`editora.workflow-runs/${only().id}`)).outcome, 'succeeded');
});

const page = window.document.getElementById('root');
let root = null;
afterEach(async () => { await act(async () => root?.unmount()); root = null; });
const press = async (name) => {
  const all = [...page.querySelectorAll('button')];
  const found = all.find((node) => (node.getAttribute('aria-label') ?? node.textContent) === name);
  assert.ok(found, `${name} is not in ${all.map((node) => node.textContent)}`);
  await act(async () => found.click());
  await settle();
};

test('all of it with the run view, also when its screen is closed on the way', async () => {
  const storage = phone();
  const { runs, sent, only } = make({ storage });
  const Screen = ({ graph = GRAPH }) => h(WorkflowRunView, { ...useWorkflowRuns(runs, { graph }).viewProps, stepTypes: TYPES });
  const show = async (element) => { root ??= createRoot(page); await act(async () => root.render(element)); await settle(); };
  await show(h(Screen));
  assert.ok(page.textContent.includes('Not run yet'));
  await press('Run');
  assert.equal(only().outcome, 'waiting');
  await show(null);
  await show(h(Screen));
  assert.ok(page.textContent.includes('Waiting'));
  await press('Answer');
  await press('Approved');
  assert.equal(only().outcome, 'succeeded');
  assert.equal(sent.length, 1);
  // From a step, in the workflow as it is now.
  const next = { ...GRAPH, nodes: GRAPH.nodes.map((node) => (node.id === 'c' ? { ...node, config: { text: 'New' } } : node)) };
  await show(h(Screen, { graph: next }));
  await press('Steps');
  await press('Send mail, Ran, Sent, 0 ms'.replace('0 ms', `${Math.round(only().run.steps.c.duration)} ms`));
  await press('Run from this step');
  assert.deepEqual(sent.pop(), ['New', 'S3CRET']);
  await press('Runs');
  assert.equal(page.querySelectorAll('section li').length, 2);
  const before = storage.log.length;
  runs.start(GRAPH, { from: 'b' });
  await setAppState('background');
  await runs.flush();
  assert.ok(storage.log.length > before);
});

test('run again: with the name and the values it was started with, also after the app was closed', async () => {
  const storage = phone();
  const steps = { start: () => ({}), ask: ({ value }) => ({ values: { answer: `yes, ${value('form.name')}` } }), mail: ({ config }) => ({ summary: config.text }) };
  const label = '1041, Boiler';
  const Screen = ({ runs }) => h(WorkflowRunView, { ...useWorkflowRuns(runs, { graph: GRAPH }).viewProps, stepTypes: TYPES });
  const show = async (runs) => { root ??= createRoot(page); await act(async () => root.render(runs && h(Screen, { runs }))); await settle(); };
  const first = make({ storage, steps });
  first.runs.start(GRAPH, { label, values: { 'form.name': 'Ana' } });
  await until(() => first.only().outcome === 'succeeded');
  await first.runs.flush();
  const second = make({ storage, steps });
  await until(() => second.runs.get().isReady);
  await show(second.runs);
  await press('Run again');
  assert.equal(second.runs.get().runs.length, 2);
  assert.deepEqual([second.only().run.label, second.only().run.steps.c.summary], [label, 'Hi Ana, yes, Ana']);
  await show(null);
  // Closed in the middle, and then again, and again.
  const stuck = make({ storage, steps: { ...steps, ask: () => new Promise(() => {}) } });
  await until(() => stuck.runs.get().isReady);
  stuck.runs.start(GRAPH, { from: 'b', after: stuck.only().id, label });
  await until(() => stuck.only().run.steps.b?.status === 'running');
  await stuck.runs.flush();
  const last = make({ storage, steps });
  await until(() => last.runs.get().isReady);
  assert.equal(last.only().outcome, 'interrupted');
  await show(last.runs);
  await press('Run again');
  assert.deepEqual([last.only().run.label, last.only().run.steps.c.summary], [label, 'Hi Ana, yes, Ana']);
  assert.ok(![...storage.kept.values()].join().includes('S3CRET'), 'secrets are not stored');
});

test('the types are those of the runner', () => {
  const ts = require('typescript');
  const file = join(__dirname, 'types.check.ts');
  const source = `
    import type * as own from '../src/runs';
    import type * as mine from '../src/types';
    import * as runner from '../../workflow/src/runner';
    import type * as web from '../../workflow/src/types';
    type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
    export const run: Same<mine.WorkflowRun, web.WorkflowRun> = true;
    export const step: Same<mine.WorkflowRunStep, web.WorkflowRunStep> = true;
    export const result: Same<own.WorkflowStepResult, runner.WorkflowStepResult> = true;
    export const keys: Same<keyof own.WorkflowStepContext, keyof runner.WorkflowStepContext> = true;
    export const fits: own.WorkflowRunner = runner;
    export const state = (state: runner.WorkflowRunState): own.WorkflowRunRecord['state'] => ({ ...state });
  `;
  const options = { strict: true, noEmit: true, skipLibCheck: true, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, moduleResolution: ts.ModuleResolutionKind.Node10, jsx: ts.JsxEmit.ReactJSX, types: [], lib: ['lib.es2020.d.ts', 'lib.dom.d.ts'] };
  const host = ts.createCompilerHost(options);
  const { getSourceFile, fileExists, readFile } = host;
  host.getSourceFile = (name, ...rest) => (name === file ? ts.createSourceFile(name, source, ts.ScriptTarget.ES2020) : getSourceFile(name, ...rest));
  host.fileExists = (name) => name === file || fileExists(name);
  host.readFile = (name) => (name === file ? source : readFile(name));
  const program = ts.createProgram([file], options, host);
  const wrong = program.getSemanticDiagnostics(program.getSourceFile(file)).map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'));
  assert.deepEqual(wrong, []);
});
