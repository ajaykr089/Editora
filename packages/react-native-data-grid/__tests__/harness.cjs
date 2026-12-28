// Runs the built package with stand-ins for React Native in jsdom. Every view is an element that keeps its props.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { afterEach, beforeEach, mock } = require('node:test');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<div id="root"></div>');
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
// React asks for it while it loads, and Node 20 has none.
if (!globalThis.navigator) globalThis.navigator = window.navigator;
let frames = new Map();
let frameId = 0;
globalThis.requestAnimationFrame = (run) => (frames.set(++frameId, run), frameId);
globalThis.cancelAnimationFrame = (id) => frames.delete(id);
const React = require('react');
const { act } = require('react-dom/test-utils');
const { createRoot } = require('react-dom/client');
const h = React.createElement;

const phone = { width: 400, height: 744 };
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
const scrolled = [];
/** What the phone is set to. */
const phoneIs = { scheme: 'light', fontScale: 1, reading: false };
const said = [];
const heard = new Set();
/** The phone's keyboard, open from this place down, or closed. */
const keyboard = (screenY) => act(async () => { for (const [name, run] of heard) if (name === (screenY ? 'keyboardDidShow' : 'keyboardDidHide')) run({ endCoordinates: { screenY } }); });
const element = (tag) =>
  React.forwardRef(function Native({ children, ...props }, outer) {
    const ref = React.useRef(null);
    React.useImperativeHandle(outer, () => ({ scrollTo: (to) => scrolled.push([props.testID, to]),
      measure: (done) => done(0, 0, phone.width, phone.height, 0, 0),
      measureInWindow: (done) => done(0, 0, phone.width, phone.height),
    }));
    React.useLayoutEffect(() => void (ref.current.props = props));
    // A test may say how tall something is, also later.
    const told = React.useRef(null);
    React.useEffect(() => {
      const height = phone.heightOf?.(props, ref);
      if (!props.onLayout || told.current?.height === height && told.current) return;
      told.current = { height };
      props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, ...phone, ...(height !== undefined && { height }) } } });
    });
    return h(tag, { ref, 'data-id': props.testID }, children);
  });
const values = new Set();
class Value {
  constructor(value) { this.value = value; this.listeners = new Map(); values.add(this); }
  setValue(value) { this.value = value; if (!phone.deaf) this.tell(); }
  tell() { this.listeners.forEach((run) => run({ value: this.value })); }
  addListener(run) { const id = `${++frameId}`; this.listeners.set(id, run); return id; }
  removeListener(id) { this.listeners.delete(id); }
  interpolate() { return 0; }
}
const native = {
  View: element('view'), Text: element('text'), ScrollView: element('scroll'), TextInput: element('field'),
  Pressable: element('press'), RefreshControl: element('refresh'), ActivityIndicator: element('wait'), KeyboardAvoidingView: element('view'),
  Modal: ({ visible, children }) => (visible ? h('modal', null, children) : null),
  StyleSheet: { create: (styles) => styles, absoluteFill: {} },
  useColorScheme: () => phoneIs.scheme,
  useWindowDimensions: () => ({ ...phone, fontScale: phoneIs.fontScale }),
  AccessibilityInfo: { isScreenReaderEnabled: async () => phoneIs.reading, addEventListener: () => ({ remove() {} }), announceForAccessibility: (text) => said.push(text) },
  I18nManager: { isRTL: false },
  Keyboard: { addListener: (name, run) => { heard.add([name, run]); const mine = [...heard].at(-1); return { remove: () => heard.delete(mine) }; } },
  Platform: { OS: 'android' },
  Easing: { in: String, out: String },
  Animated: {
    timing: (value, { toValue }) => ({ start: (done) => { value.setValue(toValue); done?.({ finished: true }); }, stop() {} }),
    Value, View: element('view'), ScrollView: element('scroll'),
    modulo: (value, by) => ({ get value() { return value.value % by; } }),
    multiply: (value, by) => ({ get value() { return value.value * by; } }),
    event: ([{ nativeEvent }], { listener }) => (event) => {
      for (const [axis, value] of Object.entries(nativeEvent.contentOffset)) value.setValue(event.nativeEvent.contentOffset[axis]);
      listener(event);
    },
  },
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const { DataGrid, useDataGrid, applyChanges } = require(join(__dirname, '..'));

let root;
let errors;
const reportError = console.error;
beforeEach(() => {
  errors = [];
  console.error = (...words) => errors.push(words.join(' '));
  native.I18nManager.isRTL = false;
  scrolled.length = said.length = 0;
  Object.assign(phoneIs, { scheme: 'light', fontScale: 1, reading: false });
  Object.assign(phone, { width: 400, height: 744, heightOf: undefined, deaf: false });
  root = createRoot(document.getElementById('root'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  console.error = reportError;
  assert.deepEqual(errors.filter((text) => !/is using incorrect casing|is unrecognized in this browser|ReactDOMTestUtils|MockTimers API is an experimental/.test(text)), []);
});

const columns = Array.from({ length: 50 }, (_, index) => ({ id: `c${index}`, title: `Column ${index}`, width: 100, ...(index === 0 && { pin: 'start' }), ...(index === 49 && { pin: 'end' }) }));
const getRow = (index) => Object.fromEntries(columns.map(({ id }) => [id, `${index}:${id}`]));
// Frames until the grid has drawn all it wants.
const rest = async () => {
  for (let turn = 0; frames.size; turn++) {
    assert.ok(turn < 200, 'the grid never comes to rest');
    const now = [...frames.values()];
    frames.clear();
    await act(async () => now.forEach((run) => run()));
  }
};
const render = (element) => act(async () => root.render(element));
const show = (props) => act(async () => root.render(h(DataGrid, { testID: 'g', toolbar: false, columns, rowCount: 10000, getRow, ...props })));
const texts = () => [...document.querySelectorAll('[data-id=g-rows] text')];
const cell = (text) => texts().find((node) => node.textContent === text);
const find = (id) => document.querySelector(`[data-id=${id}]`);
const scroll = (id, to) => act(async () => find(id).props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 0, ...to } } }));
const settle = () => act(async () => new Promise((done) => setTimeout(done, 140)));
const placeOf = (node) => ({ left: flat(node.props.style).left, top: flat(node.parentElement.props.style).top });
const tap = (node) => act(async () => {
  const at = { nativeEvent: { pageX: 5, pageY: 5 } };
  if (node.props.disabled) return undefined;
  if (node.props.onPress) return node.props.onPress();
  node.props.onResponderGrant?.(at);
  node.props.onResponderRelease(at);
});

/** A clock that only moves when it is told to. With the real one a slow computer is late, and the grid then rightly does something else. */
const inOwnTime = async (work) => {
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  try {
    await work((time) => act(async () => mock.timers.tick(time)));
  } finally {
    mock.timers.reset();
  }
};

module.exports = { inOwnTime, React, keyboard, applyChanges, DataGrid, useDataGrid, act, assert, h, native, phone, phoneIs, values, scrolled, said, columns, getRow, rest, render, show, texts, cell, find, scroll, settle, placeOf, flat, tap };
