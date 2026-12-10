/**
 * Shared by the pre-publish check (verify-package-contents.js) and the post-publish check
 * (verify-published-packages.js), so the two cannot disagree about what a package must contain.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const changesetConfig = JSON.parse(fs.readFileSync(path.join(root, '.changeset', 'config.json'), 'utf8'));
const ignored = new Set(changesetConfig.ignore || []);

function workspaceDirs() {
  const dirs = [];
  for (const base of [path.join(root, 'packages'), path.join(root, 'packages', 'plugins')]) {
    if (!fs.existsSync(base)) continue;
    for (const name of fs.readdirSync(base)) {
      const dir = path.join(base, name);
      if (fs.existsSync(path.join(dir, 'package.json'))) dirs.push(dir);
    }
  }
  return dirs;
}

/** Workspaces `changeset publish` would publish: not private, not on the changeset ignore list. */
function publishableWorkspaces() {
  const out = [];
  for (const dir of workspaceDirs()) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (pkg.private || ignored.has(pkg.name)) continue;
    out.push({ dir, pkg });
  }
  return out;
}

/**
 * Files a package.json promises. Runtime entry points break an install outright when absent; typings
 * only degrade it. Paths are returned the way they appear in a tarball (no leading "./").
 */
function entryPoints(pkg) {
  const runtime = new Set();
  const types = new Set();
  for (const key of ['main', 'module']) if (typeof pkg[key] === 'string') runtime.add(pkg[key]);
  for (const key of ['types', 'typings']) if (typeof pkg[key] === 'string') types.add(pkg[key]);
  if (typeof pkg.bin === 'string') runtime.add(pkg.bin);
  else if (pkg.bin && typeof pkg.bin === 'object') Object.values(pkg.bin).forEach((b) => runtime.add(b));
  const walk = (value, condition) => {
    if (typeof value === 'string') {
      if (!value.startsWith('./') || value.includes('*')) return;
      (condition === 'types' || value.endsWith('.d.ts') ? types : runtime).add(value);
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, k === 'types' ? 'types' : condition);
    }
  };
  walk(pkg.exports);
  const clean = (set) => [...set].map((p) => p.replace(/^\.\//, ''));
  return { runtime: clean(runtime), types: clean(types) };
}

/**
 * "import" targets Node would load as CommonJS. A package without `"type": "module"` has its `.js` files
 * treated as CommonJS, so an ES module shipped as `.js` only loads where Node sniffs the syntax (20.19+ and
 * 22.7+, with a warning); Node 12-18 and 20.0-20.18 fail with "Named export ... not found. The requested
 * module is a CommonJS module". Bundlers sniff for themselves, which is why this went unnoticed. Anything
 * reachable through an "import" condition must therefore be `.mjs` (or the package must be `type: module`).
 */
function typelessImportTargets(pkg) {
  if (pkg.type === 'module') return [];
  const bad = [];
  const walk = (value, underImport, where) => {
    if (typeof value === 'string') {
      if (underImport && value.endsWith('.js')) bad.push({ where, target: value });
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) walk(v, underImport || k === 'import', `${where}.${k}`);
    }
  };
  walk(pkg.exports, false, 'exports');
  return bad;
}

/**
 * Conditions that would move bundlers off the ES `.js` files they have always used. A package that keeps
 * `module` on an ES `.js` file ships `.mjs` copies for Node only (scripts/vite-plugin-node-esm.mjs), and
 * every conditions object whose "import" is such a copy must keep a "module" condition, ahead of "import",
 * on the `.js` file. Node ignores "module"; webpack, Vite, esbuild and Rollup read it first, so they keep
 * resolving exactly the file they did before the copies existed. webpack 4 and older tools treat `.mjs`
 * far more strictly than `.js`, which is why the copies are for Node alone.
 */
function bundlerConditionProblems(pkg) {
  if (pkg.type === 'module' || typeof pkg.module !== 'string' || !/\.js$/.test(pkg.module)) return [];
  const bad = [];
  const walk = (value, where) => {
    if (!value || typeof value !== 'object') return;
    if (typeof value.import === 'string' && value.import.endsWith('.mjs')) {
      const keys = Object.keys(value);
      const expected = value.import.replace(/\.mjs$/, '.js');
      if (value.module !== expected) bad.push({ where, problem: `"module" should be ${expected}` });
      else if (keys.indexOf('module') > keys.indexOf('import')) bad.push({ where, problem: '"module" must come before "import"' });
    }
    for (const [k, v] of Object.entries(value)) walk(v, `${where}.${k}`);
  };
  walk(pkg.exports, 'exports');
  return bad;
}

const NODE_IMPORT_CONDITIONS = ['node', 'import', 'default'];

/** The string Node's resolver would pick for an ES `import` from a conditions object (or plain string). */
function resolveImportTarget(value) {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return null;
  for (const [condition, next] of Object.entries(value)) {
    if (!NODE_IMPORT_CONDITIONS.includes(condition)) continue;
    const resolved = resolveImportTarget(next);
    if (resolved) return resolved;
  }
  return null;
}

/**
 * Every bare specifier a consumer can `import` from a package (name + each exports subpath that ends in
 * JavaScript), with the file it lands on. Pattern subpaths ("./*") are expanded against `files`, the
 * tarball's file list, so each concrete match is covered.
 */
function importSpecifiers(pkg, files) {
  const isJs = (p) => /\.(?:m?js|cjs)$/.test(p);
  const out = [];
  if (!pkg.exports) {
    if (typeof pkg.main === 'string' && isJs(pkg.main)) out.push({ specifier: pkg.name, target: pkg.main.replace(/^\.\//, '') });
    return out;
  }
  const table = typeof pkg.exports === 'string' || Array.isArray(pkg.exports) || !Object.keys(pkg.exports).some((k) => k.startsWith('.'))
    ? { '.': pkg.exports }
    : pkg.exports;
  for (const [key, value] of Object.entries(table)) {
    if (!key.startsWith('.')) continue;
    const target = resolveImportTarget(value);
    if (!target || !target.startsWith('./') || !isJs(target)) continue;
    if (!key.includes('*')) {
      out.push({ specifier: pkg.name + key.slice(1), target: target.slice(2) });
      continue;
    }
    // A pattern: capture what "*" stands for in the target, substitute it into the subpath.
    const [prefix, suffix] = target.slice(2).split('*');
    for (const file of files) {
      if (!file.startsWith(prefix) || !file.endsWith(suffix) || file.length < prefix.length + suffix.length) continue;
      const captured = file.slice(prefix.length, file.length - suffix.length);
      out.push({ specifier: pkg.name + key.slice(1).replace('*', captured), target: file });
    }
  }
  // An explicit subpath wins over a pattern that also matches it: keep the first of each specifier.
  const seen = new Set();
  return out.filter(({ specifier }) => !seen.has(specifier) && seen.add(specifier));
}

module.exports = { root, ignored, workspaceDirs, publishableWorkspaces, entryPoints, typelessImportTargets, bundlerConditionProblems, importSpecifiers };
