// The parts without a screen: axes, numbers, data and paths.
const assert = require('node:assert/strict');
const Module = require('node:module');
const { join } = require('node:path');
const { test } = require('node:test');
const native = { I18nManager: { isRTL: false } };
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'react-native' ? native : load.call(this, request, ...rest);
};
const at = (name) => require(join(__dirname, '..', 'dist/cjs', name));
const { valueDomain, pairDomains, innerTicks, createFormat } = at('scale');
const { createModel, stackValues, createSlices, dateAxis } = at('data');
const { linePath, areaPath, barPath, slicePath, thinOut } = at('shapes');
const names = createFormat({ locale: 'en-US' });
const model = (series, type = 'line') => createModel(series, type, names);

test('axes have round steps around the data', () => {
  assert.deepEqual(valueDomain(13, 47, { zero: false, count: 4 }).ticks, [10, 20, 30, 40, 50]);
  assert.deepEqual(valueDomain(13, 47, { zero: true, count: 4 }).ticks, [0, 20, 40, 60]);
  assert.deepEqual(valueDomain(0.12, 0.31, { zero: false, count: 4 }).ticks, [0.1, 0.15, 0.2, 0.25, 0.3, 0.35]);
  assert.deepEqual(valueDomain(-30, 45, { zero: true, count: 4 }).ticks, [-40, -20, 0, 20, 40, 60]);
  assert.deepEqual(valueDomain(-9, -2, { zero: true, count: 4 }).ticks, [-10, -7.5, -5, -2.5, 0]);
});

test('axes of one value, of nothing and of zeros have room', () => {
  for (const [low, high, zero] of [[12, 12, false], [0, 0, true], [0, 0, false], [-5, -5, false], [Infinity, -Infinity, true], [1e-9, 1e-9, false], [3e15, 3e15, true]]) {
    const { min, max, ticks } = valueDomain(low, high, { zero, count: 4 });
    assert.ok(max > min && ticks.length > 1 && ticks.every(Number.isFinite), `${low} to ${high}`);
    if (Number.isFinite(low)) assert.ok(min <= low && max >= high, `${low} is in ${min} to ${max}`);
  }
  assert.ok(valueDomain(12, 12, { zero: false, count: 4 }).min >= 0);
});

test('fixed ends are kept', () => {
  assert.deepEqual(valueDomain(3, 8, { zero: false, count: 4, fixed: { min: 0, max: 10 } }), { min: 0, max: 10, ticks: [0, 2.5, 5, 7.5, 10] });
  assert.equal(valueDomain(3, 8, { zero: false, count: 4, fixed: { min: 1 } }).min, 1);
  assert.equal(valueDomain(3, 8, { zero: true, count: 4, fixed: { max: 7 } }).max, 7);
  const upside = valueDomain(3, 8, { zero: false, count: 4, fixed: { min: 20 } });
  assert.ok(upside.min === 20 && upside.max > 20);
  assert.deepEqual(innerTicks(3, 22, 4), [5, 10, 15, 20]);
});

test('numbers are written as people write them', () => {
  const dollars = createFormat({ locale: 'en-US', prefix: '$' });
  assert.equal(dollars.value(-1990), '-$1,990');
  assert.equal(dollars.value(0.0312), '$0.0312');
  assert.equal(names.value(4.5683e-7), '0.000000457');
  assert.deepEqual(names.ticks([0, 2e-7, 4e-7]), ['0', '0.0000002', '0.0000004']);
  assert.equal(names.value(12.345), '12.35');
  assert.equal(createFormat({ locale: 'en-IN' }).value(402829), '4,02,829');
  assert.deepEqual(dollars.ticks([0, 20000, 40000]), ['$0', '$20K', '$40K']);
  assert.deepEqual(names.ticks([0, 2500, 5000]), ['0', '2,500', '5,000']);
  assert.deepEqual(names.ticks([0, 0.25, 0.5]), ['0', '0.25', '0.5']);
  // A narrow range of large numbers must not become the same text twice.
  const close = names.ticks([100000, 100010, 100020]);
  assert.equal(new Set(close).size, 3);
  assert.equal(createFormat({ locale: 'not a locale' }).value(5), '5');
});

test('from right to left a number stays in one piece', () => {
  native.I18nManager.isRTL = true;
  assert.equal(names.value(-5), '\u2068-5\u2069');
  assert.equal(names.percent(0.5), '\u206850%\u2069');
  native.I18nManager.isRTL = false;
});

test('points of several series meet at their labels, in their order', () => {
  const { slots, series } = model([{ name: 'a', data: [{ label: 'Jan', value: 1 }, { label: 'Mar', value: 3 }] }, { name: 'b', data: [{ label: 'Jan', value: 4 }, { label: 'Feb', value: 5 }, { label: 'Mar', value: 6 }] }]);
  assert.deepEqual(slots.map(({ label }) => label), ['Jan', 'Feb', 'Mar']);
  assert.deepEqual(series.map(({ values }) => values), [[1, null, 3], [4, 5, 6]]);
  const first = model([{ name: 'a', data: [{ label: 'Feb', value: 1 }] }, { name: 'b', data: [{ label: 'Jan', value: 4 }, { label: 'Feb', value: 5 }] }]);
  assert.deepEqual(first.slots.map(({ label }) => label), ['Jan', 'Feb']);
});

test('a label twice in a series is two points', () => {
  const week = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, value) => ({ label, value }));
  const { slots, series } = model([{ name: 'a', data: week }, { name: 'b', data: week }]);
  assert.equal(slots.length, 7);
  assert.deepEqual(series[1].values, [0, 1, 2, 3, 4, 5, 6]);
});

test('plain numbers, nothing and wrong numbers', () => {
  const { slots, series, isScaled } = model([{ name: 'a', data: [1, null, NaN, Infinity, 5] }]);
  assert.deepEqual(series[0].values, [1, null, null, null, 5]);
  assert.deepEqual(slots.map(({ label }) => label), ['1', '2', '3', '4', '5']);
  assert.equal(isScaled, false);
  assert.deepEqual(model([]).slots, []);
});

test('places are sorted, and dates named by how far they reach', () => {
  const day = (year, month, date, hour = 0) => ({ x: new Date(year, month, date, hour), value: 1 });
  const sorted = model([{ name: 'a', data: [{ x: 5, value: 2 }, { x: 1, value: 1 }] }]);
  assert.deepEqual(sorted.series[0].values, [1, 2]);
  assert.ok(sorted.isScaled);
  const week = model([{ name: 'a', data: [day(2026, 0, 1), day(2026, 0, 8)] }]).slots;
  assert.deepEqual([week[0].label, dateAxis(week)], ['Jan 1', 'day']);
  const years = model([{ name: 'a', data: [day(2025, 0, 1), day(2026, 6, 8)] }]).slots;
  assert.deepEqual([years[0].label, dateAxis(years), dateAxis(years, 0.1)], ['Jan 1, 2025', 'month', 'day']);
  const hours = model([{ name: 'a', data: [day(2026, 0, 1, 9), day(2026, 0, 1, 15)] }]).slots;
  assert.match(hours[0].label, /^Jan 1, 9:00\sAM$/);
  assert.equal(dateAxis(hours), 'time');
});

test('stacks go up and down from zero', () => {
  const [a, b, c] = stackValues([{ values: [3, null] }, { values: [-2, 1] }, { values: [4, 0] }], 2);
  assert.deepEqual([a[0], b[0], c[0]].map(({ low, high, isEnd }) => [low, high, isEnd]), [[0, 3, false], [0, -2, true], [3, 7, true]]);
  assert.equal(a[1], null);
  assert.deepEqual([b[1].isEnd, c[1].isEnd], [true, false]);
});

test('slices: nothing below zero, and the small ones together', () => {
  const slices = (values, most = 8) => createSlices(model([{ name: 'a', data: values.map((value, index) => ({ label: `p${index}`, value })) }]), most, 'Other');
  assert.deepEqual(slices([3, -5, 1]).slices.map(({ share }) => share), [0.75, 0, 0.25]);
  const many = slices([1, 9, 2, 8, 3], 3);
  assert.deepEqual(many.slices.map(({ label, value }) => [label, value]), [['p1', 9], ['p3', 8], ['Other', 6]]);
  assert.deepEqual(slices([0, 0]), { total: 0, slices: slices([0, 0]).slices.map((slice) => ({ ...slice, share: 0 })) });
});

test('paths', () => {
  assert.equal(linePath([[0, 1], [10, 5]], 'linear'), 'M0 1L10 5');
  assert.equal(linePath([[0, 1], [10, 5]], 'step'), 'M0 1H10V5');
  assert.equal(areaPath([[0, 1], [10, 5]], [[0, 9], [10, 9]], 'step'), 'M0 1H10V5L10 9V9H0Z');
  assert.equal(barPath(0, 0, 10, 20, null), 'M0 0H10V20H0V0Z');
  assert.match(barPath(0, 0, 10, 20, 'top'), /^M4 0H6a4 4/);
  // The round corners of a tiny bar are not larger than it.
  assert.match(barPath(0, 0, 10, 2, 'top'), /^M2 0H8a2 2/);
  assert.equal(slicePath(50, 0, 40, 0, 0), '');
  assert.equal(slicePath(50, 0, 40, 0, Math.PI * 2).match(/A/g).length, 2);
  assert.equal(slicePath(50, 20, 40, 0, Math.PI * 2).match(/A/g).length, 4);
});

test('a smooth line stays between its points', () => {
  const path = linePath([[0, 100], [10, 0], [20, 0], [30, 80]], 'smooth');
  const ys = path.match(/-?[\d.]+ -?[\d.]+/g).map((pair) => Number(pair.split(' ')[1]));
  assert.ok(Math.min(...ys) >= 0 && Math.max(...ys) <= 100, path);
});

test('many points are thinned out, but no peak is lost', () => {
  const points = Array.from({ length: 50000 }, (_unused, index) => [index / 200, index === 31234 ? 999 : Math.sin(index)]);
  const thin = thinOut(points, 250);
  assert.ok(thin.length <= 1004, String(thin.length));
  assert.ok(thin.some(([, y]) => y === 999));
  assert.deepEqual([thin[0], thin[thin.length - 1]], [points[0], points[points.length - 1]]);
});

test('two axes share one grid, whatever is on them', () => {
  let state = Number(process.env.SEED ?? 5);
  const random = () => ((state = (state * 1103515245 + 12345) % 2147483648) / 2147483648);
  const one = (list) => list[Math.floor(random() * list.length)];
  for (let turn = 0; turn < 20_000; turn += 1) {
    const reach = () => {
      const size = 10 ** one([-6, -2, 0, 3, 9, 14]);
      const [a, b] = [(random() - one([0, 0.5, 1])) * size, (random() - one([0, 0.5, 1])) * size];
      const none = random() < 0.05;
      const flat = random() < 0.1;
      const fixed = random() < 0.2 ? one([{ min: a }, { max: b }, { min: 0, max: size }, { min: b, max: a }]) : {};
      return { low: none ? Infinity : Math.min(a, b), high: none ? -Infinity : flat ? Math.min(a, b) : Math.max(a, b), zero: random() < 0.5, count: 4, fixed };
    };
    const given = [reach(), reach()];
    const found = pairDomains(...given);
    const why = JSON.stringify({ given, found });
    assert.equal(found[0].ticks.length, found[1].ticks.length, why);
    assert.ok(found[0].ticks.length > 1 && found[0].ticks.length < 14, why);
    found.forEach(({ min, max, ticks }, which) => {
      const { low, high, fixed } = given[which];
      const step = (max - min) / (ticks.length - 1);
      assert.ok(max > min, why);
      ticks.forEach((tick, index) => assert.ok(Math.abs(tick - min - step * index) <= step * 1e-3, why));
      if (fixed.min == null && fixed.max == null && low <= high) assert.ok(min <= low + step * 1e-6 && max >= high - step * 1e-6, why);
    });
    if (given.every(({ fixed }) => fixed.min == null && fixed.max == null) && found.every(({ min, max }) => min < 0 && max > 0)) assert.equal(found[0].ticks.indexOf(0), found[1].ticks.indexOf(0), why);
  }
});
