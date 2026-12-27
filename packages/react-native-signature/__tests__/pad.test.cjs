// Runs the built package as an app gets it, with stand-ins for the native libraries in jsdom. Every view is an element that
// keeps its props, and a finger is played by calling its handlers.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { afterEach, beforeEach, test } = require('node:test');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
globalThis.navigator ??= window.navigator;
let frames = [];
globalThis.requestAnimationFrame = (run) => frames.push(run);
globalThis.cancelAnimationFrame = (id) => (frames[id - 1] = null);
const React = require('react');
const { act } = require('react-dom/test-utils');
const { createRoot } = require('react-dom/client');
const h = React.createElement;

const phone = { scheme: 'light', width: 300 };
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
const element = (tag) =>
  function Native({ children, ...props }) {
    const ref = React.useRef(null);
    React.useLayoutEffect(() => {
      ref.current.props = props;
    });
    React.useEffect(() => {
      props.onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: phone.width, height: flat(props.style).height ?? 500 } } });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return h(tag, { ref }, children);
  };
const painted = [];
class Svg extends React.Component {
  toDataURL(done, options) {
    painted.push({ props: this.props, options });
    done('QUJD\n');
  }
  render() {
    return h(element.svg, this.props);
  }
}
element.svg = element('svg');
let cleared = 0;
class TextInput extends React.Component {
  clear() {
    cleared++;
  }
  render() {
    return h(element.input, this.props);
  }
}
element.input = element('input');
// The scroller that holds the page still on iOS.
let scrolled;
class ScrollView extends React.Component {
  componentDidMount() {
    scrolled = this.props.contentOffset;
  }
  scrollTo({ x, y }) {
    scrolled = { x, y };
    this.props.onScroll({ nativeEvent: { contentOffset: scrolled } });
  }
  render() {
    return h(element.scroll, this.props);
  }
}
element.scroll = element('scroll');
const OS = process.env.PAD_OS ?? 'ios';
const native = {
  ScrollView,
  View: element('view'), Text: element('text'), TextInput, Pressable: element('press'),
  Platform: { OS }, PixelRatio: { get: () => 2 }, useColorScheme: () => phone.scheme,
};
const svg = { __esModule: true, default: Svg, G: element('svg-g'), Path: element('svg-path'), Rect: element('svg-rect'), Text: element('svg-text') };
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'react-native') return native;
  if (request === 'react-native-svg') return svg;
  return load.call(this, request, ...rest);
};
const { Signature, SignaturePad, darkTheme, isEmpty } = require(join(__dirname, '..'));

let root;
let errors;
let pad;
const reportError = console.error;
beforeEach(() => {
  errors = [];
  console.error = (...words) => errors.push(words.join(' '));
  Object.assign(phone, { scheme: 'light', width: 300 });
  frames = [];
  painted.length = 0;
  scrolled = { x: 0, y: 0 };
  pad = React.createRef();
  root = createRoot(document.getElementById('root'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  console.error = reportError;
  // React does not know the names of these elements.
  assert.deepEqual(errors.filter((error) => !/is unrecognized in this browser|ReactDOMTestUtils.act/.test(error)), []);
});

const all = (tag) => [...document.querySelectorAll(tag)];
const show = (props = {}) => act(async () => root.render(h(SignaturePad, { ref: pad, testID: 'pad', ...props })));
const surface = () => all('view').find((view) => view.props.testID === 'pad-surface').props;
const finger = () => {
  const { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel } = surface();
  return { start: onTouchStart, move: onTouchMove, end: onTouchEnd, release() {}, cancel: onTouchCancel };
};
const spoken = () => all('view').find((view) => view.props.accessibilityRole === 'image').props;
const button = (label) => all('press').find((press) => press.textContent === label);
const press = (label) => act(async () => button(label).props.onPress());
const draw = () => act(async () => frames.splice(0).forEach((run) => run?.(0)));
const paths = () => all('svg-path');
const strokes = () => pad.current.getDrawing().strokes;
const touch = (x, y, identifier = 1) => ({ identifier, locationX: x + scrolled.x, locationY: y + scrolled.y, pageX: x + 20, pageY: y + 100 });
const event = (changed, touches) => ({ nativeEvent: { ...changed, changedTouches: [changed], touches } });
const down = (x, y, id) => act(async () => finger().start(event(touch(x, y, id), [touch(x, y, id)])));
const move = (x, y, id) => act(async () => finger().move(event({ ...touch(x, y, id), locationX: 3, locationY: 3 }, [touch(x, y, id)])));
const up = (x, y, id) => act(async () => {
  finger().end(event(touch(x, y, id), []));
  finger().release(event(touch(x, y, id), []));
});
const swipe = async (...points) => {
  await down(...points[0]);
  for (const point of points.slice(1)) await move(...point);
  await up(...points.at(-1));
};

test('draws what the finger does, and tells once it is lifted', async () => {
  const calls = [];
  await show({ onBegin: () => calls.push('begin'), onEnd: () => calls.push('end'), onChange: (drawing) => calls.push(drawing.strokes.length) });
  assert.equal(all('text').find((text) => text.textContent === 'Sign here').props.style.opacity, 1);
  await down(20, 50);
  await move(60, 60);
  await move(120, 40);
  await draw();
  assert.equal(paths().length, 1, 'seen while the finger is down');
  assert.deepEqual(calls, ['begin']);
  await up(150, 50);
  assert.deepEqual(calls, ['begin', 1, 'end']);
  const { width, height, strokes: [stroke] } = pad.current.getDrawing();
  assert.deepEqual([width, height], [300, 200]);
  // Measured on the page: `locationX` jumps to another view on Android.
  assert.deepEqual([0, 4, 8, 12].map((i) => stroke.points.slice(i, i + 2)), [[20, 50], [60, 60], [120, 40], [150, 50]]);
  assert.equal(all('text').find((text) => text.textContent === 'Sign here').props.style.opacity, 0);
  assert.equal(spoken().accessibilityValue.text, 'Signed');
});

test('a tap is a dot', async () => {
  await show({ onDone() {} });
  await swipe([40, 40]);
  assert.equal(strokes()[0].points.length, 4);
  assert.equal(button('Done').props.disabled, true, 'which is no signature');
});

test('a second finger neither draws nor ends the line', async () => {
  await show();
  await down(20, 50, 1);
  await act(async () => finger().move(event(touch(200, 150, 2), [touch(20, 50, 1), touch(200, 150, 2)])));
  await act(async () => finger().end(event(touch(200, 150, 2), [touch(20, 50, 1)])));
  await move(90, 50, 1);
  await up(100, 50, 1);
  assert.equal(strokes().length, 1);
  assert.deepEqual([strokes()[0].points[0], strokes()[0].points.at(-4)], [20, 100]);
});

test('undo, redo and clear', async () => {
  await show({ controls: ['undo', 'redo', 'clear'] });
  assert.ok(['Undo', 'Redo', 'Clear'].every((label) => button(label).props.disabled));
  await swipe([10, 10], [100, 10]);
  await swipe([10, 60], [100, 60]);
  await press('Undo');
  assert.equal(strokes().length, 1);
  await press('Redo');
  assert.equal(strokes().length, 2);
  await press('Clear');
  assert.ok(pad.current.isEmpty());
  await press('Undo');
  assert.equal(strokes().length, 2, 'clearing can be undone');
  await press('Undo');
  await swipe([10, 90], [100, 90]);
  assert.equal(button('Redo').props.disabled, true);
  await act(async () => spoken().onAccessibilityAction({ nativeEvent: { actionName: 'clear' } }));
  assert.ok(pad.current.isEmpty());
});

test('the signature stays when the phone is turned', async () => {
  await show();
  await swipe([0, 100], [300, 100]);
  const before = pad.current.getDrawing();
  const area = all('view').find((view) => view.props.onLayout).props;
  const turn = (width, height) => act(async () => area.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height } } }));
  await turn(600, 200);
  assert.equal(pad.current.getDrawing(), before, 'turning alone changes nothing');
  assert.ok(all('svg-g').some((g) => g.props.transform === 'translate(150 0) scale(1)'), 'in the middle');
  await swipe([0, 20], [600, 20]);
  assert.deepEqual([pad.current.getDrawing().width, strokes().length], [600, 2]);
  assert.deepEqual(strokes()[0].points.slice(0, 2), [150, 100], 'where it was seen');
  await press('Undo');
  assert.equal(pad.current.getDrawing(), before);
});

test('a line does not go on when the pad changes under the finger', async () => {
  await show();
  await down(10, 10);
  await move(100, 10);
  await act(async () => all('view').find((view) => view.props.onLayout).props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 200, height: 200 } } }));
  assert.equal(strokes().length, 1);
  await move(150, 10);
  await up(150, 10);
  assert.equal(strokes().length, 1);
});

test('rubs out as one step', async () => {
  let told = 0;
  await show({ controls: ['pen', 'eraser', 'undo'], onChange: () => told++ });
  await swipe([10, 100], [290, 100]);
  await press('Eraser');
  assert.equal(button('Eraser').props.accessibilityState.selected, true);
  await swipe([100, 20], [100, 180]);
  assert.equal(strokes().length, 2);
  assert.equal(told, 2);
  await swipe([200, 20], [200, 60]);
  assert.equal(told, 2, 'nothing was there');
  await press('Undo');
  assert.equal(strokes().length, 1);
});

test('marker, colors and widths', async () => {
  await show({ controls: ['pen', 'marker'], colors: ['#111111', '#1d4ed8'], penWidth: 5 });
  await swipe([10, 10], [100, 10]);
  assert.deepEqual([strokes()[0].color, strokes()[0].points[2], strokes()[0].opacity], ['#111111', 5, undefined]);
  await act(async () => all('press').find((each) => each.props.accessibilityLabel === 'Color 2').props.onPress());
  await press('Marker');
  await swipe([10, 60], [100, 60]);
  assert.deepEqual([strokes()[1].color, strokes()[1].points[2], strokes()[1].opacity], ['#1d4ed8', 16, 0.4]);
});

test('without a color the ink follows the theme on the screen and is black in a file', async () => {
  phone.scheme = 'dark';
  await show();
  await swipe([10, 10], [200, 90]);
  assert.equal(paths()[0].props.fill, darkTheme.ink);
  assert.match(pad.current.toSvg(), /fill="#000000"/);
  assert.match(await pad.current.toPng({ trim: true }), /^data:image\/png;base64,/);
});

test('turned a quarter: along the long side', async () => {
  await show({ rotated: true, controls: ['undo', 'type'] });
  assert.equal(button('Type'), undefined);
  // The pad is 300 wide and 500 high: from top to bottom is from left to right.
  await swipe([200, 10], [200, 490]);
  const drawing = pad.current.getDrawing();
  assert.deepEqual([drawing.width, drawing.height], [500, 300]);
  assert.deepEqual([drawing.strokes[0].points.slice(0, 2), drawing.strokes[0].points.slice(-4, -2)], [[10, 100], [490, 100]]);
  assert.ok(all('svg-g').some((g) => g.props.transform === 'matrix(0 1 -1 0 300 0)'));
});

test('a name can be typed in place of drawing', async () => {
  const names = [];
  await show({ controls: ['type', 'undo', 'clear'], onChange: (drawing) => names.push(drawing.typed?.text), onDone() {} });
  await swipe([10, 10], [200, 10]);
  await press('Type');
  assert.equal(surface().onStartShouldSetResponder(), false);
  const input = () => all('input')[0].props;
  for (const text of ['A', 'An', 'Ana']) await act(async () => input().onChangeText(text));
  assert.deepEqual(names, [undefined, 'A', 'An', 'Ana']);
  assert.equal(input().value, undefined, 'the text is not written back while someone types');
  assert.equal(all('svg-text')[0].textContent, 'Ana');
  assert.equal(all('svg-text')[0].props.fontFamily, OS === 'ios' ? 'Snell Roundhand' : 'cursive');
  assert.equal(spoken().accessibilityValue.text, 'Typed: Ana');
  assert.equal(button('Done').props.disabled, false);
  let data;
  await act(async () => void pad.current.toPng({ width: 600, background: '#ffffff' }).then((got) => (data = got)));
  await draw();
  await draw();
  assert.equal(data, 'data:image/png;base64,QUJD');
  assert.deepEqual([painted[0].props.width, painted[0].props.height], [300, 200], '600 pixels at 2 for each point');
  assert.deepEqual(painted[0].options, OS === 'ios' ? undefined : { width: 600, height: 400 });
  await press('Undo');
  assert.equal(strokes().length, 1, 'all typing is one step');
  assert.equal(all('input').length, 0);
});

test('a typed name that is changed from outside', async () => {
  const typed = (text) => ({ width: 300, height: 200, strokes: [], typed: { text } });
  let value = typed('Ana');
  const props = { controls: ['type', 'clear'], onChange: (next) => (value = next) };
  await show({ ...props, value });
  await press('Type');
  const input = () => all('input')[0].props;
  assert.equal(input().defaultValue, 'Ana');
  await act(async () => input().onChangeText('Anab'));
  await show({ ...props, value });
  assert.equal(all('svg-text')[0].textContent, 'Anab');
  cleared = 0;
  await press('Clear');
  await show({ ...props, value });
  assert.equal(cleared, 1);
  assert.equal(all('svg-text').length, 0);
});

test('a picture that is asked for does not hang when the pad goes away', async () => {
  await show({ defaultValue: { width: 300, height: 200, strokes: [], typed: { text: 'Ana' } } });
  let data = 'waiting';
  await act(async () => void pad.current.toPng().then((got) => (data = got)));
  await act(async () => root.render(null));
  assert.equal(data, null);
  assert.equal(painted.length, 0);
});

test('shows a value from outside, and forgets the steps before it', async () => {
  const saved = { width: 100, height: 50, strokes: [{ points: [10, 10, 2, 0, 90, 40, 2, 16] }] };
  const changes = [];
  const props = { onChange: (drawing) => changes.push(drawing) };
  await show({ ...props, value: saved });
  assert.equal(paths().length, 1);
  assert.equal(all('svg-g').at(-1).props.transform, 'translate(0 25) scale(3)');
  await swipe([10, 150], [200, 150]);
  await show({ ...props, value: changes[0] });
  assert.equal(button('Undo').props.disabled, false, 'what it told itself is not from outside');
  await show({ ...props, value: null });
  assert.ok(pad.current.isEmpty());
  assert.equal(button('Undo').props.disabled, true);
  assert.equal(changes.length, 1);
});

test('disabled', async () => {
  const value = { width: 300, height: 200, strokes: [{ points: [10, 10, 2, 0, 90, 40, 2, 16] }] };
  await show({ value, disabled: true, colors: ['#000000'], onDone() {} });
  assert.equal(surface().onStartShouldSetResponder(), false);
  await down(10, 10);
  await up(90, 90);
  assert.equal(strokes().length, 1, 'nothing is drawn');
  assert.deepEqual(spoken().accessibilityActions, []);
  assert.ok(all('press').every((each) => each.props.disabled));
});

test('hands the finger to nobody, such as a scrolling page', async () => {
  await show();
  assert.equal(surface().onResponderTerminationRequest(), false);
  await down(10, 10);
  await move(100, 10);
  await act(async () => finger().end(event(touch(100, 10), [])));
  assert.equal(surface().onResponderGrant(), true, 'needed on Android');
  const { nestedScrollEnabled, pointerEvents } = all('scroll')[0].props;
  assert.deepEqual([nestedScrollEnabled, pointerEvents], [true, OS === 'ios' ? 'auto' : 'box-only']);
  await down(100, 10);
  await act(async () => finger().cancel(event(touch(100, 10), [])));
  assert.equal(strokes().length, 2, 'and if the system takes it, the line is kept');
});

test('on iOS the finger moves a scroller of the pad, not the page', { skip: OS !== 'ios' }, async () => {
  await show();
  const scroller = () => all('scroll')[0].props;
  assert.deepEqual(scroller().contentOffset, { x: 3000, y: 3000 });
  assert.deepEqual(scroller().contentContainerStyle, { width: 6300, height: 6200 }, 'room on every side');
  const wait = () => new Promise((done) => setTimeout(done, 100));
  const scroll = (x, y) => {
    scrolled = { x, y };
    scroller().onScroll({ nativeEvent: { contentOffset: scrolled } });
  };
  await down(20, 50);
  await act(async () => scroll(2940, 2990));
  scroller().onMomentumScrollEnd();
  await wait();
  assert.deepEqual(scrolled, { x: 2940, y: 2990 }, 'left alone below a finger');
  await move(80, 60);
  await up(80, 60);
  scroller().onScrollEndDrag();
  scroller().onMomentumScrollBegin();
  await wait();
  assert.deepEqual(scrolled, { x: 2940, y: 2990 }, 'and while it still moves');
  scroller().onMomentumScrollEnd();
  await wait();
  assert.deepEqual(scrolled, { x: 3000, y: 3000 }, 'and put back after it');
  // One that begins before it is back.
  scroll(2990, 2980);
  await down(40, 70);
  await up(90, 70);
  assert.deepEqual(strokes().map(({ points }) => points.slice(0, 2)), [[20, 50], [40, 70]]);
  await show({ disabled: true });
  assert.equal(scroller().scrollEnabled, false, 'a pad that is off lets the page scroll');
});

test('Signature shows a drawing at any size', async () => {
  const drawing = { width: 100, height: 50, strokes: [{ points: [10, 10, 2, 0, 90, 40, 2, 16] }] };
  await act(async () => root.render(h(Signature, { drawing, trim: true, color: '#1d4ed8', testID: 'shown' })));
  assert.equal(all('svg')[0].props.viewBox, '5 5 90 40');
  assert.equal(paths()[0].props.fill, '#1d4ed8');
  assert.ok(Math.abs(flat(all('view')[0].props.style).aspectRatio - 90 / 40) < 1e-9);
  assert.equal(flat(all('view')[0].props.style).maxWidth, '100%');
  const upright = { width: 100, height: 100, strokes: [{ points: [50, 5, 2, 0, 50, 95, 2, 16] }] };
  await act(async () => root.render(h(Signature, { drawing: upright, trim: true })));
  assert.equal(flat(all('view')[0].props.style).aspectRatio, 0.5, 'one upright line does not fill the page');
  await act(async () => root.render(h(Signature, { drawing: null })));
  assert.equal(all('svg').length, 0);
  assert.ok(isEmpty(null));
});
