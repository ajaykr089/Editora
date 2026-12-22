import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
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
      external: [/^yjs/, /^y-protocols/, /^lib0/, 'linkedom', 'ws', /^node:/],
      output: { exports: 'named' }
    }
  }
});
