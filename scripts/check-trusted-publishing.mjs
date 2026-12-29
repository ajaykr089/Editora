#!/usr/bin/env node
/**
 * Runs first in publish.yml: asks npm, for every package of this release, whether it trusts this workflow.
 * Without it a package that is not set up fails in the middle of the release, after others are out.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REGISTRY, firstPublishHelp, mapLimit, nextRelease } from './lib/trusted-publishing.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function identity() {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: address, ACTIONS_ID_TOKEN_REQUEST_TOKEN: token } = process.env;
  if (!address || !token) throw new Error('This check runs in GitHub Actions, in a job with the permission `id-token: write`.');
  const url = new URL(address);
  url.searchParams.set('audience', `npm:${new URL(REGISTRY).hostname}`);
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`GitHub gave no identity for this workflow (${response.status})`);
  return (await response.json()).value;
}

/** The request `npm publish` starts with. Its answer is a short-lived key, which is not used or shown here. */
async function refusal(name, idToken) {
  const response = await fetch(`${REGISTRY}/-/npm/v1/oidc/token/exchange/package/${name.replace('/', '%2f')}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const body = await response.json().catch(() => ({}));
  return response.ok && body.token ? null : `${response.status} ${body.message ?? ''}`.trim();
}

const release = await nextRelease(root);
if (release.length === 0) {
  console.log('Nothing to publish.');
  process.exit(0);
}
const known = release.filter((entry) => entry.exists);
const idToken = await identity();
const answers = await mapLimit(known, 8, async (entry) => ({ ...entry, refused: await refusal(entry.name, idToken) }));
for (const { name, version, refused } of answers) console.log(`${refused ? '✗' : '✓'} ${name}@${version}${refused ? `  ${refused}` : ''}`);

const refused = answers.filter((entry) => entry.refused);
const unknown = release.filter((entry) => !entry.exists);
if (unknown.length > 0) console.error(`\n${firstPublishHelp(unknown.map((entry) => entry.name))}`);
if (refused.length > 0) console.error(`\nnpm does not trust this workflow for ${refused.length} of ${release.length} packages. A maintainer runs \`npm run trust:setup\`, then starts this workflow again.`);
if (refused.length + unknown.length > 0) {
  console.error('\nNothing was published.');
  process.exit(1);
}
console.log(`\nnpm trusts this workflow for all ${release.length} packages of this release.`);
