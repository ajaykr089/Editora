#!/usr/bin/env node
// Fail the build when the bundles grow past their budget (gzipped bytes). Raise a budget on purpose, in review.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const budgets = {
  'dist/index.js': 45_500,
  'dist/ui.js': 4_000,
  // Loaded only for documents that need them.
  'dist/math.js': 8_800,
};
let over = false;
for (const [file, budget] of Object.entries(budgets)) {
  const size = gzipSync(readFileSync(new URL(`../${file}`, import.meta.url))).length;
  const line = `${file}: ${(size / 1000).toFixed(1)} kB gzipped (budget ${(budget / 1000).toFixed(1)} kB)`;
  if (size > budget) {
    over = true;
    console.error(`over budget: ${line}`);
  } else console.log(line);
}
process.exit(over ? 1 : 0);
