// Uses the built package in a browser page, with stand-ins for React Native, as a person would.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { afterEach, test } = require('node:test');
const { JSDOM } = require('jsdom');

const { window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
if (typeof navigator === 'undefined') globalThis.navigator = window.navigator; // Before Node 21.
const React = require('react');
const { createRoot } = require('react-dom/client');

const { act, createElement: h } = React;
const phone = { scheme: 'light', reader: false, reduced: false };
const said = [];
let back;
let dismissed;
let drags = [];
const keyboard = {};
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
const box = (type, tag = 'div') => ({ children, style, onPress, disabled, pointerEvents, ...props }) => {
  const state = props.accessibilityState ?? {};
  const look = flat(typeof style === 'function' ? style({ pressed: false }) : style);
  return h(tag, {
    'data-type': type, role: props.accessibilityRole, 'aria-label': props.accessibilityLabel, 'aria-description': props.accessibilityHint, 'data-value': props.accessibilityValue?.text ?? props.accessibilityValue?.now,
    'aria-checked': state.checked, 'aria-selected': state.selected, 'aria-disabled': state.disabled || disabled || undefined, 'aria-busy': state.busy || undefined, 'aria-expanded': state.expanded,
    'data-look': JSON.stringify(look), onClick: onPress && !disabled ? (event) => { event.stopPropagation(); onPress(); } : undefined,
  }, typeof children === 'function' ? children({ pressed: false }) : children);
};
class Value {
  constructor(value) { this.value = value; }
  setValue(value) { this.value = value; }
  interpolate() { return this; }
}
const timing = (value, { toValue }) => ({ start(done) { this.timer = setTimeout(() => { value.setValue(toValue); done?.({ finished: true }); }, 5); }, stop() { clearTimeout(this.timer); } });
const system = {};
const listen = () => (event, handler) => { system[event] = handler; return { remove() {} }; };
const native = {
  Platform: { OS: 'android' }, I18nManager: { isRTL: false },
  StyleSheet: { create: (styles) => styles, hairlineWidth: 1, absoluteFill: { position: 'absolute' } },
  Animated: { Value, timing, add: (a) => a, View: box('View'), sequence: () => ({}), loop: () => ({ start() {}, stop() {} }) },
  Easing: { in: () => 0, out: () => 0, cubic: 0 },
  PanResponder: { create: (handlers) => { drags.push(handlers); return { panHandlers: {} }; } },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text), isReduceMotionEnabled: async () => phone.reduced, isScreenReaderEnabled: async () => phone.reader, addEventListener: listen() },
  Modal: ({ visible, onRequestClose, onDismiss, children }) => {
    if (visible) [back, dismissed] = [onRequestClose, onDismiss];
    return visible ? h('main', null, children) : null;
  },
  FlatList: ({ data, renderItem, ListEmptyComponent }) => h('div', null, data.length ? data.map((item, index) => h('section', { key: index }, renderItem({ item, index }))) : ListEmptyComponent),
  TextInput: React.forwardRef(({ value, onChangeText, accessibilityLabel, accessibilityHint, editable, secureTextEntry, onFocus, onBlur }, ref) =>
    h('input', { ref, value, readOnly: !onChangeText, 'aria-label': accessibilityLabel, 'aria-description': accessibilityHint, disabled: !editable, type: secureTextEntry ? 'password' : 'text', onFocus, onBlur, onChange: (event) => onChangeText?.(event.target.value) })),
  Image: ({ source, onError }) => h('img', { src: source.uri, onError }),
  Keyboard: { isVisible: () => false, addListener: (event, handler) => { keyboard[event] = handler; return { remove() {} }; } },
  useColorScheme: () => phone.scheme, useWindowDimensions: () => ({ width: 390, height: 800, fontScale: 1 }),
};
for (const name of ['View', 'Pressable', 'ScrollView', 'KeyboardAvoidingView', 'ActivityIndicator', 'Switch']) native[name] = box(name);
native.Text = box('Text', 'span');
const Scroll = native.ScrollView;
native.ScrollView = React.forwardRef((props, ref) => (React.useImperativeHandle(ref, () => ({ scrollTo() {} })), Scroll(props)));
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const ui = require(join(__dirname, '..'));
const date = require(join(__dirname, '../dist/cjs/date.js'));
const { contrast } = require(join(__dirname, '../dist/cjs/color.js'));

let root;
const page = window.document.getElementById('root');
const settle = (time = 25) => act(() => new Promise((resolve) => setTimeout(resolve, time)));
async function show(element) {
  root ??= createRoot(page);
  await act(async () => root.render(element));
  await settle();
}
const all = (selector) => Array.from(page.querySelectorAll(selector));
const nameOf = (node) => node.getAttribute('aria-label') ?? node.textContent;
const find = (role, name) => all(`[role=${role}]`).find((node) => nameOf(node) === name);
async function press(role, name) {
  const node = find(role, name);
  assert.ok(node, `no ${role} "${name}" in: ${page.innerHTML.replace(/ data-look="[^"]*"/g, '')}`);
  await act(async () => node.click());
  await settle();
}
const type = (input, text) => act(async () => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, text);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
});
const lookOf = (node) => JSON.parse(node.dataset.look);
/** A component that keeps its value, like in an app. */
const Kept = ({ of, name = 'value', first, change = 'onChange', log = [], ...props }) => {
  const [value, setValue] = React.useState(first);
  return h(of, { ...props, [name]: value, [change]: (next) => { log.push(next); setValue(next); } });
};

afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  said.length = 0;
  drags = [];
  Object.assign(phone, { scheme: 'light', reader: false, reduced: false });
  native.Platform.OS = 'android';
});

test('text can be read in every tone, on every surface, with any brand color', () => {
  const brands = ['#1d4ed8', '#ffc53d', '#ffff00', '#000000', '#ffffff', '#777777', '#0f0', 'rgb(255, 0, 128)', '#8ab4ff'];
  for (const mode of ['light', 'dark']) for (const primary of brands) {
    const { colors, tones } = ui.createTheme(mode, { colors: { primary, danger: primary } });
    const surfaces = [colors.background, colors.surface, colors.raised];
    for (const [name, tone] of Object.entries(tones)) {
      assert.ok(contrast(tone.onSolid, tone.solid) >= 4.5, `${mode} ${primary} ${name} solid`);
      for (const under of [...surfaces, tone.soft]) assert.ok(contrast(tone.text, under) >= 4.5, `${mode} ${primary} ${name} on ${under}`);
    }
    for (const under of surfaces) {
      assert.ok(contrast(colors.mutedText, under) >= 4.5, `${mode} muted on ${under}`);
      assert.ok(contrast(colors.fieldBorder, under) >= 3, `${mode} field on ${under}`);
    }
    assert.ok(contrast(colors.placeholder, colors.background) >= 4.5);
  }
});

test('a color that cannot be compared is refused with a reason', () => {
  assert.throws(() => ui.createTheme('light', { colors: { primary: 'tomato' } }), /"tomato" cannot be used/);
  assert.equal(ui.createTheme('light', { colors: { primary: undefined } }).colors.primary, '#1d4ed8');
});

test('follows the phone, and the theme of the app', async () => {
  let theme;
  const Look = () => ((theme = ui.useTheme()), null);
  phone.scheme = 'dark';
  await show(h(Look));
  assert.equal(theme.mode, 'dark');
  const props = () => ({ theme: { colors: { primary: '#7c3aed' }, radius: 4 }, darkTheme: { colors: { primary: '#c4b5fd' } } });
  await show(h(ui.UIProvider, props(), h(Look)));
  assert.deepEqual([theme.mode, theme.colors.primary, theme.radius], ['dark', '#c4b5fd', 4]);
  const before = theme;
  await show(h(ui.UIProvider, props(), h(Look)));
  assert.equal(theme, before, 'the same options give the same theme');
  await show(h(ui.UIProvider, { ...props(), mode: 'light' }, h(Look)));
  assert.deepEqual([theme.mode, theme.colors.primary], ['light', '#7c3aed']);
});

test('buttons: press, off, and busy', async () => {
  const log = [];
  await show(h(React.Fragment, null,
    h(ui.Button, { onPress: () => log.push('save') }, 'Save'),
    h(ui.Button, { onPress: () => log.push('off'), disabled: true }, 'Off'),
    h(ui.Button, { onPress: () => log.push('busy'), loading: true }, 'Busy'),
    h(ui.IconButton, { onPress: () => log.push('icon'), label: 'Delete', icon: ({ color, size }) => `${color} ${size}` })));
  for (const name of ['Save', 'Off', 'Busy, Loading', 'Delete']) await press('button', name);
  assert.deepEqual(log, ['save', 'icon']);
  // Android goes on reading a value aloud after it is taken away, so "Loading" is part of the label.
  assert.equal(find('button', 'Busy, Loading').getAttribute('aria-busy'), 'true');
  assert.equal(find('button', 'Busy, Loading').dataset.value, undefined);
  assert.equal(find('button', 'Delete').textContent, '#1f2937 20');
  assert.ok(lookOf(find('button', 'Save')).minHeight >= 44);
});

test('a field says its label, its description and then its error', async () => {
  native.Platform.OS = 'ios';
  const log = [];
  const ref = React.createRef();
  const props = { ref, label: 'Email', description: 'For receipts', required: true, value: 'a', onChangeText: (text) => log.push(text) };
  await show(h(ui.TextField, props));
  const input = page.querySelector('input');
  assert.deepEqual([nameOf(input), input.getAttribute('aria-description')], ['Email, required', 'For receipts']);
  assert.equal(ref.current, input);
  await type(input, 'ab');
  assert.deepEqual(log, ['ab']);
  await show(h(ui.TextField, { ...props, error: 'Not an address' }));
  assert.equal(page.querySelector('input'), input, 'the field keeps its focus');
  assert.equal(input.getAttribute('aria-description'), 'Not an address');
  assert.deepEqual(said, ['Not an address']);
  assert.ok(!page.textContent.includes('For receipts'));
});

test('a password can be shown', async () => {
  await show(h(ui.TextField, { label: 'Password', secureTextEntry: true }));
  assert.equal(page.querySelector('input').type, 'password');
  await press('button', 'Show');
  assert.equal(page.querySelector('input').type, 'text');
  await press('button', 'Hide');
  assert.equal(page.querySelector('input').type, 'password');
});

test('checkbox, switch, radio buttons and segments', async () => {
  const log = [];
  const options = [{ value: 'a', label: 'One' }, { value: 'b', label: 'Two' }, { value: 'c', label: 'Three', disabled: true }];
  await show(h(React.Fragment, null,
    h(Kept, { of: ui.Checkbox, name: 'checked', first: false, log, label: 'Agree' }),
    h(Kept, { of: ui.Switch, name: 'checked', first: true, log, label: 'Sync' }),
    h(Kept, { of: ui.RadioGroup, first: 'a', log, label: 'Pick', options }),
    h(Kept, { of: ui.SegmentedControl, first: 'a', log, label: 'View', options }),
    h(ui.Checkbox, { label: 'Some', checked: false, indeterminate: true, onChange: (on) => log.push(on) })));
  for (const [role, name] of [['checkbox', 'Agree'], ['switch', 'Sync'], ['radio', 'Two'], ['radio', 'Three'], ['tab', 'Two'], ['tab', 'Two'], ['tab', 'Three'], ['checkbox', 'Some']]) await press(role, name);
  assert.deepEqual(log, [true, false, 'b', 'b', true]);
  assert.equal(find('checkbox', 'Agree').getAttribute('aria-checked'), 'true');
  assert.equal(find('checkbox', 'Some').getAttribute('aria-checked'), 'mixed');
  assert.equal(find('radio', 'Two').getAttribute('aria-checked'), 'true');
  assert.equal(find('tab', 'Two').getAttribute('aria-selected'), 'true');
});

test('a part of a segmented control is as wide as its word in bold, and says it once', async () => {
  const options = [{ value: 'a', label: 'Red' }, { value: 'b', label: 'Orange' }];
  await show(h(ui.UIProvider, null, h(ui.SegmentedControl, { label: 'Color', options, value: 'a', onChange() {} })));
  const part = find('tab', 'Orange');
  assert.equal(part.getAttribute('aria-label'), 'Orange');
  assert.equal(part.children.length, 2);
  // `flex: 1` would make all equally wide, however long their words are.
  const look = JSON.parse(part.dataset.look);
  assert.equal(look.flex, undefined);
  assert.equal(look.flexGrow, 1);
});

test('the knob of a switch that is on gets its color once it is on the screen: iOS 26 forgets an earlier one', async () => {
  const drawn = [];
  const { Switch } = native;
  native.Switch = (props) => (drawn.push(props.thumbColor), Switch(props));
  native.Platform.OS = 'ios';
  await show(h(ui.UIProvider, { mode: 'light', theme: { colors: { primary: '#ffc53d' } } }, h(ui.Switch, { label: 'Sync', checked: true, onChange() {} })));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 450)));
  native.Switch = Switch;
  native.Platform.OS = 'android';
  const { onSolid } = ui.createTheme('light', { colors: { primary: '#ffc53d' } }).tones.primary;
  assert.equal(drawn[0], '#ffffff');
  assert.equal(drawn.at(-1), onSolid);
});

test('select: search without accents, choose, and close', async () => {
  const log = [];
  const options = ['Åland', 'Brasil', 'Côte d’Ivoire', 'Danmark', 'España', 'France', 'Ghana', 'Haïti', 'India', 'Japan', 'Kenya'].map((label) => ({ value: label.slice(0, 2), label }));
  await show(h(Kept, { of: ui.Select, log, label: 'Country', placeholder: 'Choose', options }));
  assert.equal(find('combobox', 'Country').dataset.value, 'Choose');
  await press('combobox', 'Country');
  assert.equal(all('main [role=radio]').length, 11);
  await type(page.querySelector('main input'), 'COTE');
  assert.deepEqual(all('main [role=radio]').map(nameOf), ['Côte d’Ivoire']);
  await type(page.querySelector('main input'), 'zz');
  assert.match(page.textContent, /Nothing found/);
  await type(page.querySelector('main input'), '');
  await press('radio', 'Haïti');
  assert.deepEqual(log, ['Ha']);
  assert.equal(page.querySelector('main'), null);
  assert.equal(find('combobox', 'Country').dataset.value, 'Haïti');
});

test('dialog: goes back only when it may', async () => {
  const log = [];
  const dialog = (props) => h(ui.Dialog, { visible: true, title: 'Delete it?', onClose: () => log.push('close'), onClosed: () => log.push('closed'), actions: [{ label: 'Keep', onPress: () => log.push('keep') }, { label: 'Delete', tone: 'danger', onPress: () => log.push('delete') }], ...props }, 'It cannot be undone.');
  await show(dialog({ dismissable: false }));
  back();
  assert.deepEqual(log, []);
  await show(dialog());
  back();
  await press('button', 'Delete');
  assert.deepEqual(log, ['close', 'delete']);
  assert.ok(page.querySelector('main'), 'the app decides when it closes');
  await show(dialog({ visible: false }));
  assert.equal(page.querySelector('main'), null);
  assert.deepEqual(log, ['close', 'delete', 'closed']);
});

test('a sheet that is opened again while it closes stays open', async () => {
  const log = [];
  const sheet = (visible) => h(ui.Sheet, { visible, title: 'More', onClose() {}, onClosed: () => log.push('closed') }, 'Text');
  await show(sheet(true));
  await act(async () => root.render(sheet(false)));
  await show(sheet(true));
  assert.ok(page.querySelector('main'));
  assert.deepEqual(log, []);
});

test('a sheet is dragged down to close it, and a small move does nothing', async () => {
  let closed = 0;
  await show(h(ui.Sheet, { visible: true, onClose: () => (closed += 1) }, h('b')));
  const drag = drags.pop();
  assert.equal(drag.onMoveShouldSetPanResponder(null, { dx: 0, dy: 3 }), false);
  assert.equal(drag.onMoveShouldSetPanResponder(null, { dx: 0, dy: 12 }), true);
  drag.onPanResponderRelease(null, { dy: 30, vy: 0.1 });
  assert.equal(closed, 0);
  drag.onPanResponderRelease(null, { dy: 120, vy: 0.1 });
  assert.equal(closed, 1);
});

for (const os of ['android', 'ios']) test(`a menu action runs once, after the menu is gone (${os})`, async () => {
  native.Platform.OS = os;
  const log = [];
  const App = () => {
    const [open, setOpen] = React.useState(true);
    return h(ui.Menu, { visible: open, onClose: () => setOpen(false), items: [{ label: 'Share', onPress: () => log.push(page.querySelector('main') ? 'too early' : 'share') }, { label: 'Delete', disabled: true, onPress: () => log.push('delete') }] });
  };
  await show(h(App));
  await press('menuitem', 'Delete');
  await press('menuitem', 'Share');
  if (os === 'ios') {
    assert.deepEqual(log, []);
    await act(async () => dismissed());
    await settle(650);
  }
  assert.deepEqual(log, ['share']);
});

test('toasts: shown, closed, at most three, and gone after their time', async () => {
  let toast;
  const log = [];
  const Use = () => ((toast = ui.useToast()), null);
  await show(h(ui.UIProvider, null, h(Use)));
  await act(async () => {
    for (const text of ['one', 'two', 'three']) toast.show({ message: text, duration: 0 });
    toast.show({ message: 'four', duration: 40, action: { label: 'Undo', onPress: () => log.push('undo') } });
  });
  assert.ok(!page.textContent.includes('one') && /two.*three.*four/.test(page.textContent));
  await settle(70);
  assert.ok(!page.textContent.includes('four'));
  await act(async () => system.screenReaderChanged(true));
  await act(async () => { toast.show({ message: 'five', duration: 40, action: { label: 'Undo', onPress: () => log.push('undo') } }); });
  await settle(70);
  assert.match(page.textContent, /five/, 'an action waits for someone who listens');
  await press('button', 'Undo');
  assert.deepEqual(log, ['undo']);
  assert.ok(!page.textContent.includes('five'));
  await act(async () => toast.dismiss());
  assert.equal(page.textContent, '');
});

test('useToast without a provider says what is missing', () => {
  const { renderToString } = require('react-dom/server');
  assert.throws(() => renderToString(h(() => (ui.useToast(), null))), /needs a <UIProvider>/);
});

test('avatar: picture, or whole letters when there is none', async () => {
  await show(h(ui.Avatar, { name: 'Ana Maria Lee', src: 'https://a.co/x.png' }));
  assert.equal(page.querySelector('img').getAttribute('src'), 'https://a.co/x.png');
  await act(async () => page.querySelector('img').dispatchEvent(new window.Event('error')));
  assert.equal(page.textContent, 'AL');
  for (const [name, letters] of [['ada', 'A'], ['', ''], ['😀 Zoe', '😀Z'], ['  Émile   Zola ', 'ÉZ']]) {
    await show(h(ui.Avatar, { name }));
    assert.equal(page.textContent, letters);
  }
});

test('list items, alerts and progress', async () => {
  const log = [];
  await show(h(React.Fragment, null,
    h(ui.ListItem, { title: 'Profile', onPress: () => log.push('row') }),
    h(ui.ListItem, { title: 'Version', trailing: 0 }),
    h(ui.Alert, { title: 'Offline', onClose: () => log.push('alert') }, 'Changes are kept.'),
    h(ui.Badge, null, 0),
    h(ui.Progress, { value: 1.7, label: 'Upload' }), h(ui.Progress, { value: NaN, label: 'None' })));
  await press('button', 'Profile');
  await press('button', 'Close');
  assert.deepEqual(log, ['row', 'alert']);
  assert.match(page.textContent, /Version0/);
  assert.deepEqual([find('progressbar', 'Upload').dataset.value, find('progressbar', 'None').dataset.value], ['100', '0']);
});

test('toasts are drawn in the window in front, and keep their time', async (t) => {
  // A clock of its own: on a busy computer drawing takes longer than a toast is shown.
  let now = 0;
  const due = new Map();
  t.mock.method(globalThis, 'setTimeout', (run, time = 0) => { const id = {}; due.set(id, { run, at: now + time }); return id; });
  t.mock.method(globalThis, 'clearTimeout', (id) => { due.delete(id); });
  const pass = (time) => act(async () => {
    now += time;
    for (const [id, { run, at }] of [...due]) if (at <= now && due.delete(id)) run();
  });
  const draw = async (element) => {
    root ??= createRoot(page);
    await act(async () => root.render(element));
    await pass(25);
  };
  let toast;
  const Use = () => ((toast = ui.useToast()), null);
  const app = (sheet, dialog) => h(ui.UIProvider, null, h(Use), h(ui.Sheet, { visible: sheet, title: 'Sheet', onClose() {} }), h(ui.Dialog, { visible: dialog, title: 'Dialog', onClose() {}, actions: [] }));
  const windows = () => all('main').map((node) => node.textContent.includes('Saved'));
  await draw(app(false, false));
  await act(async () => { toast.show({ message: 'Saved', duration: 1000 }); });
  assert.ok(page.textContent.includes('Saved'));
  await pass(300);
  await draw(app(true, false));
  assert.deepEqual(windows(), [true]);
  await pass(300);
  await draw(app(true, true));
  assert.deepEqual(windows(), [false, true]);
  assert.equal(page.textContent.split('Saved').length, 2, 'once only');
  await draw(app(true, false));
  assert.deepEqual(windows(), [true]);
  await draw(app(false, false));
  assert.ok(page.textContent.includes('Saved'));
  await pass(290);
  assert.ok(page.textContent.includes('Saved'), 'a new window does not start the time again, nor cut it short');
  await pass(20);
  assert.ok(!page.textContent.includes('Saved'));
});

test('a toast stays above a bar at the bottom while that bar is there', async () => {
  let toast;
  const Use = () => ((toast = ui.useToast()), null);
  const Bar = ({ space }) => (ui.useToastOffset(space), null);
  const at = (...bars) => h(ui.UIProvider, { insets: { bottom: 34 } }, h(Use), ...bars.map(([key, space]) => h(Bar, { key, space })));
  await show(at(['tabs', 50]));
  await act(async () => { toast.show({ message: 'Saved', duration: 0 }); });
  const bottom = () => JSON.parse(all('[data-type=View]').find((node) => JSON.parse(node.dataset.look).position === 'absolute').dataset.look).bottom;
  assert.equal(bottom(), 34 + 8 + 50);
  await show(at(['tabs', 50], ['toolbar', 64]));
  assert.equal(bottom(), 34 + 8 + 64, 'the bar that came last counts');
  await show(at(['tabs', 50], ['toolbar', undefined]));
  assert.equal(bottom(), 34 + 8 + 50, 'a screen that is not in front asks for nothing');
  await show(at(['tabs', 40]));
  assert.equal(bottom(), 34 + 8 + 40, 'and it follows the height');
  await show(at());
  assert.equal(bottom(), 34 + 8);
});

test('a toast is not under the keyboard', async () => {
  let toast;
  const Use = () => ((toast = ui.useToast()), null);
  await show(h(ui.UIProvider, { insets: { top: 50, bottom: 30 } }, h(Use)));
  await act(async () => { toast.show({ message: 'Saved', duration: 0 }); });
  const place = () => JSON.parse(all('[data-type=View]').find((node) => JSON.parse(node.dataset.look).position === 'absolute').dataset.look);
  assert.equal(place().bottom, 38);
  await act(async () => keyboard.keyboardDidShow());
  assert.deepEqual([place().top, place().bottom], [58, undefined]);
});

test('select several: in the order of the options, open until done', async () => {
  const log = [];
  const options = ['a', 'b', 'c'].map((value) => ({ value, label: value.toUpperCase() }));
  await show(h(Kept, { of: ui.Select, multiple: true, first: ['c'], log, label: 'Tags', placeholder: 'None', options }));
  await press('combobox', 'Tags');
  await press('checkbox', 'A');
  await press('checkbox', 'C');
  assert.deepEqual(log, [['a', 'c'], ['a']]);
  await press('checkbox', 'B');
  assert.equal(find('combobox', 'Tags').dataset.value, 'A, B');
  await press('button', 'Done');
  assert.equal(page.querySelector('main'), null);
});

test('days: valid ones only, leap years, and the week of the region', () => {
  assert.deepEqual(date.parseDay('2024-02-29'), { year: 2024, month: 2, day: 29 });
  for (const wrong of ['2023-02-29', '2024-13-01', '2024-00-10', '24-01-01', '', null, 'x']) assert.equal(date.parseDay(wrong), null);
  assert.deepEqual([date.daysIn(2024, 2), date.daysIn(2100, 2), date.daysIn(2026, 12), date.daysIn(50, 1)], [29, 28, 31, 31]);
  assert.deepEqual([date.parseTime('09:05'), date.parseTime('23:59:10'), date.parseTime('24:00'), date.parseTime('9:05')], [[9, 5], [23, 59], null, null]);
  assert.deepEqual(['en-US', 'de-DE', 'ar-EG', 'pt-BR', 'zh-Hant-TW', 'he', 'fr', 'en-GB'].map(date.firstWeekday), [0, 1, 6, 0, 0, 0, 1, 1]);
});

test('every day of 60 months is under its weekday', async () => {
  for (const weekStartsOn of [0, 1, 6]) for (let month = 1; month <= 20; month += 1) {
    const iso = date.toISO({ year: 2024 + Math.floor((month - 1) / 12), month: ((month - 1) % 12) + 1, day: 1 });
    await act(async () => { root ??= createRoot(page); root.render(h(ui.UIProvider, { locale: 'en-GB', weekStartsOn }, h(ui.Calendar, { key: iso, value: iso, onChange() {} }))); });
    const first = all('[role=button]').find((node) => node.getAttribute('aria-selected') === 'true');
    const column = Array.from(first.parentNode.children).indexOf(first) % 7;
    const heads = Array.from(first.parentNode.children).slice(0, 7).map((node) => node.firstChild.getAttribute('aria-label'));
    assert.equal(heads[column], new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(new Date(`${iso}T12:00`)));
  }
});

const long = (iso) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${iso}T12:00`));
test('date picker: months, years, limits, and clearing', async () => {
  const log = [];
  const picker = (props) => h(ui.UIProvider, { locale: 'en-GB' }, h(Kept, { of: ui.DatePicker, log, label: 'Birthday', placeholder: 'Choose', ...props }));
  await show(picker({ first: '2024-02-28', min: '2023-12-10', max: '2024-03-20', clearable: true, isDisabled: (day) => day === '2024-03-05' }));
  assert.equal(find('combobox', 'Birthday').dataset.value, '28 February 2024');
  await press('combobox', 'Birthday');
  await press('button', 'Next month');
  assert.equal(find('button', 'Next month').getAttribute('aria-disabled'), 'true');
  await press('button', long('2024-03-05'));
  await press('button', long('2024-03-21'));
  assert.deepEqual(log, []);
  await press('button', 'March 2024, Choose a year');
  assert.deepEqual(all('[role=radio]').map(nameOf), ['2023', '2024']);
  await press('radio', '2023');
  assert.equal(find('button', 'Previous month').getAttribute('aria-disabled'), 'true');
  await press('button', 'December 2023, Choose a year');
  await press('radio', '2024');
  await press('button', long('2024-03-20'));
  assert.deepEqual(log, ['2024-03-20']);
  assert.equal(page.querySelector('main'), null);
  await press('combobox', 'Birthday');
  await press('button', 'Clear');
  assert.deepEqual(log, ['2024-03-20', null]);
  assert.equal(find('combobox', 'Birthday').dataset.value, 'Choose');
});

test('the calendar is Gregorian in every language', async () => {
  for (const [locale, year] of [['th-TH', /2024/], ['fa-IR', /[۲2][۰0][۲2][۴4]/], ['ja-JP', /2024/], ['ar-SA', /[٢2][٠0][٢2][٤4]/]]) {
    await show(h(ui.UIProvider, { locale }, h(ui.Calendar, { value: '2024-02-28', onChange() {} })));
    assert.match(page.textContent, year, locale);
    assert.equal(all('[role=button]').length, 3 + 29, locale);
  }
});

const CALENDARS = ['buddhist', 'persian', 'islamic-umalqura', 'islamic-civil', 'hebrew', 'japanese', 'roc', 'indian', 'ethiopic', 'coptic', 'chinese', undefined];
const yearOf = (day, calendar) => date.yearName(day, 'en', calendar);
const dayIn = (day, calendar) => Number(new Intl.DateTimeFormat('en-u-nu-latn', { calendar: calendar ?? 'gregory', day: 'numeric' }).format(date.dateOf(day)).replace(/\D/g, ''));

test('months of other calendars follow each other without a gap', () => {
  for (const calendar of CALENDARS) {
    let start = date.monthStart({ year: 2023, month: 12, day: 25 }, calendar);
    for (let count = 0; count < 40; count += 1) {
      const next = date.nextMonth(start, calendar);
      const length = date.monthLength(start, calendar);
      for (let index = 0; index < length; index += 1) assert.equal(dayIn(date.shift(start, index), calendar), index + 1, `${calendar} ${date.toISO(start)}`);
      assert.equal(dayIn(next, calendar), 1);
      assert.deepEqual(date.previousMonth(next, calendar), start);
      start = next;
    }
  }
});

test('years of other calendars: each one once, and the same month in them', () => {
  for (const calendar of CALENDARS) for (const now of [{ year: 2026, month: 3, day: 21 }, { year: 2026, month: 12, day: 25 }]) {
    const start = date.monthStart(now, calendar);
    const [from, to] = [{ year: 1950, month: 6, day: 10 }, { year: 2040, month: 2, day: 3 }];
    const { years, monthIn } = date.yearsAround(start, from, to, 'en', calendar);
    const names = years.map((year) => year.label);
    assert.equal(new Set(names).size, names.length, `${calendar}: ${names}`);
    assert.deepEqual([names[0], names[names.length - 1]], [yearOf(from, calendar), yearOf(to, calendar)], calendar);
    // The years between, counted day by day.
    const all = new Set();
    for (let day = from; date.toISO(day) <= date.toISO(to); day = date.shift(day, 20)) all.add(yearOf(day, calendar));
    // In the year a Japanese era begins there are two names, and the list has one of them.
    if (calendar !== 'japanese') assert.deepEqual(names, [...all], calendar);
    assert.deepEqual(monthIn(0), start, calendar);
    for (const step of [-30, -1, 1, 13]) {
      const month = monthIn(step);
      assert.equal(dayIn(month, calendar), 1);
      assert.equal(yearOf(month, calendar), years.find((year) => year.value === step).label, `${calendar} ${step}`);
    }
  }
});

test('a date picker in the Persian calendar, with plain dates as values', async () => {
  const log = [];
  await show(h(ui.UIProvider, { locale: 'en-GB', calendar: 'persian' }, h(Kept, { of: ui.DatePicker, log, label: 'Birthday', first: '2024-03-20' })));
  assert.match(find('combobox', 'Birthday').dataset.value, /1 Farvardin 1403/);
  await press('combobox', 'Birthday');
  assert.equal(all('[role=button]').filter((node) => /Farvardin 1403 AP$/.test(nameOf(node))).length, 31);
  await press('button', all('[role=button]').map(nameOf).find((name) => name.endsWith('Choose a year')));
  await act(async () => all('[role=radio]').find((node) => /1400/.test(nameOf(node))).click());
  await act(async () => all('[role=button]').find((node) => /\b13 Farvardin 1400/.test(nameOf(node))).click());
  assert.deepEqual(log, ['2021-04-02']);
});

test('minutes and years have the digits of the locale', () => {
  assert.deepEqual([date.digits(5, 'en-GB', 2), date.digits(5, 'fa-IR', 2), date.digits(2026, 'en-US'), date.digits(2026, 'ar-EG'), date.digits(2026, 'de-DE')], ['05', '۰۵', '2026', '٢٠٢٦', '2026']);
});

test('the calendar is asked for in the language tag, and a wrong name never throws', (t) => {
  // As an option, Hermes ignores 'gregory' on the iPhone and throws for 'islamic-umalqura' on Android.
  const Real = Intl.DateTimeFormat;
  t.mock.method(Intl, 'DateTimeFormat', function (locale, options) {
    if (options && 'calendar' in options) throw new RangeError('Invalid calendar option !');
    return new Real(locale, options);
  });
  const write = (locale, calendar) => date.format(new Date(2026, 11, 25, 12), locale, { calendar, day: 'numeric', month: 'long', year: 'numeric' });
  assert.equal(write('en-US-u-nu-latn', 'islamic-umalqura'), 'Rajab 16, 1448 AH');
  assert.equal(write('en-US', 'no such!'), 'December 25, 2026');
  assert.equal(write('fa-IR-u-nu-latn', undefined).replace(/[^\d ]/g, '').trim().split(/ +/).join(' '), '25 2026');
  assert.match(write(undefined, 'buddhist'), /2569/);
});

test('what expo-localization returns can be handed on as it is', async () => {
  for (const [calendar, clock24, day, time] of [['gregory', true, '20 March 2024', /^0?0:05$/], ['iso8601', false, '20 March 2024', /^12:05\sam$/i], [null, null, '20 March 2024', /^0?0:05$/], ['buddhist', true, /2567/, /^0?0:05$/]]) {
    await show(h(ui.UIProvider, { locale: 'en-GB', calendar, clock24 }, h(ui.DatePicker, { label: 'Day', value: '2024-03-20', onChange() {} }), h(ui.TimePicker, { label: 'Start', value: '00:05', onChange() {} })));
    assert.match(find('combobox', 'Day').dataset.value, new RegExp(day));
    assert.match(find('combobox', 'Start').dataset.value, time);
  }
  await show(h(ui.UIProvider, { locale: 'fa-IR-u-nu-latn', calendar: 'nonsense' }, h(ui.DatePicker, { label: 'Day', value: '2024-03-20', onChange() {} })));
  assert.match(find('combobox', 'Day').dataset.value, /2024/);
});

test('time picker: steps, a value between them, and limits', async () => {
  const log = [];
  await show(h(ui.UIProvider, { locale: 'en-US' }, h(Kept, { of: ui.TimePicker, first: '14:07', log, label: 'Start', step: 15, min: '09:30', max: '17:00' })));
  assert.match(find('combobox', 'Start').dataset.value, /^2:07\sPM$/);
  await press('combobox', 'Start');
  const minutes = () => all('[role=radio]').map(nameOf).filter((name) => name.startsWith('Minute'));
  assert.deepEqual(minutes(), ['Minute: 00', 'Minute: 07', 'Minute: 15', 'Minute: 30', 'Minute: 45']);
  await press('button', 'Done');
  assert.deepEqual(log, [], 'nothing changed');
  await press('combobox', 'Start');
  const hour = (text) => all('[role=radio]').find((node) => nameOf(node).replace(/\s/g, ' ') === `Hour: ${text}`);
  assert.equal(hour('8 AM').getAttribute('aria-disabled'), 'true');
  await act(async () => hour('9 AM').click());
  assert.equal(find('radio', 'Minute: 30').getAttribute('aria-checked'), 'true', 'the first possible minute');
  assert.equal(find('radio', 'Minute: 15').getAttribute('aria-disabled'), 'true');
  await press('radio', 'Minute: 45');
  await press('button', 'Done');
  assert.deepEqual(log, ['09:45']);
});

test('colors and fonts for navigation', () => {
  const theme = ui.toNavigationTheme(ui.createTheme('dark', { colors: { primary: '#ffc53d' }, fonts: { bold: 'Inter_700Bold' } }));
  assert.deepEqual([theme.dark, theme.colors.background, theme.fonts.regular, theme.fonts.bold], [true, '#111827', { fontFamily: 'sans-serif', fontWeight: '400' }, { fontFamily: 'Inter_700Bold', fontWeight: 'normal' }]);
});

test('Latin text starts at the right in a right-to-left app on the iPhone', async (t) => {
  const look = async (style) => {
    await show(h(ui.UIProvider, null, h(ui.Text, { style }, 'Name')));
    return JSON.parse([...document.querySelectorAll('[data-type=Text]')].find((text) => text.textContent === 'Name').dataset.look).textAlign;
  };
  assert.equal(await look(), undefined);
  native.Platform.OS = 'ios';
  native.I18nManager.isRTL = true;
  t.after(() => { native.Platform.OS = 'android'; native.I18nManager.isRTL = false; });
  // iOS swaps the two sides.
  assert.equal(await look(), 'left');
  assert.equal(await look({ textAlign: 'center' }), 'center');
});

test('an icon can be an element, a function, or a component of any kind', async () => {
  const Plain = ({ color, size }) => h('i', { 'data-icon': `${size} ${color}` });
  const looks = [];
  for (const icon of [Plain, (look) => h(Plain, look), React.forwardRef((props, ref) => h(Plain, props)), React.memo(Plain), h(Plain, { color: 'red', size: 1 })]) {
    await show(h(ui.UIProvider, null, h(ui.Button, { icon }, 'Save'), h(ui.IconButton, { icon, label: 'Add' }), h(ui.ListItem, { title: 'Note', leading: icon })));
    looks.push([...document.querySelectorAll('[data-icon]')].map((mark) => mark.dataset.icon).join());
  }
  assert.equal(new Set(looks.slice(0, 4)).size, 1);
  assert.match(looks[0], /^\d+ #\w+,\d+ #\w+,22 #\w+$/);
  assert.equal(looks[4], '1 red,1 red,1 red');
});

/** The frame of the field with this name: the closest box around it with a background of its own. */
const frameOf = (node) => {
  for (let at = node; at; at = at.parentElement) if (at.dataset?.look && lookOf(at).minHeight) return lookOf(at);
  throw new Error('no frame');
};
const LOOKS = ['outlined', 'filled', 'underlined', 'soft'];

test('every field has the same four looks and the pill', async () => {
  const days = { value: '2026-05-04', onChange() {} };
  const fields = (look) => h(ui.UIProvider, null,
    h(ui.TextField, { label: 'Text', ...look }),
    h(ui.Select, { label: 'Select', options: [{ value: 'a', label: 'A' }], value: 'a', onChange() {}, ...look }),
    h(ui.DatePicker, { label: 'Date', ...days, ...look }),
    h(ui.TimePicker, { label: 'Time', value: '10:30', onChange() {}, ...look }));
  const frames = async (look) => {
    await show(fields(look));
    return [...all('input'), ...all('[role=combobox] > div')].map(frameOf);
  };
  const { colors, tones } = ui.createTheme('light');
  const seen = {};
  for (const variant of LOOKS) {
    const drawn = await frames({ variant });
    assert.equal(drawn.length, 4);
    assert.equal(new Set(drawn.map((look) => [look.backgroundColor, look.borderColor, look.borderWidth, look.borderBottomWidth, look.borderBottomColor].join())).size, 1, `${variant} differs between fields`);
    seen[variant] = drawn[0];
  }
  assert.equal(seen.outlined.borderColor, colors.fieldBorder);
  assert.equal(seen.filled.backgroundColor, colors.fill);
  assert.equal(seen.filled.borderColor, 'transparent');
  assert.equal(seen.underlined.borderWidth, undefined);
  assert.equal(seen.underlined.borderBottomColor, colors.fieldBorder);
  assert.equal(seen.soft.backgroundColor, tones.primary.soft);
  assert.deepEqual((await frames({})).map((look) => look.borderColor), Array(4).fill(colors.fieldBorder), 'outlined is the default');
  assert.deepEqual((await frames({ shape: 'pill', variant: 'filled' })).map((look) => look.borderRadius), Array(4).fill(24));
  assert.deepEqual((await frames({ variant: 'underlined', error: 'No' })).map((look) => [look.borderBottomWidth, look.borderBottomColor]), Array(4).fill([2, tones.danger.text]));
});

test('the words in a field can be read on every look, in both modes, with any brand color', () => {
  const { fieldColors } = require(join(__dirname, '../dist/cjs/frame.js'));
  for (const mode of ['light', 'dark']) for (const primary of ['#1d4ed8', '#ffc53d', '#ffff00', '#000000', '#ffffff', '#777777']) for (const variant of LOOKS) for (const pressed of [false, true]) {
    const theme = ui.createTheme(mode, { colors: { primary, danger: primary } });
    const { fill, ...words } = fieldColors(theme, variant, pressed);
    const behind = fill === 'transparent' ? theme.colors.background : fill;
    for (const [name, color] of Object.entries({ ...words, text: theme.colors.text })) assert.ok(contrast(color, behind) >= 4.5, `${name} on ${variant}, ${mode}, ${primary}`);
  }
});

test('a floating label rests in the field and makes room for the text', async () => {
  const label = () => all('[data-type=View]').find((node) => 'transform' in lookOf(node));
  const look = (variant) => h(ui.UIProvider, null, h(Kept, { of: ui.TextField, change: 'onChangeText', first: '', label: 'Name', required: true, floatingLabel: true, variant }));
  for (const variant of LOOKS) {
    await show(look(variant));
    assert.equal(label().textContent, 'Name *');
    assert.equal(all('input')[0].getAttribute('aria-label'), 'Name, required', 'the control still has its name');
    assert.equal(page.textContent.split('Name').length - 1, 1, 'the label is drawn once');
    assert.equal(lookOf(label()).maxWidth, '75%');
    await type(all('input')[0], 'Ada');
    await settle();
    assert.equal(lookOf(label()).maxWidth, '100%', `${variant} moves the label up`);
    // The outlined field measures its gap with a second, invisible copy.
    assert.equal(page.textContent.split('Name').length - 1, variant === 'outlined' ? 2 : 1);
    await act(async () => root.unmount());
    root = undefined;
  }
});

test('a field without a value prop moves its floating label too', async () => {
  await show(h(ui.UIProvider, null, h(ui.TextField, { label: 'Name', floatingLabel: true, defaultValue: 'Ada' })));
  assert.equal(all('[data-type=View]').map(lookOf).find((look) => 'transform' in look).maxWidth, '100%');
});

test('the other packages get colors that can be read, with any brand color', () => {
  const brands = ['#1d4ed8', '#ffc53d', '#ffff00', '#000000', '#ffffff', '#777777', 'rgb(255, 0, 128)'];
  for (const mode of ['light', 'dark']) for (const primary of brands) {
    const theme = ui.createTheme(mode, { colors: { primary } });
    const { editor, viewer, aiReview, charts, signature, workflow } = ui.toEditoraProps(theme);
    const { theme: steps } = workflow;
    const pairs = {
      'editor link': [editor.colors.link, theme.colors.background], 'editor tick': [editor.colors.onPrimary, editor.colors.primary],
      'editor bar': [editor.barColors.text, editor.barColors.background], 'editor active': [editor.barColors.activeText, editor.barColors.activeBackground],
      'viewer mention': [viewer.theme.colors.mentionText, viewer.theme.colors.mentionBackground], 'viewer tick': [viewer.theme.colors.checkmark, viewer.theme.colors.checkbox],
      'review button': [aiReview.colors.accentText, aiReview.colors.accent], 'review inserted': [aiReview.colors.insertedText, aiReview.colors.insertedBackground],
      'review deleted': [aiReview.colors.deletedText, aiReview.colors.deletedBackground], 'review current': [aiReview.colors.text, aiReview.colors.currentBackground],
      'chart line': [charts.theme.tones.primary, charts.theme.background], 'chart text': [charts.theme.mutedText, charts.theme.background], 'signature button': [signature.theme.accentText, signature.theme.accent],
      'review words': [aiReview.colors.accent, aiReview.colors.background], 'signature words': [signature.theme.accent, signature.theme.background],
      'workflow button': [steps.onAccent, steps.accent], 'workflow note': [steps.noteText, steps.note], 'workflow accent': [steps.accent, steps.card],
      ...Object.fromEntries(Object.entries(steps.tones).map(([name, tone]) => [`workflow ${name}`, [steps.onAccent, tone]])),
    };
    for (const [name, [color, under]] of Object.entries(pairs)) assert.ok(contrast(color, under) >= 4.5, `${name}, ${mode}, ${primary}: ${contrast(color, under).toFixed(2)}`);
  }
});

test('the other packages follow the mode, radius and fonts of the app, and get no empty names', async () => {
  const looks = ui.toEditoraProps(ui.createTheme('dark', { radius: 14, fonts: { regular: 'Inter', bold: 'Inter Bold' } }));
  assert.deepEqual([looks.editor.theme, looks.composer.colorScheme, looks.dataGrid.mode, looks.charts.mode, looks.signature.mode, looks.aiReview.colorScheme], Array(6).fill('dark'));
  assert.deepEqual([looks.dataGrid.theme.radius, looks.charts.theme.fontFamily, looks.composer.theme.boldFontFamily, looks.viewer.theme.fontFamily], [14, 'Inter', 'Inter Bold', { regular: 'Inter', bold: 'Inter Bold' }]);
  let first;
  const Look = () => ((first = ui.useEditoraProps()), null);
  await show(h(ui.UIProvider, { mode: 'light' }, h(Look)));
  const before = first;
  await show(h(ui.UIProvider, { mode: 'light' }, h(Look)));
  assert.equal(first, before, 'the same theme gives the same props, so nothing is drawn again');
});
