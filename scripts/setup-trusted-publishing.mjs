#!/usr/bin/env node
/**
 * Lets npm trust publish.yml for the packages of the next release. Run by a maintainer, on main, right before the
 * release: a setup expires unless its package is published within 2 days. Packages that were published by the
 * workflow before are left alone.
 *
 *   npm run trust:setup              set up what the next release needs
 *   npm run trust:setup -- --list    only say what that is; needs no login
 *
 * npm asks for two-factor authentication. Choose to skip it for the next 5 minutes on that page.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { REGISTRY, REPOSITORY, WORKFLOW, firstPublishHelp, nextRelease, parseTrustList } from './lib/trusted-publishing.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stop = (message) => {
  console.error(message);
  process.exit(1);
};
const npm = (args, stdio = 'pipe') => {
  const { status, stdout, stderr } = spawnSync('npm', [...args, `--registry=${REGISTRY}`], { cwd: root, encoding: 'utf8', stdio });
  return { ok: status === 0, out: stdout ?? '', err: stderr ?? '' };
};

/** Runs an `npm trust` command. npm only opens its two-factor page when it owns the terminal, so that is a call of its own. */
function trust(args, name) {
  const first = npm(['trust', ...args]);
  if (first.ok || !/EOTP|one-time|two-factor/i.test(first.err + first.out)) return first;
  console.log('\nnpm asks for two-factor authentication. Choose to skip it for the next 5 minutes on that page.');
  npm(['trust', 'list', name], 'inherit');
  return npm(['trust', ...args]);
}

const release = await nextRelease(root);
if (release.length === 0) stop('No changesets are waiting, so there is nothing to set up. Run this right before a release.');

const unknown = release.filter((entry) => !entry.exists);
const todo = release.filter((entry) => entry.exists && !entry.trusted);
console.log(`The next release has ${release.length} packages:`);
for (const { name, version, exists, trusted } of release) console.log(`  ${name}@${version}  ${trusted ? 'set up' : exists ? 'to set up' : 'never published'}`);
if (unknown.length > 0) console.log(`\n${firstPublishHelp(unknown.map((entry) => entry.name))}`);
if (process.argv.includes('--list')) process.exit(0);

if (todo.length > 0) {
  const [major, minor] = npm(['--version']).out.split('.').map(Number);
  if (major < 11 || (major === 11 && minor < 15)) stop('\n`npm trust` needs npm 11.15 or newer: npm install -g npm@11');
  if (!npm(['whoami']).ok) stop('\nYou are not signed in to npm. Run `npm login`, then this again.');
}

const failed = [];
console.log('');
for (const { name } of todo) {
  const list = trust(['list', name, '--json'], name);
  let problem = list.ok ? null : list.err;
  if (!problem) {
    // No version came out of these setups, or the package would not be here. They may have expired, and npm does
    // not say so: a new one is certain. Setups for other workflows are not touched.
    const ours = parseTrustList(list.out).filter((entry) => entry.type === 'github' && entry.file === WORKFLOW && entry.repository === REPOSITORY);
    for (const { id } of ours) {
      const revoked = trust(['revoke', name, `--id=${id}`], name);
      if (!revoked.ok) problem = revoked.err;
    }
  }
  if (!problem) {
    const made = trust(['github', name, `--file=${WORKFLOW}`, `--repo=${REPOSITORY}`, '--allow-publish', '--yes'], name);
    if (!made.ok) problem = made.err;
  }
  console.log(`${problem ? '✗' : '✓'} ${name}`);
  if (problem) failed.push(`${name}\n${problem.trim()}`);
  // npm asks for a pause between these calls.
  await sleep(2000);
}

if (failed.length > 0) stop(`\nNot set up:\n\n${failed.join('\n\n')}\n\nRun this again for the rest.`);
if (unknown.length > 0) process.exit(1);
console.log('Every package of the next release is set up. Start the release within 2 days:\n  gh workflow run publish.yml --ref main');
