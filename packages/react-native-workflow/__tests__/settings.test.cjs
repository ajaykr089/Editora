// The settings of a step: next to those of the web builder, and as people use them.
const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');
const { act, backs, scrolled, shown, createRoot, focused, h, React, reactNative, said, setKeyboard, settle, text, window } = require('./native.cjs');
const { lightWorkflowTheme, useWorkflow, WorkflowEditor, WorkflowSettings } = require('..');
const { caretIn, failing, openValue, putValue, readNumber } = require('../dist/cjs/fields.js');
const web = require('./web.cjs');

const { editorialStepTypes, httpRequestStepType } = web('presets');
const page = window.document.getElementById('root');
let root;
let flow;
let changes = [];
const errors = [];
const { error } = console;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  Object.assign(console, { error });
  for (const list of [said, focused, errors, changes, backs, scrolled, shown]) list.length = 0;
  Object.assign(reactNative.Platform, { OS: 'android' });
  text.height = 800;
});
const quiet = () => Object.assign(console, { error: (...what) => errors.push(what) });
const render = async (element) => {
  root ??= createRoot(page);
  await act(async () => root.render(element));
  await settle(5);
};
const form = React.createRef();
function Form({ step = 'b', renderField, ...options }) {
  flow = useWorkflow(options);
  return h(WorkflowSettings, { ref: form, workflow: flow, step, renderField });
}
const TYPES = [
  { type: 'start', label: 'Form sent', kind: 'trigger', outputs: [{ name: 'form.name', type: 'text' }, { name: 'form.age', type: 'number' }] },
  { type: 'if', label: 'If', kind: 'condition' },
];
/** A step `b` of one type with these settings, after a form that is sent. */
const show = (fields, { config, node, type, ...options } = {}) =>
  render(h(Form, {
    stepTypes: [...TYPES, { type: 'mail', label: 'Send mail', fields, ...type }],
    defaultValue: { nodes: [{ id: 'a', type: 'start', x: 0, y: 0 }, { id: 'b', type: 'mail', x: 0, y: 200, config, ...node }], edges: [{ id: 'l', from: 'a', to: 'b' }] },
    onChange: (graph, { kind }) => changes.push(kind),
    ...options,
  }));
const step = () => flow.graph.nodes.find(({ id }) => id === 'b');
const all = (query, own = page) => [...own.querySelectorAll(query)];
const nameOf = (node) => node.getAttribute('aria-label') ?? node.textContent;
const button = (name) => all('button').find((node) => nameOf(node) === name || nameOf(node).startsWith(`${name}: `));
const press = async (name) => {
  assert.ok(button(name), `${name} is not in ${all('button').map(nameOf)}`);
  await act(async () => button(name).click());
  await settle(5);
};
const input = (name) => all('input').find((node) => nameOf(node) === name);
const setValue = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
/** Writes as a finger does: the text, and the caret before or after it. */
const write = async (name, text, caret = text.length, isFirst = false) => {
  const node = input(name);
  assert.ok(node, `${name} is not in ${all('input').map(nameOf)}`);
  await act(async () => node.enter?.());
  if (isFirst) await act(async () => node.place(caret));
  await act(async () => { setValue.call(node, text); node.dispatchEvent(new window.Event('input', { bubbles: true })); });
  if (!isFirst) await act(async () => node.place(caret));
};
const note = (key) => page.querySelector(`[data-testid="workflow-note-${key}"]`)?.textContent;

test('every setting of every step of the web gives the same there and here', async () => {
  for (const name of ['HTMLElement', 'ShadowRoot', 'Node', 'Element', 'Event', 'getComputedStyle', 'CSSStyleSheet']) globalThis[name] ??= window[name];
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.matchMedia ??= window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const { WorkflowBuilder } = web('builder');
  const stepTypes = [...editorialStepTypes, httpRequestStepType];
  const plain = (value) => JSON.parse(JSON.stringify(value));
  let checked = 0;
  for (const type of stepTypes.filter(({ kind }) => kind !== 'trigger')) {
    const value = { nodes: [{ id: 'a', type: 'document-submitted', x: 0, y: 0 }, { id: 'b', type: type.type, x: 0, y: 200 }], edges: [{ id: 'l', from: 'a', to: 'b' }] };
    const host = window.document.body.appendChild(window.document.createElement('div'));
    const options = { stepTypes, errorHandling: true, expressions: true, values: [{ name: 'secrets.*' }] };
    const builder = new WorkflowBuilder(host, { ...options, value });
    builder.select?.('b');
    const root_ = builder.shadowRoot ?? host.shadowRoot;
    await render(h(Form, { ...options, key: type.type, defaultValue: value }));
    const field = (label) => all('.ewf-field, .ewf-switch-row', root_).find((node) => (node.matches('.ewf-field') ? node.firstChild.textContent : node.firstChild.textContent) === label);
    const same = (what) => {
      const there = builder.getValue().nodes[1];
      assert.deepEqual(plain({ config: step().config ?? {}, onError: step().onError ?? null, label: step().label ?? null }), plain({ config: there.config ?? {}, onError: there.onError ?? null, label: there.label ?? null }), what);
      assert.deepEqual(plain(flow.issues), plain(builder.getIssues()), what);
      checked += 1;
    };
    const there = (label, text, event = 'input') => {
      const control = field(label).querySelector('input, select, textarea');
      control.value = text;
      control.dispatchEvent(new window.Event(event, { bubbles: true }));
    };
    same(`${type.type} at the start`);
    for (const one of type.fields ?? []) {
      const { kind, label } = one;
      if (kind === 'select') {
        for (const option of [...one.options].reverse()) {
          there(label, option, 'change');
          await press(label);
          await press(option);
          same(`${type.type}: ${label} is ${option}`);
        }
      } else if (kind === 'reference') {
        field(label).querySelector('button').click();
        const item = all('[role="menuitem"]', root_)[1];
        const name = item.querySelector('.ewf-mono').textContent;
        item.click();
        await press(label);
        await act(async () => all('[role="radio"]').find((node) => nameOf(node).startsWith(name)).click());
        same(`${type.type}: ${label} is ${name}`);
      } else if (kind === 'switch' || kind === 'switches') {
        for (const item of kind === 'switch' ? [one] : one.items) {
          field(item.label).querySelector('button').click();
          await press(item.label);
          same(`${type.type}: ${item.label}`);
        }
      } else {
        for (const text of kind === 'number' ? ['7', '-3', '1.5', '500', ''] : ['Hello', 'Hi {{ nobody.knows }}', '{{secrets.token}}', 'https://editora.example', '  ', '']) {
          // An emptied number is given its first value when it is read again; there it is an own `undefined` until it is saved.
          if (kind === 'number' && !text) continue;
          there(label, text);
          await write(label, text);
          same(`${type.type}: ${label} is "${text}"`);
        }
      }
    }
    for (const [label, texts] of [['Retries', ['3', '12', '0', '2']], ['Seconds between tries', ['9', '0']]])
      for (const text of texts) {
        there(label, text);
        await write(label, text);
        same(`${type.type}: ${label} is ${text}`);
      }
    for (const way of ['Carry on with the next step', ...(type.kind === 'condition' ? [] : ['Follow the error line']), 'Stop the workflow']) {
      const select = field('Then').querySelector('select');
      select.value = [...select.options].find((option) => option.text === way).value;
      select.dispatchEvent(new window.Event('change', { bubbles: true }));
      await press('Then');
      await press(way);
      same(`${type.type}: then ${way}`);
    }
    builder.destroy();
    host.remove();
  }
  assert.ok(checked > 120, `${checked} compared`);
});

test('values for {{ }}: what is written, where the caret is, and what is put there', () => {
  assert.deepEqual(openValue('Dear {{ form.n', 14), { start: 5, end: 14, search: 'form.n' });
  assert.equal(openValue('Dear {{ form.name }}', 20), null);
  assert.equal(openValue('Dear {', 6), null);
  assert.deepEqual(putValue('a {{ fo b', { start: 2, end: 7 }, 'form.name'), { text: 'a {{ form.name }} b', caret: 17 });
  assert.deepEqual(putValue('a {{ fo }} b', { start: 2, end: 7 }, 'x').text, 'a {{ x }} b');
  assert.deepEqual(putValue('', { start: 0, end: 0 }, 'secrets.'), { text: '{{ secrets. }}', caret: 11 });
  // Told after the change, before it, for a marked part, and not at all.
  assert.equal(caretIn('a {', 'a {{', 3), 4);
  assert.equal(caretIn('a { b', 'a {{ b', 4), 4);
  assert.equal(caretIn('one two three', 'one x three', 7), 5);
  assert.equal(caretIn('hello', 'hell', 5), 4);
  assert.equal(caretIn('abc', 'abXc', 0), 3);
});
test('numbers are read as people write them', () => {
  assert.deepEqual(['12', '1,5', '−3', '٣٫٥', '۱۲', '१२', '', '-', '1.', 'x', '1e999'].map(readNumber), [12, 1.5, -3, 3.5, 12, 12, undefined, undefined, 1, undefined, undefined]);
});
test('only what differs from the usual is kept for a step that fails', () => {
  assert.equal(failing({ onError: { retries: 2, retryDelay: 9 } }, { retries: 0 }), undefined);
  assert.deepEqual(failing({ onError: { later: 1 } }, { retries: 40 }), { later: 1, retries: 10, retryDelay: 5 });
  assert.deepEqual(failing({}, { then: 'branch' }), { then: 'branch' });
});

test('typing {{ lists the values of earlier steps, on phones that tell the caret first or last', async () => {
  for (const isFirst of [false, true]) {
    await show([{ kind: 'text', key: 'to', label: 'To', expressions: true }], { key: `${isFirst}`, values: [{ name: 'secrets.*', description: 'Your secrets' }] });
    assert.equal(note('to'), 'Type {{ to use a value from an earlier step');
    await write('To', 'Dear {', 6, isFirst);
    assert.equal(!button('form.name, Form sent · text'), true);
    await write('To', 'Dear {{', 7, isFirst);
    assert.ok(button('form.name, Form sent · text'));
    assert.ok(button('secrets., Your secrets'));
    assert.ok(said.includes('3 values'));
    await write('To', 'Dear {{ag', 9, isFirst);
    assert.equal(!button('form.name, Form sent · text'), true);
    await press('form.age, Form sent · number');
    assert.equal(step().config.to, 'Dear {{ form.age }}');
    assert.deepEqual(input('To').caret, [19, 19]);
    assert.equal(!button('form.age, Form sent · number'), true);
    await act(async () => root.unmount());
    root = undefined;
  }
});
test('a value can be put where the caret is without writing {{', async () => {
  await show([{ kind: 'textarea', key: 'text', label: 'Text', expressions: true }], { config: { text: 'Dear !' } });
  await act(async () => input('Text').place(5));
  await press('Text: Insert a value');
  assert.ok(focused.some(([name]) => name === 'Insert a value'));
  await press('form.name, text');
  assert.equal(step().config.text, 'Dear {{ form.name }}!');
  assert.equal(!button('Back'), true);
  assert.deepEqual(input('Text').caret, [20, 20]);
});
test('fields that take no values, or only read, offer none', async () => {
  await show([{ kind: 'text', key: 'to', label: 'To' }]);
  await write('To', '{{');
  assert.equal(all('button').filter((node) => /form|Insert/.test(nameOf(node))).length, 0);
  await show([{ kind: 'text', key: 'to', label: 'To', expressions: true }], { readOnly: true });
  assert.equal(all('button').filter((node) => /form|Insert/.test(nameOf(node))).length, 0);
});

test('a number keeps what is being written, and has a button for less and more', async () => {
  await show([{ kind: 'number', key: 'n', label: 'Size', min: 0, max: 1, step: 0.1, default: 0.2 }, { kind: 'number', key: 'm', label: 'Count' }]);
  assert.equal(input('Size').value, '0.2');
  await press('Size: more');
  assert.equal(step().config.n, 0.3, 'no 0.30000000000000004');
  await write('Size', '0.');
  assert.deepEqual([input('Size').value, step().config.n], ['0.', 0]);
  await write('Size', '0,5');
  assert.deepEqual([input('Size').value, step().config.n], ['0,5', 0.5]);
  await write('Size', '3');
  assert.equal(note('n'), 'Size must be at most 1');
  assert.equal(button('Size: more').disabled, true);
  await press('Size: less');
  assert.deepEqual([input('Size').value, step().config.n, note('n')], ['1', 1, undefined]);
  await write('Size', '');
  assert.deepEqual([input('Size').value, 'n' in step().config], ['', false]);
  assert.equal(input('Size').getAttribute('data-keyboard'), 'decimal-pad');
  await press('Count: more');
  assert.equal(step().config.m, 0);
  await press('Count: less');
  assert.equal(step().config.m, -1);
});
test('what is written quickly is one undo step, and an undo is seen in the field', async () => {
  await show([{ kind: 'text', key: 'to', label: 'To' }], { config: { to: 'x' } });
  for (const text of ['xy', 'xyz', 'xyz!']) await write('To', text);
  await act(async () => flow.undo());
  assert.deepEqual([input('To').value, step().config.to, flow.canUndo], ['x', 'x', false]);
});
test('the name: that of its type is not kept, nor is an empty one', async () => {
  await show([]);
  assert.equal(input('Step name').value, 'Send mail');
  await write('Step name', 'Tell them');
  assert.equal(step().label, 'Tell them');
  await write('Step name', '');
  assert.deepEqual([input('Step name').value, 'label' in step()], ['', false]);
  await write('Step name', 'Send mail');
  assert.equal('label' in step(), false);
});

test('options are fetched once, again for another answer, and after a pause while somebody writes', async () => {
  const asked = [];
  const fields = [{ kind: 'text', key: 'team', label: 'Team' }, { kind: 'select', key: 'who', label: 'Who', options: ['Me'], dependsOn: ['team'], loadOptions: async ({ config }) => { asked.push(config.team); return [{ value: 'me2', label: 'You' }, 'Me']; } }];
  await show(fields, { config: { who: 'gone' } });
  assert.deepEqual(asked, [undefined]);
  assert.equal(note('who'), 'gone is not one of the Who options');
  await press('Who');
  assert.deepEqual(all('[role="radio"]').map(nameOf), ['gone', 'Me', 'You']);
  await press('You');
  assert.deepEqual([step().config.who, note('who')], ['me2', undefined]);
  for (const text of ['r', 're', 'red']) await write('Team', text);
  assert.equal(asked.length, 1);
  await settle(350);
  assert.deepEqual(asked, [undefined, 'red']);
  await write('Team', '');
  await settle(350);
  await act(async () => flow.reloadOptions());
  await settle(350);
  assert.equal(asked.length, 4);
});
test('options that do not come: said, asked for again, and the kept value stays', async () => {
  quiet();
  let isUp = false;
  await show([{ kind: 'select', key: 'who', label: 'Who', loadOptions: async () => { if (!isUp) throw new Error('down'); return ['Ann']; } }], { config: { who: 'Ann' } });
  assert.equal(errors.length, 1);
  assert.deepEqual(said, ['Who: The options did not load.']);
  assert.ok(button('Who: Ann'));
  assert.equal(note('who'), undefined, 'no verdict while they are not known');
  isUp = true;
  await press('Try again');
  assert.equal(!button('Try again'), true);
});
test('an answer that comes after the options were forgotten is not taken', async () => {
  const answers = [];
  await show([{ kind: 'select', key: 'who', label: 'Who', loadOptions: () => new Promise((done) => answers.push(done)) }]);
  await act(async () => flow.reloadOptions());
  await settle(5);
  assert.equal(answers.length, 2);
  await act(async () => answers[1](['New']));
  await act(async () => answers[0](['Old']));
  await press('Who');
  assert.deepEqual(all('[role="radio"]').map(nameOf), ['New']);
});
test('options that come while the list is open are in it; a long list can be searched', async () => {
  let answer;
  await show([{ kind: 'select', key: 'who', label: 'Who', loadOptions: () => new Promise((done) => (answer = done)) }]);
  await press('Who');
  assert.match(page.textContent, /Loading options/);
  await act(async () => answer(['Ann', 'Zoë', ...Array.from({ length: 20 }, (_, at) => `No ${at}`)]));
  await write('Search', 'zoe');
  assert.deepEqual(all('[role="radio"]').map(nameOf), ['Zoë']);
  await write('Search', 'nobody');
  assert.match(page.textContent, /Nothing to choose from/);
});
test('the button of the phone leaves the list first; the screen reader goes back to the field', async () => {
  await show([{ kind: 'select', key: 'who', label: 'Who', options: ['Ann'] }]);
  assert.equal(form.current.back(), false);
  await press('Who');
  assert.ok(button('Back'));
  await act(async () => assert.equal(backs[0](), true));
  await settle(150);
  assert.equal(!button('Back'), true);
  assert.equal(backs.length, 0);
  assert.deepEqual(focused.at(-1), ['Who: —', 'focus']);
});

test('the field that is written in is above the keyboard, once that has come up', async () => {
  await show([{ kind: 'text', key: 'to', label: 'To' }]);
  const scroller = page.querySelector('[data-testid="workflow-settings"]');
  const row = input('To').parentElement;
  await act(async () => { scroller.layout({ height: 600 }); row.layout({ y: 500, height: 80 }); });
  await act(async () => input('To').enter());
  assert.deepEqual(scrolled, []);
  // An iPhone drops a scroll while the keyboard is on its way.
  await act(async () => scroller.layout({ height: 300 }));
  scrolled.length = 0;
  await act(async () => shown.forEach((run) => run()));
  assert.deepEqual(scrolled, [{ y: 292, animated: true }]);
  // What appears under the field is shown too, as far as the field itself stays in sight.
  scrolled.length = 0;
  await act(async () => row.layout({ y: 500, height: 400 }));
  assert.deepEqual(scrolled, [{ y: 492, animated: true }]);
  await act(async () => root.unmount());
  root = undefined;
  assert.equal(shown.length, 0);
});
test('own components: they get the value, keep one, and fail alone', async () => {
  quiet();
  const got = [];
  const Colour = (props) => { got.push(props); return h('button', { onClick: () => props.setValue({ red: 1 }) }, `Colour of ${props.config.to}`); };
  const Broken = () => { throw new Error('no'); };
  await show([
    { kind: 'text', key: 'to', label: 'To', default: 'x' },
    { kind: 'custom', key: 'colour', label: 'Colour', required: true, component: Colour },
    { kind: 'custom', key: 'bad', label: 'Bad', component: Broken },
    { kind: 'custom', key: 'none', label: 'None', render() {} },
  ], { config: { to: 'Ann' }, renderField: ({ field, value }) => (field.key === 'to' ? h('b', null, `Own: ${value}`) : undefined) });
  assert.match(page.textContent, /Own: Ann/);
  assert.equal(!input('To'), true);
  assert.equal(got.at(-1).problem, note('colour'));
  assert.ok(got.at(-1).problem);
  await press('Colour of Ann');
  assert.deepEqual(step().config, { to: 'Ann', colour: { red: 1 } });
  assert.deepEqual([got.at(-1).value, got.at(-1).problem, got.at(-1).readOnly], [{ red: 1 }, undefined, false]);
  assert.equal(page.textContent.split('This setting cannot be shown here.').length, 3);
});
test('problems: under their field, or on top when they have none', async () => {
  await show([{ kind: 'text', key: 'to', label: 'To', required: true, help: 'One address' }, { kind: 'switches', label: 'Also', items: [{ key: 'cc', label: 'Copy' }] }], {
    type: { validate: () => ['All of it is wrong', { key: 'cc', message: 'No copies' }, { key: 'gone', message: 'Not drawn' }] },
  });
  assert.deepEqual([note('to'), note('cc')], ['To is required', 'No copies']);
  assert.match(page.textContent, /^All of it is wrongNot drawn/);
  assert.equal(input('To').getAttribute('aria-description'), 'To is required');
  await write('To', 'a');
  assert.equal(note('to'), 'One address');
});
test('a step that is turned off says so, and can be turned on', async () => {
  await show([], { node: { disabled: true } });
  assert.match(page.textContent, /This step is turned off/);
  await press('Turn on');
  assert.equal('disabled' in step(), false);
});
test('read only: all is shown, nothing can be changed', async () => {
  await show([{ kind: 'text', key: 'to', label: 'To' }, { kind: 'select', key: 'who', label: 'Who', options: ['Ann'] }, { kind: 'switch', key: 'on', label: 'On' }, { kind: 'number', key: 'n', label: 'N' }], { config: { to: 'x', n: 2 }, readOnly: true, errorHandling: true, node: { disabled: true } });
  assert.ok(all('input').every((node) => node.readOnly));
  assert.deepEqual(all('button').filter((node) => !node.disabled).map(nameOf), []);
});

test('the editor opens the settings of a step from its button, a second tap and a problem', async () => {
  const editor = React.createRef();
  const value = { nodes: [{ id: 'a', type: 'start', x: 0, y: 0 }, { id: 'b', type: 'mail', x: 0, y: 200 }], edges: [{ id: 'l', from: 'a', to: 'b' }] };
  const stepTypes = [...TYPES, { type: 'mail', label: 'Send mail', fields: [{ kind: 'text', key: 'to', label: 'To', required: true }, { kind: 'select', key: 'who', label: 'Who', options: ['Ann'] }] }];
  await render(h(WorkflowEditor, { ref: editor, defaultValue: value, stepTypes }));
  await press('1 problem');
  await act(async () => all('section button').find((node) => node.textContent.includes('To is required')).click());
  assert.ok(input('To'), 'a problem with a setting opens it');
  await press('Who');
  await act(async () => page.querySelector('section').close());
  assert.ok(input('To') && !button('Back'), 'the button of the phone leaves the list first');
  await act(async () => page.querySelector('section').close());
  assert.equal(!input('To'), true);
  await press('Settings');
  await press('Who');
  await press('Done');
  assert.equal(!page.querySelector('section'), true, 'Done closes all of it');
  await press('Settings');
  await act(async () => editor.current.remove({ kind: 'step', ids: ['b'] }));
  assert.equal(!page.querySelector('section'), true, 'the step is gone');
  await act(async () => editor.current.undo());
  assert.equal(!page.querySelector('section'), true, 'and does not open again by itself');
});

test('the border of a field tells an error from a warning; the knob of a switch is seen in the dark', async () => {
  const fields = [
    { kind: 'text', key: 'to', label: 'To', required: true },
    { kind: 'select', key: 'list', label: 'List', options: [{ value: 'a', label: 'A' }] },
    { kind: 'text', key: 'fine', label: 'Fine' },
    { kind: 'switch', key: 'on', label: 'On' },
  ];
  await show(fields, { config: { list: 'gone' }, node: { onError: { then: 'branch' } }, errorHandling: true });
  const border = (node) => node.getAttribute('data-border');
  const { danger, warning, border: usual } = lightWorkflowTheme;
  assert.deepEqual([input('To'), input('Fine'), button('List')].map(border), [danger, usual, danger]);
  assert.equal(border(button('Then')), warning); // It follows the error line, and there is none.
  assert.equal(all('[data-knob]')[0].getAttribute('data-knob'), '#ffffff');
});

test('a phone on its side: the field, its suggestions and Done stay above the keyboard', async () => {
  text.height = 400;
  const many = Array.from({ length: 12 }, (_, at) => `Person ${at}`);
  const types = [...TYPES, { type: 'mail', label: 'Send mail', fields: [{ kind: 'textarea', key: 'text', label: 'Text', expressions: true }, { kind: 'select', key: 'who', label: 'Who', options: many }] }];
  const graph = { nodes: [{ id: 'a', type: 'start', x: 0, y: 0 }, { id: 'b', type: 'mail', x: 0, y: 200 }], edges: [{ id: 'l', from: 'a', to: 'b' }] };
  let editor;
  await render(h(WorkflowEditor, { ref: (one) => void (editor = one ?? editor), stepTypes: types, defaultValue: graph }));
  await act(async () => editor.select({ kind: 'step', ids: ['b'] }));
  await press('Settings');
  const title = () => all('section b').some((node) => node.textContent === 'Send mail');
  const rows = () => all('section [role="row"] button').map(nameOf);
  const field = input('Text');
  assert.ok(title());
  await setKeyboard(230);
  assert.equal(title(), false);
  assert.ok(button('Done'));
  assert.ok(input('Text') === field);
  await act(async () => field.enter());
  await write('Text', 'Hi {{');
  assert.deepEqual(rows(), ['form.name, Form sent · text', 'form.age, Form sent · number']);
  await press('form.name, Form sent · text');
  assert.equal(input('Text').value, 'Hi {{ form.name }}');
  await setKeyboard(0);
  assert.ok(title());
  assert.ok(input('Text') === field);
  // A list that is searched: the way back and the field are side by side.
  await press('Who');
  const search = input('Search');
  await setKeyboard(230);
  assert.ok(button('Back') && input('Search') === search);
  const named = () => all('section b').filter((node) => node.textContent === 'Who').length;
  assert.equal(named(), 1); // In the form, which is under the list.
  await setKeyboard(0);
  assert.equal(named(), 2);
  // Upright there is room for all.
  text.height = 800;
  await setKeyboard(300);
  assert.ok(title());
});
