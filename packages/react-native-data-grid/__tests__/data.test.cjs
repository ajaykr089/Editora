const assert = require('node:assert/strict');
const { join } = require('node:path');
const { test } = require('node:test');
const { arrange, isActive, showOf, timeOf, totalOf } = require(join(__dirname, '../dist/cjs/data.js'));

const words = { yes: 'Yes', no: 'No' };
const show = (column, value) => showOf({ id: 'v', ...column }, 'en-US', words)({ v: value });
const by = (rows, sort, column = {}, more) => arrange(rows.map((v) => ({ v })), { columns: [{ id: 'v', ...column }], sort, locale: 'en-US', ...more }).map((place) => rows[place]);

test('shows values by type', () => {
  assert.equal(show({ type: 'number', format: { currency: 'EUR' } }, 1234.5), '€1,234.50');
  assert.equal(show({ type: 'number' }, '1200'), '1,200');
  assert.equal(show({ type: 'number' }, 'n/a'), 'n/a');
  assert.equal(show({ type: 'number' }, 0), '0');
  assert.equal(show({ type: 'date' }, '2026-03-01'), 'Mar 1, 2026');
  assert.equal(show({ type: 'boolean' }, false), 'No');
  assert.equal(show({ type: 'boolean' }, null), '');
  assert.equal(show({ type: 'select', options: [{ value: 1, label: 'Open' }] }, 1), 'Open');
  assert.equal(show({ format: (value) => `<${value}>` }, 'a'), '<a>');
  for (const type of ['text', 'number', 'date', 'boolean', 'select']) for (const value of [null, undefined, '', NaN]) assert.equal(show({ type }, value), '');
});

test('a day is that day where the phone is, and impossible days are none', () => {
  assert.equal(new Date(timeOf('2026-03-01')).getDate(), 1);
  assert.equal(timeOf('2026-02-30'), null);
  assert.equal(timeOf(new Date('x')), null);
});

test('sorts by type, empty values last in both directions', () => {
  assert.deepEqual(by([10, null, 9, NaN, 100], [{ id: 'v' }], { type: 'number' }), [9, 10, 100, null, NaN]);
  assert.deepEqual(by([10, null, 9], [{ id: 'v', descending: true }], { type: 'number' }), [10, 9, null]);
  assert.deepEqual(by(['Room 10', 'room 9', 'Éva', 'Zoe', 'Eve'], [{ id: 'v' }]), ['Éva', 'Eve', 'room 9', 'Room 10', 'Zoe']);
  assert.deepEqual(by(['Paid', 'Open', 'Late'], [{ id: 'v' }], { type: 'select', options: ['Open', 'Late', 'Paid'] }), ['Open', 'Late', 'Paid']);
  assert.deepEqual(by(['b', 'a', 'c'], [{ id: 'v' }], { compare: (a, b) => (a < b ? 1 : -1) }), ['c', 'b', 'a']);
});

test('sorts by several columns and keeps the order of equal rows', () => {
  const rows = [{ a: 1, b: 2, n: 0 }, { a: 1, b: 1, n: 1 }, { a: 0, b: 9, n: 2 }, { a: 1, b: 2, n: 3 }];
  const columns = [{ id: 'a', type: 'number' }, { id: 'b', type: 'number' }];
  assert.deepEqual(arrange(rows, { columns, sort: [{ id: 'a', descending: true }, { id: 'b' }] }), [1, 0, 3, 2]);
  assert.deepEqual(arrange(rows, { columns, sort: [{ id: 'gone' }] }), [0, 1, 2, 3]);
});

test('filters by type', () => {
  const filter = (rows, column, v) => by(rows, [], column, { filters: { v } });
  assert.deepEqual(filter(['José', 'Ana', null], {}, { contains: ' jose ' }), ['José']);
  assert.deepEqual(filter([1, 5, 9, null], { type: 'number' }, { min: 2, max: 9 }), [5, 9]);
  assert.deepEqual(filter([-1, 5, null], { type: 'number' }, { max: 0 }), [-1]);
  assert.deepEqual(filter(['2026-01-01', '2026-01-31T18:00:00', '2026-02-01'], { type: 'date' }, { min: '2026-01-01', max: '2026-01-31' }), ['2026-01-01', '2026-01-31T18:00:00']);
  assert.deepEqual(filter(['Open', 'Paid', null], { type: 'select' }, { is: ['Paid'] }), ['Paid']);
  assert.deepEqual(filter([true, false, null], { type: 'boolean' }, { is: [false] }), [false]);
  assert.ok(!isActive({ contains: ' ' }) && !isActive({ is: [] }) && !isActive({ min: '' }) && !isActive(undefined) && isActive({ min: 0 }));
});

test('searches every word in any column, and sees new rows', () => {
  const columns = [{ id: 'name' }, { id: 'status', type: 'select', options: [{ value: 1, label: 'Offen' }] }, { id: 'secret', searchable: false }];
  const rows = [{ name: 'Zoë Smith', status: 1, secret: 'x1' }, { name: 'Ben Smith', status: 2 }];
  const search = (text) => arrange(rows, { columns, search: text });
  assert.deepEqual(search('smith zoe'), [0]);
  assert.deepEqual(search('offen'), [0]);
  assert.deepEqual(search('x1'), []);
  assert.deepEqual(search('  '), [0, 1]);
  rows[1] = { name: 'Zoe Two' };
  assert.deepEqual(search('zoe'), [0, 1]);
});

test('adds up', () => {
  const total = (values, column) => totalOf({ id: 'v', type: 'number', ...column }, values.map((v) => ({ v })), 'en-US');
  assert.equal(total(Array(10).fill(0.1), { total: 'sum', format: { maximumFractionDigits: 20 } }), '1');
  assert.equal(total([1, 2, null, '3'], { total: 'sum', format: { currency: 'USD' } }), '$6.00');
  assert.equal(total([1, 2, 2], { total: 'average' }), '1.67');
  assert.equal(total([3, 1, 2], { total: 'max' }), '3');
  assert.equal(total(['2026-01-05', '2026-01-02'], { type: 'date', total: 'min' }), 'Jan 2, 2026');
  assert.equal(total(['a', '', null], { type: 'text', total: 'count' }), '1');
  assert.equal(total([], { total: 'sum' }), '');
  assert.equal(total([1, 2], { total: (rows) => rows.length * 1000 }), '2,000');
});

test('sorts, filters and searches 10,000 rows of 50 columns quickly', () => {
  const columns = Array.from({ length: 50 }, (_, index) => ({ id: `c${index}`, type: index % 3 ? 'text' : 'number' }));
  const rows = Array.from({ length: 10000 }, (_, row) => Object.fromEntries(columns.map(({ id, type }, index) => [id, type === 'number' ? (row * 7919 + index) % 1000 : `Name ${(row * 31 + index) % 977}`])));
  arrange(rows, { columns, search: 'name' });
  const began = performance.now();
  arrange(rows, { columns, search: 'name 12', sort: [{ id: 'c1' }, { id: 'c3' }], filters: { c0: { min: 100 } } });
  assert.ok(performance.now() - began < 1500, 'the second search does not read every value again');
});
