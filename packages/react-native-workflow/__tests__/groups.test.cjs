// Groups, round lines, the wheel, and a workflow as a picture.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const { Engine } = require('../dist/cjs/engine.js');
const geometry = require('../dist/cjs/geometry.js');
const model = require('../dist/cjs/model.js');
const { workflowToSvg } = require('../dist/cjs/picture.js');
const { Store } = require('../dist/cjs/store.js');

const PHONE = { width: 400, height: 800 };
const card = (id, x, y, more) => ({ id, type: 'step', label: id.toUpperCase(), x, y, ...more });
const line = (from, to, more) => ({ id: `${from}-${to}`, from, to, ...more });
/** a, then the group of b and c, then d. */
const GRAPH = {
  nodes: [card('a', 20, 40), card('b', 20, 200), card('c', 20, 320), card('d', 20, 480)],
  edges: [line('a', 'b'), line('b', 'c'), line('c', 'd')],
  notes: [{ id: 'g', text: 'Checks', x: 0, y: 0, steps: ['b', 'c'] }, { id: 'n', text: 'A note', x: 300, y: 600, width: 80, height: 60 }],
};
const folded = (graph = GRAPH) => ({ ...graph, notes: graph.notes.map((note) => (note.steps ? { ...note, folded: true } : note)) });
const rules = model.rulesOf({ snap: 0 });

function setup(graph = GRAPH, more = {}) {
  let now = 0;
  let timers = [];
  let frames = [];
  const clock = {
    now: () => now,
    after: (run, time) => { const timer = { run, at: now + time }; timers.push(timer); return () => (timers = timers.filter((one) => one !== timer)); },
    frame: (run) => { frames.push(run); return () => (frames = frames.filter((one) => one !== run)); },
  };
  const calls = { changes: [], selected: [], opened: [], views: [] };
  const driver = { set: (view) => (driver.shown = view), glide: (to, _d, _e, done) => { engine.view = to; done(); }, stop: (at) => at(engine.view) };
  let props = { graph, selection: null, isSelecting: false, readOnly: false, minZoom: 0.1, maxZoom: 2, rules, onChange: (next, change) => { calls.changes.push(change); give({ graph: next }); }, onSelect: (selection) => { calls.selected.push(selection); give({ selection }); }, onOpen: (selection) => calls.opened.push(selection), onViewportChange: (view) => calls.views.push(view), ...more };
  const engine = new Engine(props, driver, clock);
  const give = (next) => engine.sync((props = { ...props, ...next }));
  engine.subscribe('sync', () => give({}));
  const tick = (time = 16) => {
    now += time;
    timers.filter(({ at }) => at <= now).forEach((timer) => { timers = timers.filter((one) => one !== timer); timer.run(); });
    const due = frames;
    frames = [];
    due.forEach((run) => run());
  };
  const settle = () => { for (let turn = 0; turn < 500 && frames.length; turn += 1) tick(); };
  engine.resize(PHONE);
  engine.view = { x: 0, y: 0, zoom: 1 };
  engine.fill(true);
  settle();
  const f = (x, y, more_) => ({ id: 1, x, y, ...more_ });
  const tap = (x, y) => { engine.down([f(x, y)], now); engine.up([], [f(x, y)], now + 20); settle(); };
  const pull = (from, to, more_) => { engine.down([f(...from, more_)], now); for (let part = 1; part <= 4; part += 1) engine.move([f(from[0] + ((to[0] - from[0]) * part) / 4, from[1] + ((to[1] - from[1]) * part) / 4, more_)], (now += 16)); engine.up([], [f(...to, more_)], (now += 200)); settle(); };
  return { engine, calls, give, tick, settle, tap, pull, f, props: () => props, at: () => now, drawn: (kind) => [...engine.drawn[kind].keys()].sort().join('') };
}
const placeOf = (graph, id) => { const { x, y } = graph.nodes.find((node) => node.id === id); return [x, y]; };

test('the web keeps a group, with all that is in it, and shows it where it is', () => {
  const code = ts.transpileModule(readFileSync(join(__dirname, '../../workflow/src/model.ts'), 'utf8'), { compilerOptions: { module: 'CommonJS', target: 'ES2020' } }).outputText;
  const web = {};
  new Function('exports', code)(web);
  const { graph, id } = model.group({ nodes: GRAPH.nodes, edges: GRAPH.edges }, ['b', 'c'], 'Checks', rules);
  const shown = { ...graph, notes: graph.notes.map((note) => ({ ...note, folded: true, tone: 'blue' })) };
  assert.deepEqual(web.normalizeGraph(shown), JSON.parse(JSON.stringify(shown)));
  assert.deepEqual(model.readWorkflow(web.normalizeGraph(shown)), shown);
  assert.deepEqual(graph.notes, [{ id, text: 'Checks', steps: ['b', 'c'], x: 4, y: 160, width: 256, height: 240 }]);
  // A step that went on the web is no longer in it, and a group without any is a note like others.
  assert.deepEqual(model.groupsOf({ ...shown, nodes: shown.nodes.filter((node) => node.id !== 'b') }).get(id).steps, ['c']);
  assert.equal(model.groupsOf({ ...shown, nodes: [] }).size, 0);
  assert.equal(model.fitGroups({ ...shown, nodes: [] }, rules).notes, shown.notes);
});

test('broken groups do no harm', () => {
  const notes = [{ id: '1', text: '', steps: 'b' }, { id: '2', text: '', steps: [null, 7, 'x'] }, { id: '3', text: '', steps: ['b', 'b', 'c'] }, { id: '4', text: '', steps: ['c', 'd'] }];
  const read = model.readWorkflow({ ...GRAPH, notes });
  assert.deepEqual([...model.groupsOf(read)].map(([id, { steps }]) => [id, steps]), [['3', ['b', 'c']], ['4', ['d']]]);
  setup(read);
  workflowToSvg(read);
});

test('steps join, change and leave groups', () => {
  const all = { ...GRAPH, notes: [] };
  const first = model.group(all, ['b', 'c'], 'One', rules);
  const second = model.group(first.graph, ['c', 'd'], 'Two', rules);
  assert.deepEqual(second.graph.notes.map(({ text, steps }) => [text, steps]), [['One', ['b']], ['Two', ['c', 'd']]]);
  assert.deepEqual(model.leaveGroup(second.graph, ['b', 'd'], rules).notes.map(({ steps }) => steps), [['c']]);
  assert.equal(model.leaveGroup(all, ['b'], rules), all);
  assert.equal(model.group(all, ['x'], '', rules), null);
  const typed = model.rulesOf({ snap: 0, stepTypes: [{ type: 'step', label: 'Step' }] });
  const inLine = model.addStep(GRAPH, 'step', { line: 'b-c' }, typed);
  assert.deepEqual(inLine.graph.notes[0].steps, ['b', 'c', inLine.id]);
  assert.deepEqual(model.addStep(GRAPH, 'step', { line: 'a-b' }, typed).graph.notes[0].steps, ['b', 'c'], 'between groups, in none');
  // Removing.
  assert.deepEqual(model.remove(GRAPH, { kind: 'step', ids: ['b'] }, rules).notes[0].steps, ['c']);
  assert.deepEqual(model.remove(GRAPH, { kind: 'step', ids: ['b', 'c'] }, rules).notes.map(({ id }) => id), ['n']);
  const without = model.remove(GRAPH, { kind: 'note', ids: ['g'] }, rules);
  assert.equal(without.nodes, GRAPH.nodes, 'its steps stay');
  // A copy of all of a group is a group.
  const made = model.paste(GRAPH, model.copy(GRAPH, ['b', 'c', 'd']), { by: 24 }, rules);
  const copied = made.graph.notes.at(-1);
  assert.notEqual(copied.id, 'g');
  assert.deepEqual([copied.text, copied.steps], ['Checks', made.ids.slice(0, 2)]);
  assert.equal(model.paste(GRAPH, model.copy(GRAPH, ['b']), { by: 24 }, rules).graph.notes.length, 2);
});

test('a folded group is one card, and its lines end there', () => {
  const { engine, give, settle, drawn } = setup();
  assert.equal(drawn('nodes'), 'abcd');
  assert.equal(drawn('groups'), 'g');
  assert.equal(drawn('notes'), 'n');
  const told = [];
  for (const key of ['node:b', 'edge:a-b', 'edge:b-c', 'group:g']) engine.subscribe(key, () => told.push(key));
  give({ graph: folded() });
  settle();
  assert.deepEqual([...new Set(told)].sort(), ['edge:a-b', 'edge:b-c', 'group:g', 'node:b']);
  assert.equal(drawn('nodes'), 'ad', 'at once, not kept for later');
  assert.equal(drawn('edges'), 'a-bc-d');
  const state = engine.groupState('g');
  assert.deepEqual([state.x, state.y, state.width, state.height], [20, 200, 224, 64]);
  assert.equal(engine.route('b-c'), null);
  assert.deepEqual(engine.route('c-d')[0], { x: 132, y: 264 });
  assert.equal(engine.viewOf('c'), 'g');
  give({ graph: GRAPH });
  settle();
  assert.equal(drawn('nodes'), 'abcd');
  assert.deepEqual(engine.route('c-d')[0], { x: 132, y: 384 });
});

test('a group moves with its steps, by its title when it is open', () => {
  const { pull, tap, props, calls } = setup();
  tap(60, 180);
  assert.deepEqual(calls.selected.at(-1), { kind: 'note', ids: ['g'] });
  pull([60, 180], [90, 190]);
  assert.deepEqual([placeOf(props().graph, 'b'), placeOf(props().graph, 'c'), placeOf(props().graph, 'a')], [[50, 210], [50, 330], [20, 40]]);
  const [note] = props().graph.notes;
  assert.deepEqual([note.x, note.y, note.width, note.height], [34, 170, 256, 240], 'the note is there for the web');
  assert.equal(calls.changes.length, 1);
  assert.deepEqual(calls.changes[0], { kind: 'move', ids: ['b', 'c'] });
});

test('a folded group is moved, opened and folded with a finger', () => {
  const { engine, pull, tap, props, calls } = setup(folded());
  tap(225, 230);
  assert.equal(props().graph.notes[0].folded, undefined, 'the plus opens it');
  assert.ok(!('folded' in props().graph.notes[0]));
  tap(240, 182);
  assert.equal(props().graph.notes[0].folded, true, 'the minus folds it');
  tap(60, 230);
  assert.equal(props().graph.notes[0].folded, true);
  const before = calls.changes.length;
  pull([60, 230], [80, 250]);
  assert.equal(calls.changes.length, before + 1);
  assert.deepEqual([placeOf(props().graph, 'b'), placeOf(props().graph, 'c')], [[40, 220], [40, 340]]);
  assert.deepEqual(engine.route('a-b').at(-1), { x: 152, y: 219 });
  tap(80, 250);
  assert.equal(engine.isFolded('g'), false, 'a second tap opens it');
  tap(80, 200);
  assert.deepEqual(calls.opened, [{ kind: 'note', ids: ['g'] }], 'and another one its title');
});

test('where nothing can be changed, groups can still be opened', () => {
  const { engine, tap, calls, give, settle, drawn } = setup(folded(), { readOnly: true });
  tap(225, 230);
  assert.equal(engine.isFolded('g'), false);
  assert.equal(drawn('nodes'), 'abcd');
  assert.deepEqual(calls.changes, []);
  give({ readOnly: false });
  settle();
  assert.equal(engine.isFolded('g'), true, 'the workflow itself is as it was');
  assert.equal(drawn('nodes'), 'ad');
});

test('a folded group tells the worst of the run and of the problems in it', () => {
  const step = (status) => ({ status, startedAt: 0 });
  const { engine, give } = setup(folded(), { run: { id: 'r', steps: { a: step('success'), b: step('success'), c: step('error') } } });
  assert.equal(engine.groupState('g').status, 'error');
  give({ run: { id: 's', steps: { b: step('success'), c: step('running') } }, waiting: ['c'] });
  assert.equal(engine.groupState('g').status, 'waiting');
  give({ run: null, waiting: [], issues: [{ nodeId: 'c', message: 'Bad' }] });
  assert.deepEqual([engine.groupState('g').status, engine.groupState('g').problem], [null, 'error']);
  give({ graph: GRAPH });
  assert.equal(engine.groupState('g').problem, null, 'the steps show it themselves');
});

test('steps in a folded group cannot be hit, and lines do not end there', () => {
  const { engine, pull, tap, calls } = setup(folded());
  tap(60, 345);
  assert.equal(calls.selected.at(-1) ?? null, null, 'c is not there');
  const dropped = [];
  engine.props.onDropLine = (drop) => dropped.push(drop);
  pull([132, 104], [132, 232]);
  assert.deepEqual([calls.changes, dropped], [[], []]);
});

test('choosing several steps goes with groups', () => {
  const { tap, pull, calls } = setup(GRAPH, { isSelecting: true });
  tap(60, 180);
  assert.deepEqual(calls.selected.at(-1), { kind: 'step', ids: ['b', 'c'] });
  pull([10, 290], [280, 350]);
  assert.ok(calls.selected.length > 1, 'a frame can start in a group');
});

test('the whole workflow is where its groups are', () => {
  const { engine, give } = setup({ ...GRAPH, notes: GRAPH.notes.slice(0, 1) });
  assert.deepEqual(engine.content, { x: 4, y: 40, width: 256, height: 504 });
  give({ graph: { nodes: GRAPH.nodes.slice(1, 3), edges: [], notes: folded().notes.slice(0, 1) } });
  assert.deepEqual(engine.content, { x: 20, y: 200, width: 224, height: 64 });
  assert.equal(engine.boxes().length, 1);
});

test('undo brings a group back', () => {
  const store = new Store(GRAPH);
  store.change(model.remove(GRAPH, { kind: 'step', ids: ['b', 'c'] }, rules), { kind: 'remove', ids: ['b', 'c'] });
  store.undo();
  assert.equal(store.graph.notes[0].steps.length, 2);
});

test('round lines begin and end as those with corners, and stay near them', () => {
  let seed = 5;
  const random = (most) => (seed = (seed * 48271) % 2147483647) % most;
  for (let turn = 0; turn < 2000; turn += 1) {
    const [s, t] = [0, 1].map(() => ({ x: random(900) - 450, y: random(900) - 450, width: 224, height: 64 }));
    for (const route of [geometry.routeEdge(s, t), geometry.routeErrorEdge(s, t)]) {
      const curve = geometry.curveOf(route);
      const points = geometry.along(curve);
      assert.deepEqual([points[0], points.at(-1)].map(({ x, y }) => [Math.round(x), Math.round(y)]), [route[0], route.at(-1)].map(({ x, y }) => [Math.round(x), Math.round(y)]));
      const [out, into] = [geometry.bounds(route), geometry.bounds(points)];
      assert.ok(geometry.holds(geometry.grow(out, 60), into), JSON.stringify({ s, t }));
      assert.ok(points.every(({ x, y }) => Number.isFinite(x + y)));
    }
  }
  const straight = geometry.along(geometry.curveOf([{ x: 5, y: 0 }, { x: 5, y: 48 }]));
  assert.ok(straight.every(({ x }) => x === 5));
});

test('turning the phone shows what was seen before, whatever sizes come in between', () => {
  const { engine, settle } = setup();
  const round = ({ x, y, zoom }) => [Math.round(x), Math.round(y), Number(zoom.toFixed(3))];
  engine.wheel(60, 150);
  const middle = engine.center();
  for (const size of [{ width: 800, height: 90 }, { width: 60, height: 300 }, { width: 700, height: 330 }]) engine.resize(size);
  assert.deepEqual([engine.center().x, engine.center().y].map(Math.round), [middle.x, middle.y].map(Math.round));
  // All of it was shown: so it is afterwards.
  engine.fit();
  settle();
  const all = round(engine.view);
  for (const size of [{ width: 330, height: 700 }, { width: 700, height: 330 }]) engine.resize(size);
  assert.deepEqual(round(engine.view), all);
  engine.resize({ width: 330, height: 700 });
  const { x, y, width, height } = engine.content;
  const { view } = engine;
  assert.ok(x * view.zoom + view.x >= 0 && (x + width) * view.zoom + view.x <= 330 && y * view.zoom + view.y >= 0 && (y + height) * view.zoom + view.y <= 700, JSON.stringify(view));
  // Another row of buttons is no reason to move what is under the finger to another place.
  const { zoom } = engine.view;
  engine.resize({ width: 330, height: 660 });
  assert.equal(engine.view.zoom, zoom);
});

test('bars that come after the first layout do not cut off the workflow', () => {
  const { engine, tap } = setup();
  engine.size = { width: 0, height: 0 };
  engine.resize({ width: 400, height: 560 });
  engine.resize({ width: 400, height: 440 });
  const isSeen = () => engine.content.y * engine.view.zoom + engine.view.y >= 0;
  assert.ok(isSeen(), JSON.stringify(engine.view));
  tap(5, 5);
  const { zoom } = engine.view;
  engine.resize({ width: 400, height: 420 });
  assert.equal(engine.view.zoom, zoom, 'later, nothing changes its size under the finger');
});

test('words of a round line are beside it, and not on it', () => {
  let seed = 9;
  const random = (most) => (seed = (seed * 48271) % 2147483647) % most;
  const over = [];
  for (let turn = 0; turn < 3000; turn += 1) {
    const [s, t] = [{ x: 0, y: 0 }, { x: random(1200) - 600, y: random(900) - 300 }].map((at) => ({ ...at, width: 224, height: 64 }));
    if (geometry.overlap(geometry.grow(s, 48), t)) continue;
    const route = geometry.along(geometry.curveOf(geometry.routeEdge(s, t)), 64);
    const { x, y, align } = geometry.labelOf(route);
    // A short word, with larger text.
    const words = { x: align === 'center' ? x - 25 : x, y, width: 50, height: 21 };
    if (route.some((point) => geometry.away(point, words) === 0)) over.push(JSON.stringify(t));
  }
  assert.deepEqual(over.slice(0, 3), [], `${over.length} of 3000`);
});

test('a round line can be tapped where it is seen', () => {
  const graph = { nodes: [card('a', 0, 40), card('b', 160, 400)], edges: [line('a', 'b')] };
  const { engine, tap, calls, give } = setup(graph, { isCurved: true });
  const { route } = engine.lineState('a-b');
  const { x, y } = route[5];
  tap(x, y);
  assert.deepEqual(calls.selected.at(-1), { kind: 'line', ids: ['a-b'] });
  give({ isCurved: false });
  assert.equal(engine.lineState('a-b').curve, null);
  assert.equal(engine.route('a-b').length, 4);
});

test('a wheel moves the canvas, but not under a finger', () => {
  const { engine, f, at } = setup();
  engine.wheel(0, 40);
  assert.equal(engine.view.y, -40);
  engine.wheel(-15, -10);
  assert.deepEqual(engine.view, { x: 15, y: -30, zoom: 1 });
  engine.down([f(10, 700)], at());
  engine.wheel(0, 40);
  assert.equal(engine.view.y, -30);
});

test('with a pen, or when an app wants it, a step goes with the first pull', () => {
  for (const [props, finger, isMoved] of [[{}, {}, false], [{ isQuick: true }, {}, true], [{}, { isPen: true }, true]]) {
    const { pull, props: now } = setup(GRAPH, props);
    pull([60, 60], [100, 90], finger);
    assert.deepEqual(placeOf(now().graph, 'a'), isMoved ? [60, 70] : [20, 40]);
  }
  const { pull, calls } = setup(GRAPH, { isQuick: true });
  pull([10, 300], [60, 340]);
  assert.deepEqual(calls.changes, [], 'in an open group, the canvas is meant');
});

test('a picture has all that is on the canvas, and is a well-formed file', () => {
  const { DOMParser } = new (require('jsdom').JSDOM)('').window;
  const parse = (xml) => {
    const file = new DOMParser().parseFromString(xml, 'image/svg+xml');
    assert.equal(file.querySelector('parsererror')?.textContent, undefined);
    return file.documentElement;
  };
  const texts = (root) => [...root.querySelectorAll('text')].map((node) => node.textContent);
  const nasty = { ...GRAPH, nodes: GRAPH.nodes.map((node) => (node.id === 'a' ? { ...node, label: '<b>&"\u0001 x', icon: { svg: '<script>alert(1)</script>' } } : node.id === 'd' ? { ...node, icon: { svg: '<path d="M1 1h4" onload="x"/>' } } : node.id === 'b' ? { ...node, icon: { svg: '<path d="M1 1h4"/><circle cx="4" cy="4" r="2"/>' } } : node)), edges: [...GRAPH.edges.slice(1), line('a', 'b', { label: 'Yes & no' })] };
  const xml = workflowToSvg(nasty);
  const root = parse(xml);
  assert.deepEqual(['<b>&" x', 'B', 'C', 'D', 'Checks', 'A note', 'Yes & no'].filter((text) => !texts(root).includes(text)), []);
  assert.ok(!/script|onload/.test(xml), 'nothing that could run');
  assert.ok(xml.includes('r="2"'), 'a good icon is drawn');
  assert.deepEqual(root.getAttribute('viewBox').split(' ').map(Number), [-20, 16, 424, 668]);
  const small = texts(parse(workflowToSvg(folded())));
  assert.ok(small.includes('2 steps') && !small.includes('B'));
  const run = { id: 'r', steps: { a: { status: 'success', startedAt: 0, duration: 5 } } };
  assert.ok(texts(parse(workflowToSvg(GRAPH, { run, curves: true, theme: 'dark', isRTL: true, background: null }))).includes('Ran · 5 ms'));
  assert.deepEqual(texts(parse(workflowToSvg(GRAPH, { steps: ['b', 'c'] }))).filter((text) => text.length === 1 && /[A-D]/.test(text)).filter((text, at, all) => all.indexOf(text) === at), ['B', 'C']);
  assert.ok(parse(workflowToSvg({ nodes: [], edges: [] })).getAttribute('viewBox'));
  const long = texts(parse(workflowToSvg({ nodes: [card('a', 0, 0, { label: 'A very long name for a step that never ends' })], edges: [] })));
  assert.ok(long[1].endsWith('…'), long.join());
});

// From here on in components, as people use them.
const { act, createRoot, finger, h, React, reactNative, said, settle, views, window } = require('./native.cjs');
const { WorkflowCanvas, WorkflowEditor } = require('..');
const { renderWorkflowCurve, WorkflowPicture } = require('../dist/cjs/svg.js');
const page = window.document.getElementById('root');
const TYPES = [{ type: 'step', label: 'Step', fields: [{ kind: 'text', key: 'to', label: 'To' }] }];
let root;
const render = async (element) => {
  root ??= createRoot(page);
  await act(async () => root.render(element));
  await settle();
};
test.afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  said.length = 0;
});
const button = (name) => [...page.querySelectorAll('button')].find((node) => (node.getAttribute('aria-label') ?? node.textContent) === name);
const press = async (name) => {
  assert.ok(button(name), `${name} is not in ${[...page.querySelectorAll('button')].map((node) => node.textContent)}`);
  await act(async () => button(name).click());
  await settle();
};
const shown = (name) => [...page.querySelectorAll('[aria-label]')].find((node) => node.look && node.getAttribute('aria-label').startsWith(name));
const editor = React.createRef();
const showEditor = (props) => render(h(WorkflowEditor, { ref: editor, defaultValue: { ...GRAPH, notes: [] }, stepTypes: TYPES, ...props }));

test('steps are put into a group, which gets a name, is folded and taken away', async () => {
  await showEditor();
  await act(async () => editor.current.select({ kind: 'step', ids: ['b', 'c'] }));
  await press('Group');
  assert.deepEqual(said, ['Grouped: 2']);
  const input = page.querySelector('input[aria-label="Name of the group"]');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'Checks');
  await act(async () => input.dispatchEvent(new window.Event('input', { bubbles: true })));
  await press('Done');
  const [note] = editor.current.graph.notes;
  assert.deepEqual([note.text, note.steps], ['Checks', ['b', 'c']]);
  assert.ok(shown('Group: Checks, 2 steps'));
  assert.ok(shown('B'));
  await press('Fold group');
  assert.ok(!shown('B') && !shown('C') && shown('Group: Checks, 2 steps'));
  assert.equal(shown('Group: Checks').reader.accessibilityState.expanded, false);
  await act(async () => shown('Group: Checks').reader.onAccessibilityAction({ nativeEvent: { actionName: 'fold' } }));
  await settle();
  assert.ok(shown('B'));
  await press('Select steps');
  assert.deepEqual(editor.current.selection, { kind: 'step', ids: ['b', 'c'] });
  await act(async () => editor.current.select({ kind: 'step', ids: ['b'] }));
  await press('Take out of group');
  assert.deepEqual(editor.current.graph.notes[0].steps, ['c']);
  await act(async () => editor.current.select({ kind: 'note', ids: [note.id] }));
  await press('Ungroup');
  assert.deepEqual([editor.current.graph.notes.length, editor.current.graph.nodes.length], [0, 4]);
  await press('Undo');
  assert.deepEqual(editor.current.graph.notes[0].steps, ['c']);
});

test('round lines are drawn as pictures, and from pieces under a finger', async () => {
  const drawn = [];
  const curve = (one) => { drawn.push(one); return renderWorkflowCurve(one); };
  const canvas = React.createRef();
  const graph = { nodes: [card('a', 20, 40), card('b', 150, 240)], edges: [line('a', 'b', { dashed: true })] };
  await render(h(WorkflowCanvas, { ref: canvas, graph, renderCurve: curve, selection: { kind: 'step', ids: ['b'] }, onChange() {} }));
  assert.equal(drawn.length, 1);
  assert.match(drawn[0].path, /^M132 104C/);
  assert.equal(drawn[0].isDashed, true);
  const touch = finger(() => canvas.current.getViewport());
  await touch('Start', 200, 270);
  await settle(260);
  views.length = 0;
  await touch('Move', 220, 290);
  assert.equal(drawn.length, 1, 'no picture for each move');
  assert.ok(views.filter(([, look]) => look.transform?.some((one) => one.rotate)).length > 4);
  await touch('End', 220, 290);
});

test('with room, the steps and the settings are beside the canvas', async () => {
  await showEditor({ sides: true });
  assert.ok(button('Step'), 'the list is there');
  assert.ok(!button('Add step'));
  assert.ok(page.textContent.includes('Choose a step to see its settings.'));
  await act(async () => editor.current.select({ kind: 'step', ids: ['b'] }));
  await settle();
  assert.ok(page.querySelector('input[aria-label="To"]'));
  assert.ok(!page.querySelector('section'), 'no sheet');
  await press('Step');
  assert.equal(editor.current.graph.nodes.length, 5);
  assert.ok(editor.current.graph.edges.some(({ from }) => from === 'b'), 'after the selected one');
  await showEditor({ sides: true, onOpenStep() {} });
  assert.ok(!page.textContent.includes('Choose a step to see its settings.'), 'an app that shows its own settings has the room');
  await showEditor({ sides: true, readOnly: true });
  assert.ok(!button('Step'));
});

test('the sides come and go with the width of the editor, and what is on the canvas stays', async () => {
  await showEditor({ testID: 'editor' });
  assert.ok(!page.textContent.includes('Choose a step'));
  const outer = page.querySelector('[data-testid="editor"]');
  const surface = editor.current.canvas.current;
  await act(async () => outer.layout({ x: 0, y: 0, width: 1200, height: 800 }));
  assert.ok(page.textContent.includes('Choose a step'));
  assert.equal(editor.current.canvas.current, surface, 'the same canvas');
  await act(async () => outer.layout({ x: 0, y: 0, width: 800, height: 1200 }));
  assert.ok(!page.textContent.includes('Choose a step'));
});

test('a wheel, which comes without a finger, moves the canvas', async () => {
  const canvas = React.createRef();
  await render(h(WorkflowCanvas, { ref: canvas, graph: GRAPH }));
  const guard = [...page.querySelectorAll('div')].find((node) => node.reader?.onScroll);
  await settle(520); // It listens once it has come to rest.
  const before = canvas.current.getViewport();
  const scroll = (y) => act(async () => guard.reader.onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }));
  await scroll(800);
  await scroll(850);
  assert.equal(canvas.current.getViewport().y, before.y - 50);
  await act(async () => guard.reader.onTouchStart());
  await scroll(900);
  assert.equal(canvas.current.getViewport().y, before.y - 50, 'a finger moves it in its own way');
});

test('a tap does not make the wheel deaf', async () => {
  const canvas = React.createRef();
  await render(h(WorkflowCanvas, { ref: canvas, graph: GRAPH }));
  const { reader } = [...page.querySelectorAll('div')].find((node) => node.reader?.onScroll);
  await settle(520);
  const { y } = canvas.current.getViewport();
  await act(async () => reader.onTouchStart());
  await act(async () => reader.onTouchEnd());
  await act(async () => reader.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 830 } } }));
  assert.equal(canvas.current.getViewport().y, y - 30);
});

test('a canvas that changes its size is not moved by the scroller, which goes to another place', async () => {
  const canvas = React.createRef();
  await render(h(WorkflowCanvas, { ref: canvas, graph: GRAPH, testID: 'canvas' }));
  await settle(520);
  await act(async () => page.querySelector('[data-testid="canvas"]').layout({ x: 0, y: 0, width: 800, height: 400 }));
  const before = canvas.current.getViewport();
  const { reader } = [...page.querySelectorAll('div')].find((node) => node.reader?.onScroll);
  // As an iPad tells it: still places of the size before.
  for (const y of [0, 760, 400]) await act(async () => reader.onScroll({ nativeEvent: { contentOffset: { x: 40, y } } }));
  assert.deepEqual(canvas.current.getViewport(), before);
});

test('the picture is made as large as asked for, and no larger than a phone can hold', async () => {
  const picture = React.createRef();
  const asked = [];
  reactNative.svg = { data: 'iVBO\nRw0=', asked };
  await render(h(WorkflowPicture, { ref: picture, graph: GRAPH, width: 320 }));
  assert.equal(page.querySelector('[data-xml]').getAttribute('data-width'), '320');
  assert.equal(await picture.current.toPng(1000), 'iVBORw0=');
  await picture.current.toPng(100000);
  const [small, large] = asked;
  assert.equal(small.width, 1000);
  assert.ok(large.width * large.height <= 12_010_000 && large.width * large.height > 11_900_000, JSON.stringify(large));
  reactNative.svg.data = '';
  await assert.rejects(picture.current.toPng(), /could not be made/);
});

test('on an iPhone, which draws a picture as large as its view, there is a view as large as the picture', async () => {
  const picture = React.createRef();
  const asked = [];
  reactNative.svg = { data: 'AAAA', asked };
  reactNative.Platform.OS = 'ios';
  try {
    await render(h(WorkflowPicture, { ref: picture, graph: GRAPH, width: 320 }));
    let made;
    // Two at a time.
    await act(async () => { made = Promise.all([picture.current.toPng(1500), picture.current.toPng(600)]); await new Promise((done) => setTimeout(done, 20)); });
    assert.deepEqual(await made, ['AAAA', 'AAAA']);
    // Its pictures have three pixels for each point.
    assert.deepEqual(asked.map(({ width, view }) => [width, view]), [[500, 500], [200, 200]]);
    await settle();
    assert.equal(page.querySelectorAll('[data-xml]').length, 1, 'and it goes again');
  } finally {
    reactNative.Platform.OS = 'android';
  }
});

test('no text has a limit for its size and a height of its lines: Android would only limit the letters', () => {
  const { readdirSync } = require('node:fs');
  const at = join(__dirname, '../src');
  const bad = readdirSync(at).flatMap((name) => (readFileSync(join(at, name), 'utf8').match(/<Text [^\n]*maxFontSizeMultiplier[^\n]*lineHeight/g) ?? []).map(() => name));
  assert.deepEqual(bad, []);
});

test('a line that is no longer dashed is a new drawing: an iPhone keeps the dashes of the old one', async () => {
  const show = (dashed) => render(h(WorkflowCanvas, { graph: { ...GRAPH, edges: [line('a', 'b', { dashed })] }, renderCurve: renderWorkflowCurve }));
  await show(true);
  const before = page.querySelector('[data-path]');
  await show(false);
  assert.notEqual(page.querySelector('[data-path]'), before);
});

test('a step can run another workflow, and gives what that one found', async () => {
  const runner = require('./web.cjs')('runner');
  const { createWorkflowRuns } = require('..');
  const inner = { nodes: [card('x', 0, 0, { type: 'start' }), card('y', 0, 100, { type: 'count' })], edges: [line('x', 'y')] };
  const steps = {
    start: () => ({}),
    count: ({ value }) => ({ values: { words: String(value('text')).split(' ').length } }),
    // As in the README.
    workflow: async ({ config, values, signal }) => {
      const { outcome, values: found, error } = await runner.runWorkflow(inner, { steps, stepTypes: types, values: { ...values, text: config.text }, signal });
      if (outcome !== 'succeeded') throw new Error(error?.message ?? 'It did not end');
      return { values: { 'count.words': found.words }, summary: `${found.words} words` };
    },
  };
  const types = [{ type: 'start', label: 'Start', kind: 'trigger' }, { type: 'count', label: 'Count' }, { type: 'workflow', label: 'Other workflow' }];
  const runs = createWorkflowRuns({ runner, stepTypes: types, steps });
  runs.start({ nodes: [card('a', 0, 0, { type: 'start' }), card('b', 0, 100, { type: 'workflow', config: { text: 'one two three' } })], edges: [line('a', 'b')] });
  for (let turn = 0; turn < 200 && runs.get().runs[0].outcome === 'running'; turn += 1) await new Promise((done) => setTimeout(done, 5));
  const [{ outcome, run }] = runs.get().runs;
  assert.deepEqual([outcome, run.steps.b.summary], ['succeeded', '3 words']);
});
