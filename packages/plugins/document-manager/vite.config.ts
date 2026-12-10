import { defineConfig } from 'vite';
import { resolve } from 'path';
import { nodeEsmCopies } from '../../../scripts/vite-plugin-node-esm.mjs';

export default defineConfig({
  plugins: [nodeEsmCopies()],
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'DocumentManager',
      formats: ['es', 'cjs'],
      fileName: (format) => `index.${format === 'es' ? 'esm' : 'cjs'}.js`
    },
    rollupOptions: {
      external: [
        'react',
        'react-dom',
        '@editora/core',
        'mammoth',
        'docx',
        'jspdf',
        'html2canvas'
      ]
    }
  }
});
