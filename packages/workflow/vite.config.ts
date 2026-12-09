import { defineConfig } from 'vite';

// Two entries share one copy of the builder (a chunk): the vanilla API with
// <editora-workflow>, and the React component. The runner is built apart:
// vite.runner.config.ts.
export default defineConfig({
  build: {
    lib: {
      entry: { index: 'src/index.ts', react: 'src/react.ts' },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => `${entryName}.${format === 'es' ? 'esm' : 'cjs'}.js`,
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime'],
      output: {
        // The ES and CommonJS builds write into the same folder: keep their chunks apart.
        chunkFileNames: 'chunks/[name]-[hash].[format].js',
        // React Server Components: the React entry runs on the client (Next.js reads this at the top of the file).
        banner: (chunk) => (chunk.isEntry && chunk.name === 'react' ? '"use client";' : ''),
        exports: 'named',
        interop: 'auto',
        esModule: true,
      },
    },
    sourcemap: true,
    minify: 'esbuild',
  },
});
