// Compiles src/ twice: CommonJS for Metro, React Native's bundler, and ES modules for web bundlers.
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => join(root, ...parts);
rmSync(at('dist'), { recursive: true, force: true });

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
const compile = (...args) => execFileSync(process.execPath, [tsc, '-p', at('tsconfig.json'), ...args], { stdio: 'inherit' });
compile('--declaration', '--declarationDir', at('dist/types'));
compile('--module', 'ESNext', '--outDir', at('dist/esm'));
