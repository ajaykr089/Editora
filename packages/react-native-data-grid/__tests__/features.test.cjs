const { test } = require('node:test');
const { React, DataGrid, act, assert, cell, find, flat, h, inOwnTime, native, phone, phoneIs, placeOf, render, rest, said, scroll, scrolled, tap, texts, useDataGrid } = require('./harness.cjs');

const columns = [
  { id: 'name', title: 'Customer', width: 120, pin: 'start' },
  { id: 'total', title: 'Total', type: 'number', width: 100, total: 'sum' },
  { id: 'day', title: 'Day', type: 'date', width: 120 },
  { id: 'status', title: 'Status', type: 'select', options: ['Open', 'Paid'], width: 100 },
  { id: 'vip', title: 'VIP', type: 'boolean', width: 80 },
];
const rows = [
  { id: 'a', name: 'Cem', total: 30, day: '2026-01-03', status: 'Paid', vip: true },
  { id: 'b', name: 'Ana', total: 10, day: '2026-02-01', status: 'Open', vip: false },
  { id: 'c', name: 'Bo', total: 20, day: '2026-01-31', status: 'Paid', vip: false },
];
const show = async (props) => {
  await render(h(DataGrid, { testID: 'g', columns, rows, locale: 'en-US', ...props }));
  await rest();
};
const names = () => texts().filter((node) => ['Cem', 'Ana', 'Bo'].includes(node.textContent)).sort((a, b) => placeOf(a).top - placeOf(b).top).map((node) => node.textContent);
const all = (start) => [...document.querySelectorAll('*')].filter((node) => node.props && start(node.props));
const labelled = (label) => all((props) => props.accessibilityLabel === label)[0];
const title = (label) => find('g').children[0].querySelectorAll('*') && [...find('g').children[0].querySelectorAll('*')].find((node) => node.props?.accessibilityLabel?.startsWith(label));
const press = async (text) => {
  await tap([...document.querySelectorAll('press')].filter((node) => node.textContent === text || node.props.accessibilityLabel === text).at(-1));
  await rest();
};
const type = (node, text) => act(async () => node.props.onChangeText(text));
const field = (label) => [...document.querySelectorAll('field')].find((node) => node.props.accessibilityLabel.startsWith(label));
const at = (pageX = 0, pageY = 0) => ({ nativeEvent: { pageX, pageY } });
const hold = (node) => inOwnTime(async (pass) => {
  await act(async () => node.props.onResponderGrant(at()));
  await pass(470);
  await act(async () => node.props.onResponderRelease(at()));
});
const row = (index) => cell(names()[index]).parentElement;
const backOf = (node) => flat(node.props.style).backgroundColor;

test('a tap on a title sorts: ascending, descending, off', async () => {
  const sorts = [];
  await show({ onSortChange: (sort) => sorts.push(sort) });
  assert.deepEqual(names(), ['Cem', 'Ana', 'Bo']);
  await tap(title('Total'));
  assert.deepEqual(names(), ['Ana', 'Bo', 'Cem']);
  assert.ok(title('Total, sorted ascending'));
  await tap(title('Total'));
  assert.deepEqual(names(), ['Cem', 'Bo', 'Ana']);
  await tap(title('Total'));
  assert.deepEqual(names(), ['Cem', 'Ana', 'Bo']);
  assert.deepEqual(sorts, [[{ id: 'total' }], [{ id: 'total', descending: true }], []]);
  assert.deepEqual(scrolled.at(-1), ['g-rows', { y: 0, animated: false }]);
});

test('a sort the app holds only changes when the app changes it', async () => {
  await show({ sort: [{ id: 'name' }] });
  await tap(title('Total'));
  assert.deepEqual(names(), ['Ana', 'Bo', 'Cem']);
});

test('holding a title opens its menu; a second column is added to the sort', async () => {
  await show({ defaultSort: [{ id: 'status' }] });
  await hold(title('Total'));
  assert.ok(find('g-menu'));
  assert.deepEqual(names(), ['Ana', 'Cem', 'Bo'], 'holding does not sort');
  await press('Also sort by this column');
  assert.equal(find('g-menu'), null);
  assert.deepEqual(names(), ['Ana', 'Bo', 'Cem']);
  await hold(title('Status'));
  await press('Sort descending');
  assert.deepEqual(names(), ['Bo', 'Cem', 'Ana'], 'the second column still counts');
});

test('filters numbers, and says when something is no number', async () => {
  const seen = [];
  await show({ onFiltersChange: (filters) => seen.push(filters) });
  await hold(title('Total'));
  await type(field('From'), 'abc');
  await press('Apply');
  assert.ok(field('From, This is not a number'));
  assert.deepEqual(seen, []);
  await type(field('From'), '15,5');
  await press('Apply');
  assert.deepEqual(seen, [{ total: { min: 15.5 } }]);
  assert.deepEqual(names(), ['Cem', 'Bo']);
  assert.ok(title('Total, filtered'));
  assert.ok(labelled('Columns, filters on: 1'));
  await hold(title('Total'));
  assert.equal(field('From').props.value, '15.5');
  await press('Clear');
  assert.deepEqual(names(), ['Cem', 'Ana', 'Bo']);
});

test('filters dates, choices and yes or no', async () => {
  await show();
  await hold(title('Day'));
  await type(field('To'), '31.1.2026');
  await press('Apply');
  assert.ok(field('To, Write a date like'));
  await type(field('To'), '2026-01-31');
  await press('Apply');
  assert.deepEqual(names(), ['Cem', 'Bo']);
  await hold(title('VIP'));
  await press('No');
  await press('Apply');
  assert.deepEqual(names(), ['Bo']);
  await hold(title('Status'));
  await press('Open');
  await press('Apply');
  assert.deepEqual(names(), []);
  assert.ok([...document.querySelectorAll('text')].some((node) => node.textContent === 'Nothing found'));
  await press('Clear search and filters');
  assert.equal(names().length, 3);
});

test('searches', async () => {
  await show();
  await type(find('g-search'), 'paid b');
  await rest();
  assert.deepEqual(names(), ['Bo']);
  await press('Clear search');
  assert.equal(names().length, 3);
});

test('hides, shows, moves and pins columns; the last one stays', async () => {
  const layouts = [];
  await show({ onLayoutChange: (layout) => layouts.push(layout) });
  const order = () => [...find('g').children[0].querySelectorAll('text')].map((node) => node.textContent);
  await press('Columns');
  await press('Total');
  assert.deepEqual(order(), ['Customer', 'Day', 'Status', 'VIP']);
  await press('Options for Status');
  await press('Move earlier');
  assert.deepEqual(order(), ['Customer', 'Status', 'Day', 'VIP']);
  await press('Pin at the end');
  assert.deepEqual(order(), ['Customer', 'Day', 'VIP', 'Status']);
  await press('Back');
  for (const name of ['Customer', 'Day', 'VIP', 'Status']) await press(name);
  assert.equal(order().length, 1);
  await press('Reset columns');
  assert.deepEqual(order(), ['Customer', 'Total', 'Day', 'Status', 'VIP']);
  assert.deepEqual(layouts[0], { hidden: ['total'] });
  assert.doesNotThrow(() => JSON.stringify(layouts));
});

test('a new column of the app gets its place in an order that was stored', async () => {
  await show({ layout: { order: ['vip', 'name', 'day', 'gone'] } });
  assert.deepEqual([...find('g').children[0].querySelectorAll('text')].map((node) => node.textContent), ['Customer', 'VIP', 'Total', 'Day', 'Status']);
});

test('pulling the edge of a title resizes the column within its limits', async () => {
  const layouts = [];
  await show({ columns: columns.map((column) => (column.id === 'total' ? { ...column, minWidth: 90 } : column)), onLayoutChange: (layout) => layouts.push(layout.widths.total) });
  const pull = async (by) => {
    const { props } = find('resize-total');
    await act(async () => props.onResponderGrant(at(200)));
    await act(async () => find('resize-total').props.onResponderMove(at(200 + by)));
    await act(async () => find('resize-total').props.onResponderRelease(at(200 + by)));
  };
  await pull(40);
  await pull(-500);
  assert.deepEqual(layouts, [140, 90]);
  assert.equal(flat(cell('30').props.style).width, 89);
  // A tap there means the title.
  await pull(1);
  assert.ok(title('Total, sorted ascending'));
});

test('selects rows, one or several, and keeps them by key when sorted', async () => {
  let seen;
  await show({ selection: 'multiple', onSelectedChange: (keys) => (seen = keys) });
  await tap(row(1));
  assert.deepEqual(seen, ['b']);
  assert.equal(labelled('Select Ana').props.accessibilityState.checked, true);
  assert.equal(labelled('Select all rows').props.accessibilityState.checked, 'mixed');
  await tap(title('Total'));
  assert.equal(labelled('Select Ana').props.accessibilityState.checked, true);
  await tap(labelled('Select Bo'));
  assert.deepEqual(seen, ['b', 'c']);
  await tap(labelled('Select all rows'));
  assert.deepEqual([...seen].sort(), ['a', 'b', 'c']);
  await type(find('g-search'), 'Ana');
  await tap(labelled('Select all rows'));
  assert.deepEqual([...seen].sort(), ['a', 'c'], 'rows the search hides stay selected');
});

test('one row at a time, together with a press of the app', async () => {
  const pressed = [];
  let seen;
  await show({ selection: 'single', onSelectedChange: (keys) => (seen = keys), onRowPress: (data, index) => pressed.push([data.id, index]) });
  await tap(row(0));
  await tap(row(2));
  assert.deepEqual(seen, ['c']);
  assert.deepEqual(pressed, [['a', 0], ['c', 2]]);
  assert.notEqual(backOf(row(2)), undefined);
  assert.equal(backOf(row(0)), undefined);
});

test('a press shows, a scroll takes it back, a long press is not a press', async () => {
  const did = [];
  await show({ onRowPress: () => did.push('press'), onRowLongPress: () => did.push('long') });
  await inOwnTime(async (pass) => {
    await act(async () => row(0).props.onResponderGrant(at()));
    await pass(90);
    assert.ok(backOf(row(0)));
    await act(async () => row(0).props.onResponderTerminate());
  });
  assert.equal(backOf(row(0)), undefined);
  await hold(row(0));
  assert.deepEqual(did, ['long']);
});

test('only the rows whose state changed are drawn again', async () => {
  let drawn = 0;
  const many = Array.from({ length: 100 }, (_, index) => ({ id: index, name: `n${index}` }));
  const counted = [{ id: 'name', renderCell: (data) => (drawn++, h(native.Text, null, data.name)) }];
  await show({ rows: many, columns: counted, selection: 'single' });
  await rest();
  drawn = 0;
  await tap(cell('n3').parentElement.parentElement);
  assert.ok(drawn <= 4, `${drawn} drawn`);
});

test('settings written in the JSX do not draw the cells again', async () => {
  let drawn = 0;
  const renderCell = (data) => (drawn++, h(native.Text, null, data.name));
  const inline = () => show({ columns: [{ id: 'name', renderCell }, { id: 'total', type: 'number', format: { currency: 'EUR' } }], labels: { total: 'Sum' }, theme: { colors: { primary: '#aa0000' } }, defaultSort: [{ id: 'name' }] });
  await inline();
  await rest();
  drawn = 0;
  await inline();
  assert.equal(drawn, 0);
});

test('adds up what the filters let through', async () => {
  await show();
  const totals = () => [...find('g').querySelectorAll('text')].filter((node) => /^(Total|\d+)$/.test(node.textContent)).map((node) => node.textContent);
  assert.ok(totals().includes('60'));
  await type(find('g-search'), 'paid');
  await rest();
  assert.ok(totals().includes('50') && !totals().includes('60'));
});

test('loading, empty, and an error with a way out of it', async () => {
  let tried = 0;
  await show({ rows: [], loading: true });
  assert.ok(labelled('Loading'));
  await show({ rows: [] });
  assert.ok([...document.querySelectorAll('text')].some((node) => node.textContent === 'No rows'));
  await show({ rows: [], error: new Error('No network'), onRetry: () => tried++ });
  assert.ok([...document.querySelectorAll('text')].some((node) => node.textContent === 'No network'));
  await press('Try again');
  assert.equal(tried, 1);
  await show({ rows, error: 'late' });
  assert.equal(names().length, 3, 'rows that are there stay');
});

test('pulls to refresh until the promise is done', async () => {
  let done;
  await show({ onRefresh: () => new Promise((ready) => (done = ready)) });
  const sign = () => find('g-rows').props.refreshControl.props;
  await act(async () => void sign().onRefresh());
  assert.equal(sign().refreshing, true);
  await act(async () => done());
  assert.equal(sign().refreshing, false);
});

test('asks for more once for each number of rows, and again after it failed', async () => {
  let asked = 0;
  let fail = true;
  const many = (count) => Array.from({ length: count }, (_, index) => ({ id: index, name: `n${index}` }));
  const more = () => (asked++, fail ? Promise.reject(new Error('x')) : Promise.resolve());
  const data = many(200);
  await show({ rows: data, onEndReached: more });
  assert.equal(asked, 0);
  await scroll('g-rows', { y: 180 * 44 });
  await scroll('g-rows', { y: 181 * 44 });
  assert.equal(asked, 1);
  assert.ok([...document.querySelectorAll('text')].some((node) => node.textContent === 'Could not load more'));
  fail = false;
  await press('Try again');
  assert.equal(asked, 2);
  await show({ rows: many(400), onEndReached: more });
  assert.equal(asked, 2);
  await scroll('g-rows', { y: 390 * 44 });
  assert.equal(asked, 3);
});

test('remote rows: gray bars until they are there, and the app does the sorting', async () => {
  const sorts = [];
  const got = {};
  const props = { rows: undefined, rowCount: 1000, onSortChange: (sort) => sorts.push(sort) };
  await show({ ...props, getRow: () => undefined });
  assert.equal(names().length, 0);
  assert.equal(find('g-search'), null, 'no search without a listener');
  got[1] = { id: 'x', name: 'Ana', total: 5 };
  await show({ ...props, getRow: (index) => got[index] });
  assert.equal(placeOf(cell('Ana')).top, 44);
  await tap(title('Total'));
  assert.deepEqual(sorts, [[{ id: 'total' }]]);
  await show({ ...props, getRow: (index) => got[index], totals: { total: 1234 } });
  assert.ok([...find('g').querySelectorAll('text')].some((node) => node.textContent === '1,234'));
});

test('columns fill a wide screen, but not those someone resized', async () => {
  Object.assign(phone, { width: 1000 });
  await show({ layout: { widths: { total: 100 } } });
  assert.equal(flat(cell('30').props.style).width, 99);
  const width = flat(cell('Paid').parentElement.props.style).width;
  assert.equal(width, 1000 - 120);
});

test('in large text rows and columns grow, and pinned columns leave room', async () => {
  phoneIs.fontScale = 2;
  await show();
  assert.deepEqual([flat(cell('30').props.style).width, placeOf(cell('Ana')).top], [199, 88]);
  await show({ columns: columns.map((column) => ({ ...column, pin: 'start' })) });
  // 400 wide: a first column of 240 fits, the next one would leave nothing for the others.
  assert.equal(find('g').children[0].children[0].querySelectorAll('text').length, 1);
});

test('dark, and colors of the app that can be read', async () => {
  const color = (node) => flat(node.props.style).color;
  await show();
  const light = color(cell('Ana'));
  phoneIs.scheme = 'dark';
  await show({});
  assert.notEqual(color(cell('Ana')), light);
  assert.equal(find('g-search').props.keyboardAppearance, 'dark');
  await show({ mode: 'light' });
  assert.equal(color(cell('Ana')), light);
  assert.equal(find('g-search').props.keyboardAppearance, 'light');
});

test('a screen reader hears column, value and row, in the order of the rows', async () => {
  phoneIs.reading = true;
  let pressed = 0;
  await show({ onRowPress: () => pressed++, rows: [...rows, { id: 'd', name: 'Dee', total: null }] });
  assert.ok(labelled('Customer: Ana. Row 2 of 4'));
  assert.ok(labelled('Total: empty. Row 4 of 4'));
  // Not pinned: one row after the other.
  const heard = all((props) => /Row \d of 4$/.test(props.accessibilityLabel)).map((node) => node.props.accessibilityLabel);
  assert.deepEqual(heard.slice(0, 2), ['Customer: Cem. Row 1 of 4', 'Total: 30. Row 1 of 4']);
  await act(async () => labelled('Customer: Ana. Row 2 of 4').props.onAccessibilityAction({ nativeEvent: { actionName: 'activate' } }));
  assert.equal(pressed, 1);
  await act(async () => title('Total').props.onAccessibilityAction({ nativeEvent: { actionName: 'menu' } }));
  assert.ok(find('g-menu'));
  await type(find('g-search'), 'Ana');
  await rest();
  assert.ok(said.includes('Rows found: 1'));
});

test('useDataGrid: an own toolbar and the grid share one state', async () => {
  let state;
  function Page() {
    state = useDataGrid({ columns, rows, locale: 'en-US' });
    return h(DataGrid, { grid: state, testID: 'g', toolbar: false });
  }
  await render(h(Page));
  await act(async () => {
    state.setFilter('status', { is: ['Paid'] });
    state.toggleSort('total');
    state.toggleSort('total');
  });
  assert.deepEqual(names(), ['Cem', 'Bo']);
  assert.equal(state.count, 2);
  assert.equal(state.rowAt(1).id, 'c');
  assert.equal(state.totalText('total'), '50');
});

test('two columns with one id are an error that says so', async () => {
  let message = '';
  class Net extends React.Component {
    state = {};
    static getDerivedStateFromError(error) { message = error.message; return { failed: true }; }
    render() { return this.state.failed ? null : this.props.children; }
  }
  const quiet = console.error;
  console.error = () => {};
  await render(h(Net, null, h(DataGrid, { columns: [{ id: 'a' }, { id: 'a' }], rows })));
  console.error = quiet;
  assert.match(message, /two columns have the id "a"/);
});

test('from right to left, own cells and fields follow the language', async () => {
  native.I18nManager.isRTL = true;
  await show({ columns: [{ id: 'name', renderCell: (data) => h(native.Text, null, data.name) }] });
  assert.equal(flat(cell('Ana').parentElement.props.style).direction, 'rtl');
  assert.equal(flat(find('g-search').props.style).textAlign, 'right');
});

test('a swipe that nothing scrolls away with is not a press', async () => {
  const did = [];
  await show({ onRowPress: () => did.push('press'), selection: 'multiple', onSelectedChange: (keys) => did.push(keys) });
  const swipe = async (node, to) => {
    await act(async () => node.props.onResponderGrant(at(100, 700)));
    await act(async () => node.props.onResponderRelease(at(100, to)));
  };
  const box = [...document.querySelectorAll('*')].find((node) => node.props?.accessibilityRole === 'checkbox' && node.props.onResponderRelease && node.props.onResponderGrant && !node.props.accessibilityLabel.match(/all/i));
  await swipe(row(0), 200);
  await swipe(box, 200);
  await swipe(labelled('Select all rows'), 200);
  await swipe(title('Total'), 200);
  assert.equal(title('Total').props.accessibilityLabel, 'Total');
  assert.deepEqual(did, []);
  await swipe(row(0), 704);
  assert.deepEqual(did, ['press']);
  await swipe(box, 704);
  assert.equal(did.length, 2);
});
