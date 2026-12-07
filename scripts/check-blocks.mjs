#!/usr/bin/env node
// Type-checks the copyable blocks (packages/ui-react/blocks) the way a new app will: Vite's React
// template turns on noUnusedLocals and noUnusedParameters, so a block with an unused import broke
// `npm run build` in the app it was copied into. The blocks are checked against the packages' source,
// whose own unused names are not the blocks' problem: those are reported only when they are in a block.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const result = spawnSync(
  process.execPath,
  [tsc, '-p', 'packages/ui-react/blocks/tsconfig.json', '--noUnusedLocals', '--noUnusedParameters', '--pretty', 'false'],
  { cwd: root, encoding: 'utf8' },
);
if (result.error) throw result.error;

const UNUSED = /error TS(6133|6192|6196|6198|6205):/;
const errors = `${result.stdout}${result.stderr}`
  .split('\n')
  .filter((line) => / error TS\d+:/.test(line))
  .filter((line) => !UNUSED.test(line) || line.startsWith('packages/ui-react/blocks/'));

if (errors.length) {
  console.error(errors.join('\n'));
  console.error(`\n${errors.length} problem(s) in the blocks.`);
  process.exit(1);
}
console.log('The blocks type-check, with no unused names.');
