import test from "node:test";
import assert from "node:assert/strict";
import { createLocalLimiter } from "../src/limiter.js";

test("counts per key and window, and opens again in the next window", () => {
  let time = 0;
  const limiter = createLocalLimiter({ limit: 3, periodMs: 1000, now: () => time });
  assert.deepEqual([1, 2, 3, 4].map(() => limiter.take("a")), [true, true, true, false]);
  assert.equal(limiter.take("b"), true);
  time = 999;
  assert.equal(limiter.take("a"), false);
  time = 1000;
  assert.equal(limiter.take("a"), true);
});

test("a flood of distinct keys stays within maxKeys", () => {
  let time = 0;
  const limiter = createLocalLimiter({ limit: 1, periodMs: 1000, maxKeys: 100, now: () => time });
  for (let i = 0; i < 5000; i++) {
    time = i;
    assert.equal(limiter.take(`k${i}`), true);
    assert.ok(limiter.size() <= 100);
  }
  // A key still in its window keeps its count when nothing forced it out.
  const small = createLocalLimiter({ limit: 1, periodMs: 1000, maxKeys: 100, now: () => 0 });
  small.take("x");
  for (let i = 0; i < 50; i++) small.take(`k${i}`);
  assert.equal(small.take("x"), false);
});
