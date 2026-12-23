#!/usr/bin/env node
/**
 * Refuses to let a package be published with missing entry points or typings.
 *
 * `changeset publish` packs whatever is on disk. `dist/` is not committed, so in a fresh CI checkout a
 * package that nothing built is published as just LICENSE + README + package.json (36 plugin packages
 * went out that way in the 2026-10-02 release: they installed fine and could not be imported; ~46 more
 * declared typings that the build never emitted). This computes, for every publishable workspace, the
 * exact file list npm would put in the tarball and checks that each file named by main / module / bin /
 * exports / types is in it.
 *
 * The list comes from `npm-packlist` (the library `npm pack` uses) rather than `npm pack --dry-run`:
 * npm 10 runs each workspace's `prepare` script during `pack` even with --ignore-scripts, which rebuilt
 * packages mid-check and failed CI.
 *
 * It follows the relative imports of the typings too. Nine plugin packages named `src/index.ts` as their typings,
 * which imported `../../shared/...`: files that exist in this repository but not in the tarball, so every TypeScript
 * project that installed one failed to compile.
 *
 * It also refuses a typeless package whose "import" entry is a `.js` file: Node reads that as CommonJS, so
 * the ES module inside fails to load on Node 12-18 and 20.0-20.18 (see typelessImportTargets, and
 * verify-esm-imports.js, which actually imports every package on real Node binaries).
 *
 * Run it after `npm run build` and `npm run build:types`.
 */
const fs = require('fs');
const path = require('path');
const packlist = require('npm-packlist');
const { publishableWorkspaces, entryPoints, typelessImportTargets, bundlerConditionProblems } = require('./lib/packages');

const RELATIVE_IMPORT = /(?:from|import\()\s*['"](\.{1,2}\/[^'"]+)['"]|import\s+['"](\.{1,2}\/[^'"]+)['"]/g;

/** Relative imports, from the typings `entries` on, of files the tarball does not have. */
function unresolvedTypeImports(dir, files, entries) {
  const missing = new Set();
  const seen = new Set();
  const queue = entries.filter((p) => files.has(p));
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of text.matchAll(RELATIVE_IMPORT)) {
      const spec = match[1] || match[2];
      if (/\.(css|json|svg)$/.test(spec)) continue;
      const base = path.posix.join(path.posix.dirname(file), spec);
      const stem = base.replace(/\.(m|c)?js$/, '');
      const found = [`${stem}.d.ts`, `${stem}.d.mts`, `${stem}.d.cts`, `${stem}.ts`, `${stem}.tsx`, `${base}/index.d.ts`, `${base}/index.ts`, base].find((p) => files.has(p));
      if (found) queue.push(found);
      else missing.add(`${spec} (imported by ${file})`);
    }
  }
  return [...missing];
}

async function main() {
  const problems = [];
  const esmProblems = [];
  const bundlerProblems = [];
  let checked = 0;

  for (const { dir, pkg } of publishableWorkspaces()) {
    checked += 1;
    // A bare tree is enough: packlist only needs the directory and its package.json.
    const files = new Set(await packlist({ path: dir, package: pkg, edgesOut: new Map(), isProjectRoot: false }));
    const { runtime, types } = entryPoints(pkg);
    const missing = [...new Set(runtime.filter((p) => !files.has(p)))];
    if (missing.length) problems.push({ name: `${pkg.name}@${pkg.version}`, missing, kind: 'runtime' });
    const missingTypes = [...new Set(types.filter((p) => !files.has(p)))];
    if (missingTypes.length) problems.push({ name: `${pkg.name}@${pkg.version}`, missing: missingTypes, kind: 'typings' });
    const unresolved = unresolvedTypeImports(dir, files, types);
    if (unresolved.length) problems.push({ name: `${pkg.name}@${pkg.version}`, missing: unresolved, kind: 'typings imports' });
    const wrongExtension = typelessImportTargets(pkg);
    if (wrongExtension.length) esmProblems.push({ name: `${pkg.name}@${pkg.version}`, targets: wrongExtension });
    const bundlerMoves = bundlerConditionProblems(pkg);
    if (bundlerMoves.length) bundlerProblems.push({ name: `${pkg.name}@${pkg.version}`, targets: bundlerMoves });
  }

  if (esmProblems.length) {
    console.error(`\n${esmProblems.length} of ${checked} publishable packages point an "import" condition at a .js file without declaring "type": "module":\n`);
    for (const p of esmProblems) console.error(`  ${p.name}\n      ${p.targets.map((t) => `${t.where} -> ${t.target}`).join('\n      ')}`);
    console.error('\nNode treats that .js as CommonJS, so the ES module in it will not load on most Node versions. Emit it as .mjs (scripts/vite-plugin-node-esm.mjs does this for a Vite library build).\n');
    process.exit(1);
  }

  if (bundlerProblems.length) {
    console.error(`\n${bundlerProblems.length} of ${checked} publishable packages would move bundlers onto their .mjs copies:\n`);
    for (const p of bundlerProblems) console.error(`  ${p.name}\n      ${p.targets.map((t) => `${t.where}: ${t.problem}`).join('\n      ')}`);
    console.error('\nThe .mjs copies are for Node. Keep a "module" condition, ahead of "import", on the .js file bundlers already use.\n');
    process.exit(1);
  }

  if (problems.length) {
    console.error(`\n${problems.length} of ${checked} publishable packages would be published without files their package.json points at:\n`);
    for (const p of problems) console.error(`  ${p.name}\n      missing: ${p.missing.join(', ')}`);
    console.error('\nBuild every workspace first (npm run build), then generate plugin typings (npm run build:types), or fix the package "files" list.\n');
    process.exit(1);
  }
  console.log(`✓ ${checked} publishable packages contain every runtime entry point and typings file their package.json names, and none points "import" at a .js file.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
