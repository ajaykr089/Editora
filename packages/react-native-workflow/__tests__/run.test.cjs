// The run view: against that of the web builder, and with a finger on it.
const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const { window, h, act, createRoot, settle, said, finger, reactNative, focused } = require('./native.cjs');
const web = require('./web.cjs');
const { WorkflowRunView, WorkflowCanvas, WorkflowEditor } = require('../dist/cjs/index.js');
const { Engine } = require('../dist/cjs/engine.js');
const { rulesOf } = require('../dist/cjs/model.js');
const { LABELS } = require('../dist/cjs/labels.js');
const { LIGHT } = require('../dist/cjs/theme.js');
const runs = require('../dist/cjs/run.js');

const page = window.document.getElementById('root');
let root = null;
const render = async (element) => {
  root ??= createRoot(page);
  await act(async () => root.render(element));
  // News of a run comes ten times a second.
  await settle(130);
};
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  said.length = focused.length = 0;
});
const buttons = () => [...page.querySelectorAll('button')];
const nameOf = (node) => node.getAttribute('aria-label') ?? node.textContent;
const named = (name) => buttons().find((node) => nameOf(node) === name);
const press = async (name) => {
  assert.ok(named(name), `${name} is not in ${buttons().map(nameOf)}`);
  await act(async () => named(name).click());
  await settle();
};
const card = (name) => [...page.querySelectorAll('[aria-label]')].find((node) => node.look && node.getAttribute('aria-label').startsWith(name));
const words = () => page.textContent;

const TYPES = [{ type: 'start', label: 'Form sent', kind: 'trigger' }, { type: 'mail', label: 'Send mail', description: 'To one person' }, { type: 'if', label: 'Good?', kind: 'condition' }, { type: 'ask', label: 'Ask Ana' }];
const GRAPH = {
  nodes: [{ id: 'a', type: 'start', x: 40, y: 40 }, { id: 'b', type: 'if', x: 40, y: 160 }, { id: 'c', type: 'mail', x: 40, y: 280 }, { id: 'd', type: 'ask', x: 300, y: 280 }],
  edges: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'bc', from: 'b', to: 'c', label: 'Yes', tone: 'success' }, { id: 'bd', from: 'b', to: 'd', label: 'No' }],
};
const DONE = {
  id: '482', label: 'Run 482', status: { label: 'Failed', tone: 'danger' }, meta: 'by Priya N.', duration: 2400,
  steps: {
    a: { status: 'success', startedAt: 0, duration: 12, output: { data: { 'form.name': 'Ana' } } },
    b: { status: 'warning', startedAt: 12, duration: 88, summary: 'Score 72', statusLabel: 'Ran, just', output: { action: 'Open it', items: [{ title: 'No alt text', detail: 'Paragraph 2' }], note: '2 of 3 can be fixed.' } },
    c: { status: 'error', startedAt: 100, duration: 2300, logs: ['Try 1 of 2 failed: no net', 'The mail server said no'] },
  },
};

test('statuses, texts, times and the way it took are those of the web builder', () => {
  for (const name of ['HTMLElement', 'ShadowRoot', 'Node', 'Element', 'Event', 'getComputedStyle', 'CSSStyleSheet']) globalThis[name] ??= window[name];
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const { WorkflowBuilder, formatDuration } = web('builder');
  for (const time of [0, 1, 99, 99.6, 100, 2310, 59_000]) assert.equal(runs.formatDuration(time, LABELS), formatDuration(time));
  let seed = 11;
  const random = (most) => (seed = (seed * 48271) % 2147483647) % most;
  const rules = rulesOf({ stepTypes: TYPES, labels: LABELS });
  let taken = 0;
  for (let turn = 0; turn < 60; turn += 1) {
    const nodes = Array.from({ length: 6 }, (_, at) => ({ id: `n${at}`, type: TYPES[random(4)].type, x: random(600), y: random(900), ...(random(6) ? {} : { disabled: true }) }));
    const edges = [];
    // Also back to earlier steps, as in loops.
    for (let at = 0; at < 9; at += 1) {
      const [from, to] = [random(6), random(6)];
      if (from !== to && !edges.some((edge) => edge.from === `n${from}` && edge.to === `n${to}`)) edges.push({ id: `e${at}`, from: `n${from}`, to: `n${to}` });
    }
    const steps = {};
    for (const { id } of nodes) {
      if (!random(5)) continue;
      const status = ['success', 'warning', 'error', 'running', 'skipped', 'pending'][random(6)];
      steps[id] = { status, ...(random(4) ? { startedAt: random(5) * 100 } : {}), ...(random(3) ? { duration: random(9000) } : {}), ...(random(3) ? {} : { summary: 'Score 7' }), ...(random(3) ? {} : { statusLabel: 'Went well' }) };
    }
    const known = Object.fromEntries(edges.filter(() => !random(3)).map(({ id }) => [id, random(2) ? 'taken' : 'dead']));
    const run = { id: `r${turn}`, steps, ...(turn % 2 ? { edges: known } : {}) };
    const graph = { nodes, edges };
    const host = window.document.body.appendChild(window.document.createElement('div'));
    const builder = new WorkflowBuilder(host, { value: graph, stepTypes: TYPES, mode: 'run', run });
    const there = host.shadowRoot;
    const engine = new Engine({ graph, run, rules, selection: null, isSelecting: false, readOnly: true, minZoom: 0.1, maxZoom: 2 }, { set() {}, glide() {}, stop() {} }, { now: () => 0, after: () => () => {}, frame: () => () => {} });
    for (const { id } of edges) {
      const isTaken = there.querySelector(`[data-edge-id="${id}"]`).getAttribute('class').includes('is-taken');
      assert.equal(engine.lineState(id).isTaken, isTaken, `${turn} ${id}`);
      taken += isTaken;
    }
    const rows = [...there.querySelectorAll('.ewf-tr:not(.ewf-tr--head)')].map((row) => [row.querySelector('.ewf-td-step').textContent, row.querySelector('.ewf-td-status').textContent, row.querySelector('.ewf-td-time').textContent]);
    const own = runs.runOrder(nodes, run).map((node) => { const look = runs.lookOf(steps[node.id], false, LABELS); return [engine.look(node).title, look.label, look.time ?? '—']; });
    assert.deepEqual(own, rows);
    // The web hides what a skipped step says about itself, such as "Turned off"; here it is shown.
    for (const { id } of nodes) if (!steps[id]?.statusLabel || !['skipped', 'pending'].includes(steps[id].status)) assert.equal(engine.state(id).look.description, there.querySelector(`[data-node-id="${id}"] .ewf-node-sub`).textContent, `${turn} ${id}`);
    builder.destroy();
    host.remove();
  }
  assert.ok(taken > 20, String(taken));
});

test('long times are not in thousands of seconds', () => {
  const say = (time) => runs.formatDuration(time, LABELS);
  assert.deepEqual([59_994, 59_996, 61_000, 3_599_600, 7_500_000, 86_399_999, 98_000_000].map(say), ['59.99 s', '1 min', '1 min 1 s', '1 h', '2 h 5 min', '1 d', '1 d 3 h']);
});

test('news of a run draws only what changed', () => {
  const rules = rulesOf({ stepTypes: TYPES, labels: LABELS });
  let props = { graph: GRAPH, run: { id: '1', steps: { a: { status: 'running', startedAt: 0 } } }, waiting: [], rules, selection: null, isSelecting: false, readOnly: true, minZoom: 0.1, maxZoom: 2 };
  let now = 0;
  const engine = new Engine(props, { set() {}, glide() {}, stop() {} }, { now: () => (now += 1000), after: () => () => {}, frame: () => () => {} });
  const give = (more) => engine.sync((props = { ...props, ...more }));
  const told = [];
  for (const key of ['node:a', 'node:b', 'node:c', 'edge:ab', 'edge:bc', 'paint']) engine.subscribe(key, () => told.push(key));
  const news = (more) => { told.length = 0; give(more); return [...told].sort(); };
  // The same again, as each update of the runner is a copy.
  assert.deepEqual(news({ run: { id: '1', steps: { a: { status: 'running', startedAt: 0, logs: ['new line'] } } } }), []);
  const c = engine.state('c');
  assert.deepEqual(news({ run: { id: '1', steps: { a: { status: 'success', startedAt: 0, duration: 5 }, b: { status: 'running', startedAt: 5 } } } }), ['edge:ab', 'edge:bc', 'node:a', 'node:b', 'paint']);
  assert.equal(engine.state('c'), c);
  assert.equal(engine.lineState('ab').isTaken, true);
  // The same steps, and now it is known that the run did not go that way.
  assert.deepEqual(news({ run: { ...props.run, edges: { ab: 'dead' } } }), ['edge:ab', 'node:a', 'paint']);
  assert.equal(engine.lineState('ab').isTaken, false);
  assert.deepEqual(news({ waiting: ['b'] }), ['edge:ab', 'edge:bc', 'node:b', 'paint']);
  assert.equal(engine.state('b').look.run.status, 'waiting');
  give({ run: null, waiting: [] });
  assert.equal(engine.state('c').look.description, 'To one person');
  assert.equal(engine.lineState('ab').isTaken, null);
});

test('a canvas with a run shows it, and nothing can be changed', async () => {
  const canvas = { current: null };
  const changes = [];
  await render(h(WorkflowCanvas, { ref: canvas, graph: GRAPH, run: DONE, stepTypes: TYPES, onChange: (...all) => changes.push(all), issues: [{ nodeId: 'a', message: 'Bad' }] }));
  assert.equal(card('Good?').getAttribute('aria-label'), 'Good?, Ran, just, Score 72, 88 ms, leads to Yes: Send mail, No: Ask Ana');
  assert.ok(card('Ask Ana, Skipped'));
  const offered = card('Good?').reader.accessibilityActions.map(({ name }) => name);
  assert.ok(!offered.includes('delete') && !offered.includes('connect'), String(offered));
  assert.ok(!words().includes('Bad') && !card('Form sent').getAttribute('aria-label').includes('Bad'));
  const touch = finger(() => canvas.current.getViewport());
  await touch('Start', 100, 300); await settle(300); await touch('Move', 160, 380); await touch('End', 160, 380);
  assert.deepEqual(changes, []);
});

test('opens on what went wrong, and tells all about a step', async () => {
  const pressed = [];
  await render(h(WorkflowRunView, { graph: GRAPH, run: DONE, stepTypes: TYPES, onRerun: () => pressed.push('again'), onRunFrom: (id) => pressed.push(`from ${id}`), onOutputAction: (id) => pressed.push(`action ${id}`) }));
  for (const text of ['Run 482', 'Failed', '2.40 s', 'by Priya N.']) assert.ok(words().includes(text), text);
  assert.equal(card('Good?').getAttribute('aria-selected'), 'true', 'the first that needs a look');
  assert.deepEqual(said, [], 'an old run is not news');
  await press('Details');
  for (const text of ['Ran, just · Score 72', 'Started after 12 ms · Took 88 ms', 'No alt text', 'Paragraph 2', '2 of 3 can be fixed.']) assert.ok(words().includes(text), text);
  await press('Open it');
  await press('Run from this step');
  assert.deepEqual(pressed, ['action b', 'from b']);
  assert.ok(!page.querySelector('section'), 'closed');
  // The list of steps, and from it to a step and back.
  await press('Steps');
  await press('Send mail, Failed, 2.30 s');
  assert.ok(words().includes('The mail server said no'));
  await act(async () => page.querySelector('section').close());
  await settle();
  assert.ok(named('Form sent, Ran, 12 ms'), 'back in the list');
  assert.equal(page.querySelector('[data-testid="workflow-bar-c"]').look.left, `${(100 / 2400) * 100}%`);
  await press('Logs');
  assert.ok(words().includes('Send mail: Try 1 of 2 failed: no net'));
  await press('Close');
  await press('Run again');
  assert.equal(pressed.pop(), 'again');
});

test('data and logs of any size', async () => {
  const loop = {};
  loop.loop = loop;
  const run = { id: '1', steps: { a: { status: 'success', output: { data: loop } }, b: { status: 'warning', output: { data: 'x'.repeat(20_000) } } } };
  await render(h(WorkflowRunView, { graph: GRAPH, run, stepTypes: TYPES }));
  await press('Details');
  assert.ok(words().length < 12_000, String(words().length));
  await press('12000 more characters');
  await press('4000 more characters');
  assert.ok(words().includes('x'.repeat(20_000)));
  await press('Done');
  await press('Steps');
  await press('Form sent, Ran');
  assert.ok(words().includes('[object Object]'), 'not a crash');
});

test('a step that waits is answered with the names of its lines, or your form', async () => {
  const answers = [];
  const graph = { ...GRAPH, edges: [...GRAPH.edges, { id: 'dx', from: 'd', to: 'c', label: 'Approved' }, { id: 'dy', from: 'd', to: 'a', label: 'Sent back' }, { id: 'dz', from: 'd', to: 'b', label: 'On error', onError: true }] };
  const run = { id: '1', status: { label: 'Waiting', tone: 'info' }, steps: { a: { status: 'success', startedAt: 0 }, d: { status: 'running', startedAt: 5, statusLabel: 'Waiting' } } };
  const props = { graph, run, waiting: ['d'], stepTypes: TYPES, onResume: (...all) => answers.push(all), onCancel: () => answers.push('cancel') };
  await render(h(WorkflowRunView, props));
  assert.equal(card('Ask Ana').getAttribute('aria-selected'), 'true');
  assert.ok(!page.querySelector('[data-busy]'), 'nothing turns while it waits');
  await press('Cancel run');
  await press('Answer');
  assert.ok(!named('On error'));
  await press('Approved');
  assert.deepEqual(answers, ['cancel', ['d', { branch: 'Approved' }]]);
  assert.ok(!page.querySelector('section'));
  await render(h(WorkflowRunView, { ...props, renderStep: ({ isWaiting, resume, node }) => isWaiting && h('button', { onClick: () => resume({ values: { by: node.id } }) }, 'My form') }));
  await press('Answer');
  assert.ok(!named('Approved'));
  await press('My form');
  assert.deepEqual(answers.pop(), ['d', { values: { by: 'd' } }]);
  // No lines with names.
  await render(h(WorkflowRunView, { ...props, graph: GRAPH }));
  await press('Answer');
  await press('Go on');
  assert.deepEqual(answers.pop(), ['d', {}]);
});

test('a live run is followed until a finger looks elsewhere, and its end is said', async () => {
  const far = { ...GRAPH, nodes: [...GRAPH.nodes, { id: 'far', type: 'mail', label: 'Far away', x: 40, y: 9000 }], edges: [...GRAPH.edges, { id: 'cf', from: 'c', to: 'far' }] };
  const live = (steps) => ({ id: '1', label: 'Run 1', status: { label: 'Running', tone: 'info' }, steps });
  const views = [];
  const props = { graph: far, stepTypes: TYPES, onViewportChange: (view) => views.push(view), onCancel() {}, onRerun() {}, minZoom: 1 };
  await render(h(WorkflowRunView, { ...props, run: live({ a: { status: 'running', startedAt: 0 } }) }));
  assert.ok(page.querySelector('[data-busy]'));
  assert.ok(named('Cancel run') && !named('Run again') && !named('Follow'));
  const next = live({ a: { status: 'success', startedAt: 0, duration: 5 }, far: { status: 'running', startedAt: 5 } });
  await render(h(WorkflowRunView, { ...props, run: next }));
  await settle(60);
  assert.ok(views[views.length - 1].y < -7000, JSON.stringify(views[views.length - 1]));
  const surface = [...page.querySelectorAll('*')].find((node) => node.reader?.onTouchStart);
  await act(async () => surface.reader.onTouchStart());
  assert.ok(named('Follow'));
  const seen = views.length;
  await render(h(WorkflowRunView, { ...props, run: live({ ...next.steps, far: { status: 'success', startedAt: 5, duration: 5 }, a: { status: 'running', startedAt: 10 } }) }));
  await settle(60);
  assert.equal(views.length, seen, 'stays where the finger went');
  assert.deepEqual(said, []);
  await render(h(WorkflowRunView, { ...props, run: { ...next, status: { label: 'Failed', tone: 'danger' }, steps: { ...next.steps, far: { status: 'error', startedAt: 5, duration: 9 } } } }));
  await settle(60);
  assert.deepEqual(said, ['Run 1, Failed, Far away']);
  assert.ok(named('Run again') && !named('Cancel run'));
});

test('the time of a live run goes on between the news', async (t) => {
  t.mock.method(Date, 'now', () => clock);
  let clock = 1000;
  const run = { id: '1', duration: 2000, steps: { a: { status: 'running', startedAt: 0 } } };
  await render(h(WorkflowRunView, { graph: GRAPH, run, stepTypes: TYPES }));
  assert.ok(words().includes('2 s'));
  clock = 4500;
  await settle(1100);
  assert.ok(words().includes('5 s'), words());
  clock = 4500 + 60_000;
  await settle(1100);
  assert.ok(words().includes('1 min 5 s'), words());
});

test('other runs can be shown and deleted', async () => {
  const pressed = [];
  const runsOf = [DONE, { id: '481', label: 'Run 481', status: { label: 'Succeeded', tone: 'success' }, duration: 70_000, steps: {} }];
  await render(h(WorkflowRunView, { graph: GRAPH, run: DONE, stepTypes: TYPES, runs: runsOf, onShowRun: (id) => pressed.push(id), onRemoveRun: (id) => pressed.push(`-${id}`) }));
  await press('Runs');
  assert.ok(words().includes('Succeeded · 1 min 10 s'));
  await press('Delete Run 481');
  await act(async () => buttons().find((node) => node.textContent.startsWith('Run 481')).click());
  await settle();
  assert.deepEqual(pressed, ['-481', '481']);
  assert.ok(!page.querySelector('section'));
});

test('before the first run there is the workflow and a button', async () => {
  let count = 0;
  await render(h(WorkflowRunView, { graph: GRAPH, run: null, stepTypes: TYPES, error: 'No trigger', onRerun: () => (count += 1), onEdit() {} }));
  for (const text of ['Not run yet', 'No trigger']) assert.ok(words().includes(text), text);
  assert.ok(card('Send mail, To one person'));
  assert.ok(!named('Steps') && !named('Details'));
  await press('Run');
  assert.equal(count, 1);
});

test('texts start on the right side in right-to-left layouts', async () => {
  reactNative.I18nManager.isRTL = true;
  reactNative.Platform.OS = 'ios';
  try {
    await render(h(WorkflowRunView, { graph: GRAPH, run: DONE, stepTypes: TYPES }));
    await press('Steps');
    const wrong = [...page.querySelectorAll('section ul b')].filter((node) => node.dataset.align !== 'left' && node.textContent !== '!');
    assert.deepEqual(wrong.map((node) => node.textContent), []);
  } finally {
    reactNative.I18nManager.isRTL = false;
    reactNative.Platform.OS = 'android';
  }
});

test('every status has a sign of its own form', async () => {
  const { StatusSign } = require('../dist/cjs/status.js');
  const forms = new Set();
  for (const status of ['success', 'warning', 'error', 'running', 'skipped', 'pending', 'waiting']) {
    await render(h(StatusSign, { status, theme: LIGHT }));
    const look = (node) => [JSON.stringify({ ...node.look, borderColor: 0, backgroundColor: 0 }), node.tagName, ...[...node.children].map(look)].join();
    forms.add(look(page.firstElementChild));
  }
  assert.equal(forms.size, 7);
});

test('a sign starts again with another status: Android keeps the background of a view it uses again', async () => {
  const { StatusSign } = require('../dist/cjs/status.js');
  await render(h(StatusSign, { status: 'skipped', theme: LIGHT }));
  const before = page.firstElementChild;
  await render(h(StatusSign, { status: 'success', theme: LIGHT }));
  assert.ok(page.firstElementChild !== before);
});

test('while it goes on, what it has not reached is pending, and skipped at the end', async () => {
  const live = { id: '1', status: { label: 'Running', tone: 'info' }, duration: 0, steps: { a: { status: 'running', startedAt: 0 } } };
  const props = { graph: GRAPH, stepTypes: TYPES, onResume() {}, onRunFrom() {} };
  await render(h(WorkflowRunView, { ...props, run: live }));
  assert.ok(card('Send mail, Pending'));
  assert.ok(words().includes('0 s') && !words().includes('0 ms'), words());
  await press('Steps');
  assert.ok(named('Send mail, Pending'));
  await press('Close');
  const held = { ...live, steps: { a: { status: 'success', startedAt: 0, duration: 1 }, b: { status: 'running', startedAt: 1, statusLabel: 'Waiting' } } };
  await render(h(WorkflowRunView, { ...props, run: held, waiting: ['b'] }));
  assert.ok(card('Send mail, Pending'));
  assert.ok(!named('Run from this step'), 'it waits for an answer');
  await press('Answer');
  assert.ok(!named('Run from this step'));
  await press('Done');
  await render(h(WorkflowRunView, { ...props, run: { ...held, steps: { a: held.steps.a, b: { status: 'success', startedAt: 1, duration: 1 } } }, waiting: [] }));
  assert.ok(card('Send mail, Skipped'));
});

test('the way it took lies over the lines beside it', async () => {
  await render(h(WorkflowCanvas, { graph: GRAPH, run: DONE, stepTypes: TYPES }));
  const group = (id) => { let node = page.querySelector(`[data-testid="workflow-label-${id}"]`); while (node.look?.width !== 1) node = node.parentElement; return node.look.zIndex; };
  assert.deepEqual([group('bc'), group('bd')], [1, 0]);
});

test('lines the run did not take are few views, for most lines are dashed when it starts', async () => {
  const { views } = require('./native.cjs');
  const long = { nodes: [{ id: 'a', type: 'mail', x: 0, y: 0 }, { id: 'b', type: 'mail', x: 40, y: 700 }], edges: [{ id: 'l', from: 'a', to: 'b' }] };
  const count = async (props) => {
    views.length = 0;
    await render(h(WorkflowCanvas, { key: JSON.stringify(props), graph: long, stepTypes: TYPES, ...props }));
    return views.filter(([, look]) => look.width === 800 && look.height === 800).length;
  };
  const plain = await count({});
  const dashed = await count({ run: { id: '1', steps: {} } });
  assert.ok(dashed > plain && dashed <= plain * 24, `${plain} ${dashed}`);
});

test('a check mark is not mirrored: nothing in it has a left or right', async () => {
  const { StatusSign } = require('../dist/cjs/status.js');
  await render(h(StatusSign, { status: 'success', theme: LIGHT }));
  const looks = [...page.querySelectorAll('*')].map((node) => node.look).filter(Boolean);
  assert.ok(looks.length > 1);
  for (const look of looks) assert.deepEqual(Object.keys(look).filter((name) => /left|right|start|end/i.test(name)), []);
});

test('from right to left on an iPhone, a toolbar that gets more buttons still shows its first', async () => {
  const React = require('react');
  const { Toolbar } = require('../dist/cjs/sheet.js');
  const old = reactNative.ScrollView;
  let given, ended = 0;
  reactNative.ScrollView = React.forwardRef((props, ref) => {
    given = props;
    React.useImperativeHandle(ref, () => ({ scrollToEnd: () => (ended += 1) }));
    return null;
  });
  const grow = () => given.onContentSizeChange?.(900, 60);
  try {
    await render(h(Toolbar, { label: 'Tools', theme: LIGHT }, null));
    grow();
    assert.equal(ended, 0, 'left to right');
    reactNative.I18nManager.isRTL = true;
    grow();
    assert.equal(ended, 0, 'Android does it by itself');
    reactNative.Platform.OS = 'ios';
    grow();
    assert.equal(ended, 1);
    given.onScrollBeginDrag();
    grow();
    assert.equal(ended, 1, 'somebody scrolled');
  } finally {
    reactNative.ScrollView = old;
    reactNative.I18nManager.isRTL = false;
    reactNative.Platform.OS = 'android';
  }
});

test('steps before the one a run started from are skipped, those after it pending', async () => {
  const run = { id: 'part', steps: { b: { status: 'running', startedAt: 0 } } };
  await render(h(WorkflowRunView, { graph: GRAPH, run, stepTypes: TYPES }));
  assert.ok(card('Form sent, Skipped'), 'before it');
  assert.ok(card('Send mail, Pending'), 'after it');
  await render(h(WorkflowRunView, { graph: GRAPH, run: { id: 'new', steps: {} }, isRunning: true, stepTypes: TYPES }));
  assert.ok(card('Form sent, Pending'), 'nothing has started');
});
