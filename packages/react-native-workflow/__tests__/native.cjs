// The built components in a browser page, with stand-ins for React Native.
const Module = require('node:module');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
if (typeof navigator === 'undefined') globalThis.navigator = window.navigator; // Before Node 21.
globalThis.requestAnimationFrame = (run) => setTimeout(run, 1);
globalThis.cancelAnimationFrame = clearTimeout;
const React = require('react');
const { createRoot } = require('react-dom/client');
const { createElement: h } = React;
const act = React.act ?? require('react-dom/test-utils').act;

const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
const views = []; // What was drawn since it was emptied: [name, style].
const now = { surface: null };
const said = [];
const View = React.forwardRef(({ children, style, onLayout, ...props }, ref) => {
  const look = flat(style);
  if (props.onResponderGrant && props.testID !== 'workflow-minimap') now.surface = props;
  views.push([props.accessibilityLabel, look]);
  React.useLayoutEffect(() => onLayout?.({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } } }), []);
  const own = React.useRef(null);
  React.useLayoutEffect(() => { own.current.reader = props; own.current.look = look; own.current.layout = (layout) => onLayout?.({ nativeEvent: { layout } }); own.current.scrollTo = (to) => scrolled.push(to); });
  React.useImperativeHandle(ref, () => own.current);
  return h('div', { ref: own, 'aria-label': props.accessibilityLabel, 'aria-selected': props.accessibilityState?.selected, 'data-testid': props.testID, role: props.accessibilityRole }, children);
});
const animated = [];
class Value {
  constructor(value) { this.now = value; this.on = new Map(); animated.push(this); }
  setValue(value) { this.now = value; }
  stopAnimation(done) { clearTimeout(this.timer); done?.(this.now); }
  addListener(run) { const id = String(this.on.size); this.on.set(id, run); return id; }
  removeListener(id) { this.on.delete(id); }
}
/** What is worked out from other values, when it is asked for. */
const get = (value) => (typeof value === 'number' ? value : value.of ? value.of() : value.now);
const math = (run) => (a, b) => ({ of: () => run(get(a), get(b)) });
const Pressable = React.forwardRef(({ children, onPress, disabled, style, accessibilityLabel, accessibilityHint, accessibilityRole, accessibilityState, testID }, ref) =>
  h('button', { ref, onClick: onPress, disabled, role: ['switch', 'radio'].includes(accessibilityRole) ? accessibilityRole : undefined, 'aria-label': accessibilityLabel, 'aria-description': accessibilityHint, 'aria-pressed': accessibilityState?.selected, 'aria-checked': accessibilityState?.checked, 'data-testid': testID, 'data-border': flat(typeof style === 'function' ? style({ pressed: false }) : style).borderColor }, children));
/** `write` is what a phone tells of when a text changes: the place of the caret comes first or last, as phones differ in it. */
const TextInput = React.forwardRef(({ value, onChangeText, onSelectionChange, onFocus, onBlur, editable, keyboardType, accessibilityLabel, accessibilityHint, textAlign, style, disableFullscreenUI }, ref) => {
  const own = React.useRef(null);
  React.useImperativeHandle(ref, () => ({ focus: () => onFocus?.(), setSelection: (start, end) => { own.current.caret = [start, end]; onSelectionChange?.({ nativeEvent: { selection: { start, end } } }); } }));
  React.useLayoutEffect(() => {
    own.current.enter = onFocus;
    own.current.leave = onBlur;
    own.current.place = (start, end = start) => onSelectionChange?.({ nativeEvent: { selection: { start, end } } });
  });
  return h('input', { ref: own, value, readOnly: editable === false, 'data-align': textAlign, 'data-border': flat(style).borderColor, 'data-keyboard': keyboardType, 'data-small': disableFullscreenUI, onInput: (event) => onChangeText(event.target.value), onChange: () => {}, 'aria-label': accessibilityLabel, 'aria-description': accessibilityHint });
});
const scrolled = [];
const shown = [];
const backs = [];
const BackHandler = { addEventListener: (name, run) => { backs.push(run); return { remove: () => backs.splice(backs.indexOf(run), 1) }; } };
const Modal = ({ children, onRequestClose }) => h('section', { ref: (node) => { if (node) node.close = onRequestClose; } }, children);
const focused = [];
/** The size of texts that is set in the phone. */
const text = { scale: 1, height: 800, on: new Set() };
/** The keyboard comes up, this high, or goes when it is 0. */
const hidden = [];
const setKeyboard = (height) => act(async () => { for (const run of [...(height ? shown : hidden)]) run({ endCoordinates: { height } }); });
const Dimensions = { get: () => ({ width: 400, height: text.height, scale: 2, fontScale: text.scale }), addEventListener: (name, run) => { text.on.add(run); return { remove: () => text.on.delete(run) }; } };
const setTextSize = (scale) => act(async () => { text.scale = scale; for (const run of [...text.on]) run({ window: Dimensions.get() }); });
const reactNative = {
  PixelRatio: { get: () => 3 },
  Dimensions, StatusBar: { currentHeight: 24 }, Platform: { OS: 'android' }, Pressable, TextInput, Modal, BackHandler, Switch: ({ value, thumbColor }) => h('i', { 'data-on': value, 'data-knob': thumbColor }), KeyboardAvoidingView: View, ScrollView: React.forwardRef((props, ref) => h(View, { ...props, ref, accessibilityRole: props.horizontal ? 'row' : undefined })), Keyboard: { dismiss() {}, addListener: (name, run) => { const list = name === 'keyboardDidShow' ? shown : hidden; list.push(run); return { remove: () => list.splice(list.indexOf(run), 1) }; } },
  View, Text: React.forwardRef(({ children, style, testID }, ref) => h('b', { ref, 'data-align': style?.textAlign, 'data-testid': testID }, children)), I18nManager: { isRTL: false }, useColorScheme: () => 'light',
  Animated: { View, Value, add: math((a, b) => a + b), subtract: math((a, b) => a - b), multiply: math((a, b) => a * b), divide: math((a, b) => a / b), timing: (value, { toValue }) => ({ start(done) { value.timer = setTimeout(() => act(() => { value.now = toValue; done({ finished: true }); }), 1); } }) },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text), isReduceMotionEnabled: async () => false, sendAccessibilityEvent: (node, name) => focused.push([node.getAttribute('aria-label') ?? node.textContent, name]) },
};
reactNative.ActivityIndicator = ({ color }) => h('i', { 'data-busy': color });
reactNative.FlatList = ({ data, renderItem, keyExtractor, ListEmptyComponent }) => h('ul', null, data.length ? data.map((item, index) => h('li', { key: keyExtractor(item, index) }, renderItem({ item, index }))) : ListEmptyComponent);
/** The app goes to the background and comes back. */
const states = new Set();
reactNative.AppState = { addEventListener: (name, run) => { states.add(run); return { remove: () => states.delete(run) }; } };
const setAppState = (state) => act(async () => { for (const run of [...states]) run(state); });
/** `reactNative.svg` is what a picture gives, and what it was asked for. */
class SvgXml extends React.Component {
  componentDidMount() { const { ref } = this.props.override ?? {}; if (ref) ref.current = { toDataURL: (done, size) => { reactNative.svg.asked.push({ ...size, view: this.props.override.width }); done(reactNative.svg.data); } }; }
  // As the real one: what is in `override` counts, and nothing else then.
  render() { const { width } = this.props.override ?? this.props; return h('i', { 'data-xml': this.props.xml, 'data-width': width }); }
}
const svg = { SvgXml, Svg: ({ children, viewBox }) => h('i', { 'data-box': viewBox }, children), Path: ({ d }) => h('i', { 'data-path': d }) };
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? reactNative : request === 'react-native-svg' ? svg : load.call(this, request, ...rest);
};
const settle = (time = 30) => act(() => new Promise((resolve) => setTimeout(resolve, time)));
/** A finger on a canvas, whose corner is at 10, 100 on the screen. Another finger is somewhere else all the time. */
let time = 1000;
const finger = (viewport) => (type, x, y) => act(async () => {
  const { x: left, y: top, zoom } = viewport();
  const at = { x: x * zoom + left, y: y * zoom + top };
  const one = { identifier: 1, target: 7, pageX: at.x + 10, pageY: at.y + 100, locationX: at.x, locationY: at.y };
  const other = { ...one, identifier: 2, target: 99 };
  time += 16;
  const event = { nativeEvent: { ...one, touches: type === 'End' ? [other] : [other, one], changedTouches: [one], timestamp: time } };
  if (type === 'Start') now.surface.onResponderGrant(event);
  // As React Native does it: when something else takes the finger, that is an end too, and no release.
  if (type === 'Terminate') now.surface.onResponderEnd({ nativeEvent: { ...event.nativeEvent, touches: [other] } });
  now.surface[`onResponder${type}`](event);
  if (type === 'End') now.surface.onResponderRelease?.(event);
});
module.exports = { setAppState, hidden, setKeyboard, setTextSize, text, backs, scrolled, shown, window, React, createRoot, h, act, views, now, said, focused, animated, get, reactNative, settle, finger };
