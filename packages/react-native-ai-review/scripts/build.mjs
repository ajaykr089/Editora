// Bundles src/ with the comparison, prompts and providers of packages/ai-review, as ES modules and as CommonJS for Metro.
// What a phone may lack comes from src/shims.ts by `inject`: the names in the bundled code point at the shims, and the
// app's globals stay as they are. Hermes has no async generators, so the output is ES2017, where they are plain functions.
import { execFileSync } from 'node:child_process';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => join(root, ...parts);
rmSync(at('dist'), { recursive: true, force: true });

const ENTRIES = ['index', 'core'];
await build({
  absWorkingDir: root,
  entryPoints: ENTRIES.map((name) => `src/${name}.ts`),
  jsx: 'automatic',
  outdir: 'dist/esm',
  bundle: true,
  splitting: true,
  chunkNames: 'shared-[hash]',
  format: 'esm',
  platform: 'browser',
  target: 'es2017',
  inject: ['src/shims.ts'],
  external: ['react', 'react/*', 'react-native'],
  legalComments: 'none',
  logLevel: 'warning',
});

// The same files as CommonJS. `import()` becomes a require in a promise: Metro then keeps everything in one bundle.
for (const file of readdirSync(at('dist/esm'))) {
  const { code } = await transform(readFileSync(at('dist/esm', file), 'utf8'), { format: 'cjs', target: 'es2017', platform: 'neutral', supported: { 'dynamic-import': false } });
  cpSync(at('dist/esm', file), at('dist/cjs', file));
  writeFileSync(at('dist/cjs', file), code);
}
writeFileSync(at('dist/esm/package.json'), '{ "type": "module" }\n');

// Types: only this package's own. The public ones may not lean on those of the bundled packages.
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', at('tsconfig.json')], { stdio: 'inherit' });
const own = at('dist/types/react-native-ai-review/src');
const PUBLIC = [...ENTRIES, 'types', 'session', 'providers', 'fetch', 'labels', 'theme', 'useAIReview', 'AIReviewPanel', 'AIReviewModal'];
const declarations = PUBLIC.map((name) => [name, readFileSync(join(own, `${name}.d.ts`), 'utf8')]);
rmSync(at('dist/types'), { recursive: true });
for (const [name, text] of declarations) {
  const outside = [...text.matchAll(/from '([^']+)'/g)].map((match) => match[1]).filter((from) => from !== 'react' && !PUBLIC.includes(from.replace('./', '')));
  if (outside.length) throw new Error(`${name}.d.ts needs ${outside.join(', ')}, which is not published.`);
}
cpSync(at('LICENSE'), at('dist/types/LICENSE')); // Makes the folder.
rmSync(at('dist/types/LICENSE'));
for (const [name, text] of declarations) writeFileSync(at('dist/types', `${name}.d.ts`), text);
