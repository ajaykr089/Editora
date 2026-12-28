// What can be done with a workflow, next to the web builder that is meant to do the same.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { dirname, join } = require('node:path');
const { test } = require('node:test');
const ts = require('typescript');
const model = require('../dist/cjs/model.js');
const geometry = require('../dist/cjs/geometry.js');
const { Store } = require('../dist/cjs/store.js');

const web = require('./web.cjs');
let seed = 11;
const random = (most) => (seed = (seed * 48271) % 2147483647) % most;
const step = (id, x, y, more) => ({ id, type: 'step', x, y, ...more });
const line = (from, to, more) => ({ id: `${from}-${to}`, from, to, ...more });
const { editorialStepTypes, httpRequestStepType } = web('presets');
const stepTypes = [...editorialStepTypes, httpRequestStepType];
const rules = model.rulesOf({ stepTypes });
const START = Object.freeze({ nodes: [step('a', 100, 40, { type: 'document-submitted' }), step('b', 100, 152, { type: 'ai-review', later: 'kept' }), step('c', 100, 264, { type: 'send-email' })], edges: [line('a', 'b'), line('b', 'c')], notes: [], theme: 'kept' });
const places = ({ nodes }) => nodes.map(({ type, x, y }) => [type, x, y]);
/** Lines by where their steps are, for new ones have other ids. */
const lines = ({ nodes, edges }) => edges.map(({ from, to, label = '', tone = '', dashed = false }) => JSON.stringify([...[from, to].map((id) => nodes.findIndex((node) => node.id === id)), label, tone, dashed])).sort();

test('lines, their texts and a tidy layout are as on the web', () => {
  const there = web('geometry');
  for (let turn = 0; turn < 3000; turn += 1) {
    const [s, t] = [0, 1].map(() => ({ x: random(900) - 450, y: random(900) - 450, width: 60 + random(240), height: 40 + random(120) }));
    assert.deepEqual(geometry.routeErrorEdge(s, t), there.routeErrorEdge(s, t));
    for (const route of [geometry.routeEdge(s, t), geometry.routeErrorEdge(s, t)]) for (const level of [true, false]) assert.deepEqual(geometry.labelPlacement(route, level), there.labelPlacement(route, level));
  }
  for (let turn = 0; turn < 400; turn += 1) {
    const items = Array.from({ length: 1 + random(14) }, (_, at) => ({ id: `s${at}`, width: 100 + random(200), height: 40 + random(80) }));
    const edges = Array.from({ length: random(24) }, () => ({ from: `s${random(items.length)}`, to: `s${random(items.length + 1)}` }));
    assert.deepEqual(Object.fromEntries(geometry.tidyLayout(items, edges, { x: 10, y: 20 })), there.tidyLayout(items, edges, { originX: 10, originY: 20 }));
  }
});

test('a chain of 20,000 steps can be tidied', () => {
  const nodes = Array.from({ length: 20_000 }, (_, at) => step(`s${at}`, 0, 0));
  const graph = model.tidy({ nodes, edges: nodes.slice(1).map(({ id }, at) => line(`s${at}`, id)) }, rules);
  assert.equal(graph.nodes[19_999].y, 19_999 * 112);
  assert.equal(model.tidy(graph, rules), graph, 'nothing to do');
});

test('dashes fill a strip, and are never many', () => {
  for (const [width, height] of [[100, 2], [2, 9000], [2, 2]]) {
    const all = geometry.dashes({ x: 5, y: 7, width, height });
    assert.ok(all.length >= 1 && all.length <= 41, String(all.length));
    all.forEach((one) => assert.ok(geometry.holds({ x: 5, y: 7, width: width + 1e-6, height: height + 1e-6 }, one)));
  }
});

test('a line ends inside the tip of its arrow', () => {
  for (const [to, last] of [[{ x: 0, y: 50 }, { x: 0, y: 45 }], [{ x: -50, y: 0 }, { x: -45, y: 0 }], [{ x: 3, y: 0 }, { x: 1.5, y: 0 }], [{ x: 0, y: 0 }, { x: 0, y: 0 }]]) {
    const route = [{ x: 0, y: -40 }, { x: 0, y: 0 }, to];
    assert.deepEqual(geometry.untilTip(route), [...route.slice(0, 2), last]);
  }
  // The arrow is 8 long and 10 wide: where the line stops, it must not be wider than that.
  const [end] = geometry.strips(geometry.untilTip([{ x: 0, y: 0 }, { x: 0, y: 50 }]), 3);
  const left = 50 - (end.y + end.height);
  assert.ok(left > 0 && left < 8 && (left / 8) * 10 >= end.width, String(left));
});

test('the same steps in both builders give the same workflow and the same problems', () => {
  const { JSDOM } = require('jsdom');
  const { window } = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true });
  const before = {};
  for (const name of ['window', 'document', 'HTMLElement', 'ShadowRoot', 'Node', 'Element', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'CSSStyleSheet', 'ResizeObserver', 'matchMedia']) {
    before[name] = Object.getOwnPropertyDescriptor(globalThis, name);
    const value = name === 'window' ? window : window[name] ?? (name === 'ResizeObserver' ? class { observe() {} unobserve() {} disconnect() {} } : name === 'matchMedia' ? () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) : undefined);
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  try {
    const { WorkflowBuilder } = web('builder');
    const types = stepTypes.filter(({ hidden }) => !hidden).map(({ type }) => type);
    for (let turn = 0; turn < 25; turn += 1) {
      const host = window.document.createElement('div');
      window.document.body.append(host);
      const builder = new WorkflowBuilder(host, { value: START, stepTypes, errorHandling: true });
      const own = { ...rules, errorHandling: true };
      let graph = START;
      for (let act = 0; act < 8; act += 1) {
        const at = random(graph.nodes.length);
        const theirs = builder.getValue().nodes;
        const kind = random(6);
        if (kind < 3) {
          const type = types[random(types.length)];
          // The web gives no name to the second line of a condition that was put into a line; here it is Yes.
          if (type === 'condition') continue;
          graph = model.addStep(graph, type, { after: graph.nodes[at].id }, own).graph;
          builder.addStep(type, { after: theirs[at].id });
        } else if (kind === 3 && graph.nodes.length > 2) {
          graph = model.remove(graph, { kind: 'step', ids: [graph.nodes[at].id] }, own);
          builder.removeStep(theirs[at].id);
        } else if (kind === 4) {
          const to = random(graph.nodes.length);
          graph = model.connect(graph, graph.nodes[at].id, graph.nodes[to].id, own)?.graph ?? graph;
          builder.connect(theirs[at].id, theirs[to].id);
        } else {
          graph = model.setDisabled(graph, [graph.nodes[at].id], true);
          builder.setStepsDisabled([theirs[at].id], true);
        }
        const now = builder.getValue();
        assert.deepEqual(places(graph), places(now));
        assert.deepEqual(lines(graph), lines(now));
        assert.deepEqual(graph.nodes.map(({ config, disabled }) => [config, disabled]), now.nodes.map(({ config, disabled }) => [config, disabled]));
        const name = (issues, { nodes }) => issues.map(({ nodeId, ...issue }) => ({ ...issue, step: nodes.findIndex(({ id }) => id === nodeId) }));
        assert.deepEqual(name(model.findIssues(graph, own), graph), name(builder.getIssues(), now));
      }
      builder.destroy();
      host.remove();
    }
  } finally {
    for (const [name, value] of Object.entries(before)) value ? Object.defineProperty(globalThis, name, value) : delete globalThis[name];
  }
});

test('the types of the web package and ours fit each other', () => {
  const at = (name) => JSON.stringify(join(__dirname, name).replace(/\\/g, '/'));
  const file = join(__dirname, 'types.check.ts');
  const code = `import type * as Web from ${at('../../workflow/src/types')};
import type * as Own from ${at('../src/types')};
export const there = (graph: Own.WorkflowGraph): Web.WorkflowGraph => graph;
export const back = (graph: Web.WorkflowGraph): Own.WorkflowGraph => graph;
export const types = (list: Web.WorkflowStepType[]): Own.WorkflowStepType[] => list;
export const issues = (list: Own.WorkflowIssue[]): Web.WorkflowIssue[] => list;`;
  const options = { strict: true, noEmit: true, target: ts.ScriptTarget.ES2020, lib: ['lib.es2020.d.ts', 'lib.dom.d.ts'], types: [], skipLibCheck: true, moduleResolution: ts.ModuleResolutionKind.Node10, module: ts.ModuleKind.ESNext };
  const host = ts.createCompilerHost(options);
  const read = host.getSourceFile;
  host.getSourceFile = (name, ...rest) => (name === file ? ts.createSourceFile(name, code, ts.ScriptTarget.ES2020) : read(name, ...rest));
  const found = ts.getPreEmitDiagnostics(ts.createProgram([file], options, host)).map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, '\n'));
  assert.deepEqual(found, []);
});

test('nothing that was not changed is a new object, and nothing gets lost', () => {
  const made = model.addStep(START, 'delay', { after: 'b' }, rules);
  assert.equal(made.graph.theme, 'kept');
  assert.equal(made.graph.nodes[0], START.nodes[0]);
  assert.equal(made.graph.nodes[1].later, 'kept');
  assert.deepEqual(made.graph.nodes[3].config, { for: '15 minutes' });
  assert.equal(made.graph.nodes[2].y, 264 + 112, 'it made room');
  const moved = model.move(START, 'step', ['b', 'c'], { x: 3, y: 9 }, rules);
  assert.deepEqual(places(moved).map(([, ...at]) => at), [[100, 40], [104, 160], [104, 272]]);
  assert.equal(model.move(START, 'step', ['b'], { x: 1, y: -1 }, rules), START, 'too little for the grid');
  assert.equal(model.remove(START, { kind: 'line', ids: ['a-b'] }, rules).nodes, START.nodes);
});

test('several steps keep their distances when they move, on or off the grid', () => {
  const graph = { nodes: [step('a', 1, 1), step('b', 6, 7)], edges: [] };
  const [a, b] = model.move(graph, 'step', ['b', 'a'], { x: 20, y: 20 }, rules).nodes;
  assert.deepEqual([b.x - a.x, b.y - a.y], [5, 6]);
  assert.equal(a.x % 4, 0);
});

test('a condition names its first two lines, and one put into a line names that', () => {
  const branch = model.addStep(START, 'condition', { line: 'b-c' }, rules);
  assert.equal(branch.graph.edges.find(({ from }) => from === branch.id).label, 'Yes');
  const { graph, id } = model.addStep(branch.graph, 'delay', { after: branch.id }, rules);
  const second = graph.edges.find(({ to }) => to === id);
  assert.deepEqual([second.from, second.label], [branch.id, 'No']);
  const [yes, no] = [graph.edges.find(({ label }) => label === 'Yes').to, id].map((one) => model.rectOf(graph.nodes.find((node) => node.id === one), rules));
  assert.ok(!geometry.overlap(yes, no), 'beside each other');
});

test('a line that is let go of on empty canvas gets a step under the finger, an error line too', () => {
  const { graph, id } = model.addStep(START, 'delay', { from: 'c', at: { x: 500, y: 600 }, isError: true }, rules);
  const node = graph.nodes.find((one) => one.id === id);
  assert.deepEqual([node.x + 112, node.y], [500, 600]);
  assert.deepEqual(graph.edges[2], { id: graph.edges[2].id, from: 'c', to: id, onError: true, tone: 'danger', label: 'On error' });
});

test('what the app does not allow is not added in another way', () => {
  const strict = { ...rules, canConnect: (from) => from.id !== 'b' };
  assert.equal(model.connect(START, 'b', 'a', strict), null);
  assert.equal(model.addStep(START, 'delay', { line: 'b-c' }, strict), null);
  assert.equal(model.addStep(START, 'delay', { from: 'b', at: { x: 0, y: 0 } }, strict), null);
  assert.equal(model.addStep(START, 'delay', { after: 'x' }, rules), null);
  assert.equal(model.addStep(START, 'delay', { line: 'x' }, rules), null);
});

test('copied steps can be pasted here, there and in the web builder', () => {
  const text = model.copy(START, ['b', 'c']);
  assert.ok('editora-workflow' in JSON.parse(text));
  const { graph, ids } = model.paste(START, text, { by: 24 }, rules);
  assert.equal(graph.nodes.length, 5);
  assert.deepEqual([graph.nodes[3].x, graph.nodes[3].later, graph.nodes[3].id], [124, 'kept', ids[0]]);
  assert.deepEqual([graph.edges[2].from, graph.edges[2].to], ids);
  const there = model.paste({ nodes: [], edges: [] }, text, { at: { x: 0, y: 0 } }, rules).graph;
  assert.deepEqual([there.nodes[0].x, there.nodes[0].y], [-112, -88]);
  for (const bad of ['', 'x', '{}', 'null', '[]', '{"editora-workflow":1}', '{"editora-workflow":1,"nodes":[5]}', undefined]) assert.equal(model.paste(START, bad, { by: 1 }, rules), null);
  assert.equal(model.paste(START, JSON.stringify({ 'editora-workflow': 1, nodes: [step('z', 0, 0, { type: 'unknown' })], edges: [] }), { by: 1 }, rules), null, 'a step this app does not know');
  assert.equal(model.copy(START, []), null);
});

test('a broken workflow is made whole, and a whole one keeps all it has', () => {
  const read = model.readWorkflow({ nodes: [step('a', '1', null), step('a', 5, 5), null, { x: 3 }], edges: [line('a', 'gone'), line('a', 'a'), null], notes: [{ x: 'no' }], theme: 'kept' });
  assert.equal(new Set(read.nodes.map(({ id }) => id)).size, 3);
  assert.deepEqual([read.nodes[0].x, read.nodes[0].y, read.edges, read.notes[0].text, read.theme], [0, 0, [], '', 'kept']);
  assert.deepEqual(model.readWorkflow(START), START);
  for (const bad of [null, undefined, 5, 'x', [], { nodes: 'x', edges: 7 }]) assert.deepEqual([model.readWorkflow(bad).nodes, model.readWorkflow(bad).edges], [[], []]);
});

test('checks go on when the code of an app fails', () => {
  const { error } = console;
  let told = 0;
  console.error = () => (told += 1);
  try {
    const bad = model.rulesOf({ stepTypes: [{ type: 'step', label: 'S', fields: [{ kind: 'text', key: 'k', label: 'K', validate: () => { throw new Error('x'); } }], validate: () => ({ key: 'k', message: 'found' }) }] });
    assert.deepEqual(model.findIssues({ nodes: [step('a', 0, 0)], edges: [] }, bad), [{ nodeId: 'a', key: 'k', message: 'found' }]);
    assert.equal(told, 1);
  } finally {
    console.error = error;
  }
});

test('undo and redo go through all of it, and forget what an app refused', () => {
  let now = 0;
  const store = new Store(START, () => now);
  const add = () => store.change(model.addStep(store.graph, 'delay', { after: 'c' }, rules).graph, { kind: 'add', ids: [] });
  add();
  const one = store.graph;
  store.accept(one);
  add();
  store.accept(JSON.parse(JSON.stringify(store.graph)));
  assert.equal(store.past.length, 2, 'a copy of the same is no other workflow');
  store.undo();
  store.accept(store.graph);
  assert.equal(store.graph, one);
  store.undo();
  assert.equal(store.graph, START);
  assert.equal(store.undo(), false);
  store.redo();
  assert.equal(store.graph, one);
  store.accept(store.graph);
  // The app says no.
  add();
  store.undo();
  store.accept(one);
  add();
  store.accept(one);
  assert.deepEqual([store.graph, store.past.length], [one, 1]);
  // Another workflow is opened.
  store.accept({ nodes: [], edges: [] });
  assert.deepEqual([store.past.length, store.future.length], [0, 0]);
});

test('typing is one thing to undo, and what is gone is not selected', () => {
  let now = 0;
  const store = new Store(START, () => now);
  const name = (label) => store.change({ ...store.graph, nodes: store.graph.nodes.map((node) => (node.id === 'b' ? { ...node, label } : node)) }, { kind: 'update', ids: ['b'] });
  for (const text of ['N', 'Ne', 'New']) { now += 200; name(text); }
  now += 2000;
  name('Newer');
  store.undo();
  assert.equal(store.graph.nodes[1].label, 'New');
  store.undo();
  assert.equal(store.graph, START);
  store.select({ kind: 'step', ids: ['a', 'b', 'x'] });
  assert.deepEqual(store.selection, { kind: 'step', ids: ['a', 'b'] });
  store.change(model.remove(store.graph, { kind: 'step', ids: ['a', 'b'] }, rules), { kind: 'remove', ids: ['a', 'b'] });
  assert.equal(store.selection, null);
});

test('values are known as they were when each step was looked at by itself, in loops too', () => {
  const types = ['x', 'y', null].map((name, at) => ({ type: `t${at}`, label: `T${at}`, fields: [{ kind: 'text', key: 'v', label: 'V' }], outputs: name ? [{ name, type: 'text' }] : [] }));
  const own = model.rulesOf({ stepTypes: types });
  const { valuesFor } = require('../dist/cjs/fields.js');
  let bad = 0;
  for (let turn = 0; turn < 300; turn += 1) {
    const nodes = Array.from({ length: 7 }, (_, at) => ({ id: `${at}`, type: `t${random(3)}`, x: 0, y: 0, config: { v: `{{ ${['x', 'y', 'my.own', 'z'][random(4)]} }}` } }));
    const edges = Array.from({ length: 3 + random(9) }, (_, at) => ({ id: `e${at}`, from: `${random(7)}`, to: `${random(7)}` }));
    const values = random(2) ? [{ name: 'my.*' }] : [];
    const found = model.findIssues({ nodes, edges }, own, { expressions: true, values }).filter(({ key }) => key === 'v').map(({ nodeId }) => nodeId);
    const meant = nodes.filter(({ id, config }) => !valuesFor({ nodes, edges }, id, own, values).some(({ name }) => config.v === `{{ ${name} }}` || (name.endsWith('.') && config.v.startsWith(`{{ ${name}`)))).map(({ id }) => id);
    assert.deepEqual(found, meant);
    bad += found.length;
  }
  assert.ok(bad > 300);
});
test('a workflow of 2,000 steps can be checked with each letter', () => {
  const types = [{ type: 't', label: 'T', fields: [{ kind: 'text', key: 'v', label: 'V' }] }, { type: 'first', label: 'F', outputs: [{ name: 'x', type: 'text' }] }];
  const nodes = Array.from({ length: 2000 }, (_, at) => ({ id: `${at}`, type: at ? 't' : 'first', x: 0, y: 0, config: { v: '{{ x }}' } }));
  const edges = nodes.slice(1).map((_, at) => ({ id: `e${at}`, from: `${at}`, to: `${at + 1}` }));
  const start = performance.now();
  for (let turn = 0; turn < 5; turn += 1) assert.deepEqual(model.findIssues({ nodes, edges }, model.rulesOf({ stepTypes: types }), { expressions: true }), []);
  // It was 500 ms each when every step looked back to the first one.
  assert.ok((performance.now() - start) / 5 < 100);
});
