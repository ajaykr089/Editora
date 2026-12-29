/**
 * What the two sides of npm's trusted publishing share: the setup on a maintainer's computer
 * (setup-trusted-publishing.mjs) and the check in the publish workflow (check-trusted-publishing.mjs).
 *
 * npm trusts one workflow file of one repository, package by package. A new setup expires unless the package is
 * published with it within 2 days, so packages are set up right before the release that publishes them, and once.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export const REPOSITORY = 'ajaykr089/Editora';
export const WORKFLOW = 'publish.yml';
export const REGISTRY = 'https://registry.npmjs.org';

const require = createRequire(import.meta.url);

/** Runs `work` on every item, `limit` at a time, and keeps the order. */
export async function mapLimit(items, limit, work) {
  const out = new Array(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const at = next++;
      out[at] = await work(items[at]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

/** Name and version of what the waiting changesets will release, as `changeset version` calculates it. */
async function waitingReleases(root) {
  // The parts of changesets are dependencies of its cli, not of this repository.
  const fromCli = createRequire(require.resolve('@changesets/cli/package.json'));
  const load = (name) => import(pathToFileURL(fromCli.resolve(name)).href);
  const [{ getPackages }, { readConfig }, { readChangesets }, { readPreState }, { assembleReleasePlan }] = await Promise.all([
    load('@manypkg/get-packages'),
    load('@changesets/config'),
    load('@changesets/read'),
    load('@changesets/pre'),
    load('@changesets/assemble-release-plan'),
  ]);
  const packages = await getPackages(root);
  const result = await readConfig(root, packages);
  const config = result.config ?? result;
  const [changesets, pre] = await Promise.all([readChangesets(root), readPreState(root)]);
  return assembleReleasePlan(changesets, packages, config, pre).releases.filter((release) => release.type !== 'none');
}

/** What npm knows about a package, or null when it was never published. */
export async function packageOnNpm(name, fetcher = fetch) {
  const response = await fetcher(`${REGISTRY}/${name.replace('/', '%2f')}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`npm answered ${response.status} for ${name}`);
  return response.json();
}

/** Whether a version of the package was published by a trusted workflow. Its setup does not expire any more. */
export const publishedByWorkflow = (onNpm) =>
  Object.values(onNpm?.versions ?? {}).some((version) => version._npmUser?.trustedPublisher);

/**
 * The packages the next run of the publish workflow puts on npm: those of the waiting changesets, and those whose
 * version is not on npm yet, as after a run that stopped halfway.
 */
export async function nextRelease(root, fetcher = fetch) {
  const { publishableWorkspaces } = require('./packages.js');
  const workspaces = publishableWorkspaces();
  const waiting = new Map((await waitingReleases(root)).map((release) => [release.name, release.newVersion]));
  const all = await mapLimit(workspaces, 12, async ({ pkg }) => {
    const onNpm = await packageOnNpm(pkg.name, fetcher);
    const version = waiting.get(pkg.name) ?? (onNpm?.versions?.[pkg.version] ? null : pkg.version);
    return version && { name: pkg.name, version, exists: Boolean(onNpm), trusted: publishedByWorkflow(onNpm) };
  });
  return all.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
}

/** The setups in the output of `npm trust list --json`, which is one JSON object after another. */
export function parseTrustList(text) {
  const found = [];
  for (let start = text.indexOf('{'); start !== -1; start = text.indexOf('{', start)) {
    let end = text.indexOf('}', start);
    let value;
    while (end !== -1 && value === undefined) {
      try {
        value = JSON.parse(text.slice(start, end + 1));
      } catch {
        end = text.indexOf('}', end + 1);
      }
    }
    if (value === undefined) break;
    found.push(value);
    start = end + 1;
  }
  return found;
}

/** Text for a package that has no page on npm yet: npm can only trust a workflow for a package that exists. */
export const firstPublishHelp = (names) =>
  [
    'npm cannot trust a workflow for a package that was never published. Publish each of these once by hand,',
    'from its folder and before its first changeset is released, then run the setup again:',
    ...names.map((name) => `  ${name}: npm publish --access public`),
  ].join('\n');
