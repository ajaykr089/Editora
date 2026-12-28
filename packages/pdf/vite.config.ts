import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  build: {
    target: 'es2020',
    sourcemap: true,
    lib: {
      entry: { index: resolve(__dirname, 'src/index.ts'), ui: resolve(__dirname, 'src/ui.ts') },
    },
    // Parts that few documents need (formulas, SVG, web fonts, colour profile) are files of their own, loaded on demand.
    rollupOptions: {
      output: [
        { format: 'es', exports: 'named', entryFileNames: '[name].js', chunkFileNames: '[name].js' },
        { format: 'cjs', exports: 'named', entryFileNames: '[name].cjs', chunkFileNames: '[name].cjs' },
      ],
    },
  },
});
