// Values as people type and paste them.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readAmount, readDay, dayLike, readCell, fromTable, toTable, plainText } = require('../dist/cjs/values.js');
const { LABELS } = require('../dist/cjs/labels.js');
const from = (locale, sample) => ({ locale, labels: LABELS, sample: () => sample });

test('numbers are read as people and spreadsheets write them', () => {
  for (const [text, decimal, value] of [
    ['1,200.50', '.', 1200.5], ['1.200,50', ',', 1200.5], ['1.234', ',', 1234], ['1.234', '.', 1.234], ['1,234', '.', 1234], ['1,234', ',', 1.234], ['0,125', '.', 0.125],
    ['€ 12.5', '.', 12.5], ['12,50 €', ',', 12.5], ['-$3', '.', -3], ['EUR 7', '.', 7], ['(12)', '.', -12], ['15%', '.', 0.15], ['\u22125', '.', -5], ['1\u202f200', ',', 1200],
    ['\u0661\u0662\u066b\u0665', '.', 12.5], ['1e3', '.', 1000], ['12 apples', '.', null], ['abc', '.', null], ['--4', '.', null], ['€', '.', null], ['1.2.3', '.', null], ['', '.', undefined],
  ]) assert.equal(readAmount(text, decimal), value, `${text} with ${decimal}`);
});

test('dates are read in the order of the language, and only real ones', () => {
  for (const [text, locale, day] of [
    ['2026-02-03', 'en-US', '2026-02-03'], ['2/3/2026', 'en-US', '2026-02-03'], ['2/3/2026', 'en-GB', '2026-03-02'], ['3.2.26', 'de-DE', '2026-02-03'], ['3.2.2026', 'sv-SE', '2026-02-03'],
    ['2026/2/3 14:30', 'en-US', '2026-02-03'], ['3 Feb 2026', 'en-US', '2026-02-03'], ['2026-02-30', 'en-US', null], ['5', 'en-US', null], ['soon', 'en-US', null], [' ', 'en-US', undefined],
  ]) assert.equal(readDay(text, locale), day, `${text} in ${locale}`);
});

test('a new date is kept the way the app keeps its dates', () => {
  const old = new Date(2026, 0, 5, 9, 30);
  assert.deepEqual(dayLike('2026-02-03', old, true), new Date(2026, 1, 3, 9, 30));
  assert.equal(dayLike('2026-02-03', old.getTime(), false), new Date(2026, 1, 3).getTime());
  assert.equal(dayLike('2026-02-03', '2026-01-05', true), '2026-02-03');
  assert.equal(dayLike('2026-02-03', '2026-01-05T09:30:00', true), '2026-02-03T09:30:00');
  assert.equal(dayLike('2026-02-03', old.toISOString(), true), new Date(2026, 1, 3, 9, 30).toISOString());
  assert.equal(dayLike('2026-02-03', null, false), '2026-02-03');
});

test('each type reads its own texts', () => {
  const read = (column, text, row = {}) => readCell({ id: 'a', ...column }, row, text, from('en-US'));
  assert.deepEqual(read({ type: 'boolean' }, 'TRUE'), { value: true });
  assert.deepEqual(read({ type: 'boolean' }, 'no'), { value: false });
  assert.deepEqual(read({ type: 'boolean' }, 'maybe'), { error: LABELS.invalid });
  const options = [{ value: 1, label: 'Small' }, { value: 2, label: 'Large' }];
  assert.deepEqual(read({ type: 'select', options }, 'large'), { value: 2 });
  assert.deepEqual(read({ type: 'select', options }, '1'), { value: 1 });
  assert.deepEqual(read({ type: 'select', options }, 'Huge'), { error: LABELS.invalidChoice });
  assert.deepEqual(read({ type: 'number' }, ''), { value: null });
  assert.deepEqual(read({}, '', { a: 'old' }), { value: '' });
  assert.deepEqual(read({}, '', {}), { value: null });
  assert.deepEqual(read({ parse: (text) => (text === 'x' ? 10 : undefined) }, 'x'), { value: 10 });
  assert.deepEqual(read({ parse: () => undefined }, 'x'), { error: LABELS.invalid });
});

test('tables of text go out and come back the same', () => {
  const cells = [['plain', 'two\nlines'], ['a\ttab', 'say "hi"'], ['"quoted"', ''], ['', '']];
  assert.deepEqual(fromTable(toTable(cells)), cells);
  assert.deepEqual(fromTable('a\tb\r\nc\r\n'), [['a', 'b'], ['c', '']]);
  assert.deepEqual(fromTable('"open\tx'), [['"open', 'x']]);
  assert.deepEqual(fromTable('one'), [['one']]);
  assert.deepEqual(fromTable('a\n\nb'), [['a'], [''], ['b']]);
});

test('a large table is read in time', () => {
  const text = Array.from({ length: 20000 }, (_, row) => Array.from({ length: 10 }, (_, column) => (column === 3 ? `"${row}"` : `${row}`)).join('\t')).join('\n');
  const start = Date.now();
  assert.equal(fromTable(text).length, 20000);
  assert.ok(Date.now() - start < 1500, `${Date.now() - start} ms`);
});

test('what is copied is a text other programs read', () => {
  assert.equal(plainText({ id: 'a', type: 'number', format: { currency: 'EUR' } }, { a: 1234.5 }, 'de-DE'), '1234,5');
  assert.equal(plainText({ id: 'a', type: 'number' }, { a: 0.1 + 0.2 }, 'en-US'), '0.30000000000000004');
  assert.equal(plainText({ id: 'a', type: 'date' }, { a: new Date(2026, 1, 3, 23) }), '2026-02-03');
  assert.equal(plainText({ id: 'a', type: 'boolean' }, { a: false }), 'FALSE');
  assert.equal(plainText({ id: 'a', type: 'select', options: [{ value: 1, label: 'Small' }] }, { a: 1 }), 'Small');
  assert.equal(plainText({ id: 'a' }, {}), '');
});
