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
  AccessibilityInfo: { announceForAccessibility: (text) => log.said.push(text) },
  Keyboard: { isVisible: () => !!log.typing, dismiss: () => log.focus.push(null), addListener: (name, run) => { const mine = { name, run }; heard.add(mine); return { remove: () => heard.delete(mine) }; } },
};
const load = Module._load;
Module._load = function (request, ...rest) { return request === 'react-native' ? native : load.call(this, request, ...rest); };
const { Form, DraftForm } = require('..');
const { createDrafts, createMemoryStorage } = require('../../react-native-drafts/dist/cjs/index.js');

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
