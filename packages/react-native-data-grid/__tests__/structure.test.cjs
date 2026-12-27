// Lines of groups, trees and details, rows of different heights, and colors by value.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { groupOrder, treeOrder, withParents, detailLines, linesOf, plainLines } = require('../dist/cjs/structure.js');
const { Heights, evenTrack, blockTrack, spanOf, nextGoal, stepTo, mostIn, covers } = require('../dist/cjs/geometry.js');
const { paintersOf, rangesOf } = require('../dist/cjs/rules.js');

const all = () => true;
const none = () => false;
const read = (lines) => Array.from({ length: lines.count }, (_, line) => `${lines.kindAt(line)[0]}${lines.refAt(line)}`).join(' ');

test('rows with the same text are together, also when others are between them', () => {
  const texts = ['b', 'a', 'b', 'a', 'c'];
  const inner = ['x', 'x', 'y', 'x', 'x'];
  const { order, groups } = groupOrder([0, 1, 2, 3, 4], [{ id: 'one', textAt: (at) => texts[at] }, { id: 'two', textAt: (at) => inner[at] }]);
  assert.deepEqual(order, [0, 2, 1, 3, 4]);
  assert.deepEqual(groups.map(({ text, depth, from, end }) => [text, depth, from, end]), [['b', 0, 0, 2], ['x', 1, 0, 1], ['y', 1, 1, 2], ['a', 0, 2, 4], ['x', 1, 2, 4], ['c', 0, 4, 5], ['x', 1, 4, 5]]);
  // Groups of the same name in different groups are not the same one.
  assert.equal(new Set(groups.map(({ id }) => id)).size, 7);
});

test('a closed group hides its rows and the groups in it', () => {
  const structure = groupOrder([0, 1, 2, 3], [{ id: 'a', textAt: (at) => 'pq'[at >> 1] }, { id: 'b', textAt: (at) => 'xy'[at & 1] }]);
  assert.equal(read(linesOf(structure, all, all, none)), 'g0 g1 r0 g2 r1 g3 g4 r2 g5 r3');
  const lines = linesOf(structure, ({ text }) => text !== 'p', all, (at) => at === 3);
  assert.equal(read(lines), 'g0 g3 g4 r0 g5 r1 d1');
  assert.deepEqual([[lines.placeOf(0), lines.placeOf(1)], lines.rows, lines.lineOf(1)], [[2, 3], 2, 5]);
  // The row at a title is the one below it.
  assert.deepEqual([0, 1, 3, 4, 6].map(lines.rowNear), [0, 0, 0, 1, 1]);
  assert.equal(linesOf(structure, none, all, none).rowNear(0), -1);
});

test('a tree has children below parents, and loses nobody', () => {
  // 4 belongs to a row that is not there, 5 and 6 to each other.
  const parents = [-1, 0, 1, 0, -1, 6, 5];
  const { order, depths, ends } = treeOrder([3, 0, 1, 2, 4, 5, 6], parents);
  assert.deepEqual(order, [0, 3, 1, 2, 4, 5, 6]);
  assert.deepEqual(depths, [0, 1, 1, 2, 0, 0, 1]);
  assert.deepEqual(ends, [4, 2, 4, 4, 5, 7, 7]);
  assert.deepEqual(withParents([2], parents), [0, 1, 2]);
  assert.deepEqual(withParents([6], parents), [5, 6]);
  assert.equal(read(linesOf({ order, groups: [], depths, ends }, all, (at) => order[at] !== 1, none)), 'r0 r1 r2 r3 r4 r5');
  // Longer than a phone could follow with functions that call themselves.
  const long = Array.from({ length: 50000 }, (_, at) => at - 1);
  assert.equal(treeOrder(long.map((_, at) => at), long).depths.at(-1), 49999);
});

test('open details among a million rows', () => {
  const lines = detailLines(1000000, [7, 2]);
  assert.equal(lines.count, 1000002);
  assert.equal(Array.from({ length: 11 }, (_, line) => `${lines.kindAt(line)[0]}${lines.refAt(line)}`).join(' '), 'r0 r1 r2 d2 r3 r4 r5 r6 r7 d7 r8');
  for (const row of [0, 2, 3, 7, 8, 999999]) assert.deepEqual([lines.kindAt(lines.lineOf(row)), lines.refAt(lines.lineOf(row))], ['row', row]);
  assert.deepEqual([lines.rowNear(3), lines.rowNear(9)], [3, 8]);
  assert.ok(detailLines(5, []).plain && plainLines(5).plain);
});

test('rows of different heights are where adding them up says', () => {
  const sizes = Array.from({ length: 1000 }, (_, at) => 40 + ((at * 7919) % 5) * 11);
  const heights = new Heights(1000, 40, (at) => sizes[at]);
  for (const [at, size] of [[3, 200], [999, 41], [0, 90], [512, 40]]) { sizes[at] = size; heights.set(at, size); }
  const track = heights.track();
  let top = 0;
  sizes.forEach((size, at) => {
    assert.equal(track.offset(at), top);
    assert.deepEqual([track.at(top), track.at(top + size - 1)], [at, at]);
    top += size;
  });
  assert.deepEqual([track.size, track.at(1e9), track.at(-5)], [top, 999, 0]);
  assert.equal(heights.set(5, sizes[5]), false);
  const blocks = blockTrack(track, 4);
  assert.deepEqual([blocks.count, blocks.offset(2), blocks.itemSize(0), blocks.at(track.offset(9))], [250, track.offset(8), track.offset(4), 2]);
  assert.equal(blockTrack(evenTrack(10, 44), 4).offset(2), 352);
  const none = new Heights(0, 44, () => 44).track();
  assert.deepEqual([none.size, none.at(10)], [0, 0]);
});

test('the window over rows of different heights covers the screen and never has more rows than views', () => {
  const heights = new Heights(5000, 44, (at) => (at % 3 ? 44 : 44 * (1 + (at % 7))));
  const blocks = blockTrack(heights.track(), 4);
  const most = mostIn(blocks, 700 + 2000);
  let goal = { first: 0, end: 0 };
  let drawn = goal;
  let speed = 3;
  for (let top = 0, step = 0; step < 400; step++) {
    speed = step % 90 < 60 ? 3 : -4;
    top = Math.max(0, Math.min(blocks.size - 700, top + speed * 16));
    const seen = spanOf(blocks, top, 700);
    goal = nextGoal(blocks, goal, top, 700, most, speed, 1000);
    drawn = stepTo(drawn, goal, seen, 1, speed < 0, most);
    assert.ok(covers(drawn, seen), `step ${step}`);
    assert.ok(drawn.end - drawn.first <= most && goal.end - goal.first <= most && drawn.end <= blocks.count);
  }
  for (let step = 0; step < 40; step++) drawn = stepTo(drawn, goal, goal, 1, false, most);
  assert.ok(covers(drawn, goal));
});

test('rules paint by value', () => {
  const columns = [{ id: 'n', type: 'number' }, { id: 's' }];
  const rows = [{ n: 0, s: 'ok' }, { n: 50, s: 'Late now' }, { n: 100, s: 'ok' }, { n: null, s: null }];
  const rules = [
    { column: 'n', when: { min: 90 }, background: '#ffffff' },
    { column: 'n', scale: ['#000000', '#ffffff'] },
    { column: 's', when: { contains: 'late' }, color: '#aa0000', bold: true, row: true },
    { column: 'gone', scale: ['#000000', '#ffffff'] },
  ];
  const paint = paintersOf(rules, columns, rangesOf(rules, columns, rows), { words: { yes: 'Yes', no: 'No' }, background: '#ffffff' });
  const cell = paint.cell('n');
  assert.deepEqual(rows.map((row) => cell(row)?.style), [{ backgroundColor: '#000000', color: '#ffffff' }, { backgroundColor: '#808080', color: '#111111' }, { backgroundColor: '#ffffff', color: '#111111' }, undefined]);
  // One object for each look: a cell that is used again has nothing to compare.
  assert.equal(cell(rows[2]), cell({ ...rows[2] }));
  assert.equal(paint.cell('s'), undefined);
  assert.deepEqual(rows.map((row) => paint.row(row)?.style), [undefined, { color: '#aa0000', fontWeight: '600' }, undefined, undefined]);
  const bars = [{ column: 'n', bar: '#0000ff' }];
  const long = paintersOf(bars, columns, rangesOf(bars, columns, [{ n: 50 }, { n: 100 }]), { words: {}, background: '#ffffff' }).cell('n');
  assert.deepEqual([long({ n: 50 }).bar.size, long({ n: 100 }).bar.size, long({ n: null })], [0.5, 1, undefined]);
  // Without all rows the ends have to be given.
  assert.deepEqual(rangesOf([...bars, { ...bars[0], min: 0, max: 10 }], columns, null), [null, [0, 10]]);
});

test('groups of a million rows are counted without asking for each', () => {
  const { givenGroups, groupLines } = require('../dist/cjs/structure.js');
  const given = Array.from({ length: 1000 }, (_, at) => ({ path: [`g${at}`], count: 1000 }));
  const { groups, total } = givenGroups(given, ['x']);
  assert.equal(total, 1000000);
  const lines = groupLines(groups, total, ({ text }) => text !== 'g1', [2500, 999999]);
  assert.equal(lines.rows, 999000);
  assert.equal(lines.count, 999000 + 1000 + 2);
  assert.equal(lines.placeOf(1000), 2000);
  for (const row of [0, 999, 1000, 1500, 1501, 998999]) assert.equal(lines.refAt(lines.lineOf(row)), row);
  assert.equal(lines.kindAt(lines.lineOf(1500) + 1), 'detail');
  assert.equal(lines.kindAt(lines.count - 1), 'detail');
  assert.deepEqual([lines.titles.line(2), lines.titles.end(2), lines.titles.at(lines.titles.line(2) + 5)], [1002, 2004, [2]]);
});
