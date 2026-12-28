const assert = require('node:assert/strict');
const { test } = require('node:test');
const { covers, evenTrack, mixedTrack, mostIn, nextGoal, spanOf, stepTo } = require('../dist/cjs/geometry.js');

// The same numbers on every run; SEED=… for others.
let seed = Number(process.env.SEED) || 1;
const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const between = (low, high) => low + Math.floor(random() * (high - low + 1));

test('a span holds exactly the items a stretch touches', () => {
  const track = evenTrack(100, 10);
  assert.deepEqual(spanOf(track, 0, 30), { first: 0, end: 3 });
  assert.deepEqual(spanOf(track, 5, 30), { first: 0, end: 4 });
  assert.deepEqual(spanOf(track, 970, 60), { first: 97, end: 100 });
  assert.deepEqual(spanOf(track, -50, 60), { first: 0, end: 1 });
  assert.deepEqual(spanOf(track, 0, 0), { first: 0, end: 0 });
  assert.deepEqual(spanOf(evenTrack(0, 10), 0, 50), { first: 0, end: 0 });
  assert.deepEqual(spanOf(mixedTrack([]), 0, 50), { first: 0, end: 0 });
});

test('spans agree with looking at every item', () => {
  for (let round = 0; round < 3000; round++) {
    const sizes = Array.from({ length: between(1, 60) }, () => between(1, 300));
    const track = mixedTrack(sizes);
    const from = random() * track.size;
    const length = 1 + random() * 900;
    const stop = Math.min(track.size, from + length);
    const touched = sizes.map((size, index) => index).filter((index) => track.offset(index) < stop && track.offset(index + 1) > from);
    const span = spanOf(track, from, length);
    assert.deepEqual([span.first, span.end], [touched[0], touched.at(-1) + 1], JSON.stringify({ sizes, from, length }));
  }
});

test('sizes that cannot be drawn are refused', () => {
  for (const size of [0, -1, NaN, Infinity, undefined]) {
    assert.throws(() => evenTrack(5, size), /rowHeight/);
    assert.throws(() => mixedTrack([50, size]), /Column 1/);
  }
});

test('no stretch touches more items than counted', () => {
  for (let round = 0; round < 500; round++) {
    const track = random() < 0.3 ? evenTrack(between(1, 200), between(5, 90)) : mixedTrack(Array.from({ length: between(1, 60) }, () => between(1, 300)));
    const length = between(1, 1500);
    const most = mostIn(track, length);
    let seen = 0;
    for (let index = 0; index < track.count; index++) {
      for (const from of [track.offset(index), track.offset(index) + track.itemSize(index) - 0.001]) {
        if (from + length > track.size) continue;
        const { first, end } = spanOf(track, from, length);
        seen = Math.max(seen, end - first);
      }
    }
    assert.ok(seen <= most && most <= track.count, `${seen} of ${most}`);
  }
});

test('any scroll keeps the screen covered, never with more items than the goal, and comes to rest', () => {
  for (let round = 0; round < 400; round++) {
    const track = random() < 0.5 ? evenTrack(between(1, 100000), between(20, 90)) : mixedTrack(Array.from({ length: between(1, 80) }, () => between(40, 300)));
    const length = between(200, 1200);
    const spare = length / 3;
    const count = mostIn(track, length + spare * 2);
    const furthest = Math.max(0, track.size - length);
    let goal = { first: 0, end: 0 };
    let drawn = goal;
    let at = 0;
    const move = (speed, most) => {
      goal = nextGoal(track, goal, at, length, count, speed, spare);
      const next = stepTo(drawn, goal, spanOf(track, at, length), most, speed < 0);
      assert.ok(next.end - next.first <= count);
      assert.ok(next.first >= 0 && next.end <= track.count);
      assert.ok(covers(next, spanOf(track, at, length)), JSON.stringify({ next, at, length, count }));
      const same = next.first === drawn.first && next.end === drawn.end;
      drawn = next;
      return same;
    };
    for (let step = 0; step < 100; step++) {
      const speed = (random() - 0.5) * 20;
      at = Math.max(0, Math.min(furthest, random() < 0.05 ? random() * furthest : at + speed * 16));
      move(speed, between(0, 5));
    }
    let turns = 0;
    while (!move(0, 2)) assert.ok(turns++ < 200, 'never arrives');
    assert.deepEqual(drawn, goal);
  }
});

test('small moves do not ask for another window', () => {
  const track = evenTrack(10000, 44);
  const goal = nextGoal(track, { first: 0, end: 0 }, 5000, 700, 28, 0, 230);
  assert.equal(nextGoal(track, goal, 5040, 700, 28, 0.5, 230), goal);
});

test('fewer rows than before are drawn as what is left', () => {
  assert.deepEqual(nextGoal(evenTrack(20, 44), { first: 500, end: 540 }, 180, 700, 20, 0, 230), { first: 0, end: 20 });
});
