const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const { appIs, disk, lib, until, wait } = require('./setup.cjs');
const { window } = new JSDOM('<div id="root"></div>', { pretendToBeVisual: true });
Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
if (typeof navigator === 'undefined') globalThis.navigator = window.navigator; // Before Node 21.
const React = require('react');
const { createRoot } = require('react-dom/client');
const { renderToString } = require('react-dom/server');
const act = React.act ?? require('react-dom/test-utils').act;
const { createDrafts, createOutbox, useDraft, useDrafts, useOutbox } = lib;
const h = React.createElement;
const settle = (time = 20) => act(() => wait(time));

test('a screen with a draft, in strict mode, from one document to the next', async () => {
  const drafts = createDrafts({ storage: disk(), delay: 1 });
  const root = createRoot(window.document.getElementById('root'));
  let draft;
  let list;
  const seen = [];
  let text = 'from the editor';
  const Screen = ({ id, ...options }) => {
    draft = useDraft(drafts, id, options);
    list = useDrafts(drafts);
    seen.push([id, draft.status, draft.found?.value]);
    return null;
  };
  const show = (props) => act(async () => root.render(h(React.StrictMode, null, h(Screen, props))));
  await show({ id: 'a', saved: 'A', read: async () => text });
  await settle();
  assert.equal(draft.status, 'clean');
  assert.deepEqual(list, []);
  const { save } = draft;
  await act(async () => draft.save('A2'));
  await settle();
  assert.equal(draft.status, 'saved');
  assert.deepEqual(list.map(({ key }) => key), ['a']);
  assert.equal(draft.save, save);

  // The latest text of an editor, as the app goes away.
  await act(async () => appIs('background'));
  await settle();
  assert.equal((await drafts.read('a')).value, 'from the editor');

  await act(async () => draft.save('A3'));
  await show({ id: 'b' });
  await settle();
  assert.equal(draft.found, null);
  assert.equal((await drafts.read('a')).value, 'A3');
  seen.length = 0;
  await show({ id: 'a', saved: 'A', revision: 2 });
  await settle();
  assert.deepEqual(seen[0], ['a', 'loading', undefined]);
  assert.equal(draft.found.value, 'A3');
  let value;
  await act(async () => (value = draft.restore()));
  assert.equal(value, 'A3');
  assert.equal(draft.found, null);
  await act(async () => draft.submit('A3', async () => {}));
  assert.equal(draft.status, 'clean');
  await settle();
  assert.deepEqual(list, []);
  // The server's copy arrives later than the screen.
  await act(async () => draft.save('A4'));
  await settle();
  await show({ id: 'a', saved: 'A4', revision: 3 });
  await act(async () => draft.save('A4 '));
  await settle();
  assert.equal((await drafts.read('a')).revision, 3);
  await act(async () => root.unmount());
  draft.save('after it was closed');
  await assert.rejects(draft.discard(), /not open/);
});

test('shows the jobs, and only those that changed are new objects', async () => {
  const outbox = createOutbox({ storage: disk(), network: (listener) => listener(false), handlers: { x: async () => {} } });
  const root = createRoot(window.document.createElement('div'));
  let state;
  const Jobs = () => ((state = useOutbox(outbox)), null);
  await act(async () => root.render(h(Jobs)));
  await act(async () => { await outbox.add('x', 1); });
  const [first] = state.jobs;
  await act(async () => { await outbox.add('x', 2); });
  assert.equal(state.jobs.length, 2);
  assert.equal(state.jobs[0], first);
  assert.equal(state.loading, false);
  await act(async () => root.unmount());
  outbox.close();
});

test('renders on a server', () => {
  const drafts = createDrafts({ storage: disk() });
  const Screen = () => h('p', null, useDraft(drafts, 'n').status);
  assert.equal(renderToString(h(Screen)), '<p>loading</p>');
});
