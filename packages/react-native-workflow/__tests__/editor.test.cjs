// Uses the hook, the list of steps and the ready-made editor as people would.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { afterEach, test } = require('node:test');
const { act, createRoot, finger, h, React, reactNative, said, setTextSize, settle, text, window } = require('./native.cjs');
const { useWorkflow, WorkflowCanvas, WorkflowEditor, WorkflowPalette } = require('..');

const page = window.document.getElementById('root');
let root;
const render = async (element) => {
  root ??= createRoot(page);
  await act(async () => root.render(element));
  await settle();
};
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  said.length = 0;
});
const TYPES = [
  { type: 'start', label: 'Form sent', kind: 'trigger', group: 'Triggers' },
  { type: 'mail', label: 'Send mail', description: 'To one person', group: 'Actions', icon: 'mail', tone: 'blue' },
  { type: 'cafe', label: 'Café', group: 'Actions' },
  { type: 'if', label: 'If', kind: 'condition', group: 'Logic' },
  { type: 'old', label: 'Old one', hidden: true },
  { type: 'wait', label: 'Wait', group: 'Logic' },
  { type: 'ask', label: 'Ask', group: 'Logic' },
  { type: 'log', label: 'Log' },
];
const GRAPH = { nodes: [{ id: 'a', type: 'start', x: 40, y: 40 }, { id: 'b', type: 'mail', x: 40, y: 240 }], edges: [{ id: 'l', from: 'a', to: 'b' }] };

const buttons = () => [...page.querySelectorAll('button')];
const named = (name) => buttons().find((node) => (node.getAttribute('aria-label') ?? node.textContent) === name);
const press = async (name) => {
  assert.ok(named(name), `${name} is not in ${buttons().map((node) => node.textContent)}`);
  await act(async () => named(name).click());
  await settle();
};
const step = (name) => [...page.querySelectorAll('[aria-label]')].find((node) => node.look && node.getAttribute('aria-label').startsWith(name));
const type = (label, text) => act(async () => {
  const input = page.querySelector(`input[aria-label="${label}"]`);
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, text);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
});

const editor = React.createRef();
let changes = [];
const showEditor = async (props) => {
  changes = [];
  await render(h(WorkflowEditor, { ref: editor, defaultValue: GRAPH, stepTypes: TYPES, onChange: (graph, change) => changes.push([change.kind, graph]), ...props }));
};
const touch = finger(() => editor.current.canvas.current.getViewport());
const tapAt = async (x, y) => { await touch('Start', x, y); await touch('End', x, y); await settle(); };

test('a step is added after the selected one, and can be undone', async () => {
  const opened = [];
  await showEditor({ onOpenStep: ({ id }) => opened.push(id) });
  await tapAt(100, 270);
  assert.deepEqual(editor.current.selection, { kind: 'step', ids: ['b'] });
  await press('Settings');
  await tapAt(100, 270);
  assert.deepEqual(opened, ['b', 'b']);
  await press('Add after');
  assert.equal(named('Form sent'), undefined, 'nothing leads to a trigger');
  assert.equal(named('Old one'), undefined);
  await press('If');
  const { graph, selection } = editor.current;
  assert.equal(graph.nodes[2].type, 'if');
  assert.deepEqual([graph.edges[1].from, graph.edges[1].to], ['b', graph.nodes[2].id]);
  assert.deepEqual(selection.ids, [graph.nodes[2].id]);
  assert.deepEqual(said, ['Added: If']);
  await press('Undo');
  assert.equal(editor.current.graph, GRAPH);
  await press('Redo');
  assert.equal(editor.current.graph, graph);
  assert.deepEqual(changes.map(([kind]) => kind), ['add', 'undo', 'redo']);
  assert.deepEqual(said.slice(1), ['Undo', 'Redo']);
});

test('a step goes into a line from its plus, and to a line that ends on empty canvas', async () => {
  await showEditor();
  await tapAt(152, 170);
  assert.deepEqual(editor.current.selection, { kind: 'line', ids: ['l'] });
  await tapAt(152, 170);
  await press('Wait');
  let { graph } = editor.current;
  const [, , wait] = graph.nodes;
  assert.deepEqual(graph.edges.map(({ from, to }) => [from, to]).sort(), [['a', wait.id], [wait.id, 'b']]);
  await act(async () => editor.current.select(null));
  const { b } = Object.fromEntries(graph.nodes.map((node) => [node.id, node]));
  await touch('Start', b.x + 112, b.y + 64);
  await touch('Move', b.x + 112, b.y + 120);
  await touch('Move', b.x + 112, b.y + 220);
  await touch('End', b.x + 112, b.y + 220);
  await settle();
  await press('Log');
  ({ graph } = editor.current);
  const log = graph.nodes[3];
  assert.ok(graph.edges.some(({ from, to }) => from === 'b' && to === log.id));
  assert.ok(Math.abs(log.y - (b.y + 220)) <= 4, 'it begins where the finger was');
});

test('several steps are chosen, copied, turned off and deleted', async () => {
  await showEditor();
  await press('Select');
  await tapAt(100, 60);
  await tapAt(100, 270);
  assert.ok(page.textContent.includes('2 steps selected'));
  await press('Turn off');
  assert.ok(editor.current.graph.nodes.every(({ disabled }) => disabled));
  await press('Turn on');
  await press('Copy');
  await press('Duplicate');
  assert.deepEqual([editor.current.graph.nodes.length, editor.current.graph.edges.length, editor.current.selection.ids.length], [4, 2, 2]);
  await press('Delete');
  assert.equal(editor.current.graph.nodes.length, 2);
  assert.deepEqual(said, ['Added: 2 steps', 'Deleted: 2 steps']);
  await press('Done');
  assert.equal(editor.current.isSelecting, false);
  await press('Paste');
  assert.equal(editor.current.graph.nodes.length, 4);
});

test('a note is written in a sheet, and closing it any way keeps the text', async () => {
  await showEditor();
  await press('Add a note');
  await type('Note', 'Ask Kim');
  await act(async () => page.querySelector('section').close());
  assert.equal(editor.current.graph.notes[0].text, 'Ask Kim');
  assert.deepEqual(changes.map(([kind]) => kind), ['add', 'update']);
  await press('Edit note');
  await press('Done');
  assert.equal(changes.length, 2, 'nothing was changed');
});

test('problems are listed, and lead to their step', async () => {
  await showEditor({ defaultValue: { ...GRAPH, edges: [] } });
  assert.deepEqual(editor.current.issues.map(({ nodeId }) => nodeId), ['b']);
  await act(async () => page.querySelector('[data-testid="workflow-problems"]').click());
  assert.ok(page.querySelector('section'));
  await act(async () => [...page.querySelectorAll('section button')].find((node) => node.textContent.startsWith('Send mail')).click());
  assert.deepEqual(editor.current.selection, { kind: 'step', ids: ['b'] });
  await showEditor({ validation: false });
  assert.equal(editor.current.issues.length, 0);
});

test('an empty workflow says so, and its first step comes to the middle', async () => {
  await showEditor({ defaultValue: undefined });
  assert.ok(page.textContent.includes('No steps yet'));
  assert.equal(named('Undo').disabled, true);
  await press('Add step');
  await press('Form sent');
  const [{ x, y }] = editor.current.graph.nodes;
  const { x: left, y: top, zoom } = editor.current.canvas.current.getViewport();
  assert.ok(x * zoom + left > 0 && x * zoom + left < 400 && y * zoom + top > 0 && y * zoom + top < 800, 'it is on the screen');
  assert.ok(!page.textContent.includes('No steps yet'));
});

test('nothing can be changed when it is read only, but looked at', async () => {
  await showEditor({ readOnly: true });
  assert.deepEqual(buttons().map((node) => node.textContent), ['Show all']);
  await act(async () => {
    const { addStep, addNote, remove, tidy, undo, updateStep, duplicate, connect, paste } = editor.current;
    addStep('mail'); addNote('x'); remove({ kind: 'step', ids: ['a'] }); tidy(); undo(); updateStep('a', { label: 'x' }); duplicate(['a']); connect('b', 'a'); paste();
  });
  assert.equal(editor.current.graph, GRAPH);
  assert.deepEqual([changes, said], [[], []]);
});

test('the list is searched without accents, and by group', async () => {
  const picked = [];
  await render(h(WorkflowPalette, { stepTypes: TYPES, onPick: (one) => picked.push(one) }));
  await type('Search steps', 'cafe');
  assert.deepEqual(buttons().map((node) => node.getAttribute('aria-label')), ['Café']);
  await press('Café');
  assert.deepEqual(picked, ['cafe']);
  await type('Search steps', 'logic  a');
  assert.deepEqual(buttons().map((node) => node.getAttribute('aria-label')), ['Wait', 'Ask']);
  await type('Search steps', 'zzz');
  assert.ok(page.textContent.includes('No steps match.'));
});

let flow;
function Kept({ onChange, start = GRAPH, ...options }) {
  const [value, setValue] = React.useState(start);
  flow = useWorkflow({ value, stepTypes: TYPES, onChange: (graph, change) => onChange(graph, change, setValue), ...options });
  return h(WorkflowCanvas, flow.canvasProps);
}
test('an app that keeps the workflow may refuse a change', async () => {
  await render(h(Kept, { onChange: () => {} }));
  await act(async () => flow.updateStep('a', { label: 'New' }));
  assert.deepEqual([flow.graph, flow.canUndo], [GRAPH, false]);
  assert.ok(step('Form sent'));
  let count = 0;
  const id = await act(async () => { const made = flow.addStep('log'); count += 1; return made; });
  assert.ok(id && count);
  assert.deepEqual([flow.graph, flow.canUndo, flow.selection], [GRAPH, false, null]);
});

test('typing is one thing to undo, and each change starts from the last, also in one go', async () => {
  await render(h(Kept, { onChange: (graph, _change, set) => set(graph) }));
  await act(async () => { flow.updateStep('a', { label: 'N' }); flow.updateStep('a', { label: 'Ne' }); flow.updateStep('b', { config: { to: 'x' } }); });
  assert.deepEqual([flow.graph.nodes[0].label, flow.graph.nodes[1].config], ['Ne', { to: 'x' }]);
  await act(async () => flow.undo());
  await act(async () => flow.undo());
  assert.deepEqual([flow.graph, flow.canUndo, flow.canRedo], [GRAPH, false, true]);
});

test('an app that sends each change through JSON keeps undo', async () => {
  await render(h(Kept, { onChange: (graph, _change, set) => set(JSON.parse(JSON.stringify(graph))) }));
  await act(async () => flow.addStep('log', { after: 'b' }));
  assert.deepEqual([flow.graph.nodes.length, flow.canUndo, flow.selection.ids.length], [3, true, 1]);
  await act(async () => flow.undo());
  assert.deepEqual(flow.graph, GRAPH);
});

test('steps can be copied from one workflow to another', async () => {
  await render(h(Kept, { onChange: (graph, _change, set) => set(graph) }));
  await act(async () => void flow.copy(['a', 'b']));
  await act(async () => root.unmount());
  root = undefined;
  await render(h(Kept, { start: { nodes: [], edges: [] }, onChange: (graph, _change, set) => set(graph) }));
  assert.equal(flow.canPaste, true);
  await act(async () => void flow.paste());
  assert.deepEqual([flow.graph.nodes.length, flow.graph.edges.length], [2, 1]);
  await act(async () => assert.equal(flow.paste('{"no":1}'), false));
});

test('two editors on one page keep to themselves', async () => {
  const both = [React.createRef(), React.createRef()];
  await render(h('div', null, both.map((ref, key) => h(WorkflowEditor, { key, ref, defaultValue: GRAPH, stepTypes: TYPES }))));
  await act(async () => both[0].current.addStep('log', { after: 'b' }));
  assert.deepEqual(both.map(({ current }) => current.graph.nodes.length), [3, 2]);
});

test('the icons are those of the web builder', async () => {
  const { renderWorkflowIcon } = require('../dist/cjs/svg.js');
  const { PATHS } = require('../dist/cjs/icons.js');
  const web = readFileSync(join(__dirname, '../../workflow/src/icons.ts'), 'utf8');
  for (const [name, inner] of Object.entries(PATHS)) assert.ok(web.includes(`  ${name}: '${inner}',`), name);
  const count = (text, part) => text.match(part).length;
  assert.equal(Object.keys(PATHS).length, count(web, /^ {2}\w+: '</gm) - count(web.split('UiIconName =')[1].split(';')[0], /'\w+'/g));
  await render(h('div', null, renderWorkflowIcon('mail', { size: 18, color: '#123456' }), renderWorkflowIcon({ svg: '<path stroke="currentColor"/>' }, { size: 18, color: '#123456' }), renderWorkflowIcon('gone', { size: 1, color: 'red' })));
  const [mail, own] = [...page.querySelectorAll('i')].map((node) => node.dataset.xml);
  assert.ok(mail.includes('stroke="#123456"') && own.includes('<path stroke="#123456"/>'));
});

test('from right to left, text starts beside its icon on the iPhone', async () => {
  reactNative.I18nManager.isRTL = true;
  reactNative.Platform.OS = 'ios';
  try {
    const align = (text) => [...page.querySelectorAll('b')].filter((node) => node.textContent === text).map((node) => node.dataset.align);
    await showEditor({ defaultValue: { ...GRAPH, nodes: [...GRAPH.nodes, { id: 'c', type: 'wait', x: 40, y: 400 }], notes: [{ id: 'n', text: 'Ask first', x: 300, y: 40, width: 200, height: 120 }] } });
    // React Native turns this around by itself: 'left' is where lines start.
    assert.deepEqual(['Send mail', 'To one person', 'Ask first'].map((text) => align(text)[0]), ['left', 'left', 'left']);
    await press('1 problem');
    assert.deepEqual([align('Problems'), align('Not connected to a trigger')], [['left'], ['left']]);
    assert.ok(align('Wait').length > 1 && align('Wait').every((side) => side === 'left'));
    await press('Close');
    await press('Add step');
    assert.deepEqual([align('Triggers'), align('Form sent').at(-1), align('To one person').at(-1)], [['left'], 'left', 'left']);
    assert.equal(page.querySelector('input').dataset.align, 'right', 'a field does not turn it around');
    await type('Search steps', 'nothing like it');
    assert.deepEqual(align('No steps match.'), ['left']);
  } finally {
    reactNative.I18nManager.isRTL = false;
    reactNative.Platform.OS = 'android';
  }
});

test('another text size while the app runs: every text is measured again, nothing else starts again', async () => {
  // An iPhone keeps the old measures of texts that stay, and cuts them off.
  let flow;
  const graph = { nodes: [{ id: 'a', type: 'start', x: 0, y: 0 }, { id: 'b', type: 'mail', x: 0, y: 200 }], edges: [{ id: 'l', from: 'a', to: 'b', label: 'Then' }], notes: [{ id: 'n', text: 'A note', x: 300, y: 0, width: 100, height: 80 }] };
  const types = TYPES.map((type) => (type.type === 'mail' ? { ...type, fields: [{ kind: 'text', key: 'to', label: 'To', required: true }, { kind: 'number', key: 'count', label: 'Count' }] } : type));
  await render(h(WorkflowEditor, { ref: (one) => void (flow = one ?? flow), defaultValue: graph, stepTypes: types }));
  const look = async () => {
    const texts = [...page.querySelectorAll('b')];
    const rest = [...page.querySelectorAll('div, button, input, section')];
    await setTextSize(text.scale + 0.5);
    const kept = texts.filter((node) => node.isConnected).map((node) => node.textContent);
    assert.deepEqual(kept, []);
    assert.deepEqual([...page.querySelectorAll('b')].map((node) => node.textContent), texts.map((node) => node.textContent));
    assert.ok(rest.every((node) => node.isConnected));
    return texts.length;
  };
  assert.ok((await look()) > 8);
  await act(async () => flow.select({ kind: 'step', ids: ['b'] }));
  await act(async () => [...page.querySelectorAll('button')].find((node) => node.textContent === 'Settings').click());
  assert.ok(page.querySelector('input'));
  await look();
  const { size } = text.on;
  await act(async () => root.unmount());
  root = undefined;
  assert.ok(size > 0);
  assert.equal(text.on.size, 0);
  text.scale = 1;
});
test('a phone on its side: no keyboard of Android covers all with a field of its own', () => {
  // The suggestions and the name of a field are not seen there.
  for (const name of ['editor', 'palette', 'settings']) {
    const source = readFileSync(join(__dirname, `../src/${name}.tsx`), 'utf8');
    const fields = source.split('<TextInput').slice(1);
    assert.ok(fields.length > 0);
    for (const field of fields) assert.match(field.slice(0, field.indexOf('/>')), /\bdisableFullscreenUI\b/);
  }
});

test('the Run button tells of the problems, and is there only when asked for', async () => {
  const given = [];
  await showEditor({ onRun: (issues) => given.push(issues), defaultValue: { nodes: [{ id: 'b', type: 'mail', x: 40, y: 40 }], edges: [] } });
  await press('Run');
  assert.deepEqual(given[0].map(({ message }) => message), editor.current.issues.map(({ message }) => message));
  assert.ok(given[0].length);
  await showEditor({ onRun: undefined });
  assert.ok(!named('Run'));
});
