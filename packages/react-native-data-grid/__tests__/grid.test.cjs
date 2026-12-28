const { test } = require('node:test');
const { React, act, assert, cell, columns, find, flat, getRow, h, inOwnTime, native, placeOf, rest, scroll, scrolled, settle, show, texts } = require('./harness.cjs');

test('draws the first rows and columns, both pinned columns and their titles', async () => {
  await show();
  for (const text of ['0:c0', '0:c1', '15:c2', '0:c49']) assert.ok(cell(text), text);
  assert.ok(!cell('0:c30'));
  assert.ok(!cell('500:c1'));
  assert.deepEqual(placeOf(cell('3:c2')), { left: 100, top: 132 });
  const titles = [...find('g').children[0].querySelectorAll('text')].map((node) => node.textContent);
  assert.deepEqual([titles[0], titles[1], titles.at(-1)], ['Column 0', 'Column 1', 'Column 49']);
});

test('the number of cells depends on the screen, not on the data', async () => {
  await show();
  await rest();
  const small = texts().length;
  await show({ rowCount: 1000000 });
  await rest();
  assert.equal(texts().length, small);
  assert.ok(small < 650, `${small} cells`);
});

test('draws what it is scrolled to, in both directions', async () => {
  await show();
  await scroll('g-rows', { y: 5000 * 44 });
  await scroll('g-columns', { x: 2000 });
  for (const text of ['5000:c21', '5015:c22', '5000:c0', '5000:c49']) assert.ok(cell(text), text);
  assert.ok(!cell('0:c1'));
  assert.equal(flat(find('g').children[0].children[1].children[0].props.style).transform[0].translateX.value, -2000);
  await settle();
  await scroll('g-rows', { y: 1e9 });
  assert.ok(cell('9999:c21'));
});

test('a rubber band at the top does not empty the grid', async () => {
  await show();
  await scroll('g-rows', { y: -120 });
  await scroll('g-columns', { x: -80 });
  assert.ok(cell('0:c1'));
});

test('scrolling uses the same views again, but not what the app drew in them', async () => {
  let made = 0;
  function Own({ index }) {
    const [first] = React.useState(() => (made++, index));
    return h(native.Text, null, `own ${first}`);
  }
  await show({ columns: columns.map((column) => (column.id === 'c1' ? { ...column, renderCell: (row, index) => h(Own, { index }) } : column)) });
  await rest();
  const before = new Set(document.querySelectorAll('[data-id=g-rows] text'));
  await scroll('g-rows', { y: 44 * 45 });
  await rest();
  await settle();
  await scroll('g-columns', { x: 0 });
  await rest();
  const wrong = texts().filter((node) => !node.textContent.startsWith('own') && !before.has(node)).map((node) => node.textContent);
  const after = texts().filter((node) => !node.textContent.startsWith('own'));
  assert.ok(after.length > 100);
  assert.deepEqual(wrong, []);
  assert.ok(cell('own 47'), 'state of another row');
  assert.ok(!cell('own 0'));
  assert.ok(made > 30);
});

test('cells that stay on screen are not drawn again', async () => {
  let drawn = 0;
  const counted = columns.map((column) => (column.id === 'c1' ? { ...column, renderCell: (row, index) => (drawn++, h(native.Text, null, `#${index}`)) } : column));
  await show({ columns: counted });
  await rest();
  const first = drawn;
  await scroll('g-rows', { y: 44 * 8 });
  const rows = texts().filter((node) => node.textContent.startsWith('#')).length;
  assert.ok(drawn - first < rows, `${drawn - first} new for ${rows} rows`);
});

test('less data, other data and no data', async () => {
  await show();
  await scroll('g-rows', { y: 9000 * 44 });
  await show({ rowCount: 12 });
  assert.ok(cell('11:c1'));
  await show({ rowCount: 12, getRow: (index) => ({ c1: `new ${index}`, c2: null, c3: 0 }) });
  assert.ok(cell('new 3'));
  assert.ok(cell('0'));
  await show({ rowCount: 0 });
  assert.equal(texts().length, 0);
});

test('from right to left the grid is mirrored', async () => {
  native.I18nManager.isRTL = true;
  await show();
  // 48 columns of 100 between the pinned ones, 200 of them on screen.
  assert.deepEqual(scrolled.at(-1), ['g-columns', { x: 4600, animated: false }]);
  assert.equal(placeOf(cell('0:c1')).left, 4700);
  assert.equal(flat(cell('0:c1').props.style).textAlign, 'right');
  const [first, , last] = find('g').children[0].children;
  assert.deepEqual([first.textContent, last.textContent], ['Column 49', 'Column 0']);
  await scroll('g-columns', { x: 4600 - 2000 });
  assert.ok(cell('0:c21'));
});

test('from right to left the grid stays where it is when the phone is turned', async () => {
  native.I18nManager.isRTL = true;
  await show();
  // Android makes the scroller wider first and moves it to its new end, then tells the grid's new width.
  await act(async () => find('g-columns').props.onScroll({ nativeEvent: { contentOffset: { x: 4100, y: 0 }, layoutMeasurement: { width: 700, height: 440000 } } }));
  await act(async () => find('g').props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 900, height: 400 } } }));
  assert.deepEqual(scrolled.at(-1), ['g-columns', { x: 4100, animated: false }]);
  assert.ok(cell('0:c1'));
});

test('jumps to rows and columns', async () => {
  const ref = React.createRef();
  await show({ ref });
  ref.current.scrollToRow(9999, false);
  ref.current.scrollToColumn('c5');
  ref.current.scrollToColumn('none');
  assert.deepEqual(scrolled, [['g-rows', { y: 440000 - 700, animated: false }], ['g-columns', { x: 400, animated: true }]]);
});

test('animates a short jump, not a long one', async () => {
  const ref = React.createRef();
  await show({ ref });
  ref.current.scrollToRow(20);
  ref.current.scrollToRow(9999);
  ref.current.scrollToColumn('c3');
  ref.current.scrollToColumn('c40');
  assert.deepEqual(scrolled.map(([, { animated }]) => animated), [true, false, true, false]);
});

test('tells which window it drew: the screen first, then more, up to a fixed number of cells', async () => {
  const windows = [];
  await show({ onDraw: (drawn) => windows.push(drawn) });
  await rest();
  const size = ({ rows, columns: across }) => [rows.end - rows.first, across.end - across.first];
  const [first] = windows.filter(({ rows }) => rows.end).map(size);
  assert.ok(first[0] <= 17, `${first[0]} rows at first`);
  const full = size(windows.at(-1));
  assert.ok(full[0] > 40);
  for (const y of [300, 900, 1500, 200000, 20000]) {
    await scroll('g-rows', { y });
    await scroll('g-columns', { x: Math.min(4000, y / 2) });
    await rest();
    await settle();
    await rest();
  }
  assert.ok(windows.every((drawn) => size(drawn)[0] <= full[0] && size(drawn)[1] <= full[1]));
  assert.deepEqual(size(windows.at(-1)), full);
});

test('rows off the screen get new columns when the sideways movement is over', () => inOwnTime(async (pass) => {
  await show();
  await rest();
  await scroll('g-columns', { x: 1000 });
  await pass(16);
  await scroll('g-columns', { x: 1400 });
  assert.ok(cell('5:c16'));
  assert.ok(!cell('35:c16'));
  await pass(140);
  await rest();
  assert.ok(cell('35:c16'));
  // Before that, they catch up when they come on the screen.
  await scroll('g-columns', { x: 3000 });
  await pass(16);
  await scroll('g-columns', { x: 3400 });
  await scroll('g-rows', { y: 30 * 44 });
  assert.ok(cell('35:c36'));
}));

test('a fast fling draws the columns on the screen first, the rest when it is over', () => inOwnTime(async (pass) => {
  await show();
  await rest();
  assert.ok(cell('5:c3'), 'a spare column while calm');
  await scroll('g-rows', { y: 1000 });
  await pass(16);
  await scroll('g-rows', { y: 4000 });
  assert.ok(cell('95:c1') && cell('95:c2') && cell('95:c0') && cell('95:c49'));
  assert.ok(!cell('95:c3'));
  await pass(140);
  await rest();
  assert.ok(cell('95:c3'));
}));

test('a fast sideways fling draws new columns for the rows on the screen only', () => inOwnTime(async (pass) => {
  let drawn = 0;
  await show({ columns: columns.map((column) => (column.pin ? column : { ...column, renderCell: () => (drawn++, h(native.Text, null, column.id)) })) });
  await rest();
  await scroll('g-rows', { y: 44 * 400 });
  await rest();
  await pass(140);
  await rest();
  await scroll('g-columns', { x: 100 });
  drawn = 0;
  const steps = 10;
  for (let step = 1; step <= steps; step++) {
    await pass(16);
    await scroll('g-columns', { x: 100 + step * 100 });
  }
  const rows = drawn / steps;
  // 700 high: 16 or 17 rows, in blocks of 4.
  assert.ok(rows <= 22, `${rows} cells for each new column`);
  await pass(140);
  await rest();
  assert.ok([...document.querySelectorAll('[data-id=g-columns] text')].filter((node) => node.textContent === 'c12').length > 40, 'the others follow');
}));

test('from right to left the grid goes to its beginning again when the columns have their width', async () => {
  native.I18nManager.isRTL = true;
  await show();
  await rest();
  scrolled.length = 0;
  await act(async () => find('g-columns').props.onContentSizeChange(4800, 440000));
  assert.deepEqual(scrolled, [['g-columns', { x: 4600, animated: false }]]);
});

test('a tap on the line between two columns or rows reaches the row', async () => {
  await show();
  const thin = [...document.querySelectorAll('[data-id=g-rows] view')].filter((node) => { const { width, height } = flat(node.props.style); return width === 1 || height === 1; });
  assert.ok(thin.length > 10);
  // A row's own line is in the row, and its touch goes up to it.
  const beside = thin.filter((node) => !node.parentElement.props.onStartShouldSetResponder && flat(node.props.style).width === 1);
  assert.ok(beside.length > 3 && beside.every((node) => flat(node.props.style).pointerEvents === 'none'));
});
