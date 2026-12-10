import { defineConfig } from 'vite';
import { nodeEsmCopies } from '../../scripts/vite-plugin-node-esm.mjs';

export default defineConfig({
  plugins: [nodeEsmCopies()],
  build: {
    lib: {
      entry: 'src/index.ts',
      formats: ['es', 'cjs'],
      fileName: (format) => `index.${format === 'es' ? 'esm' : 'cjs'}.js`
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime', '@editora/react', '@editora/core', '@editora/plugins', '@editora/light-code-editor', 'marked', 'marked-footnote'],
      output: {
        exports: 'named',
        interop: 'auto',
        esModule: true,
      },
    }
  }
});
