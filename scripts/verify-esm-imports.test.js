const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { verifyImports, parseArgs } = require('./verify-esm-imports');

/** Writes a package under `base` and returns the { dir, pkg } the checker takes. */
function fixture(base, name, manifest, files) {
  const dir = path.join(base, name.replace(/[@/]/g, '_'));
  const pkg = { name, version: '1.0.0', files: ['dist'], ...manifest };
  fs.mkdirSync(path.join(dir, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg));
  for (const [file, source] of Object.entries(files)) fs.writeFileSync(path.join(dir, 'dist', file), source);
  return { dir, pkg };
}

async function check(...packages) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'esm-import-check-'));
  const workspaces = packages.map((make) => make(base));
  const [run] = await verifyImports({ workspaces, nodes: [process.execPath], stageDir: path.join(base, 'stage') });
  const statusOf = (specifier) => (run.results.find((r) => r.specifier === specifier) || {}).status;
  return { run, statusOf };
}

test('a package that ships its ES build as .mjs imports cleanly', async () => {
  const { statusOf } = await check((base) => fixture(base, '@fx/good', {
    main: 'dist/index.cjs.js',
    exports: { '.': { import: './dist/index.mjs', require: './dist/index.cjs.js' }, './extra': { import: './dist/extra.mjs' } },
  }, { 'index.mjs': 'export const x = 1;\n', 'index.cjs.js': 'exports.x = 1;\n', 'extra.mjs': 'export default 2;\n' }));
  assert.equal(statusOf('@fx/good'), 'ok');
  assert.equal(statusOf('@fx/good/extra'), 'ok');
});

test('an ES module saved as .js in a typeless package fails, even on a Node that would sniff the syntax', async () => {
  const { statusOf, run } = await check((base) => fixture(base, '@fx/typeless', {
    exports: { '.': { import: './dist/index.js', require: './dist/index.cjs.js' } },
  }, { 'index.js': 'export const x = 1;\n', 'index.cjs.js': 'exports.x = 1;\n' }));
  assert.equal(statusOf('@fx/typeless'), 'fail', JSON.stringify(run.results));
});

test('the same file is fine once the package declares "type": "module"', async () => {
  const { statusOf } = await check((base) => fixture(base, '@fx/typed', {
    type: 'module',
    exports: { '.': { import: './dist/index.js' } },
  }, { 'index.js': 'export const x = 1;\n' }));
  assert.equal(statusOf('@fx/typed'), 'ok');
});

test('an error thrown while the module runs (it wants a browser) counts as linked, not failed', async () => {
  const { statusOf, run } = await check((base) => fixture(base, '@fx/dom', {
    exports: { '.': { import: './dist/index.mjs' } },
  }, { 'index.mjs': 'export const el = new HTMLElement();\n' }));
  assert.equal(statusOf('@fx/dom'), 'evaluated');
  assert.equal(run.failures.length, 0);
});

test('a SyntaxError, a missing file and an export a re-export does not provide all fail', async () => {
  const { statusOf } = await check((base) => fixture(base, '@fx/broken', {
    exports: {
      './syntax': { import: './dist/syntax.mjs' },
      './missing': { import: './dist/not-there.mjs' },
      './reexport': { import: './dist/shim.mjs' },
    },
  }, {
    'syntax.mjs': 'export const = ;\n',
    'shim.mjs': "export { nope } from './target.mjs';\n",
    'target.mjs': 'export const other = 1;\n',
  }));
  assert.equal(statusOf('@fx/broken/syntax'), 'fail');
  assert.equal(statusOf('@fx/broken/missing'), 'fail');
  assert.equal(statusOf('@fx/broken/reexport'), 'fail');
});

test('packages import each other from the staged tarball contents, not from the source tree', async () => {
  const { statusOf } = await check(
    (base) => fixture(base, '@fx/dep', { exports: { '.': { import: './dist/index.mjs' } } }, { 'index.mjs': 'export const dep = 1;\n' }),
    (base) => fixture(base, '@fx/app', { exports: { '.': { import: './dist/index.mjs' } } }, { 'index.mjs': "import { dep } from '@fx/dep';\nexport const app = dep + 1;\n" }),
  );
  assert.equal(statusOf('@fx/app'), 'ok');
});

test('only the named packages are imported, and an unknown name is an error', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'esm-import-check-'));
  const workspaces = [
    fixture(base, '@fx/one', { exports: { '.': { import: './dist/index.mjs' } } }, { 'index.mjs': 'export const x = 1;\n' }),
    fixture(base, '@fx/two', { exports: { '.': { import: './dist/index.mjs' } } }, { 'index.mjs': 'export const x = 1;\n' }),
  ];
  const stageDir = path.join(base, 'stage');
  const [run] = await verifyImports({ workspaces, nodes: [process.execPath], only: ['@fx/two'], stageDir });
  assert.deepEqual(run.results.map((r) => r.specifier), ['@fx/two']);
  await assert.rejects(verifyImports({ workspaces, nodes: [process.execPath], only: ['@fx/three'], stageDir }), /unknown package: @fx\/three/);
});

test('parseArgs reads --node, --package and EDITORA_ESM_CHECK_NODES, defaulting to the running Node', () => {
  assert.deepEqual(parseArgs([], {}).nodes, [process.execPath]);
  const args = parseArgs(['--node', '/a/node', '--package', '@x/y', '--verbose'], { EDITORA_ESM_CHECK_NODES: ['/b/node', '/c/node'].join(path.delimiter) });
  assert.deepEqual(args.nodes, ['/b/node', '/c/node', '/a/node']);
  assert.deepEqual(args.packages, ['@x/y']);
  assert.equal(args.verbose, true);
  assert.throws(() => parseArgs(['--bogus'], {}), /unknown argument/);
});
