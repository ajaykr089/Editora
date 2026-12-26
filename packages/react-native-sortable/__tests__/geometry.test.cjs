const assert = require('node:assert/strict');
const { join } = require('node:path');
const { test } = require('node:test');
const { edge, moved, nearest, place } = require(join(__dirname, '../dist/cjs/geometry.js'));
const tall = (...heights) => heights.map((height) => ({ width: 100, height }));
const list = { horizontal: false, columns: 1, gap: 10, cell: 0 };

test('places in lists, sideways and in grids', () => {
  assert.deepEqual(place(tall(50, 80, 20), list).map(({ y }) => y), [0, 60, 150]);
  assert.deepEqual(place(tall(50, 80, 20), { ...list, horizontal: true }).map(({ x }) => x), [0, 110, 220]);
  assert.deepEqual(place(tall(50, 80, 20, 30, 40), { ...list, columns: 2, cell: 100 }), [{ x: 0, y: 0 }, { x: 110, y: 0 }, { x: 0, y: 90 }, { x: 110, y: 90 }, { x: 0, y: 130 }]);
});

test('what is held goes where it is the nearest, however tall the others are', () => {
  const others = tall(50, 200, 50);
  const at = (y) => nearest(others, { width: 100, height: 50 }, { x: 0, y }, list);
  assert.deepEqual([-500, 0, 29, 31, 164, 166, 299, 301, 9999].map(at), [0, 0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(nearest([], { width: 1, height: 1 }, { x: 5, y: 5 }, list), 0);
  const grid = { ...list, columns: 3, cell: 100 };
  const cells = tall(100, 100, 100, 100, 100);
  assert.deepEqual([[0, 0], [120, 5], [230, 90], [5, 100], [500, 500]].map(([x, y]) => nearest(cells, { width: 100, height: 100 }, { x, y }, grid)), [0, 1, 5, 3, 5]);
});

test('scrolls faster the nearer the edge, and not in the middle', () => {
  assert.equal(edge(300, 0, 600), 0);
  assert.equal(edge(0, 0, 600), -1);
  assert.equal(edge(-50, 0, 600), -1);
  assert.equal(edge(555, 0, 600), 0.5);
  assert.equal(edge(700, 0, 600), 1);
  assert.deepEqual(moved(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
});
