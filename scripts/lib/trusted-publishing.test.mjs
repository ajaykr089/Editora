import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { REPOSITORY, WORKFLOW, mapLimit, nextRelease, packageOnNpm, parseTrustList, publishedByWorkflow } from './trusted-publishing.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { publishableWorkspaces } = createRequire(import.meta.url)('./packages.js');

test('reads one setup, several, and none', () => {
  const one = JSON.stringify({ id: 'a', type: 'github', file: WORKFLOW, repository: REPOSITORY, permissions: ['createPackage'] }, null, 2);
  const two = JSON.stringify({ id: 'b', type: 'circleci', claims: { org: '}{' } }, null, 2);
  assert.deepEqual(parseTrustList(one).map((entry) => entry.id), ['a']);
  assert.deepEqual(parseTrustList(`${one}\n${two}\n`).map((entry) => entry.id), ['a', 'b']);
  assert.deepEqual(parseTrustList(''), []);
  assert.deepEqual(parseTrustList('No trusted publishers {'), []);
});

test('knows a package that the workflow published', () => {
  assert.equal(publishedByWorkflow(null), false);
  assert.equal(publishedByWorkflow({ versions: { '1.0.0': { _npmUser: { name: 'someone' } } } }), false);
  assert.equal(publishedByWorkflow({ versions: { '1.0.0': {}, '1.0.1': { _npmUser: { trustedPublisher: { id: 'github' } } } } }), true);
});

test('tells a package npm does not have from an npm that does not answer', async () => {
  assert.equal(await packageOnNpm('@editora/x', async () => ({ status: 404, ok: false })), null);
  await assert.rejects(packageOnNpm('@editora/x', async () => ({ status: 503, ok: false })), /503/);
});

test('keeps the order and the limit', async () => {
  let running = 0;
  let most = 0;
  const out = await mapLimit([3, 1, 2, 0], 2, async (n) => {
    most = Math.max(most, ++running);
    await new Promise((done) => setTimeout(done, n));
    running--;
    return n * 2;
  });
  assert.deepEqual(out, [6, 2, 4, 0]);
  assert.equal(most, 2);
});

test('releases what npm does not have, and names what was never published', async () => {
  const [missing, unknown] = publishableWorkspaces().map(({ pkg }) => pkg);
  const versions = Object.fromEntries(publishableWorkspaces().map(({ pkg }) => [pkg.name, pkg.version]));
  const release = await nextRelease(root, async (url) => {
    const name = decodeURIComponent(url.split('.org/')[1]);
    if (name === unknown.name) return { status: 404, ok: false };
    return { status: 200, ok: true, json: async () => ({ versions: name === missing.name ? {} : { [versions[name]]: {} } }) };
  });
  const names = release.map((entry) => entry.name);
  assert.ok(names.includes(missing.name) && names.includes(unknown.name));
  assert.equal(release.find((entry) => entry.name === unknown.name).exists, false);
  assert.equal(release.find((entry) => entry.name === missing.name).exists, true);
});

test('the workflow is the one npm is told to trust, and has no token', () => {
  const workflow = fs.readFileSync(path.join(root, '.github', 'workflows', WORKFLOW), 'utf8');
  assert.match(workflow, /id-token: write/);
  assert.match(workflow, /check-trusted-publishing\.mjs/);
  assert.doesNotMatch(workflow, /NPM_TOKEN|NODE_AUTH_TOKEN/);
});

test('every package names this repository, as npm requires', () => {
  const wrong = publishableWorkspaces().filter(({ pkg }) => {
    const url = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? '');
    return !new RegExp(`github\\.com/${REPOSITORY}(\\.git)?$`).test(url);
  });
  assert.deepEqual(wrong.map(({ pkg }) => pkg.name), []);
});
