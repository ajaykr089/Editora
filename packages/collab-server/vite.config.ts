import { defineConfig } from 'vite';
import { readdirSync, readFileSync } from 'fs';
import { resolve } from 'path';

/**
 * Lists the licences of what is built in, and stops the build when the HTML parser going into it is one with the
 * advisories named below.
 */
const bundledPackages = {
  name: 'bundled-packages',
  generateBundle() {
    const context = this as unknown as { getModuleIds(): Iterable<string>; emitFile(file: object): void };
    const found = new Set<string>();
    for (const id of context.getModuleIds()) {
      const dir = /^\0?(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/\\/g, '/'))?.[1];
      if (dir) found.add(dir);
    }
    const notices = [...found].sort().map((dir) => {
      const { name, version, license } = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as Record<string, string>;
      if (name === 'domutils') {
        const [major, minor] = version.split('.').map(Number);
        if (major < 4 || (major === 4 && minor < 1)) throw new Error(`${dir} is ${version}: 4.1.0 or later is needed`);
      }
      const file = readdirSync(dir).find((entry) => /^licen[sc]e/i.test(entry));
      if (!file) throw new Error(`${dir} has no licence file`);
      return `${name} ${version} (${license})\n\n${readFileSync(`${dir}/${file}`, 'utf8').trim()}\n`;
    });
    if (!notices.some((notice) => notice.startsWith('domutils '))) throw new Error('domutils is not in the build');
    context.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-LICENSES.txt', source: notices.join(`\n${'-'.repeat(80)}\n\n`) });
  }
};

export default defineConfig({
  plugins: [bundledPackages],
  build: {
    target: 'es2022',
    sourcemap: true,
    minify: false,
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        node: resolve(__dirname, 'src/node.ts'),
        cloudflare: resolve(__dirname, 'src/cloudflare.ts')
      },
      formats: ['es', 'cjs'],
      fileName: (format, entry) => `${entry}.${format === 'es' ? 'js' : 'cjs'}`
    },
    rollupOptions: {
      // One copy of Yjs: the document classes are checked with instanceof.
      // linkedom is built in: its own range for htmlparser2 only allows releases on a domutils with denial-of-service
      // advisories (GHSA-42h4-gpjh-8xhf, GHSA-qx47-vpjg-465w). The root package.json overrides it with a fixed one.
      external: [/^yjs/, /^y-protocols/, /^lib0/, 'ws', /^node:/],
      output: { exports: 'named' }
    }
  }
});
