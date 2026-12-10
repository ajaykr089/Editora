const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('./vite-plugin-node-esm.mjs');

function run(plugin, format, bundle, sourcemap = false) {
  const emitted = {};
  plugin.generateBundle.call(
    { emitFile: (file) => { emitted[file.fileName] = file.source; } },
    { format, sourcemap },
    bundle,
  );
  return emitted;
}

const chunk = (fileName, code, imports = [], dynamicImports = [], extra = {}) => ({ type: 'chunk', fileName, code, imports, dynamicImports, ...extra });

test('importPath matches the specifiers Rollup writes', async () => {
  const { importPath } = await load();
  assert.equal(importPath('index.esm.js', 'chunks/a-1.js'), './chunks/a-1.js');
  assert.equal(importPath('chunks/a-1.js', 'chunks/b-2.js'), './b-2.js');
  assert.equal(importPath('chunks/a-1.js', 'index.esm.js'), '../index.esm.js');
  assert.equal(importPath('components/button.esm.js', 'chunks/a-1.js'), '../chunks/a-1.js');
});

test('copies every ES .js chunk as .mjs and points the copies at each other', async () => {
  const { nodeEsmCopies } = await load();
  const bundle = {
    'index.esm.js': chunk('index.esm.js', 'import{a}from"./chunks/a-1.js";import"./chunks/shared-9.mjs";export const x=()=>import(\'./lazy.esm.js\');', ['chunks/a-1.js', 'chunks/shared-9.mjs'], ['lazy.esm.js']),
    'chunks/a-1.js': chunk('chunks/a-1.js', 'export{b as a}from"../index.esm.js";', ['index.esm.js']),
    'chunks/shared-9.mjs': chunk('chunks/shared-9.mjs', 'export const s=1;'),
    'lazy.esm.js': chunk('lazy.esm.js', 'export default 1;'),
    'style.css': { type: 'asset', fileName: 'style.css', source: 'a{}' },
  };
  const out = run(nodeEsmCopies(), 'es', bundle);
  assert.deepEqual(Object.keys(out).sort(), ['chunks/a-1.mjs', 'index.esm.mjs', 'lazy.esm.mjs']);
  assert.equal(out['index.esm.mjs'], 'import{a}from"./chunks/a-1.mjs";import"./chunks/shared-9.mjs";export const x=()=>import(\'./lazy.esm.mjs\');');
  assert.equal(out['chunks/a-1.mjs'], 'export{b as a}from"../index.esm.mjs";');
  // The .js files are untouched: bundlers keep using them.
  assert.equal(bundle['index.esm.js'].code.includes('./chunks/a-1.js'), true);
});

test('keeps directives such as "use client" that other plugins added', async () => {
  const { nodeEsmCopies } = await load();
  const out = run(nodeEsmCopies(), 'es', { 'button.esm.js': chunk('button.esm.js', "'use client';\nexport const B=1;") });
  assert.equal(out['button.esm.mjs'], "'use client';\nexport const B=1;");
});

test('leaves CommonJS and UMD outputs alone', async () => {
  const { nodeEsmCopies } = await load();
  for (const format of ['cjs', 'umd', 'iife']) {
    assert.deepEqual(run(nodeEsmCopies(), format, { 'index.cjs.js': chunk('index.cjs.js', 'module.exports=1;') }), {});
  }
});

test('refuses to guess when an import Rollup recorded is not in the code', async () => {
  const { nodeEsmCopies } = await load();
  const bundle = {
    'index.esm.js': chunk('index.esm.js', 'import "chunks/a.js";', ['chunks/a.js']),
    'chunks/a.js': chunk('chunks/a.js', ''),
  };
  assert.throws(() => run(nodeEsmCopies(), 'es', bundle), /is not in its code/);
});

test('gives each copy its own source map', async () => {
  const { nodeEsmCopies } = await load();
  const map = { version: 3, file: 'index.esm.js', sources: ['../src/index.ts'], names: [], mappings: 'AAAA' };
  const out = run(nodeEsmCopies(), 'es', { 'index.esm.js': chunk('index.esm.js', 'export const a=1;\n//# sourceMappingURL=index.esm.js.map', [], [], { map }) }, true);
  assert.equal(out['index.esm.mjs'], 'export const a=1;\n\n//# sourceMappingURL=index.esm.mjs.map\n');
  assert.equal(JSON.parse(out['index.esm.mjs.map']).file, 'index.esm.mjs');
});

test('copies an .mjs chunk that leads to a .js file, under a .node.mjs name', async () => {
  const { nodeEsmCopies } = await load();
  const bundle = {
    'collection.esm.js': chunk('collection.esm.js', 'export const UICollection=1;'),
    'list-1.mjs': chunk('list-1.mjs', 'import{UICollection}from"./collection.esm.js";export const L=UICollection;', ['collection.esm.js']),
    'outer-2.mjs': chunk('outer-2.mjs', 'export{L}from"./list-1.mjs";', ['list-1.mjs']),
    'plain-3.mjs': chunk('plain-3.mjs', 'export const P=1;'),
    'select.esm.js': chunk('select.esm.js', 'export*from"./outer-2.mjs";export*from"./plain-3.mjs";', ['outer-2.mjs', 'plain-3.mjs']),
  };
  const out = run(nodeEsmCopies(), 'es', bundle);
  assert.deepEqual(Object.keys(out).sort(), ['collection.esm.mjs', 'list-1.node.mjs', 'outer-2.node.mjs', 'select.esm.mjs']);
  assert.equal(out['list-1.node.mjs'], 'import{UICollection}from"./collection.esm.mjs";export const L=UICollection;');
  assert.equal(out['outer-2.node.mjs'], 'export{L}from"./list-1.node.mjs";');
  assert.equal(out['select.esm.mjs'], 'export*from"./outer-2.node.mjs";export*from"./plain-3.mjs";');
});

test('rewrites a file that is imported both statically and dynamically', async () => {
  const { nodeEsmCopies } = await load();
  const bundle = {
    'index.esm.js': chunk('index.esm.js', 'import"./doc-1.mjs";export const f=()=>import("./doc-1.mjs");', ['doc-1.mjs'], ['doc-1.mjs']),
    'doc-1.mjs': chunk('doc-1.mjs', 'import"./index.esm.js";', ['index.esm.js']),
  };
  const out = run(nodeEsmCopies(), 'es', bundle);
  assert.equal(out['index.esm.mjs'], 'import"./doc-1.node.mjs";export const f=()=>import("./doc-1.node.mjs");');
});
