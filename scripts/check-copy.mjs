#!/usr/bin/env node
// Type-checks what `editora add <name> --copy` writes, the way a new app compiles it. The copies are the
// sources of @editora/ui-core and @editora/ui-react, which the repository builds with its own, looser
// tsconfigs; an app made from Vite's React template compiles them with strict, noUnusedLocals,
// noUnusedParameters, verbatimModuleSyntax and erasableSyntaxOnly, and React 19's types. So this copies
// every component, element and block through the CLI itself (names rewritten, imports made relative) into
// a temporary project, and runs tsc there with the template's options.
//
// Only errors in the copied files count. Blocks import @editora/ui-react, which resolves to the package
// source here; a problem in a file nobody copies is not the copies' problem.
//
// node scripts/check-copy.mjs [--react-types <node_modules>] [--keep]
//   --react-types  take @types/react and @types/react-dom from this node_modules folder (CI's React 19 job
//                  installs them over the repository's React 18 types instead)
//   --keep         leave the temporary project in place and print its path
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'package.json'));
const { buildIndex } = require('./packages/cli/lib/copy-index.js');
const { copyComponents, toPascal } = require('./packages/cli/lib/copy.js');

const args = process.argv.slice(2);
const keep = args.includes('--keep');
const typesAt = args.includes('--react-types') ? path.resolve(args[args.indexOf('--react-types') + 1]) : null;

function typesDir(name) {
  if (typesAt) {
    const dir = path.join(typesAt, '@types', name);
    if (!fs.existsSync(path.join(dir, 'package.json'))) throw new Error(`--react-types: no @types/${name} in ${typesAt}`);
    return dir;
  }
  return path.dirname(require.resolve(`@types/${name}/package.json`));
}

// Every name the CLI can copy: each React component, each element that has no React component, each block.
const index = buildIndex(path.join(root, 'packages'));
const names = [
  ...Object.keys(index.react),
  ...Object.keys(index.elements).filter((tag) => !index.react[toPascal(tag)]),
  ...Object.keys(index.blocks),
];

const project = fs.mkdtempSync(path.join(os.tmpdir(), 'editora-check-copy-'));
let failed = false;
try {
  const report = await copyComponents(names, { projectDir: project, react: true, source: root, prefix: 'app' });
  if (report.unknown) throw new Error(`The CLI could not copy: ${report.unknown.join(', ')}`);

  const react = typesDir('react');
  const reactDom = typesDir('react-dom');
  const pkg = (rel) => path.join(root, 'packages', rel);
  // @editora/ui-react as an app gets it: its source entry references custom-elements.d.ts, which declares a
  // global JSX namespace that the published typings do not have (and React 19's types dropped). With it,
  // a copy using `JSX.` would pass here and fail in the app.
  const uiReactEntry = path.join(project, 'ui-react-entry', 'index.tsx');
  fs.mkdirSync(path.dirname(uiReactEntry));
  fs.writeFileSync(
    uiReactEntry,
    fs
      .readFileSync(pkg('ui-react/src/index.tsx'), 'utf8')
      .replace(/^\/\/\/ <reference [^\n]*\n/gm, '')
      .replace(/(from\s*|import\s*)(['"])\.\/([^'"]+)\2/g, (_, keyword, quote, rel) => `${keyword}${quote}${pkg(`ui-react/src/${rel}`).split(path.sep).join('/')}${quote}`),
  );
  const tsconfig = {
    compilerOptions: {
      // As in Vite's React TypeScript template (tsconfig.app.json).
      target: 'ES2023',
      lib: ['ES2023', 'DOM', 'DOM.Iterable'],
      module: 'ESNext',
      moduleResolution: 'Bundler',
      allowImportingTsExtensions: true,
      verbatimModuleSyntax: true,
      moduleDetection: 'force',
      noEmit: true,
      jsx: 'react-jsx',
      strict: true,
      noUnusedLocals: true,
      noUnusedParameters: true,
      erasableSyntaxOnly: true,
      noFallthroughCasesInSwitch: true,
      skipLibCheck: true,
      // What the app installs: React's types, and the packages the copies still import.
      types: [],
      paths: {
        react: [react],
        'react/*': [`${react}/*`],
        'react-dom': [reactDom],
        'react-dom/*': [`${reactDom}/*`],
        '@editora/ui-react': [uiReactEntry],
        '@editora/ui-core': [pkg('ui-core/src/index.ts')],
        '@editora/ui-core/*': [pkg('ui-core/src/standalone/*'), pkg('ui-core/src/*')],
        '@editora/toast': [pkg('editora-toast/src/index.ts')],
        '@editora/toast/*': [pkg('editora-toast/src/*')],
        '@editora/icons': [pkg('icons/src/index.ts')],
        '@editora/icons/*': [pkg('icons/src/*')],
        // The writing-app blocks also import the editor and the content packages.
        '@editora/react': [pkg('react/src/index.ts')],
        '@editora/core': [pkg('core/src/index.ts')],
        '@editora/core/*': [pkg('core/src/*')],
        '@editora/plugins': [pkg('plugins/src/index.ts')],
        '@editora/plugins/lite': [pkg('plugins/src/lite.ts')],
        '@editora/email-html': [pkg('email-html/src/index.ts')],
        '@editora/docx': [pkg('docx/src/index.ts')],
        '@editora/docx/ui': [pkg('docx/src/ui.ts')],
        '@editora/rich-text-convert': [pkg('rich-text-convert/src/index.ts')],
      },
    },
    include: [report.dir],
  };
  fs.writeFileSync(path.join(project, 'tsconfig.json'), `${JSON.stringify(tsconfig, null, 2)}\n`);

  const tsc = require.resolve('typescript/bin/tsc');
  const result = spawnSync(process.execPath, [tsc, '-p', 'tsconfig.json', '--pretty', 'false'], { cwd: project, encoding: 'utf8' });
  if (result.error) throw result.error;
  const copied = `${report.dir.split(path.sep).join('/')}/`;
  const errors = `${result.stdout}${result.stderr}`
    .split('\n')
    .filter((line) => / error TS\d+:/.test(line) && line.startsWith(copied));
  const reactVersion = JSON.parse(fs.readFileSync(path.join(react, 'package.json'), 'utf8')).version;
  if (errors.length) {
    console.error(errors.join('\n'));
    console.error(`\n${errors.length} problem(s) in the ${report.files.length} copied files (@types/react ${reactVersion}).`);
    failed = true;
  } else {
    console.log(`The ${report.files.length} files \`editora add --copy\` writes for ${names.length} names type-check with Vite's React template options (@types/react ${reactVersion}).`);
  }
} catch (error) {
  // The CLI refusing a name (one that imports the whole @editora/ui-core catalogue, say) fails the check too.
  console.error(error.message);
  failed = true;
} finally {
  if (keep) console.log(`Kept ${project}`);
  else fs.rmSync(project, { recursive: true, force: true });
}
if (failed) process.exit(1);
