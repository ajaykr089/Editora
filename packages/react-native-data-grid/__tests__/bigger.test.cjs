// Groups, trees, details, rows of different heights, merged cells, rules and saved views, as they are drawn.
const { test } = require('node:test');
const { React, act, applyChanges, assert, DataGrid, cell, find, flat, h, native, phone, phoneIs, render, rest, scroll, scrolled, settle, tap, texts, useDataGrid, values } = require('./harness.cjs');

const columns = [
  { id: 'name', title: 'Name', width: 120, pin: 'start' },
  { id: 'city', title: 'City', width: 100 },
  { id: 'sum', title: 'Sum', type: 'number', width: 100, total: 'sum' },
  { id: 'note', title: 'Note', width: 150 },
];
const rows = Array.from({ length: 40 }, (_, id) => ({ id, name: `n${id}`, city: ['Rome', 'Oslo', 'Lima', null][id % 4], sum: id, note: '' }));
let grid;
function App(props) {
  grid = useDataGrid({ columns, rows, rowKey: (row) => row.id, ...props });
  return h(DataGrid, { testID: 'g', toolbar: false, ...props, grid });
}
const show = (props) => render(h(App, props));
const near = (node, name) => { for (let up = node; up; up = up.parentElement) if (up.props?.[name] !== undefined) return up; };
const titles = () => [...document.querySelectorAll('[data-id=g-group]')].map((node) => node.textContent);
const title = (text) => [...document.querySelectorAll('[data-id=g-group]')].find((node) => node.textContent.startsWith(text));
/** Top of the line a cell is in, from the first row. */
const topOf = (text) => {
  let top = 0;
  for (let up = cell(text); up && up !== find('g-rows'); up = up.parentElement) top += flat(up.props?.style).top || 0;
  return top;
};

const editable = columns.map((column) => ({ ...column, editable: true }));

test('groups: titles with the number of rows, subtotals, and rows below them', async () => {
  await show({ defaultGroupBy: ['city'] });
  await rest();
  assert.deepEqual(titles().slice(0, 2), ['Lima10', 'Oslo10']);
  assert.equal(topOf('n2'), 44);
  assert.equal(topOf('n6'), 88);
  assert.equal(topOf('n1'), 44 * 12);
  assert.ok(cell('200'), 'the sum of 2, 6, … 38');
  assert.equal(grid.count, 40);
  assert.equal(title('Lima').props.accessibilityLabel, 'City: Lima, rows: 10');
  assert.deepEqual(title('Lima').props.accessibilityState, { expanded: true });
  await tap(title('Lima'));
  await rest();
  assert.ok(!cell('n2'));
  assert.equal(topOf('n1'), 88);
  assert.equal(grid.count, 30);
  assert.equal(grid.totalText('sum'), '780');
  await act(async () => grid.expandAll(false));
  await rest();
  assert.deepEqual(titles(), ['Lima10', 'Oslo10', 'Rome10', 'Empty10']);
  assert.equal(grid.count, 0);
  assert.ok(!document.body.textContent.includes('No rows'), 'closed groups are not an empty grid');
});

test('groups follow the order of their column, the rest of it orders their rows', async () => {
  await show({ defaultGroupBy: ['city'], defaultSort: [{ id: 'sum', descending: true }, { id: 'city', descending: true }] });
  await rest();
  // Empty ones are last, as in a sorted column.
  assert.deepEqual(grid.groups.map(({ text }) => text), ['Rome', 'Oslo', 'Lima', '']);
  assert.equal(topOf('n36'), 44);
});

test('a whole group is selected with its checkbox, also when it is closed', async () => {
  await show({ defaultGroupBy: ['city'], selection: 'multiple' });
  await rest();
  const check = () => document.querySelector('[data-id=g-group]').parentElement.children[0];
  await tap(title('Lima'));
  await tap(check());
  await rest();
  assert.equal(grid.selected.size, 10);
  assert.equal(check().props.accessibilityState.checked, true);
  await tap(title('Lima'));
  await act(async () => grid.toggleRow(0));
  assert.equal(check().props.accessibilityState.checked, 'mixed');
  await act(async () => grid.selectAll(true));
  assert.equal(grid.selected.size, 40);
  assert.equal(grid.allSelected, true);
});

test('an edited row stays in its group until something else changes the order', async () => {
  let all = rows;
  const props = () => ({ rows: all, columns: editable, defaultGroupBy: ['city'], onChange: (changes) => { all = applyChanges(all, changes); return render(h(App, props())); } });
  await render(h(App, props()));
  await act(async () => grid.cells.setValue(20, 'city', 'Oslo'));
  await rest();
  assert.equal(topOf('n0'), 44 * 23);
  all = [...all, { id: 99, name: 'new', city: 'Lima', sum: 1, note: '' }];
  await render(h(App, props()));
  await rest();
  assert.equal(title('Lima').textContent, 'Lima11');
  assert.equal(topOf('n0'), 44 * 13);
});

const files = [
  { id: 'a', name: 'a', up: null }, { id: 'b', name: 'b', up: 'a' }, { id: 'c', name: 'c', up: 'b' }, { id: 'd', name: 'd', up: null }, { id: 'e', name: 'e', up: 'gone' },
].map((row) => ({ city: '', sum: 1, note: '', ...row }));
const tree = { rows: files, parentKey: (row) => row.up };

test('a tree opens below its parents', async () => {
  phoneIs.reading = true;
  await show(tree);
  await rest();
  assert.deepEqual([grid.count, !!cell('b')], [3, false]);
  const a = cell('a');
  assert.deepEqual([a.props.accessibilityState.expanded, cell('d').props.accessibilityState.expanded], [false, undefined]);
  await act(async () => a.props.onAccessibilityAction({ nativeEvent: { actionName: 'branch' } }));
  await rest();
  assert.equal(topOf('b'), 44);
  assert.equal(flat(cell('b').props.style).paddingLeft - flat(cell('a').props.style).paddingLeft, 14);
  // The arrow is for the finger.
  const arrow = [...cell('b').parentElement.children].at(-1);
  await tap(arrow);
  assert.deepEqual([grid.count, !!cell('c')], [5, true]);
  await tap([...cell('a').parentElement.children].at(-1));
  assert.equal(grid.count, 3);
});

test('a search in a tree shows what it found with the rows above it', async () => {
  await show({ ...tree, search: 'c' });
  await settle();
  await rest();
  assert.deepEqual(['a', 'b', 'c', 'd'].map((text) => !!cell(text)), [true, true, true, false]);
  assert.equal(grid.totalText('sum'), '1', 'only what was found counts');
  await act(async () => grid.toggleBranch(0));
  assert.equal(grid.count, 1);
  assert.deepEqual(grid.expanded, {});
});

const Panel = ({ row }) => h(native.Text, null, `more of ${row.name}`);
test('a detail opens below its row, as tall as what is in it', async () => {
  phone.heightOf = (props) => (props.testID === 'g-detail' ? 200 : undefined);
  await show({ renderDetail: (row) => h(Panel, { row }), hasDetail: (row) => row.id !== 1 });
  await rest();
  const open = () => [...document.querySelectorAll('view')].filter((node) => node.props.accessibilityLabel === 'Open n0' || node.props.accessibilityLabel === 'Close n0')[0];
  assert.ok(![...document.querySelectorAll('view')].some((node) => node.props.accessibilityLabel === 'Open n1'));
  await tap(open());
  await rest();
  assert.equal(find('g-detail').textContent, 'more of n0');
  assert.equal(flat(find('g-detail').props.style).width, 400);
  assert.deepEqual([topOf('n0'), topOf('n1')], [0, 244]);
  assert.deepEqual(open().props.accessibilityState, { expanded: true });
  await tap(open());
  await rest();
  assert.equal(topOf('n1'), 44);
});

test('details of rows from a server', async () => {
  const getRow = (index) => ({ id: `r${index}`, name: `r${index}` });
  await show({ rows: undefined, getRow, rowCount: 1000000, renderDetail: (row) => h(Panel, { row }), detailHeight: 90, onRowPress: (_, index) => grid.toggleDetail(index), detailButton: false });
  await tap(cell('r2').parentElement);
  await rest();
  assert.equal(topOf('r3'), 44 * 3 + 90);
  await scroll('g-rows', { y: 500000 * 44 + 90 });
  await rest();
  assert.equal(topOf('r500000'), 500000 * 44 + 90);
  assert.throws(() => require('react-dom/server').renderToString(h(App, { rows: undefined, getRow, rowCount: 5, parentKey: () => null })), /childCount/);
});

const long = columns.map((column) => (column.id === 'note' ? { ...column, wrap: true } : column));
const wordy = Array.from({ length: 400 }, (_, id) => ({ ...rows[0], id, name: `n${id}`, note: id % 3 === 1 ? 'x'.repeat(50) : 'short' }));
const wrapping = () => { phone.heightOf = (props, ref) => { const text = ref.current?.textContent ?? ''; return props.onLayout && /^x+$/.test(text) ? 26 + 18 * (text.length / 10) : undefined; }; };

test('rows are as tall as their long texts', async () => {
  wrapping();
  await show({ columns: long, rows: wordy });
  await settle();
  await rest();
  // Drawn at the least height first, then with what was measured: 116 and the line.
  assert.deepEqual([topOf('n1'), topOf('n2'), topOf('n4'), topOf('n5')], [44, 44 + 117, 117 + 44 * 3, 2 * 117 + 44 * 3]);
  const text = texts().find((node) => node.textContent.startsWith('xx'));
  assert.equal(text.props.numberOfLines, undefined);
  assert.equal(flat(text.props.style).height, 116);
  assert.equal(cell('n1').props.numberOfLines, 1);
});

test('measuring rows above the screen does not move what is on it', async () => {
  wrapping();
  await show({ columns: long, rows: wordy });
  await settle();
  await rest();
  // To rows that nobody measured, and then up.
  await scroll('g-rows', { y: 9000 });
  await settle();
  await rest();
  for (let turn = 0; turn < 6; turn++) { await settle(); await rest(); }
  const moved = scrolled.filter(([id]) => id === 'g-rows');
  assert.ok(moved.length > 0, 'it was moved by what the rows above grew');
  const y = moved.at(-1)[1].y;
  assert.equal(moved.at(-1)[1].animated, false);
  // Every drawn row stands right below the one before it.
  const tops = [...texts()].filter((node) => /^n\d+$/.test(node.textContent)).map((node) => [Number(node.textContent.slice(1)), topOf(node.textContent)]).sort((a, b) => a[0] - b[0]);
  assert.ok(tops[0][1] <= y && tops.at(-1)[1] >= y + 600);
  for (let at = 1; at < tops.length; at++) assert.equal(tops[at][1] - tops[at - 1][1], tops[at - 1][0] % 3 === 1 ? 117 : 44, `row ${tops[at - 1][0]}`);
});

test('a function gives each row its height', async () => {
  await show({ rowHeight: (row) => (row.id % 2 ? 60 : 40) });
  await rest();
  assert.deepEqual([topOf('n1'), topOf('n2'), topOf('n3')], [40, 100, 140]);
  await scroll('g-rows', { y: 1e9 });
  await rest();
  assert.equal(topOf('n39'), 40 * 20 + 60 * 19);
});

test('equal cells below each other are one, and a cell can take several columns', async () => {
  const flags = columns.map((column) => (column.id === 'city' ? { ...column, mergeRows: true } : column.id === 'sum' ? { ...column, span: (row) => (row.id === 1 ? 2 : 1) } : column));
  const same = rows.map((row) => ({ ...row, city: row.id < 5 ? 'Rome' : `c${row.id}` }));
  const pressed = [];
  await show({ columns: flags, rows: same, onRowPress: () => {}, cellSelection: true, onCellPress: (...all) => pressed.push(all) });
  await rest();
  const tiles = [...document.querySelectorAll('view')].filter((node) => flat(node.props.style).pointerEvents === 'none' && node.props.accessible === false && flat(node.props.style).height > 0 && node.textContent);
  assert.deepEqual(tiles.map((node) => [node.textContent, flat(node.props.style).top, flat(node.props.style).height, flat(node.props.style).width]), [['Rome', 0, 219, 99], ['1', 44, 43, 249]]);
});

test('rules color cells and rows, not over a selected row', async () => {
  await show({ selection: 'single', rules: [{ column: 'sum', when: { min: 3 }, color: '#aa0000', background: '#ffeeee' }, { column: 'name', when: { contains: 'n2' }, row: true, background: '#ffffcc', color: '#111111' }] });
  await rest();
  const style = (text) => flat(cell(text).props.style);
  assert.deepEqual([style('3').color, style('3').backgroundColor], ['#aa0000', '#ffeeee']);
  const line = () => flat(cell('n2').parentElement.props.style).backgroundColor;
  assert.deepEqual([line(), style('n2').color], ['#ffffcc', '#111111']);
  await act(async () => grid.toggleRow(2));
  assert.notEqual(line(), '#ffffcc');
});

test('a view brings back order, filters, columns and groups', async () => {
  const saved = [];
  await show({ defaultViews: [], onViewsChange: (views) => saved.push(views) });
  await act(async () => { grid.setSort([{ id: 'sum', descending: true }]); grid.setFilter('city', { contains: 'o' }); grid.setHidden('note', true); grid.setGroupBy(['city']); });
  await act(async () => grid.saveView(' Mine '));
  assert.equal(grid.currentView, 'Mine');
  assert.equal(saved.at(-1)[0].name, 'Mine');
  await act(async () => grid.setView({ sort: [], filters: {}, search: '', layout: {}, groupBy: [] }));
  assert.deepEqual([grid.currentView, grid.count, grid.columns.length], [undefined, 40, 4]);
  await act(async () => grid.setView(JSON.parse(JSON.stringify(saved.at(-1)[0]))));
  assert.deepEqual([grid.currentView, grid.count, grid.columns.length, grid.groupBy], ['Mine', 20, 3, ['city']]);
  // A view with a column that is gone.
  await act(async () => grid.setView({ sort: [{ id: 'old' }], filters: { old: { contains: 'x' } }, groupBy: ['old'], search: '', layout: {} }));
  assert.deepEqual([grid.sort, grid.filters, grid.groupBy, grid.count], [[], {}, [], 40]);
  await act(async () => grid.removeView('Mine'));
  assert.deepEqual(grid.views, []);
});

const labelled = (label) => [...document.querySelectorAll('press,field')].find((node) => node.props.accessibilityLabel === label || node.textContent === label);
test('the menus offer groups and views', async () => {
  await show({ toolbar: true, defaultViews: [] });
  await rest();
  await tap(labelled('Columns'));
  await act(async () => labelled('Name of the view').props.onChangeText('All'));
  await tap(labelled('Save'));
  assert.equal(grid.currentView, 'All');
  await tap(labelled('Menu of City') ?? [...document.querySelectorAll('press')].find((node) => /City/.test(node.props.accessibilityLabel ?? '') && node.props.accessibilityRole === 'button'));
  await tap(labelled('Group by this column'));
  assert.deepEqual(grid.groupBy, ['city']);
  await tap(labelled('Columns'));
  await tap(labelled('Close all'));
  assert.equal(grid.count, 0);
  await tap(labelled('Columns'));
  await tap(labelled('All'));
  assert.deepEqual(grid.groupBy, []);
  await tap(labelled('Columns'));
  await tap(labelled('Remove All'));
  assert.deepEqual(grid.views, []);
});

test('files have the rows of closed groups', async () => {
  const { toCsv } = require('../dist/cjs/csv.js');
  await show({ defaultGroupBy: ['city'], defaultExpanded: { groups: false } });
  const text = await toCsv(grid);
  assert.equal(String(text).trim().split(/\r?\n/).filter((line) => /^n\d/.test(line)).length, 40);
});

for (const [name, rtl] of [['', false], [' from right to left', true]]) {
  test(`editing in a group is where its cell is${name}`, async () => {
    native.I18nManager.isRTL = rtl;
    await show({ columns: editable, onChange: () => {}, defaultGroupBy: ['city'], rowHeight: (row) => (row.id === 2 ? 80 : 44) });
    await rest();
    await act(async () => grid.cells.select({ row: 1, column: 'name' }));
    await act(async () => grid.cells.edit());
    await rest();
    const box = near(document.querySelector('field'), 'style');
    let top = 0;
    for (let up = box; up && up !== find('g-rows'); up = up.parentElement) top += flat(up.props?.style).top || 0;
    assert.ok(Math.abs(top - (44 + 80)) <= 2, String(top));
  });
}

const heldTitles = () => [...document.querySelectorAll('[data-id=g-held]')].map((node) => node.children[1].textContent).reverse();

test('titles of groups stay at the top while their rows go by', async () => {
  await show({ defaultGroupBy: ['city', 'note'], defaultSort: [{ id: 'city' }], rows: rows.map((row) => ({ ...row, note: row.id % 8 < 4 ? 'a' : 'b' })) });
  await rest();
  assert.deepEqual(heldTitles(), [], 'they are in their own places');
  await scroll('g-rows', { y: 100 });
  assert.deepEqual(heldTitles(), ['Lima10', 'a5']);
  assert.ok(find('g-held').textContent.includes(String(2 + 10 + 18 + 26 + 34)), 'with their totals');
  // Each reaches a point up below the one before it, so that no row looks through where the phone rounds.
  const { height, paddingTop } = flat(find('g-held').props.style);
  assert.deepEqual([height, paddingTop], [45, 1]);
  // Lima has 13 lines: its title goes away with the last one.
  await scroll('g-rows', { y: 44 * 12 + 10 });
  assert.deepEqual(heldTitles(), ['Lima10']);
  await scroll('g-rows', { y: 44 * 13 + 10 });
  assert.deepEqual(heldTitles(), ['Oslo10', 'a5']);
  // Closing it leaves the title at the top.
  scrolled.length = 0;
  const held = [...document.querySelectorAll('[data-id=g-held]')].at(-1);
  const press = [...held.querySelectorAll('view')].find((node) => node.props.accessibilityRole === 'button');
  const at = (pageX, pageY) => ({ nativeEvent: { pageX, pageY } });
  await act(async () => { press.props.onResponderGrant(at(20, 60)); press.props.onResponderRelease(at(20, 120)); });
  assert.equal(grid.isGroupOpen(grid.groups.find(({ text }) => text === 'Oslo').id), true, 'a swipe is no press');
  await act(async () => { press.props.onResponderGrant(at(20, 60)); press.props.onResponderRelease(at(21, 61)); });
  assert.deepEqual(scrolled.at(-1), ['g-rows', { y: 44 * 13, animated: false }]);
  assert.equal(grid.count, 30);
});

test('in large text the total of the first column does not look out behind the title', async () => {
  const counted = [{ id: 'name', title: 'Name', pin: 'start', width: 200, total: (all) => `${all.length} people` }, ...columns.filter(({ id }) => id !== 'name')];
  const show = () => render(h(DataGrid, { testID: 'g', toolbar: false, selection: 'multiple', columns: counted, rows, defaultGroupBy: ['city'] }));
  phoneIs.fontScale = 2;
  await show();
  await rest();
  await scroll('g-rows', { y: 100 });
  phoneIs.fontScale = 1;
  assert.equal([...document.querySelectorAll('[data-id=g-held]')].length, 1);
  assert.equal(document.body.textContent.split('10 people').length - 1, 0);
  assert.ok(find('g-held').textContent.includes('10'), 'the number is in the title');
});

test('a row that is brought into view is not under the titles', async () => {
  const ref = React.createRef();
  await render(h(DataGrid, { ref, testID: 'g', toolbar: false, columns, rows, defaultGroupBy: ['city'] }));
  await rest();
  scrolled.length = 0;
  await act(async () => ref.current.scrollToRow(5, false));
  assert.deepEqual(scrolled.at(-1)[1].y, 44 * 6 - 44);
});

const farRows = Array.from({ length: 1000 }, (_, id) => ({ id: `k${id}`, name: `n${id}`, city: id < 400 ? 'Lima' : 'Oslo', note: id % 400 < 100 ? 'a' : 'b', sum: 1 }));
const farGroups = [
  { path: ['Lima'], count: 400, totals: { sum: 1234 } },
  { path: ['Lima', 'a'], count: 100 }, { path: ['Lima', 'b'], count: 300 },
  // The outer one may be left out.
  { path: ['Oslo', 'a'], count: 600, totals: { sum: 'many' } },
];

test('groups from a server: only rows that can be seen are asked for', async () => {
  const asked = new Set();
  let window;
  const getRow = (index) => { asked.add(index); return farRows[index]; };
  await show({ rows: undefined, getRow, defaultGroupBy: ['city', 'note'], rowGroups: farGroups, selection: 'multiple', onDraw: (now) => { window = now; }, defaultExpanded: { otherGroups: ['["Lima","a"]'] } });
  await rest();
  assert.deepEqual(titles(), ['Lima400', 'a100', 'b300']);
  assert.ok(cell('1,234'));
  assert.equal(grid.count, 900);
  assert.equal(topOf('n100'), 44 * 3);
  assert.equal(Math.min(...asked), 100, 'none of the closed group');
  assert.ok(asked.size < 80, `${asked.size}`);
  assert.deepEqual(window.load, [{ first: 100, end: 100 + window.rows.end }]);
  assert.deepEqual(grid.placeAt(300), { index: 400, parent: undefined });
  assert.equal(grid.groupText(grid.groups[4].id, 'sum'), 'many');
  assert.equal(grid.groups[3].count, 600);
  await act(async () => grid.toggleRow(0));
  assert.equal(grid.groupSelected('["Lima"]'), 'some');
  assert.equal(grid.groupSelected('["Oslo"]'), 'none');
  await act(async () => grid.toggleGroupRows('["Lima","b"]'));
  assert.equal(grid.selected.size, 300);
  assert.equal(grid.groupSelected('["Lima","b"]'), 'all');
  assert.equal(grid.can.group, false, 'nobody listens');
  const { givenGroups } = require('../dist/cjs/structure.js');
  assert.throws(() => givenGroups([{ path: ['a'], count: 1 }, { path: ['b'], count: 1 }, { path: ['a'], count: 1 }], ['x']), /two places/);
});

test('files need the rows of closed groups from a server too', async () => {
  const { toCsv } = require('../dist/cjs/csv.js');
  const props = { rows: undefined, defaultGroupBy: ['city', 'note'], rowGroups: farGroups, defaultExpanded: { groups: false } };
  await show({ ...props, getRow: (index) => farRows[index] });
  assert.equal(toCsv(grid).trim().split('\r\n').length, 1001);
  await show({ ...props, getRow: (index) => (index < 999 ? farRows[index] : undefined) });
  assert.throws(() => toCsv(grid), /not loaded/);
});

test('a tree from a server gets its rows when they are opened', async () => {
  let loaded = new Set();
  let window;
  const row = (id, below) => ({ id, name: id, city: '', sum: 1, note: '', below });
  const props = () => ({
    rows: undefined, rowCount: 1000, renderDetail: () => null, detailHeight: 90, detailButton: false, onDraw: (now) => { window = now; },
    getRow: (index) => row(`t${index}`, index % 2 ? 0 : 3),
    childCount: ({ below }) => below,
    getChild: ({ id }, index) => (loaded.has(id) ? row(`${id}.${index}`, id.length < 6 ? 2 : 0) : undefined),
  });
  let first = props();
  await show(first);
  await rest();
  assert.equal(grid.count, 1000);
  assert.deepEqual(grid.branchAt(0), { depth: 0, parent: true, open: false });
  assert.equal(grid.branchAt(1).parent, false);
  await act(async () => grid.toggleBranch(2));
  await rest();
  assert.equal(grid.count, 1003);
  assert.equal(grid.rowAt(3), undefined, 'on its way');
  const place = window.load.find(({ parent }) => parent);
  assert.deepEqual([place.parent.id, place.first, place.end], ['t2', 0, 3]);
  loaded = new Set(['t2', 't2.1']);
  first = props();
  await show(first);
  await rest();
  assert.equal(grid.rowAt(4).id, 't2.1');
  assert.equal(topOf('t2.1'), 44 * 4);
  await act(async () => grid.toggleBranch(4));
  await act(async () => grid.toggleDetail(5));
  await rest();
  assert.deepEqual([3, 4, 5, 6, 7, 8].map((index) => grid.rowAt(index).id), ['t2.0', 't2.1', 't2.1.0', 't2.1.1', 't2.2', 't3']);
  assert.equal(grid.branchAt(5).depth, 2);
  assert.equal(topOf('t2.1.1'), 44 * 6 + 90);
  await act(async () => grid.toggleBranch(2));
  await rest();
  assert.equal(grid.count, 1000);
  await act(async () => grid.toggleBranch(2));
  assert.equal(grid.count, 1005, 'what was open below it still is');
});

test('rows of a server that were open are open again', async () => {
  const props = {
    rows: undefined, rowCount: 1000, getRow: (index) => ({ id: `t${index}`, name: `t${index}` }), childCount: ({ id }) => (id.includes('.') ? 0 : 2), getChild: ({ id }, index) => ({ id: `${id}.${index}`, name: `${id}.${index}` }),
    renderDetail: () => null, detailHeight: 90, detailButton: false,
  };
  await show({ ...props, defaultExpanded: { otherRows: ['t3'], details: ['t1'] } });
  await rest();
  assert.equal(grid.count, 1002);
  assert.equal(topOf('t3.1'), 44 * 5 + 90);
  await render(null);
  await show({ ...props, defaultExpanded: { rows: true } });
  await rest();
  await rest();
  assert.ok(cell('t0.1') && cell('t1.1'), 'all of them, as they come into view');
});

test('a selected cell keeps its row when a group above it closes', async () => {
  await show({ rows: undefined, getRow: (index) => farRows[index], defaultGroupBy: ['city', 'note'], rowGroups: farGroups, cellSelection: true });
  await rest();
  await act(async () => grid.cells.select({ row: 105, column: 'name' }));
  await act(async () => grid.toggleGroup('["Lima","a"]'));
  assert.equal(grid.cells.active.row, 5);
});

test('at rest the grid is drawn again when it is not where it was drawn', async () => {
  await show({});
  await rest();
  let drawings = 0;
  Object.defineProperty(native.I18nManager, 'isRTL', { configurable: true, get: () => (drawings++, false), set() {} });
  // The news of the value comes later than the scroll event, as on a busy phone.
  phone.deaf = true;
  await scroll('g-rows', { y: 3 });
  assert.equal(drawings, 0, 'no new row is needed');
  await settle();
  assert.equal(drawings, 0, 'it would be drawn in the old place');
  phone.deaf = false;
  values.forEach((value) => value.tell());
  await settle();
  assert.ok(drawings > 0);
  drawings = 0;
  await settle();
  Object.defineProperty(native.I18nManager, 'isRTL', { configurable: true, writable: true, value: false });
  assert.equal(drawings, 0, 'only once');
});
