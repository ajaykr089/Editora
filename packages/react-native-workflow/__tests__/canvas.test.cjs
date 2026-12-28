// Uses the canvas as fingers and screen readers would.
const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
const { act, createRoot, finger, focused, get, h, now, React, reactNative, said, settle, views, window } = require('./native.cjs');
const { WorkflowCanvas } = require('..');

const page = window.document.getElementById('root');
let root;
let graph;
let changes;
let selected;
const canvas = React.createRef();
const START = { nodes: [{ id: 'a', type: 'step', label: 'Start', x: 20, y: 40 }, { id: 'b', type: 'step', label: 'Check', description: 'Spelling', x: 20, y: 240 }, { id: 'c', type: 'step', label: 'Send', x: 20, y: 440 }], edges: [{ id: 'a-b', from: 'a', to: 'b' }] };
function App(props) {
  const [now, setGraph] = React.useState(START);
  const [id, setId] = React.useState(null);
  graph = now;
  selected = id;
  return h(WorkflowCanvas, { ref: canvas, graph: now, selection: id, onSelect: setId, onChange: (next, change) => { changes.push(change); setGraph(next); }, ...props });
}
const show = async (props) => {
  changes = [];
  root ??= createRoot(page);
  await act(async () => root.render(h(App, props)));
  await settle();
};
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  said.length = 0;
});
const step = (name) => Array.from(page.querySelectorAll('[aria-label]')).find((node) => node.getAttribute('aria-label').startsWith(name));
const place = (name) => step(name).look.transform.map((one) => Object.values(one)[0]);
const touch = finger(() => canvas.current.getViewport());
const act_on = (name, actionName) => act(async () => step(name).reader.onAccessibilityAction({ nativeEvent: { actionName } }));

test('a held step and its line are drawn in the same update, and nothing else is', async () => {
  let rendered = 0;
  const renderNode = ({ node }) => { rendered += 1; return h('i', null, node.label); };
  await show({ renderNode });
  await touch('Start', 100, 270);
  await settle(260);
  assert.deepEqual(selected, { kind: 'step', ids: ['b'] });
  views.length = 0;
  rendered = 0;
  await touch('Move', 140, 300);
  assert.deepEqual(place('Check'), [60, 270]);
  // The step with its port, and the group of the line, its three strips and its arrow.
  assert.equal(views.length, 7, JSON.stringify(views.map(([name]) => name)));
  assert.equal(rendered, 0, 'what is in the step is not drawn again');
  await touch('End', 140, 300);
  assert.deepEqual(changes, [{ kind: 'move', ids: ['b'] }]);
  assert.deepEqual([graph.nodes[1].x, graph.nodes[1].y], [60, 272]);
  assert.deepEqual(place('Check'), [60, 272]);
});

test('no line looks out from under its arrow', async () => {
  views.length = 0;
  await show();
  const top = (look, height) => look.transform[1].translateY + (look.height - height) / 2 + height;
  const ends = views.map(([, look]) => look).filter((look) => look.transform?.[3]?.scaleY).map((look) => top(look, look.height * look.transform[3].scaleY));
  const { y } = graph.nodes.find(({ id }) => id === 'b');
  assert.ok(ends.length && Math.max(...ends) < y - 1 && Math.max(...ends) > y - 8, `${ends} and a step at ${y}`);
});

test('a step that is held goes back when something else takes the finger', async () => {
  await show();
  await touch('Start', 100, 270);
  await settle(260);
  await touch('Move', 160, 330);
  assert.deepEqual(place('Check'), [80, 300]);
  await touch('Terminate', 160, 330);
  assert.deepEqual(place('Check'), [20, 240]);
  assert.deepEqual(changes, []);
});

test('panning draws nothing', async () => {
  await show();
  views.length = 0;
  await touch('Start', 300, 650);
  await touch('Move', 300, 630);
  await touch('Move', 300, 600);
  assert.equal(views.length, 0);
  assert.ok(canvas.current.getViewport().y !== 0);
  await touch('Terminate', 0, 0);
});

test('a line is drawn from one step to another', async () => {
  await show();
  await touch('Start', 132, 304);
  await touch('Move', 140, 350);
  await touch('Move', 140, 470);
  await touch('End', 140, 470);
  assert.deepEqual([graph.edges[1].from, graph.edges[1].to], ['b', 'c']);
  assert.ok(step('Check, Spelling, leads to Send'));
});

test('an app that takes nothing over', async () => {
  await show({ onChange: (_next, change) => changes.push(change) });
  await touch('Start', 100, 270);
  await settle(260);
  await touch('Move', 160, 360);
  assert.deepEqual(place('Check'), [80, 330]);
  await touch('End', 160, 360);
  assert.equal(changes.length, 1);
  assert.deepEqual(place('Check'), [20, 240]);
});

test('a screen reader moves and connects steps', async () => {
  await show();
  assert.equal(step('Start').getAttribute('aria-label'), 'Start, leads to Check');
  await act_on('Check', 'activate');
  assert.deepEqual(selected, { kind: 'step', ids: ['b'] });
  assert.equal(step('Check').getAttribute('aria-selected'), 'true');
  await act_on('Check', 'moveRight');
  assert.deepEqual(graph.nodes[1].x, 60);
  await act_on('Check', 'connect');
  assert.deepEqual(step('Send').reader.accessibilityActions[1], { name: 'connectHere', label: 'Connect to this step' });
  await act_on('Send', 'activate');
  assert.deepEqual([graph.edges[1].from, graph.edges[1].to], ['b', 'c']);
  await act_on('Start', 'connect');
  await act_on('Check', 'connectHere');
  assert.deepEqual(said, ['Connecting from Check. Choose the step to connect to.', 'Connected', 'Connecting from Start. Choose the step to connect to.', 'These steps cannot be connected']);
});

test('a screen reader on Android finds the steps: nothing around them is without a size', async () => {
  await show();
  for (let node = step('Check').parentElement; node !== page; node = node.parentElement) {
    if (!node.look || node.look.flex) continue;
    assert.ok(node.look.width > 10_000 && node.look.height > 10_000, JSON.stringify(node.look));
  }
});

test('a new line can be seen on an iPhone: nothing has an empty frame at the corner', async () => {
  // iOS uses views again, and does not move one back whose new frame is 0, 0, 0 x 0: it stays where the last one was.
  await show();
  views.length = 0;
  await touch('Start', 132, 304);
  await touch('Move', 140, 470);
  await touch('End', 140, 470);
  await settle();
  assert.equal(graph.edges.length, 2);
  const empty = views.map(([, look]) => look).filter(({ position, left, top, width, height, flex }) => position === 'absolute' && !left && !top && !width && !height && !flex);
  assert.deepEqual(empty, []);
});
test('without onChange there are no ports and no actions that change something', async () => {
  await show({ onChange: undefined });
  assert.deepEqual(step('Check').reader.accessibilityActions, [{ name: 'activate' }, { name: 'back:a', label: 'Go back to Start' }]);
  await touch('Start', 132, 304);
  await touch('Move', 140, 350);
  await touch('End', 140, 470);
  assert.equal(graph, START);
});

test('from right to left only the text is turned', async () => {
  reactNative.I18nManager.isRTL = true;
  await show();
  assert.deepEqual(place('Start'), [20, 40]);
  const looks = views.map(([, look]) => look.direction).filter(Boolean);
  assert.ok(looks.includes('ltr') && looks.includes('rtl'));
  reactNative.I18nManager.isRTL = false;
});

test('fit, zoom and centre', async () => {
  await show();
  await act(async () => canvas.current.zoomTo(2));
  await settle();
  assert.equal(canvas.current.getViewport().zoom, 2);
  await act(async () => canvas.current.centerOn('c', 1));
  await settle();
  assert.deepEqual(canvas.current.getViewport(), { zoom: 1, x: 200 - 132, y: 400 - 472 });
  await act(async () => canvas.current.fit());
  await settle();
  assert.equal(canvas.current.getViewport().zoom, 1);
  await act(async () => canvas.current.zoomTo(50));
  await act(async () => root.unmount());
  root = undefined;
  await settle();
});

test('a screen reader goes along the lines, removes them and steps', async () => {
  await show();
  await act_on('Start', 'to:b');
  await settle(450);
  assert.deepEqual(focused.pop(), ['Check, Spelling', 'focus']);
  const names = step('Check').reader.accessibilityActions.map(({ label }) => label).filter(Boolean);
  assert.deepEqual(names, ['Go back to Start', 'Connect from here', 'Move up', 'Move down', 'Move left', 'Move right', 'Delete']);
  await act_on('Start', 'cut:a-b');
  assert.deepEqual([graph.edges, changes[0]], [[], { kind: 'disconnect', ids: ['a-b'] }]);
  await act_on('Send', 'delete');
  assert.deepEqual([graph.nodes.length, step('Send')], [2, undefined]);
});

const TYPES = [{ type: 'step', label: 'Step' }, { type: 'if', label: 'If', kind: 'condition' }];
const RICH = {
  nodes: [{ id: 'a', type: 'if', x: 20, y: 40, onError: { then: 'branch' } }, { id: 'b', type: 'step', label: 'Mail', x: 20, y: 240, disabled: true }, { id: 'c', type: 'step', label: 'Fix', x: 20, y: 440 }],
  edges: [{ id: 'yes', from: 'a', to: 'b', label: 'Yes', dashed: true }, { id: 'bad', from: 'a', to: 'c', onError: true, tone: 'danger', label: 'On error' }],
  notes: [{ id: 'n', x: 300, y: 40, text: 'Ask Kim' }, { id: 'm', x: 300, y: 300, text: '' }],
};
test('labels, notes, problems and steps that are turned off are shown and read', async () => {
  await show({ graph: RICH, stepTypes: TYPES, issues: [{ nodeId: 'c', message: 'Name is required' }] });
  assert.ok(step('If, leads to Yes: Mail, On error: Fix'));
  assert.ok(step('Mail, Turned off'));
  assert.ok(step('Fix, Name is required'));
  assert.ok(step('Note: Ask Kim') && step('Empty note'));
  for (const text of ['Yes', 'On error', 'Ask Kim', '!']) assert.ok([...page.querySelectorAll('b')].some((node) => node.textContent === text), text);
  await act_on('Note: Ask Kim', 'activate');
  assert.deepEqual(selected, { kind: 'note', ids: ['n'] });
});

test('nothing on an iPhone is drawn with an empty frame at the corner, whatever it is', async () => {
  views.length = 0;
  await show({ graph: RICH, stepTypes: TYPES, minimap: true, onAddToLine() {}, selection: { kind: 'line', ids: ['yes'] } });
  assert.ok(page.querySelector('[data-testid="workflow-plus"]'));
  const empty = views.map(([, look]) => look).filter(({ position, left, top, right, bottom, width, height }) => position === 'absolute' && !left && !top && right === undefined && bottom === undefined && !width && !height);
  assert.deepEqual(empty, []);
});

test('the picture in the corner frames what is on the screen, and leads there', async () => {
  await show({ minimap: true });
  const map = page.querySelector('[data-testid="workflow-minimap"]');
  assert.equal(map.reader.importantForAccessibility, 'no-hide-descendants');
  const frame = map.lastChild.lastChild;
  /** The middle of the frame, in the picture. */
  const middle = () => {
    const [{ translateX }, { translateY }, { scale }] = frame.look.transform;
    assert.equal(get(scale), 1 / canvas.current.getViewport().zoom);
    return [get(translateX) + frame.look.width / 2, get(translateY) + frame.look.height / 2];
  };
  const at = (x, y) => ({ nativeEvent: { locationX: x, locationY: y, pageX: 200 + x, pageY: 600 + y } });
  await act(async () => map.reader.onResponderGrant(at(60, 30)));
  await settle();
  const near = (a, b) => a.forEach((value, index) => assert.ok(Math.abs(value - b[index]) < 0.01, `${a} is not ${b}`));
  near(middle(), [60, 30]);
  await act(async () => map.reader.onResponderMove(at(62, 31)));
  near(middle(), [60, 30]);
  await act(async () => map.reader.onResponderMove(at(50, 60)));
  near(middle(), [50, 60]);
});

test('the words on a line are not crossed out by its neighbour', async () => {
  const nodes = [{ id: 'a', type: 'if', x: 0, y: 0 }, { id: 'b', type: 'step', x: 0, y: 112 }, { id: 'c', type: 'step', x: 312, y: 112 }];
  await show({ graph: { nodes, edges: [{ id: 'yes', from: 'a', to: 'b', label: 'Yes' }, { id: 'no', from: 'a', to: 'c', label: 'No' }] }, stepTypes: TYPES });
  const top = (id) => page.querySelector(`[data-testid="workflow-label-${id}"]`).look.transform[1].translateY;
  const turn = 88; // Halfway between the steps, where the other line turns.
  assert.ok(top('yes') > turn && top('yes') + 16 <= 112, `${top('yes')}`);
  assert.ok(top('no') + 16 < turn);
});

test('a page around it stays still on an iPhone, and a finger is where it is on the canvas', async () => {
  reactNative.Platform.OS = 'ios';
  await show({ minimap: true });
  const [guard, own] = page.querySelectorAll('[data-testid="workflow-guard"]');
  assert.ok(own, 'the picture in the corner has one too');
  assert.deepEqual([guard.look.width, guard.look.height, guard.reader.scrollsToTop, guard.reader.accessibilityElementsHidden], [400, 800, false, true]);
  assert.equal(guard.nextSibling.reader.pointerEvents, 'none', 'what is over it lets touches through');
  const { reader } = guard.firstChild;
  assert.ok(reader.onStartShouldSetResponder() && !guard.parentElement.reader.onStartShouldSetResponder, 'what has the finger is in the scroller');
  // The scroller asks for the finger itself while it comes to rest. What is in it is not asked then, and is only told about touches.
  // A finger on the first step, 100, 60 on the canvas, whose corner is at 10, 100: also while the scroller is not back in its place.
  for (const [at, moved] of [[1, null], [2, { x: 430, y: 700 }]]) {
    if (moved) await act(async () => guard.reader.onScroll({ nativeEvent: { contentOffset: moved } }));
    const { x, y, zoom } = canvas.current.getViewport();
    const place = { x: 100 * zoom + x, y: 60 * zoom + y };
    const from = moved ?? { x: 400, y: 800 };
    const one = { identifier: 1, target: 7, pageX: place.x + 10, pageY: place.y + 100, locationX: place.x + from.x, locationY: place.y + from.y };
    const event = (touches) => ({ nativeEvent: { ...one, touches, changedTouches: [one], timestamp: 9000 * at } });
    await act(async () => { reader.onTouchStart(event([one])); reader.onTouchEnd(event([])); });
    assert.deepEqual(selected, { kind: 'step', ids: ['a'] });
    if (at === 1) await act(async () => step('Check').reader.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  }
  // Two fingers, one after the other, and then something else takes them.
  const before = canvas.current.getViewport();
  const finger = (identifier, x) => ({ identifier, target: 7, pageX: x + 10, pageY: 500, locationX: x + 400, locationY: 1200 });
  const tell = (name, touches, changedTouches, timestamp) => act(async () => reader[name]({ nativeEvent: { ...changedTouches[0], touches, changedTouches, timestamp } }));
  await tell('onTouchStart', [finger(1, 150)], [finger(1, 150)], 50000);
  await tell('onTouchStart', [finger(1, 150), finger(2, 250)], [finger(2, 250)], 50010);
  await tell('onTouchMove', [finger(1, 100), finger(2, 300)], [finger(1, 100), finger(2, 300)], 50020);
  assert.ok(Math.abs(canvas.current.getViewport().zoom / before.zoom - 2) < 0.01);
  await tell('onTouchEnd', [finger(1, 100)], [finger(2, 300)], 50030);
  await tell('onTouchCancel', [], [finger(1, 100)], 50040);
  reactNative.Platform.OS = 'android';
});

test('a page around it stays still on Android, however quick the finger is', async () => {
  await show({ minimap: true });
  const all = [...page.querySelectorAll('[data-testid="workflow-guard"]')];
  assert.equal(all.length, 2);
  for (const guard of all) {
    assert.deepEqual([guard.reader.nestedScrollEnabled, guard.reader.importantForAccessibility], [true, 'no-hide-descendants']);
    // Then the scroller itself has the finger, and tells the one around it.
    assert.equal(guard.reader.contentContainerStyle.pointerEvents, 'none');
    assert.ok(!guard.firstChild && guard.parentElement.reader.onResponderGrant, 'what has the finger is around the scroller');
    let to;
    guard.scrollTo = (place) => (to = place);
    await act(async () => guard.reader.onTouchEnd());
    assert.deepEqual(to, { x: 0, y: guard.look.height, animated: false }, 'back in the middle for the next finger');
  }
});

test('a page around it is told to leave the finger to the canvas, and to the minimap', async () => {
  await show({ minimap: true });
  const at = { identifier: 1, target: 7, pageX: 60, pageY: 160, locationX: 50, locationY: 60 };
  const nativeEvent = { ...at, touches: [at], changedTouches: [at], timestamp: 1 };
  const map = page.querySelector('[data-testid="workflow-minimap"]').reader;
  // Without that answer, Android lets a scroller take it.
  await act(async () => assert.deepEqual([now.surface, map].map((one) => one.onResponderGrant({ nativeEvent })), [true, true]));
});
