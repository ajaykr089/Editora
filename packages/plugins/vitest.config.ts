import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// DOM tests for the plugins that the jest scripts (node environment, hand-made stubs) cannot exercise.
// collaboration has its own vitest setup and is run by `npm test -w @editora/collaboration`.
export default defineConfig({
  resolve: {
    alias: {
      // The publish workflow runs the tests before the build, when the package has no dist yet; the source view's
      // tests drive the real code editor, so they load it from source.
      '@editora/light-code-editor': fileURLToPath(new URL('../light-code-editor/src/index.ts', import.meta.url)),
      // The accessibility checker runs content-a11y's checks.
      '@editora/content-a11y': fileURLToPath(new URL('../content-a11y/src/index.ts', import.meta.url)),
      // The Markdown shortcuts plugin pastes Markdown through paste-cleaner's converter.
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
    // Vitest hands back an empty string for a stylesheet it was not asked to process; the math plugin reads KaTeX's.
    css: { include: [/katex.*\.css/] },
    include: ['*/src/__tests__/**/*.test.ts', 'shared/__tests__/**/*.test.ts'],
    exclude: ['collaboration/**', '**/node_modules/**', '**/dist/**']
  }
});
