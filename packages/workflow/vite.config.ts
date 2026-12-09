import { defineConfig } from 'vite';

// Two entries share one copy of the builder (a chunk): the vanilla API with
// <editora-workflow>, and the React component. The runner is built apart:
// vite.runner.config.ts.
//
// Every file ends in .mjs (ES modules) or .cjs (CommonJS): the package has no
// "type", and these extensions tell Node the module type on every version,
// where .js would be read as CommonJS.
const shared = {
  // React Server Components: the React entry runs on the client (Next.js reads this at the top of the file).
  banner: (chunk: { isEntry: boolean; name: string }) => (chunk.isEntry && chunk.name === 'react' ? '"use client";' : ''),
  exports: 'named' as const,
  interop: 'auto' as const,
  esModule: true,
};

export default defineConfig({
  build: {
    lib: {
      entry: { index: 'src/index.ts', react: 'src/react.ts' },
      formats: ['es', 'cjs'],
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime'],
      output: [
        { ...shared, format: 'es', entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs' },
        { ...shared, format: 'cjs', entryFileNames: '[name].cjs', chunkFileNames: 'chunks/[name]-[hash].cjs' },
      ],
    },
    sourcemap: true,
    minify: 'esbuild',
  },
});
