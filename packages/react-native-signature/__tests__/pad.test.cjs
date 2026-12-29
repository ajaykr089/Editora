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
let putAway = 0;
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
const alerts = [];
const backs = [];
const Modal = ({ visible, ...props }) => (visible ? h(element.modal, props) : null);
element.modal = element('modal');
const OS = process.env.PAD_OS ?? 'ios';
const native = {
  ScrollView, Modal, KeyboardAvoidingView: element('keyboard'), Image: element('photo'), Alert: { alert: (...words) => alerts.push(words) }, Keyboard: { dismiss: () => void putAway++ },
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }),
  View: element('view'), Text: element('text'), TextInput, Pressable: element('press'),
  Platform: { OS }, I18nManager: { isRTL: false },
  BackHandler: { addEventListener: (name, run) => (backs.push(run), { remove: () => backs.splice(backs.indexOf(run), 1) }) }, PixelRatio: { get: () => 2 }, useColorScheme: () => phone.scheme,
};
const svg = { __esModule: true, default: Svg, Circle: element('svg-circle'), Image: element('svg-image'), G: element('svg-g'), ForeignObject: element('svg-foreign'), Path: element('svg-path'), Rect: element('svg-rect'), Text: element('svg-text') };
const load = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'react-native') return native;
  if (request === 'react-native-svg') return svg;
  return load.call(this, request, ...rest);
};
const { Signature, SignatureField, SignaturePad, darkTheme, isEmpty, isStrayBack } = require(join(__dirname, '..'));

let root;
let errors;
let pad;
const reportError = console.error;
beforeEach(() => {
  errors = [];
  console.error = (...words) => errors.push(words.join(' '));
  Object.assign(phone, { scheme: 'light', width: 300 });
  alerts.length = 0;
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
// What holds the finger, and what is told of it. On Android those are two views.
const holder = (id = 'pad') => all('view').concat(all('text')).find((view) => view.props.testID === `${id}-surface`);
const surface = (id) => ({ ...holder(id)?.props });
const touched = (id) => (OS === 'ios' ? holder(id) : all('view').find((view) => view.props.onTouchStart)).props;
const finger = () => {
  const { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel } = touched();
  return { start: onTouchStart, move: onTouchMove, end: onTouchEnd, release() {}, cancel: onTouchCancel };
};
const spoken = () => all('view').find((view) => view.props.accessibilityRole === 'image').props;
const button = (label) => all('press').find((press) => (press.textContent || press.props.accessibilityLabel) === label);
const field = () => all('input').find((input) => input.props.testID === 'pad-name')?.props;
const press = (label) => act(async () => button(label).props.onPress());
const draw = () => act(async () => frames.splice(0).forEach((run) => run?.(0)));
const paths = () => all('svg-path').filter((path) => path.props.fill !== 'none');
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
  // The pad is 300 wide and 500 high: from top to bottom is from left to right.
  await swipe([200, 10], [200, 490]);
  const drawing = pad.current.getDrawing();
  assert.deepEqual([drawing.width, drawing.height], [500, 300]);
  assert.deepEqual([drawing.strokes[0].points.slice(0, 2), drawing.strokes[0].points.slice(-4, -2)], [[10, 100], [490, 100]]);
  assert.ok(all('svg-g').some((g) => g.props.transform === 'matrix(0 1 -1 0 300 0)'));
  await press('Type');
  // An explicit one: iOS keeps the old turn when the prop goes away.
  assert.ok(all('svg-g').some((g) => g.props.transform === 'matrix(1 0 0 1 0 0)'), 'upright for the keyboard');
  await press('Draw');
  assert.ok(all('svg-g').some((g) => g.props.transform === 'matrix(0 1 -1 0 300 0)'));
});

test('a name can be typed in place of drawing', async () => {
  const names = [];
  await show({ controls: ['type', 'undo', 'clear'], onChange: (drawing) => names.push(drawing.typed?.text), onDone() {} });
  await swipe([10, 10], [200, 10]);
  await press('Type');
  assert.ok(!surface().onStartShouldSetResponder?.());
  const input = () => field();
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
  assert.equal(field(), undefined);
});

test('a typed name that is changed from outside', async () => {
  const typed = (text) => ({ width: 300, height: 200, strokes: [], typed: { text } });
  let value = typed('Ana');
  const props = { controls: ['type', 'clear'], onChange: (next) => (value = next) };
  await show({ ...props, value });
  assert.ok(button('Draw'), 'a typed name opens with its field');
  const input = () => field();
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
  assert.ok(!surface().onStartShouldSetResponder?.());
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
  assert.equal(surface().onResponderGrant, undefined, 'the end of a block could come during the next stroke');
  if (OS === 'android') {
    const shield = all('input')[0].props;
    assert.ok(shield.multiline && shield.defaultValue.length > 50, 'a field that can be scrolled holds off what is around it');
    assert.ok(!holder().contains(all('input')[0]), 'which is not in the view that has the finger');
    assert.deepEqual([shield.editable, shield.focusable, shield.importantForAccessibility], [false, false, 'no-hide-descendants']);
    await show({ disabled: true });
    assert.equal(all('input').length, 0, 'not while the pad is off');
    await show();
  }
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
  scroller().onMomentumScrollBegin();
  await wait();
  assert.deepEqual(scrolled, { x: 2940, y: 2990 }, 'left alone below a finger');
  await move(80, 60);
  await up(80, 60);
  scroller().onScrollEndDrag();
  scroller().onMomentumScrollBegin();
  // While it glides, the page around the pad takes the finger from buttons.
  await new Promise((done) => setTimeout(done, 40));
  assert.deepEqual(scrolled, { x: 3000, y: 3000 }, 'and put back at once, not after half a second of gliding');
  // One that begins before it is back.
  scroll(2990, 2980);
  await down(40, 70);
  await up(90, 70);
  assert.deepEqual(strokes().map(({ points }) => points.slice(0, 2)), [[20, 50], [40, 70]]);
  await show({ disabled: true });
  assert.equal(scroller().scrollEnabled, false, 'a pad that is off lets the page scroll');
});

test('the pressure of a pen makes the line thicker', async () => {
  await show({ penWidth: [1, 5] });
  const pressed = (x, force) => event({ ...touch(x, 50), force }, [{ ...touch(x, 50), force }]);
  await act(async () => finger().start(pressed(10, 0.1)));
  for (let x = 20; x < 200; x += 10) await act(async () => finger().move(pressed(x, x < 100 ? 0.02 : 0.8)));
  await up(200, 50);
  const width = (x) => strokes()[0].points[strokes()[0].points.findIndex((value, i) => i % 4 === 0 && value === x) + 2];
  assert.ok(width(90) < 2 && width(190) > 4.5, `${width(90)} ${width(190)}`);
});

test('shows how large the eraser is while it rubs', async () => {
  await show({ controls: ['eraser'], eraserWidth: 30 });
  await press('Eraser');
  await down(40, 60);
  await draw();
  const { cx, cy, r } = all('svg-circle')[0].props;
  assert.deepEqual([cx, cy, r], [40, 60, 15]);
  await up(40, 60);
  assert.equal(all('svg-circle').length, 0);
});

test('one tap is enough while a page around the pad keeps it, to close the keyboard', async () => {
  let done = 0;
  await show({ defaultValue: { width: 300, height: 200, strokes: [], typed: { text: 'Ana' } }, onDone: () => done++ });
  const tap = (from, to, heard) => act(async () => {
    const { onPress, onPressIn, onTouchStart, onTouchEnd } = button('Done').props;
    if (heard) onPressIn();
    onTouchStart(event(touch(from, 5), []));
    if (heard) onPress();
    onTouchEnd(event(touch(to, 5), []));
  });
  await tap(10, 12, true);
  assert.equal(done, 1, 'not twice');
  await tap(10, 12, false);
  assert.equal(done, 2);
  await tap(10, 60, false);
  assert.equal(done, 2, 'a swipe is no tap');
});

test('a photo to draw on is in the picture', async () => {
  await show({ photo: { uri: 'file:///form.jpg' }, controls: ['undo'] });
  assert.ok(!surface().onStartShouldSetResponder?.(), 'not before it is there');
  const pads = () => all('view').find((view) => view.props.testID === 'pad').props;
  await act(async () => {
    pads().onLayout({ nativeEvent: { layout: { width: 302, height: 200 } } });
    all('photo')[0].props.onLoad({ nativeEvent: { source: { width: 1500, height: 2000 } } });
  });
  const area = all('view').find((view) => view.props.onLayout && view.props.testID !== 'pad').props;
  assert.deepEqual([flat(area.style).width, flat(area.style).height], [300, 400], 'the pad has its shape');
  await act(async () => area.onLayout({ nativeEvent: { layout: { width: 300, height: 400 } } }));
  assert.equal(await pad.current.toPng(), null, 'nothing drawn');
  await swipe([10, 10], [200, 300]);
  let data;
  await act(async () => void pad.current.toPng({ width: 900, trim: true }).then((got) => (data = got)));
  for (let i = 0; i < 3; i++) await draw();
  assert.equal(data, undefined, 'waits for the photo');
  if (OS === 'ios') await act(async () => all('svg-image')[0].props.onLoad());
  else {
    const image = all('photo')[1].props;
    assert.equal(image.resizeMethod, 'resize', 'read only as large as it is needed');
    assert.deepEqual(image.style, { width: 450, height: 600 });
    await act(async () => image.onLoad());
  }
  for (let i = 0; i < 3; i++) await draw();
  assert.equal(data, 'data:image/png;base64,QUJD');
  assert.deepEqual([painted[0].props.width, painted[0].props.height, painted[0].props.viewBox], [450, 600, '0 0 300 400']);
  assert.match(pad.current.toSvg(), /<path/);
  if (OS === 'android') {
    let failed;
    await act(async () => void pad.current.toPng().catch((error) => (failed = error)));
    await act(async () => all('photo')[1].props.onError());
    assert.match(failed.message, /could not be loaded/);
  }
  await act(async () => all('photo')[0].props.onError());
  assert.match(document.body.textContent, /could not be loaded/);
});

test('a typed name is trimmed too', async () => {
  await show({ defaultValue: { width: 300, height: 200, strokes: [], typed: { text: 'Ana' } } });
  await act(async () => void pad.current.toPng({ trim: true }));
  await draw();
  await draw();
  const [x, y, width, height] = painted[0].props.viewBox.split(' ').map(Number);
  assert.ok(x > 20 && y > 20 && width < 260 && height < 170, painted[0].props.viewBox);
});

test('a field and a shown signature give a picture, also of a typed name', async () => {
  const typed = { width: 300, height: 200, strokes: [], typed: { text: 'Ana' } };
  for (const [Shown, props] of [[SignatureField, { value: typed, onChange() {} }], [Signature, { drawing: typed }]]) {
    painted.length = 0;
    const shown = React.createRef();
    await act(async () => root.render(h(Shown, { ref: shown, ...props })));
    let picture;
    await act(async () => void shown.current.toPng({ trim: true }).then((data) => (picture = data)));
    await draw();
    await draw();
    assert.equal(picture, 'data:image/png;base64,QUJD');
    assert.equal(painted.length, 1);
    await act(async () => root.render(h(Shown, { ref: shown, ...props, value: null, drawing: null })));
    assert.equal(await shown.current.toPng(), null);
  }
});

test('a field opens a pad as large as the screen, and gives back what was signed', async () => {
  const given = [];
  let props = { testID: 'field', label: 'Your signature', value: null, onChange: (drawing) => given.push(drawing) };
  const field = (more) => act(async () => root.render(h(SignatureField, (props = { ...props, ...more }))));
  const named = (id) => all('press').find((each) => each.props.testID === id);
  const finger = () => touched('field-pad');
  const sign = async (y) => {
    await act(async () => finger().onTouchStart(event(touch(150, y), [touch(150, y)])));
    await act(async () => finger().onTouchEnd(event(touch(150, y + 300), [])));
  };
  await field({ error: 'Please sign' });
  assert.equal(all('modal').length, 0);
  assert.equal(named('field-open').props.accessibilityHint, 'Please sign');
  await act(async () => named('field-open').props.onPress());
  assert.equal(putAway, 1, 'the keyboard of another field does not come back afterwards');
  await press('Cancel');
  assert.equal(all('modal').length, 0, 'nothing was drawn, so nothing is asked');
  await act(async () => named('field-open').props.onPress());
  await sign(20);
  await act(async () => all('modal')[0].props.onRequestClose());
  assert.equal(all('modal').length, 1, 'a swipe back does not lose it');
  assert.equal(alerts[0][0], 'Discard what you signed?');
  assert.equal(alerts[0][3].userInterfaceStyle, 'light');
  await press('Done');
  assert.equal(all('modal').length, 0);
  assert.equal(given[0].strokes.length, 1);
  await field({ value: given[0], error: undefined });
  assert.equal(named('field-open').props.accessibilityValue.text, 'Signed');
  await act(async () => named('field-open').props.onPress());
  await sign(100);
  await press('Cancel');
  await act(async () => alerts[1][2][1].onPress());
  assert.equal(all('modal').length, 0);
  assert.equal(given.length, 1, 'discarded');
  await act(async () => named('field-remove').props.onPress());
  assert.equal(given[1], null);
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

test('a line from the edge of an Android screen does not leave the screen', { skip: OS !== 'android' }, async () => {
  await show();
  const taken = async () => {
    await down(2, 50);
    await act(async () => finger().cancel(event(touch(60, 50), [])));
  };
  await down(100, 50);
  await act(async () => finger().cancel(event(touch(160, 50), [])));
  assert.equal(backs.length, 0, 'only from the edge');
  // Asked last to first, as the phone does.
  const back = () => backs.length > 0 && backs[backs.length - 1]();
  assert.equal(back(), false, 'the pad does not listen before');
  await taken();
  assert.equal(back(), true);
  assert.equal(backs.length, 0);
  await taken();
  assert.equal(back(), false, 'the second in a row is meant');
  await taken();
  assert.equal(back(), true);
  await swipe([50, 50], [120, 90]);
  await taken();
  assert.equal(back(), true, 'not in a row, there was a line in between');
  assert.equal(isStrayBack(), false, 'only once');
  assert.deepEqual(strokes().map(({ points }) => points[0]), [100, 50], 'what the swipes left behind is gone');
});

test('nor does it close the field', { skip: OS !== 'android' }, async () => {
  await act(async () => root.render(h(SignatureField, { onChange() {}, testID: 'field' })));
  await act(async () => all('press').find((one) => one.props.testID === 'field-open').props.onPress());
  const area = all('view').find((view) => view.props.onLayout && !view.props.testID).props;
  await act(async () => area.onLayout({ nativeEvent: { layout: { width: 300, height: 600 } } }));
  const held = touched('field-pad');
  await act(async () => held.onTouchStart(event(touch(50, 50), [touch(50, 50)])));
  await act(async () => touched('field-pad').onTouchEnd(event(touch(120, 90), [])));
  await act(async () => touched('field-pad').onTouchStart(event(touch(2, 50), [touch(2, 50)])));
  await act(async () => touched('field-pad').onTouchCancel(event(touch(60, 50), [])));
  await act(async () => void all('modal')[0].props.onRequestClose());
  assert.equal(alerts.length, 0);
  await act(async () => void all('modal')[0].props.onRequestClose());
  assert.equal(alerts.length, 1, 'a real one asks');
});
