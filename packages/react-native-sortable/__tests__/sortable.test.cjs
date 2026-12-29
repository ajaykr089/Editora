// Uses the built package in a browser page, with stand-ins for React Native, as a finger would.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { afterEach, test } = require('node:test');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
if (typeof navigator === 'undefined') globalThis.navigator = window.navigator; // Before Node 21.
let ticks = [];
globalThis.requestAnimationFrame = (run) => ticks.push(run);
globalThis.cancelAnimationFrame = () => (ticks = []);
const React = require('react');
const { createRoot } = require('react-dom/client');
const { createElement: h } = React;
const act = React.act ?? require('react-dom/test-utils').act;

const ROW = 50;
const said = [];
let app; // Tells of the app going away.
let jumps = []; // What was moved without React.
const rows = new Map(); // By text: the last props an item was drawn with.
const scrollers = new Map(); // By testID.
const resize = new Map(); // By text: gives an item another height.
const system = { reduce: false };
const widths = {}; // Of tags, by text.
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
/** Where a list is on the screen. The page starts at 100. */
const FRAMES = { root: [0, 100, 900, 600], list: [0, 100, 300, 400], a: [0, 150, 280, 500], b: [300, 150, 280, 500], bin: [600, 600, 100, 100], page: [0, 100, 300, 400] };
const measure = (name) => (done) => {
  const [x, y, width, height] = FRAMES[name] ?? FRAMES.root;
  done(0, 0, width, height, x, y);
};
const native = (tag, animated) => React.forwardRef(function View({ children, style, onLayout, testID, ...props }, ref) {
  const node = React.useRef(null);
  React.useImperativeHandle(ref, () => ({ measure: measure(testID) }), [testID]);
  const look = flat(style);
  React.useLayoutEffect(() => {
    const row = animated && look.opacity !== undefined;
    onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: row ? look.width ?? widths[node.current.textContent] ?? 300 : 300, height: row ? ROW : 0 } } });
    if (row) resize.set(node.current.textContent, (height) => onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 300, height } } }));
  }, []);
  // As React Native does: a value moves the view by itself, and React changes it only if it differs from what React drew last.
  const drawn = React.useRef(null);
  const where = () => look.transform.slice(0, 2).map((one) => Object.values(one)[0].now);
  React.useLayoutEffect(() => {
    if (!animated || look.opacity === undefined) return undefined;
    const now = where();
    const by = JSON.stringify(look.transform.map((one) => Object.values(one)[0].now ?? one));
    const moved = drawn.current?.by !== by;
    drawn.current = { by, at: moved ? now : drawn.current.at };
    // Not the copy of an item in a column that is held.
    if (!node.current.parentElement.closest('[data-held]')) rows.set(node.current.textContent, { ...props, look, drawn });
    const follow = () => { drawn.current.at = where(); jumps.push([node.current.textContent, ...drawn.current.at]); };
    const parts = look.transform.slice(0, 2).map((one) => Object.values(one)[0]);
    parts.forEach((part) => part.on.add(follow));
    return () => parts.forEach((part) => part.on.delete(follow));
  });
  return h(tag, { ref: node, 'data-id': testID, 'data-space': look.height, 'data-held': animated && look.opacity === undefined ? 'yes' : undefined, 'aria-label': props.accessibilityLabel, onTouchStart: props.onTouchStart, onTouchMove: props.onTouchMove, onTouchEnd: props.onTouchEnd, onTouchCancel: props.onTouchCancel }, children);
});
const ScrollView = React.forwardRef(function Scroll({ children, testID = 'list', onLayout, onContentSizeChange, onScroll, scrollEnabled, horizontal, contentHeight, contentOffset, overScrollMode }, ref) {
  const own = React.useRef({ to: [], y: 0, measure: measure(testID), scrollTo(to) { own.to.push(to); own.y = to.y ?? own.y; } }).current;
  React.useImperativeHandle(ref, () => own, []);
  // From right to left it starts at the other end.
  own.offset ??= reactNative.I18nManager.isRTL && horizontal ? 48_000 - 300 : 0;
  own.getInnerViewRef = () => ({ measure: (done) => done(0, 0, 48_000, 50, FRAMES[testID][0] - (reactNative.Platform.OS === 'ios' ? 48_000 - 300 - own.offset : own.offset), FRAMES[testID][1] - own.y) });
  Object.assign(own, { scrollEnabled, overScrollMode, scroll: (y) => { own.y = y; onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }); }, layout: () => onLayout({ nativeEvent: { layout: { width: FRAMES[testID][2], height: FRAMES[testID][3] } } }) });
  scrollers.set(horizontal ? 'board' : testID, own);
  React.useLayoutEffect(() => {
    const [, , width, height] = FRAMES[testID];
    onLayout({ nativeEvent: { layout: { width, height } } });
    onContentSizeChange(horizontal ? contentHeight ?? 1800 : width, contentHeight ?? 2000);
  }, []);
  return h('section', { 'data-id': testID }, children);
});
const PlainPage = React.createContext(null);
ScrollView.Context = PlainPage;
class ValueXY {
  constructor({ x, y } = { x: 0, y: 0 }) { this.x = { now: x, on: new Set() }; this.y = { now: y, on: new Set() }; }
  setValue({ x, y }) { this.x.now = x; this.y.now = y; [this.x, this.y].forEach(({ on }) => on.forEach((run) => run())); }
  stopAnimation() {}
}
const reactNative = {
  View: native('div', false), Text: ({ children }) => h('b', null, children), TextInput: () => h('input'), ScrollView, I18nManager: { isRTL: false }, Platform: { OS: 'android' }, PixelRatio: { get: () => 3.5 }, Easing: { out: (easing) => easing, cubic: (at) => at },
  Animated: { View: native('article', true), ValueXY, timing: (value, { toValue }) => ({ start(done) { value.setValue(toValue); if (done) setTimeout(() => act(() => done({ finished: true })), 0); } }) },
  AppState: { addEventListener: (_event, run) => { app = run; return { remove() {} }; } },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text), isReduceMotionEnabled: async () => system.reduce, addEventListener: () => ({ remove() {} }) },
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? reactNative : load.call(this, request, ...rest);
};
const { SortableBoard, SortableDropArea, SortableGroup, SortableHandle, SortableList, SortableScrollView, useIsDragging, useSortableActions } = require(join(__dirname, '..'));

const page = window.document.getElementById('root');
let root;
const settle = (time = 5) => act(() => new Promise((resolve) => setTimeout(resolve, time)));
const show = async (element) => {
  root ??= createRoot(page);
  await act(async () => root.render(element));
  await settle();
};
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  rows.clear();
  said.length = ticks.length = 0;
});
const texts = (within = page) => Array.from(within.querySelectorAll('article:not([data-held])')).filter((node) => !node.querySelector('article')).map((node) => node.textContent);
/** The columns of a board, which have items in them. */
const columnsOf = () => Array.from(page.querySelectorAll('article:not([data-held])')).filter((node) => !node.parentElement.closest('article')).map((node) => node.textContent);
/** How much room is left for items that are not drawn. */
const spaces = () => Array.from(page.querySelectorAll('[data-space]:not([data-held])'), (node) => Number(node.dataset.space)).filter(Boolean);
const held = () => page.querySelector('article[data-held]')?.textContent;
const find = (text) => Array.from(page.querySelectorAll('article:not([data-held])')).find((node) => node.textContent === text);
/** How far an item has moved aside. */
const shift = (text) => rows.get(text).drawn.current.at;
const touch = (node, type, x, y, identifier = 1) => act(async () => {
  const event = new window.Event(`touch${type}`, { bubbles: true });
  Object.assign(event, { changedTouches: [{ identifier, pageX: x, pageY: y }], touches: type === 'end' ? [] : [{}] });
  node.dispatchEvent(event);
});
/** Waits for it, however busy the computer is. */
const until = async (what) => {
  for (let turn = 0; turn < 500 && !what(); turn += 1) await settle(5);
  assert.ok(what(), `never: ${what}`);
};
function press(text, x, y) {
  const node = find(text);
  const finger = { start: () => touch(node, 'start', x, y), to: (toX, toY) => touch(node, 'move', toX, toY), let_go: async (type = 'end') => { await touch(node, type, 0, 0); await until(() => !held()); } };
  return finger;
}
async function lift(text, x, y) {
  const finger = press(text, x, y);
  await finger.start();
  await until(() => held() === text);
  return finger;
}
const KEY = { keyExtractor: (item) => item, delay: 10 };
const plain = ({ item }) => item;

function List({ start = ['a', 'b', 'c', 'd'], changes = [], ...props }) {
  const [data, setData] = React.useState(start);
  List.set = setData;
  return h(SortableList, { data, ...KEY, renderItem: plain, onChange: (next, move) => { changes.push([next.join(''), move]); setData(next); }, ...props });
}

test('a long press lifts an item, the others make room, and it lands', async () => {
  const changes = [];
  const events = [];
  await show(h(List, { changes, getLabel: (item) => item.toUpperCase(), onDragStart: (item, from) => events.push(['start', item, from.index]), onDragMove: (to) => events.push(['move', to.index]), onDragEnd: (move) => events.push(['end', move?.to.index]) }));
  const finger = await lift('a', 20, 120);
  assert.equal(held(), 'a');
  assert.equal(rows.get('a').look.opacity, 0);
  assert.equal(scrollers.get('list').scrollEnabled, false);
  // Past the middle of c. Sideways does nothing in a single list.
  await finger.to(200, 120 + 80);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(shift), [[0, 100], [0, -50], [0, -50], [0, 0]]);
  await finger.to(20, 120 + 60);
  assert.deepEqual(['b', 'c'].map(shift), [[0, -50], [0, 0]]);
  jumps = [];
  await finger.let_go();
  assert.deepEqual(texts(), ['b', 'a', 'c', 'd']);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(shift), [[0, 0], [0, 0], [0, 0], [0, 0]]);
  assert.deepEqual(jumps, [], 'a row moved by itself is a flash of the old order');
  assert.equal(held(), undefined);
  assert.equal(scrollers.get('list').scrollEnabled, true);
  assert.equal(changes[0][0], 'bacd');
  assert.deepEqual({ ...changes[0][1], from: changes[0][1].from.index, to: changes[0][1].to.index }, { item: 'a', key: 'a', from: 0, to: 1, items: [{ item: 'a', key: 'a', from: changes[0][1].from }] });
  assert.deepEqual(events, [['start', 'a', 0], ['move', 2], ['move', 1], ['end', 1]]);
  assert.deepEqual(said, ['A lifted, 1 of 4', 'A moved, 2 of 4']);
});

test('a short press, a scroll, a cancelled touch and a locked item change nothing', async () => {
  const changes = [];
  // Long enough for a slow computer.
  await show(h(List, { changes, delay: 400, canDrag: (item) => item !== 'd' }));
  const quick = press('a', 20, 120);
  await quick.start();
  await quick.let_go();
  await settle(450);
  assert.equal(held(), undefined);
  const scroll = press('a', 20, 120);
  await scroll.start();
  await scroll.to(20, 140);
  await settle(450);
  assert.equal(held(), undefined);
  await scroll.let_go();
  const locked = press('d', 20, 270);
  await locked.start();
  await settle(450);
  assert.equal(held(), undefined);
  await locked.let_go();
  const cancelled = await lift('b', 20, 170);
  await cancelled.to(20, 300);
  await cancelled.let_go('cancel');
  assert.deepEqual(texts(), ['a', 'b', 'c', 'd']);
  assert.equal(scrollers.get('list').scrollEnabled, true);
  assert.deepEqual(changes, []);
});

test('the next one is lifted before the last one has landed', async () => {
  const changes = [];
  await show(h(List, { changes }));
  const finger = await lift('a', 20, 120);
  await finger.to(20, 220);
  await touch(find('a'), 'end', 20, 220);
  const next = await lift('d', 20, 270);
  assert.equal(held(), 'd');
  await next.to(20, 100);
  await next.let_go();
  assert.deepEqual(changes.map(([order]) => order), ['bcad', 'dbca']);
});

test('a second finger does not disturb the first', async () => {
  await show(h(List, {}));
  const finger = await lift('a', 20, 120);
  await finger.to(20, 180);
  await touch(find('d'), 'start', 20, 280, 2);
  await touch(find('d'), 'move', 20, 700, 2);
  await touch(find('d'), 'end', 20, 700, 2);
  assert.equal(held(), 'a');
  await finger.let_go();
  assert.deepEqual(texts(), ['b', 'a', 'c', 'd']);
});

test('refusing: at once, later, by canDrop, and data that comes late', async () => {
  let answer;
  await show(h(List, { onChange: () => (typeof answer === 'function' ? answer() : answer) }));
  const drag = async () => { const finger = await lift('a', 20, 120); await finger.to(20, 220); await finger.let_go(); };
  answer = false;
  await drag();
  assert.deepEqual(texts(), ['a', 'b', 'c', 'd']);
  let fail;
  answer = () => new Promise((_resolve, reject) => (fail = reject));
  await drag();
  // Shown until the answer is known.
  assert.deepEqual(texts(), ['b', 'c', 'a', 'd']);
  await act(async () => fail(new Error('offline')));
  assert.deepEqual(texts(), ['a', 'b', 'c', 'd']);
  assert.match(said.at(-1), /could not be moved/);
  answer = undefined;
  await drag();
  assert.deepEqual(texts(), ['b', 'c', 'a', 'd']);
  await act(async () => List.set(['x', 'b']));
  assert.deepEqual(texts(), ['x', 'b']);

  await show(h(List, { key: 2, canDrop: ({ to }) => to.index !== 2 }));
  const finger = await lift('a', 20, 120);
  await finger.to(20, 170);
  await finger.to(20, 220);
  await finger.let_go();
  assert.deepEqual(texts(), ['b', 'a', 'c', 'd']);
});

test('the data changes while an item is held', async () => {
  const changes = [];
  await show(h(List, { changes }));
  let finger = await lift('a', 20, 120);
  await finger.to(20, 220);
  await act(async () => List.set(['new', 'a', 'b', 'c', 'd']));
  await finger.let_go();
  assert.equal(changes[0][0].length, 7);
  assert.equal(new Set(texts()).size, 5);
  finger = await lift('b', 20, 220);
  await act(async () => List.set(['a', 'c']));
  assert.equal(held(), undefined);
  await finger.to(20, 100);
  await finger.let_go();
  assert.deepEqual(texts(), ['a', 'c']);
});

test('a handle starts at once, and only there', async () => {
  const renderItem = ({ item }) => h('p', null, item, h(SortableHandle, null, '='));
  await show(h(List, { activation: 'handle', renderItem, getLabel: (item) => item }));
  const row = press('a=', 20, 120);
  await row.start();
  await settle(50);
  assert.equal(held(), undefined);
  await row.let_go();
  const handle = page.querySelector('[aria-label="Move a"]');
  await touch(handle, 'start', 20, 120);
  assert.equal(scrollers.get('list').scrollEnabled, false);
  await touch(handle, 'move', 20, 126);
  await until(() => held() === 'a=');
  await touch(handle, 'move', 20, 170);
  await touch(handle, 'end', 20, 170);
  await until(() => !held());
  assert.deepEqual(texts(), ['b=', 'a=', 'c=', 'd=']);
  // A tap on it leaves everything as it is.
  await touch(handle, 'start', 20, 120);
  await touch(handle, 'end', 20, 120);
  assert.equal(scrollers.get('list').scrollEnabled, true);
});

test('long lists draw what is near, keep what is held, and scroll at the edge', async () => {
  const start = Array.from({ length: 1000 }, (_unused, index) => `i${index}`);
  await show(h(List, { start, contentHeight: 50_000 }));
  const list = scrollers.get('list');
  assert.ok(texts().length < 40, `${texts().length} drawn`);
  await act(async () => list.scroll(20_000));
  const drawn = texts();
  assert.ok(drawn.includes('i400') && drawn.length < 50 && !drawn.includes('i0'), drawn.join());
  assert.equal(spaces().reduce((sum, space) => sum + space, 0) + drawn.length * ROW, 50_000);
  await act(async () => list.scroll(0));
  const finger = await lift('i1', 20, 170);
  await finger.to(20, 499);
  for (let now = 1; ticks.length && now < 200; now += 1) {
    const [tick] = ticks.splice(0);
    await act(async () => tick(now * 40));
    list.scroll(list.to.at(-1)?.y ?? 0);
  }
  await settle();
  assert.ok(list.to.at(-1).y > 5_000, `scrolled to ${list.to.at(-1).y}`);
  assert.ok(find('i1'), 'what is held is still there');
  const index = Math.round((list.to.at(-1).y + 499 - 170 + 50) / ROW);
  await finger.let_go();
  await act(async () => list.scroll(list.to.at(-1).y));
  const at = texts().indexOf('i1');
  assert.equal(texts()[at - 1], `i${index}`);
});

for (const OS of ['android', 'ios']) test(`from right to left on ${OS}`, async () => {
  reactNative.I18nManager.isRTL = globalThis.nativeFabricUIManager = true;
  reactNative.Platform.OS = OS;
  try {
    const changes = [];
    await show(h(List, { changes, start: Array.from({ length: 160 }, (_unused, index) => `i${index}`), horizontal: true, contentHeight: 48_000 }));
    assert.ok(texts().includes('i0') && texts().length < 30, texts().join());
    // An item is 300 wide here. To the left is further on.
    const finger = await lift('i0', 200, 120);
    await finger.to(-50, 120);
    assert.deepEqual([shift('i1'), shift('i2')], [[300, 0], [0, 0]]);
    await finger.let_go();
    assert.ok(changes[0][0].startsWith('i1i0i2'));
  } finally {
    reactNative.I18nManager.isRTL = globalThis.nativeFabricUIManager = false;
    reactNative.Platform.OS = 'android';
  }
});

test('grids', async () => {
  const changes = [];
  await show(h(List, { changes, start: ['a', 'b', 'c', 'd', 'e'], numColumns: 2, gap: 10 }));
  const finger = await lift('a', 20, 120);
  await finger.to(20 + 150, 120 + 55);
  assert.deepEqual(['b', 'c', 'd', 'e'].map(shift), [[-155, 0], [155, -60], [-155, 0], [0, 0]]);
  await finger.let_go();
  assert.equal(changes[0][0], 'bcdae');
});

test('a list becomes a grid', async () => {
  await show(h(List, {}));
  await show(h(List, { numColumns: 2, gap: 10 }));
  assert.deepEqual(texts(), ['a', 'b', 'c', 'd']);
});

test('tags of different widths wrap', async () => {
  const changes = [];
  Object.assign(widths, { a: 100, b: 150, c: 200, d: 60 });
  // a b | c d
  await show(h(List, { changes, wrap: true, gap: 10, getLabel: (item) => item }));
  assert.deepEqual(rows.get('a').accessibilityActions.map(({ label }) => label), ['Move on']);
  const finger = await lift('d', 230, 170);
  // Beside a: b goes on, and c with it.
  await finger.to(230 - 100, 170 - 55);
  assert.deepEqual(['a', 'b', 'c'].map(shift), [[0, 0], [-110, 60], [0, 60]]);
  await finger.to(230 - 210, 170 - 60);
  assert.deepEqual(['a', 'b', 'c'].map(shift), [[70, 0], [-110, 60], [0, 60]]);
  await finger.let_go();
  assert.equal(changes[0][0], 'dabc');
  Object.keys(widths).forEach((key) => delete widths[key]);
});

test('what is fixed stays where it is, whatever is moved around it', async () => {
  const changes = [];
  const moves = [];
  await show(h(List, { changes, start: ['a', 'F', 'b', 'c', '+'], isFixed: (item) => 'F+'.includes(item), onDragMove: (to) => moves.push(to.index), getLabel: (item) => item }));
  const stuck = press('F', 20, 170);
  await stuck.start();
  await settle(30);
  assert.equal(held(), undefined);
  await stuck.let_go();
  let finger = await lift('a', 20, 120);
  // Over the fixed one there is no other place than its own, and nothing is said of one.
  await finger.to(20, 120 + 45);
  assert.deepEqual([shift('F'), moves], [[0, 0], []]);
  await finger.to(20, 120 + 100);
  assert.deepEqual(['F', 'b', 'c', '+'].map(shift), [[0, 0], [0, -100], [0, 0], [0, 0]]);
  // Beyond the last one, which stays the last.
  await finger.to(20, 120 + 400);
  assert.deepEqual(moves, [2, 3]);
  await finger.let_go();
  assert.deepEqual([changes[0][0], changes[0][1].to.index], ['bFca+', 3]);
  finger = await lift('b', 20, 120);
  await finger.to(20, 120 + 45);
  await finger.let_go();
  assert.equal(changes.length, 1, 'it is where it was');
  // By a screen reader it goes past the fixed one.
  await act(async () => rows.get('b').onAccessibilityAction({ nativeEvent: { actionName: 'on' } }));
  assert.deepEqual([changes[1][0], said.at(-1)], ['cFba+', 'b moved, 3 of 5']);
  assert.deepEqual(rows.get('a').accessibilityActions.map(({ label }) => label), ['Move up']);
});

test('a board with a card that stays the last', async () => {
  const changes = [];
  const lists = [{ id: 'todo', title: 'To do', items: ['x', 'y', '+'] }, { id: 'done', title: 'Done', items: ['z', '*'] }];
  const own = FRAMES.list;
  FRAMES.list = FRAMES.root;
  function Board() {
    const [columns, setColumns] = React.useState(lists);
    return h(SortableBoard, { columns, ...KEY, gap: 0, renderItem: ({ item }) => item, isFixed: (item) => '+*'.includes(item), onChange: (next, move) => { changes.push([next.map(({ items }) => items.join('')).join('|'), move.to.index]); setColumns(next); } });
  }
  await show(h(Board));
  await act(async () => rows.get('x').onAccessibilityAction({ nativeEvent: { actionName: 'to done' } }));
  assert.deepEqual(changes, [['y+|zx*', 1]]);
  FRAMES.list = own;
});

test('boards: from column to column, into an empty one, and by the actions of a screen reader', async () => {
  const changes = [];
  function Board({ start, ...props }) {
    const [columns, setColumns] = React.useState(start);
    return h(SortableBoard, { columns, ...KEY, gap: 0, renderColumnHeader: () => '#', renderItem: ({ item, column }) => `${item}${props.tag ? column.id : ''}`, getLabel: (item) => item, onChange: (next, move) => { changes.push(move); if (props.refuse) return false; setColumns(next); }, ...props });
  }
  const own = FRAMES.list;
  FRAMES.list = FRAMES.root;
  const start = [{ id: 'todo', title: 'To do', items: ['x', 'y'] }, { id: 'done', title: 'Done', items: [] }];
  await show(h(Board, { start }));
  const act_ = async (text, actionName) => { await act(async () => rows.get(text).onAccessibilityAction({ nativeEvent: { actionName } })); };
  assert.deepEqual(rows.get('x').accessibilityActions.map(({ label }) => label), ['Move down', 'Move to Done']);
  await act_('x', 'on');
  assert.deepEqual(texts().slice(0, 2), ['y', 'x']);
  await act_('x', 'to done');
  assert.deepEqual(changes.at(-1), { item: 'x', key: 'x', from: { list: 'todo', index: 1 }, to: { list: 'done', index: 0 }, items: [{ item: 'x', key: 'x', from: { list: 'todo', index: 1 } }] });
  assert.equal(said.at(-1), 'x moved to Done, 1 of 1');
  assert.deepEqual(rows.get('y').accessibilityActions.map(({ label }) => label), ['Move to Done']);
  await show(h(Board, { key: 2, start, refuse: true }));
  await act_('x', 'to done');
  assert.deepEqual(rows.get('x').accessibilityActions.map(({ label }) => label), ['Move down', 'Move to Done']);
  FRAMES.list = own;
});

test('says while developing that a plain ScrollView moves under the item', async () => {
  const { warn } = console;
  const words = [];
  console.warn = (text) => words.push(text);
  global.__DEV__ = true;
  try {
    await show(h(List, { scrollEnabled: false }));
    await show(h(SortableScrollView, { testID: 'page' }, h(List, { scrollEnabled: false })));
    await show(h(PlainPage.Provider, { value: { horizontal: true } }, h(List, { scrollEnabled: false })));
    await show(h(PlainPage.Provider, { value: { horizontal: false } }, h(List)));
    assert.deepEqual(words, []);
    for (const key of ['one', 'two']) await show(h(PlainPage.Provider, { key, value: { horizontal: false } }, h(List, { scrollEnabled: false })));
    assert.equal(words.length, 1, 'once is enough');
    assert.match(words[0], /SortableScrollView/);
  } finally {
    delete global.__DEV__;
    console.warn = warn;
  }
});

test('in a page that scrolls', async () => {
  const changes = [];
  await show(h(SortableScrollView, { testID: 'page', contentHeight: 900 }, h(List, { changes, scrollEnabled: false, contentHeight: 200 })));
  const view = scrollers.get('page');
  const finger = await lift('a', 20, 120);
  assert.equal(view.scrollEnabled, false);
  // At the lower edge of the page. The list moves up under it, so the item goes on down.
  await finger.to(20, 495);
  for (let now = 1; ticks.length && now < 100; now += 1) {
    const [tick] = ticks.splice(0);
    await act(async () => tick(now * 40));
  }
  // As far as the end of the list, which is 600 high, and not to the end of the page.
  assert.equal(view.to.at(-1).y, 200);
  // Back over where the third one is now.
  await finger.to(20, 120 + 100 - 200);
  assert.deepEqual(['b', 'c', 'd'].map(shift), [[0, -50], [0, -50], [0, 0]]);
  await finger.let_go();
  assert.equal(changes[0][0], 'bcad');
  assert.equal(view.scrollEnabled, true);
});

/** A list that is so far down a page, and so high, and goes with it. */
async function inPage(place, run) {
  const { list, root: around } = FRAMES;
  const down = (from) => Object.defineProperty([...from.slice(0, 3), place.height], 1, { get: () => 100 + place.top - (scrollers.get('page')?.y ?? 0) });
  scrollers.delete('page');
  Object.assign(FRAMES, { list: down(list), root: down(around) });
  try {
    await run();
  } finally {
    Object.assign(FRAMES, { list, root: around });
  }
}

test('a long list in a page that scrolls draws what is near', () => inPage({ top: 1000, height: 25_000 }, async () => {
  const changes = [];
  let ends = 0;
  const start = Array.from({ length: 500 }, (_, index) => `i${index}`);
  await show(h(SortableScrollView, { testID: 'page', contentHeight: 26_000 }, h(List, { changes, start, scrollEnabled: false, contentHeight: 25_000, onEndReached: () => { ends += 1; } })));
  const view = scrollers.get('page');
  // It is two and a half screens down: only its start.
  assert.ok(texts().length < 20, `${texts().length} are drawn`);
  assert.equal(ends, 0);
  await act(async () => view.scroll(11_000));
  assert.ok(find('i200') && find('i207') && !find('i0') && !find('i300'), texts().join());
  const total = () => spaces().reduce((sum, one) => sum + one, 0) + texts().length * ROW;
  assert.equal(total(), 25_000);
  // To the end of the page while it is held: it stays, and so does its touch.
  const finger = await lift('i201', 20, 170);
  await finger.to(20, 499);
  for (let now = 1; now < 200; now += 1) {
    const [tick] = ticks.splice(0);
    await act(async () => tick(now * 40));
  }
  await settle();
  const at = view.to.at(-1).y;
  assert.ok(at > 15_000, `scrolled to ${at}`);
  assert.ok(find('i201') && find(`i${Math.round((at - 1000) / ROW)}`), texts().join());
  assert.equal(total(), 25_000);
  await finger.let_go();
  assert.equal(changes.length, 1);
  assert.equal(changes[0][1].to.index, Math.round((at - 1000 + 499 - 170 + 50) / ROW));
  await act(async () => view.scroll(25_600));
  assert.equal(ends, 1);
}));

const lower = { top: 0, height: 25_000 };
test('something above a list in a page grows', () => inPage(lower, async () => {
  const start = Array.from({ length: 500 }, (_, index) => `i${index}`);
  await show(h(SortableScrollView, { testID: 'page', contentHeight: 26_000 }, h(List, { start, scrollEnabled: false, contentHeight: 25_000 })));
  const view = scrollers.get('page');
  await act(async () => view.scroll(10_000));
  assert.ok(find('i200'));
  lower.top = 5000;
  await settle(300);
  await act(async () => view.scroll(10_001));
  await settle();
  assert.ok(find('i100') && !find('i200'), texts().join());
}));

for (const isInPage of [false, true]) test(`many tags ${isInPage ? 'in a page' : 'by themselves'} draw what is near`, () => inPage({ top: 500, height: 20_000 }, async () => {
  if (!isInPage) Object.assign(FRAMES, { list: [0, 100, 300, 400], root: [0, 100, 900, 600] });
  const changes = [];
  const start = Array.from({ length: 1000 }, (_, index) => `i${index}`);
  start.forEach((item, index) => { widths[item] = 40 + ((index * 37) % 90); });
  const list = h(List, { changes, start, wrap: true, gap: 10, contentHeight: 20_000, scrollEnabled: !isInPage });
  await show(isInPage ? h(SortableScrollView, { testID: 'page', contentHeight: 21_000 }, list) : list);
  const view = scrollers.get(isInPage ? 'page' : 'list');
  const before = isInPage ? 500 : 0;
  assert.ok(texts().length < 200, `${texts().length} are drawn`);
  /** Where each one is, as the phone puts them side by side. */
  const flow = () => {
    const at = new Map();
    let x = 0;
    let y = 0;
    for (const node of page.querySelectorAll('[data-space]:not([data-held]), article:not([data-held])')) {
      const room = node.dataset.space;
      const width = room ? 300 : widths[node.textContent];
      if (x && x + width > 300) { x = 0; y += ROW + 10; }
      if (room) { y += Number(room) + 10; continue; }
      at.set(node.textContent, { x, y });
      x += width + 10;
    }
    return at;
  };
  // Down step by step, so that all sizes are known: what is drawn is where it would be if all were.
  const real = new Map();
  let x = 0;
  let y = 0;
  for (const item of start) {
    if (x && x + widths[item] > 300) { x = 0; y += ROW + 10; }
    real.set(item, { x, y });
    x += widths[item] + 10;
  }
  for (let to = 0; to < 6000; to += 300) {
    await act(async () => view.scroll(to + before));
    await settle();
    const now = flow();
    assert.ok(now.size < 250);
    for (const [item, at] of now) assert.deepEqual(at, real.get(item), `${item} at ${to}`);
    // All that is on the screen is there.
    for (const [item, at] of real) if (at.y > to - 50 && at.y < to + 400) assert.ok(now.has(item), `${item} at ${to}`);
  }
  // One is taken from here to the end of the screen.
  const to = view.y - before;
  const [item, at] = [...real].find(([, place]) => place.y > to + 60);
  const goal = [...real].find(([, place]) => place.y > to + 200 && place.x > 0);
  const point = (place) => [place.x + 5, 100 + place.y - to + 5];
  const finger = await lift(item, ...point(at));
  await finger.to(...point(goal[1]));
  await finger.let_go();
  assert.equal(changes.length, 1);
  const { from, to: there } = changes[0][1];
  assert.equal(from.index, start.indexOf(item));
  assert.ok(Math.abs(there.index - start.indexOf(goal[0])) <= 2, `${there.index} for ${start.indexOf(goal[0])}`);
  // To the end at once: what is above is only guessed, but the end is there, and all of a row is.
  await act(async () => view.scroll(before + 14_000));
  await settle();
  assert.ok(texts().length > 10 && texts().length < 250);
  start.forEach((one) => delete widths[one]);
}));

test('the end of a list on Android does not keep touches from it, unless one wants to see it', async () => {
  await show(h(SortableScrollView, { testID: 'page' }, h(List)));
  assert.deepEqual([scrollers.get('page').overScrollMode, scrollers.get('list').overScrollMode], ['never', 'never']);
  await show(h(SortableScrollView, { testID: 'page', overScrollMode: 'auto' }, h(List, { overScrollMode: 'auto' })));
  assert.deepEqual([scrollers.get('page').overScrollMode, scrollers.get('list').overScrollMode], ['auto', 'auto']);
});

test('an item that is one button takes the actions itself', async () => {
  let button;
  function Item({ item }) { const actions = useSortableActions(); if (item === 'b') button = actions; return item; }
  await show(h(List, { activation: 'handle', start: ['a', 'b'], renderItem: (info) => h(Item, info) }));
  const names = () => button.accessibilityActions.map(({ label }) => label);
  assert.deepEqual(names(), ['Move up']);
  await act(async () => List.set(['a', 'b', 'c']));
  assert.deepEqual(names(), ['Move up', 'Move down']);
  await act(async () => button.onAccessibilityAction({ nativeEvent: { actionName: 'back' } }));
  assert.deepEqual(texts(), ['b', 'a', 'c']);
  assert.deepEqual(names(), ['Move down']);
});

test('an item that is held and is one button is one element, not two', async () => {
  let button;
  function Button({ item }) { button = useSortableActions(); return item; }
  const renderItem = ({ item }) => (item === 'b' ? h(Button, { item }) : item);
  await show(h(List, { start: ['a', 'b'], getLabel: (item) => item, renderItem }));
  assert.equal(rows.get('a').accessible, true);
  assert.equal(rows.get('a').accessibilityActions.length, 1);
  assert.equal(rows.get('b').accessible, undefined);
  assert.equal(rows.get('b').accessibilityActions, undefined);
  await act(async () => button.onAccessibilityAction({ nativeEvent: { actionName: 'back' } }));
  assert.deepEqual(texts(), ['b', 'a']);
  assert.equal(rows.get('b').accessible, undefined);
});

test('two lists of a group and a bin', async () => {
  const dropped = [];
  const starts = [];
  let over;
  function Two() {
    const [a, setA] = React.useState(['1', '2', '3']);
    const [b, setB] = React.useState(['4']);
    const list = (id, data, setData) => h(SortableList, { id, testID: id, data, ...KEY, renderItem: plain, onChange: setData, title: id });
    return h(SortableGroup, { onDragStart: (item) => starts.push(item) }, list('a', a, setA), list('b', b, setB), h(SortableDropArea, { testID: 'bin', accepts: (item) => item !== '4', onDrop: (item, from) => { dropped.push([item, from]); setA((all) => all.filter((one) => one !== item)); } }, (state) => { over = state; return null; }));
  }
  await show(h(Two));
  const within = (id) => texts(page.querySelector(`[data-id=${id}]`));
  let finger = await lift('2', 20, 220);
  assert.deepEqual(over, { over: false, dragging: true });
  await finger.to(20 + 300, 220 - 40);
  assert.deepEqual([shift('3'), shift('4')], [[0, -50], [0, 50]]);
  await finger.let_go();
  assert.deepEqual([within('a'), within('b')], [['1', '3'], ['2', '4']]);

  finger = await lift('1', 20, 170);
  await finger.to(650, 650);
  assert.equal(over.over, true);
  assert.deepEqual(shift('3'), [0, -50]);
  // Out of it again, and back.
  await finger.to(20, 170);
  assert.equal(over.over, false);
  await finger.to(650, 650);
  await finger.let_go();
  assert.deepEqual(dropped, [['1', { list: 'a', index: 0 }]]);
  assert.deepEqual(within('a'), ['3']);
  finger = await lift('4', 320, 220);
  await finger.to(650, 650);
  assert.equal(over.over, false);
  await finger.let_go();
  assert.deepEqual(starts, ['2', '1', '4']);
  assert.deepEqual([...within('a'), ...within('b')].sort(), ['2', '3', '4']);
});

test('the screen closes while an item is held', async () => {
  await show(h(List, {}));
  const finger = await lift('a', 20, 120);
  await show(h('p', null, 'gone'));
  await finger.let_go();
  await show(h(React.StrictMode, null, h(List, {})));
  const again = await lift('a', 20, 120);
  await again.to(20, 180);
  await again.let_go();
  assert.deepEqual(texts(), ['b', 'a', 'c', 'd']);
});

/** Lets the frames pass that a phone would have drawn. */
async function frames(count = 3) {
  for (let turn = 0; turn < count; turn += 1) {
    const now = (frames.now = (frames.now ?? 0) + 16);
    for (const tick of ticks.splice(0)) await act(async () => tick(now));
    await settle(0);
  }
}

test('what it is over goes away, and the app too', async () => {
  function Two({ both = true, bin = true }) {
    const list = (id, data) => h(SortableList, { key: id, id, testID: id, data, ...KEY, renderItem: plain, onChange: () => assert.fail('nothing was moved') });
    return h(SortableGroup, null, list('a', TWO), both && list('b', FOUR), bin && h(SortableDropArea, { testID: 'bin', onDrop: () => assert.fail('nothing was dropped') }));
  }
  const TWO = ['1', '2'];
  const FOUR = ['4'];
  await show(h(Two));
  let finger = await lift('1', 20, 170);
  await finger.to(320, 170);
  await show(h(Two, { both: false }));
  await finger.let_go();
  assert.deepEqual(texts(), ['1', '2']);
  finger = await lift('1', 20, 170);
  await finger.to(650, 650);
  await show(h(Two, { both: false, bin: false }));
  await finger.let_go();
  assert.deepEqual(texts(), ['1', '2']);
  finger = await lift('1', 20, 170);
  await finger.to(20, 230);
  await act(async () => app('background'));
  await until(() => !held());
  assert.deepEqual(texts(), ['1', '2']);
  assert.equal(scrollers.get('a').scrollEnabled, true);
});

test('sizes and places that change while an item is held', async () => {
  const changes = [];
  await show(h(List, { changes }));
  let finger = await lift('a', 20, 120);
  await finger.to(20, 220);
  assert.deepEqual(['b', 'c'].map(shift), [[0, -50], [0, -50]]);
  // b opens up: the item is not past c any more.
  await act(async () => resize.get('b')(150));
  await frames();
  assert.deepEqual(['b', 'c'].map(shift), [[0, -50], [0, 0]]);
  await finger.let_go();
  assert.equal(changes[0][0], 'bacd');

  // The list below moves down when the one above makes room.
  function Two() {
    const [a, setA] = React.useState(['1', '2', '3']);
    const [b, setB] = React.useState(['4', '5']);
    const list = (id, data, setData) => h(SortableList, { id, testID: id, data, ...KEY, renderItem: plain, onChange: setData });
    return h(SortableGroup, null, list('a', a, setA), list('b', b, setB));
  }
  await show(h(Two));
  finger = await lift('1', 20, 170);
  await finger.to(320, 170);
  assert.deepEqual(shift('4'), [0, 50]);
  const was = FRAMES.b;
  FRAMES.b = [300, 250, 280, 400];
  try {
    await act(async () => scrollers.get('b').layout());
    await frames(6);
    await finger.to(320, 255);
    // It is 100 further down than it was, so this is before 4 and not after it.
    assert.deepEqual(shift('4'), [0, 50]);
    await finger.let_go();
    assert.deepEqual(texts(page.querySelector('[data-id=b]')), ['1', '4', '5']);
  } finally {
    FRAMES.b = was;
  }
});

test('the phone is turned while an item is held', async () => {
  const changes = [];
  await show(h(List, { changes }));
  const finger = await lift('a', 20, 120);
  await finger.to(20, 220);
  const was = FRAMES.root;
  FRAMES.root = [0, 100, 1200, 300];
  try {
    await act(async () => scrollers.get('list').layout());
    await frames(6);
    await until(() => !held());
  } finally {
    FRAMES.root = was;
  }
  await finger.let_go();
  assert.deepEqual(changes, []);
  assert.deepEqual(['a', 'b', 'c'].map(shift), [[0, 0], [0, 0], [0, 0]]);
});

test('an error of the app puts the order back, and is not swallowed', async () => {
  await show(h(List, { onChange: () => { throw new Error('from the app'); } }));
  let caught;
  await act(async () => { try { rows.get('a').onAccessibilityAction({ nativeEvent: { actionName: 'on' } }); } catch (error) { caught = error; } });
  assert.match(String(caught), /from the app/);
  assert.deepEqual(texts(), ['a', 'b', 'c', 'd']);
  assert.match(said.at(-1), /could not be moved/);
});

test('a drop area that only appears once something is held', async () => {
  const dropped = [];
  function Late() {
    const Bin = () => (useIsDragging() ? h(SortableDropArea, { testID: 'bin', onDrop: (item) => dropped.push(item) }) : null);
    Late.Bin ??= Bin;
    return h(SortableGroup, null, h(SortableList, { id: 'a', testID: 'a', data: ['1', '2'], ...KEY, renderItem: plain }), h(Late.Bin));
  }
  await show(h(Late));
  const finger = await lift('1', 20, 170);
  await frames(4);
  await finger.to(650, 650);
  await finger.let_go();
  assert.deepEqual(dropped, ['1']);
});

test('the held item is taken away, and nothing else is drawn again', async () => {
  await show(h(List, {}));
  const finger = await lift('d', 20, 270);
  await finger.to(20, 170);
  assert.deepEqual(['a', 'b', 'c'].map(shift), [[0, 0], [0, 50], [0, 50]]);
  await act(async () => List.set(['a', 'b', 'c']));
  await until(() => !held());
  assert.deepEqual(['a', 'b', 'c'].map(shift), [[0, 0], [0, 0], [0, 0]]);
});

test('the held item is taken from the other list it came from', async () => {
  const TWO = ['1', '2'];
  const Two = ({ b }) => h(SortableGroup, null, ...[['a', TWO], ['b', b]].map(([id, data]) => h(SortableList, { key: id, id, testID: id, data, ...KEY, renderItem: plain })));
  await show(h(Two, { b: ['3', '4'] }));
  const finger = await lift('3', 320, 170);
  // They are drawn when it comes in below them, but not when it then moves above them.
  await finger.to(20, 290);
  assert.deepEqual(['1', '2'].map(shift), [[0, 0], [0, 0]]);
  await finger.to(20, 170);
  assert.deepEqual(['1', '2'].map(shift), [[0, 50], [0, 50]]);
  await show(h(Two, { b: ['4'] }));
  await until(() => !held());
  assert.deepEqual(['1', '2', '4'].map(shift), [[0, 0], [0, 0], [0, 0]]);
});

test('several selected items move together', async () => {
  const changes = [];
  const infos = [];
  const renderItem = (info) => { infos.push(info); return info.item; };
  await show(h(List, { start: ['a', 'b', 'c', 'd', 'e'], changes, selected: ['a', 'c'], renderItem }));
  assert.deepEqual(infos.filter(({ held: copy }) => !copy).slice(-5).map(({ selected }) => selected), [true, false, true, false, false]);
  // One that is not selected goes alone.
  let finger = await lift('b', 20, 170);
  await finger.let_go();
  // c brings a: they close up around it at once.
  finger = press('c', 20, 220);
  await finger.start();
  await until(() => held() === 'c2');
  assert.deepEqual({ count: infos.at(-1).count, held: infos.at(-1).held }, { count: 2, held: true });
  assert.deepEqual(['a', 'c'].map((one) => rows.get(one).look.opacity), [0, 0]);
  assert.deepEqual(['b', 'd', 'e'].map(shift), [[0, -50], [0, 0], [0, 0]]);
  await finger.to(20, 320);
  assert.deepEqual(['b', 'd', 'e'].map(shift), [[0, -50], [0, -100], [0, -100]]);
  jumps = [];
  await finger.let_go();
  assert.deepEqual(texts(), ['b', 'd', 'e', 'a', 'c']);
  assert.deepEqual(jumps, []);
  const [next, move] = changes.at(-1);
  assert.equal(next, 'bdeac');
  assert.deepEqual([move.key, move.from.index, move.to.index, move.items.map(({ key, from }) => [key, from.index])], ['c', 2, 3, [['a', 0], ['c', 2]]]);
  assert.equal(said.at(-1), '2 items moved, 4 of 5');
  // Side by side already: letting go where they are is no move.
  finger = press('c', 20, 320);
  await finger.start();
  await until(() => held() === 'c2');
  await finger.let_go();
  assert.equal(changes.length, 1);
  // A screen reader moves them together as well.
  await act(async () => rows.get('a').onAccessibilityAction({ nativeEvent: { actionName: 'back' } }));
  assert.deepEqual(texts(), ['b', 'd', 'a', 'c', 'e']);
});

test('a cancelled drag of several puts all back', async () => {
  const changes = [];
  await show(h(List, { changes, selected: new Set(['a', 'c']) }));
  const finger = press('c', 20, 220);
  await finger.start();
  await until(() => held() === 'c2');
  await finger.to(20, 300);
  await finger.let_go('cancel');
  assert.deepEqual(changes, []);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((one) => [shift(one), rows.get(one).look.opacity]), Array(4).fill([[0, 0], 1]));
});

test('several from different lists, to a list, to a drop area, and refused', async () => {
  const dropped = [];
  const moves = [];
  let allowed = true;
  function Two({ selected }) {
    const [a, setA] = React.useState(['1', '2', '3']);
    const [b, setB] = React.useState(['4', '5']);
    const list = (id, data, setData) => h(SortableList, { id, testID: id, title: id, data, ...KEY, selected, renderItem: plain, onChange: setData, canDrop: ({ to, items }) => allowed || to.list !== 'a' || items.length < 2 });
    return h(SortableGroup, { onMove: (move) => void moves.push(move), renderCount: (count) => `x${count}` }, list('a', a, setA), list('b', b, setB), h(SortableDropArea, { testID: 'bin', accepts: (item) => item !== '1', onDrop: (item, from, items) => dropped.push([item, from.list, items.map(({ key }) => key).join('')]) }));
  }
  const of = (id) => texts(page.querySelector(`[data-id=${id}]`)).join('');
  await show(h(Two, { selected: ['1', '3', '5'] }));
  let finger = press('5', 320, 220);
  await finger.start();
  await until(() => held() === '5x3');
  await finger.to(20, 180);
  // The room for two more, and both that are here already close up.
  assert.deepEqual(shift('2'), [0, 100]);
  await finger.let_go();
  assert.deepEqual([of('a'), of('b')], ['1352', '4']);
  assert.deepEqual(moves.at(-1).items.map(({ key, from }) => key + from.list + from.index), ['1a0', '3a2', '5b1']);

  allowed = false;
  finger = press('5', 20, 270);
  await finger.start();
  await until(() => held() === '5x3');
  await finger.to(20, 160);
  await finger.let_go();
  assert.deepEqual([of('a'), of('b')], ['1352', '4']);

  // The area does not take 1.
  finger = press('5', 20, 270);
  await finger.start();
  await until(() => held());
  await finger.to(650, 650);
  await finger.let_go();
  assert.deepEqual(dropped, []);
  await show(h(Two, { selected: ['3', '5'] }));
  finger = press('5', 20, 270);
  await finger.start();
  await until(() => held() === '5x2');
  await finger.to(650, 650);
  await finger.let_go();
  assert.deepEqual(dropped, [['5', 'a', '35']]);
});

test('a selection that changes while it is held is not dropped where it is refused', async () => {
  const lists = {};
  function Two({ selected }) {
    const [data, setData] = React.useState({ a: ['1', '2'], b: ['3'] });
    Object.assign(lists, data);
    const list = (id) => h(SortableList, { id, testID: id, data: data[id], ...KEY, selected, renderItem: plain, onChange: (next) => setData((all) => ({ ...all, [id]: next })), canDrop: ({ to, items }) => to.list !== 'b' || !items.some(({ key }) => key === '2') });
    return h(SortableGroup, null, list('a'), list('b'));
  }
  await show(h(Two, { selected: [] }));
  const finger = await lift('1', 20, 170);
  await finger.to(320, 170);
  assert.deepEqual(shift('3'), [0, 50]);
  await show(h(Two, { selected: ['1', '2'] }));
  assert.equal(held(), '12');
  assert.deepEqual(shift('3'), [0, 0]);
  await finger.let_go();
  assert.deepEqual(lists, { a: ['1', '2'], b: ['3'] });
});

test('cards of several columns are moved together', async () => {
  const changes = [];
  function Board() {
    const [columns, setColumns] = React.useState([{ id: 'a', items: ['x', 'y'] }, { id: 'b', items: ['z', 'w'] }, { id: 'c', items: [] }]);
    return h(SortableBoard, { columns, ...KEY, renderItem: plain, selected: ['x', 'w'], renderColumnHeader: () => '#', onChange: (next) => { changes.push(next); setColumns(next); } });
  }
  await show(h(Board));
  await act(async () => rows.get('w').onAccessibilityAction({ nativeEvent: { actionName: 'to c' } }));
  assert.deepEqual(changes.at(-1).map(({ items }) => items.join('')), ['y', 'z', 'xw']);
});

test('a flick that is over before the places are known still lands', async () => {
  const changes = [];
  await show(h(List, { changes, activation: 'handle', renderItem: ({ item }) => h(SortableHandle, null, item) }));
  const node = page.querySelector('[aria-label="Move Item"]');
  // All in one go, as from a phone that was busy.
  await act(async () => {
    for (const [type, y] of [['start', 120], ['move', 130], ['move', 230], ['end', 230]]) {
      const event = new window.Event(`touch${type}`, { bubbles: true });
      node.dispatchEvent(Object.assign(event, { changedTouches: [{ identifier: 1, pageX: 20, pageY: y }], touches: type === 'end' ? [] : [{}] }));
    }
  });
  await until(() => changes.length);
  await until(() => !held());
  assert.equal(changes[0][0], 'bcad');
  // On Android the grip keeps the scrollers off the finger. iPhones do not need it.
  assert.equal(page.querySelectorAll('input').length, 4);
  reactNative.Platform.OS = 'ios';
  try {
    await show(h(List, { key: 2, activation: 'handle', canDrag: (item) => item !== 'a', renderItem: ({ item }) => h(SortableHandle, null, item) }));
    assert.equal(page.querySelectorAll('input').length, 0);
  } finally {
    reactNative.Platform.OS = 'android';
  }
  await show(h(List, { key: 3, activation: 'handle', canDrag: (item) => item !== 'a', renderItem: ({ item }) => h(SortableHandle, null, item) }));
  assert.equal(page.querySelectorAll('input').length, 3);
});

test('undo shows the old order again', async () => {
  const start = ['a', 'b', 'c'];
  await show(h(List, { start }));
  await act(async () => rows.get('a').onAccessibilityAction({ nativeEvent: { actionName: 'on' } }));
  assert.deepEqual(texts(), ['b', 'a', 'c']);
  await act(async () => List.set(start));
  assert.deepEqual(texts(), ['a', 'b', 'c']);
});

test('the same items in a new array are the same data', async () => {
  let draw;
  function Fresh() {
    draw = React.useState(0)[1];
    return h(SortableList, { data: ['a', 'b', 'c'].filter(Boolean), ...KEY, renderItem: plain, onChange: () => new Promise(() => {}) });
  }
  await show(h(Fresh));
  await act(async () => rows.get('a').onAccessibilityAction({ nativeEvent: { actionName: 'on' } }));
  await act(async () => draw(1));
  // Still waiting for the answer.
  assert.deepEqual(texts(), ['b', 'a', 'c']);
});

test('a list that was pulled past its edge does not jump, and refs reach the scrollers', async () => {
  const ref = React.createRef();
  let around;
  await show(h(SortableScrollView, { testID: 'page', scrollRef: (view) => { around = view; } }, h(List, { scrollRef: ref })));
  assert.equal(ref.current, scrollers.get('list'));
  assert.equal(around, scrollers.get('page'));
  await act(async () => ref.current.scroll(-60));
  const finger = await lift('b', 20, 230);
  await finger.to(20, 102);
  await frames();
  assert.deepEqual(ref.current.to, []);
  await finger.let_go();
});

test('columns of a board', async () => {
  const moves = [];
  const handle = (title) => page.querySelector(`[aria-label="Move ${title}"]`);
  const circular = {};
  circular.self = circular;
  function Board(props) {
    const [columns, setColumns] = React.useState([{ id: 'a', title: 'A', items: ['x', 'y'], circular }, { id: 'b', title: 'B', items: ['z'] }, { id: 'c', title: 'C', items: [] }]);
    Board.set = setColumns;
    return h(SortableBoard, { columns, ...KEY, testID: 'none', renderItem: plain, getLabel: (item) => item, columnGap: 0, renderColumnHeader: ({ title }) => h(SortableHandle, null, `#${title}`), onChange: (next) => setColumns(next), onColumnMove: (next, move) => { moves.push([next.map(({ id }) => id).join(''), move.from.index, move.to.index]); setColumns(next); }, ...props });
  }
  const own = FRAMES.list;
  FRAMES.list = FRAMES.root;
  try {
    await show(h(Board));
    assert.equal(rows.get('x').accessibilityActions.length, 3);
    // Columns are 300 wide here.
    await touch(handle('A'), 'start', 50, 120);
    await touch(handle('A'), 'move', 60, 120);
    await until(() => held()?.startsWith('#A'));
    assert.equal(held(), '#Axy');
    await touch(handle('A'), 'move', 50 + 310, 400);
    await touch(handle('A'), 'end', 50 + 310, 400);
    await until(() => !held());
    assert.deepEqual(moves, [['bac', 0, 1]]);
    assert.deepEqual(columnsOf(), ['#Bz', '#Axy', '#C']);
    // The cards still move afterwards.
    await act(async () => rows.get('x').onAccessibilityAction({ nativeEvent: { actionName: 'to c' } }));
    assert.deepEqual(columnsOf(), ['#Bz', '#Ay', '#Cx']);
    // A new field of a column draws its items again.
    await show(h(Board, { key: 2, onColumnMove: undefined, renderItem: ({ item, column }) => item + (column.done ? '!' : '') }));
    await act(async () => Board.set((all) => all.map((one) => ({ ...one, done: true }))));
    assert.ok(texts().includes('x!'));
    // Without onColumnMove a handle does nothing.
    await touch(handle('A'), 'start', 50, 120);
    await touch(handle('A'), 'move', 80, 120);
    await settle(20);
    assert.equal(held(), undefined);
    await touch(handle('A'), 'end', 80, 120);
  } finally {
    FRAMES.list = own;
  }
});

test('anything at any time: nothing is lost, doubled, or left where it was moved to', async () => {
  let seed = Number(process.env.SEED ?? 1);
  const random = (most) => { seed = (seed * 48271) % 2147483647; return seed % most; };
  let state;
  const all = new Set(['1', '2', '3', '4', '5', '6']); // What there should be.
  function Two() {
    const [lists, setLists] = React.useState({ a: ['1', '2', '3', '4'], b: ['5', '6'] });
    const [selected, setSelected] = React.useState([]);
    state = { lists, setLists, setSelected };
    const list = (id) => h(SortableList, { id, testID: id, data: lists[id], ...KEY, delay: 0, selected, renderItem: plain, wrap: Two.wrap, isFixed: Two.fixed ? isFixed : undefined, canDrop: ({ to, items }) => !(items.some(({ item }) => item === '2') && to.list === 'b'), onChange: (next) => { if (Two.fixed) check(lists[id], next); if (Two.refuse) return false; setLists((all) => ({ ...all, [id]: next })); } });
    return h(SortableGroup, { renderCount: () => null, onDragEnd: () => (Two.ends += 1), onDragStart: () => (Two.starts += 1) }, list('a'), list('b'), h(SortableDropArea, { testID: 'bin', onDrop: (_item, _from, items) => { const gone = items.map(({ key }) => key); gone.forEach((one) => all.delete(one)); setLists(({ a, b }) => ({ a: a.filter((one) => !gone.includes(one)), b: b.filter((one) => !gone.includes(one)) })); } }));
  }
  Two.ends = Two.starts = 0;
  const isFixed = (item) => item % 4 === 3;
  // What is fixed is where it was, from the start or, if nothing else follows, from the end.
  const check = (old, next) => old.forEach((item, index) => isFixed(item) && assert.ok(next[index] === item || old.slice(index).every(isFixed) && next.at(index - old.length) === item || next.slice(next.indexOf(item)).every(isFixed), `${item} moved: ${old} -> ${next}`));
  await show(h(Two));
  let count = 6;
  const end = Date.now() + Number(process.env.FUZZ ?? 3000);
  let turn = 0;
  for (; Date.now() < end; turn += 1) {
    while (all.size < 5) {
      const one = `${(count += 1)}`;
      all.add(one);
      await act(async () => state.setLists(({ a, b }) => ({ a: [...a, one], b })));
    }
    if (!random(4)) await act(async () => state.setSelected([...all].filter(() => random(3) === 0)));
    if (!random(10)) {
      Two.fixed = !random(2);
      Two.wrap = !random(3);
      await act(async () => state.setLists((all) => ({ ...all })));
    }
    const text = [...state.lists.a, ...state.lists.b][random(state.lists.a.length + state.lists.b.length)];
    const finger = press(text, random(600), 150 + random(400));
    await finger.start();
    if (random(5) && !(Two.fixed && isFixed(text))) await until(() => held() === text);
    for (let step = random(6); step > 0; step -= 1) {
      const what = random(10);
      if (what < 5) await finger.to(random(750), 100 + random(620));
      else if (what === 5) await frames(1);
      else if (what === 6) {
        const { a, b } = state.lists;
        if (random(2) || !b.length) all.add(`${(count += 1)}`);
        else all.delete(b[0]);
        await act(async () => state.setLists({ a: [...[...all].filter((one) => !a.includes(one) && !b.includes(one)), ...a], b: b.filter((one) => all.has(one)) }));
      } else if (what === 9) await act(async () => state.setSelected([...all].filter(() => random(3) === 0)));
      else if (what === 7) await act(async () => { const one = [...state.lists.a, ...state.lists.b]; resize.get(one[random(one.length)])?.(20 + random(200)); });
      else await act(async () => scrollers.get(random(2) ? 'a' : 'b').layout());
    }
    Two.refuse = !random(6);
    const node = find(text);
    if (node) await touch(node, random(8) ? 'end' : 'cancel', 0, 0);
    // One that was removed can not tell of its finger. The engine must have let go by itself.
    await until(() => !held());
    await settle(0);
    const shown = texts();
    const why = `turn ${turn} of seed ${process.env.SEED ?? 1}`;
    assert.equal(new Set(shown).size, shown.length, `doubled, ${why}: ${shown}`);
    assert.deepEqual(shown, [...state.lists.a, ...state.lists.b], why);
    assert.deepEqual([...shown].sort(), [...all].sort(), `lost, ${why}`);
    shown.forEach((one) => assert.deepEqual(shift(one), [0, 0], `${one} is displaced, ${why}`));
    assert.equal(rows.get(shown[0])?.look.opacity ?? 1, 1);
    assert.equal(scrollers.get('a').scrollEnabled, true, why);
    assert.ok(!shown.includes('2') || state.lists.a.includes('2'), why);
  }
  assert.ok(turn > 5, `${turn} turns`);
  assert.equal(Two.ends, Two.starts);
});
