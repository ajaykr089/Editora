#!/usr/bin/env node
/**
 * Imports every publishable package the way a Node consumer would, on the Node versions we claim to
 * support.
 *
 * Bundlers read ES-module syntax out of any `.js` file, so a package whose "import" entry was an ES module
 * saved as `.js` (no "type": "module") worked in every demo and every Vite/webpack app while failing in
 * plain Node: Node 12-18 and 20.0-20.18 call that file CommonJS and throw "Named export 'x' not found. The
 * requested module '@editora/x' is a CommonJS module"; 20.19+/22.7+ only cope by sniffing the syntax
 * (and warn about it). Nothing in CI ever imported a package outside a bundler, so it shipped.
 *
 * This lays out each package's tarball contents (the exact file list `npm pack` uses, via npm-packlist,
 * which does not run lifecycle scripts) as a node_modules tree, then spawns each Node binary and
 * `import()`s every subpath the package exports. Node versions that have module-syntax detection are run
 * with it switched off, so a typeless `.js` ES module fails there too instead of being quietly forgiven.
 *
 *   node scripts/verify-esm-imports.js                          the Node running this script
 *   node scripts/verify-esm-imports.js --node /path/to/node16   one or more other Node binaries (repeatable)
 *   EDITORA_ESM_CHECK_NODES=/a/node:/b/node node scripts/verify-esm-imports.js
 *   node scripts/verify-esm-imports.js --package @editora/icons --verbose
 *
 * The packages are DOM libraries, so many throw a ReferenceError (`HTMLElement is not defined`, `window`,
 * ...) once Node *evaluates* them. That is expected and passes: ES modules are fully parsed and linked
 * before any of them runs, so reaching evaluation proves the whole import graph resolved. What fails is a
 * SyntaxError (a typeless ES module, a missing export, syntax that Node version cannot parse) or any
 * Node `ERR_*` error (missing file, unexported subpath, ...).
 *
 * EDITORA_ESM_CHECK_DIR moves the staging folder; keep it inside the repo, because third-party
 * dependencies (react, ...) resolve from the repo's node_modules. Run `npm ci` and the
 * build (`npm run build`, `npm run build:types`) first.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const packlist = require('npm-packlist');
const { root, publishableWorkspaces, importSpecifiers } = require('./lib/packages');

const STAGE_DIR = process.env.EDITORA_ESM_CHECK_DIR || path.join(root, 'node_modules', '.cache', 'editora-esm-import-check');
const CHILD_TIMEOUT_MS = 60 * 1000;

/** Runs inside the Node under test. Kept plain CommonJS/ES2017 so every Node we test can parse it. */
const CHILD_SOURCE = `
const specifiers = JSON.parse(process.argv[2]);
function classify(error) {
  const code = error && error.code;
  return error && (error.name === 'SyntaxError' || (typeof code === 'string' && code.indexOf('ERR_') === 0)) ? 'fail' : 'evaluated';
}
// A module that needs a browser may also reject a promise in the background once it runs (ui-testing:
// "Your environment does not support shadow roots"). Node 15-20 end the process on that; it only happens
// after the module linked, so it counts like any other evaluation error.
process.on('unhandledRejection', () => {});
(async () => {
  const results = [];
  for (const specifier of specifiers) {
    try {
      await import(specifier);
      results.push({ specifier, status: 'ok' });
    } catch (error) {
      results.push({ specifier, status: classify(error), name: error && error.name, code: error && error.code, message: String(error && error.message).split('\\n')[0].slice(0, 300) });
    }
  }
  // Exit from the write callback: process.exit() straight after a large write to a pipe truncates it, and
  // exiting at all matters because some modules leave timers or listeners behind.
  process.stdout.write('\\nRESULT ' + JSON.stringify(results) + '\\n', () => process.exit(0));
})();
`;

function parseArgs(argv, env = process.env) {
  const args = { nodes: [], packages: [], verbose: false, keep: false };
  for (const entry of (env.EDITORA_ESM_CHECK_NODES || '').split(path.delimiter)) if (entry) args.nodes.push(entry);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--node') args.nodes.push(argv[++i]);
    else if (arg === '--package') args.packages.push(argv[++i]);
    else if (arg === '--verbose') args.verbose = true;
    else if (arg === '--keep') args.keep = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  if (!args.nodes.length) args.nodes.push(process.execPath);
  return args;
}

function link(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  try {
    fs.linkSync(from, to); // hard links: the staged tree costs no disk
  } catch (error) {
    if (error.code !== 'EXDEV' && error.code !== 'EPERM' && error.code !== 'EEXIST') throw error;
    fs.copyFileSync(from, to);
  }
}

/** node_modules/<name>/<tarball files> for every workspace; returns each one's file list. */
async function stage(workspaces, stageDir) {
  fs.rmSync(stageDir, { recursive: true, force: true });
  const staged = [];
  for (const { dir, pkg } of workspaces) {
    const files = await packlist({ path: dir, package: pkg, edgesOut: new Map(), isProjectRoot: false });
    const dest = path.join(stageDir, 'node_modules', ...pkg.name.split('/'));
    for (const file of files) link(path.join(dir, file), path.join(dest, file));
    // packlist always includes package.json, but make sure the staged one is the workspace's own.
    link(path.join(dir, 'package.json'), path.join(dest, 'package.json'));
    staged.push({ pkg, files: new Set(files) });
  }
  fs.writeFileSync(path.join(stageDir, 'check-imports.cjs'), CHILD_SOURCE);
  return staged;
}

/** Whether this Node knows --no-experimental-detect-module (20.19+/22.7+). Older ones never sniff anyway. */
const detectFlagCache = new Map();
function nodeFlags(node) {
  if (!detectFlagCache.has(node)) {
    const probe = spawnSync(node, ['--no-experimental-detect-module', '-e', '0'], { encoding: 'utf8' });
    detectFlagCache.set(node, probe.status === 0 ? ['--no-experimental-detect-module', '--no-warnings'] : ['--no-warnings']);
  }
  return detectFlagCache.get(node);
}

function nodeVersion(node) {
  const out = spawnSync(node, ['-p', 'process.version'], { encoding: 'utf8' });
  if (out.status !== 0) throw new Error(`cannot run ${node}: ${(out.stderr || out.error || '').toString().trim()}`);
  return out.stdout.trim();
}

function runChild(node, specifiers, stageDir) {
  const result = spawnSync(node, [...nodeFlags(node), 'check-imports.cjs', JSON.stringify(specifiers)], {
    cwd: stageDir,
    encoding: 'utf8',
    timeout: CHILD_TIMEOUT_MS,
    maxBuffer: 64 * 1024 * 1024,
  });
  const marker = (result.stdout || '').split('\nRESULT ').pop();
  if (result.stdout && result.stdout.includes('\nRESULT ')) {
    try {
      return JSON.parse(marker);
    } catch (_) { /* fall through to the crash report below */ }
  }
  const detail = (result.stderr || String(result.error || '')).trim().split('\n').slice(-3).join(' | ').slice(0, 300);
  return specifiers.map((specifier) => ({ specifier, status: 'fail', message: `process ended without a result (${detail || `exit ${result.status}`})` }));
}

/**
 * Stages `workspaces` ({ dir, pkg }) and imports every exported subpath of the ones named in `only` (all when
 * empty) on each Node binary. Returns one entry per Node: { node, version, noDetection, counts, failures,
 * results }. Nothing is printed, so tests can drive it with fixture packages.
 */
async function verifyImports({ workspaces, nodes, only = [], stageDir = STAGE_DIR, keep = false }) {
  const staged = await stage(workspaces, stageDir);
  try {
    const wanted = staged.filter(({ pkg }) => !only.length || only.includes(pkg.name));
    const known = new Set(staged.map(({ pkg }) => pkg.name));
    const unknown = only.filter((name) => !known.has(name));
    if (unknown.length) throw new Error(`unknown package: ${unknown.join(', ')}`);

    return nodes.map((node) => {
      const counts = { ok: 0, evaluated: 0, fail: 0 };
      const results = [];
      for (const { pkg, files } of wanted) {
        const specs = importSpecifiers(pkg, files);
        if (!specs.length) continue;
        for (const r of runChild(node, specs.map(({ specifier }) => specifier), stageDir)) {
          counts[r.status] += 1;
          results.push(r);
        }
      }
      return {
        node,
        version: nodeVersion(node),
        noDetection: nodeFlags(node).includes('--no-experimental-detect-module'),
        counts,
        results,
        failures: results.filter((r) => r.status === 'fail'),
      };
    });
  } finally {
    if (!keep) fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const perNode = await verifyImports({ workspaces: publishableWorkspaces(), nodes: args.nodes, only: args.packages, keep: args.keep });

  let failed = 0;
  for (const { version, noDetection, counts, results, failures } of perNode) {
    if (args.verbose) {
      for (const r of results) console.log(`  ${version} ${r.status.padEnd(9)} ${r.specifier}${r.status === 'ok' ? '' : `  ${r.name || ''} ${r.code || ''} ${r.message || ''}`}`);
    }
    const total = counts.ok + counts.evaluated + counts.fail;
    console.log(`Node ${version}${noDetection ? ' (syntax detection off)' : ''}: ${total} subpaths imported, ${counts.fail} failed (${counts.ok} loaded cleanly, ${counts.evaluated} linked and then needed a browser)`);
    for (const f of failures.slice(0, 25)) console.error(`    ${f.specifier}\n        ${f.name || ''} ${f.code || ''} ${f.message || ''}`.replace(/ +\n/g, '\n'));
    if (failures.length > 25) console.error(`    ... and ${failures.length - 25} more`);
    failed += counts.fail;
  }

  if (failed) {
    console.error(`\n${failed} import(s) failed. A typeless package must ship ES modules as .mjs (see scripts/vite-plugin-node-esm.mjs).\n`);
    process.exit(1);
  }
  console.log('✓ every exported subpath imports on every Node tested.');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = { parseArgs, verifyImports };
