// Runs the built package with stand-ins for React Native in jsdom. Every view is an element that keeps its props.
const { test, afterEach, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { JSDOM } = require('jsdom');
const { window } = new JSDOM('<div id="root"></div>');
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
if (!globalThis.navigator) globalThis.navigator = window.navigator;
let frames = new Map(), frameId = 0;
globalThis.requestAnimationFrame = (run) => (frames.set(++frameId, run), frameId);
globalThis.cancelAnimationFrame = (id) => frames.delete(id);
const React = require('react');
const { act } = require('react-dom/test-utils');
const { createRoot } = require('react-dom/client');
const h = React.createElement;

const log = { focus: [], scroll: [], said: [], drawn: [] };
/** Where things are on the screen. */
let boxOf;
const heard = new Set();
const element = (tag) => React.forwardRef(function Native({ children, ...props }, outer) {
  const ref = React.useRef(null);
  React.useImperativeHandle(outer, () => ({
    focus: () => { log.focus.push(props.testID); props.onFocus?.(); }, blur() {}, scrollTo: (to) => log.scroll.push(to),
    measureInWindow: (done) => { const [top, height] = boxOf(props.testID); done(0, top, 400, height); },
  }));
  React.useLayoutEffect(() => { ref.current.props = props; if (tag === 'field') log.drawn.push(props.testID); });
  return h(tag, { ref, 'data-id': props.testID }, children);
});
const native = {
  View: element('view'), Text: element('text'), ScrollView: element('scroll'), TextInput: element('field'), Pressable: element('press'),
  Image: element('picture'), ActivityIndicator: element('wait'), KeyboardAvoidingView: element('view'),
  Modal: ({ visible, children }) => (visible ? h('sheet', null, children) : null),
  FlatList: ({ data, renderItem, keyExtractor, ListEmptyComponent }) => h('list', null, data.length ? data.map((item) => h(React.Fragment, { key: keyExtractor(item) }, renderItem({ item }))) : ListEmptyComponent),
  PanResponder: { create: (config) => ({ panHandlers: { config } }) },
  useWindowDimensions: () => ({ width: 400, height: 800, fontScale: 1 }),
  AppState: { addEventListener: () => ({ remove() {} }) },
  useColorScheme: () => 'light', I18nManager: { isRTL: false }, Platform: { OS: 'ios' },
  Linking: { openSettings: async () => void log.said.push('settings') }, StyleSheet: { absoluteFill: {} },
  AccessibilityInfo: { announceForAccessibility: (text) => log.said.push(text) },
  Keyboard: { isVisible: () => !!log.typing, dismiss: () => log.focus.push(null), addListener: (name, run) => { const mine = { name, run }; heard.add(mine); return { remove: () => heard.delete(mine) }; } },
};
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'react-native' ? native : load.call(this, request, ...rest); };
const { answersOf, checkAnswers, DraftForm, Form, FormAnswers, formSender, noAccess, SendingList, sendLater } = require('..');
const { expoDevice, expoFiles } = require('../dist/cjs/expo.js');
const { createDrafts, createMemoryStorage, createOutbox, permanent } = require('../../react-native-drafts/dist/cjs/index.js');

let root, errors;
const report = console.error;
beforeEach(() => {
  errors = [];
  console.error = (...words) => errors.push(words.join(' '));
  for (const list of Object.values(log)) list.length = 0;
  boxOf = () => [0, 60];
  native.I18nManager.isRTL = false;
  root = createRoot(document.getElementById('root'));
});
afterEach(async () => {
  await act(async () => root.unmount());
  assert.equal(heard.size, 0);
  console.error = report;
  assert.deepEqual(errors.filter((text) => !/is using incorrect casing|is unrecognized in this browser|ReactDOMTestUtils/.test(text)), []);
});
const rest = async () => { while (frames.size) { const now = [...frames.values()]; frames.clear(); await act(async () => now.forEach((run) => run())); } };
const show = async (props) => { await act(async () => root.render(h(Form, { locale: 'en-US', ...props }))); await rest(); };
const find = (id) => document.querySelector(`[data-id="${id}"]`);
const props = (id) => find(id).props;
const type = (id, text) => act(async () => props(`input-${id}`).onChangeText(text));
const press = async (id) => { await act(async () => props(id).onPress()); await rest(); };
const one = (...fields) => ({ pages: [{ title: 'Vehicle', fields }] });
const form = one(
  { name: 'plate', type: 'text', label: 'Number plate', required: true },
  { name: 'damaged', type: 'yesno', label: 'Any damage?' },
  { name: 'what', type: 'text', label: 'What?', showIf: { damaged: true }, required: true },
  { name: 'km', type: 'number', label: 'Kilometers', min: 0 },
  { name: 'parts', type: 'list', label: 'Parts', fields: [{ name: 'count', type: 'number', label: 'Count' }] },
  { name: 'total', type: 'result', label: 'Total', value: { sum: 'parts', of: 'count' } },
);

test('fills in a form and sends it', async () => {
  const sent = [];
  await show({ form, onSubmit: (answers) => void sent.push(answers) });
  await type('plate', 'AB 1');
  await press('damaged-true');
  await type('what', 'Dent');
  await type('km', '1,200.5');
  await press('parts-add');
  const count = [...document.querySelectorAll('field')].at(-1).props;
  await act(async () => count.onChangeText('4'));
  assert.equal(find('result-total').textContent, '4');
  await press('form-submit');
  assert.deepEqual(sent, [{ plate: 'AB 1', damaged: true, what: 'Dent', km: 1200.5, parts: [{ count: 4 }], total: 4 }]);
});

test('typing writes nothing back to the phone and draws no other field', async () => {
  await show({ form });
  const before = props('input-plate').defaultValue;
  log.drawn.length = 0;
  for (const text of ['A', 'AB', 'ABC']) await type('plate', text);
  assert.equal(props('input-plate').defaultValue, before);
  assert.equal('value' in props('input-plate'), false);
  assert.deepEqual([...new Set(log.drawn)], ['input-plate']);
});

test('a value from elsewhere is shown', async () => {
  const ref = React.createRef();
  await show({ form, ref });
  await type('plate', 'A');
  const old = find('input-plate');
  await act(async () => ref.current.engine.set('plate', 'From a scan'));
  assert.notEqual(find('input-plate'), old);
  assert.equal(props('input-plate').defaultValue, 'From a scan');
});

test('an error stops the sending, is read aloud and gets the keyboard', async () => {
  const sent = [];
  await show({ form, onSubmit: (answers) => void sent.push(answers) });
  await press('form-submit');
  assert.deepEqual(sent, []);
  assert.equal(find('error-plate').textContent, 'Please fill this in.');
  assert.deepEqual([log.said, log.focus], [['Please fill this in.'], ['input-plate']]);
});

test('errors of the server stand at their fields', async () => {
  await show({ form, answers: { plate: 'A' }, onSubmit: async () => ({ errors: { plate: 'Unknown plate' } }) });
  await press('form-submit');
  assert.equal(find('error-plate').textContent, 'Unknown plate');
  await type('plate', 'B');
  assert.equal(find('error-plate'), null);
});

test('says when nothing could be sent, and lets it be tried again', async () => {
  const warn = console.warn; console.warn = () => {};
  let connected = false; const sent = [];
  await show({ form, answers: { plate: 'A' }, onSubmit: async (answers) => { if (!connected) throw new Error('No connection'); sent.push(answers); } });
  await press('form-submit');
  console.warn = warn;
  assert.equal(find('form-failed').textContent, 'This could not be sent. Please try again.');
  assert.deepEqual([log.said, props('form-submit').disabled ?? false], [['This could not be sent. Please try again.'], false]);
  connected = true;
  await press('form-submit');
  assert.deepEqual([find('form-failed'), sent.length], [null, 1]);
});

test('what is no number is an error once the field is left', async () => {
  await show({ form });
  await type('km', '12x');
  assert.equal(find('error-km'), null);
  await act(async () => props('input-km').onBlur());
  assert.equal(find('error-km').textContent, 'Please enter a number.');
});

test('"next" goes on to the next field that is there, and closes the keyboard after the last', async () => {
  await show({ form });
  await act(async () => props('input-plate').onSubmitEditing());
  await press('damaged-true');
  await act(async () => props('input-plate').onSubmitEditing());
  await act(async () => props('input-km').onSubmitEditing());
  assert.deepEqual(log.focus, ['input-km', 'input-what', null]);
});

test('the field being filled in stays above the keyboard, also when others appear', async () => {
  await show({ form });
  boxOf = (id) => (id === 'form' ? [0, 800] : [700, 80]);
  await act(async () => props('input-km').onFocus());
  await act(async () => heard.forEach(({ name, run }) => name === 'keyboardDidShow' && run({ endCoordinates: { screenY: 500 } })));
  await rest();
  assert.deepEqual(log.scroll.at(-1), { y: 700 + 80 - (500 - 16), animated: true });
  assert.equal(props('form').contentContainerStyle.paddingBottom, 316);
  await act(async () => props('form').onScroll({ nativeEvent: { contentOffset: { y: 296 } } }));
  boxOf = (id) => (id === 'form' ? [0, 800] : [404, 80]);
  await act(async () => props('form').onContentSizeChange());
  assert.equal(log.scroll.length, 1);
  // One of 90 comes, then it goes: the field stays where it was.
  boxOf = (id) => (id === 'form' ? [0, 800] : [494, 80]);
  await act(async () => props('form').onContentSizeChange());
  assert.deepEqual(log.scroll.at(-1), { y: 296 + 90, animated: false });
  await act(async () => props('form').onScroll({ nativeEvent: { contentOffset: { y: 386 } } }));
  boxOf = (id) => (id === 'form' ? [0, 800] : [314, 80]);
  await act(async () => props('form').onContentSizeChange());
  assert.deepEqual(log.scroll.at(-1), { y: 296, animated: false });
  await act(async () => heard.forEach(({ name, run }) => name === 'keyboardDidHide' && run()));
  assert.equal(props('form').contentContainerStyle.paddingBottom, 16);
});

test('it stays in its place with an attached keyboard too', async () => {
  await show({ form });
  boxOf = (id) => (id === 'form' ? [0, 800] : [404, 80]);
  await act(async () => props('input-km').onFocus());
  boxOf = (id) => (id === 'form' ? [0, 800] : [494, 80]);
  await act(async () => props('form').onContentSizeChange());
  assert.deepEqual(log.scroll, [{ y: 90, animated: false }]);
});

test('a long form is drawn in steps, and the button comes last', async () => {
  const long = one(...Array.from({ length: 300 }, (_, index) => ({ name: `q${index}`, type: 'text' })));
  await act(async () => root.render(h(Form, { form: long, onSubmit() {} })));
  assert.equal(document.querySelectorAll('field').length, 12);
  assert.equal(find('form-submit'), null);
  await rest();
  assert.equal(document.querySelectorAll('field').length, 300);
  assert.ok(find('form-submit'));
});

test('the same form made anew keeps the answers, another one takes over what fits', async () => {
  await show({ form });
  await type('plate', 'A');
  await show({ form: structuredClone(form) });
  const ref = React.createRef();
  await show({ form: one({ name: 'plate', type: 'text' }, { name: 'extra', type: 'text' }), ref });
  assert.deepEqual(ref.current.engine.answers(), { plate: 'A' });
});

test('numbers in other languages', () => {
  const { readNumber, writeNumber, pointOf } = require('../dist/cjs/numbers.js');
  assert.deepEqual([pointOf('de-DE'), pointOf('en-US')], [',', '.']);
  for (const [text, point, wanted] of [['1.234,5', ',', 1234.5], ['1.234', ',', 1234], ['1.5', ',', 1.5], ['1,5', '.', 1.5], ['1,234', '.', 1234], ['1 234,5', ',', 1234.5], ["1'234.5", '.', 1234.5], ['−3', '.', -3], ['٣٫٥', '٫', 3.5], ['', '.', undefined], ['1.2.3', '.', null], ['abc', '.', null], ['1e5', '.', null], ['-', '.', null], ['5.', '.', 5]])
    assert.equal(readNumber(text, point), wanted, text);
  assert.equal(writeNumber(1.5, ','), '1,5');
});

test('screen readers hear label, duty, choice and row', async () => {
  await show({ form, answers: { plate: 'A', damaged: true, what: 'x', parts: [{ count: 1 }] } });
  assert.equal(props('input-plate').accessibilityLabel, 'Number plate, required');
  assert.deepEqual(props('damaged-true').accessibilityState, { checked: true, disabled: false });
  assert.equal(props('parts-remove-0').accessibilityLabel, 'Remove, Parts 1');
});

const paged = {
  title: 'Inspection',
  version: 1,
  pages: [
    { title: 'Car', fields: [{ name: 'plate', type: 'text', label: 'Plate', required: true }, { name: 'damaged', type: 'yesno', label: 'Damage?' }] },
    { title: 'Damage', showIf: { damaged: true }, fields: [{ name: 'where', type: 'choices', label: 'Where?', options: ['Front', 'Side', 'Back'], required: true }] },
    { title: 'End', fields: [{ name: 'day', type: 'date', label: 'Day', default: '2027-03-05' }, { name: 'parts', type: 'list', label: 'Parts', fields: [{ name: 'part', type: 'text', label: 'Part' }] }] },
  ],
};
const text = () => document.body.textContent;

test('goes from page to page, stops at an error, and counts the pages that are there', async () => {
  const seen = [], sent = [];
  await show({ form: paged, onPage: (page) => seen.push(page), onSubmit: (answers) => void sent.push(answers) });
  assert.equal(props('form-progress').accessibilityLabel, 'Page 1 of 2');
  assert.equal(find('form-back'), null);
  await press('form-next');
  assert.equal(find('error-plate').textContent, 'Please fill this in.');
  await type('plate', 'AB');
  await press('damaged-true');
  assert.equal(props('form-progress').accessibilityLabel, 'Page 1 of 3');
  await press('form-next');
  assert.equal(log.said.at(-1), 'Page 2 of 3, Damage');
  assert.equal(find('input-plate'), null);
  await press('where-Side');
  await press('where-Front');
  await press('form-next');
  assert.equal(find('form-next'), null);
  await press('form-back');
  await press('form-back');
  assert.equal(props('input-plate').defaultValue, 'AB');
  await press('damaged-false');
  await press('form-next');
  await press('form-submit');
  assert.deepEqual(seen, [1, 2, 1, 0, 2]);
  assert.deepEqual(sent, [{ plate: 'AB', damaged: false, day: '2027-03-05' }]);
});

test('the summary shows answers as people read them, and a change leads back to it', async () => {
  const sent = [];
  await show({ form: paged, summary: true, startPage: 2, answers: { plate: 'AB', damaged: true, where: ['Front', 'Side'], day: '2027-03-05', parts: [{ part: 'Door' }] }, onSubmit: (answers) => void sent.push(answers) });
  await press('form-review');
  assert.equal(find('summary-where').textContent, 'Where?Front, Side');
  assert.equal(find('summary-day').textContent, 'DayMarch 5, 2027');
  assert.equal(find('summary-damaged').textContent, 'Damage?Yes');
  assert.match(text(), /Door/);
  await press('change-0');
  await type('plate', 'CD');
  await press('form-next');
  assert.equal(find('summary-plate').textContent, 'PlateCD');
  // A change can open questions elsewhere. Those come first.
  await press('change-1');
  await press('where-Front');
  await press('where-Side');
  await press('form-next');
  assert.equal(find('error-where').textContent, 'Please fill this in.');
  await press('where-Back');
  await press('form-next');
  await press('form-submit');
  assert.deepEqual(sent[0].where, ['Back']);
});

test('an error of the server opens the page of its field', async () => {
  await show({ form: paged, summary: true, startPage: 2, answers: { plate: 'AB' }, onSubmit: async () => ({ errors: { plate: 'Unknown' } }) });
  await press('form-review');
  await press('form-submit');
  assert.equal(find('error-plate').textContent, 'Unknown');
  assert.equal(log.focus.at(-1), 'input-plate');
  await type('plate', 'CD');
  await press('form-next');
  assert.ok(find('summary-plate'));
});

test('back tells whether there was a page before, for the button of Android', async () => {
  const ref = React.createRef();
  await show({ form: paged, ref, startPage: 2, answers: { plate: 'A' } });
  let went;
  await act(async () => { went = ref.current.back(); });
  assert.equal(went, true);
  assert.ok(find('input-plate'));
  assert.equal(ref.current.back(), false);
});

test('what could not be read is still there after another page', async () => {
  const two = { pages: [{ fields: [{ name: 'a', type: 'text' }] }, { fields: [{ name: 'km', type: 'number' }] }] };
  await show({ form: two, startPage: 1 });
  await type('km', '12x');
  await press('form-back');
  await press('form-next');
  assert.equal(props('input-km').defaultValue, '12x');
});

test('a choice from a long list, with a search that knows accents', async () => {
  const ref = React.createRef();
  const city = one({ name: 'city', type: 'choice', label: 'City', options: ['Zürich', 'Bern', 'Basel', 'Genf', 'Chur', 'Thun', 'Biel', 'Olten', 'Aarau'] });
  await show({ form: city, ref });
  assert.equal(props('open-city').accessibilityLabel, 'City, Choose');
  await press('open-city');
  await act(async () => props('sheet-search').onChangeText('zur'));
  assert.equal(document.querySelectorAll('list press').length, 1);
  await act(async () => props('sheet-search').onChangeText('xyz'));
  assert.match(text(), /Nothing found/);
  await act(async () => props('sheet-search').onChangeText('zur'));
  await press('city-Zürich');
  assert.equal(document.querySelector('sheet'), null);
  assert.equal(props('open-city').accessibilityLabel, 'City, Zürich');
  assert.deepEqual(ref.current.engine.answers(), { city: 'Zürich' });
});

test('several choices stay in the order of the form and stop at the most', async () => {
  const ref = React.createRef();
  await show({ form: one({ name: 'c', type: 'choices', label: 'C', options: ['a', 'b', 'c'], minChoices: 2, maxChoices: 2 }), ref });
  await press('c-c');
  assert.equal(find('error-c'), null);
  await press('c-a');
  assert.deepEqual(ref.current.engine.answers(), { c: ['a', 'c'] });
  assert.equal(props('c-b').disabled, true);
  await press('c-a');
  assert.equal(find('error-c').textContent, 'Please choose at least 2.');
});

test('a date from the calendar, in the language of the form', async () => {
  const ref = React.createRef();
  await show({ form: one({ name: 'day', type: 'date', label: 'Tag', min: '2027-02-10', max: '2027-04-20' }), ref, locale: 'de-DE' });
  await press('open-day');
  await press('month-after');
  if (find('years').textContent !== 'März 2027') await press('month-before');
  assert.equal(find('years').textContent, 'März 2027');
  // A month in Germany begins on Monday: the 1st of March 2027 is one.
  assert.match(document.querySelector('sheet').textContent, /Mo.*Di.*So/);
  await press('month-after');
  assert.equal(props('month-after').disabled, true);
  assert.equal(props('day-2027-04-21').disabled, true);
  await press('day-2027-04-05');
  assert.equal(props('open-day').accessibilityLabel, 'Tag, 5. April 2027');
  await act(async () => ref.current.engine.set('day', '2027-01-01'));
  assert.equal(find('error-day').textContent, 'Please choose 10. Februar 2027 or later.');
  await press('open-day');
  await press('sheet-clear');
  assert.deepEqual(ref.current.engine.answers(), {});
});

test('a year is chosen in one step, as for a birthday', async () => {
  const ref = React.createRef();
  await show({ form: one({ name: 'day', type: 'date', label: 'Born', max: 'today-18y' }), ref, answers: { day: '1990-02-28' } });
  await press('open-day');
  await press('years');
  await press('Choose a year--30');
  await press('day-1960-02-29');
  assert.deepEqual(ref.current.engine.answers(), { day: '1960-02-29' });
});

test('a time in steps, only between the first and the last', async () => {
  const ref = React.createRef();
  await show({ form: one({ name: 'at', type: 'time', label: 'At', min: '08:30', max: '17:00', step: 15 }), ref, answers: { at: '09:15' } });
  assert.match(props('open-at').accessibilityLabel, /At, 9:15\sAM/);
  await press('open-at');
  assert.equal(props('Hour-7').disabled, true);
  await press('Hour-8');
  assert.equal(props('Minute-15').disabled, true);
  assert.equal(props('Minute-30').accessibilityState.checked, true);
  await press('sheet-done');
  assert.deepEqual(ref.current.engine.answers(), { at: '08:30' });
});

test('a rating with stars and one with numbers', async () => {
  const ref = React.createRef();
  await show({ form: one({ name: 's', type: 'rating', label: 'Service' }, { name: 'n', type: 'rating', label: 'Recommend', min: 0, max: 10, lowLabel: 'Never', highLabel: 'Surely' }), ref });
  await press('s-4');
  assert.equal(find('field-s').textContent, 'Service★★★★☆');
  assert.equal(props('s-4').accessibilityLabel, '4 of 5');
  await press('n-0');
  assert.equal(props('n-0').accessibilityLabel, '0 of 10, Never');
  assert.deepEqual(ref.current.engine.answers(), { s: 4, n: 0 });
  await press('s-4');
  assert.deepEqual(ref.current.engine.answers(), { n: 0 });
});

test('a slider: dragged, pressed, by screen reader, and from the right', async () => {
  const ref = React.createRef();
  await show({ form: one({ name: 's', type: 'slider', label: 'Fuel', min: 0, max: 100, step: 5 }), ref });
  const answer = () => ref.current.engine.answers().s;
  assert.equal(find('value-s').textContent, '–');
  await act(async () => props('slider-s').onLayout({ nativeEvent: { layout: { width: 228 } } }));
  const { config } = props('slider-s');
  assert.equal(config.onMoveShouldSetPanResponder(null, { dx: 5, dy: 9 }), false);
  assert.equal(config.onMoveShouldSetPanResponder(null, { dx: 9, dy: 5 }), true);
  const down = (x) => act(async () => props('slider-s').onTouchStart({ nativeEvent: { locationX: x, pageX: x + 16, pageY: 0 } }));
  const up = (x) => act(async () => props('slider-s').onTouchEnd({ nativeEvent: { locationX: x, pageX: x + 16, pageY: 0 } }));
  await down(114);
  await up(114);
  assert.equal(answer(), 50);
  await down(114);
  await act(async () => { config.onPanResponderGrant(null, { dx: 5, dy: 0 }); config.onPanResponderMove(null, { dx: 20, dy: 0, moveX: 130 + 20 }); });
  assert.equal(props('form').scrollEnabled, false);
  await act(async () => config.onPanResponderRelease({ nativeEvent: { pageX: 130 + 42 } }));
  assert.equal(props('form').scrollEnabled, true);
  await up(114);
  assert.equal(answer(), 70);
  await act(async () => props('slider-s').onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } }));
  assert.equal(answer(), 65);
  // With the keyboard open the touch is taken at once, but only a move along the line changes something.
  assert.equal(config.onStartShouldSetPanResponder(), false);
  log.typing = true;
  assert.equal(config.onStartShouldSetPanResponder(), true);
  await down(114);
  await act(async () => { config.onPanResponderGrant(null, { dx: 0, dy: 0 }); config.onPanResponderMove(null, { dx: 6, dy: 30, moveX: 136 }); config.onPanResponderRelease({ nativeEvent: { pageX: 136 } }); });
  assert.equal(answer(), 65);
  native.I18nManager.isRTL = true;
  await down(14);
  await up(14);
  assert.equal(answer(), 100);
});

test('notes and pictures have no answer, and a picture that fails says what it shows', async () => {
  const ref = React.createRef();
  await show({ form: one({ name: 'n', type: 'note', label: 'Read this', text: 'Safety first.' }, { name: 'p', type: 'picture', source: 'https://example.com/a.png', description: 'Where the number stands' }), ref });
  assert.equal(props('picture-p').accessibilityLabel, 'Where the number stands');
  await act(async () => props('picture-p').onError());
  assert.match(text(), /Safety first\.Where the number stands/);
  assert.deepEqual(ref.current.engine.answers(), {});
});

test('another language keeps what was entered, also in hidden fields', async () => {
  const ref = React.createRef();
  await show({ form, ref, answers: { plate: 'A', damaged: true, what: 'Dent' } });
  await press('damaged-false');
  await show({ form, ref, locale: 'de-DE', labels: { yes: 'Ja', mustAnswer: 'Pflicht' } });
  assert.equal(props('input-plate').accessibilityLabel, 'Number plate, Pflicht');
  await press('damaged-true');
  assert.equal(ref.current.engine.answers().what, 'Dent');
});

const wait = (time) => act(async () => { await new Promise((done) => setTimeout(done, time)); });
const showDraft = async (props) => { await act(async () => root.render(h(DraftForm, { locale: 'en-US', draftKey: 'car-1', form: paged, ...props }))); await wait(20); await rest(); };

test('a draft: asks, goes on where it was, and is gone once it was sent', async () => {
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const status = [];
  await showDraft({ drafts, onDraftStatus: (now) => status.push(now) });
  await wait(20);
  assert.equal(await drafts.read('car-1'), null);
  await type('plate', 'AB');
  await press('damaged-true');
  await press('form-next');
  await press('where-Side');
  await wait(30);
  assert.equal(status.at(-1), 'saved');
  await act(async () => root.unmount());
  root = createRoot(document.getElementById('root'));

  let refuse = true;
  await showDraft({ drafts, onSubmit: async () => (refuse ? { errors: { plate: 'Unknown' } } : undefined) });
  assert.match(text(), /already begun/);
  await press('draft-resume');
  assert.equal(props('where-Side').accessibilityState.checked, true);
  await press('form-next');
  await press('form-submit');
  await wait(20);
  assert.equal(find('error-plate').textContent, 'Unknown');
  assert.equal((await drafts.read('car-1')).value.answers.plate, 'AB');
  refuse = false;
  await type('plate', 'CD');
  await press('form-next');
  await press('form-next');
  await press('form-submit');
  await wait(20);
  assert.equal(await drafts.read('car-1'), null);
});

test('a draft form has the same handle as a form, on each page', async () => {
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const ref = React.createRef(); const sent = [];
  await showDraft({ drafts, ref, onSubmit: (answers) => void sent.push(answers) });
  await wait(20);
  assert.equal(ref.current.back(), false);
  await type('plate', 'AB');
  await press('damaged-true');
  await press('form-next');
  let went; await act(async () => { went = ref.current.back(); });
  assert.equal(went, true);
  assert.equal(props('input-plate').defaultValue, 'AB');
  assert.equal(ref.current.engine.answers().plate, 'AB');
  await press('damaged-false');
  await act(async () => { await ref.current.submit(); });
  assert.equal(sent.length, 1);
});

test('a draft of an older form: says so, and leaves out what no longer fits', async () => {
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const old = drafts.open('car-1');
  old.save({ version: 0, page: 9, answers: { plate: 5, damaged: true, where: ['Roof', 'Side'], gone: 'x', day: '5.3.2027' } });
  await old.close();
  const ref = React.createRef();
  await showDraft({ drafts, ref });
  assert.match(text(), /has changed since/);
  await press('draft-resume');
  assert.deepEqual(ref.current.engine.answers(), { damaged: true, where: ['Side'] });
  await act(async () => root.unmount());
  root = createRoot(document.getElementById('root'));
  await showDraft({ drafts });
  await press('draft-again');
  await wait(20);
  assert.equal(await drafts.read('car-1'), null);
  assert.equal(props('input-plate').defaultValue, '');
});

const jpg = (name) => ({ uri: `file:///cache/${name}.jpg`, name: `${name}.jpg`, type: 'image/jpeg', size: 10 });
const visit = one(
  { name: 'photos', type: 'photo', label: 'Photos', max: 3, required: true },
  { name: 'papers', type: 'file', label: 'Papers', types: ['application/pdf'], maxSize: 1 },
  { name: 'signature', type: 'signature', label: 'Driver', required: true },
  { name: 'where', type: 'location', label: 'Where' },
  { name: 'code', type: 'text', label: 'Code', scan: ['qr'] },
);
const drawing = { width: 100, height: 50, strokes: [{ points: [1, 2, 3, 0, 40, 20, 2, 9] }] };
const Signatures = { SignatureField: native.View, Signature: native.View };

test('photos: taken, chosen, looked at, removed, no more than allowed', async () => {
  const ref = React.createRef(); const asked = [];
  const device = { takePhoto: async () => [jpg('a')], choosePhotos: async ({ limit }) => { asked.push(limit); return [jpg('b'), jpg('c'), jpg('d')]; } };
  await show({ form: visit, ref, device });
  await press('photos-take');
  await press('photos-choose');
  assert.deepEqual(asked, [2]);
  assert.deepEqual(ref.current.engine.answers().photos.map(({ name }) => name), ['a.jpg', 'b.jpg', 'c.jpg']);
  assert.equal(find('photos-take'), null);
  assert.equal(props('photos-photo-1').accessibilityLabel, 'Photo 2 of 3');
  await press('photos-photo-1');
  assert.equal(document.querySelector('sheet picture').props.source.uri, 'file:///cache/b.jpg');
  await press('photo-close');
  await press('photos-remove-1');
  assert.deepEqual(ref.current.engine.answers().photos.map(({ name }) => name), ['a.jpg', 'c.jpg']);
  await press('photos-remove-0');
  await press('photos-remove-0');
  assert.equal(find('error-photos').textContent, 'Please fill this in.');
  // Nobody can see that a picture of an iPhone is one Android cannot show, unless it is said.
  await press('photos-take');
  await act(async () => document.querySelector('[data-id="photos-photo-0"] picture').props.onError());
  assert.match(find('photos-photo-0').textContent, /No preview/);
});

test('only the camera, only the gallery, and nothing at all', async () => {
  const device = { takePhoto: async () => null, choosePhotos: async () => null };
  await show({ form: one({ name: 'a', type: 'photo', from: 'camera' }, { name: 'b', type: 'photo', from: 'gallery' }, { name: 'c', type: 'file' }, { name: 'd', type: 'signature' }, { name: 'e', type: 'location' }), device });
  assert.ok(find('a-take') && !find('a-choose') && !find('b-take') && find('b-choose'));
  await press('a-take');
  assert.equal(find('error-a'), null);
  for (const id of ['c', 'd', 'e']) assert.match(find(`field-${id}`).textContent, /cannot be filled in with this version/);
});

test('no access and other trouble are said, with a way to the settings', async () => {
  let error = noAccess();
  const warn = console.warn; const warned = []; console.warn = (...words) => warned.push(words);
  await show({ form: visit, device: { takePhoto: async () => { throw error; } } });
  await press('photos-take');
  assert.match(find('trouble-photos').textContent, /may not use/);
  await press('settings-photos');
  assert.equal(log.said.at(-1), 'settings');
  assert.equal(warned.length, 0);
  error = new Error('Camera is broken');
  await press('photos-take');
  console.warn = warn;
  assert.match(find('trouble-photos').textContent, /did not work/);
  assert.equal(find('settings-photos'), null);
  assert.equal(warned.length, 1);
});

test('files, a signature, a location and a code', async () => {
  const sent = [];
  const pdf = { uri: 'file:///cache/My%20offer.pdf', type: 'application/pdf', size: 2500 };
  const device = {
    choosePhotos: async () => [jpg('a')], chooseFiles: async ({ types }) => (assert.deepEqual(types, ['application/pdf']), [pdf]),
    locate: async () => ({ latitude: 52.5200066, longitude: 13.404954, accuracy: 12, at: '2026-12-28T10:00:00.000Z', altitude: 5 }),
    Scanner: native.View, signature: Signatures,
  };
  await show({ form: visit, device, summary: true, onSubmit: (answers) => void sent.push(answers) });
  await press('photos-choose');
  await press('papers-choose');
  assert.match(find('papers-file-0').textContent, /My offer\.pdf2 KB/);
  await press('form-review');
  assert.equal(props('sign-signature').error, 'Please fill this in.');
  assert.equal(find('error-signature'), null);
  await act(async () => props('sign-signature').onChange(drawing));
  assert.equal(props('sign-signature').error, undefined);
  assert.equal(props('sign-signature').labels.pad, 'Driver, required');
  await press('locate-where');
  assert.equal(find('value-where').textContent, '52.52001; 13.40495 ± 12 m');
  await press('scan-code');
  const scanner = document.querySelector('sheet view view').firstChild.props;
  assert.deepEqual(scanner.kinds, ['qr']);
  await act(async () => scanner.onCode('4006381333931'));
  assert.equal(document.querySelector('sheet'), null);
  assert.equal(props('input-code').defaultValue, '4006381333931');
  await press('form-review');
  assert.ok(find('summary-photos-photo-0') && find('summary-papers-file-0'));
  assert.equal(find('summary-photos-remove-0'), null);
  assert.match(find('summary-where').textContent, /52\.52001/);
  await press('form-submit');
  assert.deepEqual(sent[0], { photos: [jpg('a')], papers: [{ uri: pdf.uri, name: 'My offer.pdf', type: pdf.type, size: 2500 }], signature: drawing, where: { latitude: 52.5200066, longitude: 13.404954, accuracy: 12, at: '2026-12-28T10:00:00.000Z' }, code: '4006381333931' });
  assert.deepEqual(checkAnswers(visit, JSON.parse(JSON.stringify(sent[0]))), { answers: sent[0], errors: [], unchecked: [] });
});

test('a row that is gone when its photo or location arrives', async () => {
  const ref = React.createRef(); let give;
  const parts = one({ name: 'parts', type: 'list', label: 'Parts', minRows: 1, fields: [{ name: 'photos', type: 'photo' }, { name: 'at', type: 'location' }] });
  const later = () => new Promise((done) => { give = done; });
  await show({ form: parts, ref, device: { takePhoto: later, locate: later } });
  const id = ref.current.engine.idAt('parts[0].photos');
  await press(`${id}-take`);
  await press('parts-remove-0');
  await act(async () => give([jpg('a')]));
  await press('parts-add');
  await press(`locate-${ref.current.engine.idAt('parts[0].at')}`);
  await press('parts-remove-0');
  await act(async () => give({ latitude: 1, longitude: 2 }));
  assert.deepEqual(ref.current.engine.answers(), {});
  await assert.rejects(ref.current.addFiles('parts[4].photos', [jpg('a')]), /no field/);
});

/** Files as a phone has them: copies get another name, and all addresses change when the app is updated. */
const phone = () => {
  const kept = new Map();
  let home = 'file:///one', count = 0;
  const files = { keep: async (uri) => { if (uri.includes('full')) throw new Error('No space left'); const name = `kept-${++count}`; kept.set(name, uri); return name; }, uri: (name) => `${home}/${name}`, remove: (name) => kept.delete(name) };
  return { kept, files, update: () => { home = 'file:///two'; } };
};
const again = async () => { await act(async () => root.unmount()); root = createRoot(document.getElementById('root')); };
const small = one({ name: 'plate', type: 'text' }, { name: 'photos', type: 'photo' });

test('photos of a draft: copied, found after an update of the app, and removed once sent', async () => {
  const { kept, files, update } = phone();
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const device = { files, takePhoto: async () => [jpg('a')], choosePhotos: async () => [jpg('b'), jpg('c')] };
  await showDraft({ drafts, form: small, device });
  await press('photos-take');
  await press('photos-choose');
  await press('photos-remove-1');
  await wait(30);
  const draft = (await drafts.read('car-1')).value;
  assert.deepEqual(draft.files, ['kept-1', 'kept-2', 'kept-3']);
  assert.doesNotMatch(JSON.stringify(draft), /file:/);
  await again();
  update();
  const sent = [];
  let refuse = true;
  await showDraft({ drafts, form: small, device, onSubmit: async (answers) => { sent.push(answers); assert.equal(kept.size, 3); if (refuse) throw new Error('Offline'); } });
  await press('draft-resume');
  const warn = console.warn; console.warn = () => {};
  await press('form-submit');
  await wait(20);
  console.warn = warn;
  assert.equal(kept.size, 3);
  refuse = false;
  await press('form-submit');
  await wait(20);
  assert.deepEqual(sent[1].photos.map(({ uri }) => uri), ['file:///two/kept-1', 'file:///two/kept-3']);
  assert.equal(kept.size, 0);
  assert.equal(await drafts.read('car-1'), null);
});

test('starting again removes the photos of the draft', async () => {
  const { kept, files } = phone();
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const device = { files, takePhoto: async () => [jpg('a')] };
  await showDraft({ drafts, form: small, device });
  await press('photos-take');
  await wait(30);
  await again();
  await showDraft({ drafts, form: small, device });
  await press('draft-again');
  await wait(20);
  assert.equal(kept.size, 0);
  assert.equal(find('photos-photo-0'), null);
});

test('a photo that was taken while Android closed the app comes back', async () => {
  const { files } = phone();
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const ref = React.createRef();
  await showDraft({ drafts, form: small, device: { files, takePhoto: () => new Promise(() => {}) } });
  await press('photos-take');
  await wait(30);
  const { waiting } = (await drafts.read('car-1')).value;
  assert.equal(waiting.at, 'photos');
  assert.ok(Math.abs(Date.now() - waiting.since) < 5000);
  await again();
  await showDraft({ drafts, form: small, ref, device: { files, pending: async (since) => (assert.equal(since, waiting.since), [jpg('late')]) } });
  await press('draft-resume');
  await wait(30);
  assert.equal(ref.current.engine.answers().photos[0].name, 'late.jpg');
  assert.equal((await drafts.read('car-1')).value.waiting, undefined);
});

test('opening the camera and going back leaves no draft', async () => {
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  await showDraft({ drafts, form: small, device: { files: phone().files, takePhoto: async () => { await new Promise((done) => setTimeout(done, 15)); return null; } } });
  await press('photos-take');
  await wait(50);
  assert.equal(await drafts.read('car-1'), null);
});

test('a photo that cannot be kept is said, and those before it stay', async () => {
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const ref = React.createRef();
  await showDraft({ drafts, form: small, ref, device: { files: phone().files, choosePhotos: async () => [jpg('a'), jpg('full')] } });
  const warn = console.warn; console.warn = () => {};
  await press('photos-choose');
  console.warn = warn;
  assert.match(find('trouble-photos').textContent, /did not work/);
  assert.equal(ref.current.engine.answers().photos.length, 1);
});

test('the form waits for photos that are being copied', async () => {
  let done; const sent = [];
  const ref = React.createRef();
  const drafts = createDrafts({ storage: createMemoryStorage(), delay: 1 });
  const files = { ...phone().files, keep: () => new Promise((give) => { done = give; }) };
  await showDraft({ drafts, form: small, ref, device: { files, takePhoto: async () => [jpg('a')] }, onSubmit: (answers) => void sent.push(answers) });
  await press('photos-take');
  assert.equal(props('form-submit').disabled, true);
  let result; await act(async () => { result = ref.current.submit(); });
  assert.equal(sent.length, 0);
  await act(async () => { done('x'); await result; });
  assert.equal(sent[0].photos.length, 1);
  assert.equal(!!props('form-submit').disabled, false);
});

const rows = { version: 3, title: 'Return', pages: [{ fields: [{ name: 'photos', type: 'photo' }, { name: 'parts', type: 'list', fields: [{ name: 'uri', type: 'text' }, { name: 'photos', type: 'photo' }] }] }] };
const filled = { photos: [jpg('a')], parts: [{ uri: 'not a file' }, { photos: [jpg('b'), jpg('c')] }] };

test('sent later: each file once, then the answers, also after the app was closed', async () => {
  const { kept, files } = phone();
  const storage = createMemoryStorage();
  let online = false, broken = true; const uploads = [], sent = [];
  const make = () => {
    let tell;
    const outbox = createOutbox({
      storage, files, backoff: () => 1e6, network: (listener) => { tell = listener; listener(online); },
      handlers: { visit: formSender({
        upload: async (file, { id, onProgress }) => { uploads.push(`${file.name} ${kept.get(file.uri.split('/').pop())}`); assert.match(id, /-\d$/); onProgress(0.5); if (file.name === 'c.jpg' && broken) throw new Error('Too slow'); return `https://example.com/${file.name}`; },
        send: async (answers, { title, version }) => { sent.push({ answers, title, version }); },
      }) },
    });
    return { outbox, connect: () => { online = true; tell(true); } };
  };
  const first = make();
  await sendLater(first.outbox, 'visit', rows, filled);
  assert.equal(kept.size, 3);
  assert.doesNotMatch(JSON.stringify(first.outbox.getState().jobs[0].payload), /file:/);
  await act(async () => root.render(h(SendingList, { outbox: first.outbox })));
  assert.match(document.body.textContent, /ReturnWaits for a connection/);
  await act(async () => first.connect());
  await wait(20);
  assert.equal(sent.length, 0);
  first.outbox.close();
  broken = false;
  const second = make();
  await wait(20);
  assert.deepEqual(uploads, ['a.jpg file:///cache/a.jpg', 'b.jpg file:///cache/b.jpg', 'c.jpg file:///cache/c.jpg', 'c.jpg file:///cache/c.jpg']);
  const there = (name) => ({ ...jpg(name), uri: `https://example.com/${name}.jpg` });
  assert.deepEqual(sent, [{ title: 'Return', version: 3, answers: { photos: [there('a')], parts: [{ uri: 'not a file' }, { photos: [there('b'), there('c')] }] } }]);
  assert.equal(kept.size, 0);
  second.outbox.close();
});

test('a form the server refuses: said in the list, opened again with its photos, tried again, deleted', async () => {
  const { kept, files } = phone();
  const opened = [], removed = []; let go;
  const outbox = createOutbox({ storage: createMemoryStorage(), files, handlers: { visit: formSender({ upload: async (file, { onProgress }) => { if (file.name === 'b.jpg') { onProgress(0.5); await new Promise((done) => { go = done; }); } return 'https://example.com/x'; }, send: () => { throw permanent('This plate is not known.'); } }) } });
  await act(async () => root.render(h(SendingList, { outbox, onOpen: (job) => opened.push(answersOf(job)), onRemove: (job) => removed.push(job.id) })));
  assert.equal(document.body.textContent, '');
  let id; await act(async () => { id = await sendLater(outbox, 'visit', rows, filled, { title: 'Car 7' }); });
  await wait(20);
  assert.match(document.body.textContent, /Car 7Sending file 2 of 3/);
  await act(async () => go());
  await wait(20);
  assert.match(find(`sending-${id}`).textContent, /Not sent: This plate is not known\./);
  await press(`reopen-${id}`);
  assert.deepEqual(opened[0].parts[1].photos.map(({ uri, name }) => [kept.has(uri.split('/').pop()), name]), [[true, 'b.jpg'], [true, 'c.jpg']]);
  await press(`delete-${id}`);
  assert.deepEqual(removed, [id]);
  await press(`retry-${id}`);
  await wait(20);
  assert.equal(outbox.getState().jobs[0].state, 'failed');
  await act(async () => outbox.remove(id));
  assert.equal(document.body.textContent, '');
  assert.equal(kept.size, 0);
  outbox.close();
});

test('a photo that was taken while Android had closed the app', async () => {
  const now = Date.now(); let files = [];
  class Directory { constructor(...parts) { this.uri = parts.join('/'); this.exists = this.uri === 'file:///cache/ImagePicker'; } list() { return files; } }
  const make = (native) => expoDevice({ FileSystem: { Paths: { document: 'file:///doc', cache: 'file:///cache' }, Directory }, ImagePicker: { getPendingResultAsync: native } });
  const file = (name, time, size = 5) => ({ uri: `file:///cache/ImagePicker/${name}`, lastModified: now + time, size });
  const device = make(async () => null);
  const since = now - 60000;
  assert.equal(await device.pending(since), null);
  // One from before, an empty one, something else, the one that was taken, and one of another form since the app is back.
  files = [file('new.jpeg', 60000), file('mine.jpeg', -20000), file('later.jpeg', -10000), file('old.jpeg', -90000), file('empty.jpeg', -30000, 0), { uri: 'file:///cache/ImagePicker/sub' }, file('x.mp4', -40000)];
  assert.deepEqual(await device.pending(since), [{ uri: 'file:///cache/ImagePicker/mine.jpeg', type: 'image/jpeg', size: 5 }]);
  files = [file('new.jpeg', 60000)];
  assert.equal(await device.pending(since), null);
  // Hours later it is no longer from that camera.
  files = [file('mine.jpeg', -20000)];
  assert.equal(await device.pending(now - 5 * 3600000), null);
  // What the picker remembers comes first.
  assert.equal((await make(async () => ({ canceled: false, assets: [{ uri: 'file:///b.jpg', width: 1, height: 1 }] })).pending(since))[0].uri, 'file:///b.jpg');
});

test('the modules of Expo', async () => {
  const disk = new Set(['file:///cache/a.jpg']); const asked = [];
  class Directory { constructor(...parts) { this.uri = parts.map((part) => part.uri ?? part).join('/'); } create() {} }
  class File { constructor(...parts) { this.uri = parts.map((part) => part.uri ?? part).join('/'); } get exists() { return disk.has(this.uri); } async copy(to) { if (!this.exists) throw new Error('gone'); disk.add(to.uri); } delete() { disk.delete(this.uri); } }
  const FileSystem = { Paths: { document: 'file:///doc' }, Directory, File };
  const photo = { uri: 'file:///cache/a.jpg', width: 4, height: 3, fileName: null, fileSize: 9 };
  let granted = true;
  const device = expoDevice({
    FileSystem,
    ImagePicker: { requestCameraPermissionsAsync: async () => ({ granted }), launchCameraAsync: async (options) => (asked.push(options), { canceled: false, assets: [photo] }), launchImageLibraryAsync: async (options) => (asked.push(options), { canceled: true, assets: null }), getPendingResultAsync: async () => ({ code: 'E', message: 'x' }) },
    DocumentPicker: { getDocumentAsync: async (options) => (asked.push(options), { canceled: false, assets: [{ uri: 'file:///cache/x', name: 'x.pdf', mimeType: 'application/pdf' }] }) },
    Location: { requestForegroundPermissionsAsync: async () => ({ granted }), getCurrentPositionAsync: () => (granted === 'slow' ? new Promise(() => {}) : Promise.resolve({ coords: { latitude: 1, longitude: 2, accuracy: 3.6 }, timestamp: 0 })) },
  }, { quality: 0.5, locationTimeout: 0.01 });
  assert.deepEqual(await device.takePhoto(), [{ uri: photo.uri, name: undefined, type: 'image/jpeg', size: 9, width: 4, height: 3 }]);
  assert.equal(await device.choosePhotos({ limit: 2 }), null);
  assert.equal(asked[0].quality, 0.5);
  assert.deepEqual([asked[1].allowsMultipleSelection, asked[1].selectionLimit, asked[1].preferredAssetRepresentationMode], [true, 2, 'compatible']);
  assert.equal((await device.chooseFiles({ limit: 1 }))[0].type, 'application/pdf');
  assert.deepEqual([asked[2].type, asked[2].multiple], ['*/*', false]);
  assert.equal(await device.pending(0), null);
  assert.deepEqual(await device.locate(), { latitude: 1, longitude: 2, accuracy: 4, at: '1970-01-01T00:00:00.000Z' });
  granted = 'slow';
  await assert.rejects(device.locate(), /in time/);
  granted = false;
  await assert.rejects(device.takePhoto(), (error) => error.noAccess);
  await assert.rejects(device.locate(), (error) => error.noAccess);
  assert.equal(device.Scanner, undefined);
  const name = await device.files.keep(photo.uri);
  assert.match(name, /\.jpg$/);
  assert.ok(disk.has(device.files.uri(name)) && device.files.uri(name).startsWith('file:///doc/forms/'));
  device.files.remove(name);
  device.files.remove(name);
  assert.equal(disk.size, 1);
  assert.match(expoFiles(FileSystem, 'outbox').uri('a'), /doc\/outbox\/a$/);
});

test('the scanner of Expo asks for the camera first', async () => {
  let granted = false; const seen = [];
  const { Scanner } = expoDevice({ Camera: { CameraView: native.View, Camera: { requestCameraPermissionsAsync: async () => ({ granted }) } } });
  await show({ form: visit, device: { Scanner } });
  await press('scan-code');
  assert.match(find('trouble-code').textContent, /may not use/);
  assert.equal(document.querySelector('sheet'), null);
  granted = true;
  await act(async () => root.render(h(Scanner, { onCode: (text) => seen.push(text), onError: assert.fail })));
  const camera = document.querySelector('view').props;
  assert.ok(camera.barcodeScannerSettings.barcodeTypes.includes('ean13'));
  camera.onBarcodeScanned({ data: 'x' });
  assert.deepEqual(seen, ['x']);
});

const places = { language: 'en', pages: [{ fields: [
  { name: 'country', type: 'choice', label: { en: 'Country', de: 'Land' }, options: ['de', 'fr'] },
  { name: 'city', type: 'choice', label: { en: 'City', de: 'Stadt' }, optionsFrom: { url: 'https://x.org/{country}' } },
] }] };
const choose = async (id) => { await press(id); await act(async () => new Promise((done) => setTimeout(done, 300))); await rest(); };

test('options of a server: waits, loads, fails, tries again', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const asked = []; let answer = async () => { throw new Error('offline'); };
  const loadOptions = (request) => { asked.push(request); return answer(request); };
  await show({ form: places, loadOptions, summary: true, onSubmit() {} });
  assert.equal(find('options-city').textContent, 'Please answer “Country” first.');
  assert.equal(props('open-city').disabled, true);
  await choose('country-de');
  assert.equal(find('options-city').textContent, 'The options could not be loaded.');
  assert.match(props('reload-city').accessibilityLabel, /City.*Try again/);
  let ready; answer = () => new Promise((done) => { ready = done; });
  await press('reload-city');
  assert.equal(find('options-city').textContent, 'Loading…');
  await act(async () => ready([{ value: 'b', label: 'Berlin' }]));
  assert.equal(find('options-city'), null);
  await press('open-city');
  await press('city-b');
  assert.match(find('open-city').textContent, /Berlin/);
  await press('form-review');
  assert.match(find('summary-city').textContent, /Berlin/);
  await press('form-back');
  answer = async () => ['Paris'];
  await choose('country-fr');
  assert.doesNotMatch(find('open-city').textContent, /Berlin/);
  assert.deepEqual(asked.map(({ url, name, language }) => [url, name, language]), [['https://x.org/de', 'city', 'en-US'], ['https://x.org/de', 'city', 'en-US'], ['https://x.org/fr', 'city', 'en-US']]);
});

test('without loadOptions they are fetched, and one request is enough for several rows', async (t) => {
  const fetched = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => { fetched.push([url, options.credentials]); return { ok: true, json: async () => ['a', 'b'] }; });
  await show({ form: one({ name: 'l', type: 'list', label: 'L', minRows: 2, fields: [{ name: 'c', type: 'choice', menu: false, optionsFrom: { url: 'https://x.org/all' } }] }), answers: { l: [{ c: 'b' }, {}] } });
  await rest();
  assert.deepEqual(fetched, [['https://x.org/all', 'omit']]);
  assert.equal(document.querySelectorAll('[data-id$="/c-b"]').length, 2);
});

test('the texts follow the language, and the answers stay', async () => {
  await show({ form: places, loadOptions: async () => ['Berlin'] });
  await choose('country-de');
  assert.match(find('field-country').textContent, /Country/);
  await show({ form: places, loadOptions: async () => ['Berlin'], locale: 'de-DE' });
  assert.match(find('field-country').textContent, /Land/);
  assert.equal(props('country-de').accessibilityState.checked, true);
});

test('shows answers that were sent', async () => {
  const old = { title: { en: 'Visit', de: 'Besuch' }, pages: [
    { title: 'First', fields: [{ name: 'who', type: 'text', label: 'Who' }, { name: 'day', type: 'date', label: 'Day' }, { name: 'empty', type: 'text', label: 'Empty' }, { name: 'n', type: 'note', text: 'x' }] },
    { title: 'Second', fields: [{ name: 'sum', type: 'result', label: 'Sum', value: 1 }, { name: 'pics', type: 'photo', label: 'Pics' }, { name: 'sign', type: 'signature', label: 'Sign' }, { name: 'parts', type: 'list', label: 'Parts', fields: [{ name: 'part', type: 'text', label: 'Part' }] }] },
    { title: 'Third', fields: [{ name: 'later', type: 'text', label: 'Later' }] },
  ] };
  const answers = { who: 'Ana', day: '2027-03-05', sum: 9, pics: [{ uri: 'https://x.y/1.jpg', name: '1.jpg' }], sign: { width: 1, height: 1, strokes: [], typed: { text: 'Ana L' } }, parts: [{ part: 'Door' }] };
  const view = async (more) => { await act(async () => root.render(h(FormAnswers, { form: old, answers, locale: 'de-DE', ...more }))); await rest(); };
  await view();
  const text = find('answers').textContent;
  assert.match(text, /^BesuchFirstWhoAnaDay5. März 2027EmptyNo answerSecondSum9Pics/);
  assert.match(text, /SignAna L.*Door.*ThirdLaterNo answer$/);
  assert.ok(find('summary-pics-photo-0'));
  assert.equal(document.querySelectorAll('[data-id^="change-"], field, [data-id*="remove"]').length, 0);
  await press('summary-pics-photo-0');
  assert.ok(find('photo-close'));
  await press('photo-close');
  await view({ onlyAnswered: true, labels: { signed: 'Unterschrieben' }, device: { signature: { Signature: ({ drawing }) => h('i', null, `drawn ${drawing.typed.text}`) } } });
  assert.doesNotMatch(find('answers').textContent, /Empty|Third/);
  assert.match(find('summary-sign').textContent, /drawn Ana L/);
  // Other answers in the same place.
  await view({ answers: { who: 'Ben', pics: 'none', sign: 5 } });
  assert.match(find('answers').textContent, /WhoBen.*Picsnone.*Sign5/);
});

test('shows the labels of options from a server', async () => {
  const city = one({ name: 'city', type: 'choice', label: 'City', optionsFrom: { url: 'https://x.y/c' } });
  const asked = [];
  const loadOptions = async ({ name }) => { asked.push(name); return [{ value: 'b', label: 'Berlin' }]; };
  const view = async (more) => { await act(async () => root.render(h(FormAnswers, { key: JSON.stringify(more), form: city, answers: { city: 'b' }, locale: 'en', loadOptions, ...more }))); await rest(); };
  await view({ loadOptions: false });
  assert.equal(find('summary-city').textContent, 'Cityb');
  await view({ options: { city: [{ value: 'b', label: 'Bern' }] } });
  assert.equal(find('summary-city').textContent, 'CityBern');
  assert.deepEqual(asked, []);
  await view({ n: 3 });
  assert.equal(find('summary-city').textContent, 'CityBerlin');
  assert.deepEqual(asked, ['city']);
});
