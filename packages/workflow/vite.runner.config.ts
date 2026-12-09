import { defineConfig } from 'vite';

// The runner is built on its own: one file per format, with nothing shared with the builder, so a server loads no DOM
// code. `.mjs` and `.cjs` tell Node the module type whatever the package says, on every Node version.
export default defineConfig({
  build: {
    emptyOutDir: false,
    lib: {
      entry: { runner: 'src/runner.ts' },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => `${entryName}.${format === 'es' ? 'mjs' : 'cjs'}`,
    },
    rollupOptions: {
      output: { exports: 'named', esModule: true },
    },
    sourcemap: true,
    minify: 'esbuild',
    target: 'es2019',
  },
});
