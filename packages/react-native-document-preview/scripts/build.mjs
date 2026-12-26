// Builds the page of the WebView, then compiles src/ for Metro, React Native's bundler. There is no WebView on the web, so no build for that either.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => join(root, ...parts);
rmSync(at('dist'), { recursive: true, force: true });

await import('./build-page.mjs');

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const compile = (...args) => execFileSync(process.execPath, [tsc, '-p', at('tsconfig.json'), ...args], { stdio: 'inherit' });
compile('--declaration', '--declarationDir', at('dist/types'));
