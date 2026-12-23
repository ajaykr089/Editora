import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // The accessibility checker runs content-a11y's checks.
      '@editora/content-a11y': fileURLToPath(new URL('../content-a11y/src/index.ts', import.meta.url)),
      // The built-in plugin tests load the Markdown shortcuts plugin, which uses paste-cleaner's converter. CI and the
      // publish workflow can run tests before that package has a dist, so load it from source.
      '@editora/paste-cleaner': fileURLToPath(new URL('../paste-cleaner/src/index.ts', import.meta.url)),
      // The document manager reads and writes files with these.
      '@editora/docx/ui': fileURLToPath(new URL('../docx/src/ui.ts', import.meta.url)),
      '@editora/docx': fileURLToPath(new URL('../docx/src/index.ts', import.meta.url)),
      '@editora/pdf/ui': fileURLToPath(new URL('../pdf/src/ui.ts', import.meta.url)),
      '@editora/pdf': fileURLToPath(new URL('../pdf/src/index.ts', import.meta.url)),
      '@editora/rich-text-convert': fileURLToPath(new URL('../rich-text-convert/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
