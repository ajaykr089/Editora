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
let jumps = []; // What was moved without React.
const rows = new Map(); // By text: the last props an item was drawn with.
const scrollers = new Map(); // By testID.
const system = { reduce: false };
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
    onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: row ? look.width ?? 300 : 300, height: row ? ROW : 0 } } });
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
    rows.set(node.current.textContent, { ...props, look, drawn });
    const follow = () => { drawn.current.at = where(); jumps.push([node.current.textContent, ...drawn.current.at]); };
    const parts = look.transform.slice(0, 2).map((one) => Object.values(one)[0]);
    parts.forEach((part) => part.on.add(follow));
    return () => parts.forEach((part) => part.on.delete(follow));
  });
  return h(tag, { ref: node, 'data-id': testID, 'data-space': look.height, 'data-held': animated && look.opacity === undefined ? 'yes' : undefined, 'aria-label': props.accessibilityLabel, onTouchStart: props.onTouchStart, onTouchMove: props.onTouchMove, onTouchEnd: props.onTouchEnd, onTouchCancel: props.onTouchCancel }, children);
});
const ScrollView = React.forwardRef(function Scroll({ children, testID = 'list', onLayout, onContentSizeChange, onScroll, scrollEnabled, horizontal, contentHeight }, ref) {
  const own = React.useRef({ to: [], measure: measure(testID), scrollTo(to) { own.to.push(to); } }).current;
  React.useImperativeHandle(ref, () => own, []);
  // From right to left it starts at the other end.
  own.offset ??= reactNative.I18nManager.isRTL && horizontal ? 48_000 - 300 : 0;
  own.getInnerViewRef = () => ({ measure: (done) => done(0, 0, 48_000, 50, FRAMES[testID][0] - (reactNative.Platform.OS === 'ios' ? 48_000 - 300 - own.offset : own.offset), 100) });
  Object.assign(own, { scrollEnabled, scroll: (y) => onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }) });
  scrollers.set(horizontal ? 'board' : testID, own);
  React.useLayoutEffect(() => {
    const [, , width, height] = FRAMES[testID];
    onLayout({ nativeEvent: { layout: { width, height } } });
    onContentSizeChange(horizontal ? contentHeight ?? 1800 : width, contentHeight ?? 2000);
  }, []);
  return h('section', { 'data-id': testID }, children);
});
class ValueXY {
  constructor({ x, y } = { x: 0, y: 0 }) { this.x = { now: x, on: new Set() }; this.y = { now: y, on: new Set() }; }
  setValue({ x, y }) { this.x.now = x; this.y.now = y; [this.x, this.y].forEach(({ on }) => on.forEach((run) => run())); }
  stopAnimation() {}
}
const reactNative = {
  View: native('div', false), ScrollView, I18nManager: { isRTL: false }, Platform: { OS: 'android' }, Easing: { out: (easing) => easing, cubic: (at) => at },
  Animated: { View: native('article', true), ValueXY, timing: (value, { toValue }) => ({ start(done) { value.setValue(toValue); if (done) setTimeout(() => act(() => done({ finished: true })), 0); } }) },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text), isReduceMotionEnabled: async () => system.reduce, addEventListener: () => ({ remove() {} }) },
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? reactNative : load.call(this, request, ...rest);
};
const { SortableBoard, SortableDropArea, SortableGroup, SortableHandle, SortableList, SortableScrollView, useSortableActions } = require(join(__dirname, '..'));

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
const texts = (within = page) => Array.from(within.querySelectorAll('article:not([data-held])'), (node) => node.textContent);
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
  await show(h(List, { changes, getLabel: (item) => item.toUpperCase(), onDragStart: (item, from) => events.push(['start', item, from.index]), onDragMove: (to) => events.push(['move', to.index]), onDragEnd: () => events.push(['end']) }));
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
  assert.deepEqual({ ...changes[0][1], from: changes[0][1].from.index, to: changes[0][1].to.index }, { item: 'a', key: 'a', from: 0, to: 1 });
  assert.deepEqual(events, [['start', 'a', 0], ['move', 2], ['move', 1], ['end']]);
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
  const spaces = () => Array.from(page.querySelectorAll('[data-space]'), (node) => Number(node.dataset.space)).filter(Boolean);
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

test('boards: from column to column, into an empty one, and by the actions of a screen reader', async () => {
  const changes = [];
  function Board({ start, ...props }) {
    const [columns, setColumns] = React.useState(start);
    return h(SortableBoard, { columns, ...KEY, gap: 0, renderItem: ({ item, column }) => `${item}${props.tag ? column.id : ''}`, getLabel: (item) => item, onChange: (next, move) => { changes.push(move); if (props.refuse) return false; setColumns(next); }, ...props });
  }
  const own = FRAMES.list;
  FRAMES.list = FRAMES.root;
  const start = [{ id: 'todo', title: 'To do', items: ['x', 'y'] }, { id: 'done', title: 'Done', items: [] }];
  await show(h(Board, { start }));
  const act_ = async (text, actionName) => { await act(async () => rows.get(text).onAccessibilityAction({ nativeEvent: { actionName } })); };
  assert.deepEqual(rows.get('x').accessibilityActions.map(({ label }) => label), ['Move down', 'Move to Done']);
  await act_('x', 'on');
  assert.deepEqual(texts(), ['y', 'x']);
  await act_('x', 'to done');
  assert.deepEqual(changes.at(-1), { item: 'x', key: 'x', from: { list: 'todo', index: 1 }, to: { list: 'done', index: 0 } });
  assert.equal(said.at(-1), 'x moved to Done, 1 of 1');
  assert.deepEqual(rows.get('y').accessibilityActions.map(({ label }) => label), ['Move to Done']);
  await show(h(Board, { key: 2, start, refuse: true }));
  await act_('x', 'to done');
  assert.deepEqual(rows.get('x').accessibilityActions.map(({ label }) => label), ['Move down', 'Move to Done']);
  FRAMES.list = own;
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
