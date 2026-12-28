import { defineConfig } from 'vite';
import { resolve } from 'path';

/** What the entry shares with the files loaded on demand is `core`. */
const chunk = (extension: string) => ({ name }: { name: string }) => `${name === 'index' ? 'core' : name}.${extension}`;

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
        { format: 'es', exports: 'named', entryFileNames: '[name].js', chunkFileNames: chunk('js') },
        { format: 'cjs', exports: 'named', entryFileNames: '[name].cjs', chunkFileNames: chunk('cjs') },
      ],
    },
  },
});
