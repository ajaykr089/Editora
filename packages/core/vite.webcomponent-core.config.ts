import { defineConfig } from 'vite';
import path from 'path';
import { nodeEsmCopies } from '../../scripts/vite-plugin-node-esm.mjs';

const coreJsCompatResolvePlugin = {
  name: 'core-js-compat-resolve',
  enforce: 'pre' as const,
  resolveId(source: string) {
    if (
      /define-globalThis-property(\.js)?$/.test(source) ||
      /define-global-this-property(\.js)?$/.test(source)
    ) {
      return path.resolve(__dirname, '../../node_modules/core-js/internals/define-global-property.js');
    }
    if (/globalThis-this(\.js)?$/.test(source) || /global-this(\.js)?$/.test(source)) {
      return path.resolve(__dirname, '../../node_modules/core-js/internals/global-this.js');
    }
    return null;
  },
  load(id: string) {
    if (id.endsWith('/core-js/internals/define-globalThis-property.js')) {
      return "import mod from 'core-js/internals/define-global-property.js'; export const __moduleExports = mod; export default mod;";
    }
    if (id.endsWith('/core-js/internals/globalThis-this.js')) {
      return "import mod from 'core-js/internals/global-this.js'; export const __moduleExports = mod; export default mod;";
    }
    return null;
  },
};

export default defineConfig({
  plugins: [coreJsCompatResolvePlugin, nodeEsmCopies()],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env': '{}',
    'global': 'globalThis',
  },
  build: {
    emptyOutDir: false,
    lib: {
      entry: 'src/webcomponent/standalone.core.ts',
      name: 'EditoraCore',
      fileName: (format) => {
        if (format === 'es') return 'webcomponent-core.js';
        if (format === 'umd') return 'webcomponent-core.min.js';
        return `webcomponent-core.${format}.js`;
      }
    },
    rollupOptions: {
      external: [],
      output: [
        {
          format: 'es',
          inlineDynamicImports: false,
          globals: {},
          assetFileNames: 'webcomponent-core.min.css',
        },
        {
          format: 'umd',
          name: 'EditoraCore',
          inlineDynamicImports: true,  // Inline for UMD to work as regular script
          globals: {},
          assetFileNames: 'webcomponent-core.min.css',
        }
      ]
    },
    sourcemap: true,
    minify: 'esbuild',
    target: 'es2018',
    commonjsOptions: {
      include: [/node_modules/, /packages/],
      transformMixedEsModules: true,
    },
    // Enable CSS extraction
    cssCodeSplit: false,
    cssMinify: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // lib0's browser build reads the global `crypto` on load, which Node 16/18 lack: see the shim.
      'lib0/webcrypto': path.resolve(__dirname, '../plugins/src/shims/lib0-webcrypto.js'),
      '@editora/plugins': path.resolve(__dirname, '../plugins/src'),
      '@editora/toast': path.resolve(__dirname, '../editora-toast/src'),
      '@editora/themes': path.resolve(__dirname, '../themes/src'),
      '@editora/light-code-editor': path.resolve(__dirname, '../light-code-editor/src'),
    },
  },
  optimizeDeps: {
    include: ['@editora/plugins', '@editora/toast'],
  },
});
