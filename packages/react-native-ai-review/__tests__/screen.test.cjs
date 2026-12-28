// Draws the built screens in a browser page, with stand-ins for React Native, and uses them as a person would.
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

const alerts = [];
const said = [];
let back;
let fills;
const box = (tag) => ({ children, accessibilityLabel, accessibilityRole, accessibilityState, onPress, disabled }) =>
  h(tag, { 'aria-label': accessibilityLabel, role: accessibilityRole, 'aria-checked': accessibilityState?.checked, 'aria-disabled': disabled || undefined, onClick: onPress && !disabled ? onPress : undefined }, children);
const native = {
  Platform: { OS: 'android' },
  I18nManager: { isRTL: false },
  View: box('div'),
  Text: box('span'),
  Pressable: box('div'),
  ActivityIndicator: () => null,
  KeyboardAvoidingView: box('div'),
  Modal: ({ visible, onRequestClose, children, statusBarTranslucent, navigationBarTranslucent }) => {
    if (visible) back = onRequestClose;
    fills = [statusBarTranslucent, navigationBarTranslucent];
    return visible ? children : null;
  },
  TextInput: ({ value, onChangeText, placeholder, keyboardAppearance }) => h('input', { value, placeholder, 'data-keyboard': keyboardAppearance, onChange: (event) => onChangeText(event.target.value) }),
  FlatList: React.forwardRef(({ data, renderItem, ListHeaderComponent }, ref) => {
    React.useImperativeHandle(ref, () => ({ scrollToIndex() {}, scrollToOffset() {} }));
    return h('div', null, ListHeaderComponent, data.map((item, index) => h('section', { key: index }, renderItem({ item, index }))));
  }),
  StyleSheet: { create: (styles) => styles, hairlineWidth: 1 },
  Alert: { alert: (...args) => alerts.push(args) },
  BackHandler: { addEventListener: (_, handler) => { back = handler; return { remove() {} }; } },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text) },
  useColorScheme: () => 'dark',
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const { AIReviewModal, AIReviewPanel } = require(join(__dirname, '../dist/cjs/index.js'));

let root;
const page = window.document.getElementById('root');
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 30)));
async function open(props, Component = AIReviewPanel) {
  const calls = { applied: [], closed: 0, errors: [] };
  root = createRoot(page);
  await act(async () => root.render(h(Component, { visible: true, onApply: (html, info) => calls.applied.push([html, info]), onClose: () => (calls.closed += 1), onError: (error) => calls.errors.push(error.code), ...props })));
  await settle();
  return calls;
}
const find = (name) => Array.from(page.querySelectorAll('[role=button],[role=checkbox]')).find((node) => (node.getAttribute('aria-label') ?? node.textContent) === name);
async function press(name) {
  const node = find(name);
  assert.ok(node, `no "${name}" in: ${page.textContent}`);
  assert.ok(!node.getAttribute('aria-disabled'), `"${name}" is off`);
  await act(async () => node.click());
  await settle();
}
const asked = [];
const provider = (answer) => ({ id: 'test', async *stream(request) { asked.push(request); if (answer instanceof Error) throw answer; yield answer; } });
const HTML = '<h1>Teh plan</h1><p>We <b>goes</b> now.</p>';

afterEach(async () => {
  await act(async () => root.unmount());
  asked.length = alerts.length = said.length = 0;
});

test('choose, review and apply', async () => {
  const calls = await open({ html: HTML, provider: provider('The plan\n\nWe go now.'), notice: 'Read by Example Inc.' });
  assert.match(page.textContent, /Read by Example Inc\./);
  assert.equal(asked.length, 0);
  await press('Fix spelling & grammar');
  assert.match(asked[0].prompt, /Fix spelling/);
  assert.deepEqual(said, ['Change 1 of 2']);
  assert.ok(find('Apply').getAttribute('aria-disabled'));
  assert.match(page.textContent, /Replace “Teh” with “The”/);
  await press('Accept');
  assert.match(page.textContent, /Replace “goes” with “go”/);
  await press('Reject');
  await press('Apply 1');
  assert.deepEqual(calls.applied, [['<h1>The plan</h1><p>We <b>goes</b> now.</p>', { accepted: 1 }]]);
});

test('dark: its keyboard and its question too', async () => {
  for (const colorScheme of ['dark', 'light']) {
    alerts.length = 0;
    await open({ html: '<p>Teh plan</p>', provider: provider('The plan'), colorScheme });
    assert.equal(page.querySelector('input').dataset.keyboard, colorScheme);
    await press('Improve writing');
    await press('Accept');
    await press('Cancel');
    assert.deepEqual(alerts[0][3], { userInterfaceStyle: colorScheme });
  }
});

test('a decision can be undone', async () => {
  await open({ html: '<p>Teh plan</p>', provider: provider('The plan'), instruction: 'Fix it' });
  await press('Accept');
  assert.match(page.textContent, /Accepted/);
  await press('Undo');
  assert.ok(find('Apply').getAttribute('aria-disabled'));
});

test('only the ticked paragraphs, and an instruction in own words', async () => {
  await open({ html: HTML, provider: provider('We go now.') });
  await press('Teh plan');
  const input = page.querySelector('input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, 'Be brief');
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await press('Ask');
  assert.match(asked[0].prompt, /Be brief/);
  assert.ok(!asked[0].prompt.includes('Teh plan'));
});

test('leaving with accepted changes asks first, also with the back button of Android', async () => {
  const calls = await open({ html: HTML, provider: provider('The plan\n\nWe go now.'), instruction: 'Fix it' }, AIReviewModal);
  await press('Accept all');
  await act(async () => void back());
  assert.equal(calls.closed, 0);
  assert.equal(alerts[0][0], 'Discard the accepted changes?');
  await act(async () => alerts[0][2][1].onPress());
  assert.equal(calls.closed, 1);
});

test('an error is said in plain words, and can be tried again', async () => {
  const calls = await open({ html: HTML, provider: provider(Object.assign(new Error('E_RATE x-429'), { status: 429 })), instruction: 'Fix it', labels: { errors: { busy: 'Bitte warten.' } } });
  assert.deepEqual(calls.errors, ['busy']);
  assert.match(page.textContent, /Bitte warten\./);
  assert.ok(!page.textContent.includes('E_RATE'));
  await press('Try again');
  assert.equal(asked.length, 2);
});

test('nothing to change', async () => {
  await open({ html: HTML, provider: provider('Teh plan\n\nWe goes now.'), instruction: 'Fix it' });
  assert.match(page.textContent, /No changes suggested\./);
  await act(async () => root.unmount());
  await open({ html: '<p></p>', provider: provider('x'), instruction: 'Fix it' });
  assert.match(page.textContent, /no text to change/);
  assert.equal(asked.length, 1);
});

test('closing the screen stops the model', async () => {
  let signal;
  await open({ html: HTML, instruction: 'Fix it', provider: { id: 'slow', async *stream(request) { signal = request.signal; yield 'The'; await new Promise(() => undefined); } } });
  assert.match(page.textContent, /Writing/);
  await act(async () => root.unmount());
  assert.equal(signal.aborted, true);
  root = createRoot(page);
});

test('formatting is shown and decided like words', async () => {
  asked.length = 0;
  const html = '<p>Cats sleep all day.</p><p>Buy milk, eggs</p>';
  const answer = '## Cats\n\n**Cats** sleep all day.\n\n1. Buy milk\n2. eggs';
  const calls = await open({ html, provider: provider(answer) });
  await press('Headings & lists');
  assert.match(asked[0].system, /two stars/);
  assert.match(page.textContent, /Change 1 of 3.*Add a heading: “Cats”/);
  assert.match(page.textContent, /1\. {2}Buy milk2\. {2}eggs/);
  await press('Accept');
  assert.match(page.textContent, /Make “Cats” bold/);
  await press('Reject');
  assert.match(page.textContent, /Divide this paragraph into 2/);
  await press('Accept');
  await press('Apply 2');
  assert.deepEqual(calls.applied, [['<h2>Cats</h2><p>Cats sleep all day.</p><ol><li>Buy milk</li><li>eggs</li></ol>', { accepted: 2 }]]);
});

test('a paragraph that turns into something else says so, and formatting can be ruled out', async () => {
  await open({ html: '<p>Plan</p>', provider: provider('# Plan'), instruction: 'x', formatting: true });
  assert.match(page.textContent, /paragraph → large heading/);
  assert.match(page.textContent, /Turn into a large heading: “Plan”/);
  await press('Reject');
  assert.match(page.textContent, /Rejected/);
  await act(async () => root.unmount());
  await open({ html: '<p>Plan</p>', provider: provider('Plan'), formatting: false });
  assert.ok(find('Make shorter') && !find('Headings & lists'));
});

test('the screen fills the display only when it is told how much room the bars take', async () => {
  await open({ html: HTML, provider: provider('') }, AIReviewModal);
  assert.deepEqual(fills, [false, false]);
  await open({ html: HTML, provider: provider(''), insets: { top: 24, bottom: 48 } }, AIReviewModal);
  assert.deepEqual(fills, [true, true]);
});
