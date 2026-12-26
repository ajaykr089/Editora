import { defineConfig } from 'vite';
import { nodeEsmCopies } from '../../../scripts/vite-plugin-node-esm.mjs';

export default defineConfig({
  plugins: [nodeEsmCopies()],
  build: {
    lib: {
      // The plugin, for the browser, and the part that visits addresses, for a Node server.
      entry: { index: 'src/index.ts', server: 'src/server.ts' },
      formats: ['es', 'cjs'],
      fileName: (format, entry) => `${entry}.${format === 'es' ? 'esm' : 'cjs'}.js`,
    },
    rollupOptions: {
      external: ['@editora/core', /^node:/],
    },
  },
});
