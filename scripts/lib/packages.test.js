const test = require('node:test');
const assert = require('node:assert/strict');
const { entryPoints, publishableWorkspaces, typelessImportTargets, bundlerConditionProblems, importSpecifiers } = require('./packages');

test('entryPoints separates runtime files from typings and strips "./"', () => {
  const { runtime, types } = entryPoints({
    main: 'dist/index.cjs.js',
    module: './dist/index.esm.js',
    types: 'dist/index.d.ts',
  });
  assert.deepEqual(runtime.sort(), ['dist/index.cjs.js', 'dist/index.esm.js']);
  assert.deepEqual(types, ['dist/index.d.ts']);
});

test('entryPoints reads nested exports conditions, treating .d.ts and "types" as typings', () => {
  const { runtime, types } = entryPoints({
    exports: {
      '.': { types: './dist/index.d.ts', import: './dist/index.mjs', require: './dist/index.cjs' },
      './style.css': './dist/style.css',
      './sub': { default: { types: './dist/sub.d.ts', default: './dist/sub.js' } },
    },
  });
  assert.deepEqual(runtime.sort(), ['dist/index.cjs', 'dist/index.mjs', 'dist/style.css', 'dist/sub.js']);
  assert.deepEqual(types.sort(), ['dist/index.d.ts', 'dist/sub.d.ts']);
});

test('entryPoints ignores glob exports, non-relative values and absent fields', () => {
  const { runtime, types } = entryPoints({ exports: { './*': './dist/*.js', './x': 'not-relative.js' } });
  assert.deepEqual(runtime, []);
  assert.deepEqual(types, []);
  assert.deepEqual(entryPoints({}), { runtime: [], types: [] });
});

test('entryPoints includes bin entries as runtime files', () => {
  assert.deepEqual(entryPoints({ bin: 'bin/cli.js' }).runtime, ['bin/cli.js']);
  assert.deepEqual(entryPoints({ bin: { a: './bin/a.js', b: 'bin/b.js' } }).runtime.sort(), ['bin/a.js', 'bin/b.js']);
});

test('publishableWorkspaces excludes private and changeset-ignored packages', () => {
  const names = publishableWorkspaces().map(({ pkg }) => pkg.name);
  assert.ok(names.length > 50, 'expected the monorepo to have many publishable packages');
  assert.ok(names.includes('@editora/core'));
  for (const ignored of ['@editora/ui-vue', '@editora/ui-svelte', '@editora/ui-angular']) {
    assert.ok(!names.includes(ignored), `${ignored} must not be treated as publishable`);
  }
  for (const { pkg } of publishableWorkspaces()) assert.notEqual(pkg.private, true);
});

test('typelessImportTargets flags .js files reached through an "import" condition', () => {
  const pkg = {
    exports: {
      '.': { types: './dist/index.d.ts', import: './dist/index.esm.js', require: './dist/index.cjs.js', default: './dist/index.esm.js' },
      './sub': { import: { types: './dist/sub.d.ts', default: './dist/sub.js' }, require: './dist/sub.cjs' },
      './pattern/*': { import: './dist/*.esm.js' },
    },
  };
  assert.deepEqual(typelessImportTargets(pkg).map((b) => b.target), ['./dist/index.esm.js', './dist/sub.js', './dist/*.esm.js']);
});

test('typelessImportTargets accepts .mjs, CommonJS-only .js, and packages that declare type: module', () => {
  const ok = {
    exports: {
      '.': { import: './dist/index.mjs', require: './dist/index.cjs.js', default: './dist/index.mjs' },
      './legacy': { require: './dist/legacy.js', browser: './dist/legacy.umd.js' },
      './style.css': './dist/style.css',
    },
  };
  assert.deepEqual(typelessImportTargets(ok), []);
  assert.deepEqual(typelessImportTargets({ type: 'module', exports: { '.': { import: './dist/index.js' } } }), []);
  assert.deepEqual(typelessImportTargets({ main: 'dist/index.js' }), []);
});

test('importSpecifiers follows the condition Node picks for import, not require or browser', () => {
  const pkg = {
    name: '@x/pkg',
    exports: {
      '.': { types: './index.d.ts', browser: './dist/index.umd.js', import: './dist/index.mjs', require: './dist/index.cjs' },
      './b': { node: { import: './dist/b-node.mjs', default: './dist/b-node.cjs' }, import: './dist/b.mjs' },
      './d': { default: './dist/d.mjs' },
      './style.css': './dist/style.css',
      './data.json': './data.json',
      './package.json': './package.json',
    },
  };
  assert.deepEqual(importSpecifiers(pkg, []), [
    { specifier: '@x/pkg', target: 'dist/index.mjs' },
    { specifier: '@x/pkg/b', target: 'dist/b-node.mjs' },
    { specifier: '@x/pkg/d', target: 'dist/d.mjs' },
  ]);
});

test('importSpecifiers expands pattern subpaths against the tarball file list, explicit subpaths first', () => {
  const pkg = {
    name: '@x/ui',
    exports: {
      '.': { import: './dist/index.esm.mjs' },
      './*': { import: './dist/*.esm.mjs', require: './dist/*.cjs.js' },
      './components/*': { import: './dist/components/*.esm.mjs' },
    },
  };
  const files = ['dist/index.esm.mjs', 'dist/accordion.esm.mjs', 'dist/accordion.esm.js', 'dist/components/Box.esm.mjs', 'dist/chunk-abc123.mjs'];
  assert.deepEqual(importSpecifiers(pkg, files).map((s) => s.specifier).sort(), [
    '@x/ui',
    '@x/ui/accordion',
    '@x/ui/components/Box',
    '@x/ui/index',
  ]);
});

test('importSpecifiers falls back to main when there is no exports map, and skips non-JavaScript', () => {
  assert.deepEqual(importSpecifiers({ name: 'p', main: 'dist/index.cjs' }, []), [{ specifier: 'p', target: 'dist/index.cjs' }]);
  assert.deepEqual(importSpecifiers({ name: 'p' }, []), []);
});

test('every publishable workspace in the repo passes typelessImportTargets', () => {
  for (const { pkg } of publishableWorkspaces()) {
    assert.deepEqual(typelessImportTargets(pkg), [], `${pkg.name} exposes a .js file under "import" without "type": "module"`);
  }
});

test('bundlerConditionProblems keeps bundlers on the .js file when Node gets an .mjs copy', () => {
  const ok = {
    module: 'dist/index.esm.js',
    exports: { '.': { types: './index.d.ts', module: './dist/index.esm.js', import: './dist/index.esm.mjs', require: './dist/index.cjs.js', default: './dist/index.esm.js' } },
  };
  assert.deepEqual(bundlerConditionProblems(ok), []);
  const missing = { module: 'dist/index.esm.js', exports: { '.': { import: './dist/index.esm.mjs', default: './dist/index.esm.js' } } };
  assert.equal(bundlerConditionProblems(missing).length, 1);
  const late = { module: 'dist/index.esm.js', exports: { '.': { import: './dist/index.esm.mjs', module: './dist/index.esm.js' } } };
  assert.match(bundlerConditionProblems(late)[0].problem, /before/);
  // .mjs-only packages (module itself is .mjs) and type: module packages have nothing to keep.
  assert.deepEqual(bundlerConditionProblems({ module: 'dist/index.mjs', exports: { '.': { import: './dist/index.mjs' } } }), []);
  assert.deepEqual(bundlerConditionProblems({ type: 'module', module: 'dist/index.js', exports: { '.': { import: './dist/index.js' } } }), []);
});

test('every publishable workspace keeps bundlers on the files they used before', () => {
  for (const { pkg } of publishableWorkspaces()) {
    assert.deepEqual(bundlerConditionProblems(pkg), [], `${pkg.name} would move bundlers onto its .mjs copies`);
  }
});
