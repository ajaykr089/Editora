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
const listen = (name) => () => ({ remove() {} });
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
  useColorScheme: () => phone.scheme, useWindowDimensions: () => ({ width: 390, height: 800 }),
};
for (const name of ['View', 'Pressable', 'ScrollView', 'KeyboardAvoidingView', 'ActivityIndicator', 'Switch']) native[name] = box(name);
native.Text = box('Text', 'span');
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const ui = require(join(__dirname, '..'));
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
  for (const name of ['Save', 'Off', 'Busy', 'Delete']) await press('button', name);
  assert.deepEqual(log, ['save', 'icon']);
  assert.equal(find('button', 'Busy').getAttribute('aria-busy'), 'true');
  assert.equal(find('button', 'Busy').dataset.value, 'Loading');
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
  phone.reader = true;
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
