// Uses the packages of this repository in place of those from npm. Build them first; `npm install` goes back.
import { existsSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const packages = fileURLToPath(new URL('../../../packages', import.meta.url));
const installed = fileURLToPath(new URL('../node_modules/@editora', import.meta.url));
const used = Object.keys(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).dependencies).filter((name) => name.startsWith('@editora/'));
const missing = [];
for (const name of used) {
  const folder = name.slice('@editora/'.length);
  const from = join(packages, folder);
  if (!existsSync(join(from, 'dist'))) missing.push(name);
  rmSync(join(installed, folder), { recursive: true, force: true });
  symlinkSync(from, join(installed, folder), 'junction');
}
console.log(`${used.length} packages come from this repository now: ${readdirSync(installed).join(', ')}`);
if (missing.length) {
  console.error(`Not built yet: ${missing.join(', ')}. Run \`npm run build -w <name>\` in the repository.`);
  process.exit(1);
}
