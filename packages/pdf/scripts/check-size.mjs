#!/usr/bin/env node
// Fail the build when the bundles grow past their budget (gzipped bytes). Raise a budget on purpose, in review.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const budgets = {
  'dist/core.js': 46_500,
  'dist/ui.js': 4_000,
  // Loaded only for documents that need them.
  'dist/math.js': 8_300,
  'dist/svg.js': 18_600,
  'dist/svg-filter.js': 10_000,
  'dist/svg-html.js': 20_000,
  'dist/svg-steps.js': 14_000,
  'dist/jpeg.js': 3_600,
  'dist/woff.js': 4_500,
  'dist/icc.js': 1_600,
  'dist/deflate.js': 3_000,
  'dist/raster.js': 1_000,
  'dist/bitmap.js': 2_400,
  'dist/webp.js': 11_000,
  // AVIF pictures, where no browser reads them; half of it is the starting probabilities of the format.
  'dist/avif.js': 47_500,
  'dist/av1-filters.js': 5_800,
  // Film grain and weighted quantisers, which few pictures have.
  'dist/av1-extra.js': 13_000,
  // Only for WOFF2 fonts, in browsers that cannot unpack them. Nearly all of it is the word list of the format.
  'dist/brotli.js': 57_000,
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
