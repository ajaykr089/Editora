// Selected cells, editing, copy and paste, undo, refused saves.
const { test } = require('node:test');
const { React, DataGrid, useDataGrid, applyChanges, act, assert, h, inOwnTime, native, phoneIs, scrolled, keyboard, rest, render, find, settle, scroll, flat, tap } = require('./harness.cjs');
const { useState } = React;

const columns = [
  { id: 'name', title: 'Name', width: 100, editable: true, required: true },
  { id: 'count', title: 'Count', type: 'number', width: 100, editable: true, validate: (value) => value < 0 && 'Below 0' },
  { id: 'kind', title: 'Kind', type: 'select', options: ['A', 'B'], width: 100, editable: true },
  { id: 'done', title: 'Done', type: 'boolean', width: 100, editable: true },
  { id: 'day', title: 'Day', type: 'date', width: 100, editable: (row) => row.id !== 2 },
  { id: 'twice', title: 'Twice', type: 'number', width: 100, value: (row) => row.count * 2 },
];
const start = [1, 2, 3, 4, 5].map((id) => ({ id, name: `n${id}`, count: id * 10, kind: 'A', done: false, day: `2026-01-0${id}` }));
let grid;
let rows;
let calls;
/** An app that saves at once, or as `save` says. */
function App({ save, given = start, ...props }) {
  const [own, setRows] = useState(given);
  rows = own;
  const onChange = (changes, source) => {
    calls.push([source, changes]);
    const answer = save?.(changes, source);
    const keep = () => setRows((all) => applyChanges(all, changes, { columns: props.columns ?? columns }));
    return answer ? answer.then(keep) : keep();
  };
  const onAddRows = props.grows && ((count) => {
    const fresh = Array.from({ length: count }, (_, index) => ({ id: 100 + index }));
    setRows((all) => [...all, ...fresh]);
    return fresh;
  });
  grid = useDataGrid({ columns, rows: own, onChange, onAddRows, locale: 'en-US', ...props });
  return h(DataGrid, { grid, testID: 'g', hardwareKeys: props.hardwareKeys });
}
const open = async (props) => {
  calls = [];
  await render(h(App, props));
  await rest();
};
const run = (work) => act(async () => work(grid.cells));
const at = (row, column) => ({ row, column });
const values = (id) => rows.map((row) => row[id]);
const rowNode = (index) => find('g-rows').querySelectorAll('text').length && [...find('g-rows').querySelectorAll('text')].find((node) => node.textContent === rows[index].name).parentElement;
const press = (node, x, time = 0) => inOwnTime(async (pass) => {
  const event = { nativeEvent: { pageX: x, pageY: 5 } };
  await act(async () => node.props.onResponderGrant(event));
  await pass(time);
  await act(async () => node.props.onResponderRelease(event));
});
const named = (label) => [...document.querySelectorAll('press')].find((node) => node.textContent === label || node.props.accessibilityLabel === label);

test('says while developing that editable columns need onChange', async () => {
  const { warn } = console;
  const words = [];
  console.warn = (text) => words.push(text);
  global.__DEV__ = true;
  try {
    await open();
    assert.deepEqual(words, []);
    await render(h(DataGrid, { key: 'other', columns, rows: start }));
    assert.equal(words.length, 1);
    assert.match(words[0], /onChange/);
  } finally {
    delete global.__DEV__;
    console.warn = warn;
  }
});

test('a tap selects the cell under the finger, a second one opens it', async () => {
  await open();
  await press(rowNode(1), 150);
  assert.deepEqual(grid.cells.active, at(1, 'count'));
  assert.equal(grid.cells.editing, null);
  await press(rowNode(1), 150);
  assert.equal(grid.cells.editing.kind, 'text');
  assert.equal(find('g-editor').props.value, '20');
  await act(async () => find('g-editor').props.onChangeText('25'));
  await act(async () => find('g-editor').props.onSubmitEditing());
  assert.deepEqual(calls, [['edit', [{ rowKey: 2, columnId: 'count', before: 20, after: 25 }]]]);
  assert.equal(find('g-editor').props.value, '30', 'the next row is open');
  assert.deepEqual(grid.cells.active, at(2, 'count'));
});

test('a value that does not fit stays open on return, and goes back when the cell is left', async () => {
  await open();
  await run((cells) => cells.select(at(0, 'count')));
  await run((cells) => cells.edit('-4'));
  await act(async () => find('g-editor').props.onSubmitEditing());
  assert.equal(grid.cells.editing.error, 'Below 0');
  assert.match(document.body.textContent, /Below 0/);
  await act(async () => find('g-editor').props.onBlur());
  assert.equal(grid.cells.editing, null);
  assert.equal(grid.cells.notice.text, 'Not changed: Below 0');
  assert.equal(calls.length, 0);
  await run((cells) => cells.select(at(0, 'name')));
  await run((cells) => cells.edit(''));
  await act(async () => find('g-editor').props.onSubmitEditing());
  assert.equal(grid.cells.editing.error, 'This cannot be empty');
});

test('a cell that was not touched is not a change', async () => {
  await open({ given: [{ id: 1, name: 'n', count: 0.1 + 0.2 }] });
  await run((cells) => cells.select(at(0, 'count')));
  await run((cells) => cells.edit());
  await act(async () => find('g-editor').props.onSubmitEditing());
  await act(async () => {});
  assert.equal(calls.length, 0);
  assert.equal(grid.cells.canUndo, false);
});

test('ticks turn at once, choices and days open a window', async () => {
  await open();
  await run((cells) => cells.select(at(0, 'done')));
  await run((cells) => cells.edit());
  assert.equal(rows[0].done, true);
  await run((cells) => cells.select(at(0, 'kind')));
  await run((cells) => cells.edit());
  await tap(named('B'));
  assert.equal(rows[0].kind, 'B');
  await run((cells) => cells.select(at(0, 'day')));
  await run((cells) => cells.edit());
  const day = [...document.querySelectorAll('press')].find((node) => node.props.accessibilityLabel === 'Tuesday, January 20, 2026');
  assert.ok(day, 'the month of the value is shown');
  await tap(day);
  await tap(named('Apply'));
  assert.equal(rows[0].day, '2026-01-20');
});

test('rows and columns that cannot be edited stay', async () => {
  await open();
  await run((cells) => cells.select(at(1, 'day')));
  await run((cells) => cells.edit());
  assert.equal(grid.cells.notice.text, 'This cell cannot be changed');
  assert.equal(grid.cells.editing, null);
  await run((cells) => cells.select(at(0, 'twice')));
  await run((cells) => cells.pasteText('5'));
  assert.equal(calls.length, 0);
  assert.match(grid.cells.notice.text, /Cells left as they were: 1/);
});

test('one paste is one call and one step to undo', async () => {
  await open();
  await run((cells) => cells.select(at(1, 'name')));
  await run((cells) => cells.pasteText('x\t7\ny\toops\n'));
  assert.equal(calls.length, 1);
  assert.deepEqual(values('name'), ['n1', 'x', 'y', 'n4', 'n5']);
  assert.deepEqual(values('count'), [10, 7, 30, 40, 50], 'what is no number is left out');
  assert.match(grid.cells.notice.text, /Cells left as they were: 1/);
  assert.deepEqual(grid.cells.range, { top: 1, bottom: 2, left: 0, right: 1 });
  await run((cells) => cells.undo());
  assert.deepEqual(rows, start);
  assert.equal(calls[1][0], 'undo');
  await run((cells) => cells.redo());
  assert.deepEqual(values('name'), ['n1', 'x', 'y', 'n4', 'n5']);
  assert.equal(grid.cells.canRedo, false);
});

test('one value fills the selection, and a pattern repeats where it fits', async () => {
  await open();
  await run((cells) => cells.select(at(0, 'count'), at(3, 'count')));
  await run((cells) => cells.pasteText('1\n2'));
  assert.deepEqual(values('count'), [1, 2, 1, 2, 50]);
  await run((cells) => cells.select(at(0, 'count'), at(4, 'count')));
  await run((cells) => cells.pasteText('9'));
  assert.deepEqual(values('count'), [9, 9, 9, 9, 9]);
});

test('a paste past the end asks for rows, and says what did not fit without them', async () => {
  await open({ grows: true });
  await run((cells) => cells.select(at(4, 'name')));
  await run((cells) => cells.pasteText('a\nb\nc'));
  assert.deepEqual(values('name'), ['n1', 'n2', 'n3', 'n4', 'a', 'b', 'c']);
  await open({ key: 'fixed' });
  await run((cells) => cells.select(at(4, 'name')));
  await run((cells) => cells.pasteText('a\nb\nc'));
  assert.equal(values('name').at(-1), 'a');
  assert.equal(grid.cells.notice.text, 'Rows that did not fit: 2');
});

test('copies go to the clipboard as text, and come back with their values', async () => {
  let held = '';
  const clipboard = { read: async () => held, write: async (text) => void (held = text) };
  await open({ clipboard });
  await run((cells) => cells.select(at(0, 'name'), at(1, 'day')));
  await run((cells) => cells.copy());
  assert.equal(held, 'n1\t10\tA\tFALSE\t2026-01-01\nn2\t20\tA\tFALSE\t2026-01-02');
  await run((cells) => cells.select(at(3, 'name')));
  await run((cells) => cells.paste());
  assert.deepEqual(rows[4], { id: 5, name: 'n2', count: 20, kind: 'A', done: false, day: '2026-01-02' });
  held = 'elsewhere';
  await run((cells) => cells.select(at(0, 'name')));
  await run((cells) => cells.paste());
  assert.equal(rows[0].name, 'elsewhere');
});

test('cut empties the cells after they are copied', async () => {
  let fails = false;
  let held = '';
  await open({ clipboard: { read: async () => held, write: async (text) => { if (fails) throw new Error(); held = text; } } });
  await run((cells) => cells.select(at(0, 'count'), at(1, 'count')));
  await run((cells) => cells.cut());
  assert.equal(held, '10\n20');
  assert.deepEqual(values('count'), [null, null, 30, 40, 50]);
  fails = true;
  await run((cells) => cells.select(at(2, 'count')));
  await run((cells) => cells.cut());
  assert.equal(rows[2].count, 30, 'nothing is lost when copying fails');
});

test('clear leaves cells that cannot be empty, fill copies the first row and column', async () => {
  await open();
  await run((cells) => cells.select(at(0, 'name'), at(1, 'count')));
  await run((cells) => cells.clear());
  assert.deepEqual(values('name'), ['n1', 'n2', 'n3', 'n4', 'n5']);
  assert.deepEqual(values('count').slice(0, 2), [null, null]);
  await run((cells) => cells.select(at(2, 'count'), at(4, 'count')));
  await run((cells) => cells.fill('down'));
  assert.deepEqual(values('count').slice(2), [30, 30, 30]);
  await run((cells) => cells.select(at(2, 'name'), at(2, 'count')));
  await run((cells) => cells.fill('across'));
  assert.equal(rows[2].count, 30, 'a name is no number');
});

test('while a save is on its way the new value shows, and goes back with a reason when it fails', async () => {
  const saves = [];
  await open({ save: () => new Promise((done, fail) => saves.push({ done, fail })) });
  await run((cells) => cells.setValue(0, 'count', 99));
  assert.equal(rows[0].count, 10);
  assert.equal(grid.rowAt(0).count, 99);
  await act(async () => saves[0].fail(new Error('No network')));
  assert.equal(grid.rowAt(0).count, 10);
  assert.equal(grid.cells.notice.text, 'Not saved: No network');
  assert.equal(grid.cells.canUndo, false);
  await tap(named('Try again'));
  assert.equal(calls.length, 2);
  await act(async () => saves[1].done());
  assert.equal(rows[0].count, 99);
  assert.equal(grid.cells.canUndo, true);
});

test('of two saves of one cell the later one counts', async () => {
  const saves = [];
  await open({ save: () => new Promise((done, fail) => saves.push({ done, fail })) });
  await run((cells) => cells.setValue(0, 'count', 1));
  await run((cells) => cells.setValue(0, 'count', 2));
  await act(async () => saves[0].fail('no'));
  assert.equal(grid.rowAt(0).count, 2, 'the first failure does not take the second value away');
  await act(async () => saves[1].done());
  assert.equal(rows[0].count, 2);
});

test('an undo that fails can be tried again', async () => {
  let fails = false;
  await open({ save: () => (fails ? Promise.reject(new Error('No network')) : Promise.resolve()) });
  await run((cells) => cells.setValue(0, 'count', 99));
  fails = true;
  await run((cells) => cells.undo());
  assert.equal(grid.rowAt(0).count, 99);
  assert.deepEqual([grid.cells.canUndo, grid.cells.canRedo], [true, false]);
  fails = false;
  await tap(named('Try again'));
  assert.equal(rows[0].count, 10);
  assert.deepEqual([grid.cells.canUndo, grid.cells.canRedo], [false, true]);
});

test('an edited row stays in its place until someone sorts again', async () => {
  await open({ defaultSort: [{ id: 'count' }] });
  await run((cells) => cells.setValue(0, 'count', 1000));
  assert.deepEqual([0, 1, 2].map((index) => grid.keyAt(index)), [1, 2, 3]);
  await act(async () => grid.setSort([{ id: 'count', descending: true }]));
  assert.equal(grid.keyAt(0), 1);
});

test('the selection follows its row when others come above, and goes when the order changes', async () => {
  let more;
  const Outer = () => { const [given, set] = useState(start); more = set; return h(App, { rows: given }); };
  calls = [];
  await render(h(Outer));
  await run((cells) => cells.select(at(1, 'count')));
  await act(async () => more([{ id: 9, name: 'new', count: 1 }, ...start]));
  assert.deepEqual(grid.cells.active, at(2, 'count'));
  await act(async () => more(start.filter(({ id }) => id !== 2)));
  assert.equal(grid.cells.active, null);
  await run((cells) => cells.select(at(1, 'count')));
  await act(async () => grid.setSearch('n1'));
  await settle();
  assert.equal(grid.cells.active, null);
});

test('the corner that is pulled moves, the other stays, and columns turned around are the same range', async () => {
  await open();
  await run((cells) => cells.select(at(1, 'count')));
  const grip = find('g-grip-to');
  const event = (x, y) => ({ nativeEvent: { pageX: x, pageY: y } });
  assert.equal(await act(async () => grip.props.onResponderGrant(event(200, 44 + 88))), true, 'no scroller takes the finger');
  assert.equal(grip.props.onResponderTerminationRequest(), false);
  await act(async () => grip.props.onResponderMove(event(300, 44 + 88 + 88)));
  assert.deepEqual(grid.cells.range, { top: 1, bottom: 3, left: 1, right: 2 });
  assert.equal(find('g-grip-to'), grip, 'the view under the finger stays');
  await act(async () => grip.props.onResponderMove(event(100, 44 + 40)));
  assert.deepEqual(grid.cells.range, { top: 0, bottom: 1, left: 0, right: 1 });
  await act(async () => grip.props.onResponderRelease(event(100, 44 + 40)));
  assert.deepEqual(grid.cells.active, at(1, 'count'));
});

test('from right to left the finger finds the mirrored column', async () => {
  native.I18nManager.isRTL = true;
  await open();
  // Six columns of 100 in 400 points, the first at the right side.
  await press(rowNode(0), 390);
  assert.equal(grid.cells.active.column, 'name');
  await press(rowNode(0), 10);
  assert.equal(grid.cells.active.column, 'done');
});

test('a long press opens the menu for the cell', async () => {
  await open();
  await press(rowNode(0), 150, 480);
  assert.deepEqual(grid.cells.active, at(0, 'count'));
  assert.ok(named('Paste'));
  await tap(named('Copy'));
  await act(async () => {});
  assert.equal(grid.cells.notice.text, 'Copied cells: 1');
});

test('cells can be selected and copied without being editable', async () => {
  let held;
  await render(h(DataGrid, { testID: 'g', columns: columns.map((column) => ({ ...column, editable: false })), rows: start, cellSelection: true, clipboard: { read: async () => '', write: async (text) => void (held = text) } }));
  const node = [...document.querySelectorAll('[data-id=g-rows] text')].find(({ textContent }) => textContent === 'n1').parentElement;
  await press(node, 150);
  await press(node, 150);
  assert.ok(!named('Paste') && !named('Cut') && !named('Undo'));
  await tap(named('Copy'));
  await act(async () => {});
  assert.equal(held, '10');
});

test('a grid nobody can edit is as it was', async () => {
  await render(h(DataGrid, { testID: 'g', columns, rows: start, onRowPress: (row) => calls.push(row.id) }));
  calls = [];
  await press([...document.querySelectorAll('[data-id=g-rows] text')].find(({ textContent }) => textContent === 'n1').parentElement, 150);
  assert.deepEqual(calls, [1]);
  assert.ok(!named('Undo') && !find('g-range'));
});

test('the rows keep a height while a cell is written in, also when the page leaves none', async () => {
  await open();
  const least = () => {
    for (let node = find('g-rows'); node?.props; node = node.parentElement) if (flat(node.props.style)?.minHeight) return flat(node.props.style).minHeight;
    return undefined;
  };
  assert.equal(least(), undefined);
  await run((cells) => cells.select(at(0, 'count')));
  await run((cells) => cells.edit());
  assert.ok(least() >= 44, `at least a row, not ${least()}`);
  await run((cells) => cells.cancel());
  assert.equal(least(), undefined);
});

test('the row under the keyboard comes above it', async () => {
  const many = Array.from({ length: 50 }, (_, index) => ({ id: index, name: `m${index}`, count: index }));
  await open({ given: many });
  await run((cells) => cells.select(at(12, 'count')));
  await run((cells) => cells.edit());
  scrolled.length = 0;
  await keyboard(400);
  await rest();
  const [, to] = scrolled.at(-1);
  // 400 points to the keyboard, 44 of them titles: the row ends there.
  assert.equal(to.y, 13 * 44 - (400 - 44));
});

test('the row that is written in stays in view when the page gets smaller for the keyboard', async () => {
  const many = Array.from({ length: 50 }, (_, index) => ({ id: index, name: `m${index}`, count: index }));
  await open({ given: many });
  await run((cells) => cells.select(at(12, 'count')));
  await run((cells) => cells.edit());
  await rest();
  scrolled.length = 0;
  await act(async () => find('g').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 300 } } }));
  await rest();
  // 300 points are left, 44 of them titles: the row ends there.
  assert.equal(scrolled.at(-1)?.[1].y, 13 * 44 - (300 - 44));
  // iOS stops halfway while the page still moves: once more after that.
  await scroll('g-rows', { y: 100 });
  scrolled.length = 0;
  await settle();
  await settle();
  assert.equal(scrolled.at(-1)?.[1].y, 13 * 44 - (300 - 44));
});

test('a page without a height counts only when it stays', async () => {
  const sized = (height) => act(async () => find('g').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 400, height } } }));
  const many = Array.from({ length: 50 }, (_, index) => ({ id: index, name: `m${index}`, count: index }));
  await open({ given: many });
  await run((cells) => cells.select(at(12, 'count')));
  await run((cells) => cells.edit());
  await rest();
  await settle();
  scrolled.length = 0;
  await sized(20);
  await rest();
  assert.equal(scrolled.length, 0);
  await sized(300);
  await rest();
  assert.equal(scrolled.at(-1)?.[1].y, 13 * 44 - (300 - 44));
});

test('keys: arrows move, a letter replaces, delete clears, a paste is pasted', async () => {
  await open({ hardwareKeys: true });
  await run((cells) => cells.select(at(0, 'name')));
  const keys = () => find('g-keys');
  const middle = 1830;
  const caret = (startAt, end = startAt) => act(async () => keys().props.onSelectionChange({ nativeEvent: { selection: { start: startAt, end } } }));
  await caret(middle + 60);
  assert.deepEqual(grid.cells.active, at(1, 'name'));
  await caret(middle + 61);
  assert.deepEqual(grid.cells.active, at(1, 'count'));
  await caret(middle + 61, middle + 121);
  assert.deepEqual(grid.cells.range, { top: 1, bottom: 2, left: 1, right: 1 });
  const text = keys().props.value;
  const type = (added, from = middle) => act(async () => keys().props.onChangeText(text.slice(0, from) + added + text.slice(from)));
  await type('7\tB\n8');
  assert.equal(calls.at(-1)[0], 'paste');
  await act(async () => keys().props.onChangeText(text.slice(1)));
  assert.equal(calls.at(-1)[0], 'clear');
  await run((cells) => cells.select(at(0, 'name')));
  await type('Z');
  assert.equal(find('g-editor').props.value, 'Z');
  assert.equal(keys(), null, 'the field has the keys now');
});

test('a screen reader can open a cell and its menu', async () => {
  phoneIs.reading = true;
  await open();
  const cell = [...document.querySelectorAll('[data-id=g-rows] text')].find(({ textContent }) => textContent === 'n2');
  assert.deepEqual(cell.props.accessibilityActions.map(({ name }) => name), ['activate', 'menu']);
  await act(async () => cell.props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  assert.equal(grid.cells.editing.text, 'n2');
  await run((cells) => cells.cancel());
  await act(async () => cell.props.onAccessibilityAction({ nativeEvent: { actionName: 'menu' } }));
  assert.ok(named('Paste'));
});

test('an editable column with its own value says how to set it', async () => {
  const wrong = [{ id: 'a', editable: true, value: (row) => row.a }];
  assert.throws(() => require('react-dom/server').renderToString(h(function Bad() { useDataGrid({ columns: wrong, rows: [] }); return null; })), /setValue/);
  const deep = [{ id: 'a', editable: true, value: (row) => row.in.a, setValue: (row, a) => ({ ...row, in: { a } }) }];
  assert.deepEqual(applyChanges([{ id: 1, in: { a: 1 } }, { id: 2, in: { a: 5 } }], [{ rowKey: 1, columnId: 'a', before: 1, after: 2 }], { columns: deep }), [{ id: 1, in: { a: 2 } }, { id: 2, in: { a: 5 } }]);
});

test('large selections do not stop the phone', async () => {
  const many = Array.from({ length: 100000 }, (_, index) => ({ id: index, name: 'x', count: index }));
  await open({ given: many });
  const from = Date.now();
  await run((cells) => cells.select(at(0, 'count'), at(99999, 'count')));
  await run((cells) => cells.fill('down'));
  assert.equal(calls[0][1].length, 99999);
  await run((cells) => cells.select(at(0, 'name'), at(99999, 'day')));
  await run((cells) => cells.clear());
  assert.equal(grid.cells.notice.text, 'Too many cells at once');
  assert.ok(Date.now() - from < 4000, `${Date.now() - from} ms`);
});

test('words and buttons stay above the keyboard of the search', async () => {
  await open({ given: [] });
  await keyboard(400);
  const words = [...document.querySelectorAll('text')].find((node) => node.textContent === 'No rows');
  assert.equal(flat(words.parentElement.props.style).bottom, 744 - 400);
  await keyboard(0);
  assert.equal(flat(words.parentElement.props.style).bottom, 0);
});

test('a tap on a busy phone is a tap, not a long press', async () => {
  await open();
  const node = rowNode(0);
  const event = { nativeEvent: { pageX: 150, pageY: 5 } };
  await act(async () => {
    node.props.onResponderGrant(event);
    // The finger is lifted while the phone draws; the timer is due before the app hears of it.
    for (const from = Date.now(); Date.now() - from < 560;);
    await new Promise((done) => setTimeout(done, 5));
    node.props.onResponderRelease(event);
  });
  assert.deepEqual(grid.cells.active, at(0, 'count'));
  assert.ok(!named('Paste'));
});
