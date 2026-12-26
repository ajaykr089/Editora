// Runs the built package as an app gets it, with stand-ins for the native libraries in jsdom. Every view and shape is an
// element that keeps its props.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
// Node 20 has none.
globalThis.navigator ??= window.navigator;
let frames = [];
globalThis.requestAnimationFrame = (run) => frames.push(run);
globalThis.cancelAnimationFrame = (id) => (frames[id - 1] = null);
const React = require('react');
const { act } = require('react-dom/test-utils');
const { createRoot } = require('react-dom/client');
const h = React.createElement;

const phone = { width: 340, reduced: true, scheme: 'light', fontScale: 1 };
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
const element = (tag) =>
  function Native({ children, ...props }) {
    const ref = React.useRef(null);
    const { onLayout } = props;
    React.useLayoutEffect(() => {
      ref.current.props = props;
    });
    React.useEffect(() => {
      onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: flat(props.style).width ?? phone.width, height: flat(props.style).height ?? 20 } } });
      // As a phone does: once, when it is there.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return h(tag, { ref, 'data-id': props.testID }, children);
  };
const scrolled = [];
class ScrollView extends React.Component {
  scrollTo(options) {
    // Not the invisible one that follows a finger on iOS.
    if (!this.props.contentInset) return;
    scrolled.push(options);
    queueMicrotask(() => this.props.onScroll({ nativeEvent: { contentOffset: { x: options.x, y: 0 } } }));
  }
  componentDidMount() {
    // The ref is there a moment later than this.
    this.last = this.width();
    queueMicrotask(() => this.props.onContentSizeChange?.(this.width(), 200));
  }
  componentDidUpdate() {
    const wide = this.width();
    if (wide !== this.last) this.props.onContentSizeChange?.((this.last = wide), 200);
  }
  width() {
    const [child] = React.Children.toArray(this.props.children);
    return flat(child.props.style).width ?? 0;
  }
  render() {
    return h(element.scroll, this.props);
  }
}
element.scroll = element('scroll');
const native = {
  View: element('view'), Text: element('text'), Pressable: element('press'), ActivityIndicator: element('busy'), ScrollView,
  Animated: {
    View: element('view'), ScrollView,
    Value: class {
      constructor(value) {
        this.now = value;
      }
      setValue(value) {
        this.now = value;
      }
    },
    add: (a, b) => ({ get: () => a.now + b.get() }),
    subtract: (a, b) => ({ get: () => a.now - b.now }),
    multiply: (a, b) => ({ get: () => a.now * b.get() }),
    event: ([map], { listener }) => (event) => {
      map.nativeEvent.contentOffset.x.now = event.nativeEvent.contentOffset.x;
      listener(event);
    },
  },
  Platform: { OS: 'android' }, I18nManager: { isRTL: false },
  AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(phone.reduced), addEventListener: () => ({ remove() {} }) },
  useColorScheme: () => phone.scheme,
  useWindowDimensions: () => ({ width: 400, height: 800, scale: 3, fontScale: phone.fontScale }),
};
const svg = { __esModule: true, default: element('svg') };
for (const name of ['Circle', 'ClipPath', 'Defs', 'G', 'Path', 'Rect']) svg[name] = element(`svg-${name.toLowerCase()}`);
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'react-native') return native;
  if (request === 'react-native-svg') return svg;
  return load.call(this, request, ...rest);
};
const { Chart, ChartProvider, Sparkline } = require(join(__dirname, '..'));

let root;
let errors;
const reportError = console.error;
beforeEach(() => {
  errors = [];
  console.error = (...words) => errors.push(words.join(' '));
  Object.assign(phone, { width: 340, reduced: true, scheme: 'light', fontScale: 1 });
  native.Platform.OS = 'android';
  native.I18nManager.isRTL = false;
  scrolled.length = 0;
  frames = [];
  root = createRoot(document.getElementById('root'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  console.error = reportError;
  assert.deepEqual(errors.filter((text) => !/is using incorrect casing|is unrecognized in this browser|ReactDOMTestUtils/.test(text)), []);
});
const show = (node) => act(async () => root.render(node));
const chart = (props) => show(h(Chart, { animated: false, testID: 'c', locale: 'en-US', ...props }));
const all = (selector) => [...document.querySelectorAll(selector)];
const plain = (text) => text?.replace(/[\u2068\u2069]/g, '');
const texts = () => all('text').map((node) => plain(node.textContent));
const paths = () => all('svg-path').map((node) => node.props);
const bars = () => paths().filter(({ fill }) => fill && fill !== 'none');
const byLabel = (part) => all('*').find((node) => node.props?.accessibilityLabel?.includes(part));
const plot = () => all('*').find((node) => ['adjustable', 'image'].includes(node.props?.accessibilityRole));
const surface = () => document.querySelector('[data-id="c"]').props;
const touch = (x, y = 50, by = [0, 0]) => ({ nativeEvent: { locationX: x + by[0], locationY: y + by[1], pageX: x + by[0], pageY: y + by[1], touches: [1] } });
const tap = (x, y) =>
  act(async () => {
    surface().onTouchStart(touch(x, y));
    surface().onTouchEnd(touch(x, y));
  });
const step = (actionName) => act(async () => plot().props.onAccessibilityAction({ nativeEvent: { actionName } }));
const spoken = () => plain(plot().props.accessibilityValue?.text);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr'].map((label, index) => ({ label, value: [10, 20, 15, 40][index] }));
const TWO = [{ name: 'Europe', data: MONTHS }, { name: 'Asia', data: MONTHS.map(({ label, value }) => ({ label, value: value / 2 })) }];

test('a line with its axes', async () => {
  await chart({ data: MONTHS, title: 'Sales' });
  assert.deepEqual(texts(), ['Sales', '40', '30', '20', '10', 'Jan', 'Feb', 'Mar', 'Apr']);
  const line = paths().find(({ stroke, strokeWidth }) => stroke === '#257de0' && strokeWidth === 2);
  assert.match(line.d, /^M10 \d+L116\.67 [\d.]+L223\.33 [\d.]+L330 10$/);
  assert.equal(plot().props.accessibilityLabel, 'Sales. 4 values from 10 to 40');
});

test('names on the axis are left out evenly', async () => {
  const label = (index) => `M${String(index).padStart(2, '0')}`;
  for (const count of [2, 7, 12, 13, 31, 100, 3000]) {
    for (const width of [180, 260, 300, 320, 340, 380, 700]) {
      phone.width = width;
      await chart({ key: `${count} ${width}`, data: Array.from({ length: count }, (_unused, index) => ({ label: label(index), value: 1 })) });
      const shown = texts().filter((text) => text.startsWith('M')).map((text) => Number(text.slice(1)));
      const steps = new Set(shown.slice(1).map((one, index) => one - shown[index]));
      assert.ok(shown[0] === 0 && steps.size <= 1, `${count} in ${width}: ${shown}`);
      assert.ok(count < 7 || width < 260 || shown.length > 2, `${count} in ${width}: ${shown}`);
    }
  }
});

test('one series has no legend, two have one, and a color stays with its series', async () => {
  await chart({ data: MONTHS });
  assert.equal(all('press').length, 0);
  await chart({ series: TWO });
  assert.deepEqual(all('press').map((node) => node.props.accessibilityState), [{ checked: true }, { checked: true }]);
  await act(async () => all('press')[0].props.onPress());
  const colors = () => new Set(paths().filter(({ strokeWidth, fill }) => strokeWidth === 2 && fill === 'none').map(({ stroke }) => stroke));
  assert.deepEqual([...colors()], ['#f47230']);
  assert.deepEqual(all('press')[0].props.accessibilityState, { checked: false });
  // The last one stays.
  await act(async () => all('press')[1].props.onPress());
  assert.deepEqual([...colors()], ['#f47230']);
  await act(async () => all('press')[0].props.onPress());
  assert.equal(colors().size, 2);
});

test('a tap selects the nearest point, and a second one lets go', async () => {
  const picked = [];
  await chart({ series: TWO, onPointSelect: (one) => picked.push(one) });
  await tap(120);
  assert.deepEqual(picked, [{ index: 1, label: 'Feb', value: 20, series: 'Europe', values: [{ series: 'Europe', value: 20, color: '#257de0' }, { series: 'Asia', value: 10, color: '#f47230' }] }]);
  assert.equal(spoken(), 'Feb: Europe 20, Asia 10');
  assert.ok(texts().includes('Europe'));
  await tap(120);
  assert.equal(picked[1], null);
  assert.equal(spoken(), undefined);
});

test('a finger that moves is not a tap; sideways it selects what it passes', async () => {
  const picked = [];
  await chart({ data: MONTHS, onPointSelect: (one) => picked.push(one?.label) });
  await act(async () => {
    surface().onTouchStart(touch(20));
    surface().onTouchMove(touch(20, 50, [2, 30]));
  });
  assert.equal(surface().onMoveShouldSetResponder(touch(20, 50, [2, 30])), false);
  await act(async () => surface().onTouchEnd(touch(20, 50, [2, 30])));
  assert.deepEqual(picked, []);
  await act(async () => surface().onTouchStart(touch(20)));
  assert.equal(surface().onMoveShouldSetResponder(touch(20, 50, [12, 3])), true);
  await act(async () => assert.equal(surface().onResponderGrant(touch(32)), true));
  for (const x of [110, 118, 220]) await act(async () => surface().onResponderMove(touch(x)));
  // Out of the plot, the finger is above another view, and measured from that.
  const outside = touch(330, -90);
  Object.assign(outside.nativeEvent, { locationX: 15, locationY: 8 });
  await act(async () => surface().onResponderMove(outside));
  assert.deepEqual(picked, ['Jan', 'Feb', 'Mar', 'Apr']);
});

test('on iOS an invisible scroller follows the finger, so the page stays still', async () => {
  native.Platform.OS = 'ios';
  const picked = [];
  await chart({ data: MONTHS, onPointSelect: (one) => picked.push(one?.label) });
  const scroller = document.querySelector('[data-id="c"] scroll').props;
  const inside = document.querySelector('[data-id="c"] scroll view').props;
  assert.deepEqual(scroller.contentOffset, { x: 340, y: 0 });
  const go = (x) => act(async () => scroller.onScroll({ nativeEvent: { contentOffset: { x, y: 0 } } }));
  await go(100);
  assert.deepEqual(picked, []);
  await act(async () => inside.onTouchStart(touch(340 + 12)));
  await act(async () => scroller.onScrollBeginDrag());
  await go(340 - 105);
  await go(340 - 310);
  assert.deepEqual(picked, ['Feb', 'Apr']);
  await act(async () => scroller.onScrollEndDrag());
  await go(340);
  assert.deepEqual(picked, ['Feb', 'Apr']);
});

test('screen readers step from point to point', async () => {
  await chart({ data: [{ label: 'A', value: 1 }, { label: 'B', value: null }, { label: 'C', value: 3 }], valueSuffix: ' kg' });
  const said = [];
  for (const action of ['increment', 'increment', 'increment', 'increment', 'decrement']) {
    await step(action);
    said.push(spoken());
  }
  assert.deepEqual(said, ['A: 1 kg', 'B: No value', 'C: 3 kg', 'C: 3 kg', 'B: No value']);
});

test('a chart that is only a picture', async () => {
  await chart({ data: MONTHS, interactive: false });
  assert.equal(plot().props.accessibilityRole, 'image');
  assert.equal(document.querySelector('[data-id="c"]'), null);
});

test('bars start at zero, stand beside each other and pale when one is chosen', async () => {
  await chart({ type: 'bar', series: TWO });
  assert.equal(bars().length, 2);
  assert.ok(texts().includes('0'));
  await tap(10);
  // All of them, and the chosen ones again on top.
  assert.equal(bars().length, 4);
  assert.equal(bars()[2].d.match(/M/g).length, 1);
});

test('points and series have tones', async () => {
  await chart({ type: 'bar', series: [{ name: 'a', tone: 'success', data: [1, { value: 2, tone: 'danger' }, { value: 3, tone: '#123456' }, { value: 3, tone: 'constructor' }] }] });
  assert.deepEqual(bars().map(({ fill }) => fill), ['#15803d', '#dc2626', '#123456', 'constructor']);
});

test('stacked bars end at their sum', async () => {
  await chart({ type: 'bar', stacked: true, series: TWO, showValues: true });
  for (const sum of ['15', '30', '22.5', '60']) assert.ok(texts().includes(sum), sum);
});

test('horizontal bars take the height they need', async () => {
  await chart({ type: 'bar', horizontal: true, data: Array.from({ length: 12 }, (_unused, index) => ({ label: `Row ${index}`, value: index })) });
  assert.ok(all('svg')[0].props.height >= 12 * 30);
  assert.ok(texts().includes('Row 11'));
  await tap(100, 40);
  assert.match(spoken(), /^Row 1:/);
});

test('horizontal bars leave room for all of their numbers', async () => {
  for (const isRTL of [false, true]) {
    native.I18nManager.isRTL = isRTL;
    await chart({ type: 'bar', horizontal: true, showValues: true, axis: 'none', data: [6000, 1200, -5900] });
    for (const value of ['6,000', '1,200', '-5,900']) assert.ok(texts().includes(value), `${value} ${isRTL}`);
  }
});

test('a missing value breaks a line', async () => {
  await chart({ data: [1, 2, null, 4, 5], showPoints: false });
  assert.equal(paths().filter(({ strokeWidth, fill }) => strokeWidth === 2 && fill === 'none').length, 2);
});

test('bars and a line in one chart, with a line for a goal', async () => {
  await chart({ series: [{ name: 'Sales', type: 'bar', data: MONTHS }, { name: 'Costs', data: MONTHS }], referenceLines: [{ value: 55, label: 'Goal' }] });
  assert.ok(texts().includes('Goal 55'));
  assert.ok(texts().includes('60'), 'the axis reaches the goal');
  assert.equal(paths().filter(({ strokeDasharray }) => strokeDasharray === '6 4').length, 1);
});

test('a scatter chart selects the nearest dot of its series', async () => {
  const picked = [];
  await chart({ type: 'scatter', series: [{ name: 'a', data: [{ x: 0, value: 0 }, { x: 10, value: 100 }] }, { name: 'b', data: [{ x: 0, value: 100 }, { x: 10, value: 0 }] }], onPointSelect: (one) => picked.push([one.series, one.x, one.value]) });
  await tap(20, 20);
  await tap(320, 20);
  assert.deepEqual(picked, [['b', 0, 100], ['a', 10, 100]]);
});

test('a long chart scrolls and draws only what is near', async () => {
  await chart({ data: Array.from({ length: 5000 }, (_unused, index) => index), pointWidth: 20, startAt: 'end' });
  assert.deepEqual(scrolled.pop(), { x: 100000 - 340, animated: false });
  assert.ok(all('svg').length <= 3);
  assert.ok(all('svg').every((node) => node.props.width <= 480));
  assert.ok(texts().includes('5000'));
  assert.ok(texts().length < 80);
  const { onScroll } = document.querySelector('scroll').props;
  await act(async () => onScroll({ nativeEvent: { contentOffset: { x: 0, y: 0 } } }));
  assert.ok(texts().some((text) => /^[1-5]$/.test(text)));
  // A screen reader takes it along.
  scrolled.length = 0;
  await step('decrement');
  assert.equal(spoken(), '5000: 4,999');
  assert.equal(scrolled.length, 1);
});

const run = async (time) => {
  const now = frames;
  frames = [];
  await act(async () => now.forEach((frame) => frame?.(time)));
};
/** Lets what waits for the screen happen. */
const paint = async () => {
  for (let turn = 0; turn < 3; turn += 1) await run(turn);
};
const wait = (ms) => act(async () => new Promise((done) => setTimeout(done, ms)));
test('on a chart that scrolls, a finger that waits selects, and one that slides scrolls', async () => {
  const picked = [];
  await chart({ data: Array.from({ length: 100 }, (_unused, index) => index), pointWidth: 40, onPointSelect: (one) => picked.push(one?.index) });
  const scroller = () => document.querySelector('scroll').props;
  await act(async () => surface().onTouchStart(touch(60)));
  await act(async () => surface().onTouchMove(touch(60, 50, [20, 0])));
  await wait(280);
  await act(async () => surface().onTouchEnd(touch(80)));
  assert.deepEqual([picked, scroller().scrollEnabled], [[], true]);
  await act(async () => surface().onTouchStart(touch(60)));
  await wait(280);
  assert.equal(scroller().scrollEnabled, false);
  assert.equal(surface().onMoveShouldSetResponder(touch(61)), true);
  for (const x of [100, 140]) await act(async () => surface().onTouchMove(touch(x)));
  await act(async () => surface().onTouchEnd(touch(140)));
  assert.deepEqual([picked, scroller().scrollEnabled], [[1, 2, 3], true]);
  // The finger that let go was not a tap: the last one stays selected.
  assert.equal(spoken(), '4: 3');
  // The scroller takes the finger while it waits.
  await act(async () => surface().onTouchStart(touch(300)));
  await act(async () => surface().onTouchCancel());
  await wait(280);
  assert.equal(picked.length, 3);
});

test('on iOS the scroller below a finger that selects is not heard, also not on its way back', async () => {
  native.Platform.OS = 'ios';
  await chart({ data: Array.from({ length: 200 }, (_unused, index) => index), pointWidth: 40 });
  const scroller = () => document.querySelector('scroll').props;
  const go = (x) => act(async () => scroller().onScroll({ nativeEvent: { contentOffset: { x, y: 0 } } }));
  const first = () => texts()[5];
  await go(4000);
  const before = texts();
  await act(async () => surface().onTouchStart(touch(4100)));
  await wait(280);
  assert.ok(scroller().scrollEnabled && scroller().contentInset.left === 340);
  await go(3000);
  scrolled.length = 0;
  await act(async () => {
    surface().onTouchEnd(touch(4100));
    // One that was sent before the scroller was told to go back.
    scroller().onScroll({ nativeEvent: { contentOffset: { x: 2900, y: 0 } } });
  });
  assert.deepEqual(scrolled, [{ x: 4000, animated: false }]);
  assert.equal(first(), before[5]);
  await go(4000);
  assert.ok(texts().includes('102'), 'the tooltip');
  await go(1000);
  assert.notEqual(first(), before[5]);
  // The selected point has left, and its tooltip with it.
  assert.ok(spoken() && !texts().includes('102'));
});

test('a wider plot of numbers has more of them on its axis', async () => {
  const names = () => texts().filter((text) => /^[\d.]+$/.test(text));
  await chart({ type: 'scatter', axis: 'x', zoomable: true, data: Array.from({ length: 60 }, (_unused, index) => ({ x: (index * 53) % 97, value: index })) });
  assert.deepEqual(names(), ['0', '25', '50', '75', '100']);
  await act(async () => all('press').find((node) => node.props.accessibilityLabel === 'Zoom in').props.onPress());
  await paint();
  assert.deepEqual(names(), ['0', '10', '20', '30', '40', '50', '60', '70', '80', '90', '100']);
});

const two = (a, b) => ({ nativeEvent: { ...touch(b).nativeEvent, touches: [touch(a).nativeEvent, touch(b).nativeEvent] } });
const plotWidth = () => flat(document.querySelector('scroll').firstChild.props.style).width;
for (const OS of ['android', 'ios'])
  test(`two fingers zoom around their middle on ${OS}`, async () => {
    native.Platform.OS = OS;
    const picked = [];
    await chart({ data: Array.from({ length: 101 }, (_unused, index) => index), zoomable: true, onPointSelect: (one) => picked.push(one) });
    assert.equal(plotWidth(), 340);
    const on = () => (document.querySelector('[data-id="c"] scroll view') ?? document.querySelector('[data-id="c"]')).props;
    const from = OS === 'ios' ? 340 : 0;
    const fingers = (a, b) => ({ nativeEvent: { ...two(a, b).nativeEvent, locationX: b + from } });
    scrolled.length = 0;
    await act(async () => on().onTouchStart({ nativeEvent: { ...touch(120).nativeEvent, locationX: 120 + from } }));
    // The phone asks who takes the fingers before it says that there is a second one.
    assert.equal(surface().onStartShouldSetResponder(fingers(120, 220)), true);
    await act(async () => surface().onResponderGrant(fingers(120, 220)));
    await act(async () => on().onTouchStart(fingers(120, 220)));
    await act(async () => on().onTouchMove(fingers(70, 270)));
    await act(async () => on().onTouchMove(fingers(20, 320)));
    // Until the fingers are up the scroller has its old size, and the drawing moves.
    assert.equal(plotWidth(), 340);
    assert.deepEqual(scrolled, []);
    await act(async () => on().onTouchEnd({ nativeEvent: { ...touch(320).nativeEvent, touches: [touch(20).nativeEvent] } }));
    await act(async () => on().onTouchEnd({ nativeEvent: { ...touch(20).nativeEvent, touches: [] } }));
    await paint();
    assert.equal(plotWidth(), 1020);
    assert.deepEqual(scrolled.pop(), { x: 340, animated: false });
    assert.deepEqual(picked, []);
    assert.equal(document.querySelector('scroll').props.scrollEnabled, true);
    // Now the scroller alone says what is shown.
    const moved = (node) => flat(node.props.style).transform[0].translateX;
    const drawing = document.querySelector('scroll').firstChild;
    assert.equal(moved(drawing).get() + moved(drawing.firstChild), 0);
    // The middle of the data is still in the middle.
    await act(async () => surface().onTouchStart(touch(510)));
    await act(async () => surface().onTouchEnd(touch(510)));
    assert.equal(picked[0].index, 50);
  });

test('buttons zoom from everything to four points, and back', async () => {
  await chart({ data: Array.from({ length: 80 }, (_unused, index) => index), zoomable: true });
  const button = (name) => all('press').find((node) => node.props.accessibilityLabel === name).props;
  assert.equal(button('Zoom out').disabled, true);
  const widths = [];
  while (!button('Zoom in').disabled) {
    await act(async () => button('Zoom in').onPress());
    await paint();
    widths.push(plotWidth());
  }
  assert.deepEqual(widths, [680, 1360, 2720, 5440, 6800]);
  while (!button('Zoom out').disabled) {
    await act(async () => button('Zoom out').onPress());
    await paint();
  }
  assert.equal(plotWidth(), 340);
  assert.equal(document.querySelector('scroll').props.scrollEnabled, false);
  // A chart that scrolls can also show everything.
  await chart({ key: 2, data: Array.from({ length: 80 }, (_unused, index) => index), pointWidth: 20, zoomable: true });
  for (let turn = 0; turn < 3; turn += 1) await act(async () => button('Zoom out').onPress?.());
  assert.equal(plotWidth(), 340);
  for (const other of [{ type: 'pie' }, { type: 'bar', horizontal: true }, { interactive: false }]) {
    await chart({ key: JSON.stringify(other), data: MONTHS, zoomable: true, ...other });
    assert.ok(!byLabel('Zoom in'));
  }
});

test('from right to left the first point is on the right', async () => {
  native.I18nManager.isRTL = true;
  await chart({ data: MONTHS });
  await tap(330);
  assert.equal(spoken(), 'Jan: 10');
  await chart({ type: 'bar', data: MONTHS });
  await tap(20);
  assert.equal(spoken(), 'Apr: 40');
  await chart({ data: Array(500).fill(1), pointWidth: 20 });
  assert.equal(scrolled.pop().x, 10000 - 340);
});

test('a donut shows its total, and what is touched', async () => {
  const picked = [];
  await chart({ type: 'donut', height: 200, data: [{ label: 'A', value: 75 }, { label: 'B', value: 25 }], onPointSelect: (one) => picked.push(one && [one.label, one.share]) });
  assert.ok(texts().includes('Total') && texts().includes('100') && texts().includes('75 (75%)'));
  // The ring is 340 wide and 200 high, with its middle at 170, 100. The hole and the corners are not part of it.
  await tap(170 + 75, 100);
  await tap(170 - 60, 40);
  await tap(170, 100);
  assert.deepEqual(picked, [['A', 0.75], ['B', 0.25], null]);
  await act(async () => all('press')[1].props.onPress());
  assert.equal(spoken(), 'B: 25, 25%');
});

test('a pie of nothing, of one part, and with a rest', async () => {
  await chart({ type: 'pie', data: [{ label: 'A', value: 0 }] });
  assert.equal(all('svg-circle').length, 1);
  await chart({ type: 'pie', data: [{ label: 'A', value: 5 }, { label: 'B', value: 0 }] });
  assert.equal(all('svg-circle').length, 0);
  await chart({ type: 'pie', data: [9, 8, 7, 1, 1, 1], maxSlices: 4, showTable: true });
  assert.ok(texts().includes('Other'));
  await act(async () => all('press')[3].props.onPress());
  assert.equal(spoken(), 'Other: 3, 11.1%');
});

test('a radar chart selects a corner', async () => {
  await chart({ type: 'radar', height: 260, series: TWO });
  await tap(170 + 60, 130);
  assert.equal(spoken(), 'Feb: Europe 20, Asia 10');
  assert.equal(all('svg-circle').length, 2);
});

test('loading, empty and broken', async () => {
  await chart({ data: [], loading: true });
  assert.ok(texts().includes('Loading'));
  await chart({ data: [] });
  assert.ok(texts().includes('No data'));
  await chart({ data: [null, null] });
  assert.ok(texts().includes('No data'));
  await chart({ data: MONTHS, error: 'Offline' });
  assert.deepEqual(texts(), ['Offline']);
  await chart({ data: MONTHS, loading: true, title: 'T' });
  assert.equal(all('busy').length, 1);
  assert.ok(texts().includes('Jan'));
});

test('the table and the summary have the numbers', async () => {
  await chart({ series: TWO, showTable: true, showSummary: true, valuePrefix: '$' });
  assert.ok(byLabel('Feb, Europe: $20, Asia: $10'));
  assert.ok(byLabel('Total: $85') && byLabel('Change: +$30 (+300%)'));
});

test('own formats, tooltips and middles', async () => {
  await chart({ data: MONTHS, formatValue: (value) => `${value}!`, renderTooltip: ({ label, value, format }) => h(native.Text, null, `<${label} ${format(value)}>`) });
  assert.ok(texts().includes('40!'));
  await tap(10);
  assert.ok(texts().includes('<Jan 10!>'));
  await chart({ data: MONTHS, renderTooltip: null });
  await tap(120);
  assert.ok(!texts().includes('<Feb 20>'));
  await chart({ type: 'donut', data: MONTHS, renderCenter: (one) => h(native.Text, null, one ? one.label : 'Touch me') });
  assert.ok(texts().includes('Feb') || texts().includes('Touch me'));
});

test('the app can keep the selection', async () => {
  const picked = [];
  await chart({ data: MONTHS, selectedIndex: 2, onPointSelect: (one) => picked.push(one?.index) });
  assert.equal(spoken(), 'Mar: 15');
  await tap(10);
  assert.deepEqual([picked, spoken()], [[0], 'Mar: 15']);
  await chart({ data: MONTHS, selectedIndex: null });
  assert.equal(spoken(), undefined);
  await chart({ data: MONTHS, selectedIndex: 99 });
  assert.equal(spoken(), undefined);
});

test('the selected point stays selected when others come in before it', async () => {
  await chart({ data: MONTHS });
  await tap(120);
  await chart({ data: [{ label: 'Dec', value: 5 }, ...MONTHS] });
  assert.equal(spoken(), 'Feb: 20');
  await chart({ data: MONTHS.slice(2) });
  assert.equal(spoken(), undefined);
});

test('new numbers move, and the same numbers in a new array do not', async () => {
  // Whether the phone wants less motion is asked once for all charts, and this file answered yes.
  const file = Object.keys(require.cache).filter((name) => name.includes(join('react-native-charts', 'dist')));
  file.forEach((name) => delete require.cache[name]);
  phone.reduced = false;
  const { Chart: Moving } = require(join(__dirname, '..'));
  const render = (values) => show(h(Moving, { type: 'bar', data: values, testID: 'c' }));
  await render([10, 20]);
  assert.equal(bars().length, 0, 'bars start flat');
  await run(1000);
  await run(1200);
  const middle = bars()[0].d;
  await run(2000);
  const end = bars()[0].d;
  assert.notEqual(middle, end);
  frames = [];
  await render([10, 20]);
  assert.equal(frames.length, 0);
  await render([20, 20]);
  assert.equal(bars()[0].d, end, 'the first picture of a change is the old one');
  await run(3000);
  await run(3100);
  await render([5, 20]);
  await run(4000);
  await run(5000);
  assert.equal(frames.filter(Boolean).length, 0);
  assert.notEqual(bars()[0].d, end);
});

test('dark and light, from the phone, the provider and the chart', async () => {
  const line = () => paths().find(({ strokeWidth, fill }) => strokeWidth === 2 && fill === 'none').stroke;
  phone.scheme = 'dark';
  await chart({ data: MONTHS });
  assert.equal(line(), '#338ced');
  await show(h(ChartProvider, { mode: 'light', theme: { palette: ['#111111'], tones: { primary: '#222222' } } }, h(Chart, { data: MONTHS, animated: false })));
  assert.equal(line(), '#111111');
  await show(h(ChartProvider, { theme: { tones: { primary: '#222222' } } }, h(ChartProvider, { theme: { text: '#333333' } }, h(Chart, { series: [{ name: 'a', data: MONTHS, tone: 'primary' }], animated: false }))));
  assert.equal(line(), '#222222');
});

test('sparklines', async () => {
  await show(h(Sparkline, { values: [1, null, 3, 4], accessibilityLabel: 'Rising' }));
  assert.equal(paths().length, 2);
  await show(h(Sparkline, { values: [], type: 'area' }));
  await show(h(Sparkline, { values: [2, -1], type: 'bar' }));
  assert.equal(bars().length, 1);
});

test('any data with any settings gives a drawing without wrong numbers', async () => {
  let state = Number(process.env.SEED ?? 7);
  const random = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
  const one = (list) => list[Math.floor(random() * list.length)];
  const value = () => one([() => null, () => NaN, () => 0, () => random() * 10, () => -random() * 500, () => random() * 1e9, () => random() * 1e-6, () => 7, () => -Infinity])();
  const point = (style) => (index) => style === 'plain' ? value() : { value: value(), ...(style === 'x' ? { x: Math.floor(random() * 50) - 10 } : style === 'date' ? { x: new Date(2026, 0, index, index % 5) } : style === 'mixed' && random() < 0.5 ? null : { label: one(['a', 'b', 'c', '', 'a very long name of something', String(index)]) }), ...(random() < 0.1 ? { tone: 'danger' } : null) };
  const until = Date.now() + Number(process.env.FUZZ ?? 1500);
  for (let turn = 0; turn < 40 || Date.now() < until; turn += 1) {
    const style = one(['plain', 'x', 'date', 'label', 'mixed']);
    phone.width = one([340, 120, 30, 900]);
    phone.fontScale = one([1, 2]);
    native.I18nManager.isRTL = random() < 0.3;
    native.Platform.OS = one(['ios', 'android']);
    const type = one(['line', 'area', 'bar', 'step', 'scatter', 'pie', 'donut', 'radar']);
    const series = Array.from({ length: Math.floor(random() * 4) }, (_unused, index) => ({ name: one(['a', 'b', `s${index}`]), type: random() < 0.3 ? one(['line', 'area', 'bar', 'scatter', 'step']) : undefined, data: Array.from({ length: one([0, 1, 2, 5, 40]) }, (_no, at) => point(style)(at)) }));
    const props = {
      key: random() < 0.3 ? 'same' : turn, type, series, stacked: random() < 0.4, horizontal: random() < 0.2, curve: one(['linear', 'smooth']), showValues: random() < 0.5, showTable: random() < 0.2, showSummary: random() < 0.3, pointWidth: one([undefined, 30, 200]),
      height: one([undefined, 60, 300]), domain: one([undefined, undefined, { min: 0 }, { max: 5 }, { min: 3, max: 3 }, { min: -10, max: 10 }]), referenceLines: random() < 0.2 ? [{ value: 12, label: 'Goal' }] : undefined, axis: one(['both', 'x', 'y', 'none']), selectedIndex: one([undefined, undefined, 0, 3]), startAt: one(['start', 'end']), zoomable: random() < 0.4,
    };
    const why = `turn ${turn} of seed ${process.env.SEED ?? 7}: ${JSON.stringify(props)}`;
    await chart(props);
    const check = () => {
      for (const node of all('*')) {
        if (!node.props) continue;
        for (const [name, prop] of Object.entries(node.props)) if (['string', 'number'].includes(typeof prop) && !name.startsWith('accessibility')) assert.doesNotMatch(String(prop), /NaN|Infinity|undefined/, `${name} ${why}`);
        for (const [name, prop] of Object.entries(flat(node.props.style))) if (typeof prop === 'number') assert.ok(Number.isFinite(prop) && !(/^(width|height|maxWidth)$/.test(name) && prop < 0), `${name}: ${prop} ${why}`);
      }
      for (const text of texts()) assert.doesNotMatch(text, /NaN|Infinity|undefined|null/, why);
    };
    check();
    if (plot()?.props.onAccessibilityAction) {
      for (const action of ['increment', 'increment', 'decrement']) await step(action);
      if (props.pointWidth && document.querySelector('scroll')?.props.onScroll) await act(async () => document.querySelector('scroll').props.onScroll({ nativeEvent: { contentOffset: { x: random() * 900, y: 0 } } }));
      const inside = document.querySelector('[data-id="c"] scroll view')?.props ?? surface();
      await act(async () => {
        const at = touch(random() * 400, random() * 200);
        inside.onTouchStart(at);
        inside.onTouchEnd(at);
      });
      check();
      const zoom = byLabel(one(['Zoom in', 'Zoom out']));
      if (zoom && !zoom.props.disabled) await act(async () => zoom.props.onPress());
      if (random() < 0.5) await paint();
      check();
    }
  }
});
