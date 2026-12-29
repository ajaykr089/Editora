// Bundles src/ with the Word, PDF and Markdown code of the packages next to it, as ES modules and as CommonJS for Metro.
// What a phone lacks (compression streams, TextDecoder, a full URL) comes from src/shims.ts by `inject`: the names in the
// bundled code point at the shims, and the app's globals stay as they are.
import { execFileSync } from 'node:child_process';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => join(root, ...parts);
rmSync(at('dist'), { recursive: true, force: true });

/**
 * The PDF package's own reader of AVIF pictures stays out: an app carries all its code from the start, and phones read
 * AVIF themselves, much faster, through `convertImage`.
 */
const withoutAvif = {
  name: 'without-avif',
  setup({ onLoad }) {
    onLoad({ filter: /[\\/]pdf[\\/]src[\\/]avif\.ts$/ }, () => ({
      contents: "import { ImageError } from './image.js';\nexport const readAvif = async () => { throw new ImageError('unsupported:image/avif'); };",
      loader: 'ts',
    }));
  },
};

const ENTRIES = ['index', 'word', 'pdf', 'markdown', 'expo', 'expo-images'];
await build({
  absWorkingDir: root,
  entryPoints: ENTRIES.map((name) => `src/${name}.ts`),
  outdir: 'dist/esm',
  bundle: true,
  splitting: true,
  chunkNames: 'shared-[hash]',
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  inject: ['src/shims.ts'],
  external: ['expo-*'],
  plugins: [withoutAvif],
  legalComments: 'none',
  logLevel: 'warning',
});

// The same files as CommonJS. `import()` becomes a require in a promise: Metro then keeps everything in one bundle.
for (const file of readdirSync(at('dist/esm'))) {
  const { code } = await transform(readFileSync(at('dist/esm', file), 'utf8'), { format: 'cjs', target: 'es2020', platform: 'neutral', supported: { 'dynamic-import': false } });
  cpSync(at('dist/esm', file), at('dist/cjs', file));
  writeFileSync(at('dist/cjs', file), code);
}
writeFileSync(at('dist/esm/package.json'), '{ "type": "module" }\n');

// Types: only this package's own. The public ones may not lean on those of the bundled packages.
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', at('tsconfig.json')], { stdio: 'inherit' });
const own = at('dist/types/react-native-documents/src');
const PUBLIC = [...ENTRIES, 'types', 'bytes'];
const declarations = PUBLIC.map((name) => [name, readFileSync(join(own, `${name}.d.ts`), 'utf8')]);
rmSync(at('dist/types'), { recursive: true });
for (const [name, text] of declarations) {
  const outside = [...text.matchAll(/from '([^']+)'/g)].map((match) => match[1]).filter((from) => !PUBLIC.includes(from.replace('./', '')));
  if (outside.length) throw new Error(`${name}.d.ts needs ${outside.join(', ')}, which is not published.`);
}
cpSync(at('LICENSE'), at('dist/types/LICENSE')); // Makes the folder.
rmSync(at('dist/types/LICENSE'));
for (const [name, text] of declarations) writeFileSync(at('dist/types', `${name}.d.ts`), text);
