const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { test } = require('node:test');

test('a board reads the type of its items from the columns', () => {
  const { status, stdout } = spawnSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', join(__dirname, 'types')], { encoding: 'utf8' });
  assert.equal(stdout, '');
  assert.equal(status, 0);
});
