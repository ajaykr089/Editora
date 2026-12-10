import { defineConfig } from 'vite';
import { resolve } from 'path';
import { nodeEsmCopies } from '../../../scripts/vite-plugin-node-esm.mjs';

export default defineConfig({
  plugins: [nodeEsmCopies()],
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'background_colorPlugin',
      formats: ['es', 'cjs'],
      fileName: (format) => `index.${format === 'es' ? 'esm' : 'cjs'}.js`
    },
    rollupOptions: {
      external: ['@editora/core', 'react'],
      output: {
        globals: {
          '@editora/core': 'RTECore',
          'react': 'React'
        },
        exports: 'named',
        interop: 'auto',
        esModule: true
      }
    }
  }
});
