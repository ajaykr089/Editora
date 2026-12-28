// Rows on a server: selecting those that are not loaded, and files that load them.
const { React, act, assert, DataGrid, h, find, render, rest, scroll, useDataGrid } = require('./harness.cjs');
const { test } = require('node:test');
const { excelFile, readExcel } = require('../dist/cjs/excel.js');
const { csvFile } = require('../dist/cjs/csv.js');
const { openZip } = require('../dist/cjs/files/zip.js');
const { runNow } = require('../dist/cjs/files/work.js');
const { readSelection, turnGroup, turnRow, NOTHING_SELECTED } = require('../dist/cjs/serverSelection.js');
const { givenGroups } = require('../dist/cjs/structure.js');

const columns = [
  { id: 'name', title: 'Name', width: 120, pin: 'start' },
  { id: 'city', title: 'City', width: 100 },
  { id: 'sum', title: 'Sum', type: 'number', width: 100, total: 'sum' },
];
const all = Array.from({ length: 1000 }, (_, id) => ({ id: `k${id}`, name: `n${id}`, city: id < 400 ? 'Lima' : 'Oslo', note: id % 400 < 100 ? 'a' : 'b', sum: 1 }));
const groups = [{ path: ['Lima', 'a'], count: 100 }, { path: ['Lima', 'b'], count: 300 }, { path: ['Oslo', 'a'], count: 600 }];
let grid;
let told = [];
function Own(props) {
  grid = useDataGrid({ columns, rowCount: 1000, getRow: (index) => (index < 200 ? all[index] : undefined), selection: 'multiple', onServerSelectionChange: (next) => told.push(next), ...props });
  return h(DataGrid, { testID: 'g', grid, toolbar: false });
}
const show = async (props = {}) => { told = []; await render(h(Own, { key: Math.random(), ...props })); await rest(); };
const press = (run) => act(async () => run(grid));
const textOf = async (file, name) => runNow(openZip(file.data, 1e9).text(name));
const box = (label) => [...document.querySelectorAll('*')].find((node) => node.props?.accessibilityLabel === label)?.props.accessibilityState.checked;

test('all rows of a server, but for a few', async () => {
  await show();
  assert.equal(box('Select all rows'), false);
  await press((it) => it.selectAll(true));
  assert.deepEqual(told.at(-1), { all: true, groups: [], rows: [], except: [] });
  assert.equal(grid.selectedCount, 1000);
  assert.equal(grid.allSelected, true);
  assert.equal(box('Select all rows'), true);
  await press((it) => it.toggleRow(3));
  assert.deepEqual(told.at(-1), { all: true, groups: [], rows: [], except: ['k3'] });
  assert.equal(grid.selectedCount, 999);
  assert.equal(grid.isSelected(3), false);
  assert.equal(grid.isSelected(4), true);
  assert.equal(box('Select all rows'), 'mixed');
  await press((it) => it.toggleRow(3));
  assert.equal(grid.allSelected, true);
  await press((it) => it.selectAll(false));
  assert.deepEqual(told.at(-1), NOTHING_SELECTED);
  await press((it) => it.toggleRow(5));
  assert.deepEqual([told.at(-1).rows, grid.selectedCount], [['k5'], 1]);
});

test('without a listener for it, only rows can be selected', async () => {
  await show({ onServerSelectionChange: undefined });
  assert.equal(box('Select all rows'), undefined);
  assert.equal(grid.selectsServer, false);
  await press((it) => it.toggleRow(1));
  assert.deepEqual([...grid.selected], ['k1']);
});

test('groups of a server, also those with rows that are not loaded', async () => {
  await show({ rowCount: undefined, defaultGroupBy: ['city', 'note'], columns: [...columns, { id: 'note' }], rowGroups: groups });
  await press((it) => it.toggleGroupRows('["Lima"]'));
  assert.deepEqual(told.at(-1).groups, [{ path: ['Lima'], selected: true }]);
  assert.equal(grid.selectedCount, 400);
  assert.deepEqual(['["Lima"]', '["Lima","b"]', '["Oslo"]'].map((id) => grid.groupSelected(id)), ['all', 'all', 'none']);
  await press((it) => it.toggleRow(1));
  assert.deepEqual(told.at(-1).except, ['k1']);
  assert.deepEqual(['["Lima"]', '["Lima","a"]', '["Lima","b"]'].map((id) => grid.groupSelected(id)), ['some', 'some', 'all']);
  await press((it) => it.toggleGroupRows('["Lima","b"]'));
  assert.deepEqual(told.at(-1).groups, [{ path: ['Lima'], selected: true }, { path: ['Lima', 'b'], selected: false }]);
  assert.equal(grid.selectedCount, 99);
  // The whole group again: what was said about the parts of it is gone.
  await press((it) => it.toggleGroupRows('["Lima"]'));
  assert.deepEqual(told.at(-1), { all: false, groups: [{ path: ['Lima'], selected: true }], rows: [], except: [] });
  await press((it) => it.toggleGroupRows('["Lima"]'));
  assert.deepEqual(told.at(-1), NOTHING_SELECTED);
  await press((it) => it.selectAll(true));
  await press((it) => it.toggleGroupRows('["Oslo"]'));
  assert.deepEqual([told.at(-1).all, told.at(-1).groups, grid.selectedCount], [true, [{ path: ['Oslo'], selected: false }], 400]);
  await press((it) => it.toggleGroupRows('["Oslo"]'));
  assert.equal(grid.allSelected, true);
});

test('other filters end what was selected as a whole, and sorting does not', async () => {
  const props = { onFiltersChange: () => {}, onSortChange: () => {}, onSearchChange: () => {} };
  await show(props);
  await press((it) => it.toggleRow(2));
  await press((it) => it.setSearch('n'));
  assert.deepEqual(told.at(-1).rows, ['k2'], 'one that was seen stays');
  await press((it) => it.selectAll(true));
  await press((it) => it.setSort([{ id: 'name' }]));
  assert.equal(grid.allSelected, true);
  await press((it) => it.setFilter('city', { contains: 'Lima' }));
  assert.deepEqual(told.at(-1), NOTHING_SELECTED);
  assert.equal(grid.selectedCount, 0);
});

test('an app that holds the selection itself, and one row at most', async () => {
  const stored = { all: true, groups: [], rows: [], except: ['k0'] };
  await show({ serverSelection: stored });
  assert.equal(grid.isSelected(0), false);
  await press((it) => it.toggleRow(0));
  assert.deepEqual(told.at(-1).except, []);
  assert.equal(grid.isSelected(0), false, 'the app decides');
  await show({ selection: 'single' });
  await press((it) => it.toggleRow(4));
  await press((it) => it.toggleRow(5));
  assert.deepEqual(told.at(-1).rows, ['k5']);
});

test('the rules say the same as a plain list, whatever people press', () => {
  const { groups: nodes, total } = givenGroups([{ path: ['x', 'p'], count: 3 }, { path: ['x', 'q'], count: 2 }, { path: ['y', 'p'], count: 4 }], ['one', 'two']);
  let seed = 7;
  const dice = (sides) => { seed = (seed * 48271) % 2147483647; return seed % sides; };
  for (let round = 0; round < 300; round++) {
    let rules = NOTHING_SELECTED;
    const homes = new Map();
    const list = Array(total).fill(false);
    for (let step = 0; step < 12; step++) {
      const reading = readSelection(rules, nodes, total, homes);
      if (dice(3)) {
        const at = dice(total);
        homes.set(at, reading.homeAt(at));
        rules = turnRow(rules, at, !list[at], reading.around(at));
        list[at] = !list[at];
      } else {
        const node = nodes[dice(nodes.length)];
        const to = list.slice(node.from, node.end).some((is) => !is);
        rules = turnGroup(rules, JSON.parse(node.id), to, homes);
        list.fill(to, node.from, node.end);
      }
      const now = readSelection(rules, nodes, total, homes);
      assert.deepEqual(list.map((_, at) => now.has(at, at)), list);
      assert.equal(now.count, list.filter(Boolean).length);
      nodes.forEach(({ from, end }) => assert.equal(now.countIn(from, end), list.slice(from, end).filter(Boolean).length));
    }
  }
});

test('a file loads the rows it needs from the server', async () => {
  await show({ rowCount: undefined, defaultGroupBy: ['city', 'note'], columns: [...columns, { id: 'note' }], rowGroups: groups });
  const asked = [];
  const steps = [];
  const load = async ({ first, end }) => { asked.push([first, end]); return all.slice(first, end); };
  const file = await excelFile(grid, { load, loadSize: 400, onProgress: (done) => steps.push(done) });
  assert.deepEqual(asked, [[0, 400], [400, 800], [800, 1000]]);
  assert.equal((await readExcel(file.data)).rows.length, 1006, 'with the titles of the columns and of five groups');
  assert.ok(steps.every((step, at) => !at || step >= steps[at - 1]) && steps.at(-1) === 1, steps.join());
  await press((it) => it.toggleGroupRows('["Lima","b"]'));
  const csv = await csvFile(grid, { load, rows: 'selected', header: false });
  const lines = new TextDecoder().decode(csv.data).trim().split('\r\n');
  assert.deepEqual([lines.length, lines[0].startsWith('n100,')], [300, true]);
  await assert.rejects(excelFile(grid), /not loaded/);
  await assert.rejects(excelFile(grid, { load: async () => all.slice(0, 5) }), (error) => error.code === 'not-loaded');
  await assert.rejects(excelFile(grid, { load: async () => { throw new Error('offline'); } }), /offline/);
  const stop = new AbortController();
  await assert.rejects(excelFile(grid, { signal: stop.signal, load: async (window) => { stop.abort(); return load(window); } }), (error) => error.code === 'cancelled');
});

test('a total the app gave is for all rows, not for the selected ones', async () => {
  await show({ rowCount: undefined, defaultGroupBy: ['city', 'note'], columns: [...columns, { id: 'note' }], rowGroups: groups.map((group, at) => ({ ...group, totals: { note: `part ${at}` } })), totals: { note: 'everything' } });
  const load = async ({ first, end }) => all.slice(first, end);
  const strings = async () => textOf(await excelFile(grid, { load, rows: 'selected' }), 'xl/sharedStrings.xml');
  await press((it) => it.selectAll(true));
  assert.match(await strings(), /part 0.*everything/);
  await press((it) => it.toggleRow(0));
  assert.doesNotMatch(await strings(), /part|everything/);
});

test('a file loads a tree from the server, each folder once', async () => {
  const row = (id, below) => ({ id, name: id, city: '', sum: 1, below });
  await show({ rowCount: 3, getRow: () => undefined, childCount: ({ below }) => below, getChild: () => undefined });
  const asked = [];
  const load = async ({ first, end, parent }) => {
    asked.push(`${parent?.id ?? ''}:${first}-${end}`);
    return Array.from({ length: end - first }, (_, at) => (parent ? row(`${parent.id}.${first + at}`, parent.id === 't1' && first + at === 1 ? 2 : 0) : row(`t${first + at}`, first + at === 1 ? 3 : 0)));
  };
  const lines = new TextDecoder().decode((await csvFile(grid, { load, loadSize: 2 })).data).trim().split('\r\n').slice(1).map((line) => line.split(',')[0]);
  assert.deepEqual(lines, ['t0', 't1', 't1.0', 't1.1', 't1.1.0', 't1.1.1', 't1.2', 't2']);
  assert.deepEqual(asked, [':0-2', 't1:0-2', 't1.1:0-2', 't1:2-3', ':2-3']);
});

const orders = [
  { name: 'Ana', city: 'Lima', sum: 5, items: [{ name: 'Pen', price: 1.5, on: '2026-03-01' }, { name: '=1+1', price: 2 }] },
  { name: 'Ben', city: 'Oslo', sum: 7, items: [] },
  { name: 'Eva', city: 'Oslo', sum: 9, items: [{ name: 'Ink', price: 4, on: '2026-03-02' }] },
];
const itemColumns = [{ id: 'name', title: 'Item' }, { id: 'price', title: 'Price', type: 'number', format: { minimumFractionDigits: 2 }, total: 'sum' }, { id: 'on', title: 'Day', type: 'date' }];

test('details are a sheet of their own in Excel, and leave the totals alone', async () => {
  const source = { columns, rows: orders, locale: 'en-US' };
  const details = { rows: ({ items }) => items, columns: itemColumns, by: ['name', 'city'], sheet: 'Items' };
  const file = await excelFile(source, { name: 'Orders', details });
  const items = await readExcel(file.data, { sheet: 'Items' });
  assert.deepEqual(items.rows[0], ['Name', 'City', 'Item', 'Price', 'Day']);
  assert.deepEqual(items.rows.slice(1).map((line) => line.slice(0, 4)), [['Ana', 'Lima', 'Pen', 1.5], ['Ana', 'Lima', '=1+1', 2], ['Eva', 'Oslo', 'Ink', 4]]);
  assert.equal((await readExcel(file.data)).rows.length, 4, 'the first sheet has the rows only');
  assert.match(await textOf(file, 'xl/worksheets/sheet1.xml'), /SUBTOTAL\(109,C2:C4\)<\/f><v>21</);
  assert.match(await textOf(file, 'xl/worksheets/sheet2.xml'), /SUBTOTAL\(109,D2:D4\)<\/f><v>7.5</);
  const book = await textOf(file, 'xl/workbook.xml');
  assert.match(book, /name="Orders" sheetId="1".*name="Items" sheetId="2"/);
  assert.match(book, /localSheetId="1" hidden="1">'Items'!\$A\$1:\$E\$4</);
  assert.match(await textOf(await excelFile(source, { sheet: 'details', details: { ...details, sheet: undefined } }), 'xl/workbook.xml'), /name="details".*name="Details 2"/);
  assert.match(await textOf(await excelFile(source, { details: { ...details, rows: () => null } }), 'xl/worksheets/sheet2.xml'), /<row r="1">.*<\/row><\/sheetData>/);
  await assert.rejects(excelFile(source, { details: { ...details, by: ['nobody'] } }), /nobody/);
});

test('details can come from a server, and are the lines of a CSV file', async () => {
  let open = 0;
  let most = 0;
  const rows = async ({ items }) => { most = Math.max(most, ++open); await null; open--; return items; };
  const many = Array.from({ length: 40 }, (_, at) => ({ ...orders[0], name: `p${at}` }));
  const file = await csvFile({ columns, rows: many }, { details: { rows, columns: itemColumns } });
  const lines = new TextDecoder().decode(file.data).slice(0).replace('\ufeff', '').trim().split('\r\n');
  assert.equal(lines[0], 'Name,Item,Price,Day');
  assert.deepEqual([lines.length, lines[1], lines[80]], [81, 'p0,Pen,1.5,2026-03-01', "p39,'=1+1,2,"]);
  assert.ok(most <= 8, `${most} at once`);
});
