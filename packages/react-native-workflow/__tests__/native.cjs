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
  React.useLayoutEffect(() => { own.current.reader = props; own.current.look = look; });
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
const Pressable = ({ children, onPress, disabled, style, accessibilityLabel, accessibilityState, testID }) =>
  h('button', { onClick: onPress, disabled, 'aria-label': accessibilityLabel, 'aria-pressed': accessibilityState?.selected, 'data-testid': testID, style: void (typeof style === 'function' && style({ pressed: false })) }, children);
const TextInput = ({ value, onChangeText, accessibilityLabel, textAlign }) => h('input', { value, 'data-align': textAlign, onInput: (event) => onChangeText(event.target.value), onChange: () => {}, 'aria-label': accessibilityLabel });
const Modal = ({ children, onRequestClose }) => h('section', { ref: (node) => { if (node) node.close = onRequestClose; } }, children);
const focused = [];
const reactNative = {
  Platform: { OS: 'android' }, Pressable, TextInput, Modal, KeyboardAvoidingView: View, ScrollView: View, Keyboard: { dismiss() {} },
  View, Text: ({ children, style }) => h('b', { 'data-align': style?.textAlign }, children), I18nManager: { isRTL: false }, useColorScheme: () => 'light',
  Animated: { View, Value, add: math((a, b) => a + b), subtract: math((a, b) => a - b), multiply: math((a, b) => a * b), divide: math((a, b) => a / b), timing: (value, { toValue }) => ({ start(done) { value.timer = setTimeout(() => act(() => { value.now = toValue; done({ finished: true }); }), 1); } }) },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text), isReduceMotionEnabled: async () => false, sendAccessibilityEvent: (node, name) => focused.push([node.getAttribute('aria-label'), name]) },
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? reactNative : request === 'react-native-svg' ? { SvgXml: ({ xml }) => h('i', { 'data-xml': xml }) } : load.call(this, request, ...rest);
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
module.exports = { window, React, createRoot, h, act, views, now, said, focused, animated, get, reactNative, settle, finger };
