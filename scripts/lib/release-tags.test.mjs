import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReleaseTag } from './release-tags.mjs';

const names = new Set(['@editora/core', '@editora/plugin-list', 'create-editora']);

test('scoped and unscoped workspace package tags are release tags', () => {
  assert.deepEqual(parseReleaseTag('@editora/core@1.5.3', names), { name: '@editora/core', version: '1.5.3' });
  assert.deepEqual(parseReleaseTag('create-editora@0.1.0', names), { name: 'create-editora', version: '0.1.0' });
  assert.deepEqual(parseReleaseTag('@editora/plugin-list@1.0.11-beta.2', names), {
    name: '@editora/plugin-list',
    version: '1.0.11-beta.2',
  });
});

test('other tags are skipped with a reason', () => {
  assert.match(parseReleaseTag('v1.0.0', names).reason, /not a <package>@<version> tag/);
  assert.match(parseReleaseTag('@editora/core', names).reason, /not a <package>@<version> tag/);
  assert.match(parseReleaseTag('create-editora@latest', names).reason, /not a version/);
  assert.match(parseReleaseTag('@editora/gone@1.0.0', names).reason, /no workspace package named @editora\/gone/);
  assert.match(parseReleaseTag('left-pad@1.0.0', names).reason, /no workspace package named left-pad/);
});
