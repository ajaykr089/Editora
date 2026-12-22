// Declarations for the package's entry points. The server bundles code from the editor plugins (the renderer and
// the suggestion handling), which live outside this package's src, so the compiler runs from packages/ and each
// entry gets a dist/<entry>.d.ts that re-exports its declaration from dist/_types/.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const out = join(here, 'dist', '_types');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(
  process.execPath,
  [
    tsc,
    ...['index', 'node', 'cloudflare'].map((entry) => join(here, 'src', `${entry}.ts`)),
    '--declaration', '--emitDeclarationOnly', '--skipLibCheck', '--strict',
    '--target', 'ES2022', '--module', 'ESNext', '--moduleResolution', 'bundler',
    '--lib', 'ES2022,DOM,DOM.Iterable', '--types', 'node',
    '--rootDir', join(here, '..'), '--outDir', out
  ],
  { stdio: 'inherit' }
);
for (const entry of ['index', 'node', 'cloudflare']) {
  const target = `./_types/collab-server/src/${entry}`;
  const text = `export * from '${target}';\n${entry === 'cloudflare' ? `export { default } from '${target}';\n` : ''}`;
  writeFileSync(join(here, 'dist', `${entry}.d.ts`), text);
}
