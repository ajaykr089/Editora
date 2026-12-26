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
const { createElement: h } = React;
const act = React.act ?? require('react-dom/test-utils').act;

const said = [];
const system = {};
let field; // The text field on the page: its props, and the caret it was given.
const flat = (style) => (Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style || {});
const textOf = (node) => (node === null || node === undefined || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(textOf).join('') : typeof node.type === 'function' ? textOf(node.type(node.props)) : textOf(node.props.children));
const box = (type, tag = 'div') => ({ children, style, onPress, disabled, ...props }) => {
  const state = props.accessibilityState ?? {};
  return h(tag, {
    'data-type': type, role: props.accessibilityRole, 'aria-label': props.accessibilityLabel, 'aria-description': props.accessibilityHint, 'aria-disabled': disabled || undefined, 'aria-expanded': state.expanded, 'aria-live': props.accessibilityLiveRegion,
    'data-look': JSON.stringify(flat(typeof style === 'function' ? style({ pressed: false }) : style)), onClick: onPress && !disabled ? onPress : undefined,
  }, typeof children === 'function' ? children({ pressed: false }) : children);
};
const listen = (event, handler) => {
  (system[event] ??= new Set()).add(handler);
  return { remove: () => system[event].delete(handler) };
};
const native = {
  Platform: { OS: 'android' }, I18nManager: { isRTL: false }, AppState: { addEventListener: listen }, Keyboard: { isVisible: () => false, addListener: listen },
  AccessibilityInfo: { announceForAccessibility: (text) => said.push(text) }, useColorScheme: () => 'light', useWindowDimensions: () => ({ width: 390, height: 800, fontScale: 1 }),
  TextInput: React.forwardRef((props, ref) => {
    const text = props.value ?? textOf(props.children);
    field = { ...field, props, text };
    React.useImperativeHandle(ref, () => ({ focus() {}, blur() {}, setSelection: (start, end) => { field.caret = [start, end]; } }));
    return h('output', null, text);
  }),
  Image: ({ source }) => h('img', { src: source.uri }),
};
for (const name of ['View', 'Pressable', 'ScrollView', 'ActivityIndicator']) native[name] = box(name);
native.Text = box('Text', 'span');
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const { Composer } = require(join(__dirname, '..'));

const page = window.document.getElementById('root');
let root;
const box$ = React.createRef();
const settle = (time = 5) => act(() => new Promise((resolve) => setTimeout(resolve, time)));
async function show(props) {
  root ??= createRoot(page);
  await act(async () => root.render(h(Composer, { ref: box$, onSend: () => {}, ...props })));
  await settle();
}
const button = (name) => Array.from(page.querySelectorAll('[role=button]')).find((node) => (node.getAttribute('aria-label') ?? node.textContent) === name);
const off = (name) => button(name).hasAttribute('aria-disabled');
async function press(name) {
  assert.ok(button(name), `no button "${name}" in: ${page.innerHTML.replace(/ data-look="[^"]*"/g, '')}`);
  await act(async () => button(name).click());
  await settle();
}
/** Types at the end, one character after the other, as a phone tells it. */
async function type(text) {
  for (const char of text) await act(async () => {
    const next = field.text + char;
    field.props.onChangeText(next);
    field.props.onSelectionChange({ nativeEvent: { selection: { start: next.length, end: next.length } } });
  });
}
const later = () => {
  const out = {};
  out.promise = new Promise((resolve, reject) => Object.assign(out, { resolve, reject }));
  return out;
};
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  said.length = 0;
});

test('sends what was written, once, and is empty at once', async () => {
  const sent = [];
  const done = later();
  await show({ onSend: (message) => { sent.push(message); return done.promise; } });
  assert.ok(off('Send'));
  await type('  ');
  assert.ok(off('Send'));
  await type('Hello ');
  const node = button('Send');
  await act(async () => { node.click(); node.click(); });
  assert.deepEqual(sent, [{ text: 'Hello', mentions: [], attachments: [] }]);
  assert.equal(field.text, '');
  await type('next');
  done.resolve();
  await settle();
  assert.equal(field.text, 'next');
});

test('a message that was not sent comes back, before what was written since', async () => {
  for (const fail of [() => Promise.reject(new Error('offline')), () => false, () => { throw new Error('x'); }]) {
    await show({ onSend: fail });
    await act(async () => box$.current.clear());
    await type('Hello');
    await press('Send');
    assert.equal(field.text, 'Hello');
    assert.match(page.textContent, /was not sent/);
  }
  const done = later();
  await show({ onSend: () => done.promise });
  await press('Send');
  await type('more');
  await act(async () => done.reject(new Error('late')));
  assert.equal(field.text, 'Hello\nmore');
  await type('!');
  assert.doesNotMatch(page.textContent, /was not sent/);
});

test('while an answer is written the button stops it, and writing goes on', async () => {
  let stopped = 0;
  await show({ busy: true, onStop: () => { stopped += 1; } });
  await type('next question');
  await press('Stop answering');
  assert.equal(stopped, 1);
  assert.equal(button('Send'), undefined);
  await show({ busy: true });
  assert.ok(off('Send'));
  await show({ busy: false });
  assert.ok(!off('Send'));
});

test('mentions: search, choose, send', async () => {
  const asked = [];
  let message;
  const people = [{ id: '7', label: 'Ana Silva', description: 'Design', data: { team: 3 } }, { id: '8', label: 'Anton' }];
  await show({ onSend: (value) => { message = value; }, suggestions: [{ trigger: '@', search: async (text) => { asked.push(text); return people.filter(({ label }) => label.toLowerCase().includes(text)); } }] });
  await type('Hi @');
  await settle();
  assert.ok(button('Anton'));
  await type('ana');
  await settle(160);
  // One question for three letters.
  assert.deepEqual(asked, ['', 'ana']);
  assert.equal(button('Anton'), undefined);
  await press('Ana Silva, Design');
  assert.equal(field.text, 'Hi @Ana Silva ');
  assert.deepEqual(field.caret, [14, 14]);
  assert.equal(button('Ana Silva, Design'), undefined);
  assert.ok(said.includes('2 suggestions'));
  await type('hello');
  assert.equal(field.text, 'Hi @Ana Silva hello');
  await press('Send');
  assert.deepEqual(message.mentions, [{ id: '7', label: 'Ana Silva', trigger: '@', start: 3, end: 13, data: { team: 3 } }]);
});

test('an answer that comes too late does not show, and a failing search is quiet', async () => {
  const slow = later();
  await show({ suggestions: [{ trigger: '@', search: (text) => (text ? Promise.reject(new Error('x')) : slow.promise) }] });
  await type('@');
  await type('z');
  await act(async () => slow.resolve([{ id: '1', label: 'Late' }]));
  await settle(160);
  assert.equal(button('Late'), undefined);
});

test('commands run or write a text', async () => {
  let cleared = 0;
  await show({ suggestions: [{ trigger: '/', onlyAtStart: true, search: () => [{ id: 'c', label: 'clear', onPick: () => { cleared += 1; } }, { id: 's', label: 'sum', insert: 'Summarize this:' }] }] });
  await type('/');
  await press('clear');
  assert.deepEqual([cleared, field.text], [1, '']);
  await type('/');
  await press('sum');
  assert.equal(field.text, 'Summarize this: ');
  assert.deepEqual(box$.current.getContent().mentions, []);
});

test('files: progress, failing, again, remove, send', async () => {
  const uploads = [];
  let message;
  let picked = [{ uri: 'file:///a/My%20photo.jpg', type: 'image/jpeg' }, { uri: 'file:///b.pdf', size: 2_345_678 }];
  await show({ onSend: (value) => { message = value; }, attach: { label: 'Photo', pick: async () => picked }, upload: (file, options) => { const run = { file, ...options, ...later() }; uploads.push(run); return run.promise; } });
  await press('Add a file');
  assert.ok(off('Send'));
  assert.match(button('Send').getAttribute('aria-description'), /when the files are uploaded/);
  await act(async () => uploads[1].onProgress(0.5));
  assert.match(page.innerHTML, /b\.pdf, uploading 50%/);
  await act(async () => { uploads[0].resolve({ url: 'https://a.co/1' }); uploads[1].reject(new Error('x')); });
  await settle();
  assert.ok(off('Send'));
  assert.match(page.textContent, /b\.pdf: Not uploaded/);
  await press('Not uploaded. Try b.pdf again');
  assert.doesNotMatch(page.textContent, /Not uploaded/);
  assert.equal(uploads.length, 3);
  await act(async () => uploads[2].resolve({ url: 'https://a.co/2' }));
  await settle();
  picked = null;
  await press('Add a file');
  await press('Send');
  assert.deepEqual(message.attachments.map(({ name, uploaded, status }) => [name, uploaded.url, status]), [['My photo.jpg', 'https://a.co/1', undefined], ['b.pdf', 'https://a.co/2', undefined]]);
  assert.equal(message.text, '');

  await act(async () => box$.current.addFiles({ uri: 'c.txt' }));
  await press('Remove c.txt');
  assert.ok(uploads[3].signal.aborted);
  await act(async () => uploads[3].reject(new Error('aborted')));
  assert.doesNotMatch(page.textContent, /Not uploaded/);
});

test('too many or too large files are refused with a reason, several pickers are offered', async () => {
  await show({ maxFiles: 2, maxFileSize: 1_000_000, attach: [{ label: 'Photo', pick: async () => [{ uri: 'big.mov', name: 'big.mov', size: 2_000_000 }, { uri: 'a.txt' }] }, { label: 'File', pick: async () => { throw new Error('x'); } }] });
  await press('Add a file');
  await press('Photo');
  assert.match(page.textContent, /big\.mov is too large\. Files can be up to 1 MB/);
  assert.ok(button('Remove a.txt') && !button('Remove big.mov') && !button('Photo'));
  await press('Add a file');
  await press('File');
  assert.match(page.textContent, /could not be added/);
  await act(async () => box$.current.addFiles([{ uri: 'b.txt' }, { uri: 'c.txt' }]));
  assert.match(page.textContent, /up to 2 files/);
  assert.ok(button('Remove b.txt') && !button('Remove c.txt') && off('Add a file'));
  // Files that were not sent come back as well.
  await show({ onSend: () => false });
  await press('Send');
  assert.ok(button('Remove a.txt') && button('Remove b.txt'));
});

test('voice notes: attached, turned into text, discarded, refused', async () => {
  const calls = [];
  const recorder = { start: async () => { calls.push('start'); }, stop: async () => ({ uri: 'file:///rec.m4a' }), cancel: async () => { calls.push('cancel'); } };
  await show({ recorder });
  await press('Record a voice note');
  await press('Finish the recording');
  assert.ok(button('Remove Voice note'));
  assert.equal(button('Record a voice note'), undefined);

  await act(async () => box$.current.clear());
  await show({ recorder, transcribe: async () => ' some words ' });
  await press('Record a voice note');
  await press('Finish the recording');
  assert.equal(field.text, 'some words');

  await act(async () => box$.current.clear());
  await press('Record a voice note');
  await press('Discard the recording');
  assert.equal(field.text, '');
  await press('Record a voice note');
  await act(async () => root.unmount());
  root = undefined;
  assert.deepEqual(calls, ['start', 'start', 'start', 'cancel', 'start', 'cancel']);

  await show({ recorder: { ...recorder, start: async () => { throw new Error('denied'); } } });
  await press('Record a voice note');
  assert.match(page.textContent, /may use the microphone/);
});

test('a voice note is kept when the box is full of files by then', async () => {
  const recorder = { start: async () => {}, stop: async () => ({ uri: 'file:///rec.m4a' }), cancel: async () => {} };
  await show({ recorder, maxFiles: 1 });
  await press('Record a voice note');
  await act(async () => box$.current.addFiles({ uri: 'file:///a.txt' }));
  await press('Finish the recording');
  assert.ok(button('Remove a.txt') && button('Remove Voice note'));
});

test('what was recorded or picked for one conversation does not end up in another', async () => {
  const calls = [];
  let start = async () => {};
  let stop = async () => ({ uri: 'file:///rec.m4a' });
  let transcribe;
  let photo;
  const recorder = { start: () => start(), stop: () => stop(), cancel: async () => void calls.push('cancel') };
  const attach = { label: 'Photo', pick: () => (photo = later()).promise };
  const storage = { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };
  const open = (key) => show({ recorder, transcribe, attach, drafts: { storage, key } });
  const empty = () => assert.ok(!button('Remove Voice note') && !button('Remove a.jpg') && field.text === '' && !button('Finish the recording') && button('Record a voice note') && !off('Record a voice note'));

  // While it records.
  await open('a');
  await press('Record a voice note');
  await open('b');
  assert.deepEqual(calls, ['cancel']);
  empty();

  // While the phone asks for the microphone.
  const asked = later();
  start = () => asked.promise;
  await press('Record a voice note');
  await open('a');
  await act(async () => asked.resolve());
  await settle();
  assert.deepEqual(calls, ['cancel', 'cancel']);
  empty();
  start = async () => {};

  // While it is being stopped.
  const stopped = later();
  stop = () => stopped.promise;
  await press('Record a voice note');
  await press('Finish the recording');
  await open('b');
  await act(async () => stopped.resolve({ uri: 'file:///rec.m4a' }));
  await settle();
  empty();
  stop = async () => ({ uri: 'file:///rec.m4a' });

  // While it is turned into text. The other conversation can record meanwhile.
  const words = later();
  transcribe = () => words.promise;
  await open('b');
  await press('Record a voice note');
  await press('Finish the recording');
  await open('a');
  empty();
  await press('Record a voice note');
  await act(async () => words.resolve('a secret'));
  await settle();
  assert.equal(field.text, '');
  assert.ok(button('Finish the recording'));
  await press('Discard the recording');

  // While a picker is open, also one that fails.
  await press('Add a file');
  await open('b');
  await act(async () => photo.resolve({ uri: 'file:///a.jpg' }));
  await settle();
  empty();
  await press('Add a file');
  await open('a');
  await act(async () => photo.reject(new Error('no')));
  await settle();
  empty();
  assert.equal(page.querySelector('[aria-live=polite]'), null);

  // In the same conversation all of it still arrives.
  await press('Add a file');
  await act(async () => photo.resolve({ uri: 'file:///a.jpg' }));
  await settle();
  assert.ok(button('Remove a.jpg'));
});

test('drafts: kept for each conversation, gone when sent', async () => {
  const kept = new Map();
  const storage = { getItem: async (key) => kept.get(key) ?? null, setItem: async (key, value) => void kept.set(key, value), removeItem: async (key) => void kept.delete(key) };
  const done = later();
  const open = (key, more) => show({ drafts: { storage, key }, onSend: () => done.promise, ...more });
  await open('a');
  await type('for a');
  await settle(450);
  assert.equal(JSON.parse(kept.get('a')).text, 'for a');
  await type('!');
  await open('b');
  assert.equal(field.text, '');
  assert.equal(JSON.parse(kept.get('a')).text, 'for a!');
  await type('for b');
  await act(async () => system.change.forEach((run) => run('background')));
  assert.equal(JSON.parse(kept.get('b')).text, 'for b');
  await open('a');
  assert.equal(field.text, 'for a!');
  await press('Send');
  assert.ok(!kept.has('a'));
  // Not sent after all, while another conversation is open: it waits where it belongs.
  await open('b');
  await act(async () => done.reject(new Error('offline')));
  await settle();
  assert.equal(field.text, 'for b');
  assert.equal(JSON.parse(kept.get('a')).text, 'for a!');
  kept.set('c', '{broken');
  await open('c');
  assert.equal(field.text, '');
});

test('typing before the draft is read loses neither', async () => {
  const slow = later();
  await show({ drafts: { key: 'a', storage: { getItem: () => slow.promise, setItem() {}, removeItem() {} } } });
  await type('new');
  await act(async () => slow.resolve(JSON.stringify({ text: 'old', mentions: [{ id: '1', start: 2, end: 90 }] })));
  await settle();
  assert.equal(field.text, 'old\nnew');
});

test('length, formatting, return key, editing', async () => {
  const sent = [];
  const changes = [];
  await show({ maxLength: 10, formatting: true, sendOnReturn: true, onSend: ({ text }) => { sent.push(text); }, onChange: ({ text }) => changes.push(text) });
  await type('123456789');
  assert.match(page.textContent, /1$/);
  await type('0123');
  assert.match(page.textContent, /3 characters too many/);
  assert.ok(off('Send'));
  await act(async () => field.props.onSubmitEditing({}));
  assert.deepEqual(sent, []);
  await act(async () => box$.current.setContent('word'));
  await act(async () => field.props.onSelectionChange({ nativeEvent: { selection: { start: 0, end: 4 } } }));
  await press('Bold');
  assert.deepEqual([field.text, field.caret], ['**word**', [2, 6]]);
  await act(async () => field.props.onSubmitEditing({}));
  assert.deepEqual(sent, ['**word**']);
  assert.equal(changes.at(-1), '');
  let cancelled = 0;
  await show({ replyTo: { title: 'Ana', text: 'See you', onCancel: () => { cancelled += 1; } } });
  await press('Cancel');
  assert.equal(cancelled, 1);
});

test('right-to-left text, and colors that can be read for any brand', async () => {
  const { contrast } = require('../dist/cjs/color.js');
  const { createLook } = require('../dist/cjs/theme.js');
  await show({});
  await type('مرحبا');
  assert.equal(flat(field.props.style).textAlign, 'right');
  for (const dark of [false, true]) for (const primary of ['#ffff00', '#1d4ed8', '#888888', '#000000', '#ffffff', '#ff5a5f']) {
    const { colors } = createLook(dark, { colors: { primary, danger: primary } });
    for (const [text, behind] of [['onPrimary', 'primary'], ['onDanger', 'danger'], ['primaryText', 'surface'], ['dangerText', 'background'], ['mutedText', 'surface'], ['placeholder', 'surface']]) assert.ok(contrast(colors[text], colors[behind]) >= 4.5, `${dark} ${primary} ${text}`);
  }
});
